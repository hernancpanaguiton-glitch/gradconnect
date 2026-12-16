import PageHeader from '@/Components/PageHeader';
import Pagination from '@/Components/Pagination';
import TableCard from '@/Components/TableCard';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { confirmDialog } from '@/lib/confirm';
import { roleLabel } from '@/lib/roles';
import { PageProps } from '@/types';
import { Head, router, useForm } from '@inertiajs/react';
import { IdCard, Upload } from 'lucide-react';
import { FormEvent, useState } from 'react';

interface SchoolIdRow {
    id: number;
    id_number: string;
    last_name: string;
    first_name: string;
    role: string;
    department: { id: number; code: string } | null;
}

interface Props extends PageProps {
    records: {
        data: SchoolIdRow[];
        last_page: number;
        links: Array<{ url: string | null; label: string; active: boolean }>;
    };
    total: number;
    filters: { search: string };
    import: { added: number; updated: number; rejected: string[]; rejected_count: number } | null;
}

export default function SchoolIds({ records, total, filters, import: result }: Props) {
    const [search, setSearch] = useState(filters.search);
    const { setData, post, processing, errors, data } = useForm<{ file: File | null }>({ file: null });

    function upload(e: FormEvent) {
        e.preventDefault();
        post(route('admin.school-ids.store'), { forceFormData: true, preserveScroll: true });
    }

    function find(e: FormEvent) {
        e.preventDefault();
        router.get(route('admin.school-ids.index'), { search }, { preserveState: true, replace: true });
    }

    async function remove(row: SchoolIdRow) {
        if (!(await confirmDialog(`Remove ${row.first_name} ${row.last_name} from the list? An account they already have is not affected.`, { confirmLabel: 'Remove' }))) return;
        router.delete(route('admin.school-ids.destroy', row.id), { preserveScroll: true });
    }

    return (
        <AuthenticatedLayout>
            <Head title="School ID List" />
            <div className="space-y-6">
                <PageHeader
                    icon={IdCard}
                    title="School ID List"
                    subtitle="New graduates and staff are verified against this list. A person whose ID matches it is let in without anyone checking by hand."
                />

                <form onSubmit={upload} className="space-y-3 rounded-xl border border-border bg-card p-6 shadow-sm">
                    <label htmlFor="file" className="block text-sm font-medium text-foreground">Upload a CSV file</label>
                    <p className="text-sm text-muted-foreground">
                        Columns: <code className="break-words">id_number, last_name, first_name, role, college_code</code>.
                        The role is the only one that person may register for: student, alumni, sao, alumni_affairs,
                        department_head or admin. The college code is needed for department heads.
                        Uploading again updates people already listed and removes nobody.
                    </p>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                        <input
                            id="file"
                            type="file"
                            accept=".csv,.txt"
                            onChange={(e) => setData('file', e.target.files?.[0] ?? null)}
                            className="min-w-0 text-sm text-foreground"
                        />
                        <button
                            type="submit"
                            disabled={processing || !data.file}
                            className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                        >
                            <Upload size={16} /> {processing ? 'Uploading…' : 'Upload list'}
                        </button>
                    </div>
                    {errors.file && <p role="alert" className="text-sm text-destructive">{errors.file}</p>}

                    {result && (
                        <div role="status" className="rounded-lg border border-border bg-muted p-4 text-sm text-foreground">
                            <p className="font-medium">
                                {result.added} added, {result.updated} updated, {result.rejected_count} rejected.
                            </p>
                            {result.rejected.length > 0 && (
                                <ul className="mt-2 max-h-48 list-disc space-y-1 overflow-y-auto pl-5 text-muted-foreground">
                                    {result.rejected.map((reason) => <li key={reason}>{reason}</li>)}
                                </ul>
                            )}
                        </div>
                    )}
                </form>

                <form onSubmit={find} className="flex gap-2">
                    <input
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        aria-label="Search the list"
                        placeholder="Search by name or ID number…"
                        className="min-w-0 flex-1 rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground sm:max-w-sm"
                    />
                    <button type="submit" className="rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-foreground hover:bg-muted">Search</button>
                </form>

                <TableCard wide>
                    <table className="min-w-full text-sm">
                        <thead className="border-b border-border bg-background">
                            <tr>
                                {['ID number', 'Name', 'May register as', 'College'].map((h) => (
                                    <th key={h} className="px-4 py-3 text-left font-medium text-muted-foreground">{h}</th>
                                ))}
                                <th className="px-4 py-3 text-right font-medium text-muted-foreground">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {records.data.map((row) => (
                                <tr key={row.id}>
                                    <td className="px-4 py-3 font-mono text-foreground">{row.id_number}</td>
                                    <td className="px-4 py-3 text-foreground">{row.last_name}, {row.first_name}</td>
                                    <td className="px-4 py-3 text-muted-foreground">{roleLabel(row.role)}</td>
                                    <td className="px-4 py-3 text-muted-foreground">{row.department?.code ?? '—'}</td>
                                    <td className="px-4 py-3 text-right">
                                        <button type="button" onClick={() => remove(row)} className="text-xs font-medium text-destructive">Remove</button>
                                    </td>
                                </tr>
                            ))}
                            {records.data.length === 0 && (
                                <tr>
                                    <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                                        {total === 0 ? 'The list is empty, so every new account waits for an admin.' : 'Nobody on the list matches that search.'}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </TableCard>

                {records.last_page > 1 && <Pagination links={records.links} />}
            </div>
        </AuthenticatedLayout>
    );
}
