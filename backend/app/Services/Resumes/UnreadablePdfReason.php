<?php

namespace App\Services\Resumes;

/**
 * Why a resume PDF was refused, and what to tell the user about it.
 */
enum UnreadablePdfReason
{
    case Locked;
    case Damaged;
    case TooLittleText;
    case TooMuchText;

    public function message(): string
    {
        return match ($this) {
            self::Locked => 'This PDF is password-protected or locked. Export a new copy without protection and upload it again.',
            self::Damaged => "This file couldn't be read as a PDF. Try exporting it again.",
            self::TooLittleText => "We couldn't find enough text in this PDF. Scanned resumes aren't supported yet; export it from Word or Google Docs as a PDF instead.",
            self::TooMuchText => 'This PDF has too much text for a resume. Upload a shorter version.',
        };
    }
}
