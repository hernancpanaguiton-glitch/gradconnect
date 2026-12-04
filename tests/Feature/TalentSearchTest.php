<?php

namespace Tests\Feature;

use App\Models\Department;
use App\Models\GraduateProfile;
use App\Models\Skill;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TalentSearchTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolePermissionSeeder::class);
    }

    private function candidate(string $first, string $last, ?string $skill = null): GraduateProfile
    {
        $user = User::factory()->alumni()->create(['first_name' => $first, 'last_name' => $last]);
        $profile = GraduateProfile::factory()->create(['user_id' => $user->id]);
        if ($skill) {
            $profile->skills()->attach(Skill::findOrCreateByName($skill)->id, ['source' => 'self']);
        }

        return $profile;
    }

    public function test_partner_can_open_talent_search(): void
    {
        $partner = User::factory()->industryPartner()->create();
        $this->candidate('Maria', 'Santos');

        $this->actingAs($partner)
            ->get(route('talent-search'))
            ->assertOk()
            ->assertInertia(fn ($page) => $page->component('TalentSearch')->has('candidates.data', 1));
    }

    public function test_search_filters_by_skill(): void
    {
        $partner = User::factory()->industryPartner()->create();
        $this->candidate('Maria', 'Santos', 'Kubernetes');
        $this->candidate('James', 'Ramos', 'Photoshop');

        $this->actingAs($partner)
            ->get(route('talent-search', ['search' => 'Kubernetes']))
            ->assertOk()
            ->assertInertia(fn ($page) => $page->has('candidates.data', 1)
                ->where('candidates.data.0.user.name', 'Maria Santos'));
    }

    public function test_search_matches_full_name(): void
    {
        $partner = User::factory()->industryPartner()->create();
        $this->candidate('Maria', 'Reyes');
        $this->candidate('James', 'Ramos');

        $this->actingAs($partner)
            ->get(route('talent-search', ['search' => 'maria reyes']))
            ->assertOk()
            ->assertInertia(fn ($page) => $page->has('candidates.data', 1)
                ->where('candidates.data.0.user.name', 'Maria Reyes'));
    }

    public function test_with_resume_filter_excludes_candidates_without_one(): void
    {
        $partner = User::factory()->industryPartner()->create();
        $this->candidate('No', 'Resume');

        $this->actingAs($partner)
            ->get(route('talent-search', ['with_resume' => 1]))
            ->assertOk()
            ->assertInertia(fn ($page) => $page->has('candidates.data', 0));
    }

    public function test_graduate_without_permission_is_forbidden(): void
    {
        $alumni = User::factory()->alumni()->create();

        $this->actingAs($alumni)
            ->get(route('talent-search'))
            ->assertForbidden();
    }

    public function test_college_filter_includes_graduates_in_its_programs(): void
    {
        $partner = User::factory()->industryPartner()->create();
        $cba = Department::create(['name' => 'College of Business and Accountancy', 'code' => 'CBA', 'type' => 'college']);
        $bsa = Department::create(['name' => 'BS Accountancy', 'code' => 'BSA', 'type' => 'program', 'parent_id' => $cba->id]);
        $ccs = Department::create(['name' => 'College of Computer Studies', 'code' => 'CCS', 'type' => 'college']);
        $bsit = Department::create(['name' => 'BS Information Technology', 'code' => 'BSIT', 'type' => 'program', 'parent_id' => $ccs->id]);
        $this->candidate('Ana', 'Cruz')->update(['department_id' => $bsa->id]);      // in a CBA program
        $this->candidate('Ben', 'Lim')->update(['department_id' => $cba->id]);       // college only, no program
        $this->candidate('Carl', 'Tan')->update(['department_id' => $bsit->id]);     // another college

        $this->actingAs($partner)
            ->get(route('talent-search', ['college' => $cba->id]))
            ->assertOk()
            ->assertInertia(fn ($page) => $page->has('candidates.data', 2));
    }
}
