/**
 * Builds the Alpha and Acceptance testing kits (instructions, task lists and
 * printable forms) into docs/manuscript/testing-kit/. The criteria are worded
 * exactly as Tables 52 and 53 of the manuscript, so the results drop straight
 * in. Usage: node testing-kit.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { PageBreak, Paragraph } from 'docx';
import { buildDocument } from './build.mjs';
import { body, heading, plain, runs, simpleTable } from './lib/format.mjs';

const OUT = new URL('../testing-kit/', import.meta.url);
const SITE = 'https://gradconnect.tech';
const pageBreak = () => new Paragraph({ children: [new PageBreak()] });
const bullets = (items) => items.map((t) => new Paragraph({ numbering: { reference: 'bullets', level: 0 }, children: runs(t) }));
const numbered = (items, instance) => items.map((t) => new Paragraph({ numbering: { reference: 'numbers', level: 0, instance }, children: runs(t) }));
const blankLines = (n) => Array.from({ length: n }, () => plain('_'.repeat(72)));

export const ALPHA_CRITERIA = [
    ['Graphical User Interface (GUI)', [
        'Consistency (The user interface is of the same formatting style and icons throughout the system.)',
        'Reusability (The system contains reusable GUI components such as familiar buttons, text and check boxes, and other tools.)',
        'Forgiveness and Tolerance (The interface displays message or confirmation prompts that would allow the users to undo or redo critical actions.)',
        'Simplicity (The GUI design include simple GUI buttons, such as simple screens with clear, uncrowded messages.)',
        'Readability (The interface has appropriate colors, font sizes, and styles that is convenient to the target users.)',
        'Clarity (Displayed error, help, and warning messages are clear, concise, and as elementary as possible to assist user in operating the software.)',
        'Flexibility (The system includes user preferences setting to allow changes, for example, increasing the font size.)',
        'User-friendliness (The GUI design must be user-friendly, by providing helpful, courteous, and non-offending messages.)',
    ]],
    ['System Performance', [
        'Conformance to the Requirements (The system effectively met all the identified features and/or requirements.)',
        'Conformance to the Objectives (All specific objectives of the system are met by the program.)',
        'Efficiency (The entire system functions efficiently. It doesn’t have delay in any transaction.)',
        'Security (The system is secured. Login details are authenticated. Input parameters are ensured prior to the execution of the next transaction.)',
        'Integrity (The software allows the registered user to have control over its own private information.)',
        'Overall Impression (In general, the program or system is functional and useful.)',
    ]],
];

export const ACCEPTANCE_CRITERIA = [
    'Functionality: Does the system meet all functionality prescribed by the objectives given?',
    'Robustness: Can the system operate repeatedly without getting any errors or without any adjustment',
    'User Interface/Experience: The system provides a user-friendly interface that is easy to navigate and understand',
    'Operational: System works according to the specifications',
    'Security: System has the necessary security features',
    'Overall: The system is acceptable to its intended users and meets their needs.',
];

export const ROLES = ['Graduate Student', 'Alumni', 'Industry Partner', 'Alumni Affairs Office', 'Student Affairs Office', 'Department Head', 'Admin'];

const TASKS = {
    'Graduate Student': ['student@gradconnect.tech', [
        'Sign in and look over the dashboard.',
        'Open My Profile. On Basic Info, choose your college and program, then save.',
        'On the Skills tab, add three skills you have.',
        'Open My Resumes and upload the sample résumé the team gives you. Wait about a minute, then open Recommendations and read why each job matches.',
        'Open Skill Gap Analysis and look at the missing skills and the suggested learning resources.',
        'Open Jobs & Internships, open a job, and click Apply. Check that it appears in My Applications.',
        'Open Surveys and answer the open tracer survey.',
    ]],
    Alumni: ['alumni@gradconnect.tech', [
        'Sign in and look over the dashboard.',
        'Open My Profile. On the Employment tab, add a current job and tick “Currently working here”.',
        'Open My Resumes and upload the sample résumé the team gives you, then open Recommendations.',
        'Open Career Progression and check that your employment history is shown.',
        'Open Alumni Community and write a short post that starts with your tester code.',
        'Open Alumni Events and RSVP to an event.',
        'Open Surveys and answer the open tracer survey.',
    ]],
    'Industry Partner': ['partner@gradconnect.tech', [
        'Sign in. Open My Company, check the company details, and save.',
        'Open Job Postings and click New Posting. Enter a job whose title starts with your tester code, select the skills it requires, and publish it.',
        'Open the posting’s Matches page and look at the ranked candidates and their match explanations.',
        'Open the posting’s Candidates page, open an applicant’s profile and résumé, and change the status to Shortlisted.',
        'Open Talent Search and find graduates by skill.',
    ]],
    'Alumni Affairs Office': ['alumni.affairs@gradconnect.tech', [
        'Sign in and look over the dashboard.',
        'Open Tracer Survey and create a short survey whose title starts with your tester code: choose who it is for, the open and close dates, and add two questions.',
        'Open the results of an existing survey.',
        'Open Employability Reports, filter by college and graduation year, and export the report.',
        'Open Announcements and publish a short announcement that starts with your tester code.',
        'Open Learning Resources and add a training or seminar.',
    ]],
    'Student Affairs Office': ['sao@gradconnect.tech', [
        'Sign in and look over the dashboard.',
        'Open Student Records and search for a student.',
        'Open Career Readiness and look at the results across students.',
        'Open Clearance & Records, open a student, and mark one office as cleared.',
        'Open Student Concerns and reply to a concern.',
        'Open Scholarships and look at a scholarship program and its recipients.',
    ]],
    'Department Head': ['depthead@gradconnect.tech', [
        'Sign in and look over the dashboard: graduates, employment rate and placement by program.',
        'Open Employment Statistics and Program Outcomes.',
        'Check that every figure belongs to your own college only.',
        'Export a report for your college.',
    ]],
    Admin: ['admin@gradconnect.tech', [
        'Sign in and look over the dashboard.',
        'Open User Management, find an account waiting for approval, and approve it.',
        'Open Colleges & Programs and add a program whose name starts with your tester code.',
        'Open Roles & Permissions and look at what each role may do.',
        'Open Audit Logs and find the approval you just made.',
        'Open Platform Status and check the background work and AI services.',
    ]],
};

function alphaKit() {
    const rows = ALPHA_CRITERIA.flatMap(([section, items]) => [[`**${section}**`, '', '', '', ''], ...items.map((c) => [c, '', '', '', ''])]);

    return [
        heading('GradConnect Alpha Testing Kit', 1),
        heading('1. What alpha testing is for', 2),
        body('As the manuscript states, alpha testing is performed by the researchers in a controlled environment before GradConnect is given to its intended users. Each of the four researchers tests the live test site on their own and then rates it on the Alpha Testing form. The ratings are tallied into Table 52, and the problems found are fixed before acceptance testing.'),
        heading('2. Before the session', 2),
        ...bullets([
            'Set one session of about two hours, with all four researchers testing at the same time on their own computers.',
            'Get the password of the shared test accounts and the login of the test inbox from the Project Manager.',
            'Print one Alpha Testing form for each tester (the last page of this kit).',
            'Give each tester a code: R1, R2, R3 and R4. Only the codes go into the tally sheet; the signed forms stay with the Project Manager.',
            'Write down the date of testing. It goes into the manuscript.',
        ]),
        heading('3. Test script', 2),
        body(`Open GradConnect-Tester-Guide.html, in the project folder, and work through sections 1 to 13 in order on ${SITE}. Tick each check as you go. Whenever something does not happen the way the guide describes, write it down as section 15 of the guide shows. While testing, keep the form’s criteria in mind: for example, whether error messages are clear (Clarity) and whether critical actions ask for confirmation (Forgiveness and Tolerance).`),
        simpleTable(['Section', 'What is tested', 'Time'], [
            ['1. Before you start', 'The site, its secure address and the home page', '5 min'],
            ['2. Sign in', 'Signing in and out, a wrong password', '5 min'],
            ['3. Create a new account', 'Registration, email confirmation, approval of staff accounts', '10 min'],
            ['4. Administrator', 'Approvals, colleges and programs, safety rules, the admin menu', '15 min'],
            ['5. Industry Partner', 'Company profile, posting a job', '10 min'],
            ['6. Alumni Affairs Office', 'Tracer surveys and the office menu', '10 min'],
            ['7. Graduate Student', 'Profile, skills, résumé and AI matching, applications', '20 min'],
            ['8. Alumni', 'The alumni pages', '5 min'],
            ['9. Student Affairs Office', 'Student records, clearance, concerns', '5 min'],
            ['10. Department Head', 'Reports limited to one college', '5 min'],
            ['11. Bringing it together', 'The applicant, survey and reporting loop across roles', '10 min'],
            ['12. Test on a phone', 'The same pages on a phone', '10 min'],
            ['13. Light and dark mode', 'Both color themes', '5 min'],
        ], [2600, 4840, 1200]),
        heading('4. After testing', 2),
        ...bullets([
            'Fill in the form on your own, before discussing it with the others, so that each rating is your own judgment.',
            'Hand the form and your list of problems to the Project Manager, who enters the ratings in the Alpha sheet of Testing-Tally-Sheet.xlsx.',
            'Fix the problems found and keep a short list of what was fixed. The manuscript says the identified issues are addressed before acceptance testing.',
        ]),
        heading('5. How the ratings are interpreted', 2),
        simpleTable(['Scale', 'Range', 'Interpretation'], [
            ['4', '3.26 – 4.00', 'Very Good'], ['3', '2.51 – 3.25', 'Good'], ['2', '1.76 – 2.50', 'Fair'], ['1', '1.00 – 1.75', 'Poor'],
        ], [1600, 3000, 4040]),
        pageBreak(),
        heading('Alpha Testing Form', 2),
        plain('Tester code: ________     Date tested: ______________     Signature: ____________________'),
        plain('Put a check (✓) in one column for each criterion.'),
        simpleTable(['Test Criteria', 'Poor', 'Fair', 'Good', 'Very Good'], rows, [5040, 900, 900, 900, 900]),
        plain('Write the problems you found on the back of this page, with the Tester Guide section of each.'),
    ];
}

function acceptanceKit() {
    const taskSections = ROLES.flatMap((role, i) => {
        const [account, tasks] = TASKS[role];

        return [heading(`${role} (account: ${account})`, 3), ...numbered(tasks, 100 + i)];
    });

    return [
        heading('GradConnect Acceptance Testing Kit', 1),
        heading('1. What acceptance testing is for', 2),
        body('Acceptance testing determines whether GradConnect meets the requirements, needs and expectations of its intended users. Each tester uses the system for their own role, then rates it on the Acceptance Testing form. The ratings are tallied into Table 53.'),
        heading('2. Who to invite', 2),
        ...bullets([
            'People who are not on the research team, from as many of the seven roles as you can reach: graduate students, alumni, an industry partner (someone who hires), Alumni Affairs Office staff, Student Affairs Office staff, a department head, and the system administrator (MIS).',
            'Aim for at least two or three testers for each role you can reach. Report the actual number of testers per role in the manuscript.',
            'Tell each tester what the test is for, that taking part is voluntary, and that their answers are recorded under a code, not their name. Follow the procedure approved by the Research Ethics Committee.',
        ]),
        heading('3. Running a session', 2),
        ...bullets([
            'Allow 30 to 40 minutes per tester.',
            `Sign the tester in on ${SITE} with the shared account for their role. Type the password yourself; do not hand it out.`,
            'Give the tester the task list for their role and let them work on their own. Help only when they are stuck, and note where.',
            'Graduate students and alumni should upload the sample résumé the team provides, not their own: the test site is shared with other testers.',
            'Give each tester a code (A01, A02, and so on). They start the name of anything they create with it, for example “[A03] Junior Developer”.',
            'When they finish, the tester fills in the form on paper or through the Google Form (section 5).',
        ]),
        heading('4. Task lists by role', 2),
        body('Print the list for the tester’s role. Each task names the page to open in the menu on the left.'),
        ...taskSections,
        heading('5. Setting up the Google Form', 2),
        ...numbered([
            'Create a new form titled “GradConnect Acceptance Testing”. In the description, explain the purpose and that answers are recorded under a tester code.',
            'In Settings, under Responses, set Collect email addresses to Do not collect.',
            'Add a Short answer question “Tester code” (required).',
            `Add a Multiple choice question “Your role” with the options: ${ROLES.join(', ')} (required).`,
            'Add a Date question “Date tested”.',
            `Add a Multiple choice grid “Rate GradConnect on each attribute”. Rows: the six attributes exactly as on the form. Columns: Poor, Fair, Good, Very Good, Excellent. Turn on Require a response in each row.`,
            'Add six optional Paragraph questions, “Comment on Functionality”, “Comment on Robustness” and so on, one for each attribute.',
            'Add an optional Paragraph question “Problems you ran into”.',
            'After testing, open Responses and click Link to Sheets. Copy the tester code, role and the six rating columns into the Acceptance sheet of Testing-Tally-Sheet.xlsx. The ratings are already words (Poor to Excellent), which is what the tally sheet expects.',
        ], 200),
        heading('6. How the ratings are interpreted', 2),
        body('The ranges are those of the questionnaire’s scale in Table 3 of the manuscript.'),
        simpleTable(['Scale', 'Range', 'Interpretation'], [
            ['5', '4.21 – 5.00', 'Excellent'], ['4', '3.41 – 4.20', 'Very Good'], ['3', '2.61 – 3.40', 'Good'],
            ['2', '1.81 – 2.60', 'Fair'], ['1', '1.00 – 1.80', 'Poor'],
        ], [1600, 3000, 4040]),
        pageBreak(),
        heading('Acceptance Testing Form', 2),
        plain('Tester code: ________     Date tested: ______________'),
        plain(`Role (check one): ${ROLES.map((r) => `☐ ${r}`).join('   ')}`),
        plain('Please check only one column for each attribute.'),
        simpleTable(['Attribute being evaluated', 'Poor', 'Fair', 'Good', 'Very Good', 'Excellent', 'Comment'],
            ACCEPTANCE_CRITERIA.map((c) => [c, '', '', '', '', '', '']), [2900, 620, 620, 620, 760, 820, 2300]),
        plain('Problems you ran into:'),
        ...blankLines(4),
    ];
}

mkdirSync(OUT, { recursive: true });
for (const [file, build] of [['Alpha-Testing-Kit.docx', alphaKit], ['Acceptance-Testing-Kit.docx', acceptanceKit]]) {
    writeFileSync(new URL(file, OUT), await buildDocument([{ id: file, build }]));
    console.log('Wrote', file);
}
