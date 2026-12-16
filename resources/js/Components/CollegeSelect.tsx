/** Which college an announcement, event or survey is for. */
export default function CollegeSelect({ colleges, value, onChange, error }: {
    colleges: Array<{ id: number; name: string }>;
    value: string;
    onChange: (value: string) => void;
    error?: string;
}) {
    return (
        <div>
            <label htmlFor="department_id" className="mb-1 block text-sm font-medium text-foreground">College</label>
            <select
                id="department_id"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            >
                <option value="">All colleges</option>
                {colleges.map((college) => <option key={college.id} value={college.id}>{college.name}</option>)}
            </select>
            {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
        </div>
    );
}
