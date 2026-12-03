<?php

namespace App\Http\Controllers;

use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class DepartmentHeadController extends Controller
{
    /**
     * Let a department head / dean set the college they belong to, once, so
     * their dashboard analytics scope correctly. After that only the Admin
     * can change it (User Management): every report a head sees is limited
     * to this college, so a head who could switch it could read any college.
     */
    public function updateCollege(Request $request): RedirectResponse
    {
        abort_if($request->user()->department_id !== null, 403,
            'Your college is already set. Ask the Admin to change it.');

        $data = $request->validate([
            'department_id' => ['required', Rule::exists('departments', 'id')->where('type', 'college')],
        ]);

        $request->user()->update(['department_id' => $data['department_id']]);

        return back()->with('success', 'College updated.');
    }
}
