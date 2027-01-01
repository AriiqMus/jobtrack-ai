<?php

use App\Models\Resume;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;

use function Pest\Laravel\getJson;

uses(RefreshDatabase::class);

/*
 * GET /api/v1/resumes/{id}/file: the original PDF, for its owner only.
 */

beforeEach(fn () => Storage::fake(config('filesystems.resume_disk')));

it('streams the PDF to its owner with safe headers', function () {
    $user = User::factory()->create();
    $resume = Resume::factory()->for($user)->create(['title' => 'Backend CV']);
    $pdf = (string) file_get_contents(fixture('pdfs/normal.pdf'));
    Resume::disk()->put($resume->file_path, $pdf);
    Sanctum::actingAs($user);

    $response = getJson("/api/v1/resumes/{$resume->id}/file")
        ->assertOk()
        ->assertHeader('Content-Type', 'application/pdf')
        ->assertHeader('Content-Length', (string) strlen($pdf))
        ->assertHeader('Content-Disposition', 'inline; filename="Backend CV.pdf"')
        ->assertHeader('X-Content-Type-Options', 'nosniff');

    expect($response->streamedContent() === $pdf)->toBeTrue()
        ->and($response->headers->get('Cache-Control'))->toContain('private')->toContain('no-store');
});

it('builds a valid file name from any title', function (string $title, string $fullName) {
    $user = User::factory()->create();
    $resume = Resume::factory()->for($user)->create(['title' => $title]);
    Sanctum::actingAs($user);

    $header = (string) getJson("/api/v1/resumes/{$resume->id}/file")
        ->assertOk()
        ->headers->get('Content-Disposition');

    // A plain ASCII name for old clients, and the full one, percent-encoded, for the rest.
    expect($header)->toMatch('/^inline; filename=("(?:[\x20-\x21\x23-\x24\x26-\x5B\x5D-\x7E]|\\\\["\\\\])+"|[\w.-]+); filename\*=utf-8\'\'[\w.~!%-]+$/')
        ->and(rawurldecode(explode("utf-8''", $header)[1]))->toBe($fullName);
})->with([
    'accents, Chinese and quotes' => ['Résumé 中文 "v2"', 'Résumé 中文 "v2".pdf'],
    'a percent sign' => ['100% fit', '100% fit.pdf'],
    'only emoji' => ['🚀🚀', '🚀🚀.pdf'],
]);

it('replaces slashes in the title, which a file name cannot have', function () {
    $user = User::factory()->create();
    $resume = Resume::factory()->for($user)->create(['title' => 'Backend/Frontend\\CV']);
    Sanctum::actingAs($user);

    getJson("/api/v1/resumes/{$resume->id}/file")
        ->assertOk()
        ->assertHeader('Content-Disposition', 'inline; filename=Backend-Frontend-CV.pdf');

    expect($resume->fresh()->title)->toBe('Backend/Frontend\\CV');
});

it('returns 404 and logs a warning when the file is missing from the disk', function () {
    $user = User::factory()->create();
    $resume = Resume::factory()->for($user)->create();
    Resume::disk()->delete($resume->file_path);
    Sanctum::actingAs($user);
    $log = Log::spy();

    getJson("/api/v1/resumes/{$resume->id}/file")
        ->assertNotFound()
        ->assertExactJson(['error' => ['code' => 'not_found', 'message' => 'Not found.']]);

    $log->shouldHaveReceived('warning')
        ->once()
        ->with('Resume file missing', ['resume_id' => $resume->id, 'path' => $resume->file_path]);
});

it("returns 404 for another user's resume", function () {
    $someoneElses = Resume::factory()->create();
    Sanctum::actingAs(User::factory()->create());

    getJson("/api/v1/resumes/{$someoneElses->id}/file")
        ->assertNotFound()
        ->assertExactJson(['error' => ['code' => 'not_found', 'message' => 'Not found.']]);
});
