<?php

namespace App\Jobs;

use App\Models\GraduateProfile;
use App\Models\JobPosting;
use App\Services\ResumeMatchingService;
use Illuminate\Contracts\Queue\ShouldBeUniqueUntilProcessing;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

// Unique until it starts: a run costs up to 20 AI calls, and several saves in
// a row need only one. A change made during a run still queues the next.
class ScoreJobMatchesForProfile implements ShouldBeUniqueUntilProcessing, ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    /** Frees the lock if a queued run is ever lost. */
    public int $uniqueFor = 900;

    // Must exceed ai.matching.time_budget, and queue retry_after must
    // exceed this, or a slow run is handed to a second worker while the
    // first is still going.
    public int $timeout = 300;

    /** @var array<int, int> */
    public array $backoff = [10, 30, 60];

    public function __construct(public int $graduateProfileId) {}

    public function uniqueId(): string
    {
        return (string) $this->graduateProfileId;
    }

    public function handle(ResumeMatchingService $matchingService): void
    {
        $profile = GraduateProfile::find($this->graduateProfileId);

        if (! $profile) {
            return;
        }

        // Self-heal: ranking needs the primary resume's embedding. If it hasn't
        // been generated yet, do it now so "Refresh recommendations" works.
        $resume = $profile->primaryResume;

        if ($resume && $resume->embedding_status !== 'done') {
            GenerateResumeEmbedding::dispatchSync($resume->id);
        }

        // The same for jobs: one without an embedding (seeded, or posted while
        // the AI was down) is invisible to the search below.
        JobPosting::open()->where('embedding_status', '!=', 'done')->latest()->limit(20)->pluck('id')
            ->each(fn (int $id) => GenerateJobPostingEmbedding::dispatchSync($id));

        $matchingService->matchProfileToJobs($profile);
    }
}
