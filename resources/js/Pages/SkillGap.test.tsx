import RecommendedList from '@/Components/RecommendedList';
import SkillGap from '@/Pages/SkillGap';
import { lastVisit, resetInertiaMock } from '@/tests/inertiaMock';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@inertiajs/react', async () => await import('@/tests/inertiaMock'));
vi.mock('@/Layouts/AuthenticatedLayout', () => ({
    default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const EMPTY = {
    hasProfile: true, hasMatches: false, matching: 'none', gaps: [], strengths: [],
    coverage: null, totalMatches: 0, yourSkills: [], target: null,
    jobs: [{ id: 7, title: 'Developer', company: 'Acme' }],
};

describe('Skill gap page', () => {
    beforeEach(() => resetInertiaMock());

    it('says matching is under way instead of asking for another upload', () => {
        render(<SkillGap {...EMPTY} matching="running" />);

        expect(screen.getByRole('status')).toHaveTextContent(/we are matching your résumé/i);
        expect(screen.queryByRole('link', { name: /upload/i })).not.toBeInTheDocument();
    });

    it('lets a graduate without matches choose a job', () => {
        render(<SkillGap {...EMPTY} />);

        fireEvent.change(screen.getByRole('combobox'), { target: { value: '7' } });

        expect(lastVisit()?.data).toEqual({ job: '7' });
    });

    it('tells skills they have from skills to learn in words, not only by colour', () => {
        render(<SkillGap {...EMPTY} target={{
            id: 7, title: 'Developer', company: 'Acme', skills: [
                { skill: 'PHP', required: true, have: true, resources: [] },
                { skill: 'Docker', required: true, have: false, resources: [{ id: 1, title: 'Docker Basics', type: 'course', provider: null, url: null }] },
            ],
        }} />);

        expect(screen.getByText(/You have 1 of 2 required skills/)).toBeInTheDocument();
        expect(screen.getByText(/You have this · Required/)).toBeInTheDocument();
        expect(screen.getByText(/To learn · Required/)).toBeInTheDocument();
        expect(screen.getByText('Docker Basics')).toBeInTheDocument();
    });
});

describe('Recommended list', () => {
    it('does not pass an unscored match off as a score', () => {
        render(<RecommendedList title="Jobs" empty="None" more={{ label: 'All', href: '/' }}
            items={[{ id: 1, title: 'Developer', subtitle: null, fit_score: null, href: '/jobs/1' }]} />);

        expect(screen.getByText('Not scored yet')).toBeInTheDocument();
    });
});
