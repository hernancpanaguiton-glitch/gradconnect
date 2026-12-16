import CareerSuggestions, { Suggestions } from '@/Components/CareerSuggestions';
import PageHeader from '@/Components/PageHeader';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { confirmDialog } from '@/lib/confirm';
import { Head, Link, router, useForm } from '@inertiajs/react';
import { Award, Briefcase, CheckCircle2, MapPin, TrendingUp } from 'lucide-react';
import { FormEvent, useState } from 'react';

interface EmploymentRecord {
    id: number;
    company_name: string;
    job_title: string;
    employment_type: string;
    industry: string | null;
    location: string | null;
    is_current: boolean;
    is_related_to_course: boolean | null;
    start_date: string | null;
    end_date: string | null;
    description: string | null;
}

interface Achievement {
    id: number;
    title: string;
    issuer: string | null;
    date_awarded: string | null;
}

interface Props {
    hasProfile: boolean;
    records: EmploymentRecord[];
    achievements: Achievement[];
    summary: { jobs: number; monthsOfExperience: number | null; yearsToFirstJob: number | null } | null;
    suggestions: Suggestions | null;
}

type Entry =
    | { kind: 'job'; date: string | null; current: boolean; job: EmploymentRecord }
    | { kind: 'achievement'; date: string | null; current: false; achievement: Achievement };

/** Current jobs first, then newest first; entries without a date go last. */
function timeline(records: EmploymentRecord[], achievements: Achievement[]): Entry[] {
    const entries: Entry[] = [
        ...records.map((job) => ({ kind: 'job' as const, date: job.start_date, current: job.is_current, job })),
        ...achievements.map((achievement) => ({ kind: 'achievement' as const, date: achievement.date_awarded, current: false as const, achievement })),
    ];

    return entries.sort((a, b) => Number(b.current) - Number(a.current) || (b.date ?? '').localeCompare(a.date ?? ''));
}

function duration(months: number | null): string {
    if (months === null) return '—';
    const [years, rest] = [Math.floor(months / 12), months % 12];
    const parts = [years && `${years} yr${years === 1 ? '' : 's'}`, rest && `${rest} mo`].filter(Boolean);

    return parts.length ? parts.join(' ') : 'Under a month';
}

function firstJob(years: number | null): string {
    if (years === null) return '—';
    if (years < 0) return 'Before graduating';
    if (years === 0) return 'Same year';

    return `${years} year${years === 1 ? '' : 's'} after`;
}

function AchievementForm({ achievement, onDone }: { achievement?: Achievement; onDone: () => void }) {
    const { data, setData, post, patch, processing, errors } = useForm({
        title: achievement?.title ?? '',
        issuer: achievement?.issuer ?? '',
        date_awarded: achievement?.date_awarded ?? '',
    });
    const input = 'mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground';

    function submit(e: FormEvent) {
        e.preventDefault();
        const options = { preserveScroll: true, onSuccess: onDone };
        if (achievement) patch(route('achievements.update', achievement.id), options);
        else post(route('achievements.store'), options);
    }

    return (
        <form onSubmit={submit} className="rounded-xl border border-border bg-card p-5 shadow-sm">
            <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-sm text-muted-foreground">Achievement
                    <input required value={data.title} onChange={(e) => setData('title', e.target.value)} placeholder="Award, honour or certification" className={input} />
                    {errors.title && <span className="text-destructive">{errors.title}</span>}
                </label>
                <label className="text-sm text-muted-foreground">Given by
                    <input value={data.issuer} onChange={(e) => setData('issuer', e.target.value)} className={input} />
                </label>
                <label className="text-sm text-muted-foreground">Date
                    <input type="date" value={data.date_awarded} onChange={(e) => setData('date_awarded', e.target.value)} className={input} />
                    {errors.date_awarded && <span className="text-destructive">{errors.date_awarded}</span>}
                </label>
            </div>
            <div className="mt-4 flex gap-3">
                <button type="submit" disabled={processing} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50">Save</button>
                <button type="button" onClick={onDone} className="rounded-lg px-4 py-2 text-sm text-muted-foreground hover:bg-muted">Cancel</button>
            </div>
        </form>
    );
}

function AchievementCard({ achievement }: { achievement: Achievement }) {
    const [editing, setEditing] = useState(false);

    if (editing) return <AchievementForm achievement={achievement} onDone={() => setEditing(false)} />;

    async function remove() {
        if (!(await confirmDialog(`Remove "${achievement.title}"?`, { confirmLabel: 'Remove' }))) return;
        router.delete(route('achievements.destroy', achievement.id), { preserveScroll: true });
    }

    return (
        <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <p className="flex items-center gap-2 font-semibold text-foreground"><Award size={16} aria-hidden className="text-amber-500" /> {achievement.title}</p>
                    <p className="text-sm text-muted-foreground">
                        {['Achievement', achievement.issuer, achievement.date_awarded && formatMonthYear(achievement.date_awarded)].filter(Boolean).join(' · ')}
                    </p>
                </div>
                <div className="flex gap-3 text-xs font-medium">
                    <button type="button" onClick={() => setEditing(true)} className="text-primary hover:underline">Edit</button>
                    <button type="button" onClick={remove} className="text-destructive hover:underline">Remove</button>
                </div>
            </div>
        </div>
    );
}

function formatMonthYear(value: string | null): string {
    if (!value) return '—';
    return new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short' });
}

export default function CareerProgression({ hasProfile, records, achievements, summary, suggestions }: Props) {
    const [adding, setAdding] = useState(false);
    const entries = timeline(records, achievements);

    return (
        <AuthenticatedLayout>
            <Head title="Career Progression" />
            <div className="space-y-6">
                <PageHeader
                    icon={TrendingUp}
                    title="Career Progression"
                    subtitle="Your jobs and achievements, most recent first. Your jobs also feed the employment figures in institutional reports."
                    action={(
                        <div className="flex flex-wrap gap-2">
                            <button type="button" onClick={() => setAdding(true)} className="rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-foreground hover:bg-muted">
                                Add Achievement
                            </button>
                            <Link href={route('graduate.profile.edit')} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-blue-700">
                                Add / Edit Employment
                            </Link>
                        </div>
                    )}
                />

                {!hasProfile && (
                    <div className="rounded-xl border border-border bg-card p-8 text-center shadow-sm">
                        <p className="text-muted-foreground">Complete your graduate profile to start tracking your career progression.</p>
                        <Link href={route('graduate.profile.edit')} className="mt-4 inline-block rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-blue-700">
                            Complete My Profile
                        </Link>
                    </div>
                )}

                {summary && summary.jobs > 0 && (
                    <dl className="grid gap-4 sm:grid-cols-3">
                        {[
                            ['Jobs held', String(summary.jobs)],
                            ['Total experience', duration(summary.monthsOfExperience)],
                            ['First job, from graduation', firstJob(summary.yearsToFirstJob)],
                        ].map(([label, value]) => (
                            <div key={label} className="rounded-xl border border-border bg-card p-5 shadow-sm">
                                <dt className="text-sm text-muted-foreground">{label}</dt>
                                <dd className="mt-1 text-2xl font-bold text-foreground">{value}</dd>
                            </div>
                        ))}
                    </dl>
                )}

                {suggestions && <CareerSuggestions suggestions={suggestions} />}

                {adding && <AchievementForm onDone={() => setAdding(false)} />}

                {hasProfile && entries.length === 0 && (
                    <div className="rounded-xl border border-border bg-card p-8 text-center shadow-sm">
                        <p className="text-muted-foreground">Nothing on your timeline yet. Upload a résumé to fill it in, or add your jobs yourself.</p>
                        <Link href={route('resumes.index')} className="mt-4 inline-block rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-blue-700">
                            Upload a Résumé
                        </Link>
                    </div>
                )}

                {entries.length > 0 && (
                    <ol className="relative space-y-6 border-l border-border pl-6">
                        {entries.map((entry) => {
                            if (entry.kind === 'achievement') {
                                return (
                                    <li key={`a${entry.achievement.id}`} className="relative">
                                        <span className="absolute -left-[1.95rem] top-1.5 flex h-3 w-3 rounded-full bg-amber-500 ring-4 ring-background" />
                                        <AchievementCard achievement={entry.achievement} />
                                    </li>
                                );
                            }
                            const r = entry.job;

                            return (
                            <li key={`j${r.id}`} className="relative">
                                <span className={`absolute -left-[1.95rem] top-1.5 flex h-3 w-3 rounded-full ring-4 ring-background ${r.is_current ? 'bg-primary' : 'bg-muted-foreground/40'}`} />
                                <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                        <div>
                                            <p className="font-semibold text-foreground">{r.job_title}</p>
                                            <p className="text-sm text-muted-foreground">{r.company_name}</p>
                                        </div>
                                        <div className="flex flex-wrap gap-1.5">
                                            {r.is_current && (
                                                <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                                                    <CheckCircle2 size={12} /> Current
                                                </span>
                                            )}
                                            {r.is_related_to_course && (
                                                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                                                    Related to Degree
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                        <span className="flex items-center gap-1"><Briefcase size={12} /> {r.employment_type.replace(/_/g, ' ')}</span>
                                        <span>{formatMonthYear(r.start_date)} – {r.is_current ? 'Present' : formatMonthYear(r.end_date)}</span>
                                        {r.industry && <span>{r.industry}</span>}
                                        {r.location && <span className="flex items-center gap-1"><MapPin size={12} /> {r.location}</span>}
                                    </div>

                                    {r.description && (
                                        <p className="mt-3 text-sm text-muted-foreground">{r.description}</p>
                                    )}
                                </div>
                            </li>
                            );
                        })}
                    </ol>
                )}
            </div>
        </AuthenticatedLayout>
    );
}
