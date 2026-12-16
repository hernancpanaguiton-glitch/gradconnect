<?php

namespace Tests\Feature;

use App\Models\GraduateProfile;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CareerProgressionControllerTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolePermissionSeeder::class);
    }

    public function test_graduate_without_a_profile_sees_an_empty_state(): void
    {
        $alumni = User::factory()->alumni()->create();

        $this->actingAs($alumni)->get(route('career-progression'))
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('CareerProgression')
                ->where('hasProfile', false)
                ->has('records', 0)
            );
    }

    public function test_employment_records_are_returned_current_and_most_recent_first(): void
    {
        $alumni = User::factory()->alumni()->create();
        $profile = GraduateProfile::factory()->for($alumni, 'user')->create();

        $profile->employmentRecords()->create([
            'company_name' => 'Old Corp', 'job_title' => 'Junior Dev',
            'employment_type' => 'full_time', 'is_current' => false,
            'start_date' => '2021-01-01', 'end_date' => '2022-01-01',
        ]);
        $profile->employmentRecords()->create([
            'company_name' => 'New Corp', 'job_title' => 'Senior Dev',
            'employment_type' => 'full_time', 'is_current' => true,
            'start_date' => '2022-02-01', 'end_date' => null,
        ]);

        $this->actingAs($alumni)->get(route('career-progression'))
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->where('hasProfile', true)
                ->has('records', 2)
                ->where('records.0.company_name', 'New Corp')
                ->where('records.0.is_current', true)
                ->where('records.1.company_name', 'Old Corp')
            );
    }

    public function test_graduate_does_not_see_another_graduates_employment_records(): void
    {
        $alumni = User::factory()->alumni()->create();
        GraduateProfile::factory()->for($alumni, 'user')->create();

        $other = User::factory()->alumni()->create();
        $otherProfile = GraduateProfile::factory()->for($other, 'user')->create();
        $otherProfile->employmentRecords()->create([
            'company_name' => 'Other Corp', 'job_title' => 'Dev',
            'employment_type' => 'full_time', 'is_current' => true, 'start_date' => '2023-01-01',
        ]);

        $this->actingAs($alumni)->get(route('career-progression'))
            ->assertInertia(fn ($page) => $page->has('records', 0));
    }

    public function test_industry_partner_is_forbidden(): void
    {
        $partner = User::factory()->industryPartner()->create();

        $this->actingAs($partner)->get(route('career-progression'))->assertForbidden();
    }

    private function graduate(array $profile = []): User
    {
        $alumni = User::factory()->alumni()->create();
        GraduateProfile::factory()->for($alumni, 'user')->create($profile);

        return $alumni;
    }

    private function job(User $user, ?string $start, ?string $end, bool $current = false): void
    {
        $user->graduateProfile->employmentRecords()->create([
            'company_name' => 'Acme', 'job_title' => 'Dev', 'employment_type' => 'full_time',
            'is_current' => $current, 'start_date' => $start, 'end_date' => $end,
        ]);
    }

    public function test_achievements_can_be_added_edited_and_removed(): void
    {
        $user = $this->graduate();

        $this->actingAs($user)->post(route('achievements.store'), ['title' => 'Best Capstone', 'issuer' => 'UCLM', 'date_awarded' => '2024-05-01'])
            ->assertSessionHasNoErrors();
        $achievement = $user->graduateProfile->achievements()->firstOrFail();

        $this->actingAs($user)->get(route('career-progression'))
            ->assertInertia(fn ($page) => $page->where('achievements.0.title', 'Best Capstone')->where('achievements.0.date_awarded', '2024-05-01'));

        $this->actingAs($user)->patch(route('achievements.update', $achievement), ['title' => 'Best Thesis', 'issuer' => '', 'date_awarded' => ''])
            ->assertSessionHasNoErrors();
        $this->assertSame(['Best Thesis', null, null], array_values($achievement->refresh()->only(['title', 'issuer', 'date_awarded'])));

        $this->actingAs($user)->delete(route('achievements.destroy', $achievement));
        $this->assertModelMissing($achievement);
    }

    public function test_nobody_can_change_another_graduates_achievement(): void
    {
        $achievement = $this->graduate()->graduateProfile->achievements()->create(['title' => 'Mine']);
        $other = $this->graduate();

        $this->actingAs($other)->patch(route('achievements.update', $achievement), ['title' => 'Stolen'])->assertForbidden();
        $this->actingAs($other)->delete(route('achievements.destroy', $achievement))->assertForbidden();
        $this->assertSame('Mine', $achievement->refresh()->title);
    }

    public function test_an_achievement_needs_a_title_and_a_date_that_has_passed(): void
    {
        $this->actingAs($this->graduate())->post(route('achievements.store'), ['title' => '', 'date_awarded' => now()->addYear()->toDateString()])
            ->assertSessionHasErrors(['title', 'date_awarded']);
    }

    public function test_the_summary_counts_overlapping_jobs_once_and_ignores_undated_ones(): void
    {
        $this->travelTo('2026-01-01');
        $user = $this->graduate(['graduation_year' => 2022]);
        $this->job($user, '2023-01-01', '2024-01-01');
        $this->job($user, '2023-07-01', '2024-07-01'); // Overlaps by six months.
        $this->job($user, '2025-07-01', null, current: true);
        $this->job($user, null, null);

        $this->actingAs($user)->get(route('career-progression'))
            ->assertInertia(fn ($page) => $page->where('summary', [
                'jobs' => 4, 'monthsOfExperience' => 24, 'yearsToFirstJob' => 1,
            ]));
    }

    public function test_the_summary_leaves_out_what_it_cannot_know(): void
    {
        $user = $this->graduate(['graduation_year' => null]);
        $this->job($user, null, null);

        $this->actingAs($user)->get(route('career-progression'))
            ->assertInertia(fn ($page) => $page->where('summary', ['jobs' => 1, 'monthsOfExperience' => null, 'yearsToFirstJob' => null]));
    }

    public function test_achievements_are_part_of_the_persons_data(): void
    {
        $user = $this->graduate();
        $user->graduateProfile->achievements()->create(['title' => 'Dean\'s Lister']);

        $export = json_decode($this->actingAs($user)->get(route('account.export'))->streamedContent(), true);

        $this->assertSame('Dean\'s Lister', $export['achievements'][0]['title']);
        // Also what the Résumé Builder writes and matching reads.
        $this->assertStringContainsString('Dean\'s Lister', $user->graduateProfile->buildProfileText());
    }
}
