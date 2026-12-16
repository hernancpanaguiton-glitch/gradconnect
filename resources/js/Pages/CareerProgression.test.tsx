import CareerProgression from '@/Pages/CareerProgression';
import { lastVisit, resetInertiaMock } from '@/tests/inertiaMock';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@inertiajs/react', async () => await import('@/tests/inertiaMock'));
vi.mock('@/Layouts/AuthenticatedLayout', () => ({
    default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const job = (change: object) => ({
    id: 1, company_name: 'Acme', job_title: 'Dev', employment_type: 'full_time', industry: null, location: null,
    is_current: false, is_related_to_course: null, start_date: null, end_date: null, description: null, ...change,
});

const BASE = { hasProfile: true, records: [], achievements: [], summary: null, suggestions: null };

const FOUND = {
    resume_id: 5, resume_name: 'cv.pdf', status: 'ready',
    jobs: [{ job_title: 'Web Developer', company_name: 'Acme', employment_type: 'full_time', start_date: '2022-01-01', end_date: '2024-03-01', is_current: false, location: null }],
    achievements: [{ title: 'Best Capstone', issuer: null, date_awarded: null }],
};

describe('Career progression', () => {
    beforeEach(() => resetInertiaMock());

    it('puts jobs and achievements on one timeline, current job first', () => {
        render(<CareerProgression {...BASE}
            records={[job({ id: 1, job_title: 'Old Job', start_date: '2020-01-01' }), job({ id: 2, job_title: 'Current Job', is_current: true, start_date: '2021-01-01' })]}
            achievements={[{ id: 1, title: 'An Award', issuer: 'UCLM', date_awarded: '2023-05-01' }]}
            summary={{ jobs: 2, monthsOfExperience: 26, yearsToFirstJob: 0 }} />);

        expect(screen.getAllByRole('listitem').map((li) => /Old Job|Current Job|An Award/.exec(li.textContent ?? '')?.[0]))
            .toEqual(['Current Job', 'An Award', 'Old Job']);
        expect(screen.getByText('2 yrs 2 mo')).toBeInTheDocument();
        expect(screen.getByText('Same year')).toBeInTheDocument();
    });

    it('saves only what was kept, with the corrections made', () => {
        render(<CareerProgression {...BASE} suggestions={FOUND} />);

        fireEvent.change(screen.getByLabelText('Job title'), { target: { value: 'Senior Developer' } });
        fireEvent.click(screen.getByRole('checkbox', { name: /I still work here/ }));
        fireEvent.change(screen.getByLabelText('Related to your course?'), { target: { value: 'yes' } });
        fireEvent.click(screen.getByRole('checkbox', { name: /Add achievement/ }));
        fireEvent.click(screen.getByRole('button', { name: 'Add 1 to my timeline' }));

        const sent = lastVisit()?.data as { jobs: Array<Record<string, unknown>>; achievements: unknown[] };
        expect(sent.jobs).toHaveLength(1);
        expect(sent.jobs[0]).toMatchObject({ job_title: 'Senior Developer', is_current: true, end_date: null, is_related_to_course: true });
        expect(sent.jobs[0]).not.toHaveProperty('keep');
        expect(sent.achievements).toEqual([]);
    });

    it('can turn everything down', () => {
        render(<CareerProgression {...BASE} suggestions={FOUND} />);

        fireEvent.click(screen.getByRole('button', { name: 'Add none of these' }));

        expect(lastVisit()?.data).toEqual({ jobs: [], achievements: [] });
    });

    it('offers another try when the résumé could not be read', () => {
        render(<CareerProgression {...BASE} suggestions={{ ...FOUND, status: 'failed', jobs: [], achievements: [] }} />);

        expect(screen.getByRole('status')).toHaveTextContent(/could not be read/);
        expect(screen.getByRole('button', { name: 'Read it again' })).toBeInTheDocument();
    });
});
