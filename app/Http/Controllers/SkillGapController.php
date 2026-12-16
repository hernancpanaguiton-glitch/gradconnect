<?php

namespace App\Http\Controllers;

use App\Models\GraduateProfile;
use App\Models\JobPosting;
use App\Services\LearningResourceMatcher;
use App\Services\SkillGapAnalyzer;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Inertia\Inertia;
use Inertia\Response;

class SkillGapController extends Controller
{
    public function __construct(
        private readonly SkillGapAnalyzer $analyzer,
        private readonly LearningResourceMatcher $resourceMatcher,
    ) {}

    /**
     * Skill-gap analysis for a graduate/alumnus (manuscript Figure 29,
     * "View Skill Gap Analysis" — actors: Alumni, Graduate Student).
     *
     * Two views: how often each skill is missing or matched across the
     * graduate's job matches, and a map of one job they choose as a goal.
     */
    public function index(Request $request): Response
    {
        $profile = $request->user()->graduateProfile;

        if (! $profile) {
            return Inertia::render('SkillGap', [
                'hasProfile' => false,
                'hasMatches' => false,
                'matching' => 'no_resume',
                'gaps' => [],
                'strengths' => [],
                'coverage' => null,
                'totalMatches' => 0,
                'yourSkills' => [],
                'jobs' => [],
                'target' => null,
            ]);
        }

        $analysis = $this->analyzer->analyze($profile);

        return Inertia::render('SkillGap', [
            'hasProfile' => true,
            'hasMatches' => $analysis['totalMatches'] > 0,
            'matching' => $this->matchingState($profile),
            'gaps' => $this->attachRecommendedResources($analysis['gaps']),
            'strengths' => $analysis['strengths'],
            'coverage' => $analysis['coverage'],
            'totalMatches' => $analysis['totalMatches'],
            'yourSkills' => $profile->skillNames(),
            // Only jobs that list skills can be mapped.
            'jobs' => JobPosting::open()->has('skills')->with('company:id,name')->orderBy('title')
                ->get(['id', 'title', 'company_id'])
                ->map(fn (JobPosting $job) => ['id' => $job->id, 'title' => $job->title, 'company' => $job->company?->name]),
            'target' => $this->target($profile, $request->integer('job')),
        ]);
    }

    /** Why the page may have nothing to show: no_resume|running|failed|none. */
    private function matchingState(GraduateProfile $profile): string
    {
        $resume = $profile->primaryResume;

        return match (true) {
            $resume === null => 'no_resume',
            in_array($resume->embedding_status, ['pending', 'processing'], true) => 'running',
            $resume->embedding_status === 'failed' => 'failed',
            // Scoring follows the embedding and takes up to a few minutes.
            $resume->embedded_at?->gt(now()->subMinutes(10)) === true => 'running',
            default => 'none',
        };
    }

    /** @return array<string, mixed>|null */
    private function target(GraduateProfile $profile, int $jobId): ?array
    {
        $posting = $jobId > 0 ? JobPosting::open()->with('company')->find($jobId) : null;

        if ($posting === null) {
            return null;
        }

        $skills = collect($this->analyzer->compare($profile, $posting));
        $resources = $this->resourceMatcher->match($skills->where('have', false)->pluck('skill')->all());

        return [
            'id' => $posting->id,
            'title' => $posting->title,
            'company' => $posting->company?->name,
            'skills' => $skills->map(fn (array $skill) => $skill + ['resources' => $resources[$skill['skill']] ?? []])->all(),
        ];
    }

    private function attachRecommendedResources(Collection $gaps): Collection
    {
        $bySkillName = $this->resourceMatcher->match($gaps->pluck('skill')->all());

        return $gaps->map(function (array $gap) use ($bySkillName) {
            $gap['resources'] = $bySkillName[$gap['skill']] ?? [];

            return $gap;
        })->values();
    }
}
