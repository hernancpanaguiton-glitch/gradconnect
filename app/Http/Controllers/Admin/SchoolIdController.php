<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\SchoolIdRecord;
use App\Services\SchoolIdImporter;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/** Admin > School ID List: who may register, and as what. */
class SchoolIdController extends Controller
{
    public function index(Request $request): Response
    {
        $search = trim((string) $request->query('search', ''));
        $like = DB::getDriverName() === 'pgsql' ? 'ilike' : 'like';

        return Inertia::render('Admin/SchoolIds', [
            'records' => SchoolIdRecord::with('department:id,code')
                ->when($search !== '', fn ($query) => $query->where(fn ($q) => $q
                    ->where('id_number', $like, "%{$search}%")
                    ->orWhere('last_name', $like, "%{$search}%")
                    ->orWhere('first_name', $like, "%{$search}%")))
                ->orderBy('last_name')->orderBy('first_name')->orderBy('id')
                ->paginate(25)
                ->withQueryString(),
            'total' => SchoolIdRecord::count(),
            'filters' => ['search' => $search],
            'import' => $request->session()->get('import'),
        ]);
    }

    public function store(Request $request, SchoolIdImporter $importer): RedirectResponse
    {
        $request->validate(['file' => ['required', 'file', 'extensions:csv,txt', 'max:5120']]);

        $result = $importer->import($request->file('file')->getRealPath());

        if ($result === null) {
            throw ValidationException::withMessages([
                'file' => 'The first row must have these columns: '.implode(', ', SchoolIdImporter::COLUMNS).'.',
            ]);
        }

        $rejected = count($result['rejected']);
        AuditLog::record('school_ids.imported', $request->user(),
            "School ID list: {$result['added']} added, {$result['updated']} updated, {$rejected} rejected");

        // The session holds the reasons until the next page; keep it small.
        $result['rejected_count'] = $rejected;
        $result['rejected'] = array_slice($result['rejected'], 0, 50);

        return redirect()->route('admin.school-ids.index')->with('import', $result);
    }

    public function destroy(Request $request, SchoolIdRecord $schoolIdRecord): RedirectResponse
    {
        $schoolIdRecord->delete();

        AuditLog::record('school_ids.removed', $request->user(), "Removed {$schoolIdRecord->id_number} from the school ID list");

        return back()->with('success', 'Removed from the list.');
    }
}
