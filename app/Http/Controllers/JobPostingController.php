<?php

namespace App\Http\Controllers;

use App\Http\Presenters\CandidatePresenter;
use App\Http\Requests\StoreJobPostingRequest;
use App\Jobs\GenerateJobPostingEmbedding;
use App\Jobs\ScoreJobMatchesForJob;
use App\Models\Company;
use App\Models\JobApplication;
use App\Models\JobPosting;
use App\Models\Skill;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class JobPostingController extends Controller
{
    /**
     * List the industry partner's own job postings.
     */
    public function index(Request $request): Response
    {
        $company = Company::where('owner_user_id', $request->user()->id)->firstOrFail();

        $postings = $company->jobPostings()
            ->withCount('applications')
            ->latest()
            ->paginate(20);

        return Inertia::render('Postings/Index', [
            'company' => $company,
            'postings' => $postings,
        ]);
    }

    /**
     * Show the create job posting form.
     */
    public function create(): Response
    {
        $this->authorize('create', JobPosting::class);

        $skills = Skill::orderBy('category')->orderBy('name')->get(['id', 'name', 'category', 'slug']);

        return Inertia::render('Postings/Create', [
            'skills' => $skills,
        ]);
    }

    /**
     * Store a new job posting.
     */
    public function store(StoreJobPostingRequest $request): RedirectResponse
    {
        $this->authorize('create', JobPosting::class);

        $company = Company::where('owner_user_id', $request->user()->id)->firstOrFail();

        // safe() (not except()) so only validated keys reach the model —
        // raw input would let a crafted form set company_id,
        // posted_by_user_id or the embedding bookkeeping columns.
        $posting = $company->jobPostings()->create([
            ...$request->safe()->except('skills'),
            'posted_by_user_id' => $request->user()->id,
        ]);

        if ($request->has('skills')) {
            $skillPivot = collect($request->skills)->mapWithKeys(
                fn ($skill) => [
                    $skill['id'] => [
                        'is_required' => $skill['is_required'] ?? false,
                        'weight' => $skill['weight'] ?? 3,
                    ],
                ]
            );
            $posting->skills()->sync($skillPivot);
        }

        $this->embedThenMatch($posting);

        return redirect()->route('postings.index')->with('success', 'Job posting created.');
    }

    /**
     * Show the edit form for a job posting.
     */
    public function edit(JobPosting $posting): Response
    {
        $this->authorize('update', $posting);

        $posting->load('skills');
        $skills = Skill::orderBy('category')->orderBy('name')->get(['id', 'name', 'category', 'slug']);

        return Inertia::render('Postings/Edit', [
            'posting' => $posting,
            'skills' => $skills,
        ]);
    }

    /**
     * Update a job posting.
     */
    public function update(StoreJobPostingRequest $request, JobPosting $posting): RedirectResponse
    {
        $this->authorize('update', $posting);

        $posting->fill($request->safe()->except('skills'))->save();
        $skillsChanged = false;

        if ($request->has('skills')) {
            $skillPivot = collect($request->skills)->mapWithKeys(
                fn ($skill) => [
                    $skill['id'] => [
                        'is_required' => $skill['is_required'] ?? false,
                        'weight' => $skill['weight'] ?? 3,
                    ],
                ]
            );
            $changes = $posting->skills()->sync($skillPivot);
            $skillsChanged = array_filter($changes) !== [];
        }

        if ($posting->wasChanged(['title', 'description', 'responsibilities', 'qualifications'])) {
            $this->embedThenMatch($posting);
        } elseif ($posting->status === 'open' && ($skillsChanged || $posting->wasChanged('status'))) {
            ScoreJobMatchesForJob::dispatch($posting->id);
        }

        return back()->with('success', 'Job posting updated.');
    }

    /** A draft is only embedded; its candidates are found once it is published. */
    private function embedThenMatch(JobPosting $posting): void
    {
        GenerateJobPostingEmbedding::withChain(
            $posting->status === 'open' ? [new ScoreJobMatchesForJob($posting->id)] : []
        )->dispatch($posting->id);
    }

    /**
     * Delete a job posting.
     */
    public function destroy(JobPosting $posting): RedirectResponse
    {
        $this->authorize('delete', $posting);

        $posting->delete();

        return redirect()->route('postings.index')->with('success', 'Job posting deleted.');
    }

    /**
     * Show candidates who applied to a job posting.
     */
    public function candidates(Request $request, JobPosting $posting): Response
    {
        abort_unless(
            $posting->posted_by_user_id === $request->user()->id
                || $request->user()->hasPermissionTo('job_postings.moderate'),
            403,
        );

        $applications = $posting->applications()
            ->with(['graduateProfile.user', 'graduateProfile.department', 'resume', 'employerFeedback'])
            ->latest()
            ->paginate(30);

        // through() keeps the paginator shape the page's controls expect.
        $presenter = new CandidatePresenter($request->user());
        $applications->through(fn (JobApplication $application) => $presenter->applicant($application));

        return Inertia::render('Postings/Candidates', [
            'posting' => $posting,
            'applications' => $applications,
        ]);
    }

    /**
     * Public job board — list all open postings.
     */
    public function publicIndex(Request $request): Response
    {
        $query = JobPosting::open()
            ->with(['company', 'skills'])
            ->latest();

        if ($search = $request->input('search')) {
            $like = DB::getDriverName() === 'pgsql' ? 'ilike' : 'like';
            $query->where(function ($q) use ($search, $like) {
                $q->where('title', $like, "%{$search}%")
                    ->orWhere('description', $like, "%{$search}%");
            });
        }

        if ($employmentType = $request->input('employment_type')) {
            $query->where('employment_type', $employmentType);
        }

        if ($request->boolean('is_remote')) {
            $query->where('is_remote', true);
        }

        $postings = $query->paginate(20)->withQueryString();

        return Inertia::render('Jobs/Index', [
            'postings' => $postings,
            'filters' => $request->only(['search', 'employment_type', 'is_remote']),
        ]);
    }

    /**
     * Show a single job posting detail page.
     */
    public function show(Request $request, JobPosting $posting): Response
    {
        // Only open postings are public. A draft, a closed one, or one an
        // admin has moderated away stays visible to the partner who owns it
        // and to moderators, but not to graduates guessing IDs.
        abort_unless(
            $posting->status === 'open'
                || $posting->posted_by_user_id === $request->user()->id
                || $request->user()->hasPermissionTo('job_postings.moderate'),
            404,
        );

        $posting->load(['company', 'skills']);

        $userApplication = null;
        $userProfile = $request->user()->graduateProfile;

        if ($userProfile) {
            $userApplication = $posting->applications()
                ->where('graduate_profile_id', $userProfile->id)
                ->first();
        }

        return Inertia::render('Jobs/Show', [
            'posting' => $posting,
            'userApplication' => $userApplication,
        ]);
    }
}
