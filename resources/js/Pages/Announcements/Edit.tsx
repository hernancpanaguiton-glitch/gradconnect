import CollegeSelect from '@/Components/CollegeSelect';
import { AUDIENCE_ROLES, roleAudienceLabel } from '@/lib/roles';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { PageProps } from '@/types';
import { Head, Link, useForm } from '@inertiajs/react';
import { FormEvent } from 'react';

interface Announcement {
    id: number; title: string; body: string; audience: string | null; department_id?: number | null; status: 'draft' | 'published';
}
interface Props extends PageProps { announcement: Announcement; colleges?: Array<{ id: number; name: string }> }

const AUDIENCES = [
    { value: '', label: 'Everyone' },
    ...AUDIENCE_ROLES.map((role) => ({ value: role, label: roleAudienceLabel(role) })),
];

export default function AnnouncementEdit({ announcement, colleges = [] }: Props) {
    const { data, setData, patch, processing, errors } = useForm<{
        title: string; body: string; audience: string; department_id: string; status: 'draft' | 'published';
    }>({
        title: announcement.title, body: announcement.body,
        audience: announcement.audience ?? '', department_id: announcement.department_id ? String(announcement.department_id) : '', status: announcement.status,
    });

    function handleSubmit(e: FormEvent) {
        e.preventDefault();
        patch(route('announcements.update', announcement.id));
    }

    return (
        <AuthenticatedLayout>
            <Head title="Edit Announcement" />
            <div className="max-w-2xl space-y-5">
                <div className="flex items-center gap-4">
                    <Link href={route('announcements.index')} className="text-sm text-primary hover:text-indigo-800">← Announcements</Link>
                    <h1 className="text-2xl font-bold text-foreground">Edit Announcement</h1>
                </div>
                <form onSubmit={handleSubmit} className="space-y-5">
                    <div className="rounded-xl bg-card p-6 shadow-sm ring-1 ring-gray-200 space-y-4">
                        <div>
                            <label className="block text-sm font-medium text-foreground mb-1">Title *</label>
                            <input type="text" value={data.title} onChange={(e) => setData('title', e.target.value)}
                                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500" />
                            {errors.title && <p className="mt-1 text-xs text-destructive">{errors.title}</p>}
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-foreground mb-1">Message *</label>
                            <textarea value={data.body} onChange={(e) => setData('body', e.target.value)} rows={6}
                                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500" />
                            {errors.body && <p className="mt-1 text-xs text-destructive">{errors.body}</p>}
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-foreground mb-1">Audience</label>
                                <select value={data.audience} onChange={(e) => setData('audience', e.target.value)}
                                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500">
                                    {AUDIENCES.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
                                </select>
                            </div>
                            <CollegeSelect colleges={colleges} value={data.department_id} onChange={(v) => setData('department_id', v)} error={errors.department_id} />
                            <div>
                                <label className="block text-sm font-medium text-foreground mb-1">Status</label>
                                <select value={data.status} onChange={(e) => setData('status', e.target.value as 'draft' | 'published')}
                                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500">
                                    <option value="published">Published</option>
                                    <option value="draft">Draft</option>
                                </select>
                                {data.status === 'published' && announcement.status === 'draft' && (
                                    <p className="mt-1 text-xs text-amber-600">Saving will publish and notify the audience.</p>
                                )}
                            </div>
                        </div>
                    </div>
                    <div className="flex justify-end gap-3">
                        <Link href={route('announcements.index')} className="rounded-lg px-4 py-2 text-sm text-muted-foreground ring-1 ring-gray-300 hover:bg-background">Cancel</Link>
                        <button type="submit" disabled={processing}
                            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
                            Save Changes
                        </button>
                    </div>
                </form>
            </div>
        </AuthenticatedLayout>
    );
}
