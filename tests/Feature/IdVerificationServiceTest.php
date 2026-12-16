<?php

namespace Tests\Feature;

use App\Jobs\VerifyIdentity;
use App\Models\IdVerification;
use App\Models\SchoolIdRecord;
use App\Models\User;
use App\Services\AiChatClient;
use App\Services\IdVerificationService;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Sleep;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * What the check concludes from what the AI read. The AI only reads the
 * card; these rules, not the AI, decide whether it is enough. Every person
 * and number here is made up.
 */
class IdVerificationServiceTest extends TestCase
{
    use RefreshDatabase;

    private const CARD = [
        'document_type' => 'school_id',
        'school' => 'University of Cebu',
        'campus' => 'Lapu-Lapu & Mandaue Campus',
        'id_number' => '900001',
        'full_name' => 'PEÑA, ANA MARIE R.',
        'category' => 'College Faculty',
    ];

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolePermissionSeeder::class);
        Storage::fake('local');
        Sleep::fake();
        config(['services.gemini.api_key' => 'test-key', 'services.gemini.chat_model' => 'gemini-test']);

        SchoolIdRecord::create([
            'id_number' => '900001', 'last_name' => 'Peña', 'first_name' => 'Ana Marie', 'role' => 'sao',
        ]);
    }

    /** @param array<string, mixed>|null $reading Null stands for an AI outage. */
    private function aiReads(?array $reading): void
    {
        Http::fake(['*' => $reading === null
            ? Http::response([], 503)
            : Http::response(['candidates' => [['content' => ['parts' => [['text' => json_encode($reading)]]]]]])]);
    }

    /** @param array<string, string> $name */
    private function claim(string $role = 'sao', string $number = '900001', array $name = []): IdVerification
    {
        $user = User::factory()->pending()->create($name + ['first_name' => 'Ana Marie', 'last_name' => 'Pena']);
        $user->assignRole($role);
        Storage::disk('local')->put('id-photos/test.jpg', 'photo-bytes');

        return $user->idVerification()->create([
            'status' => IdVerification::CHECKING, 'claimed_number' => $number, 'photo_path' => 'id-photos/test.jpg',
        ]);
    }

    private function outcome(IdVerification $claim): string
    {
        return app(IdVerificationService::class)->check($claim);
    }

    public function test_a_card_that_matches_the_form_and_the_list_is_verified(): void
    {
        $this->aiReads(self::CARD);

        // "PEÑA, ANA MARIE R." against "Ana Marie" + "Pena": order, case,
        // accents and the middle initial do not matter.
        $this->assertSame(IdVerificationService::VERIFIED, $this->outcome($this->claim()));
    }

    public function test_the_photo_is_sent_to_the_ai_as_an_image(): void
    {
        $this->aiReads(self::CARD);
        $this->outcome($this->claim());

        Http::assertSent(fn ($request) => $request['contents'][0]['parts'][1]['inline_data']['data'] === base64_encode('photo-bytes')
            && ! str_contains($request['contents'][0]['parts'][0]['text'], '900001'));
    }

    /** @param array<string, mixed> $change */
    #[DataProvider('cardsThatDoNotMatch')]
    public function test_a_card_that_does_not_match_is_refused(array $change): void
    {
        $this->aiReads(array_merge(self::CARD, $change));

        $this->assertSame(IdVerificationService::NO_MATCH, $this->outcome($this->claim()));
    }

    /** @return array<string, array{0: array<string, mixed>}> */
    public static function cardsThatDoNotMatch(): array
    {
        return [
            'another number' => [['id_number' => '900002']],
            'another name' => [['full_name' => 'SANTOS, ANA MARIE R.']],
            'another school' => [['school' => 'Other University', 'campus' => 'Lapu-Lapu']],
            'another campus' => [['campus' => 'Main Campus']],
            'not a school id' => [['document_type' => 'other']],
        ];
    }

    public function test_a_card_the_ai_cannot_read_is_unreadable(): void
    {
        $this->aiReads(['document_type' => 'school_id', 'id_number' => null, 'full_name' => null]);

        $this->assertSame(IdVerificationService::UNREADABLE, $this->outcome($this->claim()));
    }

    public function test_a_role_the_list_does_not_give_is_refused(): void
    {
        // Faculty hold the same card, so without this anyone on staff could
        // register as a dean or an administrator.
        $this->aiReads(self::CARD);

        $this->assertSame(IdVerificationService::NOT_LISTED, $this->outcome($this->claim('department_head')));
        $this->assertSame(IdVerificationService::NOT_LISTED, $this->outcome($this->claim('admin')));
    }

    public function test_a_number_that_is_not_on_the_list_is_refused(): void
    {
        $this->aiReads(array_merge(self::CARD, ['id_number' => '900009']));

        $this->assertSame(IdVerificationService::NOT_LISTED, $this->outcome($this->claim(number: '900009')));
    }

    public function test_a_listed_number_under_somebody_elses_name_is_refused(): void
    {
        $this->aiReads(array_merge(self::CARD, ['full_name' => 'CRUZ, BEN']));

        $claim = $this->claim(name: ['first_name' => 'Ben', 'last_name' => 'Cruz']);

        $this->assertSame(IdVerificationService::NOT_LISTED, $this->outcome($claim));
    }

    public function test_a_number_already_used_by_an_account_is_refused(): void
    {
        User::factory()->create(['id_number' => '900001']);
        $this->aiReads(self::CARD);

        $this->assertSame(IdVerificationService::NOT_LISTED, $this->outcome($this->claim()));
    }

    public function test_a_name_made_only_of_symbols_never_matches(): void
    {
        $this->aiReads(self::CARD);

        $this->assertSame(IdVerificationService::NO_MATCH, $this->outcome($this->claim(name: ['first_name' => '--', 'last_name' => '..'])));
    }

    public function test_a_listed_student_may_register_as_an_alumnus(): void
    {
        // The list is refreshed once a term, so people graduate in between.
        SchoolIdRecord::where('id_number', '900001')->update(['role' => 'student']);
        $this->aiReads(self::CARD);

        $this->assertSame(IdVerificationService::VERIFIED, $this->outcome($this->claim('alumni')));
    }

    public function test_an_ai_outage_is_not_counted_as_a_bad_card(): void
    {
        $this->aiReads(null);

        $this->assertSame(IdVerificationService::UNAVAILABLE, $this->outcome($this->claim()));
    }

    public function test_a_busy_ai_service_is_asked_again(): void
    {
        Http::fake(['*' => Http::sequence()
            ->push([], 503)
            ->push(['candidates' => [['content' => ['parts' => [['text' => json_encode(self::CARD)]]]]]])]);

        $this->assertSame(IdVerificationService::VERIFIED, $this->outcome($this->claim()));
    }

    public function test_groq_reads_the_photo_and_gemini_takes_over_when_it_is_busy(): void
    {
        config(['services.groq.api_key' => 'groq-key', 'services.groq.api_url' => 'https://groq.test/chat']);
        $groq = fn () => Http::response(['choices' => [['message' => ['content' => json_encode(self::CARD)]]]]);
        Http::fake(['groq.test/*' => Http::sequence()->pushResponse($groq())->push([], 429), '*' => Http::response(
            ['candidates' => [['content' => ['parts' => [['text' => json_encode(['id_number' => '900002'] + self::CARD)]]]]]])]);
        $claim = $this->claim();

        $this->assertSame(IdVerificationService::VERIFIED, $this->outcome($claim));
        Http::assertSentCount(1);
        Http::assertSent(fn ($r) => $r['model'] === config('services.groq.vision_model')
            && str_ends_with($r['messages'][0]['content'][1]['image_url']['url'], base64_encode('photo-bytes')));

        // The second photo is answered by Gemini, which reads another number.
        $this->assertSame(IdVerificationService::NO_MATCH, $this->outcome($claim));
    }

    public function test_the_job_outlives_every_try(): void
    {
        $job = new VerifyIdentity(1);

        $this->assertGreaterThan(AiChatClient::IMAGE_TRIES * (int) (config('ai.http.timeout') + config('ai.http.image_timeout')), $job->timeout);
        $this->assertGreaterThan($job->timeout, (int) config('queue.connections.database.retry_after'));
    }

    public function test_a_permit_naming_the_company_is_verified(): void
    {
        $this->aiReads(['document_type' => 'business_permit', 'business_name' => 'ACME SOFTWARE, INC.', 'permit_number' => 'BP-2026-0042']);
        $claim = $this->claim('industry_partner', 'BP 2026 0042');
        $claim->update(['company_name' => 'Acme Software Inc']);

        $this->assertSame(IdVerificationService::VERIFIED, $this->outcome($claim));
    }

    public function test_a_permit_for_another_company_or_number_is_refused(): void
    {
        $this->aiReads(['document_type' => 'business_permit', 'business_name' => 'Other Trading', 'permit_number' => 'BP-2026-0042']);
        $claim = $this->claim('industry_partner', 'BP-2026-0042');
        $claim->update(['company_name' => 'Acme Software']);
        $this->assertSame(IdVerificationService::NO_MATCH, $this->outcome($claim));

        $claim->update(['company_name' => 'Other Trading', 'claimed_number' => 'BP-1']);
        $this->assertSame(IdVerificationService::NO_MATCH, $this->outcome($claim));
    }
}
