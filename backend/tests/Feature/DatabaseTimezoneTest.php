<?php

use Illuminate\Support\Facades\DB;

/*
 * Every timestamp is stored in UTC. Laravel sends timestamps to Postgres without an
 * offset, so the session timezone decides what they mean: it must be UTC. Only the
 * date "today" for date_applied uses the users' timezone (Kuala Lumpur).
 */

it('talks to Postgres in UTC', function () {
    expect(DB::selectOne('SHOW timezone')->TimeZone)->toBe('UTC');
});

it('keeps the app in UTC and users in Kuala Lumpur', function () {
    expect(config('app.timezone'))->toBe('UTC')
        ->and(config('app.user_timezone'))->toBe('Asia/Kuala_Lumpur');
});
