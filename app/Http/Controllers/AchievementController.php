<?php

namespace App\Http\Controllers;

use App\Models\Achievement;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

class AchievementController extends Controller
{
    public function store(Request $request): RedirectResponse
    {
        $data = $request->validate(Achievement::RULES);

        $request->user()->graduateProfile()->firstOrCreate(['user_id' => $request->user()->id])
            ->achievements()->create($data);

        return back()->with('success', 'Achievement added.');
    }

    public function update(Request $request, Achievement $achievement): RedirectResponse
    {
        $this->assertOwner($request, $achievement);

        $achievement->update($request->validate(Achievement::RULES));

        return back()->with('success', 'Achievement updated.');
    }

    public function destroy(Request $request, Achievement $achievement): RedirectResponse
    {
        $this->assertOwner($request, $achievement);

        $achievement->delete();

        return back()->with('success', 'Achievement removed.');
    }

    private function assertOwner(Request $request, Achievement $achievement): void
    {
        abort_unless($achievement->graduateProfile->user_id === $request->user()->id, 403);
    }
}
