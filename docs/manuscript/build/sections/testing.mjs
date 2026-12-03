/**
 * [NEW] Testing/Quality Assurance Phase — the Testing Plan, a summary of the
 * recorded run, and the Unit (Appendix S) and Integration (Appendix T)
 * tables. Every Actual Result and Date Tested comes from the recorded run;
 * a row whose test is missing from that run stops the build.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { AlignmentType, ImageRun, Paragraph, Tab, TabStopType, TextRun } from 'docx';
import { heading, figureLabel, plain, simpleTable, tableCaption, tag, TEXT_WIDTH_LANDSCAPE, body } from '../lib/format.mjs';
import { renderMarkdown } from '../lib/markdown.mjs';
import { readJunit } from '../lib/junit.mjs';
import { loadData } from '../lib/data.mjs';
import { ASSIGNED } from './modules.mjs';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
const formatDate = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);

    return `${MONTHS[m - 1]} ${d}, ${y}`;
};

const OUTCOME = {
    passed: ['Performed as expected', 'Passed'],
    failed: ['Did not perform as expected', 'Failed'],
};

const recordedResults = () => new Map([
    ...readJunit(readFileSync(new URL('../data/tests/phpunit.xml', import.meta.url), 'utf8')),
    ...readJunit(readFileSync(new URL('../data/tests/vitest.xml', import.meta.url), 'utf8')),
]);

function outcome(results, testRef) {
    const r = results.get(testRef);
    if (!r) throw new Error(`missing: ${testRef}`);
    if (!OUTCOME[r.status]) throw new Error(`skipped test used as evidence: ${testRef}`);

    return OUTCOME[r.status];
}

/** The proponent responsible for a module: its owner in the List of Modules. */
function proponentOf(moduleName, modules) {
    const m = modules.find((x) => x.module === moduleName);

    return m?.owner ?? ASSIGNED[moduleName] ?? '«ASSIGN PROGRAMMER»';
}

/**
 * One record per unit test case, shared by the Unit Testing table and the
 * per-case forms of the Unit Testing appendix, so the two cannot disagree.
 */
export function unitCaseRecords(overrides = {}) {
    const unitCases = overrides.unitCases ?? loadData('unit-cases.json');
    const run = overrides.run ?? loadData('tests/run.json');
    const results = overrides.results ?? recordedResults();
    const modules = overrides.modules ?? (overrides.unitCases ? [] : loadData('modules.json'));
    const date = formatDate(run.runDate);

    return unitCases.map((c) => {
        const [actual, result] = outcome(results, c.testRef);

        return { ...c, proponent: proponentOf(c.module, modules), date, actual, result };
    });
}

export async function buildTestingSection(overrides = {}, ctx = { tables: { next: (() => { let n = 0; return () => ++n; })() } }) {
    const unitCases = overrides.unitCases ?? loadData('unit-cases.json');
    const integrationCases = overrides.integrationCases ?? loadData('integration-cases.json');
    const run = overrides.run ?? loadData('tests/run.json');
    const results = overrides.results ?? recordedResults();
    const date = formatDate(run.runDate);

    const unitRows = unitCaseRecords(overrides).map((r) => [r.proponent, r.module, r.unit, r.date, r.id, r.description, r.expected, r.actual, r.result]);
    const integrationRows = integrationCases.map((c) => [c.id, c.module1, c.process, c.module2, c.precondition, ...outcome(results, c.testRef)]);

    const { php, frontend } = run.totals;
    const sum = (t) => t.passed + t.skipped + t.failed;
    const summaryRows = [
        [`Server-side (PHPUnit, PHP ${run.php})`, String(sum(php)), String(php.passed), String(php.skipped), String(php.failed)],
        [`Pages (Vitest, Node ${run.node})`, String(sum(frontend)), String(frontend.passed), String(frontend.skipped), String(frontend.failed)],
        ['Total', String(sum(php) + sum(frontend)), String(php.passed + frontend.passed), String(php.skipped + frontend.skipped), String(php.failed + frontend.failed)],
    ];

    const modules = overrides.modules ?? (overrides.unitCases ? [] : loadData('modules.json'));
    const untested = modules.map((m) => m.module).filter((name) => !unitCases.some((c) => c.module === name));

    return [
        tag('NEW', 'List of Modules'),
        heading('Testing/Quality Assurance Phase', 2),
        ...renderMarkdown(readFileSync(new URL('./testing-plan.md', import.meta.url), 'utf8')),
        ...tableCaption(ctx.tables.next(), 'Test Run Summary'),
        simpleTable(['Test Suite', 'Tests Run', 'Passed', 'Skipped', 'Failed'], summaryRows, [4600, 1900, 1900, 1900, 1900], TEXT_WIDTH_LANDSCAPE),
        body(`The run was recorded on ${date} from version ${run.gitCommit} of the source code.`),
        heading('Unit Testing', 3),
        body(
            'The table below lists representative unit tests for each module, taken from the recorded run, with the '
            + 'proponent responsible for each module as assigned in the List of Modules. Each case is also documented '
            + 'on its own form in the Unit Testing appendix. '
            + (untested.length === 1
                ? `One module, ${untested[0]}, has no automated test yet and is covered only by the manual test guide.`
                : untested.length
                    ? `These modules have no automated test yet and are covered only by the manual test guide: ${untested.join(', ')}.`
                    : 'Every module has at least one automated test.'),
        ),
        ...tableCaption(ctx.tables.next(), 'Unit Testing'),
        simpleTable(
            ['Proponent', 'Module Name', 'Unit Name', 'Date Tested', 'Test Case ID', 'Test Case Description', 'Expected Result', 'Actual Result', 'Remarks'],
            unitRows,
            [1300, 1300, 1200, 1100, 650, 2300, 2050, 1300, 950],
            TEXT_WIDTH_LANDSCAPE,
        ),
        heading('Integration Testing', 3),
        body('The table below lists the flows in which one module passes work to another, each confirmed by an automated test in the recorded run.'),
        ...tableCaption(ctx.tables.next(), 'Integration Testing'),
        simpleTable(
            ['Test Case ID', 'Module 1', 'Integration Process', 'Module 2', 'Pre-condition', 'Result', 'Remarks'],
            integrationRows,
            [700, 1700, 3300, 1700, 2400, 1400, 1000],
            TEXT_WIDTH_LANDSCAPE,
        ),
    ];
}

export const testingSection = {
    id: 'testing',
    landscape: true,
    build: (ctx) => buildTestingSection({}, ctx),
};

/** «path» :: «test» → a readable reference to the automated test behind a case. */
const testLabel = (ref) => {
    const [where, name] = ref.split('::');
    const file = where.startsWith('Tests.') ? `${where.replace(/\./g, '/').replace(/^Tests/, 'tests')}.php` : where;

    return `${name} (${file})`;
};

const SHOTS = new URL('../../figures/unit/', import.meta.url);

/**
 * Appendix figures continue the manuscript's numbering: 49 figures in the
 * proposal plus the 6 new ERD group figures in the Figures part. Change
 * this if the merged manuscript ends on a different figure.
 */
export const FIRST_APPENDIX_FIGURE = 56;

/** Captions and kinds of the captured app screenshots, from the capture runs. */
function shotManifest() {
    if (!existsSync(SHOTS)) return {};

    return Object.assign({}, ...readdirSync(SHOTS)
        .filter((f) => /^manifest-(?!tests).+\.json$/.test(f))
        .map((f) => JSON.parse(readFileSync(new URL(f, SHOTS), 'utf8'))));
}

const CENTER = 4320;
const RIGHT = 8640;
const TNR = 'Times New Roman';
const label = (name, value) => [new TextRun({ text: `${name}: `, font: TNR }), new TextRun({ text: value, font: TNR })];
const tab = () => new TextRun({ children: [new Tab()] });

/** One line of the form, like the reference: fields spread across the line with tab stops. */
function line(...fields) {
    const children = fields.flatMap((f, i) => (i ? [tab(), ...label(...f)] : label(...f)));
    return new Paragraph({
        keepNext: true,
        spacing: { after: 60 },
        // Two fields: left and right edge. Three: left, centre and right edge.
        tabStops: fields.length === 3
            ? [{ type: TabStopType.CENTER, position: CENTER }, { type: TabStopType.RIGHT, position: RIGHT }]
            : [{ type: TabStopType.RIGHT, position: RIGHT }],
        children,
    });
}

/** A screenshot with a bold, underlined figure caption under it; a missing file is a «SCREENSHOT» marker. */
function figure(file, number, title) {
    const path = new URL(file, SHOTS);
    if (!existsSync(path)) return [body(`«SCREENSHOT: Figure ${number}: ${title}»`)];

    return [
        new Paragraph({
            alignment: AlignmentType.CENTER,
            keepNext: true,
            spacing: { before: 120 },
            children: [new ImageRun({ type: 'jpg', data: readFileSync(path), transformation: { width: 432, height: 270 } })],
        }),
        new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 120 },
            children: figureLabel(number, title, { bold: true, underline: {}, font: TNR }),
        }),
    ];
}

/**
 * [NEW] Appendix: one page per unit test case, in the reference
 * manuscript's Appendix D layout. The first figure is the case's automated
 * test in the editor with the terminal showing it pass (really run on its
 * own); the second is the result on the running system. A case no screen
 * can show (e.g. a failing outside service) has the test figure only.
 */
export const unitTestingAppendixSection = {
    id: 'unit-testing-appendix',
    build() {
        const records = unitCaseRecords();
        const shots = shotManifest();
        let n = FIRST_APPENDIX_FIGURE;
        const out = [
            tag('NEW', 'Appendices, as the Unit Testing appendix'),
            heading('Appendix «RENUMBER»: Unit Testing', 2),
            body(
                `This appendix documents each of the ${records.length} unit test cases in the Unit Testing table on its own page. `
                + 'The first figure shows the automated test that performs the case, with the terminal showing that test being run '
                + 'and passing. The second shows the result on the running system, taken with its demonstration data. A few cases '
                + 'cannot be shown on any screen, such as a failing outside service or a request the pages never send; for those, '
                + 'the test figure is the evidence.',
            ),
            body(`«TO FILL: confirm the first figure number of this appendix (currently ${FIRST_APPENDIX_FIGURE}) after merging, and change FIRST_APPENDIX_FIGURE in the build if it differs»`),
        ];
        for (const r of records) {
            const shot = shots[r.id] ?? {};
            out.push(
                new Paragraph({ pageBreakBefore: true, spacing: { after: 0 }, children: [] }),
                line(['Proponent', r.proponent], ['Module Name', r.module]),
                line(['Unit Name', r.unit], ['Date Tested', r.date], ['Test Case ID', r.id]),
                line(['Test Description', r.description]),
                line(['Expected Result', r.expected]),
                line(['Actual Result', r.actual], ['Result', r.result]),
                ...figure(`${r.id}-test.jpg`, n++, `${r.description} — Test Result`),
            );
            if (shot.kind !== 'test') out.push(...figure(`${r.id}-result.jpg`, n++, `${r.description} — Result on the System`));
        }

        return out;
    },
};
