import { describe, expect, it } from 'vitest';
import { activeHref } from '@/lib/nav';

const hrefs = ['/dashboard', '/reports/employability', '/reports/program-outcomes', '/reports', '/settings'];

describe('activeHref', () => {
    it('lights up only the most specific link, not every link the address starts with', () => {
        // Employment Statistics, not Reports Hub as well.
        expect(activeHref('/reports/employability', hrefs)).toBe('/reports/employability');
        expect(activeHref('/reports/program-outcomes', hrefs)).toBe('/reports/program-outcomes');
    });

    it('keeps a section link lit on its own sub-pages', () => {
        expect(activeHref('/reports', hrefs)).toBe('/reports');
        expect(activeHref('/reports/some-other-report', hrefs)).toBe('/reports');
    });

    it('matches whole path segments only', () => {
        expect(activeHref('/reportsxyz', hrefs)).toBeNull();
        expect(activeHref('/settings/profile', hrefs)).toBe('/settings');
    });

    it('lights the dashboard only on the dashboard itself', () => {
        expect(activeHref('/dashboard', hrefs)).toBe('/dashboard');
        expect(activeHref('/elsewhere', hrefs)).toBeNull();
    });
});
