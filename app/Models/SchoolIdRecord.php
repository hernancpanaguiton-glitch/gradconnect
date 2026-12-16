<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

/** One person on the school's official ID list. */
class SchoolIdRecord extends Model
{
    protected $fillable = ['id_number', 'last_name', 'first_name', 'role', 'department_id'];

    public function department(): BelongsTo
    {
        return $this->belongsTo(Department::class);
    }

    /**
     * ID numbers compare by their letters and digits only, so "19-12345"
     * typed on the form equals "1912345" read off the card.
     */
    public static function normalizeNumber(?string $number): string
    {
        return preg_replace('/[^A-Z0-9]/', '', Str::upper(Str::ascii((string) $number)));
    }
}
