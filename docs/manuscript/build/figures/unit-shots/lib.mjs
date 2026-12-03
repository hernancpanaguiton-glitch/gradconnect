/**
 * Screenshots for the Unit Testing appendix: an "action" and a "result"
 * image per test case, taken from the local Docker copy of GradConnect
 * (demo data, password "password"), never the shared UAT site.
 *
 * A spec file exports { U1: async (t) => { ... }, ... }. Each case gets a
 * helper `t` with:
 *   t.login(role) / t.guest()   a fresh private browser session (page)
 *   t.go(page, path)            open a path and wait for the page to settle
 *   t.click(page, text)         click the button/link whose text matches
 *   t.fill(page, selector, v)   type into a field (clears it first)
 *   t.mark(page, selector|text) outline the element the reader should look at
 *   t.shot(page, kind, caption) save U<n>-action.jpg / U<n>-result.jpg
 *   t.mail(subjectPart)         open the newest matching email in the inbox
 *   t.evidence(testRef)         for cases the interface cannot show: the
 *                               test's own code (action) and its pass in the
 *                               recorded run (result)
 *
 * Usage: node figures/unit-shots/run.mjs <spec file> [U1 U2 ...]
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser } from '../../lib/render.mjs';
import { readJunit } from '../../lib/junit.mjs';

export const BASE = process.env.SHOTS_BASE ?? 'http://127.0.0.1:8100';
export const MAILPIT = process.env.SHOTS_MAIL ?? 'http://127.0.0.1:8125';
export const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'figures', 'unit');
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..');
const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data');

export const ACCOUNTS = {
    admin: 'admin@gradconnect.edu.ph',
    student: 'student@gradconnect.edu.ph',
    alumni: 'alumni@gradconnect.edu.ph',
    partner: 'partner@gradconnect.edu.ph',
    aao: 'alumni.affairs@gradconnect.edu.ph',
    sao: 'sao@gradconnect.edu.ph',
    depthead: 'depthead.ccs@gradconnect.edu.ph',
};
const VIEWPORT = { width: 1200, height: 750, deviceScaleFactor: 1 };

const settle = (ms = 700) => new Promise((r) => setTimeout(r, ms));

export function helpers(id, manifest) {
    const contexts = [];
    // Each run starts as an app capture; t.evidence() switches it to 'test'.
    const entry = (manifest[id] = { kind: 'app' });

    const t = {
        async guest() {
            const ctx = await (await browser()).createBrowserContext();
            contexts.push(ctx);
            const page = await ctx.newPage();
            await page.setViewport(VIEWPORT);
            return page;
        },
        async login(role) {
            const page = await t.guest();
            await t.go(page, '/login');
            await page.type('#email', ACCOUNTS[role] ?? role);
            await page.type('#password', 'password');
            await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.keyboard.press('Enter')]);
            if (page.url().includes('/login')) throw new Error(`${id}: sign-in failed for ${role}`);
            return page;
        },
        async go(page, path) {
            await page.goto(path.startsWith('http') ? path : BASE + path, { waitUntil: 'networkidle0' });
            await settle();
            return page;
        },
        async click(page, text, { exact = false } = {}) {
            const handle = await page.evaluateHandle((txt, ex) => {
                const want = txt.toLowerCase();
                // Buttons and links first, exact text before partial, so "Register"
                // finds the button rather than the label "I am registering as".
                const text = (n) => (n.innerText || n.textContent || '').trim().toLowerCase();
                const visible = (n) => n.offsetParent !== null || n.getClientRects().length > 0;
                for (const sel of ['button, [role="button"], a, [role="tab"]', 'summary, label, [role="menuitem"]']) {
                    const nodes = [...document.querySelectorAll(sel)].filter(visible);
                    const hit = nodes.find((n) => text(n) === want) ?? (ex ? null : nodes.find((n) => text(n).includes(want)));
                    if (hit) return hit;
                }
                return null;
            }, text, exact);
            const el = handle.asElement();
            if (!el) throw new Error(`${id}: nothing clickable with text "${text}"`);
            await el.click();
            await settle(900);
        },
        async fill(page, selector, value) {
            await page.waitForSelector(selector, { visible: true });
            // Select-all then delete: a triple-click does not select a number input's value.
            await page.focus(selector);
            await page.keyboard.down('Control');
            await page.keyboard.press('KeyA');
            await page.keyboard.up('Control');
            await page.keyboard.press('Backspace');
            if (value !== '') await page.type(selector, String(value));
        },
        /** Red outline around an element (CSS selector, or visible text) so the reader knows where to look. */
        async mark(page, target) {
            const ok = await page.evaluate((tg) => {
                let el = null;
                try { el = document.querySelector(tg); } catch { /* not a selector */ }
                if (!el) {
                    const want = tg.toLowerCase();
                    // The innermost visible element holding the text, first in reading order.
                    const hits = [...document.querySelectorAll('body *')]
                        .filter((n) => n.offsetParent !== null && (n.innerText || '').toLowerCase().includes(want));
                    el = hits.find((n) => ![...n.children].some((c) => hits.includes(c))) ?? null;
                }
                if (!el) return false;
                el.scrollIntoView({ block: 'center' });
                el.style.outline = '3px solid #e11d48';
                el.style.outlineOffset = '3px';
                return true;
            }, target);
            if (!ok) throw new Error(`${id}: could not find "${target}" to mark`);
            await settle(300);
        },
        async shot(page, kind, caption) {
            if (!['action', 'result'].includes(kind)) throw new Error(`${id}: kind must be action or result`);
            mkdirSync(OUT, { recursive: true });
            await page.screenshot({ path: join(OUT, `${id}-${kind}.jpg`), type: 'jpeg', quality: 62 });
            entry[kind] = caption;
        },
        /** Opens the inbox (Mailpit) on the newest email whose subject contains the text. */
        async mail(subjectPart) {
            const page = await t.guest();
            const list = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`subject:"${subjectPart}"`)}`)).json();
            const msg = list.messages?.[0];
            if (!msg) throw new Error(`${id}: no email with subject containing "${subjectPart}"`);
            await t.go(page, `${MAILPIT}/view/${msg.ID}`);
            return page;
        },
        /**
         * For behaviour no screen can show (a failing provider, a stalled
         * queue, a hand-crafted request): the test's code as the action and
         * its pass in the recorded run as the result, labelled as such.
         */
        async evidence(testRef) {
            entry.kind = 'test';
            const [where, name] = testRef.split('::');
            const file = `${where.replace(/\./g, '/').replace(/^Tests/, 'tests')}.php`;
            const src = readFileSync(join(REPO, file), 'utf8');
            const start = src.indexOf(`function ${name}(`);
            if (start < 0) throw new Error(`${id}: ${name} not found in ${file}`);
            const lineStart = src.lastIndexOf('\n', start) + 1;
            const end = src.indexOf('\n    }\n', start);
            const code = src.slice(lineStart, end + 6);
            const run = readJunit(readFileSync(join(DATA, 'tests', 'phpunit.xml'), 'utf8')).get(testRef);
            if (run?.status !== 'passed') throw new Error(`${id}: ${testRef} did not pass in the recorded run`);
            const date = JSON.parse(readFileSync(join(DATA, 'tests', 'run.json'), 'utf8')).runDate;
            const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
            const card = (body) => `<html><body style="margin:0;background:#0f172a;font:15px/1.5 Consolas,monospace;color:#e2e8f0;padding:28px">${body}</body></html>`;

            const a = await t.guest();
            await a.setContent(card(`<div style="color:#94a3b8;margin-bottom:12px">${esc(file)}</div><pre style="margin:0;white-space:pre-wrap">${esc(code)}</pre>`));
            await t.shot(a, 'action', `The automated test that performs this case (${file})`);
            const r = await t.guest();
            await r.setContent(card(`<div style="color:#94a3b8">php artisan test — recorded run of ${date}</div>`
                + `<div style="margin-top:18px;font-size:18px"><span style="color:#22c55e">✓ PASS</span> ${esc(name.replace(/^test_/, '').replace(/_/g, ' '))}</div>`
                + `<div style="color:#94a3b8;margin-top:8px">${esc(where)}</div>`));
            await t.shot(r, 'result', `The test passed in the recorded run of ${date}`);
        },
        async close() {
            for (const c of contexts) await c.close().catch(() => {});
        },
    };

    return t;
}

export function loadManifest(name) {
    const path = join(OUT, `manifest-${name}.json`);
    return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
}

export function saveManifest(name, manifest) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `manifest-${name}.json`), JSON.stringify(manifest, null, 2));
}
