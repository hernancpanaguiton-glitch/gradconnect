<?php

namespace Tests\Feature\Admin;

use App\Models\AuditLog;
use App\Models\Department;
use App\Models\SchoolIdRecord;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/** The official ID list that automatic account verification checks against. */
class SchoolIdListTest extends TestCase
{
    use RefreshDatabase;

    private const HEADER = "id_number,last_name,first_name,role,college_code\n";

    private User $admin;

    private Department $ccs;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolePermissionSeeder::class);
        $this->admin = User::factory()->admin()->create();
        $this->ccs = Department::create(['code' => 'CCS', 'name' => 'College of Computer Studies', 'type' => 'college']);
    }

    private function upload(string $csv): TestResponse
    {
        return $this->actingAs($this->admin)->post(route('admin.school-ids.store'), [
            'file' => UploadedFile::fake()->createWithContent('list.csv', $csv),
        ]);
    }

    public function test_a_list_is_imported_with_each_persons_role_and_college(): void
    {
        $this->upload(self::HEADER."900001,Santos,Ana Marie,department_head,ccs\n900002,Cruz,Ben,Graduate Student,\n900010,Go,Gia,Dean / Department Head,CCS\n900011,Ng,Hal,dean,CCS\n")
            ->assertSessionHasNoErrors();

        $this->assertDatabaseHas('school_id_records', [
            'id_number' => '900001', 'last_name' => 'Santos', 'first_name' => 'Ana Marie',
            'role' => 'department_head', 'department_id' => $this->ccs->id,
        ]);
        // The role may be written the way the screens show it.
        $this->assertDatabaseHas('school_id_records', ['id_number' => '900002', 'role' => 'student', 'department_id' => null]);
        $this->assertSame(3, SchoolIdRecord::where('role', 'department_head')->count());
        $this->assertTrue(AuditLog::where('action', 'school_ids.imported')->exists());
    }

    public function test_uploading_again_updates_rows_instead_of_duplicating_them(): void
    {
        $this->upload(self::HEADER."900001,Santos,Ana,sao,\n");
        $this->upload(self::HEADER."90-0001,Santos,Ana,alumni_affairs,\n900003,Lim,Cara,alumni,\n")
            ->assertSessionHas('import', fn (array $r) => $r['added'] === 1 && $r['updated'] === 1 && $r['rejected'] === []);

        $this->assertSame(2, SchoolIdRecord::count());
        $this->assertSame('alumni_affairs', SchoolIdRecord::firstWhere('id_number', '900001')->role);
    }

    public function test_bad_rows_are_rejected_with_a_reason_and_good_rows_still_import(): void
    {
        $this->upload(self::HEADER
            ."900001,Santos,Ana,student,\n"
            .",Cruz,Ben,student,\n"
            ."900004,Yu,Dan,teacher,\n"
            ."900005,Tan,Eve,department_head,NOPE\n"
            ."900006,Uy,Fay,industry_partner,\n"
            ."900007,Go,Hal,department_head,\n")
            ->assertSessionHas('import', fn (array $r) => $r['added'] === 1
                && count($r['rejected']) === 5
                && str_contains($r['rejected'][0], 'Row 3')
                && str_contains($r['rejected'][1], 'teacher'));

        $this->assertSame(1, SchoolIdRecord::count());
    }

    public function test_a_list_saved_by_excel_keeps_its_accents(): void
    {
        $this->upload("\xEF\xBB\xBF".self::HEADER."900007,Peña,José,student,\n");
        $this->upload(mb_convert_encoding(self::HEADER."900008,Nuñez,Iñigo,student,\n", 'Windows-1252', 'UTF-8'));

        $this->assertSame('Peña', SchoolIdRecord::firstWhere('id_number', '900007')?->last_name);
        $this->assertSame('Nuñez', SchoolIdRecord::firstWhere('id_number', '900008')?->last_name);
    }

    public function test_a_file_without_the_expected_columns_is_refused(): void
    {
        $this->upload("name,number\nAna,1\n")->assertSessionHasErrors('file');
        $this->assertSame(0, SchoolIdRecord::count());
    }

    public function test_an_entry_can_be_found_and_removed(): void
    {
        $this->upload(self::HEADER."900001,Santos,Ana,student,\n900002,Cruz,Ben,student,\n");

        $this->actingAs($this->admin)->get(route('admin.school-ids.index', ['search' => 'cruz']))
            ->assertInertia(fn ($page) => $page->component('Admin/SchoolIds')->has('records.data', 1)->where('total', 2));

        $record = SchoolIdRecord::firstWhere('id_number', '900002');
        $this->actingAs($this->admin)->delete(route('admin.school-ids.destroy', $record))->assertRedirect();
        $this->assertModelMissing($record);
    }

    public function test_only_admins_can_use_the_list(): void
    {
        $staff = User::factory()->alumniAffairs()->create();

        $this->actingAs($staff)->get(route('admin.school-ids.index'))->assertForbidden();
        $this->actingAs($staff)->post(route('admin.school-ids.store'))->assertForbidden();
    }
}
