<?php

use App\Enums\ResumeParseStatus;
use App\Models\Resume;
use App\Models\User;
use App\Services\Resumes\ResumeNotSaved;
use App\Services\Resumes\ResumeUploader;
use App\Services\Resumes\UnreadablePdfReason;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Log\Events\MessageLogged;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

uses(RefreshDatabase::class);

/*
 * ResumeUploader: read, store, save. Whatever goes wrong, no file is left without a row,
 * no user gets past 10 resumes, and no resume text reaches the logs.
 */

const LIMIT_MESSAGE = 'You can keep up to 10 resumes. Delete one to upload another.';

beforeEach(fn () => Storage::fake(config('filesystems.resume_disk')));

function uploadResume(User $user, ?UploadedFile $file = null, ?string $title = null): Resume
{
    return app(ResumeUploader::class)->upload($user, $file ?? pdfUpload(), $title);
}

/** Run the callback and return the message it puts on the file field. */
function fileErrorFrom(callable $callback): string
{
    try {
        $callback();
    } catch (ValidationException $e) {
        expect(array_keys($e->errors()))->toBe(['file']);

        return $e->errors()['file'][0];
    }

    throw new RuntimeException('Expected a ValidationException, but nothing was thrown.');
}

/** Make the next save fail in Postgres, with the resume text in the error's SQL. */
function breakResumeSaves(): void
{
    Resume::creating(function (Resume $resume) {
        $resume->title = str_repeat('x', 101);
    });
}

/**
 * Collect everything that is logged, exceptions included.
 *
 * @return ArrayObject<int, string>
 */
function collectLogs(): ArrayObject
{
    $logged = new ArrayObject;
    Event::listen(MessageLogged::class, function (MessageLogged $e) use ($logged) {
        $exception = $e->context['exception'] ?? null;
        $logged->append($e->level.' '.$e->message.' '.json_encode($e->context).' '
            .($exception instanceof Throwable ? (string) $exception : ''));
    });

    return $logged;
}

it('stores the file and saves a pending resume', function () {
    $user = User::factory()->create();

    $resume = uploadResume($user, title: '  Backend CV  ');

    expect($resume->file_path)->toMatch('#^resumes/'.$user->id.'/[0-9a-f-]{36}\.pdf$#')
        ->and(Resume::disk()->get($resume->file_path))->toBe(file_get_contents(fixture('pdfs/normal.pdf')));

    $stored = $resume->fresh();
    expect($stored->user_id)->toBe($user->id)
        ->and($stored->title)->toBe('Backend CV')
        ->and($stored->raw_text)->toContain('Platypus Cloud Platform')
        ->and($stored->parse_status)->toBe(ResumeParseStatus::Pending)
        ->and($stored->parsed_data)->toBeNull();
});

it('makes the first resume active and later ones not', function () {
    $user = User::factory()->create();
    Resume::factory()->active()->create(); // someone else's doesn't count

    $first = uploadResume($user);
    $second = uploadResume($user);

    expect($first->fresh()->is_active)->toBeTrue()
        ->and($second->fresh()->is_active)->toBeFalse();
});

it('makes the next upload active after the active one is deleted', function () {
    $user = User::factory()->create();
    $active = Resume::factory()->for($user)->active()->create();
    Resume::factory()->for($user)->create();
    $active->delete();

    expect(uploadResume($user)->fresh()->is_active)->toBeTrue();
});

it('defaults the title from the file name', function (?string $title, string $clientName, string $expected) {
    $resume = uploadResume(User::factory()->create(), pdfUpload(clientName: $clientName), $title);

    expect($resume->fresh()->title)->toBe($expected);
})->with([
    'no title' => [null, 'cv.pdf', 'cv'],
    'empty title' => ['', 'cv.pdf', 'cv'],
    'blank title' => ['   ', 'cv.pdf', 'cv'],
    'accents, quotes and an uppercase extension' => [null, 'Résumé "final".PDF', 'Résumé "final"'],
    'nothing but the extension' => [null, '.pdf', 'Resume'],
    'control characters' => [null, "My\x07CV\x1F.pdf", 'My CV'],
    'control characters in a given title' => ["Backend\0 CV\n2026", 'cv.pdf', 'Backend CV 2026'],
    'invalid UTF-8 in a given title' => ["CV \xC3\x28", 'cv.pdf', 'CV ?('],
    'longer than the column' => [null, str_repeat('é', 150).'.pdf', str_repeat('é', 100)],
]);

it('refuses each unreadable PDF with its message and stores nothing', function (string $file, UnreadablePdfReason $reason) {
    $user = User::factory()->create();

    expect(fileErrorFrom(fn () => uploadResume($user, pdfUpload($file))))->toBe($reason->message())
        ->and(Resume::disk()->allFiles())->toBe([])
        ->and(Resume::query()->count())->toBe(0);
})->with([
    'scanned' => ['scanned.pdf', UnreadablePdfReason::TooLittleText],
    'locked' => ['locked.pdf', UnreadablePdfReason::Locked],
    'damaged' => ['damaged.pdf', UnreadablePdfReason::Damaged],
]);

it('notes a damaged PDF in the log by user and error class only', function () {
    $user = User::factory()->create();
    $logged = collectLogs();

    fileErrorFrom(fn () => uploadResume($user, pdfUpload('damaged.pdf', 'private-name.pdf')));

    expect($logged)->toHaveCount(1)
        ->and($logged[0])->toStartWith('info Unreadable PDF {"user_id":"'.$user->id.'","exception":"')
        ->and($logged[0])->not->toContain('private-name');
});

it('refuses an eleventh resume before reading it', function () {
    $user = User::factory()->create();
    Resume::factory()->for($user)->count(10)->create();
    $files = Resume::disk()->allFiles();

    // A damaged file: if it had been read, the message would say so.
    expect(fileErrorFrom(fn () => uploadResume($user, pdfUpload('damaged.pdf'))))->toBe(LIMIT_MESSAGE)
        ->and(Resume::disk()->allFiles())->toBe($files)
        ->and($user->resumes()->count())->toBe(10);
});

it('accepts a tenth resume', function () {
    $user = User::factory()->create();
    Resume::factory()->for($user)->count(9)->create();
    Resume::factory()->count(3)->create(); // other users' resumes don't count

    uploadResume($user);

    expect($user->resumes()->count())->toBe(10);
});

it('refuses at the re-check inside the lock and removes the file', function () {
    $user = User::factory()->create();
    Resume::factory()->for($user)->count(9)->create();

    // Another request saves the tenth resume right after this one's first count.
    $raced = false;
    DB::listen(function (QueryExecuted $query) use ($user, &$raced) {
        if (! $raced && str_contains($query->sql, 'count(*)')) {
            $raced = true;
            Resume::factory()->for($user)->create();
        }
    });

    expect(fileErrorFrom(fn () => uploadResume($user)))->toBe(LIMIT_MESSAGE)
        ->and($raced)->toBeTrue()
        ->and($user->resumes()->count())->toBe(10)
        ->and(Resume::disk()->allFiles())->toEqualCanonicalizing($user->resumes()->pluck('file_path')->all());
});

it('removes the file and leaks no resume text when the save fails', function () {
    $user = User::factory()->create();
    $logged = collectLogs();
    breakResumeSaves();

    $caught = null;
    try {
        uploadResume($user);
    } catch (Throwable $e) {
        $caught = $e;
        report($e); // what Laravel does with an uncaught exception
    }

    expect($caught)->toBeInstanceOf(ResumeNotSaved::class)
        ->and($caught->getMessage())->toBe('The resume could not be saved.')
        ->and($caught->getPrevious())->toBeNull()
        ->and(Resume::disk()->allFiles())->toBe([])
        ->and(Resume::query()->count())->toBe(0);

    $log = implode("\n", $logged->getArrayCopy());
    expect($log)->toContain('Resume save failed')
        ->toContain('"sqlstate":"22001"') // value too long: the failure this test set up
        ->toContain($user->id)
        ->and($log)->not->toContain('Platypus');
});

it('saves no row when the file cannot be stored', function () {
    $disk = Mockery::mock(FilesystemAdapter::class);
    $disk->shouldReceive('putFileAs')->once()->andReturn(false);
    Storage::set(config('filesystems.resume_disk'), $disk);

    expect(fn () => uploadResume(User::factory()->create()))->toThrow(ResumeNotSaved::class)
        ->and(Resume::query()->count())->toBe(0);
});

it('logs the path of a file it could not remove', function (Closure $delete) {
    $disk = Mockery::mock(FilesystemAdapter::class);
    $disk->shouldReceive('putFileAs')->once()->andReturn('resumes/u/left-behind.pdf');
    $disk->shouldReceive('delete')->once()->with('resumes/u/left-behind.pdf')->andReturnUsing($delete);
    Storage::set(config('filesystems.resume_disk'), $disk);
    $user = User::factory()->create();
    $logged = collectLogs();
    breakResumeSaves();

    expect(fn () => uploadResume($user))->toThrow(ResumeNotSaved::class);

    $warnings = array_values(array_filter($logged->getArrayCopy(), fn (string $line) => str_starts_with($line, 'warning')));
    expect($warnings)->toHaveCount(1)
        ->and(stripslashes($warnings[0]))->toContain('resumes/u/left-behind.pdf')->toContain($user->id);
})->with([
    'delete returns false' => [fn () => false],
    'delete throws' => [fn () => throw new RuntimeException('disk offline')],
]);
