<?php

namespace Tests\Unit\Services;

use App\AI\AiManager;
use App\AI\DTO\MatchResult;
use App\Models\Company;
use App\Models\GraduateProfile;
use App\Models\JobMatchResult;
use App\Models\JobPosting;
use App\Models\Resume;
use App\Models\Skill;
use App\Models\User;
use App\Services\ResumeMatchingService;
use App\Services\VectorSearch;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ResumeMatchingServiceTest extends TestCase
{
    use RefreshDatabase;

    private function makeJobPosting(): JobPosting
    {
        $partner = User::factory()->create();
        $company = Company::factory()->for($partner, 'owner')->create();

        return JobPosting::factory()->for($company)->for($partner, 'postedBy')->create();
    }

    private function makeProfileWithResume(): array
    {
        $profile = GraduateProfile::factory()->for(User::factory()->create(), 'user')->create();
        $resume = Resume::factory()->for($profile)->create([
            'is_primary' => true,
            'extracted_text' => 'PHP Laravel backend developer',
        ]);

        return [$profile, $resume];
    }

    public function test_matching_a_job_to_candidates_upserts_a_match_result_per_shortlisted_resume(): void
    {
        $posting = $this->makeJobPosting();
        [$profile, $resume] = $this->makeProfileWithResume();

        $vectorSearch = $this->createMock(VectorSearch::class);
        $vectorSearch->method('nearestResumesToJob')->willReturn(collect([
            (object) ['resume_id' => $resume->id, 'graduate_profile_id' => $profile->id, 'similarity' => 0.87],
        ]));

        $aiManager = $this->createMock(AiManager::class);
        $aiManager->method('scoreWithFallback')->willReturn(
            new MatchResult(75, 'strong', 'Good fit', ['Docker'], ['PHP', 'Laravel'], 'groq')
        );

        $results = (new ResumeMatchingService($vectorSearch, $aiManager))->matchJobToCandidates($posting);

        $this->assertCount(1, $results);
        $this->assertDatabaseHas('job_match_results', [
            'job_posting_id' => $posting->id,
            'graduate_profile_id' => $profile->id,
            'resume_id' => $resume->id,
            'fit_score' => 75,
            'recommendation' => 'strong',
            'scored_by' => 'groq',
        ]);
        $this->assertEqualsWithDelta(0.87, $results->first()->similarity, 0.0001);
    }

    public function test_matching_a_job_persists_similarity_only_when_scoring_fails(): void
    {
        $posting = $this->makeJobPosting();
        [$profile, $resume] = $this->makeProfileWithResume();

        $vectorSearch = $this->createMock(VectorSearch::class);
        $vectorSearch->method('nearestResumesToJob')->willReturn(collect([
            (object) ['resume_id' => $resume->id, 'graduate_profile_id' => $profile->id, 'similarity' => 0.5],
        ]));

        $aiManager = $this->createMock(AiManager::class);
        $aiManager->method('scoreWithFallback')->willReturn(null);

        (new ResumeMatchingService($vectorSearch, $aiManager))->matchJobToCandidates($posting);

        $this->assertDatabaseHas('job_match_results', [
            'job_posting_id' => $posting->id,
            'graduate_profile_id' => $profile->id,
            'fit_score' => null,
            'scored_by' => null,
            'scored_at' => null,
        ]);
    }

    /**
     * Regression: a failed re-score used to write nulls over the existing
     * row, so one provider outage (a retired model, say) silently degraded
     * every previously-scored recommendation to "unscored" — and because the
     * job still completed, nothing surfaced that anything had gone wrong.
     */
    public function test_a_failed_rescore_keeps_the_previous_score(): void
    {
        $posting = $this->makeJobPosting();
        [$profile, $resume] = $this->makeProfileWithResume();

        $vectorSearch = $this->createMock(VectorSearch::class);
        $vectorSearch->method('nearestResumesToJob')->willReturn(collect([
            (object) ['resume_id' => $resume->id, 'graduate_profile_id' => $profile->id, 'similarity' => 0.91],
        ]));

        // First pass succeeds.
        $working = $this->createMock(AiManager::class);
        $working->method('scoreWithFallback')->willReturn(
            new MatchResult(82, 'strong', 'Strong overlap', ['Docker'], ['PHP'], 'groq')
        );
        (new ResumeMatchingService($vectorSearch, $working))->matchJobToCandidates($posting);

        // Second pass: the résumé changed, but the provider is down.
        $resume->update(['extracted_text' => 'PHP Laravel Docker developer']);
        $down = $this->createMock(AiManager::class);
        $down->method('scoreWithFallback')->willReturn(null);
        (new ResumeMatchingService($vectorSearch, $down))->matchJobToCandidates($posting);

        $match = JobMatchResult::where('job_posting_id', $posting->id)
            ->where('graduate_profile_id', $profile->id)
            ->firstOrFail();

        // The good score survives...
        $this->assertSame(82, $match->fit_score);
        $this->assertSame('strong', $match->recommendation);
        $this->assertSame('groq', $match->scored_by);
        $this->assertSame(['PHP'], $match->matched_skills);
        // ...while the fresh similarity from the vector stage is still recorded.
        $this->assertEqualsWithDelta(0.91, $match->similarity, 0.0001);
    }

    public function test_re_matching_the_same_pair_updates_rather_than_duplicates(): void
    {
        $posting = $this->makeJobPosting();
        [$profile, $resume] = $this->makeProfileWithResume();

        $vectorSearch = $this->createMock(VectorSearch::class);
        $vectorSearch->method('nearestResumesToJob')->willReturn(collect([
            (object) ['resume_id' => $resume->id, 'graduate_profile_id' => $profile->id, 'similarity' => 0.6],
        ]));

        $aiManager = $this->createMock(AiManager::class);
        $aiManager->method('scoreWithFallback')->willReturn(
            new MatchResult(40, 'weak', 'first pass', [], [], 'groq'),
            new MatchResult(90, 'strong', 'second pass', [], ['PHP'], 'gemini'),
        );

        $service = new ResumeMatchingService($vectorSearch, $aiManager);
        $service->matchJobToCandidates($posting);
        $resume->update(['extracted_text' => 'PHP Laravel Docker developer']);
        $service->matchJobToCandidates($posting);

        $this->assertSame(1, JobMatchResult::where([
            'job_posting_id' => $posting->id,
            'graduate_profile_id' => $profile->id,
        ])->count());
        $this->assertDatabaseHas('job_match_results', ['fit_score' => 90, 'scored_by' => 'gemini']);
    }

    public function test_matching_a_profile_to_jobs_upserts_a_match_result_per_shortlisted_job(): void
    {
        $posting = $this->makeJobPosting();
        [$profile, $resume] = $this->makeProfileWithResume();

        $vectorSearch = $this->createMock(VectorSearch::class);
        $vectorSearch->method('nearestJobsToProfile')->willReturn(collect([
            (object) ['job_posting_id' => $posting->id, 'similarity' => 0.7],
        ]));

        $aiManager = $this->createMock(AiManager::class);
        $aiManager->method('scoreWithFallback')->willReturn(
            new MatchResult(60, 'moderate', 'decent fit', ['AWS'], ['PHP'], 'gemini')
        );

        $results = (new ResumeMatchingService($vectorSearch, $aiManager))->matchProfileToJobs($profile);

        $this->assertCount(1, $results);
        $this->assertDatabaseHas('job_match_results', [
            'job_posting_id' => $posting->id,
            'graduate_profile_id' => $profile->id,
            'resume_id' => $resume->id,
            'fit_score' => 60,
        ]);
    }

    public function test_matching_a_profile_without_a_primary_resume_returns_empty(): void
    {
        $profile = GraduateProfile::factory()->for(User::factory()->create(), 'user')->create();

        $vectorSearch = $this->createMock(VectorSearch::class);
        $vectorSearch->expects($this->never())->method('nearestJobsToProfile');

        $aiManager = $this->createMock(AiManager::class);

        $results = (new ResumeMatchingService($vectorSearch, $aiManager))->matchProfileToJobs($profile);

        $this->assertTrue($results->isEmpty());
    }

    /**
     * Regression: every run re-scored finished pairs, which used up the AI
     * plans' daily limits before the unscored ones were reached.
     */
    public function test_an_unchanged_pair_is_scored_only_once(): void
    {
        $posting = $this->makeJobPosting();
        $posting->skills()->attach($this->skillIds('PHP', 'Docker'), ['is_required' => true]);
        [$profile, $resume] = $this->makeProfileWithResume();
        $profile->skills()->attach($this->skillIds('Laravel', 'Git'));

        $aiManager = $this->createMock(AiManager::class);
        $aiManager->expects($this->once())->method('scoreWithFallback')->willReturn($this->score(75));

        (new ResumeMatchingService($this->shortlist($profile, $resume, 0.6), $aiManager))->matchJobToCandidates($posting);
        // The same skills saved again in another order is not a change.
        $profile->skills()->detach();
        $profile->skills()->attach(array_reverse($this->skillIds('Laravel', 'Git')));
        (new ResumeMatchingService($this->shortlist($profile, $resume, 0.8), $aiManager))->matchJobToCandidates($posting);

        $match = JobMatchResult::sole();
        $this->assertSame(75, $match->fit_score);
        $this->assertEqualsWithDelta(0.8, $match->similarity, 0.0001);
    }

    public function test_a_change_to_the_resume_profile_or_job_scores_the_pair_again(): void
    {
        $posting = $this->makeJobPosting();
        [$profile, $resume] = $this->makeProfileWithResume();

        $changes = [
            'first run' => fn () => null,
            'resume' => fn () => $resume->update(['extracted_text' => 'Java developer']),
            'profile' => fn () => $profile->update(['headline' => 'Site reliability engineer']),
            'profile skill' => fn () => $profile->skills()->attach($this->skillIds('Terraform')),
            'job text' => fn () => $posting->update(['description' => 'Runs the data platform.']),
            'required skill' => fn () => $posting->skills()->attach($this->skillIds('Kafka'), ['is_required' => true]),
        ];

        foreach ($changes as $what => $change) {
            $change();
            $aiManager = $this->createMock(AiManager::class);
            $calls = 0;
            $aiManager->method('scoreWithFallback')->willReturnCallback(function () use (&$calls) {
                $calls++;

                return $this->score(75);
            });

            (new ResumeMatchingService($this->shortlist($profile, $resume), $aiManager))->matchJobToCandidates($posting->fresh());

            $this->assertSame(1, $calls, "after a change to: {$what}");
        }
    }

    public function test_a_pair_that_failed_to_score_is_tried_again(): void
    {
        $posting = $this->makeJobPosting();
        [$profile, $resume] = $this->makeProfileWithResume();

        $aiManager = $this->createMock(AiManager::class);
        $aiManager->expects($this->exactly(2))->method('scoreWithFallback')
            ->willReturnOnConsecutiveCalls(null, $this->score(75));

        $service = new ResumeMatchingService($this->shortlist($profile, $resume), $aiManager);
        $service->matchJobToCandidates($posting);
        $service->matchJobToCandidates($posting);

        $this->assertSame(75, JobMatchResult::sole()->fit_score);
    }

    /** So a limited AI plan is spent on graduates who have no score at all. */
    public function test_unscored_pairs_are_scored_before_changed_ones(): void
    {
        [$scored, $unscored] = [$this->makeJobPosting(), $this->makeJobPosting()];
        $unscored->update(['title' => 'Unscored job']);
        [$profile, $resume] = $this->makeProfileWithResume();
        JobMatchResult::create([
            'job_posting_id' => $scored->id, 'graduate_profile_id' => $profile->id,
            'resume_id' => $resume->id, 'similarity' => 0.9, 'fit_score' => 50, 'scored_by' => 'groq',
        ]);

        $vectorSearch = $this->createMock(VectorSearch::class);
        $vectorSearch->method('nearestJobsToProfile')->willReturn(collect([
            (object) ['job_posting_id' => $scored->id, 'similarity' => 0.9],
            (object) ['job_posting_id' => $unscored->id, 'similarity' => 0.4],
        ]));

        $jobs = [];
        $aiManager = $this->createMock(AiManager::class);
        $aiManager->method('scoreWithFallback')->willReturnCallback(function ($candidate, $job) use (&$jobs) {
            $jobs[] = $job;

            return $this->score(75);
        });

        (new ResumeMatchingService($vectorSearch, $aiManager))->matchProfileToJobs($profile);

        $this->assertCount(2, $jobs);
        $this->assertStringContainsString('Unscored job', $jobs[0]);
    }

    private function score(int $fit): MatchResult
    {
        return new MatchResult($fit, 'strong', 'Good fit', [], ['PHP'], 'groq');
    }

    private function shortlist(GraduateProfile $profile, Resume $resume, float $similarity = 0.6): VectorSearch
    {
        $vectorSearch = $this->createMock(VectorSearch::class);
        $vectorSearch->method('nearestResumesToJob')->willReturn(collect([
            (object) ['resume_id' => $resume->id, 'graduate_profile_id' => $profile->id, 'similarity' => $similarity],
        ]));

        return $vectorSearch;
    }

    /** @return array<int, int> */
    private function skillIds(string ...$names): array
    {
        return array_map(fn ($name) => Skill::firstOrCreate(['slug' => Skill::slugFor($name)], ['name' => $name])->id, $names);
    }
}
