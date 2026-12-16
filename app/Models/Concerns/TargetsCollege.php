<?php

namespace App\Models\Concerns;

use App\Models\Department;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** For content that may be addressed to one college; no college means all. */
trait TargetsCollege
{
    public function department(): BelongsTo
    {
        return $this->belongsTo(Department::class);
    }

    /** Items for everyone, plus those for the college this user belongs to. */
    public function scopeForCollegeOf(Builder $query, User $user): Builder
    {
        $home = $user->homeDepartmentId();

        return $query->where(function (Builder $q) use ($home) {
            $q->whereNull('department_id');
            if ($home !== null) {
                $q->orWhereIn('department_id', Department::lineageIds($home));
            }
        });
    }
}
