<?php

namespace App\Enums;

/**
 * Where the job was found (spec §7.2). The values are stored in the database and sent
 * in JSON exactly as written here.
 */
enum ApplicationSource: string
{
    case LinkedIn = 'LinkedIn';
    case JobStreet = 'JobStreet';
    case CompanySite = 'Company site';
    case Referral = 'Referral';
    case Other = 'Other';
}
