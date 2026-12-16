<?php

namespace App\Services;

use App\Models\Department;
use App\Models\SchoolIdRecord;
use App\Support\Roles;
use Illuminate\Support\Str;

/** Reads the school's official ID list (CSV) into school_id_records. */
class SchoolIdImporter
{
    public const COLUMNS = ['id_number', 'last_name', 'first_name', 'role', 'college_code'];

    /**
     * @return array{added: int, updated: int, rejected: array<int, string>}|null Null when the columns are missing.
     */
    public function import(string $path): ?array
    {
        $csv = (string) file_get_contents($path);
        $csv = preg_replace('/^\xEF\xBB\xBF/', '', $csv);

        // Excel's plain "CSV" option saves names like Nuñez in Windows-1252.
        if (! mb_check_encoding($csv, 'UTF-8')) {
            $csv = mb_convert_encoding($csv, 'UTF-8', 'Windows-1252');
        }

        $handle = fopen('php://temp', 'r+');
        fwrite($handle, $csv);
        rewind($handle);

        $header = array_map(fn ($h) => Str::snake(Str::lower(trim((string) $h))), fgetcsv($handle, escape: '') ?: []);

        if (array_diff(self::COLUMNS, $header) !== []) {
            return null;
        }

        $colleges = Department::colleges()->pluck('id', 'code')->mapWithKeys(fn ($id, $code) => [Str::upper($code) => $id]);
        $rows = [];
        $rejected = [];

        for ($line = 2; ($cells = fgetcsv($handle, escape: '')) !== false; $line++) {
            if ($cells === [null]) {
                continue;
            }

            $row = array_map('trim', array_combine($header, array_pad(array_slice($cells, 0, count($header)), count($header), '')));
            $number = SchoolIdRecord::normalizeNumber($row['id_number']);
            $role = $this->role($row['role']);
            $code = Str::upper($row['college_code']);

            $problem = match (true) {
                strlen($number) < 4 => 'the ID number is missing or too short',
                $row['last_name'] === '' || $row['first_name'] === '' => 'the first or last name is missing',
                $role === null => "\"{$row['role']}\" is not a role that uses a school ID",
                $code !== '' && ! $colleges->has($code) => "there is no college with the code \"{$row['college_code']}\"",
                // They are let in unseen, then see one college's data, so the
                // list has to say which.
                $role === Roles::DEPARTMENT_HEAD && $code === '' => 'a department head needs a college code',
                default => null,
            };

            if ($problem !== null) {
                $rejected[] = "Row {$line}: {$problem}.";

                continue;
            }

            // Keyed by number: a person listed twice in one file counts once.
            $rows[$number] = [
                'id_number' => $number,
                'last_name' => $row['last_name'],
                'first_name' => $row['first_name'],
                'role' => $role,
                'department_id' => $colleges->get($code),
            ];
        }

        fclose($handle);

        $updated = 0;
        foreach (array_chunk($rows, 500) as $chunk) {
            $updated += SchoolIdRecord::whereIn('id_number', array_column($chunk, 'id_number'))->count();
            SchoolIdRecord::upsert($chunk, ['id_number'], ['last_name', 'first_name', 'role', 'department_id']);
        }

        return ['added' => count($rows) - $updated, 'updated' => $updated, 'rejected' => $rejected];
    }

    /** Accept a role's key ("sao"), "dean", or the name the screens show. */
    private function role(string $value): ?string
    {
        $value = Str::lower($value);
        $key = Roles::canonical(str_replace(' ', '_', $value));

        foreach (Roles::LABELS as $role => $label) {
            if ($role !== Roles::INDUSTRY_PARTNER && ($key === $role || $value === Str::lower($label))) {
                return $role;
            }
        }

        return null;
    }
}
