<?php

namespace App\Http\Requests\Resumes;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\UploadedFile;

/**
 * Input for POST /api/v1/resumes. Whether the PDF can be read, and the limit of 10 resumes,
 * are checked by ResumeUploader.
 */
class StoreResumeRequest extends FormRequest
{
    /** Also used by ApiExceptionRenderer, for uploads too big to reach this class. */
    public const TOO_LARGE = 'The resume must be a PDF of at most 2 MB.';

    /** Any logged-in user may upload resumes for themselves. */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, list<string>>
     */
    public function rules(): array
    {
        return [
            // mimetypes reads the file's bytes, so renaming another file to .pdf doesn't help.
            'file' => ['bail', 'required', 'file', 'mimetypes:application/pdf', 'max:2048'], // KB
            'title' => ['nullable', 'string', 'max:100'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'file.required' => 'Choose a PDF to upload.',
            'file.file' => 'Choose a PDF to upload.',
            'file.mimetypes' => 'The resume must be a PDF file.',
            'file.max' => self::TOO_LARGE,
            'file.uploaded' => $this->failedUploadMessage(),
        ];
    }

    /** The file arrived with an upload error: over PHP's own size limit, or cut off. */
    private function failedUploadMessage(): string
    {
        $file = $this->file('file');
        $error = $file instanceof UploadedFile ? $file->getError() : null;

        return in_array($error, [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)
            ? self::TOO_LARGE
            : "The upload didn't complete. Please try again.";
    }
}
