/**
 * Figures 20–30 for GRADCONNECT-Panel-Remarks.docx, in the team's green
 * draw.io style. Every actor is joined straight to its use cases: the panel
 * asked for no "User" in the middle. <<include>> points from the base case to
 * the included one, <<extend>> from the optional case to its base.
 *
 * Usage: node figures/usecase-actors.mjs <output folder>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { closeBrowser, svgToPng } from '../lib/render.mjs';
import { esc, wrap } from '../lib/svg.mjs';

const FILL = '#d5e8d4';
const EDGE = '#82b366';
const [RX, RY] = [118, 33];
const [GS, AL, IP, AAO, SAO, DH, AD] = ['Graduate Student', 'Alumni', 'Industry Partner', 'Alumni Affairs Office', 'Student Affairs Office', 'Department Head', 'Admin'];
const [MAIL, AI] = ['Mail Service', 'AI Service'];
const LEFT = [GS, AL, IP, AAO];
const RIGHT = [SAO, DH, AD];

/** Actors stacked in a column, evenly spaced between two heights. */
const column = (names, x, top, bottom) => names.map((name, i) => [name, x, names.length === 1 ? (top + bottom) / 2 : top + (i * (bottom - top)) / (names.length - 1)]);

/** actors: [name, x, y]; cases: id → [label, x, y]; uses: [actor, id]; rels: [from, to, kind]. */
export const FIGURES = {
    20: {
        size: [900, 640],
        actors: [...column(LEFT, 70, 80, 530), ...column(RIGHT, 830, 110, 480)],
        cases: { reg: ['Register an account', 450, 110], login: ['Log in', 450, 260], reset: ['Reset forgotten password', 450, 410], approve: ['Approve or reject a waiting account', 450, 560] },
        uses: [...[...LEFT, ...RIGHT].flatMap((a) => ['reg', 'login', 'reset'].map((c) => [a, c])), [AD, 'approve']],
    },
    21: {
        size: [1110, 660],
        actors: [...column(LEFT, 70, 60, 405), ...column(RIGHT, 1030, 60, 290), [MAIL, 1030, 430]],
        cases: {
            login: ['Log in with email and password', 530, 190], valid: ['Validate credentials', 270, 570], check: ['Check email and account status', 520, 570],
            dash: ["Open the role's dashboard", 770, 570], reset: ['Reset forgotten password', 800, 400],
        },
        uses: [...[...LEFT, ...RIGHT].map((a) => [a, 'login']), [MAIL, 'reset']],
        rels: [['login', 'valid', 'include'], ['login', 'check', 'include'], ['login', 'dash', 'include'], ['reset', 'login', 'extend']],
    },
    22: {
        size: [1120, 830],
        actors: [...column(LEFT, 70, 60, 405), ...column([SAO, DH, AD], 1050, 60, 290), [MAIL, 1050, 470], [AI, 1050, 620]],
        cases: {
            reg: ['Register an account', 560, 160], role: ['Choose role and enter details', 290, 480], photo: ['Upload school ID or business permit', 560, 480],
            email: ['Confirm email address', 820, 480], verify: ['Verify the document automatically', 560, 630],
            retry: ['Upload a clearer photo', 270, 630], approve: ['Approve or reject the account', 800, 760],
        },
        uses: [...[...LEFT, SAO, DH, AD].map((a) => [a, 'reg']), [MAIL, 'email'], [AI, 'verify'], [AD, 'approve']],
        rels: [['reg', 'role', 'include'], ['reg', 'photo', 'include'], ['reg', 'email', 'include'], ['photo', 'verify', 'include'], ['retry', 'photo', 'extend'], ['approve', 'verify', 'extend']],
    },
    23: {
        size: [1070, 700],
        actors: [[GS, 70, 200], [AL, 70, 480], [AI, 1000, 190]],
        cases: {
            upload: ['Upload résumé', 400, 70], primary: ['Set primary résumé', 400, 190], del: ['Delete résumé', 400, 300], build: ['Build résumé', 400, 410],
            analysis: ['View résumé analysis', 400, 520], confirm: ['Confirm jobs and achievements found', 400, 630],
            extract: ['Extract résumé text', 750, 50], embed: ['Generate résumé embedding', 750, 160], find: ['Find jobs and achievements', 750, 270], match: ['Match résumé to open jobs', 750, 380],
        },
        uses: [...[GS, AL].flatMap((a) => ['upload', 'primary', 'del', 'build', 'analysis', 'confirm'].map((c) => [a, c])), [AI, 'embed'], [AI, 'find'], [AI, 'match']],
        rels: [['upload', 'extract', 'include'], ['upload', 'embed', 'include'], ['upload', 'find', 'include'], ['upload', 'match', 'include']],
    },
    24: {
        size: [1000, 720],
        actors: [[IP, 70, 260], [AD, 70, 640], [AI, 930, 180]],
        cases: {
            create: ['Create job posting', 350, 60], edit: ['Edit job posting', 350, 170], del: ['Delete job posting', 350, 280], cands: ['View applicants and update their status', 350, 390],
            matches: ['View AI candidate matches', 350, 500], mod: ['Moderate job postings', 350, 650], help: ['Get AI writing help', 690, 60], score: ['Score candidates for the job', 690, 300],
        },
        uses: [...['create', 'edit', 'del', 'cands', 'matches'].map((c) => [IP, c]), [AD, 'mod'], [AI, 'help'], [AI, 'score']],
        rels: [['help', 'create', 'extend'], ['matches', 'score', 'include']],
    },
    25: {
        size: [1040, 700],
        actors: [[AD, 70, 320], [MAIL, 970, 530]],
        cases: {
            del: ['Delete a user account', 370, 60], list: ['Upload the school ID list', 370, 180], edit: ['Edit user status and roles', 370, 300], approve: ['Approve or reject a waiting account', 370, 450], search: ['Search user accounts', 370, 600],
            audit: ['Record in the audit log', 710, 170], photo: ['View the uploaded document', 710, 400], notify: ['Send approval notification', 710, 540],
        },
        uses: [...['list', 'search', 'edit', 'approve', 'del'].map((c) => [AD, c]), [MAIL, 'notify']],
        rels: [['del', 'audit', 'include'], ['list', 'audit', 'include'], ['edit', 'audit', 'include'], ['approve', 'audit', 'include'], ['approve', 'photo', 'include'], ['notify', 'approve', 'extend']],
    },
    26: {
        size: [1120, 760],
        actors: [[GS, 70, 220], [AL, 70, 520], ...column([IP, AAO, SAO, DH, AD], 1050, 70, 640)],
        cases: {
            account: ['Update account details', 640, 80], prefs: ['Update notification preferences', 640, 200], data: ['Export own data', 640, 320],
            grad: ['Update graduate profile', 330, 530], edu: ['Add education records', 700, 430], emp: ['Add employment records', 700, 520], ach: ['Add achievements', 700, 610], skills: ['Add skills', 700, 700],
        },
        uses: [...[GS, AL, IP, AAO, SAO, DH, AD].flatMap((a) => ['account', 'prefs', 'data'].map((c) => [a, c])), [GS, 'grad'], [AL, 'grad']],
        rels: [['edu', 'grad', 'extend'], ['emp', 'grad', 'extend'], ['ach', 'grad', 'extend'], ['skills', 'grad', 'extend']],
    },
    27: {
        size: [1000, 600],
        actors: [...column(LEFT, 70, 70, 500), ...column(RIGHT, 930, 100, 470)],
        cases: { dash: ['View dashboard', 500, 190], stats: ['View summaries and charts for the role', 330, 430], notes: ['View notifications', 670, 430] },
        uses: [...LEFT, ...RIGHT].map((a) => [a, 'dash']),
        rels: [['dash', 'stats', 'include'], ['notes', 'dash', 'extend']],
    },
    28: {
        size: [1000, 600],
        actors: [[GS, 70, 130], [AL, 70, 320], [IP, 70, 510], [AI, 930, 330]],
        cases: {
            recs: ['View recommended jobs', 350, 190], cands: ['View recommended talents', 350, 480],
            rate: ['Rate a job match', 690, 70], apply: ['Apply for the job', 690, 190], score: ['Score how well graduate and job fit', 690, 360],
        },
        uses: [[GS, 'recs'], [AL, 'recs'], [IP, 'cands'], [AI, 'score']],
        rels: [['rate', 'recs', 'extend'], ['apply', 'recs', 'extend'], ['recs', 'score', 'include'], ['cands', 'score', 'include']],
    },
    29: {
        size: [900, 560],
        actors: [[GS, 70, 160], [AL, 70, 400]],
        cases: {
            ready: ['Take career readiness assessment', 350, 70], gap: ['View skill gap analysis', 350, 290],
            compare: ['Compare skills with matched jobs', 720, 180], target: ['Map skills to a chosen job', 720, 310], learn: ['Open suggested learning resources', 720, 440],
        },
        uses: [[GS, 'ready'], [GS, 'gap'], [AL, 'gap']],
        rels: [['gap', 'compare', 'include'], ['target', 'gap', 'extend'], ['learn', 'gap', 'extend']],
    },
    30: {
        size: [940, 560],
        actors: column([AAO, SAO, DH, AD], 70, 70, 460),
        cases: { emp: ['View employability report', 380, 160], po: ['View program outcomes report', 380, 400], empx: ['Export report as CSV', 750, 160], pox: ['Export outcomes as CSV', 750, 400] },
        uses: [...[AAO, SAO, DH, AD].map((a) => [a, 'emp']), [DH, 'po'], [AD, 'po']],
        rels: [['empx', 'emp', 'extend'], ['pox', 'po', 'extend']],
    },
};

const t = (x, y, s, size, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" dominant-baseline="middle" ${extra}>${esc(s)}</text>`;

/** Where the line from outside towards an ellipse's centre meets its edge. */
function edge([cx, cy], [x, y]) {
    const [dx, dy] = [x - cx, y - cy];
    const k = 1 / Math.sqrt((dx / RX) ** 2 + (dy / RY) ** 2);

    return [cx + dx * k, cy + dy * k];
}

export function draw({ size: [w, h], actors, cases, uses, rels = [] }) {
    const at = Object.fromEntries(actors.map(([name, x, y]) => [name, [x, y]]));
    const pos = Object.fromEntries(Object.entries(cases).map(([id, [, x, y]]) => [id, [x, y]]));
    // The system boundary: every use case inside it, every actor outside.
    const [xs, ys] = [0, 1].map((k) => Object.values(pos).map((c) => c[k]));
    const box = [Math.min(...xs) - RX - 20, Math.min(...ys) - RY - 16, Math.max(...xs) + RX + 20, Math.max(...ys) + RY + 16];
    const out = [`<rect x="${box[0]}" y="${box[1]}" width="${box[2] - box[0]}" height="${box[3] - box[1]}" fill="none" stroke="#000" stroke-width="1.2"/>`];
    for (const [name, x] of actors) if (x + 24 > box[0] && x - 24 < box[2]) throw new Error(`${name} stands inside the system boundary`);

    for (const [actor, id] of uses) {
        const [x, y] = at[actor];
        const side = pos[id][0] > x ? 24 : -24;
        // Meet the oval at its side, so a line never runs behind its neighbours.
        const [ex, ey] = [pos[id][0] - Math.sign(side) * RX, pos[id][1]];
        out.push(`<line x1="${x + side}" y1="${y}" x2="${ex}" y2="${ey}" stroke="#000" stroke-width="1.1"/>`);
    }
    const labels = [];
    for (const [from, to, kind] of rels) {
        const a = edge(pos[from], pos[to]);
        const b = edge(pos[to], pos[from]);
        out.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#000" stroke-width="1.2" stroke-dasharray="6 5" marker-end="url(#open)"/>`);
        labels.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, `<<${kind}>>`]);
    }
    for (const [label, x, y] of Object.values(cases)) {
        out.push(`<ellipse cx="${x}" cy="${y}" rx="${RX}" ry="${RY}" fill="${FILL}" stroke="${EDGE}" stroke-width="1.5"/>`);
        const lines = wrap(label, 190, 15);
        lines.forEach((l, i) => out.push(t(x, y + (i - (lines.length - 1) / 2) * 17, l, 15)));
    }
    for (const [x, y, s] of labels) out.push(`<rect x="${x - 38}" y="${y - 9}" width="76" height="18" fill="#fff"/>${t(x, y, s, 13)}`);
    for (const [name, x, y] of actors) {
        const body = `M${x} ${y - 14}V${y + 16}M${x - 20} ${y}H${x + 20}M${x} ${y + 16}L${x - 15} ${y + 38}M${x} ${y + 16}L${x + 15} ${y + 38}`;
        out.push(`<circle cx="${x}" cy="${y - 25}" r="11" fill="${FILL}" stroke="${EDGE}" stroke-width="1.5"/><path d="${body}" stroke="${EDGE}" stroke-width="1.5" fill="none"/>`);
        wrap(name, 120, 15).forEach((l, i) => out.push(t(x, y + 52 + i * 17, l, 15)));
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="Times New Roman">`
        + `<defs><marker id="open" markerWidth="12" markerHeight="12" refX="10" refY="6" orient="auto"><path d="M1 1L10 6L1 11" fill="none" stroke="#000" stroke-width="1.2"/></marker></defs>`
        + `<rect width="${w}" height="${h}" fill="#fff"/>${out.join('')}</svg>`;
}

/** Every use case must have someone, or another case, that reaches it. */
export function check() {
    for (const [fig, f] of Object.entries(FIGURES)) {
        for (const id of Object.keys(f.cases)) {
            if (![...f.uses.map((u) => u[1]), ...(f.rels ?? []).flatMap((r) => [r[0], r[1]])].includes(id)) throw new Error(`Figure ${fig}: "${id}" is not connected`);
        }
        if (f.actors.some(([name]) => /^user/i.test(name))) throw new Error(`Figure ${fig}: has a "User" actor`);
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    check();
    const dir = process.argv[2];
    mkdirSync(dir, { recursive: true });
    for (const [fig, figure] of Object.entries(FIGURES)) writeFileSync(join(dir, `fig${fig}.png`), await svgToPng(draw(figure), { scale: 2 }));
    await closeBrowser();
}
