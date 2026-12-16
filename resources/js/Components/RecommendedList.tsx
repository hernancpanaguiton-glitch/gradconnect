import { Link } from '@inertiajs/react';
import { Sparkles } from 'lucide-react';

export interface RecommendedItem {
    id: number;
    title: string;
    subtitle: string | null;
    /** Null while the AI has not scored the pair yet. */
    fit_score: number | null;
    href: string;
}

/** "Jobs recommended to you" and "Recommended talents" on the dashboards. */
export default function RecommendedList({ title, items, empty, more }: {
    title: string;
    items: RecommendedItem[];
    empty: string;
    more: { label: string; href: string };
}) {
    return (
        <section className="rounded-xl border border-border bg-card p-6 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
                    <Sparkles size={18} aria-hidden className="text-primary" /> {title}
                </h2>
                <Link href={more.href} className="text-sm font-medium text-primary hover:underline">{more.label}</Link>
            </div>
            {items.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>
            ) : (
                <ul className="divide-y divide-border">
                    {items.map((item) => (
                        <li key={item.id}>
                            <Link href={item.href} className="flex items-center justify-between gap-3 py-3 hover:bg-muted">
                                <span className="min-w-0">
                                    <span className="block truncate text-sm font-medium text-foreground">{item.title}</span>
                                    {item.subtitle && <span className="block truncate text-sm text-muted-foreground">{item.subtitle}</span>}
                                </span>
                                <span className="shrink-0 text-sm font-semibold text-foreground">
                                    {item.fit_score === null ? 'Not scored yet' : `${item.fit_score}% fit`}
                                </span>
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
