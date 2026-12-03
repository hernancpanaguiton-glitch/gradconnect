/**
 * Survey results for Chapter III, following the Capstone42 outline (which
 * has no Chapter IV): the actual Distribution of Respondents (replacing
 * Table 2) and the results of the questionnaire, placed after the Scoring
 * Procedure. All figures come from data/survey-results.json, the aggregate
 * snapshot of GradConnect-Survey-Results.xlsx.
 *
 * New tables carry «RENUMBER»: they sit between the manuscript's existing
 * Tables 3 and 4, so their final numbers depend on the merged document.
 */
import { body, heading, ref, simpleTable, tableCaption, tag } from '../lib/format.mjs';

const f2 = (x) => Number(x).toFixed(2);
const pct = (x) => `${(Number(x) * 100).toFixed(2)}%`;
const ORDER = ['Graduate Student', 'Alumni', 'Industry Partner', 'Alumni Affairs Office', 'Student Affairs Office', 'Department Head', 'Admin'];
const PLURAL = {
    'Graduate Student': 'graduate students', Alumni: 'alumni', 'Industry Partner': 'industry partners',
    'Alumni Affairs Office': 'Alumni Affairs Office personnel', 'Student Affairs Office': 'Student Affairs Office personnel',
    'Department Head': 'department heads', Admin: 'administrator',
};

const RENUMBER = '«RENUMBER»';
let tableNo = 0;
/** A new table's caption, bookmarked so the text can cross-reference its number (REF). */
const caption = (title) => {
    const bm = `_SurveyTbl${++tableNo}`;

    return { bm, parts: tableCaption(RENUMBER, title, bm) };
};
const profileTable = (p) => simpleTable(
    [p.title, 'Frequency', 'Percentage'],
    [...p.rows.map((row) => [row.category, String(row.f), pct(row.pct)]), ['Total', String(p.total), '100.00%']],
    [4840, 1900, 1900],
);

/** "Female (205, 49.88%)" for the largest category, as the text names it. */
function largest(p) {
    const top = [...p.rows].sort((a, b) => b.f - a.f)[0];

    return `${top.category} (${top.f}, ${pct(top.pct)})`;
}

export const respondentsSection = {
    id: 'respondents',
    build(ctx) {
        const survey = ctx.data('survey-results.json');
        const types = survey.profile.find((p) => p.title === 'Respondent Type');
        const byType = Object.fromEntries(types.rows.map((r) => [r.category, r]));
        const parts = ORDER.map((t) => `${byType[t].f} ${PLURAL[t]}`);

        return [
            tag('REPLACE', 'Table 2, Distribution of Respondents, and the paragraph after it'),
            ...tableCaption(2, 'Distribution of Respondents'),
            simpleTable(
                ['Respondents', 'Frequency', 'Percentage'],
                [...ORDER.map((t) => [t, String(byType[t].f), pct(byType[t].pct)]), ['Total', String(types.total), '100.00%']],
                [4840, 1900, 1900],
            ),
            body(
                `Table 2 presents the distribution of the respondents who participated in the study. A total of ${types.total} `
                + `respondents answered the survey: ${parts.slice(0, -1).join(', ')}, and ${parts.at(-1)}. Graduate students and `
                + 'alumni form the largest groups because they are the intended primary users of the platform; the industry '
                + 'partners, university offices and administrator were selected for their direct involvement in graduate '
                + 'employability, alumni engagement and institutional management.',
            ),
        ];
    },
};

function partTable(part) {
    return simpleTable(
        ['No.', 'Indicators', 'WM', 'Interpretation', 'Rank'],
        [
            ...part.items.map((it) => [`${it.no}${it.reverse ? ' (R)' : ''}`, it.text, f2(it.wm), it.interpretation, String(it.rank)]),
            ['', 'Section Mean', f2(part.mean), part.interpretation, ''],
        ],
        [700, 4940, 800, 1500, 700],
    );
}

/** One paragraph reading the table: the mean, then the highest- and lowest-ranked items. */
function partText(part, label, bm) {
    const ranked = [...part.items].sort((a, b) => a.rank - b.rank);
    const top = ranked[0];
    const low = ranked.at(-1);
    const quote = (it) => `"${it.text.replace(/\.$/, '')}" (WM = ${f2(it.wm)}, ${it.interpretation})`;
    const lowText = low.reverse
        ? `The lowest-ranked item is the negatively worded statement ${quote(low)}`
        : `The lowest-ranked item is ${quote(low)}`;

    return body([
        'Table ', ref(bm, RENUMBER), ` presents the respondents' assessment of the ${label}. The section mean of ${f2(part.mean)} `
        + `is interpreted as ${part.interpretation}. The highest-ranked item is ${quote(top)}. ${lowText}.`,
    ]);
}

export const surveyResultsSection = {
    id: 'survey-results',
    build(ctx) {
        tableNo = 0;
        const s = ctx.data('survey-results.json');
        const part = Object.fromEntries(s.parts.map((p) => [p.id, p]));
        const prof = Object.fromEntries(s.profile.map((p) => [p.title, p]));
        const out = [
            tag('NEW', 'Scoring Procedure (Table 3)'),
            heading('Results of the Survey', 2),
            body(
                `The questionnaire was administered through Google Forms from ${s.period}. A total of ${s.responses} responses `
                + `were received and ${s.counted} were included in the analysis. The responses were tallied, and the frequency, `
                + 'percentage and weighted mean (WM) of each item were computed and interpreted using the scale in Table 3. '
                + 'Items marked (R) are negatively worded: their weighted mean is reported as answered, so a low value means '
                + 'the respondents rejected the negative statement, and they are scored as 6 − WM when computing the section '
                + 'mean and rank.',
            ),
            heading('Profile of the Respondents', 3),
        ];

        const profileParts = [
            ['Sex', `Most respondents are ${largest(prof.Sex)}.`],
            ['Age', `The largest age group is ${largest(prof.Age)}.`],
            ['College / Department', `Among the ${prof['College / Department'].total} graduate students and alumni, the largest group comes from the ${largest(prof['College / Department'])}.`],
            ['Course / Program', `The most represented program is ${largest(prof['Course / Program'])}.`],
            ['Year Graduated', `Among the ${prof['Year Graduated'].total} alumni, the most represented graduation year is ${largest(prof['Year Graduated'])}.`],
            ['Employment Status', `Of the ${prof['Employment Status'].total} alumni, the largest group is ${largest(prof['Employment Status'])}.`],
            ['Office', `The ${prof.Office.total} university staff respondents come from these offices; the largest group is ${largest(prof.Office)}.`],
        ];
        for (const [title, text] of profileParts) {
            const c = caption(`Profile of the Respondents by ${title}`);
            out.push(...c.parts, profileTable(prof[title]), body(['Table ', ref(c.bm, RENUMBER), ` shows the respondents by ${title.toLowerCase()}. ${text}`]));
        }

        const sections = [
            ['IIA', 'Current Process of the Existing Graduate and Career System', 'current process of the existing graduate and career system'],
            ['IIB', 'Problems Encountered in the Existing System', 'problems encountered in the existing system'],
            ['III', 'Mechanisms or Techniques of the Proposed System', 'mechanisms or techniques of the proposed system'],
            ['IV', 'Key Features of the Proposed System', 'key features of the proposed system'],
        ];
        for (const [id, title, label] of sections) {
            const c = caption(title);
            out.push(heading(title, 3), ...c.parts, partTable(part[id]), partText(part[id], label, c.bm));
        }

        const summary = caption('Summary of the Survey Results');
        const byType = caption('Survey Results by Respondent Type');
        out.push(
            heading('Summary of the Survey Results', 3),
            ...summary.parts,
            simpleTable(
                ['Part', 'Items', 'Mean', 'Interpretation'],
                [
                    ...s.parts.map((p) => [p.title, String(p.items.length), f2(p.mean), p.interpretation]),
                    ['Acceptability items (Part III, items 13–18)', '6', f2(s.acceptability.mean), s.acceptability.interpretation],
                ],
                [4840, 900, 1100, 1800],
            ),
            body(
                `All four parts of the questionnaire are interpreted as ${[...new Set(s.parts.map((p) => p.interpretation))].join(' or ')}. `
                + `The respondents confirmed the current process (${f2(part.IIA.mean)}) and the problems of the existing system `
                + `(${f2(part.IIB.mean)}), supported the proposed mechanisms (${f2(part.III.mean)}) and key features (${f2(part.IV.mean)}), `
                + `and rated the acceptability items at ${f2(s.acceptability.mean)} (${s.acceptability.interpretation}).`,
            ),
            ...byType.parts,
            simpleTable(
                ['Respondent Type', 'n', 'II-A', 'II-B', 'III', 'IV'],
                s.byType.map((t) => [t.type, String(t.n), ...t.means.map(f2)]),
                [2840, 600, 1300, 1300, 1300, 1300],
            ),
            body([
                'Table ', ref(byType.bm, RENUMBER), ' breaks the section means down by respondent type. The groups other than graduate students and '
                + 'alumni are small, so their means describe only those respondents and should not be generalized.',
            ]),
            body(
                `«TO FILL: with the adviser, decide whether to exclude flagged responses: ${s.quality.sameAnswerToAll} respondents `
                + `gave the same answer to all 47 items, and ${s.quality.agreedWithStatementAndNegative} agreed with both a statement `
                + 'and its negative (Part III items 13/14, 15/16 or 17/18). Set Include to 0 in the survey workbook and rebuild; '
                + 'every table and figure here updates.»',
            ),
        );

        return out;
    },
};
