import { router, useForm } from '@inertiajs/react';
import { FileSearch } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';

export interface SuggestedJob {
    job_title: string;
    company_name: string;
    employment_type: string;
    start_date: string | null;
    end_date: string | null;
    is_current: boolean;
    location: string | null;
    /** Asked here, not read from the résumé: it feeds the dean's job-relevance figure. */
    is_related_to_course?: boolean | null;
}

export interface SuggestedAchievement {
    title: string;
    issuer: string | null;
    date_awarded: string | null;
}

export interface Suggestions {
    resume_id: number;
    resume_name: string;
    status: string | null;
    jobs: SuggestedJob[];
    achievements: SuggestedAchievement[];
}

const EMPLOYMENT_TYPES: Record<string, string> = {
    full_time: 'Full time', part_time: 'Part time', contract: 'Contract', internship: 'Internship', freelance: 'Freelance',
};

const INPUT = 'mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground disabled:opacity-50';

type Kept<T> = T & { keep: boolean };

/** The review step between "the AI read this" and the graduate's own record. */
function Review({ suggestions }: { suggestions: Suggestions }) {
    const [jobs, setJobs] = useState<Kept<SuggestedJob>[]>(() => suggestions.jobs.map((job) => ({ ...job, keep: true })));
    const [achievements, setAchievements] = useState<Kept<SuggestedAchievement>[]>(() => suggestions.achievements.map((a) => ({ ...a, keep: true })));
    const [processing, setProcessing] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const keptCount = [...jobs, ...achievements].filter((item) => item.keep).length;

    function save(all: boolean) {
        const strip = <T,>({ keep: _keep, ...item }: Kept<T>) => item;
        router.post(route('career-suggestions.store', suggestions.resume_id), {
            jobs: all ? jobs.filter((j) => j.keep).map((j) => ({ ...strip(j), end_date: j.is_current ? null : j.end_date })) : [],
            achievements: all ? achievements.filter((a) => a.keep).map(strip) : [],
        } as never, {
            preserveScroll: true,
            onStart: () => setProcessing(true),
            onError: setErrors,
            onFinish: () => setProcessing(false),
        });
    }

    const editJob = (i: number, change: Partial<Kept<SuggestedJob>>) => setJobs((all) => all.map((job, n) => (n === i ? { ...job, ...change } : job)));
    const editAchievement = (i: number, change: Partial<Kept<SuggestedAchievement>>) =>
        setAchievements((all) => all.map((a, n) => (n === i ? { ...a, ...change } : a)));

    return (
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); save(true); }} className="mt-4 space-y-4">
            {jobs.map((job, i) => (
                <fieldset key={i} className="rounded-lg border border-border p-4">
                    <label className="flex items-center gap-2 text-sm font-medium text-foreground">
                        <input type="checkbox" checked={job.keep} onChange={(e) => editJob(i, { keep: e.target.checked })} />
                        Add job: {job.job_title || 'Untitled'}
                    </label>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <label className="text-sm text-muted-foreground">Job title
                            <input required={job.keep} disabled={!job.keep} value={job.job_title} onChange={(e) => editJob(i, { job_title: e.target.value })} className={INPUT} />
                        </label>
                        <label className="text-sm text-muted-foreground">Company
                            <input required={job.keep} disabled={!job.keep} value={job.company_name} onChange={(e) => editJob(i, { company_name: e.target.value })} className={INPUT} />
                        </label>
                        <label className="text-sm text-muted-foreground">Started
                            <input type="date" disabled={!job.keep} value={job.start_date ?? ''} onChange={(e) => editJob(i, { start_date: e.target.value || null })} className={INPUT} />
                        </label>
                        <label className="text-sm text-muted-foreground">Ended
                            <input type="date" disabled={!job.keep || job.is_current} min={job.start_date ?? undefined} value={job.is_current ? '' : job.end_date ?? ''} onChange={(e) => editJob(i, { end_date: e.target.value || null })} className={INPUT} />
                        </label>
                        <label className="text-sm text-muted-foreground">Type
                            <select disabled={!job.keep} value={job.employment_type} onChange={(e) => editJob(i, { employment_type: e.target.value })} className={INPUT}>
                                {Object.entries(EMPLOYMENT_TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                            </select>
                        </label>
                        <label className="text-sm text-muted-foreground">Related to your course?
                            <select
                                disabled={!job.keep}
                                value={job.is_related_to_course == null ? '' : job.is_related_to_course ? 'yes' : 'no'}
                                onChange={(e) => editJob(i, { is_related_to_course: e.target.value === '' ? null : e.target.value === 'yes' })}
                                className={INPUT}
                            >
                                <option value="">Not sure</option>
                                <option value="yes">Yes</option>
                                <option value="no">No</option>
                            </select>
                        </label>
                        <label className="flex items-center gap-2 text-sm text-foreground">
                            <input type="checkbox" disabled={!job.keep} checked={job.is_current} onChange={(e) => editJob(i, { is_current: e.target.checked })} />
                            I still work here
                        </label>
                    </div>
                </fieldset>
            ))}

            {achievements.map((a, i) => (
                <fieldset key={i} className="rounded-lg border border-border p-4">
                    <label className="flex items-center gap-2 text-sm font-medium text-foreground">
                        <input type="checkbox" checked={a.keep} onChange={(e) => editAchievement(i, { keep: e.target.checked })} />
                        Add achievement: {a.title || 'Untitled'}
                    </label>
                    <div className="mt-3 grid gap-3 sm:grid-cols-3">
                        <label className="text-sm text-muted-foreground">Title
                            <input required={a.keep} disabled={!a.keep} value={a.title} onChange={(e) => editAchievement(i, { title: e.target.value })} className={INPUT} />
                        </label>
                        <label className="text-sm text-muted-foreground">Given by
                            <input disabled={!a.keep} value={a.issuer ?? ''} onChange={(e) => editAchievement(i, { issuer: e.target.value || null })} className={INPUT} />
                        </label>
                        <label className="text-sm text-muted-foreground">Date
                            <input type="date" disabled={!a.keep} value={a.date_awarded ?? ''} onChange={(e) => editAchievement(i, { date_awarded: e.target.value || null })} className={INPUT} />
                        </label>
                    </div>
                </fieldset>
            ))}

            {Object.keys(errors).length > 0 && (
                <ul role="alert" className="list-disc pl-5 text-sm text-destructive">
                    {Object.entries(errors).map(([field, message]) => <li key={field}>{message}</li>)}
                </ul>
            )}

            <div className="flex flex-wrap gap-3">
                <button type="submit" disabled={processing || keptCount === 0} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50">
                    Add {keptCount} to my timeline
                </button>
                <button type="button" disabled={processing} onClick={() => save(false)} className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted">
                    Add none of these
                </button>
            </div>
        </form>
    );
}

export default function CareerSuggestions({ suggestions }: { suggestions: Suggestions }) {
    const { post, processing } = useForm({});
    const { status, resume_id, resume_name } = suggestions;
    const reading = status === 'reading';

    useEffect(() => {
        if (!reading) return;
        const timer = setInterval(() => router.reload(), 5000);
        return () => clearInterval(timer);
    }, [reading]);

    const message: Record<string, string> = {
        reading: `Looking for jobs and achievements in ${resume_name}. This page updates by itself.`,
        ready: `Found in ${resume_name}. Check each one, correct what is wrong and untick what should not be added. Dates given only as a year or month start on the 1st.`,
        none: `Nothing new was found in ${resume_name}.`,
        failed: `${resume_name} could not be read. The service may be busy, or the file may have no selectable text.`,
        done: `You have reviewed ${resume_name}. Upload a newer résumé to find more.`,
    };

    return (
        <section aria-labelledby="from-resume" className="rounded-xl border border-border bg-card p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                    <h2 id="from-resume" className="flex items-center gap-2 font-semibold text-foreground">
                        <FileSearch size={18} aria-hidden className="text-primary" /> From your résumé
                    </h2>
                    <p role="status" className="mt-1 text-sm text-muted-foreground">
                        {message[status ?? ''] ?? `We can find the jobs and achievements in ${resume_name} for you.`}
                    </p>
                </div>
                {status !== 'ready' && status !== 'reading' && (
                    <button
                        type="button"
                        disabled={processing}
                        onClick={() => post(route('career-suggestions.scan', resume_id), { preserveScroll: true })}
                        className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
                    >
                        {status === null ? 'Read my résumé' : 'Read it again'}
                    </button>
                )}
            </div>
            {status === 'ready' && <Review key={resume_id} suggestions={suggestions} />}
        </section>
    );
}
