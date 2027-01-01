<?php

namespace App\Services\Resumes;

use App\Models\Resume;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Takes an uploaded PDF to a saved resume: read it, store the file, save the row. If the
 * save fails, the stored file is removed again.
 */
final class ResumeUploader
{
    public const MAX_RESUMES_PER_USER = 10;

    private const MAX_TITLE_LENGTH = 100;

    public function __construct(private readonly PdfTextExtractor $extractor) {}

    /**
     * @throws ValidationException when the user has too many resumes or the PDF can't be used
     * @throws ResumeNotSaved when storing or saving fails
     */
    public function upload(User $user, UploadedFile $file, ?string $title): Resume
    {
        // Checked again in save(). This first check only avoids reading a PDF for nothing.
        $this->ensureRoomForOneMore($user);

        $text = $this->readText($user, $file);

        $path = Resume::disk()->putFileAs("resumes/{$user->id}", $file, Str::uuid().'.pdf');
        if ($path === false) {
            throw new ResumeNotSaved;
        }

        try {
            return $this->save($user, $path, $this->titleFor($file, $title), $text);
        } catch (ValidationException $e) {
            $this->removeFile($user, $path);

            throw $e;
        } catch (Throwable $e) {
            $this->removeFile($user, $path);

            // Never $e itself or its message: see ResumeNotSaved.
            Log::error('Resume save failed', [
                'user_id' => $user->id,
                'path' => $path,
                'exception' => $e::class,
                'sqlstate' => $e instanceof QueryException ? $e->getCode() : null,
            ]);

            throw new ResumeNotSaved;
        }
    }

    private function readText(User $user, UploadedFile $file): string
    {
        try {
            return $this->extractor->extract($file->getPathname());
        } catch (UnreadablePdf $e) {
            if ($e->reason === UnreadablePdfReason::Damaged) {
                // To help with "my PDF won't upload". The class only: a message could quote the file.
                Log::info('Unreadable PDF', [
                    'user_id' => $user->id,
                    'exception' => $e->getPrevious() !== null ? $e->getPrevious()::class : null,
                ]);
            }

            throw ValidationException::withMessages(['file' => $e->reason->message()]);
        }
    }

    /**
     * The user's row is locked (SELECT ... FOR UPDATE), so this user's uploads and
     * activations happen one at a time. Otherwise two uploads could both count 9 resumes,
     * or both find no active one. The slow work is already done by now.
     */
    private function save(User $user, string $path, string $title, string $text): Resume
    {
        return DB::transaction(function () use ($user, $path, $title, $text): Resume {
            User::query()->lockForUpdate()->findOrFail($user->id);
            $this->ensureRoomForOneMore($user);

            $resume = new Resume(['title' => $title, 'file_path' => $path, 'raw_text' => $text]);
            $resume->user_id = $user->id; // not fillable, so set directly
            $resume->is_active = $user->resumes()->where('is_active', true)->doesntExist();
            $resume->save();

            return $resume;
        });
    }

    private function ensureRoomForOneMore(User $user): void
    {
        if ($user->resumes()->count() >= self::MAX_RESUMES_PER_USER) {
            throw ValidationException::withMessages([
                'file' => 'You can keep up to '.self::MAX_RESUMES_PER_USER.' resumes. Delete one to upload another.',
            ]);
        }
    }

    /**
     * The given title, or else the file's name without .pdf, or else "Resume". The name
     * comes from the user's computer: it is only ever shown, never used in a path.
     */
    private function titleFor(UploadedFile $file, ?string $title): string
    {
        $title = $this->oneCleanLine((string) $title);

        if ($title === '') {
            $name = $this->oneCleanLine($file->getClientOriginalName());
            $title = trim((string) preg_replace('/\.pdf$/i', '', $name));
        }

        $title = trim(mb_substr($title, 0, self::MAX_TITLE_LENGTH));

        return $title === '' ? 'Resume' : $title;
    }

    /** Postgres refuses invalid UTF-8 and NUL bytes, and a title has no use for line breaks. */
    private function oneCleanLine(string $value): string
    {
        return trim((string) preg_replace('/[\p{Cc}\s]+/u', ' ', mb_scrub($value, 'UTF-8')));
    }

    private function removeFile(User $user, string $path): void
    {
        try {
            $removed = Resume::disk()->delete($path);
        } catch (Throwable) {
            $removed = false;
        }

        if (! $removed) {
            Log::warning('Could not remove the file of a resume that was not saved', [
                'user_id' => $user->id,
                'path' => $path,
            ]);
        }
    }
}
