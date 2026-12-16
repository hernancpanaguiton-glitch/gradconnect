<?php

namespace App\Services;

use App\Models\GraduateProfile;
use App\Models\JobMatchResult;
use App\Models\JobPosting;
use App\Models\Skill;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Support\Collection;

class SkillGapAnalyzer
{
    /**
     * Rank a graduate's missing/matched skills by how often they show up
     * across their job matches. Shared by SkillGapController (full page)
     * and DashboardController (dashboard preview) so both read the same
     * numbers rather than drifting apart.
     *
     * @return array{gaps: Collection, strengths: Collection, coverage: int|null, totalMatches: int}
     */
    public function analyze(GraduateProfile $profile, int $limit = 10): array
    {
        $matches = $profile->matchResults()
            ->whereHas('jobPosting', fn ($query) => $query->where('status', 'open'))
            ->with('jobPosting.skills.aliases')
            ->get();

        $perMatch = $matches->map(fn (JobMatchResult $match) => $this->skillsOf($match, $profile));
        $names = Skill::canonicalNames($perMatch->flatten()->unique()->all());

        $count = fn (string $side) => $perMatch
            ->flatMap(fn (array $skills) => collect($skills[$side])->map(fn (string $name) => $names[$name])->unique())
            ->countBy()
            ->sortDesc();

        $gaps = $count('gaps');
        $matched = $count('matched');
        $totalMatches = $matches->count();

        $toRanked = fn (Collection $counts) => $counts
            ->take($limit)
            ->map(fn (int $count, string $skill) => [
                'skill' => $skill,
                'count' => $count,
                'percent' => (int) round($count / $totalMatches * 100),
            ])
            ->values();

        $seen = $gaps->keys()->merge($matched->keys())->unique()->count();

        return [
            'gaps' => $toRanked($gaps),
            'strengths' => $toRanked($matched),
            'coverage' => $seen > 0 ? (int) round($matched->count() / $seen * 100) : null,
            'totalMatches' => $totalMatches,
        ];
    }

    /**
     * Every skill one job lists, required ones first, and whether the
     * graduate has it.
     *
     * @return array<int, array{skill: string, required: bool, have: bool}>
     */
    public function compare(GraduateProfile $profile, JobPosting $posting): array
    {
        $posting->loadMissing('skills.aliases');
        $held = $this->heldIds($profile, $posting->skills);

        return $posting->skills
            ->sortBy([
                fn (Skill $a, Skill $b) => (int) $b->pivot->is_required <=> (int) $a->pivot->is_required,
                fn (Skill $a, Skill $b) => $a->name <=> $b->name,
            ])
            ->map(fn (Skill $skill) => [
                'skill' => $skill->name,
                'required' => (bool) $skill->pivot->is_required,
                'have' => in_array($skill->id, $held, true),
            ])
            ->values()
            ->all();
    }

    /**
     * What the AI found for one match. Scoring is skipped when the AI is down
     * or a run is out of time; the job's own required skills answer instead,
     * so the page is never blank for lack of an AI reply.
     *
     * @return array{gaps: array<int, string>, matched: array<int, string>}
     */
    private function skillsOf(JobMatchResult $match, GraduateProfile $profile): array
    {
        if ($match->skill_gaps !== null || $match->matched_skills !== null) {
            $clean = fn (?array $skills) => array_values(array_filter(array_map(fn ($s) => trim((string) $s), $skills ?? []), fn ($s) => $s !== ''));

            return ['gaps' => $clean($match->skill_gaps), 'matched' => $clean($match->matched_skills)];
        }

        $required = $match->jobPosting->skills->filter(fn (Skill $skill) => (bool) $skill->pivot->is_required);
        $held = $this->heldIds($profile, $required);
        [$matched, $gaps] = $required->partition(fn (Skill $skill) => in_array($skill->id, $held, true));

        return ['gaps' => $gaps->pluck('name')->all(), 'matched' => $matched->pluck('name')->all()];
    }

    /**
     * Which of these skills the graduate listed on their profile or mentions,
     * by name or alias, in their primary résumé.
     *
     * @param  EloquentCollection<int, Skill>  $skills
     * @return array<int, int>
     */
    private function heldIds(GraduateProfile $profile, EloquentCollection $skills): array
    {
        $profile->loadMissing(['skills', 'primaryResume']);
        $listed = $profile->skills->modelKeys();
        $text = (string) $profile->primaryResume?->extracted_text;

        return $skills
            ->filter(fn (Skill $skill) => in_array($skill->id, $listed, true)
                || $skill->aliases->pluck('alias')->push($skill->name)->contains(fn (string $name) => $this->mentions($text, $name)))
            ->modelKeys();
    }

    private function mentions(string $text, string $name): bool
    {
        // Whole words only, so "Java" is not found in "JavaScript" nor "C" in
        // "C++". One- and two-letter names must also match case: "go" and "r"
        // are ordinary text, "Go" and "R" are usually the skill.
        $flags = mb_strlen($name) <= 2 ? 'u' : 'iu';

        return preg_match('/(?<![\w+#])'.preg_quote($name, '/').'(?![\w+#])/'.$flags, $text) === 1;
    }
}
