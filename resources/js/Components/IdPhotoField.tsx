import InputError from '@/Components/InputError';
import InputLabel from '@/Components/InputLabel';

/** The document upload shared by registration and trying again. */
export default function IdPhotoField({ isEmployer, onChange, error }: {
    isEmployer: boolean;
    onChange: (file: File | null) => void;
    error?: string;
}) {
    return (
        <div className="mt-4">
            <InputLabel htmlFor="photo" value={isEmployer ? 'Photo of your business permit' : 'Photo of the front of your school ID'} />
            <input
                id="photo"
                name="photo"
                type="file"
                accept="image/jpeg,image/png"
                aria-describedby="photo-help"
                onChange={(e) => onChange(e.target.files?.[0] ?? null)}
                className="mt-1 block w-full text-sm text-foreground"
                required
            />
            <p id="photo-help" className="mt-2 text-sm text-muted-foreground">
                JPG or PNG, up to 5 MB. Make sure the name and number are sharp and free of glare.
                The photo is deleted once your account is verified.
            </p>
            <InputError message={error} className="mt-2" />
        </div>
    );
}
