<?php

namespace Tests\Feature;

use App\Jobs\PurgeIdPhoto;
use App\Jobs\VerifyIdentity;
use App\Models\IdVerification;
use App\Models\SchoolIdRecord;
use App\Models\User;
use App\Notifications\AccountApproved;
use App\Notifications\NewAccountPendingApproval;
use App\Services\IdVerificationService;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Factory;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Sleep;
use Tests\TestCase;

/** What happens after a check does not simply pass: retries, then an admin. */
class IdVerificationFlowTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolePermissionSeeder::class);
        Storage::fake('local');
        Sleep::fake();
        Notification::fake();
        config(['services.gemini.api_key' => 'test-key']);
        $this->admin = User::factory()->admin()->create();
        SchoolIdRecord::create(['id_number' => '900001', 'last_name' => 'Santos', 'first_name' => 'Ana', 'role' => 'sao']);
    }

    private function aiReads(?string $name): void
    {
        Http::swap(new Factory);
        Http::fake(['*' => $name === null ? Http::response([], 503) : Http::response(['candidates' => [['content' => ['parts' => [['text' => json_encode([
            'document_type' => 'school_id', 'school' => 'University of Cebu', 'campus' => 'Lapu-Lapu & Mandaue Campus',
            'id_number' => '900001', 'full_name' => $name,
        ])]]]]]])]);
    }

    private function applicant(string $status = IdVerification::CHECKING, int $attempts = 0): User
    {
        $user = User::factory()->pending()->create(['first_name' => 'Ana', 'last_name' => 'Santos']);
        $user->assignRole('sao');
        Storage::disk('local')->put('id-photos/card.jpg', UploadedFile::fake()->image('a.jpg')->getContent());
        $user->idVerification()->create([
            'status' => $status, 'attempts' => $attempts, 'claimed_number' => '900001', 'photo_path' => 'id-photos/card.jpg',
        ]);

        return $user;
    }

    private function retry(User $user)
    {
        return $this->actingAs($user)->post(route('id-verification.store'), [
            'first_name' => 'Ana', 'last_name' => 'Santos', 'id_number' => '900001',
            'photo' => UploadedFile::fake()->image('again.jpg'),
        ]);
    }

    public function test_a_failed_check_can_be_tried_again_and_then_passes(): void
    {
        $this->aiReads('WRONG, NAME');
        $user = $this->applicant();
        VerifyIdentity::dispatchSync($user->idVerification->id);

        $claim = $user->idVerification->refresh();
        $this->assertSame([IdVerification::FAILED, 1], [$claim->status, $claim->attempts]);
        $this->assertSame('pending', $user->refresh()->status);
        $this->assertNull($claim->photo_path);

        $this->aiReads('SANTOS, ANA');
        $this->retry($user)->assertRedirect(route('id-verification.show'));

        $this->assertSame('active', $user->refresh()->status);
    }

    public function test_the_third_failure_goes_to_an_admin(): void
    {
        $this->aiReads('WRONG, NAME');
        $user = $this->applicant(attempts: 2);
        VerifyIdentity::dispatchSync($user->idVerification->id);

        $claim = $user->idVerification->refresh();
        $this->assertSame(IdVerification::REVIEW, $claim->status);
        $this->assertNotNull($claim->photo_path);
        Notification::assertSentTo($this->admin, NewAccountPendingApproval::class);

        $this->retry($user)->assertStatus(422);
    }

    public function test_an_ai_outage_goes_to_an_admin_without_using_an_attempt(): void
    {
        $this->aiReads(null);
        $user = $this->applicant();
        VerifyIdentity::dispatchSync($user->idVerification->id);

        $claim = $user->idVerification->refresh();
        $this->assertSame([IdVerification::REVIEW, 0], [$claim->status, $claim->attempts]);
    }

    public function test_the_applicant_is_not_told_what_is_on_the_list(): void
    {
        $user = $this->applicant(IdVerification::FAILED, 1);
        $user->idVerification->update(['reason' => 'not_listed']);

        $this->actingAs($user)->get(route('id-verification.show'))
            ->assertInertia(fn ($page) => $page->component('Auth/VerifyIdentity')
                ->where('status', 'failed')->where('reason', 'no_match')->where('attemptsLeft', 2));
    }

    public function test_a_pending_applicant_can_only_reach_the_status_page(): void
    {
        $user = $this->applicant(IdVerification::REVIEW);

        $this->actingAs($user)->get('/dashboard')->assertRedirect(route('id-verification.show'));
        $this->actingAs($user)->get('/profile')->assertRedirect(route('id-verification.show'));
        $this->actingAs($user)->put(route('password.update'), [])->assertRedirect(route('id-verification.show'));
    }

    public function test_an_active_user_is_sent_on_to_their_dashboard(): void
    {
        $this->actingAs($this->admin)->get(route('id-verification.show'))->assertRedirect(route('dashboard'));
        $this->retry($this->admin)->assertStatus(422);
    }

    public function test_an_admin_sees_the_photo_and_approves(): void
    {
        $user = $this->applicant(IdVerification::REVIEW);

        $this->actingAs($this->admin)->get(route('admin.users.edit', $user))
            ->assertInertia(fn ($page) => $page->where('verification.status', 'review')->where('verification.has_photo', true));
        $this->actingAs($this->admin)->get(route('admin.users.id-photo', $user))
            ->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');

        $this->actingAs($this->admin)->patch(route('admin.users.update', $user), ['status' => 'active', 'roles' => ['sao']])
            ->assertSessionHasNoErrors();

        $this->assertSame(['active', '900001'], [$user->refresh()->status, $user->id_number]);
        $this->assertSame(IdVerification::VERIFIED, $user->idVerification->refresh()->status);
        Storage::disk('local')->assertMissing('id-photos/card.jpg');
        Notification::assertSentTo($user, AccountApproved::class);
    }

    public function test_approving_never_takes_a_number_another_account_holds(): void
    {
        User::factory()->create(['id_number' => '900001']);
        $user = $this->applicant(IdVerification::REVIEW);

        $this->actingAs($this->admin)->patch(route('admin.users.update', $user), ['status' => 'active', 'roles' => ['sao']])
            ->assertSessionHasNoErrors();

        $this->assertSame(['active', null], [$user->refresh()->status, $user->id_number]);
    }

    public function test_an_admin_can_reject(): void
    {
        $user = $this->applicant(IdVerification::REVIEW);

        $this->actingAs($this->admin)->post(route('admin.users.reject', $user))->assertRedirect();

        $this->assertSame('pending', $user->refresh()->status);
        $this->assertSame(IdVerification::REJECTED, $user->idVerification->refresh()->status);
        Storage::disk('local')->assertMissing('id-photos/card.jpg');
    }

    public function test_a_slow_check_does_not_undo_an_admins_decision(): void
    {
        $this->aiReads('SANTOS, ANA');
        $user = $this->applicant(IdVerification::REJECTED);
        VerifyIdentity::dispatchSync($user->idVerification->id);

        $this->assertSame('pending', $user->refresh()->status);
    }

    public function test_a_company_name_from_staff_does_not_let_a_card_be_reused(): void
    {
        $this->aiReads('SANTOS, ANA');
        $first = $this->applicant(IdVerification::FAILED);
        $second = $this->applicant(IdVerification::FAILED);

        foreach ([$first, $second] as $user) {
            $this->actingAs($user)->post(route('id-verification.store'), [
                'first_name' => 'Ana', 'last_name' => 'Santos', 'id_number' => '900001',
                'photo' => UploadedFile::fake()->image('a.jpg'), 'company_name' => 'x',
            ]);
        }

        $this->assertSame(['active', '900001'], [$first->refresh()->status, $first->id_number]);
        $this->assertSame('pending', $second->refresh()->status);
        $this->assertDatabaseCount('companies', 0);
    }

    public function test_a_rejected_person_cannot_get_in_with_a_new_email(): void
    {
        $this->applicant(IdVerification::REJECTED);
        $this->aiReads('SANTOS, ANA');

        $again = $this->applicant();
        VerifyIdentity::dispatchSync($again->idVerification->id);

        $this->assertSame('pending', $again->refresh()->status);
        $this->assertSame(['review', 'used_before'], array_values($again->idVerification->refresh()->only(['status', 'reason'])));
    }

    public function test_a_permit_opens_one_employer_account_on_its_own(): void
    {
        Http::fake(['*' => Http::response(['candidates' => [['content' => ['parts' => [['text' => json_encode([
            'document_type' => 'business_permit', 'business_name' => 'ACME', 'permit_number' => 'BP-42',
        ])]]]]]])]);

        foreach (['BP-42', 'bp 42'] as $i => $number) {
            $employers[$i] = User::factory()->pending()->create();
            $employers[$i]->assignRole('industry_partner');
            app(IdVerificationService::class)
                ->submit($employers[$i], UploadedFile::fake()->image('p.jpg'), $number, 'Acme');
        }

        $this->assertSame('active', $employers[0]->refresh()->status);
        $this->assertSame('used_before', $employers[1]->idVerification->refresh()->reason);
        $this->assertSame('pending', $employers[1]->refresh()->status);
    }

    public function test_a_photo_replaced_while_it_was_being_read_approves_nothing(): void
    {
        $user = $this->applicant();
        $claim = $user->idVerification;
        Http::fake(['*' => function () use ($claim) {
            IdVerification::whereKey($claim->id)->update(['photo_path' => 'id-photos/other.jpg']);

            return Http::response(['candidates' => [['content' => ['parts' => [['text' => json_encode([
                'document_type' => 'school_id', 'school' => 'University of Cebu', 'campus' => 'Lapu-Lapu & Mandaue Campus',
                'id_number' => '900001', 'full_name' => 'SANTOS, ANA',
            ])]]]]]]);
        }]);

        VerifyIdentity::dispatchSync($claim->id);

        $this->assertSame('pending', $user->refresh()->status);
    }

    public function test_an_account_already_verified_cannot_be_rejected(): void
    {
        $user = $this->applicant(IdVerification::VERIFIED);

        $this->actingAs($this->admin)->post(route('admin.users.reject', $user))->assertStatus(422);
        $this->assertSame(IdVerification::VERIFIED, $user->idVerification->refresh()->status);
    }

    public function test_nobody_but_an_admin_can_open_a_photo(): void
    {
        $user = $this->applicant(IdVerification::REVIEW);

        $this->actingAs(User::factory()->alumniAffairs()->create())->get(route('admin.users.id-photo', $user))->assertForbidden();
        $this->actingAs($user)->get(route('admin.users.id-photo', $user))->assertRedirect();
    }

    public function test_a_forgotten_photo_is_purged_after_thirty_days(): void
    {
        $user = $this->applicant(IdVerification::REVIEW);

        // Queues that run at once (sync) ignore the delay; the age decides.
        PurgeIdPhoto::dispatchSync('id-photos/card.jpg');
        Storage::disk('local')->assertExists('id-photos/card.jpg');

        $this->travel(31)->days();
        PurgeIdPhoto::dispatchSync('id-photos/card.jpg');

        Storage::disk('local')->assertMissing('id-photos/card.jpg');
        $this->assertNull($user->idVerification->refresh()->photo_path);
    }

    public function test_deleting_the_account_deletes_the_photo(): void
    {
        $user = $this->applicant(IdVerification::REVIEW);

        $this->actingAs($this->admin)->delete(route('admin.users.destroy', $user));

        $this->assertModelMissing($user);
        Storage::disk('local')->assertMissing('id-photos/card.jpg');
    }
}
