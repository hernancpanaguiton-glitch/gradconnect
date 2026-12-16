/**
 * The platform's role vocabulary, mirroring app/Support/Roles.php.
 *
 * Role keys are the Spatie role names stored on the user, so the
 * registration form, the sidebar and every audience picker read from the
 * same list instead of each keeping its own copy of the labels.
 */

export const ROLE_STUDENT = 'student';
export const ROLE_ALUMNI = 'alumni';
export const ROLE_INDUSTRY_PARTNER = 'industry_partner';
export const ROLE_SAO = 'sao';
export const ROLE_ALUMNI_AFFAIRS = 'alumni_affairs';
export const ROLE_DEPARTMENT_HEAD = 'department_head';
export const ROLE_ADMIN = 'admin';

/** Display label per role (singular, as shown for one person). */
export const ROLE_LABELS: Record<string, string> = {
    [ROLE_STUDENT]: 'Graduate Student',
    [ROLE_ALUMNI]: 'Alumni',
    [ROLE_INDUSTRY_PARTNER]: 'Industry Partner',
    [ROLE_SAO]: 'Student Affairs Office',
    [ROLE_ALUMNI_AFFAIRS]: 'Alumni Affairs Office',
    [ROLE_DEPARTMENT_HEAD]: 'Dean / Department Head',
    [ROLE_ADMIN]: 'Admin',
};

/** Label for a group of people in that role (announcement/survey audiences). */
export const ROLE_AUDIENCE_LABELS: Record<string, string> = {
    [ROLE_STUDENT]: 'Graduate Students',
    [ROLE_ALUMNI]: 'Alumni',
    [ROLE_INDUSTRY_PARTNER]: 'Industry Partners',
    [ROLE_SAO]: 'Student Affairs Office',
    [ROLE_ALUMNI_AFFAIRS]: 'Alumni Affairs Office',
    [ROLE_DEPARTMENT_HEAD]: 'Deans / Department Heads',
    [ROLE_ADMIN]: 'Admins',
};

/** Who each role is for, shown under the choice on the registration form. */
export const ROLE_DESCRIPTIONS: Record<string, string> = {
    [ROLE_STUDENT]: 'For students about to graduate who want job matches and career guidance.',
    [ROLE_ALUMNI]: 'For graduates who want job matches and who answer tracer surveys.',
    [ROLE_INDUSTRY_PARTNER]: 'For employers who post jobs and look for graduates to hire.',
    [ROLE_SAO]: 'For the office that handles student welfare, clearance and scholarships.',
    [ROLE_ALUMNI_AFFAIRS]: 'For the office that runs tracer surveys and alumni activities.',
    [ROLE_DEPARTMENT_HEAD]: 'For the dean or head of a college. Other faculty members do not need an account.',
    [ROLE_ADMIN]: 'For the people who run GradConnect. An existing admin also confirms this account.',
};

/** Roles offered on the public registration form, in display order. */
export const REGISTRATION_ROLES: ReadonlyArray<string> = [
    ROLE_STUDENT,
    ROLE_ALUMNI,
    ROLE_INDUSTRY_PARTNER,
    ROLE_SAO,
    ROLE_ALUMNI_AFFAIRS,
    ROLE_DEPARTMENT_HEAD,
    ROLE_ADMIN,
];

/** Graduates, who give their program and year when they register. */
export const SELF_SERVICE_ROLES: ReadonlyArray<string> = [ROLE_STUDENT, ROLE_ALUMNI];

/** Audiences an announcement or survey can target. */
export const AUDIENCE_ROLES: ReadonlyArray<string> = [
    ROLE_STUDENT,
    ROLE_ALUMNI,
    ROLE_INDUSTRY_PARTNER,
    ROLE_SAO,
    ROLE_ALUMNI_AFFAIRS,
    ROLE_DEPARTMENT_HEAD,
    ROLE_ADMIN,
];

/** Humanize a role an administrator created, which has no fixed label. */
function humanize(role: string): string {
    return role
        .split('_')
        .filter(Boolean)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}

export function roleLabel(role: string | null | undefined): string {
    if (!role) {
        return '';
    }

    return ROLE_LABELS[role] ?? humanize(role);
}

export function roleAudienceLabel(role: string | null | undefined): string {
    if (!role) {
        return '';
    }

    return ROLE_AUDIENCE_LABELS[role] ?? humanize(role);
}

export function isGraduateRole(role: string): boolean {
    return SELF_SERVICE_ROLES.includes(role);
}
