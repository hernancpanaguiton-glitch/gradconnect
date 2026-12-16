<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class JobMatchResult extends Model
{
    use HasFactory;

    protected $fillable = [
        'job_posting_id', 'graduate_profile_id', 'resume_id',
        'similarity', 'fit_score', 'explanation', 'skill_gaps',
        'matched_skills', 'recommendation', 'scored_by', 'scored_at', 'input_hash',
    ];

    protected function casts(): array
    {
        return [
            'similarity' => 'float',
            'fit_score' => 'integer',
            'skill_gaps' => 'array',
            'matched_skills' => 'array',
            'scored_at' => 'datetime',
        ];
    }

    /**
     * Matches worth recommending, best first: the job is open and the score
     * is not below the administrator's floor ('matching_min_fit_score').
     * Unscored pairs come last rather than disappearing during an AI outage.
     */
    public function scopeRecommended(Builder $query): Builder
    {
        $minimum = Setting::getInt('matching_min_fit_score', 0);

        return $query
            ->whereHas('jobPosting', fn (Builder $q) => $q->where('status', 'open'))
            ->where(fn (Builder $q) => $q->whereNull('fit_score')->orWhere('fit_score', '>=', $minimum))
            ->orderByRaw('fit_score is null')
            ->orderByDesc('fit_score')
            ->orderByDesc('similarity');
    }

    public function jobPosting(): BelongsTo
    {
        return $this->belongsTo(JobPosting::class);
    }

    public function graduateProfile(): BelongsTo
    {
        return $this->belongsTo(GraduateProfile::class);
    }

    public function resume(): BelongsTo
    {
        return $this->belongsTo(Resume::class);
    }
}
