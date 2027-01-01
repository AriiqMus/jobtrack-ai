<?php

namespace App\Services\Resumes;

use RuntimeException;

/**
 * Saving an uploaded resume failed on our side. It never carries the original exception: a
 * database error's message includes the SQL with its values, so the whole resume text
 * would end up in the log (spec §9.4).
 */
final class ResumeNotSaved extends RuntimeException
{
    public function __construct()
    {
        parent::__construct('The resume could not be saved.');
    }
}
