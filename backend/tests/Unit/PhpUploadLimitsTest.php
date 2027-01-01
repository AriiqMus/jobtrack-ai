<?php

/*
 * PHP rejects files over its own limits (2 MB by default) before Laravel sees them. Resumes
 * may be at most 2 MB, so PHP must allow more, or users would get PHP's vague upload error
 * and not our message.
 */

it('allows uploads above our 2 MB limit, so users get our message', function () {
    $hint = 'Set upload_max_filesize=8M and post_max_size=10M in '.(php_ini_loaded_file() ?: 'your php.ini');

    expect(ini_parse_quantity((string) ini_get('upload_max_filesize')))->toBeGreaterThanOrEqual(8 * 1024 * 1024, $hint)
        ->and(ini_parse_quantity((string) ini_get('post_max_size')))->toBeGreaterThanOrEqual(10 * 1024 * 1024, $hint);
});
