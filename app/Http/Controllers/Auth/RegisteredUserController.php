<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\RegisterRequest;
use App\Models\AuditLog;
use App\Models\Department;
use App\Models\Setting;
use App\Models\User;
use App\Services\IdVerificationService;
use App\Support\Roles;
use Illuminate\Auth\Events\Registered;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Inertia\Inertia;
use Inertia\Response;

class RegisteredUserController extends Controller
{
    /**
     * Display the registration view.
     */
    public function create(): Response
    {
        return Inertia::render('Auth/Register', [
            // Graduates pick their program, grouped by college.
            'colleges' => Department::colleges()
                ->with(['children' => fn ($query) => $query->select('id', 'name', 'parent_id')->orderBy('name')])
                ->orderBy('name')
                ->get(['id', 'name']),
        ]);
    }

    /**
     * Handle an incoming registration request.
     *
     * Every account starts pending. IdVerificationService activates it when
     * the photo matches what was typed and the school's list.
     */
    public function store(RegisterRequest $request, IdVerificationService $verification): RedirectResponse
    {
        abort_unless(Setting::getBool('registration_enabled', true), 403, 'Registration is currently disabled.');

        $role = $request->validated('role');

        $user = DB::transaction(function () use ($request, $role): User {
            $user = User::create([
                'first_name' => $request->first_name,
                'last_name' => $request->last_name,
                'email' => $request->email,
                'password' => Hash::make($request->password),
                'status' => 'pending',
            ]);

            $user->assignRole($role);

            if (Roles::isSelfService($role)) {
                $program = Department::findOrFail($request->validated('program_id'));

                $user->graduateProfile()->create([
                    'department_id' => $program->id,
                    'program' => $program->name,
                    $role === Roles::ALUMNI ? 'graduation_year' : 'expected_graduation_year' => $request->validated('graduation_year'),
                ]);
            }

            return $user;
        });

        if ($role === Roles::ADMIN) {
            // Administrator access is registrable but never self-service,
            // so leave a trail of who asked for it.
            AuditLog::record('user.admin_requested', $user, "Administrator access requested by {$user->email}");
        }

        // Nobody looks at most accounts now, so every address is confirmed.
        event(new Registered($user));

        $verification->submit($user, $request->file('photo'), $request->validated('id_number'), $request->validated('company_name'));

        Auth::login($user);

        return redirect()->route('id-verification.show');
    }
}
