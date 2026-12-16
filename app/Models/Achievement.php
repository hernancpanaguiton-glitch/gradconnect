<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** An award, honour or certification on a graduate's career timeline. */
class Achievement extends Model
{
    /** @var array<string, array<int, string>> Shared by the form and by résumé suggestions. */
    public const RULES = [
        'title' => ['required', 'string', 'max:255'],
        'issuer' => ['nullable', 'string', 'max:255'],
        'date_awarded' => ['nullable', 'date', 'before_or_equal:today'],
    ];

    protected $fillable = ['graduate_profile_id', 'title', 'issuer', 'date_awarded'];

    protected function casts(): array
    {
        return ['date_awarded' => 'date:Y-m-d'];
    }

    public function graduateProfile(): BelongsTo
    {
        return $this->belongsTo(GraduateProfile::class);
    }
}
