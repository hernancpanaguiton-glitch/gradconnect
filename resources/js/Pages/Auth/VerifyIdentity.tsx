import IdPhotoField from '@/Components/IdPhotoField';
import InputError from '@/Components/InputError';
import InputLabel from '@/Components/InputLabel';
import PrimaryButton from '@/Components/PrimaryButton';
import TextInput from '@/Components/TextInput';
import GuestLayout from '@/Layouts/GuestLayout';
import { Head, Link, router, useForm } from '@inertiajs/react';
import { FormEventHandler, useEffect } from 'react';

interface Props {
    status: string;
    reason: string;
    attemptsLeft: number;
    isEmployer: boolean;
    claim: { first_name: string; last_name: string; id_number: string; company_name: string | null };
}

const MESSAGES: Record<string, { title: string; body: string }> = {
    checking: {
        title: 'Checking your document',
        body: 'This usually takes less than a minute, or a few minutes when the service is busy. This page updates by itself.',
    },
    review: {
        title: 'Waiting for an administrator',
        body: 'An administrator will look at your account. You will get an email when it is approved, so you can close this page.',
    },
    rejected: {
        title: 'Your account was not approved',
        body: 'Please contact the Alumni Affairs Office or the GradConnect administrator if you think this is a mistake.',
    },
};

export default function VerifyIdentity({ status, reason, attemptsLeft, isEmployer, claim }: Props) {
    const { data, setData, post, processing, errors } = useForm({
        first_name: claim.first_name,
        last_name: claim.last_name,
        id_number: claim.id_number,
        company_name: claim.company_name ?? '',
        photo: null as File | null,
    });

    useEffect(() => {
        if (status !== 'checking') return;
        // Once verified, the server answers this with a redirect onward.
        const timer = setInterval(() => router.reload(), 3000);
        return () => clearInterval(timer);
    }, [status]);

    const submit: FormEventHandler = (e) => {
        e.preventDefault();
        post(route('id-verification.store'), { forceFormData: true });
    };

    const fields: Array<{ name: 'first_name' | 'last_name' | 'company_name' | 'id_number'; label: string }> = [
        { name: 'first_name', label: 'First Name' },
        { name: 'last_name', label: 'Last Name' },
        ...(isEmployer ? [{ name: 'company_name' as const, label: 'Company name, as on the permit' }] : []),
        { name: 'id_number', label: isEmployer ? 'Business permit number' : 'School ID number' },
    ];

    return (
        <GuestLayout>
            <Head title="Verify your account" />

            {status === 'failed' ? (
                <form onSubmit={submit}>
                    <div role="alert">
                        <h1 className="text-lg font-semibold text-foreground">We could not verify your account</h1>
                        <p className="mt-1 text-sm text-muted-foreground">
                            {reason === 'unreadable'
                                ? 'The photo was not clear enough to read. Take it again in good light, close up and without glare.'
                                : 'We could not confirm these details. Check that the name and number match your document exactly, and that you chose the right role.'}
                            {' '}You have {attemptsLeft} {attemptsLeft === 1 ? 'try' : 'tries'} left. After that, an administrator will check your account.
                        </p>
                    </div>

                    {fields.map((field) => (
                        <div key={field.name} className="mt-4">
                            <InputLabel htmlFor={field.name} value={field.label} />
                            <TextInput
                                id={field.name}
                                name={field.name}
                                value={data[field.name]}
                                className="mt-1 block w-full"
                                onChange={(e) => setData(field.name, e.target.value)}
                                required
                            />
                            <InputError message={errors[field.name]} className="mt-2" />
                        </div>
                    ))}

                    <IdPhotoField isEmployer={isEmployer} onChange={(file) => setData('photo', file)} error={errors.photo} />

                    <PrimaryButton className="mt-6" disabled={processing}>Try again</PrimaryButton>
                </form>
            ) : (
                <div role="status">
                    <h1 className="text-lg font-semibold text-foreground">{(MESSAGES[status] ?? MESSAGES.review).title}</h1>
                    <p className="mt-1 text-sm text-muted-foreground">{(MESSAGES[status] ?? MESSAGES.review).body}</p>
                </div>
            )}

            <Link
                href={route('logout')}
                method="post"
                as="button"
                className="mt-6 rounded-md text-sm text-muted-foreground underline hover:text-foreground"
            >
                Log Out
            </Link>
        </GuestLayout>
    );
}
