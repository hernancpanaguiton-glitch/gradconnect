import Register from '@/Pages/Auth/Register';
import VerifyIdentity from '@/Pages/Auth/VerifyIdentity';
import { resetInertiaMock } from '@/tests/inertiaMock';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@inertiajs/react', async () => await import('@/tests/inertiaMock'));
vi.mock('@/Layouts/GuestLayout', () => ({
    default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const CLAIM = { first_name: 'Ana', last_name: 'Santos', id_number: '900001', company_name: null };

function renderStatus(status: string, reason = 'no_match') {
    return render(<VerifyIdentity status={status} reason={reason} attemptsLeft={1} isEmployer={false} claim={CLAIM} />);
}

describe('Verification status page', () => {
    beforeEach(() => resetInertiaMock());

    it('offers another try, with what was typed, after a failed check', () => {
        renderStatus('failed', 'unreadable');

        expect(screen.getByRole('alert')).toHaveTextContent(/not clear enough to read/i);
        expect(screen.getByRole('alert')).toHaveTextContent(/1 try left/i);
        expect(screen.getByLabelText('School ID number')).toHaveValue('900001');
        expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    });

    it('offers no form while an administrator decides', () => {
        renderStatus('review');

        expect(screen.getByRole('status')).toHaveTextContent(/waiting for an administrator/i);
        expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    });
});

describe('Registration requirements', () => {
    beforeEach(() => resetInertiaMock());

    it('asks each kind of applicant for their own document', () => {
        render(<Register colleges={[{ id: 1, name: 'College of Computer Studies', children: [{ id: 2, name: 'BSIT' }] }]} />);

        expect(screen.getByLabelText('Program')).toBeInTheDocument();
        expect(screen.getByLabelText('Year you expect to graduate')).toBeInTheDocument();
        expect(screen.getByLabelText(/school ID$/i)).toHaveAttribute('type', 'file');

        fireEvent.change(screen.getByLabelText('I am registering as'), { target: { value: 'industry_partner' } });

        expect(screen.queryByLabelText('Program')).not.toBeInTheDocument();
        expect(screen.getByLabelText(/company name/i)).toBeInTheDocument();
        expect(screen.getByLabelText('Business permit number')).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText('I am registering as'), { target: { value: 'department_head' } });

        expect(screen.queryByLabelText(/company name/i)).not.toBeInTheDocument();
        expect(screen.getByText(/Other faculty members do not need an account/)).toBeInTheDocument();
    });
});
