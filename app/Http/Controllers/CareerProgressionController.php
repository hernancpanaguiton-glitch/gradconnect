<?php

namespace App\Http\Controllers;

use App\Models\EmploymentRecord;
use App\Models\GraduateProfile;
use App\Services\CareerHistoryExtractor;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Inertia\Inertia;
use Inertia\Response;

class CareerProgressionController extends Controller
{
    /**
     * The graduate's career timeline (FR8 "Employment Tracking" — career
     * progression): jobs and achievements, a summary of how far they have
     * come, and whatever was found in their latest résumé for them to review.
     * Jobs are also editable from the profile's Employment tab.
     */
    public function index(Request $request): Response
    {
        $profile = $request->user()->graduateProfile;

        $records = $profile
            ? $profile->employmentRecords()
                ->orderByDesc('is_current')
                ->orderByDesc('start_date')
                ->get()
            : collect();

        return Inertia::render('CareerProgression', [
            'hasProfile' => $profile !== null,
            'records' => $records,
            'achievements' => $profile
                ? $profile->achievements()->orderByDesc('date_awarded')->orderBy('id')->get(['id', 'title', 'issuer', 'date_awarded'])
                : [],
            'summary' => $profile ? $this->summary($profile, $records) : null,
            'suggestions' => $profile ? $this->suggestions($profile, $records) : null,
        ]);
    }

    /**
     * @param  Collection<int, EmploymentRecord>  $records
     * @return array{jobs: int, monthsOfExperience: int|null, yearsToFirstJob: int|null}
     */
    private function summary(GraduateProfile $profile, Collection $records): array
    {
        // A past job without an end date says nothing about how long it ran.
        $spans = $records
            ->filter(fn (EmploymentRecord $r) => $r->start_date !== null && ($r->is_current || $r->end_date !== null))
            ->map(fn (EmploymentRecord $r) => [$r->start_date, $r->is_current ? now()->startOfDay() : $r->end_date])
            ->sortBy(fn (array $span) => $span[0]);

        // Two jobs at once are one stretch of time, not two.
        $months = 0.0;
        $reached = null;
        foreach ($spans as [$start, $end]) {
            $from = $reached === null ? $start : $start->max($reached);
            if ($end->gt($from)) {
                $months += $from->diffInMonths($end);
                $reached = $end;
            }
        }

        $firstStart = $records->pluck('start_date')->filter()->min();

        return [
            'jobs' => $records->count(),
            'monthsOfExperience' => $spans->isEmpty() ? null : (int) round($months),
            'yearsToFirstJob' => $firstStart !== null && $profile->graduation_year !== null
                ? $firstStart->year - $profile->graduation_year
                : null,
        ];
    }

    /**
     * What the latest uploaded résumé adds to the profile, without entries
     * that are already there.
     *
     * @param  Collection<int, EmploymentRecord>  $records
     * @return array<string, mixed>|null
     */
    private function suggestions(GraduateProfile $profile, Collection $records): ?array
    {
        $resume = $profile->resumes()->where('source', 'uploaded')->latest('id')->first();

        if ($resume === null) {
            return null;
        }

        $key = CareerHistoryExtractor::key(...);
        $haveJobs = $records->map(fn (EmploymentRecord $r) => $key($r->job_title, $r->company_name));
        $haveTitles = $profile->achievements()->pluck('title')->map(fn (string $title) => $key($title));

        $found = $resume->career_suggestions ?? [];
        $jobs = collect($found['jobs'] ?? [])->reject(fn (array $job) => $haveJobs->contains($key($job['job_title'], $job['company_name'])))->values();
        $achievements = collect($found['achievements'] ?? [])->reject(fn (array $a) => $haveTitles->contains($key($a['title'])))->values();

        return [
            'resume_id' => $resume->id,
            'resume_name' => $resume->original_filename,
            'status' => $resume->career_status === 'ready' && $jobs->isEmpty() && $achievements->isEmpty() ? 'none' : $resume->career_status,
            'jobs' => $jobs,
            'achievements' => $achievements,
        ];
    }
}
