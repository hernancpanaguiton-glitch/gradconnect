/** Unit-test screenshots: Login Process (U1–U5), and U71 as the test-evidence example. */
const stamp = Date.now().toString(36);

export default {
    async U1(t) {
        const page = await t.guest();
        await t.go(page, '/');
        await t.mark(page, 'Sign In');
        await t.shot(page, 'action', 'The user clicks "Sign In" on the home page');
        await t.go(page, '/login');
        await t.shot(page, 'result', 'The log-in page is displayed');
    },
    async U2(t) {
        const page = await t.guest();
        await t.go(page, '/login');
        await page.type('#email', 'student@gradconnect.edu.ph');
        await page.type('#password', 'password');
        await t.shot(page, 'action', 'A valid email and password are entered');
        await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.keyboard.press('Enter')]);
        await t.shot(page, 'result', 'The user is signed in and sees their dashboard');
    },
    async U3(t) {
        const page = await t.guest();
        await t.go(page, '/login');
        await page.type('#email', 'student@gradconnect.edu.ph');
        await page.type('#password', 'not-the-password');
        await t.shot(page, 'action', 'A valid email with a wrong password is entered');
        await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.keyboard.press('Enter')]);
        await t.mark(page, 'credentials');
        await t.shot(page, 'result', 'Sign-in is refused with an error message');
    },
    async U4(t) {
        // A partner account waits for approval: register one, then try to sign in with it.
        const email = `ut-pending-${stamp}@example.com`;
        const reg = await t.guest();
        await t.go(reg, '/register');
        await t.fill(reg, '#first_name', 'Pending');
        await t.fill(reg, '#last_name', 'Partner');
        await reg.select('#role', 'industry_partner');
        await t.fill(reg, '#email', email);
        await t.fill(reg, '#password', 'password-12345');
        await t.fill(reg, '#password_confirmation', 'password-12345');
        await reg.$$eval('input[type="checkbox"]', (boxes) => boxes.forEach((b) => { if (!b.checked) b.click(); }));
        await t.click(reg, 'Register');

        const page = await t.guest();
        await t.go(page, '/login');
        await page.type('#email', email);
        await page.type('#password', 'password-12345');
        await t.shot(page, 'action', 'An account still awaiting approval tries to sign in');
        await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.keyboard.press('Enter')]);
        await t.mark(page, 'not active');
        await t.shot(page, 'result', 'The app is not opened: the account is reported as not yet active');
    },
    async U5(t) {
        const page = await t.go(await t.login('student'), '/dashboard');
        const first = await page.evaluate(() => JSON.parse(document.getElementById('app').dataset.page).props.auth.user.first_name);
        await t.click(page, first);
        await t.mark(page, 'Sign Out');
        await t.shot(page, 'action', 'The signed-in user opens the account menu and chooses Sign Out');
        await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), t.click(page, 'Sign Out')]);
        await t.shot(page, 'result', 'The session ends and the public home page is shown');
    },
    async U71(t) {
        await t.evidence('Tests.Unit.AI.AiManagerTest::test_scoring_falls_back_when_the_primary_provider_returns_null');
    },
};
