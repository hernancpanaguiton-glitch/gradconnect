<?php

namespace App\Jobs;

use App\Models\Resume;
use App\Services\CareerHistoryExtractor;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/** Finds jobs and achievements in an uploaded résumé for the graduate to review. */
class ExtractCareerHistory implements ShouldQueue
{
    use Queueable;

    // The graduate can ask again; a silent retry would only cost AI calls.
    public int $tries = 1;

    public int $timeout = 90;

    public function __construct(public int $resumeId) {}

    public function handle(CareerHistoryExtractor $extractor): void
    {
        $resume = Resume::find($this->resumeId);

        if ($resume === null) {
            return;
        }

        $found = $extractor->extract($resume);

        $resume->update([
            'career_status' => match (true) {
                $found === null => 'failed',
                $found['jobs'] === [] && $found['achievements'] === [] => 'none',
                default => 'ready',
            },
            'career_suggestions' => $found,
        ]);
    }

    public function failed(?\Throwable $e): void
    {
        Resume::whereKey($this->resumeId)->update(['career_status' => 'failed']);
    }
}
