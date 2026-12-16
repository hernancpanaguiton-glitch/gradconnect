import PageHeader from '@/Components/PageHeader';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { Head, Link, router } from '@inertiajs/react';
import { AlertTriangle, CheckCircle2, ExternalLink, Map, Target, XCircle } from 'lucide-react';
import { useEffect } from 'react';

interface RecommendedResource {
    id: number;
    title: string;
    type: string;
    provider: string | null;
    url: string | null;
}

interface RankedSkill {
    skill: string;
    count: number;
    percent: number;
    resources?: RecommendedResource[];
}

interface TargetSkill {
    skill: string;
    required: boolean;
    have: boolean;
    resources: RecommendedResource[];
}

interface Props {
    matching: string;
    jobs: Array<{ id: number; title: string; company: string | null }>;
    target: { id: number; title: string; company: string | null; skills: TargetSkill[] } | null;
    hasProfile: boolean;
    hasMatches: boolean;
    gaps: RankedSkill[];
    strengths: RankedSkill[];
    coverage: number | null;
    totalMatches: number;
    yourSkills: string[];
}

/** What to say, and offer, while there are no matches to analyse. */
const NO_MATCHES: Record<string, { text: string; link?: { label: string; route: string } }> = {
    no_resume: { text: 'Upload a résumé and we will match you to open jobs, then show the skills they ask for.', link: { label: 'Upload a Résumé', route: 'resumes.index' } },
    running: { text: 'We are matching your résumé to open jobs. This takes a few minutes at most, and this page updates by itself.' },
    failed: { text: 'We could not read your résumé. Upload it again as a PDF, Word or text file with selectable text.', link: { label: 'My Résumés', route: 'resumes.index' } },
    none: { text: 'No open job is close to your résumé yet. Choose a job below to compare your skills with it.' },
};

function ResourceLinks({ resources }: { resources: RecommendedResource[] }) {
    return (
        <div className="mt-2 flex flex-wrap gap-1.5">
            {resources.map((r) => (
                <a
                    key={r.id}
                    href={r.url ?? undefined}
                    target={r.url ? '_blank' : undefined}
                    rel="noreferrer"
                    className="flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300"
                >
                    {r.title}{r.url && <ExternalLink size={10} />}
                </a>
            ))}
        </div>
    );
}

function SkillMap({ jobs, target }: Pick<Props, 'jobs' | 'target'>) {
    const required = target?.skills.filter((s) => s.required) ?? [];

    return (
        <section aria-labelledby="skill-map" className="rounded-xl border border-border bg-card p-6 shadow-sm">
            <div className="mb-1 flex items-center gap-2">
                <Map size={18} className="text-primary" />
                <h2 id="skill-map" className="font-semibold text-foreground">Skill map for a job you want</h2>
            </div>
            <label htmlFor="target-job" className="text-sm text-muted-foreground">
                Choose any open job to see which of its skills you have and which to learn next.
            </label>
            <select
                id="target-job"
                value={target?.id ?? ''}
                onChange={(e) => router.get(route('skill-gap'), e.target.value ? { job: e.target.value } : {}, { preserveState: true, preserveScroll: true, replace: true })}
                className="mt-3 block w-full max-w-lg rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
            >
                <option value="">— Choose a job —</option>
                {jobs.map((job) => (
                    <option key={job.id} value={job.id}>{job.title}{job.company ? ` — ${job.company}` : ''}</option>
                ))}
            </select>

            {target && (
                <>
                    {required.length > 0 && (
                        <p className="mt-4 text-sm font-medium text-foreground">
                            You have {required.filter((s) => s.have).length} of {required.length} required skills.
                        </p>
                    )}
                    <ul className="mt-3 divide-y divide-border">
                        {target.skills.map((s) => (
                            <li key={s.skill} className="py-3">
                                <div className="flex flex-wrap items-center gap-2 text-sm">
                                    {s.have
                                        ? <CheckCircle2 size={16} aria-hidden className="text-emerald-500" />
                                        : <XCircle size={16} aria-hidden className="text-amber-500" />}
                                    <span className="font-medium text-foreground">{s.skill}</span>
                                    <span className="text-muted-foreground">
                                        {s.have ? 'You have this' : 'To learn'} · {s.required ? 'Required' : 'Nice to have'}
                                    </span>
                                </div>
                                {s.resources.length > 0 && <ResourceLinks resources={s.resources} />}
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </section>
    );
}

function RankedList({ items, tone, total }: { items: RankedSkill[]; tone: 'gap' | 'strength'; total: number }) {
    const barClass = tone === 'gap' ? 'bg-amber-500' : 'bg-emerald-500';
    const textClass = tone === 'gap' ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400';

    return (
        <div className="space-y-4">
            {items.map((s) => (
                <div key={s.skill}>
                    <div className="mb-1 flex items-center justify-between text-sm">
                        <span className="font-medium text-foreground">{s.skill}</span>
                        <span className={textClass}>
                            {s.count} of your {total} {total === 1 ? 'match' : 'matches'} ({s.percent}%)
                        </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div className={`h-full rounded-full ${barClass}`} style={{ width: `${Math.max(s.percent, 4)}%` }} />
                    </div>
                    {tone === 'gap' && s.resources && s.resources.length > 0 && <ResourceLinks resources={s.resources} />}
                </div>
            ))}
        </div>
    );
}

export default function SkillGap({ hasProfile, hasMatches, gaps, strengths, coverage, totalMatches, yourSkills, matching, jobs, target }: Props) {
    const waiting = hasProfile && !hasMatches && matching === 'running';

    useEffect(() => {
        if (!waiting) return;
        const timer = setInterval(() => router.reload(), 10000);
        return () => clearInterval(timer);
    }, [waiting]);

    const empty = NO_MATCHES[matching] ?? NO_MATCHES.none;

    return (
        <AuthenticatedLayout>
            <Head title="Skill Gap Analysis" />
            <div className="space-y-6">
                <PageHeader
                    icon={Target}
                    title="Skill Gap Analysis"
                    subtitle="Built from your AI job matches: how often each skill shows up as something you already have vs. something a role still asks for."
                />

                {!hasProfile && (
                    <div className="rounded-xl border border-border bg-card p-8 text-center shadow-sm">
                        <p className="text-muted-foreground">
                            Complete your graduate profile first so we have something to match against job postings.
                        </p>
                        <Link href={route('graduate.profile.edit')} className="mt-4 inline-block rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-blue-700">
                            Complete My Profile
                        </Link>
                    </div>
                )}

                {hasProfile && !hasMatches && (
                    <div className="rounded-xl border border-border bg-card p-8 text-center shadow-sm">
                        <p role="status" className="text-muted-foreground">{empty.text}</p>
                        {empty.link && (
                            <Link href={route(empty.link.route)} className="mt-4 inline-block rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-blue-700">
                                {empty.link.label}
                            </Link>
                        )}
                    </div>
                )}

                {hasProfile && hasMatches && (
                    <>
                        <div className="grid gap-4 sm:grid-cols-3">
                            <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
                                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Jobs Matched</p>
                                <p className="mt-1 text-2xl font-bold text-foreground">{totalMatches}</p>
                            </div>
                            <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
                                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Skill Coverage</p>
                                <p className="mt-1 text-2xl font-bold text-foreground">{coverage ?? '—'}{coverage !== null && '%'}</p>
                                <p className="mt-1 text-xs text-muted-foreground">Share of skills employers asked for that you already have</p>
                            </div>
                            <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
                                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Skills on Your Profile</p>
                                <p className="mt-1 text-2xl font-bold text-foreground">{yourSkills.length}</p>
                            </div>
                        </div>

                        <div className="grid gap-6 lg:grid-cols-2">
                            <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
                                <div className="mb-4 flex items-center gap-2">
                                    <AlertTriangle size={18} className="text-amber-500" />
                                    <h2 className="font-semibold text-foreground">Priority skills to build</h2>
                                </div>
                                {gaps.length === 0 ? (
                                    <p className="text-sm text-muted-foreground">No recurring gaps found — your matched jobs haven't flagged missing skills.</p>
                                ) : (
                                    <RankedList items={gaps} tone="gap" total={totalMatches} />
                                )}
                            </div>

                            <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
                                <div className="mb-4 flex items-center gap-2">
                                    <CheckCircle2 size={18} className="text-emerald-500" />
                                    <h2 className="font-semibold text-foreground">Your matched strengths</h2>
                                </div>
                                {strengths.length === 0 ? (
                                    <p className="text-sm text-muted-foreground">No matched skills recorded yet.</p>
                                ) : (
                                    <RankedList items={strengths} tone="strength" total={totalMatches} />
                                )}
                            </div>
                        </div>
                    </>
                )}

                {hasProfile && jobs.length > 0 && <SkillMap jobs={jobs} target={target} />}
            </div>
        </AuthenticatedLayout>
    );
}
