import StatTile from '@/Components/StatTile';
import { Stat } from '@/Components/StatCard';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { PageProps } from '@/types';
import { Head, Link, router, usePage } from '@inertiajs/react';
import { BriefcaseBusiness, ClipboardList, GraduationCap, Target, TrendingUp, UserX } from 'lucide-react';
import { ChangeEvent } from 'react';
import CategoryBarChart from '@/Components/Charts/CategoryBarChart';

interface ProgramRate { dept: string; rate: number }
interface SkillCount { skill: string; count: number }
interface ProgramSkills { program: string; skills: SkillCount[]; gaps: SkillCount[] }
interface Props extends PageProps {
    stats: Stat[];
    placementByProgram: ProgramRate[];
    colleges: College[];
    otherStatuses: Record<string, number>;
    skillsByProgram: ProgramSkills[];
}
interface College { id: number; name: string; code: string | null }

const OTHER_STATUS_LABELS: Record<string, string> = {
    self_employed: 'self-employed',
    further_study: 'in further study',
    not_seeking: 'not looking for work',
    not_stated: 'with no status given',
};

function SkillCounts({ items, empty }: { items: SkillCount[]; empty: string }) {
    if (items.length === 0) return <span className="text-muted-foreground">{empty}</span>;

    return <>{items.map((s) => `${s.skill} (${s.count})`).join(', ')}</>;
}

export default function DepartmentHeadDashboard({ stats, placementByProgram, colleges, otherStatuses, skillsByProgram }: Props) {
    const { auth } = usePage<PageProps>().props;
    const byLabel = (label: string) => stats.find((s) => s.label === label)?.value ?? '—';

    function assignCollege(e: ChangeEvent<HTMLSelectElement>) {
        router.patch(route('department-head.college.update'), { department_id: e.target.value || null }, { preserveScroll: true });
    }

    return (
        <AuthenticatedLayout>
            <Head title="Dashboard" />
            <div className="space-y-6">
                <div>
                    <h1 className="text-2xl font-bold text-foreground">{auth.user.department?.name ?? 'Dean / Department Head'}</h1>
                    <p className="mt-1 max-w-3xl text-muted-foreground">
                        Empirical data for continuous academic improvement and quality assurance — graduate employment,
                        program outcomes, and skill gaps to support curriculum updates and accreditation (PACUCOA, CHED, ISO).
                    </p>
                </div>

                {!auth.user.department_id && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-500/10">
                        <label className="block text-sm font-medium text-amber-900 dark:text-amber-300">
                            Assign your college so your analytics can scope to your programs
                        </label>
                        <select onChange={assignCollege} defaultValue=""
                            className="mt-2 w-full max-w-xs rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:bg-card">
                            <option value="" disabled>Select your college…</option>
                            {colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                    </div>
                )}

                <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                    <StatTile icon={GraduationCap} color="blue" label="Graduates" value={byLabel('Graduates')} />
                    <StatTile icon={BriefcaseBusiness} color="green" label="Employed" value={byLabel('Employed')} />
                    <StatTile icon={UserX} color="amber" label="Unemployed" value={byLabel('Unemployed')} />
                    <StatTile icon={TrendingUp} color="green" label="Employment Rate" value={byLabel('Employment Rate')} />
                    <StatTile icon={Target} color="violet" label="Job Related to Degree" value={byLabel('Related Employment')} />
                    <StatTile icon={ClipboardList} color="sky" label="Survey Response Rate" value={byLabel('Survey Response Rate')} />
                </div>
                {Object.keys(otherStatuses).length > 0 && (
                    <p className="text-sm text-muted-foreground">
                        Also counted in the total: {Object.entries(otherStatuses).map(([key, count]) => `${count} ${OTHER_STATUS_LABELS[key] ?? key.replace(/_/g, ' ')}`).join(', ')}.
                    </p>
                )}

                <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
                    <h2 className="mb-4 text-base font-semibold text-foreground">Employment Rate by Program</h2>
                    {placementByProgram.length === 0 ? (
                        <p className="flex h-72 items-center justify-center text-center text-sm text-muted-foreground">
                            No programs assigned to your department yet.
                        </p>
                    ) : (
                        <CategoryBarChart data={placementByProgram} name="Employed %" />
                    )}
                </div>

                {skillsByProgram.length > 0 && (
                    <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
                        <h2 className="text-base font-semibold text-foreground">Skills by Program</h2>
                        <p className="mt-1 text-sm text-muted-foreground">
                            What graduates can do, by how many list each skill, and what their job matches most often found missing.
                        </p>
                        <div className="mt-4 overflow-x-auto">
                            <table className="w-full min-w-[36rem] text-left text-sm">
                                <thead className="border-b border-border text-muted-foreground">
                                    <tr>
                                        <th scope="col" className="py-2 pr-4 font-medium">Program</th>
                                        <th scope="col" className="py-2 pr-4 font-medium">Most common skills</th>
                                        <th scope="col" className="py-2 font-medium">Most common gaps</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border">
                                    {skillsByProgram.map((row) => (
                                        <tr key={row.program} className="align-top text-foreground">
                                            <th scope="row" className="py-3 pr-4 font-medium">{row.program}</th>
                                            <td className="py-3 pr-4"><SkillCounts items={row.skills} empty="No skills listed yet" /></td>
                                            <td className="py-3"><SkillCounts items={row.gaps} empty="None found yet" /></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
                    <h2 className="text-base font-semibold text-foreground">Reports</h2>
                    <div className="mt-4 flex flex-wrap gap-3">
                        <Link href={route('reports.employability')} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90">Employability Report</Link>
                        <Link href={route('reports.program-outcomes')} className="rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-foreground hover:bg-muted">Program Outcomes</Link>
                    </div>
                </div>
            </div>
        </AuthenticatedLayout>
    );
}
