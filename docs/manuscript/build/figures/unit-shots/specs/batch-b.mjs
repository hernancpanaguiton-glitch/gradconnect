/** Unit-test screenshots U57–U106 (U71 lives in login.mjs). */
const stamp = Date.now().toString(36);

/** Choose an option in the <select> that sits under the given field label. */
async function pick(page, label, option) {
    const tag = `ut-${Math.random().toString(36).slice(2)}`;
    const ok = await page.evaluate((label, tag) => {
        const lab = [...document.querySelectorAll('label')].find((l) => l.textContent.trim() === label);
        const sel = lab?.parentElement.querySelector('select');
        if (sel) sel.dataset.ut = tag;
        return Boolean(sel);
    }, label, tag);
    if (!ok) throw new Error(`no select labelled "${label}"`);
    const value = await page.$eval(`[data-ut="${tag}"]`, (s, o) => [...s.options].find((x) => x.textContent.trim() === o || x.value === o)?.value, option);
    if (value === undefined) throw new Error(`no option "${option}" under "${label}"`);
    await page.select(`[data-ut="${tag}"]`, value);
}

/** The input/textarea under the given field label, as a selector. */
async function field(page, label, kind = 'input, textarea') {
    const tag = `ut-${Math.random().toString(36).slice(2)}`;
    const ok = await page.evaluate((label, tag, kind) => {
        const lab = [...document.querySelectorAll('label')].find((l) => l.textContent.trim() === label);
        const el = lab?.parentElement.querySelector(kind);
        if (el) el.dataset.ut = tag;
        return Boolean(el);
    }, label, tag, kind);
    if (!ok) throw new Error(`no field labelled "${label}"`);
    return `[data-ut="${tag}"]`;
}

/** Replace a field's text (select-all + type; t.fill's triple-click does not clear number inputs). */
async function retype(page, selector, value) {
    await page.click(selector);
    await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
    await page.keyboard.press('Backspace');
    await page.type(selector, String(value));
}

const settle = (ms = 800) => new Promise((r) => setTimeout(r, ms));
const props = (page) => page.evaluate(() => JSON.parse(document.getElementById('app').dataset.page).props);

const FILES = 'C:/Users/Carlie/AppData/Local/Temp/claude/dc9407987b082e54/498335bf-a6aa-4d13-8d27-d155ebcd9826/scratchpad/b';
const MAILPIT = 'http://127.0.0.1:8125';
const GRAD = 'ut-b-grad@example.com';

/** Click the last visible button with exactly this text (the confirm dialog's, not the row's). */
async function confirm(page, label) {
    await page.evaluate((l) => {
        const b = [...document.querySelectorAll('button')].filter((n) => n.offsetParent !== null && n.textContent.trim() === l).pop();
        if (!b) throw new Error(`no "${l}" button`);
        b.click();
    }, label);
    await settle(1500);
}

/** Our own graduate account (alumni), registered and email-verified on first use. */
const grad = (t) => account(t, GRAD, 'alumni', 'Graduate');
const STU1 = 'ut-b-student1@example.com';
const STU2 = 'ut-b-student2@example.com';
const YEAR = '1999'; // our test accounts' graduation year, so [UT-B] surveys reach only them

async function account(t, email, role, last) {
    let page;
    try {
        page = await t.login(email);
    } catch {
        page = await t.guest();
        await t.go(page, '/register');
        await t.fill(page, '#first_name', '[UT-B]');
        await t.fill(page, '#last_name', last);
        await page.select('#role', role);
        await t.fill(page, '#email', email);
        await t.fill(page, '#password', 'password');
        await t.fill(page, '#password_confirmation', 'password');
        await page.$$eval('input[type="checkbox"]', (boxes) => boxes.forEach((b) => { if (!b.checked) b.click(); }));
        await t.click(page, 'Register');
        await settle(2000);
    }
    if (page.url().includes('verify-email')) {
        const list = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
        const msg = await (await fetch(`${MAILPIT}/api/v1/message/${list.messages[0].ID}`)).json();
        const link = msg.Text.match(/https?:\/\/\S*verify-email\S*/)[0].replace(/[)\]>]+$/, '');
        await t.go(page, link.replace(/^https?:\/\/[^/]+/, ''));
    }
    // Graduation year 1999 on our own accounts (see YEAR).
    await t.go(page, '/graduate/profile/edit');
    const year = await field(page, 'Graduation Year');
    if (await page.$eval(year, (i) => i.value) !== YEAR) {
        await retype(page, year, YEAR);
        await saveProfile(t, page);
    }
    return page;
}

async function upload(page, file) {
    const input = await page.$('input[type="file"]');
    await input.uploadFile(`${FILES}/${file}`);
    await settle(400);
}
async function submitUpload(t, page) {
    await Promise.all([
        page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/graduate/resumes')),
        t.click(page, 'Upload', { exact: true }),
    ]);
    await settle(1500);
}
/** Delete every résumé on the page whose name starts with UT-B (ours). */
async function deleteOurResumes(page) {
    for (;;) {
        const found = await page.evaluate(() => {
            const row = [...document.querySelectorAll('.space-y-3 > div')].find((d) => (d.querySelector('p')?.textContent ?? '').startsWith('UT-B'));
            const del = row && [...row.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Delete');
            del?.click();
            return Boolean(del);
        });
        if (!found) return;
        await settle(500);
        await confirm(page, 'Delete');
    }
}

/** Create an open job posting as the demo partner (through the form); returns its id. */
async function createPosting(t, title, { page = null } = {}) {
    page ??= await t.login('partner');
    await t.go(page, '/postings/create');
    await page.type('input[placeholder^="Start typing"]', title);
    await page.click('h1').catch(() => {});
    await page.type('textarea', 'Test posting created for the unit-test screenshots. Safe to ignore.');
    await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), t.click(page, 'Publish Posting')]);
    await settle();
    return postingId(t, page, title);
}
async function postingId(t, page, title) {
    await t.go(page, '/postings');
    const id = await page.evaluate((title) => {
        const row = [...document.querySelectorAll('tr')].find((r) => r.textContent.includes(title));
        return row && [...row.querySelectorAll('a')].map((a) => a.href.match(/postings\/(\d+)\/edit/)?.[1]).find(Boolean);
    }, title);
    if (!id) throw new Error(`posting "${title}" not found`);
    return Number(id);
}
async function setPostingStatus(t, page, id, status) {
    await t.go(page, `/postings/${id}/edit`);
    await pick(page, 'Status', status);
    await Promise.all([page.waitForResponse((r) => r.request().method() !== 'GET' && r.url().includes(`/postings/${id}`)), t.click(page, 'Save Changes')]);
    await settle();
}
async function applyOn(t, page) {
    await t.click(page, 'Apply Now', { exact: true });
    await confirm(page, 'Apply');
    await settle(1200);
}

const cache = {};
/** AAO fills in the new-survey form (saved as a draft); returns the page, ready for Create Survey. */
async function createSurvey(t, { title, type, role, ratings = 2, page = null }) {
    page ??= await t.login('aao');
    await t.go(page, '/surveys/create');
    await page.type(await field(page, 'Title *'), title);
    await pick(page, 'Type', type);
    await pick(page, 'Target Role', role);
    await page.type(await field(page, 'Target Graduation Year'), YEAR);
    const prompts = ['How ready do you feel for job interviews?', 'How confident are you in your technical skills?', 'How satisfied are you with your current job?'];
    for (let i = 0; i < ratings; i++) {
        await t.click(page, '+ Add Question');
        const inputs = await page.$$('input[placeholder="Question prompt *"]');
        await inputs[i].type(prompts[i]);
        const selects = await page.$$('div.rounded-lg.border select');
        await selects[i * 2].select('rating');
    }
    return page;
}
async function submitSurvey(t, page, title) {
    await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), t.click(page, 'Create Survey')]);
    await settle();
    return surveyId(page, title);
}
async function surveyId(page, title) {
    const id = await page.evaluate((title) => {
        const card = [...document.querySelectorAll('h3')].find((h) => h.textContent.trim() === title)?.closest('.rounded-xl');
        return card && [...card.querySelectorAll('a')].map((a) => a.href.match(/surveys\/(\d+)\/(edit|results)/)?.[1]).find(Boolean);
    }, title);
    if (!id) throw new Error(`survey "${title}" not found`);
    return Number(id);
}
async function setSurveyStatus(t, page, id, status) {
    await t.go(page, `/surveys/${id}/edit`);
    await pick(page, 'Status', status);
    await Promise.all([page.waitForResponse((r) => r.request().method() !== 'GET' && r.url().includes(`/surveys/${id}`)), t.click(page, 'Save Changes')]);
    await settle();
}
async function readinessSurvey(t) {
    if (cache.readiness) return cache.readiness;
    const title = `[UT-B] Career Readiness ${stamp}`;
    const page = await createSurvey(t, { title, type: 'readiness', role: 'student' });
    const id = await submitSurvey(t, page, title);
    await setSurveyStatus(t, page, id, 'open');
    return (cache.readiness = { id, title });
}
/** Answer every rating question with the given value, and submit unless told not to. */
async function answerRatings(t, page, value, { submit = true } = {}) {
    await page.evaluate((v) => {
        document.querySelectorAll('form .flex.gap-2').forEach((row) => [...row.querySelectorAll('button')].find((b) => b.textContent.trim() === v)?.click());
    }, String(value));
    await settle(400);
    if (submit) {
        await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/respond')), t.click(page, 'Submit Response')]);
        await settle(1500);
    }
}

/** Set a date input React-style (typing into date inputs depends on the locale). */
async function setDate(page, selector, value) {
    await page.$eval(selector, (el, v) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
}
/** Fill the Add Employment Record form on the Employment tab. */
async function fillJob(t, page, { company, title, start, end, current = false }) {
    await page.type(await field(page, 'Company Name'), company);
    await page.type(await field(page, 'Job Title'), title);
    if (start) await setDate(page, await field(page, 'Start Date'), start);
    if (current) {
        await page.evaluate(() => [...document.querySelectorAll('label')].find((l) => l.textContent.trim() === 'Currently working here').querySelector('input').click());
    } else if (end) {
        await setDate(page, await field(page, 'End Date'), end);
    }
    await settle(300);
}
async function addJob(t, page, job) {
    await fillJob(t, page, job);
    await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/graduate/employment')), t.click(page, 'Add', { exact: true })]);
    await settle(1200);
}

async function saveProfile(t, page) {
    await Promise.all([
        page.waitForResponse((r) => r.request().method() !== 'GET' && r.url().includes('/graduate/profile')),
        t.click(page, 'Save Profile'),
    ]);
    await settle(1200);
}

export default {
    // ---- User Profile Management -------------------------------------------------
    async U57(t) {
        const page = await t.go(await t.login('student'), '/graduate/profile/edit');
        await pick(page, 'College', 'College of Computer Studies');
        await pick(page, 'Program / Course', 'BS Information Technology');
        await t.mark(page, await field(page, 'Program / Course', 'select'));
        await t.shot(page, 'action', 'The student chooses a college and one of its programs, then saves');
        await saveProfile(t, page);
        await t.go(page, '/graduate/profile/edit');
        await t.mark(page, await field(page, 'Program / Course', 'select'));
        const p = (await props(page)).profile.program;
        if (p !== 'BS Information Technology') throw new Error(`program not saved: ${p}`);
        await t.shot(page, 'result', 'After reloading, the profile shows the saved program, BS Information Technology');
        // Restore the demo student's original program.
        await pick(page, 'Program / Course', 'BS Computer Science');
        await saveProfile(t, page);
    },
    async U58(t) {
        // The form lists only the chosen college's programs, so a cross-college pair needs a crafted request.
        await t.evidence('Tests.Feature.GraduateProfileUpdateTest::test_profile_update_rejects_a_program_from_another_college');
    },
    async U59(t) {
        await t.evidence('Tests.Feature.GraduateProfileUpdateTest::test_profile_update_ignores_protected_fields');
    },
    async U60(t) {
        const page = await t.go(await t.login('student'), '/graduate/profile/edit');
        await t.click(page, 'Skills (');
        const input = 'input[placeholder^="Type a skill"]';
        await page.type(input, 'Kubernetes');
        await t.mark(page, input);
        await t.shot(page, 'action', 'The student types the skill "Kubernetes" and presses Enter to add it');
        await Promise.all([
            page.waitForResponse((r) => r.url().includes('/graduate/skills')),
            page.keyboard.press('Enter'),
        ]);
        await settle(1200);
        await t.go(page, '/graduate/profile/edit');
        await t.click(page, 'Skills (');
        await page.type('input[aria-label="Filter skills"]', 'Kubernetes');
        await settle();
        await t.mark(page, 'input[aria-label="Filter skills"]');
        const names = (await props(page)).profile.skills.map((s) => s.name);
        if (!names.includes('Kubernetes')) throw new Error('Kubernetes not on profile');
        await t.shot(page, 'result', 'After reloading, Kubernetes is listed and ticked among the student\'s skills');
        // Restore: untick Kubernetes and save the skills.
        await page.evaluate(() => {
            [...document.querySelectorAll('button[aria-pressed="true"]')].find((b) => b.textContent.trim() === 'Kubernetes')?.click();
        });
        await settle(400);
        await Promise.all([
            page.waitForResponse((r) => r.request().method() !== 'GET' && r.url().includes('/graduate/profile')),
            t.click(page, 'Save Skills'),
        ]);
        await settle();
    },
    async U61(t) {
        const page = await t.go(await t.login('student'), '/graduate/profile/edit');
        await t.click(page, 'Skills (');
        await t.mark(page, '.space-y-5 details');
        await t.shot(page, 'action', 'The skill categories on the Skills tab, each opened and closed twice in turn');
        const n = await page.$$eval('details > summary', (s) => s.length);
        for (let pass = 0; pass < 2; pass++) {
            for (let i = 0; i < n; i++) {
                const s = (await page.$$('details > summary'))[i];
                await s.click();
                await s.click();
            }
        }
        await settle();
        await page.type('input[aria-label="Filter skills"]', 'Python');
        await settle();
        await t.mark(page, 'input[aria-label="Filter skills"]');
        await t.shot(page, 'result', `After ${n} categories were each toggled twice, the page still responds: the skill filter finds "Python"`);
    },

    // ---- Resume Management -------------------------------------------------------
    async U62(t) {
        const page = await t.go(await t.login('student'), '/graduate/resumes');
        await upload(page, 'UT-B-resume.pdf');
        await t.mark(page, 'form');
        await t.shot(page, 'action', 'The student chooses a PDF résumé (UT-B-resume.pdf) and clicks Upload');
        await submitUpload(t, page);
        await t.mark(page, 'UT-B-resume.pdf');
        await t.shot(page, 'result', 'The résumé is saved and listed with the status "pending", waiting for AI analysis');
        await deleteOurResumes(page);
    },
    async U63(t) {
        const page = await t.go(await grad(t), '/graduate/resumes');
        await deleteOurResumes(page);
        await upload(page, 'UT-B-resume.pdf');
        await submitUpload(t, page);
        await upload(page, 'UT-B-resume-2.pdf');
        await t.mark(page, 'form');
        await t.shot(page, 'action', 'A graduate with one uploaded résumé (marked Primary) uploads a second one');
        await submitUpload(t, page);
        await t.mark(page, 'div.space-y-5 > div.space-y-3');
        await t.shot(page, 'result', 'Both résumés are listed; only the first keeps the Primary badge');
    },
    async U64(t) {
        const page = await t.go(await t.login('student'), '/graduate/resumes');
        await upload(page, 'UT-B-headshot.pdf');
        await t.mark(page, 'form');
        await t.shot(page, 'action', 'The student uploads UT-B-headshot.pdf, a JPEG image renamed to .pdf');
        await submitUpload(t, page);
        await t.mark(page, 'form p.text-destructive');
        await t.shot(page, 'result', 'The file is rejected with an error under the upload field, and no résumé is added');
    },
    async U65(t) {
        const page = await t.go(await t.login('student'), '/graduate/resume-builder');
        await t.mark(page, 'Save as My Resume');
        await t.shot(page, 'action', 'The résumé builder shows a résumé generated from the student\'s profile; the student clicks "Save as My Resume"');
        await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), t.click(page, 'Save as My Resume')]);
        await settle();
        await t.mark(page, 'Built from Profile');
        await t.shot(page, 'result', 'The built résumé is saved to My Resumes, tagged "Built from Profile"; the student’s existing résumé stays primary');
        // Restore: delete the built résumé (the original stays primary throughout).
        await page.evaluate(() => {
            const row = [...document.querySelectorAll('div.space-y-5 > div.space-y-3 > div')].find((d) => d.textContent.includes('Built from Profile'));
            [...row.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Delete').click();
        });
        await settle(500);
        await confirm(page, 'Delete');
    },
    async U66(t) {
        // The interface only lists a user's own résumés; deleting another's needs a crafted request.
        await t.evidence('Tests.Feature.ResumeControllerTest::test_a_user_cannot_delete_another_users_resume');
    },

    // ---- AI Resume Matching ------------------------------------------------------
    async U67(t) {
        const page = await t.go(await t.login('alumni'), '/dashboard');
        await t.mark(page, 'a[href$="/recommendations"]');
        await t.shot(page, 'action', 'The alumna opens Recommendations from the sidebar');
        await t.go(page, '/recommendations');
        await t.mark(page, 'main');
        await page.evaluate(() => window.scrollTo(0, 0));
        await t.shot(page, 'result', 'Her matched jobs are listed best fit first: 100% fit, then 80%, then 75%…');
    },
    async U68(t) {
        const admin = await t.go(await t.login('admin'), '/admin/settings');
        const input = await field(admin, 'Minimum AI fit score');
        await retype(admin, input, '50');
        await t.mark(admin, input);
        await t.shot(admin, 'action', 'The administrator sets the minimum AI fit score to 50 and saves the settings');
        try {
            await Promise.all([admin.waitForResponse((r) => r.request().method() !== 'GET' && r.url().includes('/admin/settings')), t.click(admin, 'Save Settings')]);
            await settle(1200);
            const page = await t.go(await t.login('alumni'), '/recommendations');
            const fits = await page.evaluate(() => (document.querySelector('main').innerText.match(/\d+% fit/g) ?? []));
            if (fits.some((f) => parseInt(f, 10) < 50)) throw new Error(`low fits still shown: ${fits}`);
            await t.mark(page, 'main');
            await page.evaluate(() => window.scrollTo(0, 0));
            await t.shot(page, 'result', `The alumna now sees only her matches scoring 50 or more (${fits.join(', ')}); the 33%, 20% and 0% matches are hidden`);
        } finally {
            // Restore the default threshold of 0.
            await t.go(admin, '/admin/settings');
            await retype(admin, await field(admin, 'Minimum AI fit score'), '0');
            await Promise.all([admin.waitForResponse((r) => r.request().method() !== 'GET' && r.url().includes('/admin/settings')), t.click(admin, 'Save Settings')]);
            await settle();
        }
    },
    async U69(t) {
        const page = await t.go(await t.login('alumni'), '/graduate/profile/edit');
        await t.click(page, 'Skills (');
        await page.type('input[aria-label="Filter skills"]', 'CSS');
        await settle();
        await t.mark(page, 'input[aria-label="Filter skills"]');
        await t.shot(page, 'action', 'CSS is one of the alumna’s profile skills; her résumé does not mention it. She then opens AI Resume Analysis');
        await t.go(page, '/resume-analysis');
        await t.mark(page, 'Profile skills missing from résumé');
        await t.shot(page, 'result', 'The analysis flags "Profile skills missing from résumé", naming CSS among them');
    },
    async U70(t) {
        const page = await t.go(await t.login('alumni'), '/recommendations');
        const card = async (label) => page.evaluate((label) => {
            document.querySelectorAll('[data-ut]').forEach((n) => n.removeAttribute('data-ut'));
            const h = [...document.querySelectorAll('main *')].find((n) => n.children.length === 0 && n.textContent.trim() === 'Software Engineer');
            let c = h;
            while (c && !c.querySelector('[aria-label="Mark as helpful"]')) c = c.parentElement;
            c.dataset.ut = 'card';
            c.querySelector(`[aria-label="${label}"]`).dataset.ut = 'btn';
        }, label);
        await card('Mark as helpful');
        await t.mark(page, '[data-ut="btn"]');
        await t.shot(page, 'action', 'The alumna clicks the thumbs-up ("Mark as helpful") on her 80% Software Engineer match');
        await Promise.all([page.waitForResponse((r) => r.url().includes('/feedback')), page.click('[data-ut="btn"]')]);
        await settle(1200);
        await t.go(page, '/recommendations');
        await card('Mark as helpful');
        await t.mark(page, '[data-ut="card"]');
        await t.shot(page, 'result', 'After reloading, the thumbs-up on that match stays selected: the rating was saved');
        // Restore the demo rating (not helpful).
        await card('Mark as not helpful');
        await Promise.all([page.waitForResponse((r) => r.url().includes('/feedback')), page.click('[data-ut="btn"]')]);
        await settle();
    },

    // ---- Job Application ---------------------------------------------------------
    async U72(t) {
        const title = `[UT-B] Apply Test ${stamp}`;
        const id = await createPosting(t, title);
        const page = await t.go(await grad(t), `/jobs/${id}`);
        await t.mark(page, 'Apply Now');
        await t.shot(page, 'action', `The graduate opens the open posting "${title}" and clicks Apply Now`);
        await t.click(page, 'Apply Now', { exact: true });
        await confirm(page, 'Apply');
        await settle(1200);
        await t.mark(page, 'Applied ·');
        await t.shot(page, 'result', 'The application is submitted: "Application submitted." and the status "Applied · submitted"');
    },
    async U73(t) {
        const title = `[UT-B] Duplicate Test ${stamp}`;
        const id = await createPosting(t, title);
        const second = await t.go(await grad(t), `/jobs/${id}`); // opened before applying
        const first = await t.go(await grad(t), `/jobs/${id}`);
        await applyOn(t, first);
        await t.mark(second, 'Apply Now');
        await t.shot(second, 'action', 'The graduate has already applied in another tab; in this older tab, still showing Apply Now, they apply again');
        await t.click(second, 'Apply Now', { exact: true });
        await confirm(second, 'Apply');
        await settle(2000);
        await t.mark(second, 'You have already applied to this position.');
        await t.shot(second, 'result', 'The second application is refused; the page shows "You have already applied to this position."');
    },
    async U74(t) {
        const title = `[UT-B] Closed Test ${stamp}`;
        const partner = await t.login('partner');
        const id = await createPosting(t, title, { page: partner });
        const page = await t.go(await grad(t), `/jobs/${id}`);
        await setPostingStatus(t, partner, id, 'closed'); // the employer closes it while the page is open
        await t.mark(page, 'Apply Now');
        await t.shot(page, 'action', 'The graduate clicks Apply Now on a page opened before the employer closed the posting');
        await t.click(page, 'Apply Now', { exact: true });
        await confirm(page, 'Apply');
        await settle(2000);
        await t.mark(page, 'This position is no longer accepting applications.');
        await t.shot(page, 'result', 'The application is refused; the page of a closed posting no longer exists, so the graduate is taken to the dashboard with "This position is no longer accepting applications."');
    },
    async U75(t) {
        const title = `[UT-B] Withdraw Test ${stamp}`;
        const id = await createPosting(t, title);
        const page = await t.go(await grad(t), `/jobs/${id}`);
        await applyOn(t, page);
        await t.go(page, `/jobs/${id}`);
        await t.mark(page, 'Applied ·');
        await t.shot(page, 'action', 'The graduate’s pending application ("Applied · submitted"); they click Withdraw and confirm');
        await t.click(page, 'Withdraw', { exact: true });
        await confirm(page, 'Withdraw');
        await settle(1200);
        await t.mark(page, 'Applied ·');
        await t.shot(page, 'result', 'The application is withdrawn: "Application withdrawn." and the status now reads "withdrawn"');
    },

    // ---- Career Readiness Assessment --------------------------------------------
    async U76(t) {
        const { id } = await readinessSurvey(t);
        const page = await t.go(await account(t, STU1, 'student', 'Student One'), `/surveys/${id}/respond`);
        await answerRatings(t, page, 5, { submit: false });
        await t.mark(page, 'form');
        await t.shot(page, 'action', 'A student rates both readiness questions 5 out of 5 and submits, then opens Career Readiness');
        await answerRatings(t, page, 5);
        await t.go(page, '/career-readiness');
        await t.mark(page, 'main');
        await t.shot(page, 'result', 'Career Readiness shows the student’s score, 100%, and the band "Career Ready"');
    },
    async U77(t) {
        const { id } = await readinessSurvey(t);
        const page = await t.go(await account(t, STU2, 'student', 'Student Two'), `/surveys/${id}/respond`);
        await answerRatings(t, page, 1, { submit: false });
        await t.mark(page, 'form');
        await t.shot(page, 'action', 'A student rates both readiness questions 1 out of 5 and submits');
        await answerRatings(t, page, 1);
        await t.go(page, '/career-readiness');
        await t.mark(page, 'Needs Improvement');
        await t.shot(page, 'result', 'Career Readiness shows a 20% score with the band "Needs Improvement"');
    },
    async U78(t) {
        const page = await t.go(await t.login('sao'), '/dashboard');
        await t.mark(page, 'a[href$="/career-readiness"]');
        await t.shot(page, 'action', 'The Student Affairs Office opens Career Readiness from the sidebar');
        await t.go(page, '/career-readiness');
        await t.mark(page, 'main');
        await t.shot(page, 'result', 'The office sees the band distribution across all respondents (the two [UT-B] test students): 1 Career Ready, 1 Needs Improvement, average 60%');
    },
    async U79(t) {
        const page = await t.go(await t.login('partner'), '/dashboard');
        await t.shot(page, 'action', 'An industry partner, whose menu has no Career Readiness entry, goes to /career-readiness directly');
        await t.go(page, '/career-readiness');
        await t.shot(page, 'result', 'Access is refused with 403 Forbidden');
    },

    // ---- Alumni Profile Management (on our own [UT-B] alumni account) -----------
    async U80(t) {
        const page = await t.go(await grad(t), '/graduate/profile/edit');
        const before = (await props(page)).profile;
        const status = before.current_employment_status === 'employed' ? ['Self-Employed', 'self_employed'] : ['Employed', 'employed'];
        await pick(page, 'Employment Status', status[0]);
        const box = 'input[type="checkbox"]';
        await page.$eval(box, (b, want) => { if (b.checked !== want) b.click(); }, !before.willing_to_relocate);
        await t.mark(page, await field(page, 'Employment Status', 'select'));
        await t.shot(page, 'action', `The alumnus changes Employment Status to ${status[0]} and ${before.willing_to_relocate ? 'unticks' : 'ticks'} "Willing to relocate", then saves`);
        await saveProfile(t, page);
        await t.go(page, '/graduate/profile/edit');
        const after = (await props(page)).profile;
        if (after.current_employment_status !== status[1] || after.willing_to_relocate === before.willing_to_relocate) throw new Error('not saved');
        await t.mark(page, await field(page, 'Employment Status', 'select'));
        await t.shot(page, 'result', `After reloading, both changes are kept: ${status[0]}, and relocation ${after.willing_to_relocate ? 'ticked' : 'unticked'}`);
    },
    async U81(t) {
        const page = await t.go(await grad(t), '/graduate/profile/edit');
        await pick(page, 'College', 'College of Computer Studies');
        await pick(page, 'Program / Course', 'BS Computer Science');
        await saveProfile(t, page); // the profile is now linked to a program
        await t.go(page, '/graduate/profile/edit');
        await retype(page, await field(page, 'City'), 'Mandaue City');
        await t.mark(page, 'form');
        await t.shot(page, 'action', 'An alumnus whose profile is linked to the BS Computer Science program edits the profile and clicks Save Profile');
        await saveProfile(t, page);
        await t.mark(page, 'Profile updated.');
        await t.shot(page, 'result', 'The profile is saved without errors: "Profile updated."');
    },
    async U82(t) {
        const page = await t.go(await grad(t), '/graduate/profile/edit');
        // Setup: clear any program left from U81 (choosing a college alone keeps an old typed program name).
        await pick(page, 'Program / Course', 'Not listed — type it instead');
        await retype(page, await field(page, 'Program / Course (typed)'), ' ');
        await page.keyboard.press('Backspace');
        await saveProfile(t, page);
        await t.go(page, '/graduate/profile/edit');
        await pick(page, 'College', 'College of Business and Accountancy');
        await t.mark(page, await field(page, 'College', 'select'));
        await t.shot(page, 'action', 'The alumnus chooses a college and leaves Program / Course unselected, then saves');
        await saveProfile(t, page);
        await t.go(page, '/graduate/profile/edit');
        await t.mark(page, await field(page, 'College', 'select'));
        await t.shot(page, 'result', 'After reloading, the chosen college is kept with no program');
    },

    // ---- Tracer Survey Management -----------------------------------------------
    async U83(t) {
        const title = `[UT-B] Tracer Survey ${stamp}`;
        const page = await createSurvey(t, { title, type: 'tracer', role: 'alumni', ratings: 1 });
        await t.mark(page, 'form');
        await page.evaluate(() => window.scrollTo(0, 0));
        await t.shot(page, 'action', 'The Alumni Affairs Office fills in a new tracer survey with one rating question and clicks Create Survey');
        const id = await submitSurvey(t, page, title);
        await t.mark(page, 'Survey created.');
        await t.shot(page, 'result', 'The survey is created ("Survey created.") and listed as a draft tracer survey');
        await setSurveyStatus(t, page, id, 'open');
        cache.tracer = { id, title };
    },
    async U84(t) {
        const page = await t.go(await grad(t), '/surveys');
        await t.shot(page, 'action', 'An alumnus’s Surveys page has no New Survey button; they go to /surveys/create directly');
        await t.go(page, '/surveys/create');
        await t.shot(page, 'result', 'Creating a survey is refused with 403');
    },
    async U85(t) {
        if (!cache.tracer) {
            const title = `[UT-B] Tracer Survey ${stamp}`;
            const aao = await createSurvey(t, { title, type: 'tracer', role: 'alumni', ratings: 1 });
            const id = await submitSurvey(t, aao, title);
            await setSurveyStatus(t, aao, id, 'open');
            cache.tracer = { id, title };
        }
        const page = await t.go(await grad(t), `/surveys/${cache.tracer.id}/respond`);
        await answerRatings(t, page, 4, { submit: false });
        await t.mark(page, 'form');
        await t.shot(page, 'action', `The alumnus answers the open survey "${cache.tracer.title}" and clicks Submit Response`);
        await answerRatings(t, page, 4);
        await t.mark(page, 'Survey submitted. Thank you!');
        await t.shot(page, 'result', 'The response is saved: "Survey submitted. Thank you!" and the survey is marked Submitted');
    },
    async U86(t) {
        const title = `[UT-B] Closing Survey ${stamp}`;
        const aao = await createSurvey(t, { title, type: 'tracer', role: 'alumni', ratings: 1 });
        const id = await submitSurvey(t, aao, title);
        await setSurveyStatus(t, aao, id, 'open');
        const page = await t.go(await grad(t), `/surveys/${id}/respond`);
        await setSurveyStatus(t, aao, id, 'closed'); // closed while the alumnus has the form open
        await answerRatings(t, page, 3, { submit: false });
        await t.mark(page, 'form');
        await t.shot(page, 'action', 'The alumnus submits a survey form that the Alumni Affairs Office closed after it was opened');
        await answerRatings(t, page, 3);
        await page.waitForFunction(() => document.body.innerText.includes('This survey is not currently open.'), { timeout: 15000 });
        await t.mark(page, 'This survey is not currently open.');
        await t.shot(page, 'result', 'The response is refused; the alumnus is taken to the dashboard with "This survey is not currently open."');
    },
    async U87(t) {
        const { id, title } = await readinessSurvey(t);
        const aao = await t.go(await t.login('aao'), `/surveys/${id}/edit`);
        await t.mark(aao, await field(aao, 'Target Role', 'select'));
        await t.shot(aao, 'action', `The survey "${title}" is addressed only to students (graduation year 1999, the same year as the alumnus below)`);
        const page = await t.go(await grad(t), '/surveys');
        const listed = await page.evaluate((title) => document.querySelector('main').innerText.includes(title), title);
        if (listed) throw new Error('student survey visible to alumnus');
        await t.mark(page, 'main');
        await t.shot(page, 'result', `An alumnus’s survey list does not include "${title}"`);
    },

    // ---- Employment Tracking ------------------------------------------------------
    async U88(t) {
        const page = await t.go(await t.login('alumni'), '/dashboard');
        await t.mark(page, 'a[href$="/career-progression"]');
        await t.shot(page, 'action', 'The alumna opens Career Progression from the sidebar');
        await t.go(page, '/career-progression');
        await t.mark(page, 'main');
        await t.shot(page, 'result', 'Her jobs are listed with the current one first, then the most recent past job');
    },
    async U89(t) {
        const mine = await t.go(await grad(t), '/graduate/profile/edit');
        await t.click(mine, 'Employment (');
        if (!(await mine.evaluate(() => document.body.innerText.includes('[UT-B] Test Company')))) {
            await addJob(t, mine, { company: '[UT-B] Test Company', title: 'QA Tester', start: '2024-06-01', current: true });
        }
        const maria = await t.go(await t.login('alumni'), '/career-progression');
        await t.mark(maria, 'main');
        await t.shot(maria, 'action', 'One graduate (Maria Reyes) opens Career Progression and sees her own jobs');
        await t.go(mine, '/career-progression');
        await t.mark(mine, 'main');
        await t.shot(mine, 'result', 'Another graduate ([UT-B] Graduate) sees only their own job at [UT-B] Test Company, none of Maria’s');
    },
    async U90(t) {
        const page = await t.go(await t.login('partner'), '/dashboard');
        await t.shot(page, 'action', 'An industry partner, whose menu has no Career Progression entry, goes to /career-progression directly');
        await t.go(page, '/career-progression');
        await t.shot(page, 'result', 'Access is refused with 403');
    },

    // ---- Notification Management ----------------------------------------------------
    async U91(t) {
        const page = await t.go(await grad(t), '/notifications');
        await t.mark(page, 'Mark all as read');
        await t.shot(page, 'action', 'The graduate’s notifications are listed; they click "Mark all as read"');
        await Promise.all([page.waitForResponse((r) => r.url().includes('/notifications/read-all')), t.click(page, 'Mark all as read')]);
        await settle(1200);
        await t.go(page, '/notifications');
        const unread = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === 'Mark read').length);
        if (unread) throw new Error(`${unread} still unread`);
        await t.mark(page, 'main');
        await t.shot(page, 'result', 'After reloading, no notification is left unread (no "Mark read" buttons, no unread badge)');
    },
    async U92(t) {
        const title = `[UT-B] Quiet Test ${stamp}`;
        const partner = await t.login('partner');
        const id = await createPosting(t, title, { page: partner });
        const page = await t.go(await grad(t), `/jobs/${id}`);
        await applyOn(t, page);
        await t.go(page, '/settings');
        await t.click(page, 'Notifications', { exact: true });
        const toggle = async (want) => {
            await page.evaluate((want) => {
                const row = [...document.querySelectorAll('p')].find((p) => p.textContent.trim() === 'Application Updates').closest('div.flex');
                row.dataset.ut = 'pref';
                const b = row.querySelector('button[aria-pressed]');
                if ((b.getAttribute('aria-pressed') === 'true') !== want) b.click();
            }, want);
            await settle(1500);
        };
        await toggle(false);
        await t.mark(page, '[data-ut="pref"]');
        await t.shot(page, 'action', 'The graduate turns off "Application Updates" in Settings → Notifications');
        try {
            await t.go(partner, `/postings/${id}/candidates`);
            await partner.evaluate(() => {
                const row = [...document.querySelectorAll('tr')].find((r) => r.textContent.includes('[UT-B]'));
                row.querySelector('select').dataset.ut = 'status';
            });
            await Promise.all([partner.waitForResponse((r) => r.url().includes('/status')), partner.select('[data-ut="status"]', 'shortlisted')]);
            await settle(1500);
            await t.go(page, '/notifications');
            const text = await page.evaluate(() => document.querySelector('main').innerText);
            if (text.includes(title)) throw new Error('status notification was delivered');
            await t.mark(page, 'main');
            await t.shot(page, 'result', `After the employer shortlists the application for "${title}", no notification about it reaches the graduate`);
        } finally {
            await t.go(page, '/settings');
            await t.click(page, 'Notifications', { exact: true });
            await toggle(true); // restore
        }
    },
    async U93(t) {
        const title = `[UT-B] Email Test ${stamp}`;
        const id = await createPosting(t, title);
        const page = await t.go(await grad(t), `/jobs/${id}`);
        await t.mark(page, 'Apply Now');
        await t.shot(page, 'action', `The graduate ([UT-B] Graduate) applies to "${title}", which emails the employer`);
        await applyOn(t, page);
        await settle(3000);
        const list = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`subject:"New application: ${title}"`)}`)).json();
        const msg = await (await fetch(`${MAILPIT}/api/v1/message/${list.messages[0].ID}`)).json();
        if (/Graduate|ut-b-grad/i.test(msg.Text)) throw new Error('applicant named in email');
        const mail = await t.go(await t.guest(), `${MAILPIT}/view/${msg.ID}.html`);
        await t.shot(mail, 'result', `The email to the employer ("New application: ${title}") says only that "a candidate" applied; the applicant’s name and email do not appear`);
    },

    // ---- Employment History ----------------------------------------------------------
    async U94(t) {
        const page = await t.go(await grad(t), '/graduate/profile/edit');
        await t.click(page, 'Employment (');
        await fillJob(t, page, { company: '[UT-B] Added Company', title: 'Junior Analyst', start: '2023-01-09', end: '2023-12-15' });
        await t.mark(page, 'form');
        await t.shot(page, 'action', 'The graduate fills in a new employment record and clicks Add');
        await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/graduate/employment')), t.click(page, 'Add', { exact: true })]);
        await settle(1500);
        await t.mark(page, 'Junior Analyst');
        await t.shot(page, 'result', 'The record is saved and listed ("Employment record added."); each record has a Remove control (the interface has no Edit control)');
        // Clean up: remove the record we added.
        await page.evaluate(() => {
            const card = [...document.querySelectorAll('p')].find((p) => p.textContent.trim() === 'Junior Analyst').closest('div.rounded-xl');
            [...card.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Remove').click();
        });
        await settle(500);
        await confirm(page, 'Delete');
    },
    async U95(t) {
        // Records can only be edited through a crafted request; the interface lists only one's own records.
        await t.evidence('Tests.Feature.GraduateRecordOwnershipTest::test_a_graduate_cannot_update_another_graduates_employment');
    },
    async U96(t) {
        const page = await t.go(await grad(t), '/graduate/profile/edit');
        await t.click(page, 'Employment (');
        await t.mark(page, 'form');
        await t.shot(page, 'action', 'The graduate clicks Add with Company Name and Job Title left empty');
        await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/graduate/employment')), t.click(page, 'Add', { exact: true })]);
        await settle(1200);
        await t.mark(page, 'form');
        await t.shot(page, 'result', 'The record is rejected: both fields show "is required" messages');
    },
    async U97(t) {
        const page = await t.go(await grad(t), '/graduate/profile/edit');
        await t.click(page, 'Employment (');
        await fillJob(t, page, { company: '[UT-B] Date Check Inc.', title: 'Intern', start: '2024-05-01', end: '2024-01-31' });
        await t.mark(page, 'form');
        await t.shot(page, 'action', 'The graduate adds a job whose end date (31 Jan 2024) is before its start date (1 May 2024)');
        await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/graduate/employment')), t.click(page, 'Add', { exact: true })]);
        await settle(1200);
        await t.mark(page, 'form p.text-destructive');
        await t.shot(page, 'result', 'The server rejects the record and the form shows why, under End Date');
    },

    // ---- Job Opportunity Management ----------------------------------------------
    async U98(t) {
        const title = `[UT-B] Junior QA Tester ${stamp}`;
        const page = await t.go(await t.login('partner'), '/postings/create');
        await page.type('input[placeholder^="Start typing"]', title);
        await page.click('h1').catch(() => {});
        await page.type('textarea', 'Test posting created for the unit-test screenshots. Safe to ignore.');
        await page.type(await field(page, 'Location'), 'Cebu City');
        await settle();
        await t.mark(page, 'form');
        await page.evaluate(() => window.scrollTo(0, 0));
        await t.shot(page, 'action', 'The industry partner fills in a new job posting and clicks Publish Posting');
        await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), t.click(page, 'Publish Posting')]);
        await settle();
        await t.mark(page, title);
        await t.shot(page, 'result', 'The posting is created ("Job posting created.") and listed as open');
    },
    async U99(t) {
        const page = await t.go(await t.login('partner'), '/jobs/3');
        await t.mark(page, 'h1');
        await t.shot(page, 'action', 'Sugbo Software Labs’ partner views Mactan Digital Solutions’ Backend Developer posting, then opens its edit page (/postings/3/edit)');
        await t.go(page, '/postings/3/edit');
        await t.shot(page, 'result', 'Editing another partner’s posting is refused with 403 "This action is unauthorized."');
    },
    async U100(t) {
        const title = `[UT-B] Closed Board Test ${stamp}`;
        const partner = await t.login('partner');
        const id = await createPosting(t, title, { page: partner });
        await setPostingStatus(t, partner, id, 'closed');
        await t.go(partner, '/postings');
        await t.mark(partner, title);
        await t.shot(partner, 'action', `The partner’s posting "${title}" is closed; a graduate then opens the job board`);
        const page = await t.go(await grad(t), '/jobs');
        const text = await page.evaluate(() => document.querySelector('main').innerText);
        if (text.includes(title)) throw new Error('closed posting on board');
        await t.mark(page, 'main');
        await page.evaluate(() => window.scrollTo(0, 0));
        await t.shot(page, 'result', `The job board lists open postings only; "${title}" is not among them`);
    },
    async U101(t) {
        const page = await t.go(await t.login('partner'), '/postings/create');
        await page.type('input[placeholder^="Start typing"]', 'Nurse');
        await page.waitForFunction(() => document.body.innerText.includes('Staff Nurse'), { timeout: 15000 });
        await settle();
        await t.shot(page, 'result', 'Title suggestions are offered under the field (from the built-in title catalogue: no AI provider is configured locally)');
        await page.evaluate(() => { document.querySelector('input[placeholder^="Start typing"]').blur(); });
        await settle(400);
        await t.mark(page, 'input[placeholder^="Start typing"]');
        await t.shot(page, 'action', 'The partner types "Nurse" into the Job Title field of a new posting');
    },
    async U102(t) {
        const page = await t.go(await t.login('partner'), '/postings/create');
        await page.type('input[placeholder^="Start typing"]', 'Backend Developer');
        await page.click('h1').catch(() => {});
        await page.evaluate(() => { [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Generate from title')).dataset.ut = 'gen'; });
        await t.mark(page, '[data-ut="gen"]');
        await t.shot(page, 'action', 'With no AI service configured, the partner enters a title and clicks "✨ Generate from title" for the description');
        await Promise.all([page.waitForResponse((r) => r.url().includes('/postings/assist/description')), page.click('[data-ut="gen"]')]);
        await settle(1200);
        await t.mark(page, 'p.text-amber-600');
        const msg = await page.$eval('p.text-amber-600', (p) => p.textContent.trim());
        await t.shot(page, 'result', `The page reports the feature is unavailable ("${msg}") and the form keeps working`);
    },

    // ---- Applicant Management ------------------------------------------------------
    async U103(t) {
        const page = await t.go(await t.login('partner'), '/postings/1/matches');
        const link = await page.evaluate(() => {
            const a = document.querySelector('a[href*="/candidates/"]');
            a.dataset.ut = 'cand';
            return { href: a.getAttribute('href'), name: a.textContent.trim() };
        });
        await t.mark(page, '[data-ut="cand"]');
        await t.shot(page, 'action', `The partner opens the profile of candidate ${link.name} from the posting’s matches`);
        await t.go(page, link.href);
        await t.shot(page, 'result', `${link.name}’s candidate profile is shown`);
    },
    async U104(t) {
        const page = await t.go(await t.login('partner'), '/postings');
        await t.mark(page, 'main');
        await t.shot(page, 'action', 'Noah Cruz has applied to none of this partner’s postings; the partner opens the download address of his résumé (/candidates/resume/21)');
        await t.go(page, '/candidates/resume/21');
        await t.shot(page, 'result', 'The download is refused with 403');
    },
    async U105(t) {
        const page = await t.go(await t.login('partner'), '/postings');
        await t.mark(page, 'a[href$="/postings/1/matches"]');
        await t.shot(page, 'action', 'The partner clicks Matches on their Software Engineer posting');
        await t.go(page, '/postings/1/matches');
        await t.mark(page, 'main');
        await page.evaluate(() => window.scrollTo(0, 0));
        await t.shot(page, 'result', 'Matched candidates are listed with the best fit first');
    },
    async U106(t) {
        // The interface only offers feedback once an applicant is hired or rejected.
        await t.evidence('Tests.Feature.EmployerFeedbackControllerTest::test_feedback_is_rejected_before_a_hiring_decision');
    },
};
