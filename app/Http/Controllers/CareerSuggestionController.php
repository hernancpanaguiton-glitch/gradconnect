<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreEmploymentRecordRequest;
use App\Jobs\ExtractCareerHistory;
use App\Models\Achievement;
use App\Models\Resume;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** The graduate's review of what was found in their résumé. */
class CareerSuggestionController extends Controller
{
    /** Read the résumé (again). */
    public function scan(Request $request, Resume $resume): RedirectResponse
    {
        $this->assertOwner($request, $resume);
        abort_unless($resume->source === 'uploaded', 422, 'Only an uploaded résumé can be read.');

        $resume->update(['career_status' => 'reading', 'career_suggestions' => null]);
        ExtractCareerHistory::dispatch($resume->id);

        return back();
    }

    /** Save the entries the graduate kept, as they corrected them. */
    public function store(Request $request, Resume $resume): RedirectResponse
    {
        $this->assertOwner($request, $resume);

        $data = $request->validate([
            'jobs' => ['present', 'array', 'max:20'],
            'achievements' => ['present', 'array', 'max:20'],
            ...$this->rulesFor('jobs', (new StoreEmploymentRecordRequest)->rules()),
            ...$this->rulesFor('achievements', Achievement::RULES),
        ]);

        DB::transaction(function () use ($resume, $data): void {
            // Only the request that closes the review saves, so a double click
            // cannot add everything twice.
            $closed = Resume::whereKey($resume->id)->where('career_status', 'ready')
                ->update(['career_status' => 'done', 'career_suggestions' => null]);
            abort_unless($closed === 1, 422, 'These suggestions have already been reviewed.');

            $resume->graduateProfile->employmentRecords()->createMany($data['jobs']);
            $resume->graduateProfile->achievements()->createMany($data['achievements']);
        });

        $added = count($data['jobs']) + count($data['achievements']);

        return back()->with('success', $added === 0 ? 'Suggestions dismissed.' : "Added {$added} to your career timeline.");
    }

    /**
     * The single-entry form's rules, applied to each entry of a list.
     *
     * @param  array<string, array<int, mixed>>  $rules
     * @return array<string, array<int, mixed>>
     */
    private function rulesFor(string $list, array $rules): array
    {
        return collect($rules)->mapWithKeys(fn (array $set, string $field) => [
            "{$list}.*.{$field}" => str_replace(
                ['exclude_if:is_current', 'after_or_equal:start_date'],
                ["exclude_if:{$list}.*.is_current", "after_or_equal:{$list}.*.start_date"],
                $set,
            ),
        ])->all();
    }

    private function assertOwner(Request $request, Resume $resume): void
    {
        abort_unless($resume->graduateProfile->user_id === $request->user()->id, 403);
    }
}
