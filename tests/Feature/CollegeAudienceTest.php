<?php

namespace Tests\Feature;

use App\Models\Announcement;
use App\Models\Department;
use App\Models\Event;
use App\Models\GraduateProfile;
use App\Models\Survey;
use App\Models\SurveyQuestion;
use App\Models\User;
use App\Notifications\AnnouncementPublished;
use App\Notifications\SurveyInvitation;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

/** Panel 2: people see only what is relevant to the department they belong to. */
class CollegeAudienceTest extends TestCase
{
    use RefreshDatabase;

    private Department $ccs;

    private Department $con;

    private User $office;

    private User $itStudent;

    private User $nursingStudent;

    private User $dean;

    private User $partner;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolePermissionSeeder::class);

        $this->ccs = Department::create(['name' => 'Computer Studies', 'code' => 'CCS', 'type' => 'college']);
        $this->con = Department::create(['name' => 'Nursing', 'code' => 'CON', 'type' => 'college']);
        $this->office = User::factory()->alumniAffairs()->create();
        // Graduates belong to a program, one level below what is targeted.
        $this->itStudent = $this->studentIn($this->ccs, 'BSIT');
        $this->nursingStudent = $this->studentIn($this->con, 'BSN');
        $this->dean = User::factory()->departmentHead()->create(['department_id' => $this->ccs->id]);
        $this->partner = User::factory()->industryPartner()->create();
    }

    private function studentIn(Department $college, string $program): User
    {
        $department = Department::create(['name' => $program, 'code' => $program, 'type' => 'program', 'parent_id' => $college->id]);
        $user = User::factory()->alumni()->create();
        GraduateProfile::factory()->for($user, 'user')->create(['department_id' => $department->id]);

        return $user;
    }

    /** @return array<int, string> */
    private function titles(User $user, string $route, string $prop): array
    {
        $props = $this->actingAs($user)->get(route($route))->assertOk()->viewData('page')['props'];

        return collect($props[$prop])->pluck('title')->sort()->values()->all();
    }

    public function test_an_announcement_for_one_college_reaches_only_its_people(): void
    {
        Notification::fake();

        $this->actingAs($this->office)->post(route('announcements.store'), [
            'title' => 'CCS only', 'body' => 'Hi', 'status' => 'published', 'department_id' => $this->ccs->id,
        ])->assertSessionHasNoErrors();

        Notification::assertSentTo([$this->itStudent, $this->dean], AnnouncementPublished::class);
        Notification::assertNotSentTo([$this->nursingStudent, $this->partner], AnnouncementPublished::class);
    }

    public function test_college_and_role_targets_combine(): void
    {
        $announcement = Announcement::factory()->create(['audience' => 'alumni', 'department_id' => $this->ccs->id]);

        $this->assertSame([$this->itStudent->id], $announcement->notifiableUsers()->pluck('id')->all());
    }

    public function test_events_show_for_the_college_and_for_everyone(): void
    {
        $event = fn (string $title, ?Department $college) => Event::factory()
            ->create(['title' => $title, 'status' => 'published', 'department_id' => $college?->id, 'capacity' => null]);
        $ccs = $event('CCS Fair', $this->ccs);
        $event('Nursing Day', $this->con);
        $event('General', null);

        $this->assertSame(['CCS Fair', 'General'], $this->titles($this->itStudent, 'events', 'events'));
        $this->assertSame(['CCS Fair', 'General'], $this->titles($this->dean, 'events', 'events'));
        $this->assertSame(['General'], $this->titles($this->partner, 'events', 'events'));
        $this->assertCount(3, $this->titles($this->office, 'events', 'events'));

        // Not listed, so not reachable by its address either.
        $this->actingAs($this->nursingStudent)->post(route('events.rsvp', $ccs), ['status' => 'going'])->assertStatus(422);
    }

    public function test_surveys_show_invite_and_search_by_college(): void
    {
        Notification::fake();
        $this->actingAs($this->office)->post(route('surveys.store'), [
            'title' => 'CCS Tracer', 'type' => 'tracer', 'status' => 'open', 'department_id' => $this->ccs->id, 'questions' => [],
        ])->assertSessionHasNoErrors();

        Notification::assertSentTo($this->itStudent, SurveyInvitation::class);
        Notification::assertNotSentTo($this->nursingStudent, SurveyInvitation::class);

        $this->assertSame(['CCS Tracer'], $this->titles($this->itStudent, 'surveys.index', 'surveys'));
        $this->assertSame([], $this->titles($this->nursingStudent, 'surveys.index', 'surveys'));

        $this->actingAs($this->itStudent)->getJson(route('search', ['q' => 'tracer']))->assertJsonCount(1, 'surveys');
        $this->actingAs($this->nursingStudent)->getJson(route('search', ['q' => 'tracer']))->assertJsonCount(0, 'surveys');
    }

    public function test_a_dean_reads_only_their_own_colleges_survey_answers(): void
    {
        $survey = Survey::factory()->create(['status' => 'open']);
        $question = SurveyQuestion::factory()->for($survey)->create(['type' => 'text']);
        foreach ([[$this->itStudent, 'from IT'], [$this->nursingStudent, 'from nursing']] as [$user, $text]) {
            $survey->responses()->create(['user_id' => $user->id, 'status' => 'submitted'])
                ->answers()->create(['survey_question_id' => $question->id, 'value' => $text]);
        }

        $this->actingAs($this->dean)->get(route('surveys.results', $survey))->assertOk()
            ->assertInertia(fn ($page) => $page->where('totalResponses', 1)
                ->where('results.0.answers', [['value' => 'from IT']])
                // The raw responses used to travel along in the page data.
                ->missing('survey.responses'));
        $this->actingAs($this->office)->get(route('surveys.results', $survey))
            ->assertInertia(fn ($page) => $page->where('totalResponses', 2));
        $this->actingAs(User::factory()->departmentHead()->create())->get(route('surveys.results', $survey))
            ->assertInertia(fn ($page) => $page->where('totalResponses', 0));
    }

    public function test_only_a_college_can_be_targeted_and_then_not_deleted(): void
    {
        $program = Department::firstWhere('code', 'BSIT');
        $form = ['title' => 'x', 'body' => 'y', 'status' => 'draft'];

        $this->actingAs($this->office)->post(route('announcements.store'), $form + ['department_id' => $program->id])
            ->assertSessionHasErrors('department_id');

        // Deleting the college would otherwise open its items to everyone.
        $empty = Department::create(['name' => 'New', 'code' => 'NEW', 'type' => 'college']);
        Event::factory()->create(['department_id' => $empty->id]);
        $this->actingAs(User::factory()->admin()->create())->delete(route('admin.departments.destroy', $empty))
            ->assertSessionHasErrors('department');
    }
}
