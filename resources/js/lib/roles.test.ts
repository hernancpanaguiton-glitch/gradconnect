import {
    AUDIENCE_ROLES,
    REGISTRATION_ROLES,
    ROLE_LABELS,
    ROLE_DESCRIPTIONS,
    isGraduateRole,
    roleAudienceLabel,
    roleLabel,
} from '@/lib/roles';
import { describe, expect, it } from 'vitest';

describe('role vocabulary', () => {
    it('offers exactly the seven roles the institution registers', () => {
        expect(REGISTRATION_ROLES.map(roleLabel)).toEqual([
            'Graduate Student',
            'Alumni',
            'Industry Partner',
            'Student Affairs Office',
            'Alumni Affairs Office',
            'Dean / Department Head',
            'Admin',
        ]);
    });

    it('labels every registrable and audience role', () => {
        [...REGISTRATION_ROLES, ...AUDIENCE_ROLES].forEach((role) => {
            expect(ROLE_LABELS[role], `no label for "${role}"`).toBeTruthy();
        });
    });

    it('asks only graduates for a program and year', () => {
        expect(REGISTRATION_ROLES.filter(isGraduateRole)).toEqual(['student', 'alumni']);
    });

    it('explains every role on the registration form', () => {
        REGISTRATION_ROLES.forEach((role) => {
            expect(ROLE_DESCRIPTIONS[role], `no description for "${role}"`).toBeTruthy();
        });
    });

    it('reads a student as a graduate student, not a student', () => {
        expect(roleLabel('student')).toBe('Graduate Student');
    });

    it('spells out the offices rather than their abbreviations', () => {
        // Humanising the raw name gave "Sao".
        expect(roleLabel('sao')).toBe('Student Affairs Office');
        expect(roleLabel('alumni_affairs')).toBe('Alumni Affairs Office');
    });

    it('pluralises an audience', () => {
        expect(roleAudienceLabel('student')).toBe('Graduate Students');
        expect(roleAudienceLabel('department_head')).toBe('Deans / Department Heads');
    });

    it('humanises a role an administrator invented', () => {
        expect(roleLabel('research_office')).toBe('Research Office');
    });

    it('returns nothing for a missing role rather than "undefined"', () => {
        expect(roleLabel(null)).toBe('');
        expect(roleLabel(undefined)).toBe('');
        expect(roleAudienceLabel('')).toBe('');
    });
});
