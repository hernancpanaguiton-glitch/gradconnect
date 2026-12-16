import { roleLabel } from '@/lib/roles';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { PageProps } from '@/types';
import { confirmDialog } from '@/lib/confirm';
import { Head, Link, router, useForm } from '@inertiajs/react';
import { FormEvent } from 'react';

interface Role { id: number; name: string }
interface College { id: number; name: string; code: string | null }
interface UserDetail {
    id: number; name: string; first_name: string; last_name: string;
    email: string; id_number: string | null; status: string;
    department_id: number | null;
    roles: Role[];
}
interface Verification {
    status: string; reason: string | null; claimed_number: string;
    company_name: string | null; attempts: number; has_photo: boolean;
}
interface Props extends PageProps { user: UserDetail; roles: Role[]; colleges: College[]; verification?: Verification | null }

const REVIEW_REASONS: Record<string, string> = {
    admin_role: 'The ID passed every check. New administrators also need your approval.',
    used_before: 'The document passed, but an earlier application with the same number was already approved or rejected.',
    unreadable: 'The photo could not be read after three tries.',
    no_match: 'The photo did not match what they typed after three tries.',
    not_listed: 'This ID is not on the school ID list for this role, or another account already uses it.',
    unavailable: 'The AI service was not available, so nothing has been checked yet.',
};

/** Shown only while an application waits for a decision. */
function ReviewPanel({ user, verification }: { user: UserDetail; verification: Verification }) {
    const photoUrl = route('admin.users.id-photo', user.id);

    function approve() {
        router.patch(route('admin.users.update', user.id), {
            status: 'active',
            roles: user.roles.map((r) => r.name),
            department_id: user.department_id,
        });
    }

    async function reject() {
        if (!(await confirmDialog(`Reject ${user.name}'s application? Their photo is deleted.`, { confirmLabel: 'Reject' }))) return;
        router.post(route('admin.users.reject', user.id));
    }

    return (
        <section aria-labelledby="review-heading" className="space-y-4 rounded-xl border border-amber-300 bg-card p-6 shadow-sm">
            <div>
                <h2 id="review-heading" className="font-semibold text-foreground">Waiting for your decision</h2>
                <p className="mt-1 text-sm text-muted-foreground">{REVIEW_REASONS[verification.reason ?? ''] ?? 'This account needs a closer look.'}</p>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="text-muted-foreground">Registering as</dt>
                <dd className="text-foreground">{user.roles.map((r) => roleLabel(r.name)).join(', ')}</dd>
                {verification.company_name && (
                    <>
                        <dt className="text-muted-foreground">Company</dt>
                        <dd className="text-foreground">{verification.company_name}</dd>
                    </>
                )}
                <dt className="text-muted-foreground">Name they typed</dt>
                <dd className="text-foreground">{user.name}</dd>
                <dt className="text-muted-foreground">Number they typed</dt>
                <dd className="font-mono text-foreground">{verification.claimed_number}</dd>
            </dl>
            {verification.has_photo ? (
                <a href={photoUrl} target="_blank" rel="noreferrer">
                    <img src={photoUrl} alt={`Document uploaded by ${user.name}`} className="max-h-96 w-full rounded-lg border border-border object-contain" />
                </a>
            ) : (
                <p className="text-sm text-muted-foreground">The photo is no longer stored.</p>
            )}
            <div className="flex gap-3">
                <button type="button" onClick={approve} className="rounded-lg bg-primary px-5 py-2 text-sm font-medium text-primary-foreground hover:opacity-90">Approve</button>
                <button type="button" onClick={reject} className="rounded-lg border border-border px-5 py-2 text-sm font-medium text-destructive hover:bg-muted">Reject</button>
            </div>
        </section>
    );
}

export default function UserEdit({ user, roles, colleges, verification }: Props) {
    const { data, setData, patch, processing, errors } = useForm({
        status: user.status,
        roles: user.roles.map((r) => r.name),
        department_id: user.department_id ? String(user.department_id) : '',
    });

    function handleSubmit(e: FormEvent) {
        e.preventDefault();
        patch(route('admin.users.update', user.id));
    }

    function toggleRole(name: string) {
        // Derive from the pending value, not this render's snapshot: two
        // boxes ticked before the next commit would otherwise both start
        // from the same list and the second would drop the first.
        setData((current) => ({
            ...current,
            roles: current.roles.includes(name)
                ? current.roles.filter((role) => role !== name)
                : [...current.roles, name],
        }));
    }

    return (
        <AuthenticatedLayout>
            <Head title={`Edit ${user.name}`} />

            <div className="max-w-xl space-y-5">
                <div className="flex items-center gap-4">
                    <Link href={route('admin.users.index')} className="text-sm text-primary hover:text-indigo-800">← Back</Link>
                    <h1 className="text-2xl font-bold text-foreground">Edit User</h1>
                </div>

                {user.status === 'pending' && verification?.status === 'review' && (
                    <ReviewPanel user={user} verification={verification} />
                )}

                <div className="rounded-xl bg-card p-6 shadow-sm ring-1 ring-gray-200">
                    <div className="mb-5 space-y-0.5">
                        <p className="font-medium text-foreground">{user.name}</p>
                        <p className="text-sm text-muted-foreground">{user.email}</p>
                        {user.id_number && <p className="text-sm text-muted-foreground">ID: {user.id_number}</p>}
                    </div>

                    <form onSubmit={handleSubmit} className="space-y-5">
                        {/* Status */}
                        <div>
                            <label className="block text-sm font-medium text-foreground mb-1">Account Status</label>
                            <select
                                value={data.status}
                                onChange={(e) => setData('status', e.target.value)}
                                className="rounded-lg border border-gray-300 px-3 py-2 text-sm w-full focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                            >
                                <option value="active">Active</option>
                                <option value="pending">Pending</option>
                                <option value="suspended">Suspended</option>
                            </select>
                            {errors.status && <p className="mt-1 text-xs text-destructive">{errors.status}</p>}
                        </div>

                        {/* Roles */}
                        <div>
                            <label className="block text-sm font-medium text-foreground mb-2">Roles</label>
                            <div className="grid grid-cols-2 gap-2">
                                {roles.map((role) => (
                                    <label key={role.id} className="flex items-center gap-2 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={data.roles.includes(role.name)}
                                            onChange={() => toggleRole(role.name)}
                                            className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-indigo-500"
                                        />
                                        <span className="text-sm text-foreground">{roleLabel(role.name)}</span>
                                    </label>
                                ))}
                            </div>
                            {errors.roles && <p className="mt-1 text-xs text-destructive">{errors.roles}</p>}
                        </div>

                        {/* College / Department */}
                        <div>
                            <label className="block text-sm font-medium text-foreground mb-1">
                                College / Department <span className="font-normal text-muted-foreground">(for Deans &amp; Dept. Heads)</span>
                            </label>
                            <select
                                value={data.department_id}
                                onChange={(e) => setData('department_id', e.target.value)}
                                className="rounded-lg border border-gray-300 px-3 py-2 text-sm w-full focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                            >
                                <option value="">— None —</option>
                                {colleges.map((c) => (
                                    <option key={c.id} value={c.id}>{c.name}</option>
                                ))}
                            </select>
                            {errors.department_id && <p className="mt-1 text-xs text-destructive">{errors.department_id}</p>}
                        </div>

                        <div className="flex gap-3">
                            <button type="submit" disabled={processing} className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
                                Save Changes
                            </button>
                            <Link href={route('admin.users.index')} className="rounded-lg px-5 py-2 text-sm font-medium text-muted-foreground ring-1 ring-gray-300 hover:bg-background">
                                Cancel
                            </Link>
                        </div>
                    </form>
                </div>
            </div>
        </AuthenticatedLayout>
    );
}
