import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDocument } from '../build.mjs';
import { respondentsSection, surveyResultsSection } from '../sections/survey.mjs';
import { conclusionSection, fillTokens } from '../sections/templates.mjs';
import { docxXml, load, plainText } from './helpers.mjs';

const survey = load('survey-results.json');
const text = async (sections) => plainText(await docxXml(await buildDocument(sections)));

// Manuscript Table 3, applied to the WM rounded to two decimals.
const scale = (wm) => {
    const x = Math.round(wm * 100) / 100;
    return x >= 4.21 ? 'Strongly Agree' : x >= 3.41 ? 'Agree' : x >= 2.61 ? 'Neutral' : x >= 1.81 ? 'Disagree' : 'Strongly Disagree';
};

test('the snapshot holds aggregates only, never individual responses', () => {
    assert.deepEqual(Object.keys(survey).sort(), ['acceptability', 'byType', 'counted', 'note', 'parts', 'period', 'profile', 'quality', 'responses', 'tokens'].sort());
    for (const p of survey.parts) for (const it of p.items) assert.equal(it.n, survey.counted);
});

test('every interpretation follows the Table 3 scale', () => {
    for (const p of survey.parts) {
        for (const it of p.items) assert.equal(it.interpretation, scale(it.wm), `${p.id} item ${it.no}`);
        assert.equal(p.interpretation, scale(p.mean), p.id);
    }
});

test('the weighted mean is the frequencies weighted 5 to 1', () => {
    for (const p of survey.parts) for (const it of p.items) {
        const { SA, A, N, D, SD } = it.f;
        assert.ok(Math.abs((5 * SA + 4 * A + 3 * N + 2 * D + SD) / it.n - it.wm) < 1e-9, `${p.id} item ${it.no}`);
    }
});

test('Table 2 is replaced with the actual respondent counts', async () => {
    const t = await text([respondentsSection]);
    assert.match(t, /Table 2\nDISTRIBUTION OF RESPONDENTS/);
    assert.ok(t.includes(`A total of ${survey.responses} respondents`));
});

test('every item of every part is tabulated with its WM, interpretation and rank', async () => {
    const t = await text([surveyResultsSection]);
    for (const p of survey.parts) for (const it of p.items) {
        assert.ok(t.includes(it.text), `${p.id} item ${it.no}`);
        assert.ok(t.includes(`${it.wm.toFixed(2)}\n${it.interpretation}\n${it.rank}`), `${p.id} item ${it.no} row`);
    }
    assert.ok(t.includes('Section Mean'));
});

test('the conclusion quotes the survey figures and has no unfilled tokens', async () => {
    const t = await text([conclusionSection]);
    assert.ok(!t.includes('{{'));
    assert.ok(t.includes(`mean = ${survey.tokens['IIA.mean']}`));
    assert.equal((t.match(/«TO FILL/g) || []).length, 1, 'only the ISO/IEC 25010 result is left to fill');
    assert.throws(() => fillTokens('{{no.such.token}}', survey.tokens), /Unknown survey token/);
});
