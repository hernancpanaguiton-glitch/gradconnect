<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\RegisterRequest;
use App\Models\IdVerification;
use App\Services\IdVerificationService;
use App\Support\Roles;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/** Where an applicant waits for, or retries, the check of their ID. */
class IdVerificationController extends Controller
{
    public function show(Request $request): Response|RedirectResponse
    {
        $user = $request->user();
        $claim = $user->idVerification;

        if ($claim === null || $user->status !== 'pending') {
            return redirect()->route('dashboard');
        }

        return Inertia::render('Auth/VerifyIdentity', [
            'status' => $claim->status,
            // "Not on the list" is for the admin. Telling the applicant would
            // let anyone test which numbers and names the school has.
            'reason' => $claim->reason === IdVerificationService::UNREADABLE
                ? IdVerificationService::UNREADABLE
                : IdVerificationService::NO_MATCH,
            'attemptsLeft' => max(0, IdVerificationService::MAX_ATTEMPTS - $claim->attempts),
            'isEmployer' => $user->hasRole(Roles::INDUSTRY_PARTNER),
            'claim' => [
                'first_name' => $user->first_name,
                'last_name' => $user->last_name,
                'id_number' => $claim->claimed_number,
                'company_name' => $claim->company_name,
            ],
        ]);
    }

    public function store(Request $request, IdVerificationService $service): RedirectResponse
    {
        $user = $request->user();
        $claim = $user->idVerification;

        abort_unless($user->status === 'pending' && $claim?->status === IdVerification::FAILED, 422,
            'This account is not waiting for a new photo.');

        $data = $request->validate([
            'first_name' => ['required', 'string', 'max:255'],
            'last_name' => ['required', 'string', 'max:255'],
            'id_number' => RegisterRequest::ID_NUMBER_RULES,
            'company_name' => [Rule::requiredIf($user->hasRole(Roles::INDUSTRY_PARTNER)), 'nullable', 'string', 'max:255'],
            'photo' => RegisterRequest::PHOTO_RULES,
        ]);

        // Two submits at once: only the one that moves the row goes on.
        abort_unless(
            IdVerification::whereKey($claim->id)->where('status', IdVerification::FAILED)
                ->update(['status' => IdVerification::CHECKING]) === 1,
            422, 'Your photo is already being checked.');

        $user->update(['first_name' => $data['first_name'], 'last_name' => $data['last_name']]);
        $service->submit($user, $request->file('photo'), $data['id_number'], $data['company_name'] ?? null);

        return redirect()->route('id-verification.show');
    }
}
