<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\AdminUpdateUserRequest;
use App\Models\AuditLog;
use App\Models\Department;
use App\Models\IdVerification;
use App\Models\User;
use App\Notifications\AccountApproved;
use App\Services\IdVerificationService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Spatie\Permission\Models\Role;
use Symfony\Component\HttpFoundation\StreamedResponse;

class UserController extends Controller
{
    public function __construct(private readonly IdVerificationService $verification) {}

    /**
     * List all users with their roles, paginated.
     */
    public function index(Request $request): Response
    {
        $users = User::with(['roles', 'idVerification:id,user_id,status'])
            ->when($request->input('search'), function ($query, $search) {
                $like = DB::getDriverName() === 'pgsql' ? 'ilike' : 'like';
                $query->where(function ($q) use ($search, $like) {
                    $q->where('first_name', $like, "%{$search}%")
                        ->orWhere('last_name', $like, "%{$search}%")
                        ->orWhere('email', $like, "%{$search}%")
                        ->orWhere('id_number', $like, "%{$search}%");
                });
            })
            ->latest()
            ->paginate(25)
            ->withQueryString();

        return Inertia::render('Admin/Users', [
            'users' => $users,
            'filters' => $request->only('search'),
        ]);
    }

    /**
     * Show the edit form for a user.
     */
    public function edit(User $user): Response
    {
        $user->load('roles');

        $roles = Role::orderBy('name')->get(['id', 'name']);
        $colleges = Department::colleges()->orderBy('name')->get(['id', 'name', 'code']);

        return Inertia::render('Admin/UserEdit', [
            'user' => $user,
            'roles' => $roles,
            'colleges' => $colleges,
            'verification' => $user->idVerification ? [
                ...$user->idVerification->only(['status', 'reason', 'claimed_number', 'company_name', 'attempts']),
                'has_photo' => $user->idVerification->photo_path !== null,
            ] : null,
        ]);
    }

    /**
     * Update a user's status and roles.
     */
    public function update(AdminUpdateUserRequest $request, User $user): RedirectResponse
    {
        $this->assertChangeIsSafe($request, $user);

        $wasInactive = $user->status !== 'active';

        $user->update([
            'status' => $request->status,
            'department_id' => $request->department_id,
        ]);
        $user->syncRoles($request->roles);

        // However the admin settles a waiting account, its ID photo goes.
        $claim = $user->idVerification;
        if ($claim !== null && $claim->status !== IdVerification::VERIFIED) {
            match ($request->status) {
                'active' => $this->verification->approve($claim),
                'suspended' => $this->verification->reject($claim),
                default => null,
            };
        }

        AuditLog::record(
            'user.updated',
            $request->user(),
            "Updated {$user->email}: status={$request->status}, roles=".implode(',', $request->roles),
        );

        // Notify the user when their pending account is approved.
        if ($wasInactive && $request->status === 'active') {
            $user->notify(new AccountApproved);
        }

        return redirect()->route('admin.users.index')->with('success', 'User updated.');
    }

    /** The ID or permit an applicant uploaded, while it waits for a decision. */
    public function idPhoto(User $user): StreamedResponse
    {
        $path = $user->idVerification?->photo_path;

        abort_if($path === null || ! Storage::disk('local')->exists($path), 404);

        return Storage::disk('local')->response($path, headers: [
            'Cache-Control' => 'no-store, private',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    /** Turn down an application. The account stays pending and cannot be used. */
    public function reject(Request $request, User $user): RedirectResponse
    {
        abort_unless($user->status === 'pending' && $user->idVerification !== null, 422, 'This account is not waiting for approval.');

        abort_unless($this->verification->reject($user->idVerification), 422, 'This account has already been verified.');

        AuditLog::record('user.rejected', $request->user(), "Rejected the application of {$user->email}");

        return redirect()->route('admin.users.index')->with('success', 'Application rejected.');
    }

    /**
     * Delete a user.
     */
    public function destroy(Request $request, User $user): RedirectResponse
    {
        if ($user->id === $request->user()->id) {
            return back()->with('error', 'You cannot delete your own account.');
        }

        if ($this->isLastActiveAdmin($user)) {
            return back()->with('error', 'This is the last active administrator — promote another admin first.');
        }

        AuditLog::record('user.deleted', $request->user(), "Deleted {$user->email}");

        $user->delete();

        return redirect()->route('admin.users.index')->with('success', 'User deleted.');
    }

    /**
     * Stop an administrator locking themselves — or everyone — out.
     *
     * Nothing prevented an admin from suspending their own account or
     * removing their own admin role, and with a single administrator (the
     * common case here) either action leaves the platform with no way back
     * into /admin at all.
     */
    private function assertChangeIsSafe(AdminUpdateUserRequest $request, User $user): void
    {
        $roles = $request->input('roles', []);
        $staysAdmin = in_array('admin', $roles, true);
        $staysActive = $request->input('status') === 'active';
        $messages = [];

        if ($user->id === $request->user()->id) {
            if (! $staysActive) {
                $messages['status'] = 'You cannot change your own account status.';
            }
            if (! $staysAdmin) {
                $messages['roles'] = 'You cannot remove your own admin role.';
            }
        } elseif ($this->isLastActiveAdmin($user) && (! $staysAdmin || ! $staysActive)) {
            if (! $staysActive) {
                $messages['status'] = 'This is the last active administrator — promote another admin first.';
            }
            if (! $staysAdmin) {
                $messages['roles'] = 'This is the last active administrator — promote another admin first.';
            }
        }

        if ($messages !== []) {
            throw ValidationException::withMessages($messages);
        }
    }

    private function isLastActiveAdmin(User $user): bool
    {
        if (! $user->hasRole('admin') || $user->status !== 'active') {
            return false;
        }

        return User::role('admin')
            ->where('status', 'active')
            ->whereKeyNot($user->id)
            ->doesntExist();
    }
}
