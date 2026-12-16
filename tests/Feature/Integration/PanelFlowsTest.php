<?php

namespace Tests\Feature\Integration;

use App\Models\Announcement;
use App\Models\Company;
use App\Models\Department;
use App\Models\GraduateProfile;
use App\Models\IdVerification;
use App\Models\JobPosting;
use App\Models\Skill;
use App\Models\Survey;
use App\Models\User;
use App\Services\EmbeddingService;
use App\Services\VectorSearch;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Sleep;
use Tests\TestCase;

/**
 * Integration cases INT-001 and INT-018 onward of the manuscript's Table 21: each starts
 * in one module, through its own screen, and checks the result in another.
 * Only the outside services (the AI and the vector search) are stood in for.
 */
class PanelFlowsTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private Department $college;

    private Department $program;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolePermissionSeeder::class);
        Storage::fake('local');
        Sleep::fake();
        config(['services.gemini.api_key' => 'test-key']);

        $this->admin = User::factory()->admin()->create();
        $this->college = Department::create(['name' => 'College of Computer Studies', 'code' => 'CCS', 'type' => 'college']);
        $this->program = Department::create(['name' => 'BS Information Technology', 'code' => 'BSIT', 'type' => 'program', 'parent_id' => $this->college->id]);
    }

    /** @param array<string, mixed>|null $reply */
    private function aiAnswers(?array $reply): void
    {
        Http::fake(['*' => $reply === null ? Http::response([], 503)
            : Http::response(['candidates' => [['content' => ['parts' => [['text' => json_encode($reply)]]]]]])]);
    }

    private function cardFor(string $name): void
    {
        $this->aiAnswers([
            'document_type' => 'school_id', 'school' => 'University of Cebu', 'campus' => 'Lapu-Lapu & Mandaue Campus',
            'id_number' => '900001', 'full_name' => $name,
        ]);
    }

    private function importList(string $role, string $college = ''): void
    {
        $this->actingAs($this->admin)->post(route('admin.school-ids.store'), [
            'file' => UploadedFile::fake()->createWithContent('list.csv', "id_number,last_name,first_name,role,college_code\n900001,Santos,Ana,{$role},{$college}\n"),
        ])->assertSessionHasNoErrors();
        $this->post(route('logout'));
    }

    private function register(string $role): User
    {
        $this->post('/register', [
            'first_name' => 'Ana', 'last_name' => 'Santos', 'email' => 'ana@example.com',
            'password' => 'password', 'password_confirmation' => 'password', 'role' => $role,
            'id_number' => '900001', 'photo' => UploadedFile::fake()->image('id.jpg'),
            'program_id' => $this->program->id, 'graduation_year' => 2024, 'consent' => true,
        ])->assertSessionHasNoErrors();

        return User::firstWhere('email', 'ana@example.com');
    }

    private function graduate(string $status = 'unemployed'): User
    {
        $user = User::factory()->alumni()->create();
        GraduateProfile::factory()->for($user, 'user')->create(['department_id' => $this->program->id, 'current_employment_status' => $status]);

        return $user;
    }

    private function dean(): User
    {
        return User::factory()->departmentHead()->create(['department_id' => $this->college->id]);
    }

    private function employer(): User
    {
        $partner = User::factory()->industryPartner()->create();
        Company::factory()->for($partner, 'owner')->create();

        return $partner;
    }

    private function upload(User $user, string $text): void
    {
        $this->actingAs($user)->post(route('resumes.store'), ['file' => UploadedFile::fake()->createWithContent('cv.txt', $text)])
            ->assertSessionHasNoErrors();
    }

    private function deansFigure(string $label): mixed
    {
        $stats = $this->actingAs($this->dean())->get('/dashboard')->viewData('page')['props']['stats'];

        return collect($stats)->pluck('value', 'label')[$label];
    }

    public function test_int_018_the_uploaded_id_list_activates_a_matching_registration(): void
    {
        $this->importList('department_head', 'CCS');
        $this->cardFor('SANTOS, ANA R.');

        $user = $this->register('department_head');

        $this->assertSame(['active', $this->college->id], [$user->status, $user->department_id]);
    }

    public function test_int_019_a_verified_registration_can_confirm_email_and_log_in(): void
    {
        $this->importList('alumni');
        $this->cardFor('SANTOS, ANA R.');
        $user = $this->register('alumni');

        $this->get('/dashboard')->assertRedirect(route('verification.notice'));
        $user->markEmailAsVerified();
        $this->post(route('logout'));

        $this->post('/login', ['email' => 'ana@example.com', 'password' => 'password'])->assertRedirect(route('dashboard', absolute: false));
        $this->get('/dashboard')->assertOk()->assertInertia(fn ($page) => $page->component('Dashboards/AlumniDashboard'));
    }

    public function test_int_020_a_registration_that_cannot_be_verified_reaches_the_admin(): void
    {
        $this->aiAnswers(null);
        $user = $this->register('sao');

        $this->assertSame('pending', $user->status);
        $this->actingAs($this->admin)->get(route('admin.users.edit', $user))
            ->assertInertia(fn ($page) => $page->where('verification.status', IdVerification::REVIEW)->where('verification.has_photo', true));
    }

    public function test_int_021_an_account_the_admin_approves_can_be_used(): void
    {
        $this->aiAnswers(null);
        $user = $this->register('sao');
        $user->markEmailAsVerified();

        $this->actingAs($this->admin)->patch(route('admin.users.update', $user), ['status' => 'active', 'roles' => ['sao']]);

        $this->actingAs($user->fresh())->get('/dashboard')->assertOk()->assertInertia(fn ($page) => $page->component('Dashboards/SaoDashboard'));
    }

    public function test_int_022_an_uploaded_resume_fills_skill_gap_and_recommended_jobs(): void
    {
        $partner = $this->employer();
        $posting = JobPosting::factory()->for($partner->company)->for($partner, 'postedBy')->open()->create(['title' => 'Web Developer', 'embedding_status' => 'done']);
        foreach (['PHP', 'Docker'] as $skill) {
            $posting->skills()->attach(Skill::findOrCreateByName($skill)->id, ['is_required' => true]);
        }
        $this->aiAnswers(null);
        $this->mock(EmbeddingService::class)->shouldReceive('embed')->andReturn([0.1]);
        $this->mock(VectorSearch::class)->shouldReceive('nearestJobsToProfile')
            ->andReturn(collect([(object) ['job_posting_id' => $posting->id, 'similarity' => 0.9]]));
        $user = $this->graduate();

        $this->upload($user, 'I build websites with PHP.');

        $this->actingAs($user->fresh())->get(route('skill-gap'))->assertInertia(fn ($page) => $page->where('gaps.0.skill', 'Docker')->where('strengths.0.skill', 'PHP'));
        $this->get('/dashboard')->assertInertia(fn ($page) => $page->where('recommendedJobs.0.title', 'Web Developer'));
    }

    public function test_int_023_a_published_job_shows_recommended_talents_to_the_employer(): void
    {
        $partner = $this->employer();
        $user = $this->graduate();
        $resume = $user->graduateProfile->resumes()->create([
            'original_filename' => 'cv.txt', 'path' => 'cv.txt', 'is_primary' => true, 'source' => 'uploaded', 'embedding_status' => 'done',
        ]);
        $this->mock(EmbeddingService::class)->shouldReceive('embed')->andReturn([0.1]);
        $this->mock(VectorSearch::class)->shouldReceive('nearestResumesToJob')
            ->andReturn(collect([(object) ['resume_id' => $resume->id, 'graduate_profile_id' => $resume->graduate_profile_id, 'similarity' => 0.9]]));
        $this->aiAnswers(null);

        $this->actingAs($partner)->post(route('postings.store'), [
            'title' => 'Tester', 'description' => 'Test things.', 'employment_type' => 'full_time', 'status' => 'open',
        ])->assertSessionHasNoErrors();

        $this->actingAs($partner->fresh())->get('/dashboard')
            ->assertInertia(fn ($page) => $page->where('recommendedTalents.0.name', $user->name)->where('recommendedTalents.0.job', 'Tester'));
    }

    public function test_int_024_jobs_found_in_a_resume_join_the_timeline_once_confirmed(): void
    {
        $this->aiAnswers([
            'jobs' => [['job_title' => 'Intern', 'company_name' => 'Globex', 'employment_type' => 'internship', 'start_date' => '2023-01', 'end_date' => '2023-06', 'is_current' => false]],
            'achievements' => [['title' => 'Best Capstone', 'issuer' => null, 'date' => null]],
        ]);
        $user = $this->graduate();
        $this->upload($user, "Intern at Globex, 2023\nBest Capstone");

        $offer = $this->actingAs($user->fresh())->get(route('career-progression'))->viewData('page')['props']['suggestions'];
        $this->assertDatabaseCount('employment_records', 0);
        $this->post(route('career-suggestions.store', $offer['resume_id']), ['jobs' => $offer['jobs'], 'achievements' => $offer['achievements']])
            ->assertSessionHasNoErrors();

        $this->actingAs($user->fresh())->get(route('career-progression'))
            ->assertInertia(fn ($page) => $page->where('records.0.company_name', 'Globex')->where('achievements.0.title', 'Best Capstone'));
    }

    public function test_int_025_a_tracer_answer_changes_the_deans_dashboard(): void
    {
        $user = $this->graduate('unemployed');
        $this->actingAs(User::factory()->alumniAffairs()->create())->post(route('surveys.store'), [
            'title' => 'Tracer', 'type' => 'tracer', 'status' => 'open', 'department_id' => $this->college->id,
            'questions' => [['prompt' => 'Are you employed?', 'type' => 'single_choice', 'options' => 'employed, unemployed', 'is_required' => true, 'maps_to' => 'employment_status']],
        ])->assertSessionHasNoErrors();
        $this->assertSame([0, '0%'], [$this->deansFigure('Employed'), $this->deansFigure('Survey Response Rate')]);

        $survey = Survey::firstWhere('title', 'Tracer');
        $this->actingAs($user->fresh())->post(route('surveys.respond.store', $survey), ['answers' => [$survey->questions()->value('id') => 'employed']])
            ->assertSessionHasNoErrors();

        $this->assertSame([1, '100%'], [$this->deansFigure('Employed'), $this->deansFigure('Survey Response Rate')]);
    }

    public function test_int_026_a_college_announcement_reaches_only_that_colleges_inboxes(): void
    {
        $inside = $this->graduate();
        $other = User::factory()->alumni()->create();
        GraduateProfile::factory()->for($other, 'user')->create(['department_id' => Department::create(['name' => 'BSN', 'code' => 'BSN', 'type' => 'program'])->id]);

        $this->actingAs(User::factory()->alumniAffairs()->create())->post(route('announcements.store'), [
            'title' => 'CCS Career Talk', 'body' => 'Join us.', 'status' => 'published', 'department_id' => $this->college->id,
        ])->assertSessionHasNoErrors();

        $this->assertSame(1, Announcement::count());
        $this->assertSame([1, 0], [$inside->notifications()->count(), $other->notifications()->count()]);
    }

    public function test_int_001_an_employer_is_activated_by_permit_with_a_company_ready(): void
    {
        $this->aiAnswers(['document_type' => 'business_permit', 'business_name' => 'ACME SOFTWARE', 'permit_number' => 'BP-42']);

        $this->post('/register', [
            'first_name' => 'Eli', 'last_name' => 'Cruz', 'email' => 'eli@example.com', 'password' => 'password', 'password_confirmation' => 'password',
            'role' => 'industry_partner', 'company_name' => 'Acme Software', 'id_number' => 'BP-42', 'photo' => UploadedFile::fake()->image('p.jpg'), 'consent' => true,
        ])->assertSessionHasNoErrors();
        $partner = User::firstWhere('email', 'eli@example.com');
        $partner->markEmailAsVerified();

        $this->actingAs($partner->fresh())->get(route('postings.index'))->assertOk()
            ->assertInertia(fn ($page) => $page->where('company.name', 'Acme Software'));
    }
}
