/** Unit-test screenshots, batch A: Registration through Skill Taxonomy (U6–U56). */
import { BASE, MAILPIT } from '../lib.mjs';

const stamp = Date.now().toString(36);
const settle = (ms = 800) => new Promise((r) => setTimeout(r, ms));
const submit = (page, t, label) => Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle0' }).catch(() => {}),
    t.click(page, label, { exact: true }),
]).then(() => settle());

/** Fill the registration form (does not submit). */
async function fillRegister(t, page, { first, last, role, email, consent = true, number = '900101', photo = process.env.SHOTS_ID, company = null }) {
    await t.go(page, '/register');
    await t.fill(page, '#first_name', first);
    await t.fill(page, '#last_name', last);
    await page.select('#role', role);
    if (role === 'student' || role === 'alumni') {
        const program = await page.$$eval('#program_id option', (os) => os.find((o) => /Information Technology/.test(o.textContent))?.value);
        await page.select('#program_id', program);
        await t.fill(page, '#graduation_year', '2027');
    }
    if (company) await t.fill(page, '#company_name', company);
    await t.fill(page, '#id_number', number);
    // A made-up card or permit; never a real person's document.
    await (await page.$('#photo')).uploadFile(photo);
    await t.fill(page, '#email', email);
    await t.fill(page, '#password', 'password-12345');
    await t.fill(page, '#password_confirmation', 'password-12345');
    if (consent) await page.$$eval('input[name="consent"]', (b) => b.forEach((x) => { if (!x.checked) x.click(); }));
}

/** Register a student account (self-service, active) and return its email. */
async function newStudent(t, tag) {
    const email = `ut-a-${tag}-${stamp}@example.com`;
    const page = await t.guest();
    await fillRegister(t, page, { first: '[UT-A]', last: 'Tester', role: 'student', email });
    await submit(page, t, 'Register');
    return email;
}

/** Newest email to an address whose subject contains the text, as {ID, Text, HTML}. */
async function mailTo(to, subject, tries = 20) {
    for (let i = 0; i < tries; i++) {
        const q = encodeURIComponent(`to:"${to}" subject:"${subject}"`);
        const msg = (await (await fetch(`${MAILPIT}/api/v1/search?query=${q}`)).json()).messages?.[0];
        if (msg) return (await fetch(`${MAILPIT}/api/v1/message/${msg.ID}`)).json();
        await settle(1500);
    }
    throw new Error(`no "${subject}" email to ${to}`);
}

/** A prop of the current Inertia page. */
const props = (page, key) => page.evaluate((k) => JSON.parse(document.getElementById('app').dataset.page).props[k], key);

/** The number shown under a stat card label. */
const statValue = (page, label) => page.evaluate((l) => [...document.querySelectorAll('p')].find((p) => p.textContent.trim() === l)?.nextElementSibling?.textContent.trim(), label);

/** Tick (or untick) the checkbox whose label text is exactly this. */
const tick = (page, label, on = true) => page.evaluate((l, v) => {
    const box = [...document.querySelectorAll('label')].find((x) => x.textContent.trim() === l)?.querySelector('input[type=checkbox]');
    if (!box) throw new Error(`no checkbox "${l}"`);
    if (box.checked !== v) box.click();
}, label, on);

/** Click the last visible button with exactly this text (the one in an open dialog). */
const clickLast = async (page, text) => {
    const btns = await page.$$('button');
    for (const b of btns.reverse()) {
        if (await b.evaluate((n, x) => n.textContent.trim().toLowerCase() === x.toLowerCase() && n.offsetParent !== null, text)) { await b.click(); await settle(1500); return; }
    }
    throw new Error(`no button "${text}"`);
};

/** First link in an email whose path contains the text, re-pointed at the local copy. */
const linkIn = (msg, part) => {
    const url = (msg.Text.match(/https?:\/\/[^\s)\]>]+/g) ?? []).find((u) => u.includes(part));
    if (!url) throw new Error(`no ${part} link in email`);
    const u = new URL(url);
    return BASE + u.pathname + u.search;
};

export default {
    async U6(t) {
        const email = `ut-a-student-${stamp}@example.com`;
        const page = await t.guest();
        await fillRegister(t, page, { first: 'Ana Marie', last: 'Reyes', role: 'student', email });
        await t.mark(page, '#photo');
        await t.shot(page, 'action', 'The form is completed as a Graduate Student with the ID number and a photo of the ID');
        await submit(page, t, 'Register');
        await page.waitForFunction(() => location.pathname !== '/verify-identity' && location.pathname !== '/register', { timeout: 120000 });
        await settle(1500);
        await t.shot(page, 'result', 'The ID is verified and the student is signed in, asked only to confirm the email address');
    },
    async U7(t) {
        const email = `ut-a-partner-${stamp}@example.com`;
        const page = await t.guest();
        await fillRegister(t, page, { first: 'Paolo', last: 'Mercado', role: 'industry_partner', email, number: 'BP-2026-00417', photo: process.env.SHOTS_PERMIT, company: 'Brightpath Sample Solutions' });
        await t.mark(page, '#company_name');
        await t.shot(page, 'action', 'The form is completed as an Industry Partner with the company name, permit number and permit photo');
        await submit(page, t, 'Register');
        await page.waitForFunction(() => location.pathname !== '/verify-identity' && location.pathname !== '/register', { timeout: 120000 });
        await settle(1500);
        await t.shot(page, 'result', 'The permit is verified and the partner is signed in, asked only to confirm the email address');
    },
    async U8(t) {
        const page = await t.guest();
        await fillRegister(t, page, { first: 'Ana Marie', last: 'Reyes', role: 'student', email: `ut-a-noconsent-${stamp}@example.com`, consent: false });
        await t.mark(page, 'label:has(input[name="consent"])');
        await t.shot(page, 'action', 'The form is completed but the privacy consent box is left unticked');
        await submit(page, t, 'Register');
        await t.mark(page, 'label:has(input[name="consent"]) + p');
        await t.shot(page, 'result', 'Registration is refused with an error under the consent box');
    },
    async U9(t) {
        const email = await newStudent(t, 'verify');
        const msg = await mailTo(email, 'Verify');
        const mail = await t.go(await t.guest(), `${MAILPIT}/view/${msg.ID}`);
        await t.shot(mail, 'action', 'The verification email received by the new user, with its "Verify Email Address" link');
        const page = await t.guest();
        await t.go(page, '/login');
        await page.type('#email', email);
        await page.type('#password', 'password-12345');
        await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.keyboard.press('Enter')]);
        await t.go(page, linkIn(msg, 'verify-email'));
        await t.shot(page, 'result', 'Opening the link marks the email as verified and the dashboard opens');
    },
    async U10(t) {
        const email = await newStudent(t, 'forgot');
        const page = await t.guest();
        await t.go(page, '/forgot-password');
        await t.fill(page, '#email', email);
        await t.shot(page, 'action', 'A registered email address is entered on the Forgot Password page');
        await submit(page, t, 'Email Password Reset Link');
        await t.mark(page, 'emailed');
        await t.shot(page, 'result', 'The page confirms that a reset link has been emailed');
    },
    async U11(t) {
        const email = await newStudent(t, 'reset');
        const req = await t.guest();
        await t.go(req, '/forgot-password');
        await t.fill(req, '#email', email);
        await submit(req, t, 'Email Password Reset Link');
        const msg = await mailTo(email, 'Reset');
        const page = await t.go(await t.guest(), linkIn(msg, 'reset-password'));
        await t.fill(page, '#email', email);
        await t.fill(page, '#password', 'new-password-678');
        await t.fill(page, 'input[name="password_confirmation"]', 'new-password-678'); // no id on this field
        await t.shot(page, 'action', 'The emailed reset link is opened and a new password is entered');
        await submit(page, t, 'Reset Password');
        await t.mark(page, 'reset');
        await t.shot(page, 'result', 'The password is changed and the user is sent to log in');
    },
    async U12(t) {
        const email = await newStudent(t, 'privacy');
        const req = await t.guest();
        await t.go(req, '/forgot-password');
        await t.fill(req, '#email', email);
        await submit(req, t, 'Email Password Reset Link');
        const msg = await mailTo(email, 'Reset');
        const mail = await t.go(await t.guest(), `${MAILPIT}/view/${msg.ID}`);
        await t.shot(mail, 'action', 'The password-reset email as received');
        const html = await t.go(await t.guest(), `${MAILPIT}/view/${msg.ID}.html`);
        await t.mark(html, '.subcopy');
        await t.shot(html, 'result', 'The link written out in the email carries only a token, not the email address');
    },
    async U13(t) {
        const page = await t.login('student');
        await t.go(page, '/confirm-password');
        await t.fill(page, '#password', 'not-my-password');
        await t.shot(page, 'action', 'A signed-in user is asked to confirm their password and types a wrong one');
        await submit(page, t, 'Confirm');
        await t.mark(page, '#password ~ p, #password + p');
        await t.shot(page, 'result', 'Confirmation is refused with an error under the password field');
    },
    async U14(t) {
        const page = await t.go(await t.login('aao'), '/reports');
        await t.mark(page, 'a[href$="/reports/employability"]');
        await t.shot(page, 'action', 'The Alumni Affairs Office opens the Employability Report from the Reports hub');
        await t.go(page, '/reports/employability');
        await t.shot(page, 'result', 'The Employability Report is displayed');
    },
    async U15(t) {
        const page = await t.go(await t.login('aao'), '/reports/employability');
        const all = await props(page, 'totalGraduates');
        const ccs = await page.$eval('select', (s) => [...s.options].find((o) => /Computer Studies/.test(o.text))?.value);
        await t.mark(page, 'select');
        await t.shot(page, 'action', `The report for all colleges (${all} graduates); the college filter is about to be set`);
        await Promise.all([page.waitForResponse((r) => r.url().includes('college_id=')), page.select('select', ccs)]);
        await settle(1500);
        const one = await statValue(page, 'Total Graduates'); // data-page is not refreshed by client-side visits
        await t.mark(page, 'select');
        await t.mark(page, 'Total Graduates');
        await t.shot(page, 'result', `Filtered to the College of Computer Studies, the totals drop to that college's ${one} graduates`);
    },
    async U16(t) {
        const page = await t.go(await t.login('aao'), '/reports/employability');
        await t.mark(page, 'a[href*="/reports/employability/export"]');
        await t.shot(page, 'action', 'The user clicks "Export CSV" on the Employability Report');
        const href = await page.$eval('a[href*="/reports/employability/export"]', (a) => a.href);
        // The browser would save the file; fetch the same link to show what the server sent back.
        const file = await page.evaluate(async (u) => {
            const r = await fetch(u, { credentials: 'same-origin' });
            return { type: r.headers.get('content-type'), name: r.headers.get('content-disposition'), body: await r.text() };
        }, href);
        if (!file.type?.includes('csv')) throw new Error(`export returned ${file.type}`);
        const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;');
        const view = await t.guest();
        await view.setContent(`<html><body style="margin:0;background:#f8fafc;font:14px/1.5 Consolas,monospace;padding:28px;color:#0f172a">`
            + `<div style="font:15px sans-serif;margin-bottom:6px"><b>Downloaded file</b> — ${esc(file.name)}</div>`
            + `<div style="font:13px sans-serif;color:#475569;margin-bottom:14px">Content-Type: ${esc(file.type)}</div>`
            + `<pre style="background:#fff;border:1px solid #cbd5e1;padding:14px;white-space:pre-wrap">${esc(file.body.slice(0, 2500))}</pre></body></html>`);
        await t.shot(view, 'result', 'The CSV file the export link returns, shown as text (the export log row has no screen; the automated test checks it)');
    },
    async U17(t) {
        const aao = await t.go(await t.login('aao'), '/reports/employability');
        const everyone = await props(aao, 'totalGraduates');
        const page = await t.go(await t.login('depthead'), '/reports');
        await t.mark(page, 'a[href$="/reports/program-outcomes"]');
        await t.shot(page, 'action', 'The College of Computer Studies department head opens Program Outcomes');
        await t.go(page, '/reports/program-outcomes');
        const mine = await props(page, 'totalGraduates');
        await t.mark(page, 'Total Graduates');
        await t.shot(page, 'result', `Program Outcomes counts only the head's own college: ${mine} graduates, against ${everyone} institution-wide`);
    },
    async U18(t) {
        const page = await t.go(await t.login('admin'), '/dashboard');
        await t.mark(page, 'a[href$="/admin/users"]');
        await t.shot(page, 'action', 'The administrator chooses User Management in the menu');
        await t.go(page, '/admin/users');
        await t.shot(page, 'result', 'The User Management page lists the accounts');
    },
    async U19(t) {
        const email = await newStudent(t, 'roles');
        const page = await t.go(await t.login('admin'), `/admin/users?search=${encodeURIComponent(email)}`);
        await t.click(page, 'Edit', { exact: true });
        await page.select('select', 'suspended');
        await tick(page, 'Alumni');
        await t.mark(page, 'form');
        await t.shot(page, 'action', 'A test account is edited: status set to Suspended and the Alumni role added');
        await submit(page, t, 'Save Changes');
        await t.go(page, `/admin/users?search=${encodeURIComponent(email)}`);
        await t.mark(page, 'tbody tr');
        await t.shot(page, 'result', 'The account now shows the Suspended status and both roles');
    },
    async U20(t) {
        const email = await newStudent(t, 'delete');
        const page = await t.go(await t.login('admin'), `/admin/users?search=${encodeURIComponent(email)}`);
        await t.click(page, 'Delete', { exact: true });
        await t.shot(page, 'action', 'The administrator deletes a test account and is asked to confirm');
        await clickLast(page, 'Delete');
        await t.go(page, `/admin/users?search=${encodeURIComponent(email)}`);
        await t.mark(page, 'No users found');
        await t.shot(page, 'result', 'After confirming, a search for the account finds nothing: it has been removed');
    },
    async U21(t) {
        const admin = await t.go(await t.login('admin'), '/admin/users?search=alumni%40gradconnect.edu.ph');
        const path = await admin.$eval('tbody a[href*="/edit"]', (x) => new URL(x.href).pathname);
        const page = await t.go(await t.login('student'), '/dashboard');
        await t.shot(page, 'action', 'A graduate student (not an administrator) is signed in');
        await t.go(page, path);
        await t.shot(page, 'result', `Opening another account's edit page (${path}) directly is refused with 403 Forbidden`);
    },
    async U22(t) {
        const name = `ut_a_reviewer_${stamp}`;
        const page = await t.login('admin');
        await page.setViewport({ width: 1700, height: 750 }); // room for every role column
        await t.go(page, '/admin/roles');
        await t.fill(page, 'input[placeholder^="role_name"]', name);
        await t.mark(page, 'form');
        await t.shot(page, 'action', `A new role "${name}" is typed into Create New Role`);
        await submit(page, t, 'Create Role');
        await t.mark(page, 'Role created');
        await page.evaluate((n) => [...document.querySelectorAll('th span')].find((s) => s.textContent === n)?.closest('th')?.style.setProperty('outline', '3px solid #e11d48') ?? window.scrollTo(0, 0), name.replace(/_/g, ' '));
        await t.shot(page, 'result', 'The role is created and gets its own column in the permission matrix');
        await deleteRole(t, page, name);
    },
    async U23(t) {
        const name = `ut_a_editor_${stamp}`;
        const page = await t.login('admin');
        await page.setViewport({ width: 1700, height: 750 }); // room for every role column
        await t.go(page, '/admin/roles');
        await t.fill(page, 'input[placeholder^="role_name"]', name);
        await submit(page, t, 'Create Role');
        const cell = await page.$(`button[title^="Grant "][title$=" from ${name}"]`);
        const perm = await cell.evaluate((b) => b.title.replace(/^Grant (.*) from .*$/, '$1'));
        await cell.evaluate((b) => { b.scrollIntoView({ block: 'center' }); b.style.outline = '3px solid #e11d48'; b.style.outlineOffset = '3px'; });
        await t.shot(page, 'action', `The empty cell for "${perm}" in the ${name} column is clicked`);
        await cell.click();
        await page.waitForSelector(`button[title="Remove ${perm} from ${name}"]`, { timeout: 30000 });
        await settle();
        await page.$eval(`button[title="Remove ${perm} from ${name}"]`, (b) => { b.scrollIntoView({ block: 'center' }); b.style.outline = '3px solid #e11d48'; b.style.outlineOffset = '3px'; });
        await t.shot(page, 'result', `The permission is granted: the cell is ticked after the save`);
        await deleteRole(t, page, name);
    },
    async U24(t) {
        const page = await t.go(await t.login('admin'), '/admin/roles');
        const id = await page.evaluate(() => JSON.parse(document.getElementById('app').dataset.page).props.roles.find((r) => r.name === 'alumni').id);
        await page.evaluate(() => [...document.querySelectorAll('th span')].find((s) => s.textContent === 'alumni')?.closest('th')?.style.setProperty('outline', '3px solid #e11d48'));
        await t.shot(page, 'action', 'The built-in "alumni" role has no delete control; a delete request for it is sent directly');
        // The page offers no button, so send the same request the button would.
        // redirect: 'manual' so the flash message is left for the next page view.
        await page.evaluate((rid) => fetch(`/admin/roles/${rid}`, {
            method: 'POST', redirect: 'manual', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-XSRF-TOKEN': decodeURIComponent(document.cookie.match(/XSRF-TOKEN=([^;]+)/)[1]) },
            body: '_method=DELETE',
        }).then(() => null), id);
        await t.go(page, '/admin/roles');
        await t.mark(page, 'protected');
        await t.shot(page, 'result', 'Deletion is refused: "The alumni role is protected and cannot be deleted", and the role remains');
    },
    async U25(t) {
        const page = await t.go(await t.login('aao'), '/dashboard');
        await t.shot(page, 'action', 'The Alumni Affairs Office (not an administrator) is signed in; Roles & Permissions is not in its menu');
        await t.go(page, '/admin/roles');
        await t.shot(page, 'result', 'Opening /admin/roles directly is refused with 403 Forbidden');
    },
    async U26(t) {
        const page = await t.go(await t.login('admin'), '/dashboard');
        await t.mark(page, 'a[href$="/admin/colleges"]');
        await t.shot(page, 'action', 'The administrator chooses Colleges & Programs in the menu');
        await t.go(page, '/admin/colleges');
        await page.evaluate(() => window.scrollTo(0, 230));
        await settle(300);
        await t.shot(page, 'result', 'Each college is listed as a card with its programs beneath it');
    },
    async U27(t) {
        const page = await t.go(await t.login('admin'), '/admin/colleges');
        await addCollege(t, page, ' xel ', '  [UT-A]   Test    College ');
        await t.mark(page, 'form:has(input[aria-label="New college code"])');
        await t.shot(page, 'action', 'A college is added with the code " xel " and extra spaces in its name');
        await t.click(page, 'Add college');
        await settle(1500);
        await t.go(page, '/admin/audit-logs?search=XEL');
        await t.mark(page, 'tbody tr');
        await t.shot(page, 'result', 'The audit log records the new college as "[UT-A] Test College" (XEL): code upper-cased, spaces tidied');
        await removeDept(t, page, '[UT-A] Test College');
    },
    async U28(t) {
        await t.evidence('Tests.Feature.Admin.DepartmentControllerTest::test_a_program_must_belong_to_a_college');
    },
    async U29(t) {
        const page = await t.login('admin');
        // Leftovers of an earlier run of this case (only rows this spec names).
        for (const left of await t.go(page, '/admin/colleges').then((p) => p.$$eval('button[aria-label^="Delete [UT-A]"]', (b) => b.map((x) => x.getAttribute('aria-label').slice(7))))) {
            await removeDept(t, page, left);
        }
        await t.go(page, '/admin/colleges');
        await addCollege(t, page, 'UTA-REN', '[UT-A] Old College Name');
        await t.click(page, 'Add college');
        await settle(1500);
        const name = `${collegeCard('UTA-REN')} > div input[aria-label="Name"]`;
        await replaceText(page, name, '[UT-A] Renamed College'); // t.fill only deletes the last character of a filled field
        await t.mark(page, collegeCard('UTA-REN') + ' > div > form');
        await t.shot(page, 'action', 'The college "[UT-A] Old College Name" is renamed in place before pressing Save');
        await page.click(`${collegeCard('UTA-REN')} > div button[type="submit"]`);
        await settle(1500);
        await t.go(page, '/admin/colleges');
        await t.mark(page, collegeCard('UTA-REN') + ' > div > form');
        await t.shot(page, 'result', 'After reloading the page the college shows its new name');
        await removeDept(t, page, '[UT-A] Renamed College');
    },
    async U30(t) {
        const page = await t.go(await t.login('admin'), '/admin/colleges');
        await addCollege(t, page, 'UTA-FULL', '[UT-A] College With Program');
        await t.click(page, 'Add college');
        await settle(1500);
        const card = collegeCard('UTA-FULL');
        await t.fill(page, `${card} input[aria-label="New program code"]`, 'UTA-P1');
        await t.fill(page, `${card} input[aria-label="New program name"]`, '[UT-A] BS Example');
        await page.click(`${card} form:has(input[aria-label="New program code"]) button[type="submit"]`);
        await settle(1500);
        await page.click('button[aria-label="Delete [UT-A] College With Program"]');
        await settle();
        await t.shot(page, 'action', 'The administrator deletes a college that still has a program; the dialog warns it is in use');
        await clickLast(page, 'Delete');
        await t.mark(page, 'Cannot delete');
        await t.shot(page, 'result', 'The delete is refused with a message naming the program still attached');
        await removeDept(t, page, '[UT-A] BS Example');
        await removeDept(t, page, '[UT-A] College With Program');
    },
    async U31(t) {
        const page = await t.go(await t.login('admin'), '/admin/colleges');
        await addCollege(t, page, 'UTA-EMP', '[UT-A] Holding College');
        await t.click(page, 'Add college');
        await settle(1500);
        const card = collegeCard('UTA-EMP');
        await t.fill(page, `${card} input[aria-label="New program code"]`, 'UTA-P2');
        await t.fill(page, `${card} input[aria-label="New program name"]`, '[UT-A] Empty Program');
        await page.click(`${card} form:has(input[aria-label="New program code"]) button[type="submit"]`);
        await settle(1500);
        await page.click('button[aria-label="Delete [UT-A] Empty Program"]');
        await settle();
        await t.shot(page, 'action', 'The administrator deletes a program with nothing attached ("This cannot be undone")');
        await clickLast(page, 'Delete');
        await t.go(page, '/admin/colleges');
        await t.mark(page, card);
        await t.shot(page, 'result', 'The program is gone: its college now shows "No programs yet"');
        await removeDept(t, page, '[UT-A] Holding College');
    },
    async U32(t) {
        const page = await t.go(await t.login('student'), '/dashboard');
        await t.shot(page, 'action', 'A graduate student is signed in; Colleges & Programs is not in their menu');
        await t.go(page, '/admin/colleges');
        await t.shot(page, 'result', 'Opening /admin/colleges directly is refused with 403 Forbidden');
    },
    async U33(t) {
        const page = await t.go(await t.login('admin'), '/dashboard');
        await t.mark(page, 'a[href$="/admin/jobs"]');
        await t.shot(page, 'action', 'The administrator chooses Job Management in the menu');
        await t.go(page, '/admin/jobs');
        await page.evaluate(() => document.querySelector('table')?.scrollIntoView({ block: 'start' }));
        await settle(300);
        await t.mark(page, 'th:nth-child(2)');
        await t.shot(page, 'result', 'Postings from every partner company are listed together');
    },
    async U34(t) {
        const title = await newPosting(t, 'Close and Reopen');
        const page = await t.go(await t.login('admin'), `/admin/jobs?search=${encodeURIComponent(title)}`);
        await t.mark(page, 'tbody tr');
        await t.shot(page, 'action', 'The administrator clicks "Close" on an open posting');
        await t.click(page, 'Close', { exact: true });
        await settle(1200);
        await t.mark(page, 'tbody tr');
        await t.shot(page, 'result', 'The posting\'s status changes to closed and the action now offers Reopen');
        await t.click(page, 'Reopen', { exact: true });
        await settle(1200);
        const back = await page.$eval('tbody tr', (r) => r.innerText);
        if (!/\bopen\b/i.test(back)) throw new Error('reopen did not change the status back');
        await removePosting(t, page, title);
    },
    async U35(t) {
        const title = await newPosting(t, 'Remove Me');
        const page = await t.go(await t.login('admin'), `/admin/jobs?search=${encodeURIComponent(title)}`);
        await t.click(page, 'Remove', { exact: true });
        await t.shot(page, 'action', 'The administrator removes a posting and is asked to confirm');
        await clickLast(page, 'Remove');
        await t.mark(page, 'Job posting removed');
        await t.shot(page, 'result', 'The posting is deleted: "Job posting removed." and it no longer appears in the list');
    },
    async U36(t) {
        const page = await t.go(await t.login('partner'), '/postings');
        await t.shot(page, 'action', 'An industry partner, signed in, has its own postings');
        await t.go(page, '/admin/jobs');
        await t.shot(page, 'result', 'Opening the moderation page /admin/jobs is refused with 403 Forbidden');
    },
    async U37(t) {
        const page = await t.go(await t.login('sao'), '/dashboard');
        await t.click(page, (await props(page, 'auth')).user.first_name);
        await t.mark(page, 'Sign Out');
        await t.shot(page, 'action', 'The Student Affairs Office user, just signed in, signs out');
        await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), t.click(page, 'Sign Out')]);
        const admin = await t.go(await t.login('admin'), '/admin/audit-logs?search=sao%40gradconnect.edu.ph');
        await t.mark(admin, 'tbody tr:nth-child(1)');
        for (const n of [2, 3, 4]) await t.mark(admin, `tbody tr:nth-child(${n})`);
        await admin.evaluate(() => window.scrollTo(0, 0));
        await t.shot(admin, 'result', 'The audit log, searched for that account, shows the logout and the login (each written twice: a duplicate-listener bug)');
    },
    async U38(t) {
        const page = await t.guest();
        await t.go(page, '/login');
        await page.type('#email', 'alumni@gradconnect.edu.ph');
        await page.type('#password', 'wrong-password');
        await t.shot(page, 'action', 'A sign-in is attempted for the alumni account with a wrong password');
        await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.keyboard.press('Enter')]);
        const admin = await t.go(await t.login('admin'), '/admin/audit-logs?search=alumni%40gradconnect.edu.ph&action=login_failed');
        await t.mark(admin, 'tbody tr:nth-child(1)');
        await t.mark(admin, 'tbody tr:nth-child(2)');
        await admin.evaluate(() => window.scrollTo(0, 0));
        await t.shot(admin, 'result', 'Filtered to that account and login_failed, the audit log lists the attempt (written twice: a duplicate-listener bug)');
    },
    async U39(t) {
        const page = await t.go(await t.login('admin'), '/admin/audit-logs');
        await t.fill(page, 'input[placeholder^="Search by actor"]', 'department');
        await t.mark(page, 'form:has(input[placeholder^="Search by actor"])');
        await t.shot(page, 'action', 'The administrator searches the audit log for "department"');
        await page.keyboard.press('Enter');
        await page.waitForResponse((r) => r.url().includes('search=department')).catch(() => {});
        await settle(1500);
        await t.mark(page, 'form:has(input[placeholder^="Search by actor"])');
        await t.shot(page, 'result', 'Only entries matching "department" are listed');
    },
    async U40(t) {
        const page = await t.go(await t.login('alumni'), '/dashboard');
        await t.shot(page, 'action', 'An alumnus (not an administrator) is signed in');
        await t.go(page, '/admin/audit-logs');
        await t.shot(page, 'result', 'Opening /admin/audit-logs directly is refused with 403 Forbidden');
    },
    async U41(t) {
        // The Docker copy cannot create backups (its pg_dump 15 refuses the Postgres 16 server),
        // so with no file to list the case falls back to its test.
        const page = await t.go(await t.login('admin'), '/admin/backups');
        if (!(await page.$('a[href*="/download"]'))) return t.evidence('Tests.Feature.Admin.BackupControllerTest::test_index_lists_existing_backup_files');
        await t.go(page, '/dashboard');
        await t.mark(page, 'a[href$="/admin/backups"]');
        await t.shot(page, 'action', 'The administrator chooses Data & Backups in the menu');
        await t.go(page, '/admin/backups');
        await t.mark(page, 'table');
        await t.shot(page, 'result', 'The existing backup files are listed with their size, date and a Download link');
    },
    async U42(t) {
        const page = await t.go(await t.login('admin'), '/admin/backups');
        const link = await page.$('a[href*="/download"]');
        if (!link) return t.evidence('Tests.Feature.Admin.BackupControllerTest::test_admin_can_download_a_backup'); // see U41
        await link.evaluate((a) => { a.scrollIntoView({ block: 'center' }); a.style.outline = '3px solid #e11d48'; a.style.outlineOffset = '3px'; });
        await t.shot(page, 'action', 'The administrator clicks Download on a backup file');
        const href = await link.evaluate((a) => a.href);
        // Headers only: the dump itself holds account data and is not shown.
        const file = await page.evaluate(async (u) => {
            const r = await fetch(u, { credentials: 'same-origin' });
            const size = (await r.arrayBuffer()).byteLength;
            return { status: r.status, type: r.headers.get('content-type'), name: r.headers.get('content-disposition'), size };
        }, href);
        if (file.status !== 200) throw new Error(`download returned ${file.status}`);
        const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;');
        const view = await t.guest();
        await view.setContent(`<html><body style="margin:0;background:#f8fafc;font:15px/1.7 sans-serif;padding:36px;color:#0f172a">`
            + `<div style="font-size:17px;font-weight:600;margin-bottom:12px">Response to the Download link</div>`
            + `<table style="border-collapse:collapse;font-family:Consolas,monospace;font-size:14px">`
            + [['Status', `${file.status} OK`], ['Content-Type', file.type], ['Content-Disposition', file.name], ['Bytes received', file.size.toLocaleString()]]
                .map(([k, v]) => `<tr><td style="padding:6px 18px 6px 0;color:#475569">${k}</td><td>${esc(v)}</td></tr>`).join('')
            + `</table><p style="color:#64748b;font-size:13px;margin-top:18px">The file's contents (a database dump) are not reproduced here.</p></body></html>`);
        await t.shot(view, 'result', 'The server sends the backup as a file attachment (headers of the response shown; contents withheld)');
    },
    async U43(t) {
        const page = await t.go(await t.login('admin'), '/admin/backups');
        await t.shot(page, 'action', 'The administrator is on Data & Backups; a download is requested for "../../.env" instead of a backup');
        await t.go(page, '/admin/backups/..%2F..%2F.env/download');
        await t.shot(page, 'result', 'The request for a file outside the backups folder is refused (404 Not Found)');
    },
    async U44(t) {
        // Backups now succeed in this copy (PostgreSQL 16 client), so a failing
        // backup tool can only be shown through the test that simulates one.
        await t.evidence('Tests.Feature.Admin.BackupControllerTest::test_store_logs_a_failure_when_the_backup_command_fails');
    },
    async U45(t) {
        const page = await t.go(await t.login('admin'), '/dashboard');
        await t.mark(page, 'a[href$="/admin/platform-status"]');
        await t.shot(page, 'action', 'The administrator chooses Platform Status in the menu');
        await t.go(page, '/admin/platform-status');
        await t.mark(page, 'Queued Jobs');
        await t.mark(page, 'Failed Jobs');
        await page.evaluate(() => window.scrollTo(0, 0));
        await t.shot(page, 'result', 'Platform Status shows the queued-job and failed-job counts');
    },
    async U46(t) {
        const page = await t.go(await t.login('admin'), '/admin/platform-status');
        await t.shot(page, 'action', 'The administrator opens Platform Status');
        await t.mark(page, 'Embedding Success');
        await t.mark(page, 'AI Scoring Success');
        await page.evaluate(() => window.scrollTo(0, 0));
        await t.shot(page, 'result', 'The embedding and AI-scoring success rates are shown as percentages');
    },
    async U47(t) {
        await t.evidence('Tests.Feature.Admin.PlatformStatusControllerTest::test_a_backlog_with_no_consumer_is_reported_as_stalled');
    },
    async U48(t) {
        const page = await t.go(await t.login('partner'), '/dashboard');
        await t.shot(page, 'action', 'An industry partner (not an administrator) is signed in');
        await t.go(page, '/admin/platform-status');
        await t.shot(page, 'result', 'Opening /admin/platform-status directly is refused with 403 Forbidden');
    },
    async U49(t) {
        // Settings are shared by everyone on this copy: change only the support email, then put it back.
        const page = await t.go(await t.login('admin'), '/admin/settings');
        const email = 'input[type="email"]';
        const original = await page.$eval(email, (i) => i.value);
        await replaceText(page, email, 'ut-a-support@example.com');
        await t.mark(page, email);
        await t.shot(page, 'action', 'The support email is changed and Save Settings is clicked');
        try {
            await t.click(page, 'Save Settings');
            await page.waitForFunction(() => document.body.innerText.includes('Saved.'), { timeout: 30000 });
            await t.go(page, '/admin/settings');
            await t.mark(page, email);
            await t.shot(page, 'result', 'After reloading, the page shows the saved value');
        } finally {
            await t.go(page, '/admin/settings');
            await replaceText(page, email, original);
            await t.click(page, 'Save Settings');
            await page.waitForFunction(() => document.body.innerText.includes('Saved.'), { timeout: 30000 });
        }
    },
    async U50(t) {
        // "a..b@" passes the browser's own email check but not the server's RFC check,
        // so the request reaches the server and its error is shown.
        const page = await t.go(await t.login('admin'), '/admin/settings');
        const email = 'input[type="email"]';
        await replaceText(page, email, 'ut-a..support@example.com');
        await t.mark(page, email);
        await t.shot(page, 'action', 'An invalid support email ("ut-a..support@example.com") is entered and saved');
        await t.click(page, 'Save Settings');
        await page.waitForSelector(`${email} + p`, { timeout: 30000 });
        await t.mark(page, `${email} + p`);
        await t.shot(page, 'result', 'The value is rejected with an error under the field (nothing is saved)');
    },
    async U51(t) {
        await t.evidence('Tests.Feature.Admin.SystemSettingControllerTest::test_fit_score_threshold_must_be_between_0_and_100');
    },
    async U52(t) {
        const page = await t.go(await t.login('aao'), '/dashboard');
        await t.shot(page, 'action', 'The Alumni Affairs Office (not an administrator) is signed in');
        await t.go(page, '/admin/settings');
        await t.shot(page, 'result', 'Opening /admin/settings directly is refused with 403 Forbidden');
    },
    async U53(t) {
        const alias = '[UT-A] Py3';
        const page = await t.go(await t.login('admin'), '/skill-taxonomy?search=Python');
        const row = await skillRow(page, 'Python');
        await page.type(`${row} input[placeholder^="Add alias"]`, alias);
        await t.mark(page, row);
        await t.shot(page, 'action', `The alias "${alias}" is typed against the skill Python`);
        await page.click(`${row} form button[type="submit"]`);
        await page.waitForFunction((a) => document.body.innerText.includes(a), { timeout: 30000 }, alias);
        await settle();
        await t.mark(page, row);
        await t.shot(page, 'result', 'The alias is saved and listed under Python\'s aliases');
        // Cleanup: remove the alias again.
        const x = await page.evaluateHandle((a) => [...document.querySelectorAll('span')].find((s) => s.firstChild?.textContent?.trim() === a)?.querySelector('button'), alias);
        if (x.asElement()) { await x.asElement().click(); await settle(); await clickLast(page, 'Remove'); }
    },
    async U54(t) {
        const page = await t.go(await t.login('admin'), '/skill-taxonomy?search=Python');
        const row = await skillRow(page, 'Python');
        await page.type(`${row} input[placeholder^="Add alias"]`, 'JavaScript');
        await t.mark(page, row);
        await t.shot(page, 'action', 'The alias "JavaScript" — already a skill of its own — is typed against Python');
        await page.click(`${row} form button[type="submit"]`);
        await page.waitForSelector(`${row} form p`, { timeout: 30000 });
        await t.mark(page, row);
        await t.shot(page, 'result', 'The alias is rejected: Python\'s aliases are unchanged and an error is shown');
    },
    async U55(t) {
        const page = await t.go(await t.login('aao'), '/skill-taxonomy?search=Git');
        const row = await skillRow(page, 'Git');
        await page.type(`${row} input[placeholder^="Add alias"]`, 'MySQL');
        await t.mark(page, `${row} form`);
        await t.shot(page, 'action', 'The Alumni Affairs Office submits "MySQL" as an alias of Git');
        await page.click(`${row} form button[type="submit"]`);
        await page.waitForSelector(`${row} form p`, { timeout: 30000 });
        await t.mark(page, `${row} form p`);
        await t.shot(page, 'result', 'The server\'s reason, "That name is already a skill in its own right.", appears under the field');
    },
    async U56(t) {
        const page = await t.go(await t.login('alumni'), '/dashboard');
        await t.shot(page, 'action', 'An alumnus is signed in; Skill Taxonomy is not in their menu');
        await t.go(page, '/skill-taxonomy');
        await t.shot(page, 'result', 'Opening /skill-taxonomy directly is refused with 403 Forbidden');
    },
};

/** Skill Taxonomy: tag the table row of the skill with exactly this name and return its selector. */
async function skillRow(page, name) {
    const ok = await page.evaluate((n) => {
        const tr = [...document.querySelectorAll('tbody tr')].find((r) => r.cells[0]?.textContent.trim() === n);
        if (tr) tr.dataset.ut = 'row';
        return !!tr;
    }, name);
    if (!ok) throw new Error(`no skill row "${name}"`);
    return 'tr[data-ut="row"]';
}

/** Clear a field that already has text and type a new value (t.fill's triple-click does not select it). */
async function replaceText(page, selector, value) {
    await page.click(selector);
    await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
    await page.keyboard.press('Backspace');
    await page.type(selector, value);
}

/** Colleges page: add a college through the top form. */
async function addCollege(t, page, code, name) {
    await t.fill(page, 'input[aria-label="New college code"]', code);
    await t.fill(page, 'input[aria-label="New college name"]', name);
}

/** Colleges page: the card (college row + its programs) whose college code is this. */
const collegeCard = (code) => `div.rounded-xl:has(> div > form input[aria-label="Code"][value="${code}"])`;

/** Remove a college or program by name through the dialog (cleanup). */
async function removeDept(t, page, name) {
    await t.go(page, '/admin/colleges');
    const btn = await page.$(`button[aria-label="Delete ${name}"]`);
    if (!btn) return;
    await btn.click();
    await settle();
    await clickLast(page, 'Delete');
}

/** Delete a role this spec created (cleanup after the shots). */
async function deleteRole(t, page, name) {
    await t.go(page, '/admin/roles');
    const btn = await page.evaluateHandle((n) => [...document.querySelectorAll('th')].find((th) => th.querySelector('span')?.textContent === n.replace(/_/g, ' '))?.querySelector('button'), name);
    if (!btn.asElement()) return;
    await btn.asElement().click();
    await settle();
    await clickLast(page, 'Delete');
}

/** Publish an open posting as the demo partner and return its title. */
async function newPosting(t, what) {
    const title = `[UT-A] ${what} ${stamp}`;
    const page = await t.go(await t.login('partner'), '/postings/create');
    await t.fill(page, 'input[placeholder^="Start typing"]', title);
    await page.type('textarea', 'A test posting for the unit-test screenshots.');
    await submit(page, t, 'Publish Posting');
    return title;
}

/** Remove a posting this spec created (cleanup). */
async function removePosting(t, page, title) {
    await t.go(page, `/admin/jobs?search=${encodeURIComponent(title)}`);
    if (!(await page.$('tbody tr button'))) return;
    await t.click(page, 'Remove', { exact: true });
    await clickLast(page, 'Remove');
}
