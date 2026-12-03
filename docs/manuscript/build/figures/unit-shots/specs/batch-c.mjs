/** Unit-test screenshots U107–U152 (Student Affairs … Account Settings). */
import { ACCOUNTS } from '../lib.mjs';

const stamp = Date.now().toString(36);
const UT = (s) => `[UT-C] ${s} ${stamp}`;

/** Tags the control that follows a <label> starting with the text; returns a selector for it. */
async function byLabel(page, label) {
    const sel = await page.evaluate((txt) => {
        const l = [...document.querySelectorAll('label')].find((x) => x.textContent.trim().startsWith(txt));
        const c = l?.parentElement.querySelector('input, textarea, select');
        if (!c) return null;
        const id = 'ut' + Math.random().toString(36).slice(2, 8);
        c.setAttribute('data-ut', id);
        return `[data-ut="${id}"]`;
    }, label);
    if (!sel) throw new Error(`no field labelled "${label}"`);
    return sel;
}

/** Picks the <option> whose text contains `text` in the select. */
async function choose(page, selector, text) {
    const value = await page.$eval(selector, (s, txt) => [...s.options].find((o) => o.textContent.includes(txt))?.value, text);
    if (value === undefined) throw new Error(`no option "${text}" in ${selector}`);
    await page.select(selector, value);
    await new Promise((r) => setTimeout(r, 900));
}

/** Clicks the confirm button of the app's confirm dialog (rendered last in the DOM). */
async function confirm(page, label) {
    await new Promise((r) => setTimeout(r, 500));
    const btn = await page.evaluateHandle((txt) => [...document.querySelectorAll('[role="dialog"] button')]
        .filter((b) => b.textContent.trim() === txt && b.getClientRects().length).pop(), label);
    if (!btn.asElement()) throw new Error(`no "${label}" in the confirm dialog`);
    await Promise.all([page.waitForNetworkIdle({ idleTime: 500, timeout: 8000 }).catch(() => {}), btn.asElement().click()]);
    await new Promise((r) => setTimeout(r, 900));
}

/** Tags the nearest card (ancestor with a border) holding the text; returns its selector. */
async function card(page, text, closest = '.rounded-xl') {
    const sel = await page.evaluate((txt, cl) => {
        const n = [...document.querySelectorAll('h3, p, span, a, li, div')].reverse()
            .find((x) => x.children.length < 3 && x.textContent.includes(txt) && x.getClientRects().length);
        const c = n?.closest(cl) ?? n;
        if (!c) return null;
        const id = 'ut' + Math.random().toString(36).slice(2, 8);
        c.setAttribute('data-ut', id);
        return `[data-ut="${id}"]`;
    }, text, closest);
    if (!sel) throw new Error(`no card with "${text}"`);
    return sel;
}

/** Clicks a button inside the element matched by `scope`. */
async function clickIn(page, scope, text) {
    const btn = await page.evaluateHandle((sc, txt) => [...document.querySelector(sc).querySelectorAll('button, a')]
        .find((b) => b.textContent.trim() === txt), scope, text);
    if (!btn.asElement()) throw new Error(`no "${text}" in ${scope}`);
    await btn.asElement().click();
    await new Promise((r) => setTimeout(r, 900));
}

const submit = async (page, t, text) => {
    await Promise.all([page.waitForNetworkIdle({ idleTime: 500, timeout: 8000 }).catch(() => {}), t.click(page, text, { exact: true })]);
    await new Promise((r) => setTimeout(r, 700));
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Sets an input's value the way React notices (for datetime-local etc.). */
async function setVal(page, selector, value) {
    await page.$eval(selector, (el, v) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
}

/** Two real screenshots side by side on one image, each labelled. */
async function pair(t, kind, caption, [a, la], [b, lb]) {
    // puppeteer returns a Uint8Array, whose toString() is not base64.
    const img = async (p) => Buffer.from(await p.screenshot({ type: 'jpeg', quality: 80 })).toString('base64');
    const [ia, ib] = [await img(a), await img(b)];
    const page = await t.guest();
    const col = (i, l) => `<div style="flex:1"><div style="font:600 15px Inter,Arial;margin:0 0 8px;color:#0f172a">${l}</div><img src="data:image/jpeg;base64,${i}" style="width:100%;border:1px solid #cbd5e1;border-radius:6px"></div>`;
    await page.setContent(`<html><body style="margin:0;padding:24px 16px;background:#f1f5f9;display:flex;gap:16px;align-items:flex-start">${col(ia, la)}${col(ib, lb)}</body></html>`);
    await t.shot(page, kind, caption);
}

/** A signed-in user opens a page directly by its address and the server refuses it. */
async function refused(t, role, who, path, name) {
    const page = await t.go(await t.login(role), '/dashboard');
    await t.mark(page, 'nav');
    await t.shot(page, 'action', `Signed in as ${who}, the user goes straight to ${name} (${path})`);
    await t.go(page, path);
    await t.mark(page, '403');
    await t.shot(page, 'result', `The server refuses the page with 403 Forbidden`);
}

/** Admin sets the demo Department Head's (user 4) college through Edit User. */
async function setCollege(t, option) {
    const page = await t.go(await t.login('admin'), '/admin/users/4/edit');
    await choose(page, await byLabel(page, 'College / Department'), option);
    await submit(page, t, 'Save Changes');
}

async function dashboard(t, role, who, what) {
    const page = await t.go(await t.guest(), '/login');
    await page.type('#email', ACCOUNTS[role]);
    await page.type('#password', 'password');
    await t.shot(page, 'action', `The ${who} signs in`);
    await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.keyboard.press('Enter')]);
    await t.go(page, '/dashboard');
    await t.shot(page, 'result', `Opening the dashboard shows ${what}`);
}

/** Fills the New Resource form: title, type Course, audience option, optional skill chip. */
async function fillResource(page, t, title, audience, skill) {
    await t.fill(page, await byLabel(page, 'Title'), title);
    await choose(page, await byLabel(page, 'Type'), 'Course');
    await t.fill(page, await byLabel(page, 'Provider'), 'Coursera');
    await t.fill(page, await byLabel(page, 'URL'), 'https://example.com/ut-c');
    await choose(page, await byLabel(page, 'Restrict to Program'), audience);
    if (skill) {
        await t.click(page, skill, { exact: true });
        await t.mark(page, 'button.bg-indigo-600');
    }
}

/** Reloads a page until the text shows (queued notifications arrive a little later). */
async function until(t, page, path, text, tries = 20) {
    for (let i = 0; i < tries; i++) {
        await t.go(page, path);
        if (await page.evaluate((x) => document.body.innerText.includes(x), text)) return;
        await wait(3000);
    }
    throw new Error(`"${text}" never appeared on ${path}`);
}

async function clickInSend(page) {
    await Promise.all([page.waitForNetworkIdle({ idleTime: 500, timeout: 8000 }).catch(() => {}), page.click('button[aria-label="Send message"]')]);
    await wait(700);
}

async function search(t, role, who, q, caption) {
    const page = await t.go(await t.login(role), '/dashboard');
    const box = 'input[placeholder^="Search jobs, graduates, companies"]';
    await page.type(box, q);
    await t.mark(page, box);
    await t.shot(page, 'action', `${who} types "${q}" in the search bar`);
    await wait(2500);
    await t.shot(page, 'result', caption);
}

export default {
    // ── Student Affairs ────────────────────────────────────────────────
    async U107(t) {
        const page = await t.go(await t.login('sao'), '/clearance');
        await choose(page, 'select', 'Maria Reyes');
        await page.waitForSelector('ul li button');
        const office = await page.evaluate(() => {
            const li = [...document.querySelectorAll('ul li')].find((l) => l.querySelector('button')?.textContent.trim() === 'Mark Cleared');
            li.setAttribute('data-ut', 'office');
            return li.querySelector('span').textContent;
        });
        await t.mark(page, '[data-ut="office"] button');
        await t.shot(page, 'action', `The SAO selects graduate Maria Reyes and clicks "Mark Cleared" for ${office}`);
        await clickIn(page, '[data-ut="office"]', 'Mark Cleared');
        await page.waitForNetworkIdle({ idleTime: 500, timeout: 8000 }).catch(() => {});
        await t.mark(page, '[data-ut="office"]');
        await t.shot(page, 'result', `${office} now shows as Cleared on Maria Reyes's checklist`);
        // Put the demo record back as it was.
        await clickIn(page, '[data-ut="office"]', 'Cleared');
    },
    async U108(t) {
        await t.evidence('Tests.Feature.ClearanceControllerTest::test_alumni_cannot_update_clearance');
    },
    async U109(t) {
        const page = await t.go(await t.login('student'), '/student-cases');
        await t.click(page, 'File a Concern');
        await choose(page, 'form select', 'Financial');
        await t.fill(page, 'textarea', UT('Need help with my tuition balance before enrolment.'));
        await t.shot(page, 'action', 'The student fills in a financial concern and clicks Submit');
        await submit(page, t, 'Submit');
        await t.mark(page, await card(page, '[UT-C] Need help'));
        await t.shot(page, 'result', 'The concern is recorded and listed under My Concerns as open');
    },
    async U110(t) {
        const page = await t.go(await t.login('sao'), '/scholarships');
        await t.click(page, 'Add Program');
        const name = UT('Scholarship');
        await t.fill(page, 'input[placeholder="Program name *"]', name);
        await submit(page, t, 'Add Program');
        const c = await card(page, name);
        await clickIn(page, c, 'Manage recipients');
        await choose(page, `${c} select`, 'Maria Reyes');
        await clickIn(page, c, 'Add');
        await page.waitForNetworkIdle({ idleTime: 500, timeout: 8000 }).catch(() => {});
        await t.mark(page, `${c} span.rounded-full button`);
        await t.shot(page, 'action', 'After Add, Maria Reyes is listed as a recipient; the SAO now clicks × to remove her');
        await clickIn(page, c, '×');
        await page.waitForNetworkIdle({ idleTime: 500, timeout: 8000 }).catch(() => {});
        await t.mark(page, c);
        await t.shot(page, 'result', 'After removal the recipient list is empty again ("No recipients yet")');
        await clickIn(page, c, 'Delete');
        await confirm(page, 'Delete');
    },

    // ── Department Head ────────────────────────────────────────────────
    async U111(t) {
        // Setup: clear the demo head's college so the dashboard asks for it.
        await setCollege(t, '— None —');
        const page = await t.go(await t.login('depthead'), '/dashboard');
        await t.mark(page, 'Assign your college');
        await t.shot(page, 'action', 'A Department Head with no college picks theirs from "Select your college…"');
        await choose(page, 'select', 'College of Computer Studies');
        await page.waitForNetworkIdle({ idleTime: 500, timeout: 8000 }).catch(() => {});
        await wait(800);
        await t.mark(page, 'College updated');
        await t.shot(page, 'result', 'The college is saved ("College updated.") and the prompt disappears');
    },
    async U112(t) {
        await t.evidence('Tests.Feature.DepartmentAssignmentTest::test_department_head_cannot_pick_a_program');
    },
    async U113(t) {
        await setCollege(t, '— None —');
        const page = await t.go(await t.login('admin'), '/admin/users/4/edit');
        const sel = await byLabel(page, 'College / Department');
        await choose(page, sel, 'College of Computer Studies');
        await t.mark(page, sel);
        await t.shot(page, 'action', 'The admin sets the Department Head\'s college to College of Computer Studies and clicks Save Changes');
        await submit(page, t, 'Save Changes');
        await t.mark(page, 'User updated');
        const after = await t.go(await t.login('admin'), '/admin/users/4/edit');
        await t.mark(after, await byLabel(after, 'College / Department'));
        await pair(t, 'result', 'Saved ("User updated."), and reopening the account shows the college stored',
            [page, 'After Save Changes'], [after, 'The account reopened']);
    },

    // ── Dashboard ──────────────────────────────────────────────────────
    async U114(t) { await dashboard(t, 'admin', 'Administrator', 'the admin dashboard'); },
    async U115(t) { await dashboard(t, 'student', 'student Noah Cruz', 'the student dashboard'); },
    async U116(t) {
        const page = await t.go(await t.login('partner'), '/postings');
        const [rows, open] = await page.evaluate(() => {
            const r = [...document.querySelectorAll('tbody tr')];
            return [r.length, r.filter((x) => /\bopen\b/.test(x.innerText)).length];
        });
        await t.shot(page, 'action', `The partner's own postings (Job Postings): ${rows}, of which ${open} are open`);
        await t.go(page, '/dashboard');
        await t.mark(page, await card(page, 'Active Postings'));
        await t.shot(page, 'result', 'Their dashboard counts those open postings under Active Postings');
    },

    // ── Talent Search ──────────────────────────────────────────────────
    async U117(t) {
        const page = await t.go(await t.login('partner'), '/dashboard');
        await t.mark(page, 'a[href$="/talent-search"]');
        await t.shot(page, 'action', 'The Industry Partner clicks Talent Search in the menu');
        await t.go(page, '/talent-search');
        await t.shot(page, 'result', 'The Talent Search page lists graduates');
    },
    async U118(t) {
        const page = await t.go(await t.login('partner'), '/talent-search');
        await t.fill(page, 'input[placeholder^="Search by skill"]', 'MySQL');
        await t.mark(page, 'input[placeholder^="Search by skill"]');
        await t.shot(page, 'action', 'The partner searches for the skill "MySQL"');
        await submit(page, t, 'Search');
        await t.mark(page, 'candidates found');
        await t.shot(page, 'result', 'Only graduates who list MySQL are shown');
    },
    async U119(t) {
        const page = await t.go(await t.login('partner'), '/talent-search');
        await page.click('input[type="checkbox"]');
        await t.mark(page, 'label:has(input[type="checkbox"])');
        await t.shot(page, 'action', 'All graduates listed; the partner ticks "Has résumé" and clicks Search');
        await submit(page, t, 'Search');
        await t.mark(page, 'candidates found');
        await t.shot(page, 'result', 'Fewer graduates are found, every card carrying a Résumé badge');
    },
    async U120(t) { await refused(t, 'alumni', 'alumnus Maria Reyes', '/talent-search', 'Talent Search'); },

    // ── Skill Gap Analysis ─────────────────────────────────────────────
    async U121(t) {
        const page = await t.go(await t.login('alumni'), '/dashboard');
        await t.mark(page, 'a[href$="/skill-gap"]');
        await t.shot(page, 'action', 'The alumnus opens Skill Gap Analysis from the menu');
        await t.go(page, '/skill-gap');
        await t.mark(page, await card(page, 'Priority skills to build'));
        await t.shot(page, 'result', 'Missing skills are ranked by how many matched jobs flag them, highest first');
    },
    async U122(t) {
        await t.evidence('Tests.Feature.SkillGapControllerTest::test_only_open_postings_count_toward_the_analysis');
    },
    async U123(t) {
        const aao = await t.go(await t.login('aao'), '/learning-resources');
        await t.mark(aao, await card(aao, 'React Performance Workshop'));
        await t.shot(aao, 'action', 'Alumni Affairs\' resource "React Performance Workshop" is linked to the skills JavaScript and React');
        const page = await t.go(await t.login('alumni'), '/skill-gap');
        const res = await page.evaluate(() => {
            const a = document.querySelector('a.rounded-full.bg-indigo-50');
            if (!a) return null;
            a.setAttribute('data-ut', 'res');
            return a.textContent.trim();
        });
        if (!res) throw new Error('no recommended resource on the page');
        await t.mark(page, '[data-ut="res"]');
        await t.shot(page, 'result', `A learning resource linked to the gap ("${res}") is recommended under it`);
    },
    async U124(t) { await refused(t, 'partner', 'an Industry Partner', '/skill-gap', 'Skill Gap Analysis'); },

    // ── Learning Resources ─────────────────────────────────────────────
    async U125(t) {
        const page = await t.go(await t.login('aao'), '/learning-resources/create');
        await fillResource(page, t, UT('Docker Essentials'), 'Everyone', 'Docker');
        await t.shot(page, 'action', 'Alumni Affairs fills in a new course and links it to the skill Docker, then clicks Save Resource');
        await submit(page, t, 'Save Resource');
        await t.mark(page, await card(page, '[UT-C] Docker Essentials'));
        await t.shot(page, 'result', 'The resource is saved and listed with its Docker skill tag');
    },
    async U126(t) {
        const aao = await t.go(await t.login('aao'), '/learning-resources');
        await removeGuides(aao, t); // leftovers of an earlier run
        await t.go(aao, '/learning-resources/create');
        await fillResource(aao, t, UT('BSCS-only guide'), 'BS Computer Science', null);
        await submit(aao, t, 'Save Resource');
        await t.go(aao, '/learning-resources/create');
        await fillResource(aao, t, UT('Nursing-only guide'), 'BS Nursing', null);
        await submit(aao, t, 'Save Resource');
        await t.mark(aao, await card(aao, '[UT-C] BSCS-only guide'));
        await t.mark(aao, await card(aao, '[UT-C] Nursing-only guide'));
        await t.shot(aao, 'action', 'Alumni Affairs\' full list: one new resource restricted to BS Computer Science, one to BS Nursing');
        const page = await t.go(await t.login('student'), '/learning-resources');
        if (await page.evaluate(() => document.body.innerText.includes('Nursing-only guide'))) throw new Error('student sees the nursing resource');
        await t.mark(page, await card(page, '[UT-C] BSCS-only guide'));
        await t.shot(page, 'result', 'Computer Science student Noah Cruz sees general resources and the BS Computer Science one, not the BS Nursing one');
        await t.go(aao, '/learning-resources');
        await removeGuides(aao, t);
    },
    async U127(t) {
        const page = await t.go(await t.login('student'), '/learning-resources');
        await t.mark(page, 'h1');
        await t.shot(page, 'action', 'The student\'s Guidance Resources page has no "+ New Resource" button; they open /learning-resources/create directly');
        await t.go(page, '/learning-resources/create');
        await t.mark(page, '403');
        await t.shot(page, 'result', 'The server refuses the create page with 403 Forbidden');
    },
    async U128(t) {
        const page = await t.go(await t.login('aao'), '/learning-resources');
        let c = await page.evaluate(() => document.body.innerText.includes('[UT-C] Docker Essentials'));
        if (!c) {
            await t.go(page, '/learning-resources/create');
            await fillResource(page, t, UT('Docker Essentials'), 'Everyone', 'Docker');
            await submit(page, t, 'Save Resource');
        }
        const sel = await card(page, '[UT-C] Docker Essentials');
        await t.mark(page, sel);
        await t.shot(page, 'action', 'Alumni Affairs clicks Delete on the "[UT-C] Docker Essentials" resource and confirms');
        await clickIn(page, sel, 'Delete');
        await confirm(page, 'Remove');
        if (await page.evaluate(() => document.body.innerText.includes('[UT-C] Docker Essentials'))) throw new Error('still listed');
        await t.mark(page, 'resource(s)');
        await t.shot(page, 'result', 'The resource is removed from the list (the count drops by one)');
    },

    // ── Announcements ──────────────────────────────────────────────────
    async U129(t) {
        const title = UT('Alumni Homecoming');
        const page = await t.go(await t.login('aao'), '/announcements/create');
        await t.fill(page, await byLabel(page, 'Title'), title);
        await t.fill(page, await byLabel(page, 'Message'), 'Join us next month at the main campus.');
        await choose(page, await byLabel(page, 'Audience'), 'Alumni');
        await choose(page, await byLabel(page, 'Status'), 'Publish now');
        await t.shot(page, 'action', 'Alumni Affairs publishes an announcement for the Alumni audience only');
        await submit(page, t, 'Save Announcement');
        const alumni = await t.login('alumni');
        await until(t, alumni, '/notifications', title);
        await t.mark(alumni, await card(alumni, title, 'li, .rounded-xl, div.border-b'));
        const student = await t.go(await t.login('student'), '/notifications');
        await pair(t, 'result', 'The alumnus is notified; the student, outside the audience, is not',
            [alumni, 'Alumnus Maria Reyes — Notifications'], [student, 'Student Noah Cruz — Notifications']);
    },
    async U130(t) {
        const title = UT('Draft Notice');
        const page = await t.go(await t.login('admin'), '/announcements/create');
        await t.fill(page, await byLabel(page, 'Title'), title);
        await t.fill(page, await byLabel(page, 'Message'), 'Not ready yet.');
        await choose(page, await byLabel(page, 'Status'), 'Save as draft');
        await t.shot(page, 'action', 'The admin saves an announcement for Everyone as a draft');
        await submit(page, t, 'Save Announcement');
        await t.mark(page, await card(page, title));
        await wait(15000); // give the queue worker time, so an absent notification means none was sent
        const alumni = await t.go(await t.login('alumni'), '/notifications');
        if (await alumni.evaluate((x) => document.body.innerText.includes(x), title)) throw new Error('draft notified');
        await pair(t, 'result', 'The draft is saved, and 15 s later no notification about it has reached anyone (e.g. the alumnus)',
            [page, 'Announcements — saved as draft'], [alumni, 'Alumnus Maria Reyes — Notifications']);
    },
    async U131(t) { await refused(t, 'alumni', 'alumnus Maria Reyes', '/announcements/create', 'the announcement form'); },
    async U132(t) {
        const page = await t.go(await t.login('admin'), '/announcements');
        const titles = await page.evaluate(() => [...document.querySelectorAll('h3')].map((h) => h.textContent).filter((x) => x.startsWith('[UT-C]')));
        if (!titles.length) throw new Error('run U129/U130 first');
        const sel = await card(page, titles[0]);
        await t.mark(page, sel);
        await t.shot(page, 'action', `The admin clicks Delete on "${titles[0]}" and confirms`);
        await clickIn(page, sel, 'Delete');
        await confirm(page, 'Delete');
        await t.mark(page, 'announcement(s)');
        await t.shot(page, 'result', 'The announcement is removed from the list');
        for (const x of titles.slice(1)) { await clickIn(page, await card(page, x), 'Delete'); await confirm(page, 'Delete'); }
    },

    // ── Events ─────────────────────────────────────────────────────────
    async U133(t) {
        const page = await t.go(await t.login('aao'), '/events');
        await t.click(page, 'Create event');
        await t.fill(page, 'input[placeholder="Title *"]', UT('Career Fair'));
        await t.fill(page, 'input[placeholder="Location"]', 'UCLM Gym');
        await setVal(page, 'input[type="datetime-local"]', '2026-12-15T09:00');
        await t.fill(page, 'input[placeholder="Capacity (optional)"]', '1');
        await t.shot(page, 'action', 'Alumni Affairs fills in a published event (capacity 1) and clicks Create');
        await submit(page, t, 'Create');
        await t.mark(page, await card(page, '[UT-C] Career Fair'));
        await t.shot(page, 'result', 'The event is created and shown on the Events board');
    },
    async U134(t) {
        await t.evidence('Tests.Feature.EventControllerTest::test_alumni_cannot_create_an_event');
    },
    async U135(t) {
        const alumni = await t.go(await t.login('alumni'), '/events');
        await clickIn(alumni, await card(alumni, '[UT-C] Career Fair'), "I'm going");
        const page = await t.go(await t.login('student'), '/events');
        const sel = await card(page, '[UT-C] Career Fair');
        await t.mark(page, sel);
        await t.shot(page, 'action', 'The event is full (1 / 1 going); the student clicks "I\'m going"');
        await clickIn(page, sel, "I'm going");
        await page.waitForFunction(() => document.body.innerText.includes('This event is at capacity.'), { timeout: 15000 });
        await t.mark(page, 'This event is at capacity.');
        await t.shot(page, 'result', 'The RSVP is refused; the page shows "This event is at capacity."');
        const aao = await t.go(await t.login('aao'), '/events');
        await clickIn(aao, await card(aao, '[UT-C] Career Fair'), 'Delete');
        await confirm(aao, 'Delete');
    },
    async U136(t) {
        await t.evidence('Tests.Feature.AccessControlHardeningTest::test_a_draft_event_cannot_collect_rsvps');
    },

    // ── Alumni Community ───────────────────────────────────────────────
    async U137(t) {
        const body = UT('Hello everyone! Glad to be back.');
        const page = await t.go(await t.login('alumni'), '/community');
        await t.fill(page, 'textarea', body);
        await submit(page, t, 'Post');
        const sel = await card(page, body);
        await t.fill(page, `${sel} input[placeholder="Write a comment…"]`, 'Nice to see this community active!');
        await t.mark(page, sel);
        await t.shot(page, 'action', 'The alumnus has posted an update and now replies to it with a comment');
        await clickIn(page, sel, 'Reply');
        await page.waitForNetworkIdle({ idleTime: 500, timeout: 8000 }).catch(() => {});
        await t.mark(page, await card(page, body));
        await t.shot(page, 'result', 'Both the post and the comment are published');
    },
    async U138(t) { await refused(t, 'student', 'student Noah Cruz', '/community', 'the Alumni Community'); },
    async U139(t) {
        const page = await t.go(await t.login('alumni'), '/community');
        const body = await page.evaluate(() => [...document.querySelectorAll('p')].map((p) => p.textContent).find((x) => x.startsWith('[UT-C] Hello everyone')));
        if (!body) throw new Error('run U137 first');
        const sel = await card(page, body);
        await t.mark(page, `${sel} button.text-xs`);
        await t.shot(page, 'action', 'Delete appears only on the alumnus\'s own post (not on other members\' posts); they click it and confirm');
        await clickIn(page, sel, 'Delete');
        await confirm(page, 'Remove');
        if (await page.evaluate((x) => document.body.innerText.includes(x), body)) throw new Error('still there');
        await t.shot(page, 'result', 'The own post is removed; other members\' posts remain');
    },
    async U140(t) {
        const body = UT('Selling cheap gadgets, DM me');
        const alumni = await t.go(await t.login('alumni'), '/community');
        await t.fill(alumni, 'textarea', body);
        await submit(alumni, t, 'Post');
        const a = await card(alumni, body);
        await t.fill(alumni, `${a} input[placeholder="Write a comment…"]`, '[UT-C] spam reply');
        await clickIn(alumni, a, 'Reply');
        await alumni.waitForNetworkIdle({ idleTime: 500, timeout: 8000 }).catch(() => {});
        const page = await t.go(await t.login('aao'), '/community');
        const sel = await card(page, body);
        await t.mark(page, sel);
        await t.shot(page, 'action', 'Alumni Affairs sees an alumnus\'s post and comment, each with its own remove control (Delete, ×)');
        await clickIn(page, sel, '×');
        await confirm(page, 'Remove');
        await clickIn(page, await card(page, body), 'Delete');
        await confirm(page, 'Remove');
        if (await page.evaluate((x) => document.body.innerText.includes(x), body)) throw new Error('still there');
        await t.shot(page, 'result', 'After removing the comment and then the post, both are gone from the community feed');
    },

    // ── Messaging ──────────────────────────────────────────────────────
    async U141(t) {
        const page = await t.go(await t.login('alumni'), '/messages');
        await choose(page, 'select', 'Grace Villanueva');
        await t.mark(page, 'select');
        await t.shot(page, 'action', 'The alumnus chooses SAO staff member Grace Villanueva under "New conversation with…" and clicks Start');
        await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }).catch(() => {}), t.click(page, 'Start', { exact: true })]);
        await wait(800);
        await t.fill(page, 'input[placeholder="Type a message…"]', '[UT-C] Hello, may I ask about my clearance?');
        await t.shot(page, 'result', 'A conversation with Grace Villanueva opens, ready for the first message');
        await clickInSend(page);
    },
    async U142(t) {
        await t.evidence('Tests.Feature.MessageControllerTest::test_graduate_cannot_message_a_partner_they_never_applied_to');
    },
    async U143(t) {
        await refused(t, 'student', 'student Noah Cruz', '/messages/1', 'conversation #1 (between the alumnus and Alumni Affairs)');
    },
    async U144(t) {
        const alumni = await t.go(await t.login('alumni'), '/messages');
        await t.click(alumni, 'Grace Villanueva');
        await t.fill(alumni, 'input[placeholder="Type a message…"]', '[UT-C] Following up on my question.');
        await clickInSend(alumni);
        const page = await t.go(await t.login('sao'), '/messages');
        await t.mark(page, await card(page, 'Maria Reyes', 'a, button, li'));
        await t.shot(page, 'action', 'SAO\'s inbox: the new message from Maria Reyes carries an unread dot; SAO opens it');
        await t.click(page, 'Maria Reyes');
        await page.waitForNetworkIdle({ idleTime: 500, timeout: 8000 }).catch(() => {});
        await t.go(page, '/messages');
        await t.mark(page, await card(page, 'Maria Reyes', 'a, button, li'));
        await t.shot(page, 'result', 'Once opened, the conversation no longer shows as unread');
    },

    // ── Global Search ──────────────────────────────────────────────────
    async U145(t) {
        const page = await t.go(await t.login('admin'), '/dashboard');
        const box = 'input[placeholder^="Search jobs, graduates, companies"]';
        await page.click(box);
        await t.mark(page, box);
        await t.shot(page, 'action', 'The admin clicks into the search bar');
        await page.type(box, 'a');
        await wait(1500);
        await t.shot(page, 'result', 'With only one character ("a") typed, no search runs and no results appear');
    },
    async U146(t) { await search(t, 'admin', 'The admin', 'Maria', 'The account Maria Reyes is found under Accounts'); },
    async U147(t) { await search(t, 'alumni', 'Alumnus Maria Reyes', 'Noah', 'No Accounts group is returned to a graduate'); },
    async U148(t) {
        const page = await t.go(await t.login('admin'), '/dashboard');
        const box = 'input[placeholder^="Search jobs, graduates, companies"]';
        await page.type(box, 'Noah');
        await t.mark(page, box);
        await t.shot(page, 'action', 'The admin types "Noah" and at once replaces it with "Maria", without pausing');
        await page.$eval(box, (el) => el.select());
        await page.type(box, 'Maria');
        await wait(2500);
        await t.shot(page, 'result', 'The results shown are for the final query "Maria", not the earlier "Noah"');
    },

    // ── Account Settings and Data Export ───────────────────────────────
    async U149(t) {
        const page = await t.go(await t.login('alumni'), '/settings');
        await tab(page, 'Privacy');
        await t.mark(page, 'a[href$="/account/export"]');
        await t.shot(page, 'action', 'In Settings › Privacy, the alumnus clicks Export');
        const file = await page.evaluate(async () => {
            const r = await fetch('/account/export', { credentials: 'same-origin' });
            return { name: r.headers.get('content-disposition'), type: r.headers.get('content-type'), body: await r.text() };
        });
        const json = JSON.stringify(JSON.parse(file.body), null, 2);
        const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
        const view = await t.guest();
        await view.setContent(`<html><body style="margin:0;background:#0f172a;font:13px/1.45 Consolas,monospace;color:#e2e8f0;padding:24px">`
            + `<div style="color:#94a3b8;margin-bottom:10px">Downloaded file — ${esc(file.name ?? '')} (${esc(file.type ?? '')})</div>`
            + `<pre style="margin:0;white-space:pre-wrap">${esc(json.slice(0, 2600))}\n…</pre></body></html>`);
        await t.shot(view, 'result', 'A JSON file of the user\'s own data is downloaded (opening lines shown)');
    },
    async U150(t) {
        await t.evidence('Tests.Feature.AccountDataExportControllerTest::test_export_does_not_include_another_users_data');
    },
    async U151(t) {
        const page = await t.go(await t.login('alumni'), '/settings');
        await tab(page, 'Notifications');
        const row = await card(page, 'Announcements', 'div.border-b');
        const before = await page.$eval(`${row} button`, (b) => b.getAttribute('aria-pressed'));
        await t.mark(page, `${row} button`);
        await t.shot(page, 'action', `The alumnus switches the Announcements notification ${before === 'true' ? 'off' : 'on'}`);
        await page.click(`${row} button`);
        await page.waitForNetworkIdle({ idleTime: 500, timeout: 8000 }).catch(() => {});
        await t.go(page, '/settings');
        await tab(page, 'Notifications');
        const row2 = await card(page, 'Announcements', 'div.border-b');
        const after = await page.$eval(`${row2} button`, (b) => b.getAttribute('aria-pressed'));
        if (after === before) throw new Error('preference did not save');
        await t.mark(page, row2);
        await t.shot(page, 'result', 'After reloading the page the new setting is still there: it was saved');
        await page.click(`${row2} button`); // restore the demo account's original preference
        await page.waitForNetworkIdle({ idleTime: 500, timeout: 8000 }).catch(() => {});
    },
    async U152(t) {
        const page = await t.go(await t.login('alumni'), '/settings');
        await tab(page, 'Password');
        await t.fill(page, 'input[autocomplete="current-password"]', 'wrong-password');
        await t.fill(page, await byLabel(page, 'New password'), 'new-password-123');
        await t.fill(page, await byLabel(page, 'Confirm new password'), 'new-password-123');
        await t.shot(page, 'action', 'A wrong current password is entered with a new password; the user clicks Update password');
        await submit(page, t, 'Update password');
        await t.mark(page, 'p.text-destructive');
        await t.shot(page, 'result', 'The change is refused with an error under Current password');
    },
};

/** Clicks a Settings tab (a button, so the sidebar link of the same name is not hit). */
async function tab(page, name) {
    const b = await page.evaluateHandle((n) => [...document.querySelectorAll('main button, button')].find((x) => x.textContent.trim() === n), name);
    await b.asElement().click();
    await wait(800);
}

/** Deletes every "[UT-C] …-only guide" resource on the manager's list. */
async function removeGuides(page, t) {
    for (;;) {
        const title = await page.evaluate(() => [...document.querySelectorAll('h3')].map((h) => h.textContent)
            .find((x) => x.startsWith('[UT-C]') && x.includes('-only guide')));
        if (!title) return;
        await clickIn(page, await card(page, title), 'Delete');
        await confirm(page, 'Remove');
        await t.go(page, '/learning-resources');
    }
}
