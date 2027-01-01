<?php

namespace App\Enums;

/**
 * How far the AI has got with reading a resume (spec §7.2). Everything stays Pending until
 * Week 6 adds the AI. The values are stored in the database exactly as written here.
 */
enum ResumeParseStatus: string
{
    case Pending = 'Pending';
    case Processing = 'Processing';
    case Done = 'Done';
    case Failed = 'Failed';
}
