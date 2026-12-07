<?php

use Illuminate\Support\Facades\Schedule;

// Delete Sanctum tokens that expired more than a day ago, so the table doesn't grow forever.
Schedule::command('sanctum:prune-expired --hours=24')->daily();
