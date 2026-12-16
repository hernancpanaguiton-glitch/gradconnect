<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\Department;
use App\Models\GraduateProfile;
use App\Models\JobPosting;
use App\Models\Setting;
use App\Models\Skill;
use App\Models\Survey;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class DashboardStatsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolePermissionSeeder::class);
    }

    public function test_admin_dashboard_reports_the_total_user_count(): void
    {
        $admin = User::factory()->admin()->create();
        User::factory()->alumni()->count(3)->create();

        // 1 admin + 3 alumni = 4 users
        $this->actingAs($admin)->get('/dashboard')
            ->assertInertia(fn ($page) => $page
                ->component('Dashboards/AdminDashboard')
                ->where('stats.0.label', 'Total Users')
                ->where('stats.0.value', 4)
            );
    }

    public function test_industry_partner_dashboard_counts_their_open_postings(): void
    {
        $partner = User::factory()->industryPartner()->create();
        $company = Company::factory()->for($partner, 'owner')->create();
        JobPosting::factory()->for($company)->for($partner, 'postedBy')->open()->count(2)->create();
        JobPosting::factory()->for($company)->for($partner, 'postedBy')->closed()->create();

        $this->actingAs($partner)->get('/dashboard')
            ->assertInertia(fn ($page) => $page
                ->component('Dashboards/IndustryPartnerDashboard')
                ->where('stats.0.label', 'Active Postings')
                ->where('stats.0.value', 2)
            );
    }

    public function test_alumni_dashboard_counts_active_applications(): void
    {
        $alumni = User::factory()->alumni()->create();
        $profile = GraduateProfile::factory()->for($alumni, 'user')->create();

        $partner = User::factory()->industryPartner()->create();
        $company = Company::factory()->for($partner, 'owner')->create();
        $posting = JobPosting::factory()->for($company)->for($partner, 'postedBy')->open()->create();

        $posting->applications()->create(['graduate_profile_id' => $profile->id, 'status' => 'submitted', 'applied_at' => now()]);
        $posting->applications()->create(['graduate_profile_id' => GraduateProfile::factory()->for(User::factory()->alumni()->create(), 'user')->create()->id, 'status' => 'submitted', 'applied_at' => now()]);

        // The alumnus has exactly one application of their own (index 2 = "Applications").
        $this->actingAs($alumni)->get('/dashboard')
            ->assertInertia(fn ($page) => $page
                ->component('Dashboards/AlumniDashboard')
                ->where('stats.2.label', 'Applications')
                ->where('stats.2.value', 1)
            );
    }

    private function openPosting(User $partner, string $title = 'Role'): JobPosting
    {
        $company = $partner->company ?? Company::factory()->for($partner, 'owner')->create();
        $partner->setRelation('company', $company);

        return JobPosting::factory()->for($company)->for($partner, 'postedBy')->open()->create(['title' => $title]);
    }

    #[DataProvider('graduateRoles')]
    public function test_graduates_see_the_best_jobs_for_them(string $role): void
    {
        Setting::set('matching_min_fit_score', '30');
        $partner = User::factory()->industryPartner()->create();
        $graduate = User::factory()->create();
        $graduate->assignRole($role);
        $profile = GraduateProfile::factory()->for($graduate, 'user')->create();

        foreach (['Good' => 70, 'Best' => 90, 'Too low' => 10, 'Closed' => 99] as $title => $score) {
            $profile->matchResults()->create(['job_posting_id' => $this->openPosting($partner, $title)->id, 'fit_score' => $score]);
        }
        JobPosting::where('title', 'Closed')->update(['status' => 'closed']);

        $this->actingAs($graduate)->get('/dashboard')
            ->assertInertia(fn ($page) => $page
                ->where('recommendedJobs', fn ($jobs) => collect($jobs)->pluck('title')->all() === ['Best', 'Good'])
                ->where('recommendedJobs.0.fit_score', 90));
    }

    /** @return array<string, array{0: string}> */
    public static function graduateRoles(): array
    {
        return ['student' => ['student'], 'alumni' => ['alumni']];
    }

    public function test_employers_see_the_best_talents_for_their_own_jobs(): void
    {
        $partner = User::factory()->industryPartner()->create();
        [$a, $b] = [$this->openPosting($partner, 'Developer'), $this->openPosting($partner, 'Tester')];
        $foreign = $this->openPosting(User::factory()->industryPartner()->create(), 'Elsewhere');
        $make = fn (string $name) => GraduateProfile::factory()
            ->for(User::factory()->alumni()->create(['first_name' => $name, 'last_name' => 'X']), 'user')->create();
        [$ana, $ben] = [$make('Ana'), $make('Ben')];

        $ana->matchResults()->create(['job_posting_id' => $a->id, 'fit_score' => 60]);
        $ana->matchResults()->create(['job_posting_id' => $b->id, 'fit_score' => 80]);
        $ben->matchResults()->create(['job_posting_id' => $a->id, 'fit_score' => 70]);
        $ben->matchResults()->create(['job_posting_id' => $foreign->id, 'fit_score' => 99]);

        $this->actingAs($partner)->get('/dashboard')
            ->assertInertia(fn ($page) => $page
                // Each person once, under the job they fit best.
                ->where('recommendedTalents', fn ($t) => collect($t)->map(fn ($x) => [$x['name'], $x['job'], $x['fit_score']])->all()
                    === [['Ana X', 'Tester', 80], ['Ben X', 'Developer', 70]])
                ->missing('recommendedTalents.0.email'));
    }

    public function test_the_deans_dashboard_covers_only_their_college(): void
    {
        $college = fn (string $code) => Department::create(['name' => "College {$code}", 'code' => $code, 'type' => 'college']);
        [$ccs, $con] = [$college('CCS'), $college('CON')];
        $bsit = Department::create(['name' => 'BSIT', 'code' => 'BSIT', 'type' => 'program', 'parent_id' => $ccs->id]);
        $bsn = Department::create(['name' => 'BSN', 'code' => 'BSN', 'type' => 'program', 'parent_id' => $con->id]);
        $graduate = function (Department $program, string $status, string $skill): GraduateProfile {
            $profile = GraduateProfile::factory()->for(User::factory()->alumni()->create(), 'user')
                ->create(['department_id' => $program->id, 'current_employment_status' => $status]);
            $profile->skills()->attach(Skill::findOrCreateByName($skill)->id, ['source' => 'self']);

            return $profile;
        };
        $employed = $graduate($bsit, 'employed', 'PHP');
        $graduate($bsit, 'employed', 'PHP');
        $graduate($bsit, 'unemployed', 'Java');
        $graduate($bsit, 'self_employed', 'PHP');
        $graduate($bsn, 'unemployed', 'Nursing Care');

        $employed->matchResults()->create([
            'job_posting_id' => $this->openPosting(User::factory()->industryPartner()->create())->id,
            'fit_score' => 50, 'skill_gaps' => ['Docker'],
        ]);
        $survey = Survey::factory()->create(['type' => 'tracer', 'status' => 'open', 'target_role' => 'alumni', 'target_graduation_year' => null]);
        $survey->responses()->create(['user_id' => $employed->user_id, 'status' => 'submitted']);
        // A draft was never sent to anyone, so it cannot lower the rate.
        Survey::factory()->create(['type' => 'tracer', 'status' => 'draft', 'target_role' => 'alumni', 'target_graduation_year' => null]);

        $dean = User::factory()->departmentHead()->create(['department_id' => $ccs->id]);

        $this->actingAs($dean)->get('/dashboard')
            ->assertInertia(fn ($page) => $page
                ->where('stats', fn ($stats) => collect($stats)->pluck('value', 'label')->all() == [
                    'Graduates' => 4, 'Employed' => 2, 'Unemployed' => 1, 'Employment Rate' => '50%',
                    'Related Employment' => '0%', 'Survey Response Rate' => '25%',
                ])
                ->where('otherStatuses', ['self_employed' => 1])
                ->where('skillsByProgram', [[
                    'program' => 'BSIT',
                    'skills' => [['skill' => 'PHP', 'count' => 3], ['skill' => 'Java', 'count' => 1]],
                    'gaps' => [['skill' => 'Docker', 'count' => 1]],
                ]]));
    }

    public function test_a_dean_without_a_college_sees_no_figures(): void
    {
        GraduateProfile::factory()->for(User::factory()->alumni()->create(), 'user')->create(['current_employment_status' => 'employed']);

        $this->actingAs(User::factory()->departmentHead()->create())->get('/dashboard')
            ->assertInertia(fn ($page) => $page->where('stats.0.value', 0)->where('stats.1.value', 0)->has('skillsByProgram', 0));
    }
}
