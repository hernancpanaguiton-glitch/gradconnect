<?php

namespace App\Models;

use App\Models\Concerns\TargetsCollege;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Announcement extends Model
{
    use HasFactory, TargetsCollege;

    protected $fillable = [
        'created_by_user_id', 'department_id', 'title', 'body', 'audience', 'status', 'published_at',
    ];

    protected function casts(): array
    {
        return [
            'published_at' => 'datetime',
        ];
    }

    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_user_id');
    }

    public function scopePublished(Builder $query): Builder
    {
        return $query->where('status', 'published');
    }

    /**
     * Published announcements visible to a given role (or targeted at everyone).
     */
    public function scopeForRole(Builder $query, ?string $role): Builder
    {
        return $query->published()->where(function (Builder $q) use ($role) {
            $q->whereNull('audience');
            if ($role !== null) {
                $q->orWhere('audience', $role);
            }
        });
    }

    /**
     * Active users this announcement should notify: everyone if the
     * audience is null, otherwise just the targeted role; and only one
     * college's people when it names a college.
     *
     * @return \Illuminate\Support\Collection<int, User>
     */
    public function notifiableUsers(): \Illuminate\Support\Collection
    {
        $query = $this->audience
            ? User::role($this->audience)
            : User::query();

        $query->when($this->department_id, fn (Builder $q, int $id) => $q->inCollege($id));

        // Eager-load preferences: each notification's via() consults them, so
        // without this a fan-out to every user is an N+1.
        return $query->where('status', 'active')->with('notificationPreferences')->get();
    }
}
