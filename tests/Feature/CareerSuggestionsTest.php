<?php

namespace Tests\Feature;

use App\Jobs\ExtractCareerHistory;
use App\Jobs\GenerateResumeEmbedding;
use App\Jobs\ScoreJobMatchesForProfile;
use App\Models\GraduateProfile;
use App\Models\Resume;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

/**
 * Jobs and achievements read from an uploaded résumé. The AI proposes; only
 * the graduate adds anything to the records the dean's figures come from.
 */
class CareerSuggestionsTest extends TestCase
{
    use RefreshDatabase;

    private const TEXT = "Web Developer, Acme\nSoftware Inc. Jan 2022 - Mar 2024\nIntern at Globex, 2021\nBest Capstone Award, UCLM";

    private const FOUND = [
        'jobs' => [
            ['job_title' => 'Web Developer', 'company_name' => 'Acme Software Inc.', 'employment_type' => 'full_time', 'start_date' => '2022-01', 'end_date' => '2024-03', 'is_current' => false, 'location' => null],
            ['job_title' => 'Intern', 'company_name' => 'Globex', 'employment_type' => 'summer thing', 'start_date' => '2021', 'end_date' => null, 'is_current' => false],
        ],
        'achievements' => [['title' => 'Best Capstone Award', 'issuer' => 'UCLM', 'date' => null]],
    ];

    private User $user;

    private Resume $resume;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolePermissionSeeder::class);
        config(['services.gemini.api_key' => 'test-key']);

        $this->user = User::factory()->alumni()->create();
        $profile = GraduateProfile::factory()->for($this->user, 'user')->create();
        $this->resume = Resume::factory()->for($profile)->create(['is_primary' => true, 'source' => 'uploaded', 'extracted_text' => self::TEXT]);
    }

    /** @param array<string, mixed>|null $reply */
    private function aiFinds(?array $reply): void
    {
        Http::fake(['*' => $reply === null ? Http::response([], 503)
            : Http::response(['candidates' => [['content' => ['parts' => [['text' => json_encode($reply)]]]]]])]);
        ExtractCareerHistory::dispatchSync($this->resume->id);
    }

    private function page(): array
    {
        return $this->actingAs($this->user->fresh())->get(route('career-progression'))->assertOk()->viewData('page')['props'];
    }

    public function test_found_jobs_are_offered_but_not_saved(): void
    {
        $this->aiFinds(self::FOUND);

        $offer = $this->page()['suggestions'];
        $this->assertSame('ready', $offer['status']);
        $this->assertSame(['Web Developer', 'Intern'], array_column($offer['jobs'], 'job_title'));
        // Months and years become dates; a type we do not have becomes ours.
        $this->assertSame(['2022-01-01', '2024-03-01'], [$offer['jobs'][0]['start_date'], $offer['jobs'][0]['end_date']]);
        $this->assertSame(['2021-01-01', 'full_time'], [$offer['jobs'][1]['start_date'], $offer['jobs'][1]['employment_type']]);
        $this->assertSame('Best Capstone Award', $offer['achievements'][0]['title']);

        $this->assertDatabaseCount('employment_records', 0);
        $this->assertDatabaseCount('achievements', 0);
    }

    public function test_the_graduate_edits_and_saves_what_is_right(): void
    {
        $this->aiFinds(self::FOUND);
        $job = ['job_title' => 'Senior Web Developer'] + $this->page()['suggestions']['jobs'][0];

        $this->actingAs($this->user)->post(route('career-suggestions.store', $this->resume), ['jobs' => [$job], 'achievements' => []])
            ->assertSessionHasNoErrors();

        $this->assertDatabaseCount('employment_records', 1);
        $this->assertDatabaseHas('employment_records', ['job_title' => 'Senior Web Developer', 'company_name' => 'Acme Software Inc.']);
        // What they left unticked is not offered again.
        $this->assertSame('done', $this->page()['suggestions']['status']);
    }

    public function test_entries_already_on_the_profile_are_not_offered(): void
    {
        $this->aiFinds(self::FOUND);
        $this->user->graduateProfile->employmentRecords()->create(['job_title' => 'web developer', 'company_name' => 'ACME Software, Inc', 'employment_type' => 'full_time']);
        $this->user->graduateProfile->achievements()->create(['title' => 'Best capstone award']);

        $offer = $this->page()['suggestions'];
        $this->assertSame(['Intern'], array_column($offer['jobs'], 'job_title'));
        $this->assertSame([], $offer['achievements']);
    }

    public function test_an_employer_the_resume_never_mentions_is_dropped(): void
    {
        $this->aiFinds(['jobs' => [['job_title' => 'CEO', 'company_name' => 'Invented Corp']], 'achievements' => [['title' => 'Nobel Prize']]]);

        $this->assertSame('none', $this->page()['suggestions']['status']);
    }

    public function test_broken_replies_and_dates_do_no_harm(): void
    {
        $this->aiFinds(['jobs' => ['nonsense', ['company_name' => 'Globex'], [
            'job_title' => 'Intern', 'company_name' => 'Globex', 'start_date' => 'sometime', 'end_date' => '2021-99',
        ], ['job_title' => 'Web Developer', 'company_name' => 'Acme Software Inc.', 'start_date' => '2024', 'end_date' => '2020']], 'achievements' => 'none']);

        $jobs = $this->page()['suggestions']['jobs'];
        $this->assertCount(2, $jobs);
        $this->assertSame([null, null], [$jobs[0]['start_date'], $jobs[0]['end_date']]);
        // An end before the start is a misreading; the form would refuse it.
        $this->assertSame(['2024-01-01', null], [$jobs[1]['start_date'], $jobs[1]['end_date']]);
    }

    public function test_an_outage_is_reported_and_can_be_tried_again(): void
    {
        $this->aiFinds(null);
        $this->assertSame('failed', $this->page()['suggestions']['status']);

        Queue::fake();
        $this->actingAs($this->user)->post(route('career-suggestions.scan', $this->resume))->assertSessionHasNoErrors();

        Queue::assertPushed(ExtractCareerHistory::class);
        $this->assertSame('reading', $this->page()['suggestions']['status']);
    }

    public function test_a_resume_is_read_once_not_on_every_profile_save(): void
    {
        Queue::fake();
        $this->resume->queueProcessing();
        Queue::assertPushedWithChain(GenerateResumeEmbedding::class, [
            new ExtractCareerHistory($this->resume->id), new ScoreJobMatchesForProfile($this->resume->graduate_profile_id),
        ]);

        Queue::fake();
        $this->resume->update(['career_status' => 'done']);
        $this->resume->queueProcessing();
        Queue::assertPushedWithChain(GenerateResumeEmbedding::class, [new ScoreJobMatchesForProfile($this->resume->graduate_profile_id)]);
    }

    public function test_a_resume_built_from_the_profile_has_nothing_to_add(): void
    {
        $this->resume->update(['source' => 'built']);

        $this->assertNull($this->page()['suggestions']);
    }

    public function test_bad_entries_are_refused_and_nothing_is_saved(): void
    {
        $this->aiFinds(self::FOUND);

        $this->actingAs($this->user)->post(route('career-suggestions.store', $this->resume), [
            'jobs' => [self::FOUND['jobs'][0], ['job_title' => '', 'company_name' => 'Globex', 'employment_type' => 'full_time']], 'achievements' => [],
        ])->assertSessionHasErrors('jobs.1.job_title');

        $this->assertDatabaseCount('employment_records', 0);
        $this->assertSame('ready', $this->page()['suggestions']['status']);
    }

    public function test_another_graduates_resume_is_off_limits(): void
    {
        $other = User::factory()->alumni()->create();
        GraduateProfile::factory()->for($other, 'user')->create();

        $this->actingAs($other)->post(route('career-suggestions.store', $this->resume), ['jobs' => [], 'achievements' => []])->assertForbidden();
        $this->actingAs($other)->post(route('career-suggestions.scan', $this->resume))->assertForbidden();
    }
}
