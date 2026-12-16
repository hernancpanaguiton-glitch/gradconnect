<?php

namespace Tests\Feature;

use App\Jobs\ExtractCareerHistory;
use App\Jobs\GenerateJobPostingEmbedding;
use App\Jobs\GenerateResumeEmbedding;
use App\Jobs\ScoreJobMatchesForJob;
use App\Jobs\ScoreJobMatchesForProfile;
use App\Models\Company;
use App\Models\GraduateProfile;
use App\Models\JobPosting;
use App\Models\Resume;
use App\Models\Skill;
use App\Models\User;
use App\Services\EmbeddingService;
use App\Services\VectorSearch;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * Matching used to start only from the two "refresh" buttons, so a graduate
 * who uploaded a résumé and opened Skill Gap Analysis saw nothing, forever.
 */
class AutomaticMatchingTest extends TestCase
{
    use RefreshDatabase;

    private User $graduate;

    private GraduateProfile $profile;

    private User $partner;

    private Company $company;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolePermissionSeeder::class);
        Storage::fake('local');

        $this->graduate = User::factory()->student()->create();
        $this->profile = GraduateProfile::factory()->for($this->graduate, 'user')->create();
        $this->partner = User::factory()->industryPartner()->create();
        $this->company = Company::factory()->for($this->partner, 'owner')->create();
    }

    private function posting(string $status = 'open'): JobPosting
    {
        return JobPosting::factory()->for($this->company)->for($this->partner, 'postedBy')
            ->create(['status' => $status, 'embedding_status' => 'done']);
    }

    /** @return array<string, mixed> */
    private function form(JobPosting $posting, array $changes = []): array
    {
        return array_merge($posting->only(['title', 'description', 'employment_type', 'status']), $changes);
    }

    private function upload(): void
    {
        $this->actingAs($this->graduate)->post(route('resumes.store'), [
            'file' => UploadedFile::fake()->createWithContent('cv.txt', 'I build websites with PHP and JS.'),
        ])->assertSessionHasNoErrors();
    }

    public function test_uploading_a_resume_is_enough_to_fill_the_skill_gap_page(): void
    {
        $posting = $this->posting();
        foreach (['PHP', 'JavaScript', 'Docker'] as $name) {
            $posting->skills()->attach(Skill::findOrCreateByName($name)->id, ['is_required' => true]);
        }
        Skill::firstWhere('name', 'JavaScript')->aliases()->create(['alias' => 'JS', 'alias_slug' => 'js']);

        $this->mock(EmbeddingService::class)->shouldReceive('embed')->andReturn([0.1]);
        $this->mock(VectorSearch::class)->shouldReceive('nearestJobsToProfile')
            ->andReturn(collect([(object) ['job_posting_id' => $posting->id, 'similarity' => 0.8]]));

        $this->upload();

        // No AI key in tests, so this is also what an AI outage looks like.
        $this->actingAs($this->graduate)->get(route('skill-gap'))
            ->assertInertia(fn ($page) => $page
                ->where('hasMatches', true)
                ->where('gaps', fn ($gaps) => collect($gaps)->pluck('skill')->all() === ['Docker'])
                ->where('strengths', fn ($s) => collect($s)->pluck('skill')->sort()->values()->all() === ['JavaScript', 'PHP']));
    }

    public function test_an_extra_resume_that_is_not_primary_is_not_matched(): void
    {
        Resume::factory()->for($this->profile)->create(['is_primary' => true]);
        Queue::fake();

        $this->upload();

        Queue::assertPushedWithChain(GenerateResumeEmbedding::class, [new ExtractCareerHistory($this->profile->resumes()->max('id'))]);
    }

    public function test_the_first_resume_is_embedded_and_then_matched(): void
    {
        Queue::fake();
        $this->upload();

        Queue::assertPushedWithChain(GenerateResumeEmbedding::class, [
            new ExtractCareerHistory($this->profile->resumes()->value('id')), new ScoreJobMatchesForProfile($this->profile->id),
        ]);
    }

    public function test_choosing_another_primary_resume_rematches(): void
    {
        Resume::factory()->for($this->profile)->create(['is_primary' => true]);
        $other = Resume::factory()->for($this->profile)->create(['is_primary' => false]);
        Queue::fake();

        $this->actingAs($this->graduate)->patch(route('resumes.set-primary', $other));

        Queue::assertPushed(ScoreJobMatchesForProfile::class, fn ($job) => $job->graduateProfileId === $this->profile->id);
    }

    public function test_open_jobs_that_were_never_embedded_are_not_left_out(): void
    {
        $missed = $this->posting();
        $missed->update(['embedding_status' => 'pending']);
        $draft = $this->posting('draft');
        $draft->update(['embedding_status' => 'pending']);
        Resume::factory()->for($this->profile)->create(['is_primary' => true, 'embedding_status' => 'done']);
        $this->mock(EmbeddingService::class)->shouldReceive('embed')->once()->andReturn([0.1]);

        ScoreJobMatchesForProfile::dispatchSync($this->profile->id);

        $this->assertSame('done', $missed->refresh()->embedding_status);
        $this->assertSame('pending', $draft->refresh()->embedding_status);
    }

    public function test_everyone_can_be_matched_after_an_upgrade(): void
    {
        Resume::factory()->for($this->profile)->create(['is_primary' => true]);
        GraduateProfile::factory()->for(User::factory()->alumni()->create(), 'user')->create();
        Queue::fake();

        $this->artisan('app:match-all')->expectsOutputToContain('1 graduate')->assertSuccessful();

        Queue::assertPushed(ScoreJobMatchesForProfile::class, 1);
    }

    public function test_several_changes_in_a_row_queue_one_run(): void
    {
        Queue::fake();
        ScoreJobMatchesForProfile::dispatch($this->profile->id);
        ScoreJobMatchesForProfile::dispatch($this->profile->id);

        Queue::assertPushed(ScoreJobMatchesForProfile::class, 1);
    }

    public function test_publishing_a_job_finds_candidates(): void
    {
        $posting = $this->posting('draft');
        Queue::fake();

        $this->actingAs($this->partner)->patch(route('postings.update', $posting), $this->form($posting, ['status' => 'open']))
            ->assertSessionHasNoErrors();

        Queue::assertPushed(ScoreJobMatchesForJob::class, fn ($job) => $job->jobPostingId === $posting->id);
    }

    public function test_a_new_open_job_is_embedded_and_then_matched(): void
    {
        Queue::fake();
        $form = $this->form($this->posting(), ['title' => 'Brand New Role']);

        $this->actingAs($this->partner)->post(route('postings.store'), $form)->assertSessionHasNoErrors();

        $posting = JobPosting::firstWhere('title', 'Brand New Role');
        Queue::assertPushedWithChain(GenerateJobPostingEmbedding::class, [new ScoreJobMatchesForJob($posting->id)]);
    }

    public function test_changing_the_required_skills_rematches(): void
    {
        $posting = $this->posting();
        $skill = Skill::findOrCreateByName('Docker');
        Queue::fake();

        $this->actingAs($this->partner)->patch(route('postings.update', $posting),
            $this->form($posting, ['skills' => [['id' => $skill->id, 'is_required' => true, 'weight' => 3]]]))
            ->assertSessionHasNoErrors();

        Queue::assertPushed(ScoreJobMatchesForJob::class);
    }

    public function test_drafts_and_untouched_jobs_cost_nothing(): void
    {
        $draft = $this->posting('draft');
        $open = $this->posting();
        Queue::fake();

        $this->actingAs($this->partner)->patch(route('postings.update', $draft), $this->form($draft, ['title' => 'Still a draft']));
        $this->actingAs($this->partner)->patch(route('postings.update', $open), $this->form($open));

        Queue::assertNotPushed(ScoreJobMatchesForJob::class);
        Queue::assertPushedWithoutChain(GenerateJobPostingEmbedding::class);
    }
}
