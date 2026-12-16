<?php

namespace Tests\Feature\Auth;

use App\Jobs\VerifyIdentity;
use App\Models\Department;
use App\Models\IdVerification;
use App\Models\SchoolIdRecord;
use App\Models\Setting;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Auth\Events\Registered;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class RegistrationTest extends TestCase
{
    use RefreshDatabase;

    private Department $college;

    private Department $program;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolePermissionSeeder::class);
        Storage::fake('local');
        config(['services.gemini.api_key' => 'test-key']);
        $this->college = Department::create(['code' => 'CCS', 'name' => 'College of Computer Studies', 'type' => 'college']);
        $this->program = Department::create([
            'code' => 'BSIT', 'name' => 'BS Information Technology', 'type' => 'program', 'parent_id' => $this->college->id,
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function payload(array $overrides = []): array
    {
        return array_merge([
            'first_name' => 'Ana',
            'last_name' => 'Santos',
            'email' => 'test@example.com',
            'password' => 'password',
            'password_confirmation' => 'password',
            'role' => 'student',
            'id_number' => '900001',
            'photo' => UploadedFile::fake()->image('id.jpg'),
            'program_id' => $this->program->id,
            'graduation_year' => (int) date('Y'),
            'consent' => true,
        ], $overrides);
    }

    /** @param array<string, mixed> $reading */
    private function aiReads(array $reading = []): void
    {
        Http::fake(['*' => Http::response(['candidates' => [['content' => ['parts' => [['text' => json_encode($reading + [
            'document_type' => 'school_id', 'school' => 'University of Cebu', 'campus' => 'Lapu-Lapu & Mandaue Campus',
            'id_number' => '900001', 'full_name' => 'SANTOS, ANA R.',
        ])]]]]]])]);
    }

    private function listed(string $role, ?int $departmentId = null): void
    {
        SchoolIdRecord::create([
            'id_number' => '900001', 'last_name' => 'Santos', 'first_name' => 'Ana',
            'role' => $role, 'department_id' => $departmentId,
        ]);
    }

    private function registered(): User
    {
        return User::where('email', 'test@example.com')->firstOrFail();
    }

    public function test_registration_screen_can_be_rendered(): void
    {
        $this->get('/register')->assertOk()
            ->assertInertia(fn ($page) => $page->has('colleges.0.children', 1));
    }

    #[DataProvider('listRoles')]
    public function test_a_listed_person_is_activated_without_an_admin(string $formRole, string $role): void
    {
        $this->listed($role);
        $this->aiReads();

        $this->post('/register', $this->payload(['role' => $formRole]))
            ->assertSessionHasNoErrors()
            ->assertRedirect(route('id-verification.show'));

        $user = $this->registered();
        $this->assertTrue($user->hasRole($role));
        $this->assertSame('active', $user->status);
        $this->assertSame('900001', $user->id_number);
        $this->assertAuthenticatedAs($user);
        // No admin looked at this account, so the address must be confirmed.
        $this->assertNull($user->email_verified_at);
        // The photo has done its job.
        $this->assertNull($user->idVerification->photo_path);
        $this->assertSame([], Storage::disk('local')->allFiles('id-photos'));
    }

    /**
     * @return array<string, array{0: string, 1: string}>
     */
    public static function listRoles(): array
    {
        return [
            'student' => ['student', 'student'],
            'alumni' => ['alumni', 'alumni'],
            'alumni affairs office' => ['alumni_affairs', 'alumni_affairs'],
            'student affairs office' => ['sao', 'sao'],
            'department head' => ['department_head', 'department_head'],
            // Values the form used before the vocabularies merged; a tab that
            // was already open still posts these.
            'legacy alumni officer' => ['alumni_officer', 'alumni_affairs'],
            'legacy dean' => ['dean', 'department_head'],
        ];
    }

    public function test_everyone_is_asked_to_confirm_their_email(): void
    {
        Event::fake([Registered::class]);
        $this->listed('sao');
        $this->aiReads();

        $this->post('/register', $this->payload(['role' => 'sao']));

        Event::assertDispatched(Registered::class);
    }

    public function test_a_graduates_program_year_and_number_reach_their_profile(): void
    {
        $this->listed('alumni');
        $this->aiReads();

        $this->post('/register', $this->payload(['role' => 'alumni', 'graduation_year' => 2022]));

        $profile = $this->registered()->graduateProfile;
        $this->assertSame($this->program->id, $profile->department_id);
        $this->assertSame('BS Information Technology', $profile->program);
        $this->assertSame(2022, $profile->graduation_year);
        $this->assertSame('900001', $profile->student_number);
    }

    public function test_a_deans_college_comes_from_the_list_not_the_form(): void
    {
        $other = Department::create(['code' => 'CON', 'name' => 'College of Nursing', 'type' => 'college']);
        $this->listed('department_head', $this->college->id);
        $this->aiReads();

        $this->post('/register', $this->payload(['role' => 'department_head', 'department_id' => $other->id]));

        $this->assertSame($this->college->id, $this->registered()->department_id);
    }

    public function test_an_admin_who_passes_still_waits_for_an_administrator(): void
    {
        $this->listed('admin');
        $this->aiReads();

        $this->post('/register', $this->payload(['role' => 'admin']))->assertSessionHasNoErrors();

        $user = $this->registered();
        $this->assertTrue($user->hasRole('admin'));
        $this->assertSame('pending', $user->status);
        $this->assertSame(IdVerification::REVIEW, $user->idVerification->status);

        $user->markEmailAsVerified();
        $this->actingAs($user)->get('/admin/users')->assertRedirect(route('id-verification.show'));
    }

    public function test_an_employer_is_activated_by_a_matching_permit(): void
    {
        $this->aiReads(['document_type' => 'business_permit', 'business_name' => 'ACME SOFTWARE', 'permit_number' => 'BP-42']);

        $this->post('/register', $this->payload([
            'role' => 'industry_partner', 'id_number' => 'BP-42', 'company_name' => 'Acme Software',
            'program_id' => null, 'graduation_year' => null,
        ]))->assertSessionHasNoErrors();

        $user = $this->registered();
        $this->assertSame('active', $user->status);
        $this->assertSame('Acme Software', $user->company->name);
        // A permit number is not a school ID number.
        $this->assertNull($user->id_number);
    }

    public function test_the_photo_is_read_in_the_background(): void
    {
        Queue::fake();

        $this->post('/register', $this->payload());

        Queue::assertPushed(VerifyIdentity::class);
        $this->assertSame('pending', $this->registered()->status);
        $this->assertSame(IdVerification::CHECKING, $this->registered()->idVerification->status);
    }

    public function test_typing_a_number_does_not_reserve_it(): void
    {
        $this->listed('student');
        $this->aiReads(['full_name' => 'SOMEONE, ELSE']);

        $this->post('/register', $this->payload());

        $this->assertNull($this->registered()->id_number);
    }

    /** @param array<string, mixed> $change */
    #[DataProvider('missingRequirements')]
    public function test_requirements_are_enforced(string $field, array $change): void
    {
        $this->post('/register', $this->payload($change))->assertSessionHasErrors($field);

        $this->assertGuest();
        $this->assertSame(0, User::count());
    }

    /** @return array<string, array{0: string, 1: array<string, mixed>}> */
    public static function missingRequirements(): array
    {
        return [
            'role' => ['role', ['role' => '']],
            'unknown role' => ['role', ['role' => 'superuser']],
            'consent' => ['consent', ['consent' => false]],
            'id number' => ['id_number', ['id_number' => '']],
            'photo' => ['photo', ['photo' => null]],
            'program for graduates' => ['program_id', ['program_id' => null]],
            'year for graduates' => ['graduation_year', ['graduation_year' => null]],
            'company for employers' => ['company_name', ['role' => 'industry_partner']],
        ];
    }

    public function test_a_file_that_is_not_really_a_photo_is_refused(): void
    {
        // A real upload: Laravel's fake files report a type from their name.
        $path = tempnam(sys_get_temp_dir(), 'id');
        file_put_contents($path, '<?php echo 1;');
        $fake = new UploadedFile($path, 'id.jpg', 'image/jpeg', null, true);

        $this->post('/register', $this->payload(['photo' => $fake]))->assertSessionHasErrors('photo');
    }

    public function test_registration_is_rejected_when_disabled(): void
    {
        Setting::set('registration_enabled', '0');

        $this->post('/register', $this->payload())->assertForbidden();

        $this->assertGuest();
        $this->assertNull(User::firstWhere('email', 'test@example.com'));
    }
}
