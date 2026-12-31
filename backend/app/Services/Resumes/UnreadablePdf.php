<?php

namespace App\Services\Resumes;

use RuntimeException;
use Throwable;

/**
 * A PDF we can't use. The exception's own message is only the reason's name, because
 * exceptions may be logged and resume text must never be (spec §9.4).
 */
final class UnreadablePdf extends RuntimeException
{
    private function __construct(public readonly UnreadablePdfReason $reason, ?Throwable $cause)
    {
        parent::__construct($reason->name, 0, $cause);
    }

    public static function because(UnreadablePdfReason $reason, ?Throwable $cause = null): self
    {
        return new self($reason, $cause);
    }
}
