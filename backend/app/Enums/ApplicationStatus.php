<?php

namespace App\Enums;

/**
 * Where an application is in the pipeline (spec FR-05). The values are stored in the
 * database and sent in JSON exactly as written here.
 */
enum ApplicationStatus: string
{
    case Saved = 'Saved';
    case Applied = 'Applied';
    case Interview = 'Interview';
    case Offer = 'Offer';
    case Rejected = 'Rejected';
    case Withdrawn = 'Withdrawn';
}
