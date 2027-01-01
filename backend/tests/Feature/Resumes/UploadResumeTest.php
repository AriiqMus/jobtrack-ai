<?php

use App\Enums\ResumeParseStatus;
use App\Models\Resume;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Symfony\Component\HttpFoundation\Response;

use function Pest\Laravel\post;

uses(RefreshDatabase::class);

/*
 * POST /api/v1/resumes: upload a PDF as the logged-in user. Every refusal is a 422 with
 * a message the user can act on, and leaves neither a file nor a row.
 */

beforeEach(fn () => Storage::fake(config('filesystems.resume_disk')));

/**
 * @param  array<string, mixed>  $fields
 * @return TestResponse<Response>
 */
function postResume(array $fields): TestResponse
{
    return post('/api/v1/resumes', $fields, ['Accept' => 'application/json']);
}

function signInForUpload(): User
{
    $user = User::factory()->create();
    Sanctum::actingAs($user);

    return $user;
}

it('uploads a resume', function () {
    $user = signInForUpload();

    $response = postResume(['file' => pdfUpload(), 'title' => 'Backend CV'])
        ->assertCreated()
        ->assertJsonPath('data.title', 'Backend CV')
        ->assertJsonPath('data.is_active', true)
        ->assertJsonPath('data.parse_status', 'Pending')
        ->assertJsonPath('data.parsed_data', null);

    // Exactly these keys: never file_path or user_id.
    expect(array_keys($response->json('data')))->toBe([
        'id', 'title', 'is_active', 'parse_status', 'parsed_data', 'raw_text', 'created_at', 'updated_at',
    ])->and($response->json('data.raw_text'))->toContain('Platypus Cloud Platform');

    $resume = Resume::query()->findOrFail($response->json('data.id'));
    expect($resume->user_id)->toBe($user->id);
    Resume::disk()->assertExists($resume->file_path);
});

it('names the resume after the file when no title is sent', function (array $fields) {
    signInForUpload();

    postResume(['file' => pdfUpload(clientName: 'My CV.pdf'), ...$fields])
        ->assertCreated()
        ->assertJsonPath('data.title', 'My CV');
})->with([
    'missing' => [[]],
    'blank' => [['title' => '   ']],
]);

it('ignores fields the client may not set', function () {
    $user = signInForUpload();

    $id = postResume([
        'file' => pdfUpload(),
        'user_id' => User::factory()->create()->id,
        'is_active' => '0',
        'parse_status' => 'Done',
        'file_path' => 'x',
        'raw_text' => 'x',
    ])->assertCreated()->json('data.id');

    $resume = Resume::query()->findOrFail($id);
    expect($resume->user_id)->toBe($user->id)
        ->and($resume->is_active)->toBeTrue()
        ->and($resume->parse_status)->toBe(ResumeParseStatus::Pending)
        ->and($resume->file_path)->toStartWith("resumes/{$user->id}/")
        ->and($resume->raw_text)->toContain('Platypus');
});

it('refuses each bad upload with its message and stores nothing', function (Closure $file, string $message) {
    signInForUpload();

    postResume(array_filter(['file' => $file()]))
        ->assertUnprocessable()
        ->assertJsonPath('error.code', 'validation_error')
        ->assertJsonPath('error.fields', ['file' => [$message]]);

    expect(Resume::disk()->allFiles())->toBe([])
        ->and(Resume::query()->count())->toBe(0);
})->with([
    'no file' => [fn () => null, 'Choose a PDF to upload.'],
    'text in place of a file' => [fn () => 'cv.pdf', 'Choose a PDF to upload.'],
    // A real Python file, so the type is read from its bytes and not from its name.
    'another type named .pdf' => [fn () => pdfUpload('make_fixtures.py'), 'The resume must be a PDF file.'],
    'over 2 MB' => [
        fn () => UploadedFile::fake()->create('big.pdf', 2049, 'application/pdf'),
        'The resume must be a PDF of at most 2 MB.',
    ],
    "over PHP's own limit" => [fn () => failedUpload(UPLOAD_ERR_INI_SIZE), 'The resume must be a PDF of at most 2 MB.'],
    "over the form's limit" => [fn () => failedUpload(UPLOAD_ERR_FORM_SIZE), 'The resume must be a PDF of at most 2 MB.'],
    'cut off halfway' => [fn () => failedUpload(UPLOAD_ERR_PARTIAL), "The upload didn't complete. Please try again."],
    'scanned' => [
        fn () => pdfUpload('scanned.pdf'),
        "We couldn't find enough text in this PDF. Scanned resumes aren't supported yet; export it from Word or Google Docs as a PDF instead.",
    ],
    'locked' => [
        fn () => pdfUpload('locked.pdf'),
        'This PDF is password-protected or locked. Export a new copy without protection and upload it again.',
    ],
    'damaged' => [fn () => pdfUpload('damaged.pdf'), "This file couldn't be read as a PDF. Try exporting it again."],
]);

function failedUpload(int $error): UploadedFile
{
    return new UploadedFile(fixture('pdfs/normal.pdf'), 'cv.pdf', 'application/pdf', $error, true);
}

it('refuses an eleventh resume', function () {
    $user = signInForUpload();
    Resume::factory()->for($user)->count(10)->create();

    postResume(['file' => pdfUpload()])
        ->assertUnprocessable()
        ->assertJsonPath('error.fields.file', ['You can keep up to 10 resumes. Delete one to upload another.']);
});

it('accepts a title of 100 characters and refuses 101', function () {
    signInForUpload();

    postResume(['file' => pdfUpload(), 'title' => str_repeat('é', 101)])
        ->assertUnprocessable()
        ->assertJsonStructure(['error' => ['fields' => ['title']]])
        ->assertJsonMissingPath('error.fields.file');
    expect(Resume::query()->count())->toBe(0);

    postResume(['file' => pdfUpload(), 'title' => str_repeat('é', 100)])->assertCreated();
});

it('limits uploads to 20 an hour per user', function () {
    signInForUpload();

    // Refused uploads count too. These are quick, because there's no file to read.
    for ($i = 0; $i < 20; $i++) {
        postResume([])->assertUnprocessable();
    }

    postResume(['file' => pdfUpload()])
        ->assertTooManyRequests()
        ->assertJsonPath('error.code', 'too_many_requests')
        ->assertHeader('Retry-After');

    signInForUpload(); // someone else still can
    postResume(['file' => pdfUpload()])->assertCreated();
});

it('needs a token', function () {
    postResume(['file' => pdfUpload()])
        ->assertUnauthorized()
        ->assertJsonPath('error.code', 'unauthenticated');

    expect(Resume::disk()->allFiles())->toBe([]);
});
