<?php

namespace App\Http\Controllers;

use App\Models\JobMatchResult;
use App\Services\LearningResourceMatcher;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class JobRecommendationController extends Controller
{
    public function __construct(private readonly LearningResourceMatcher $resourceMatcher) {}

    /**
     * Show the graduate's ranked job recommendations.
     */
    public function index(Request $request): Response
    {
        $profile = $request->user()->graduateProfile;

        $matches = $profile
            ? $profile->matchResults()->recommended()->with(['jobPosting.company'])->get()
            : collect();

        $myFeedback = $profile
            ? $profile->user->matchFeedback()->pluck('rating', 'job_match_result_id')
            : collect();

        $matches->each(function (JobMatchResult $match) use ($myFeedback) {
            $match->learning_resources = $this->resourceMatcher->match($match->skill_gaps ?? []);
            $match->my_feedback = $myFeedback->get($match->id);
        });

        return Inertia::render('Recommendations/Index', [
            'matches' => $matches,
            'hasProfile' => $profile !== null,
        ]);
    }
}
