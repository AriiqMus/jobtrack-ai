<?php

use App\Enums\ApplicationSource;
use App\Enums\ApplicationStatus;
use App\Enums\ResumeParseStatus;

/*
 * The stored and JSON values must be exactly the strings in spec §7.2: the frontend,
 * filters and dashboard all compare against them.
 */

it('uses the spec status values', function () {
    expect(array_column(ApplicationStatus::cases(), 'value'))
        ->toBe(['Saved', 'Applied', 'Interview', 'Offer', 'Rejected', 'Withdrawn']);
});

it('uses the spec source values', function () {
    expect(array_column(ApplicationSource::cases(), 'value'))
        ->toBe(['LinkedIn', 'JobStreet', 'Company site', 'Referral', 'Other']);
});

it('uses the spec resume parse status values', function () {
    expect(array_column(ResumeParseStatus::cases(), 'value'))
        ->toBe(['Pending', 'Processing', 'Done', 'Failed']);
});
