<?php

use App\Jobs\ScoreJobMatchesForProfile;
use App\Models\GraduateProfile;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Run once after upgrading: matching now starts by itself when a résumé or job
// changes, which does nothing for those already there.
Artisan::command('app:match-all', function () {
    $ids = GraduateProfile::has('primaryResume')->pluck('id');
    $ids->each(fn (int $id) => ScoreJobMatchesForProfile::dispatch($id));

    $this->info("Queued matching for {$ids->count()} ".str('graduate')->plural($ids->count()).'.');
})->purpose('Queue job matching for every graduate with a résumé');
