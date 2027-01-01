<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Resume;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * The original PDF of a resume, for its owner only (ADR 0010). The file has no public or
 * signed URL: this is the one way to get it, and it needs the owner's token.
 */
class ResumeFileController extends Controller
{
    public function __invoke(Resume $resume): StreamedResponse
    {
        Gate::authorize('download', $resume); // someone else's: 404 (ADR 0009)

        if (! Resume::disk()->exists($resume->file_path)) {
            Log::warning('Resume file missing', ['resume_id' => $resume->id, 'path' => $resume->file_path]);

            abort(404);
        }

        // Slashes aren't allowed in a file name here: Symfony would throw.
        $name = str_replace(['/', '\\'], '-', $resume->title).'.pdf';

        // Sent in pieces, so the whole file is never held in memory.
        return Resume::disk()->response($resume->file_path, $name, [
            'Content-Type' => 'application/pdf',
            'X-Content-Type-Options' => 'nosniff', // the browser must not guess another type
            'Cache-Control' => 'private, no-store', // keep no copies on shared computers
        ]);
    }
}
