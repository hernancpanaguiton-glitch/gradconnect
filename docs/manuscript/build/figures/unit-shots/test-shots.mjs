/**
 * The "test result" picture for each unit-test case, as in the reference
 * manuscript's Appendix D: the test's code in an editor, with a terminal
 * below showing that one test being run and passing.
 *
 * Nothing is staged: each test is really run on its own on this computer
 * (never inside Docker), its real output is captured, and the editor shows
 * the test's real source with its real line numbers. A test that does not
 * pass stops the run.
 *
 * Usage: node figures/unit-shots/test-shots.mjs [U1 U2 ...]
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, closeBrowser } from '../../lib/render.mjs';
import { assertSafeToRunTests } from '../../extract/run-tests.mjs';
import { OUT } from './lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..', '..', '..');
const PHP = 'C:\\Users\\Carlie\\.config\\herd\\bin\\php84\\php.exe';
const VITEST = join(REPO, 'node_modules', 'vitest', 'vitest.mjs');
const MAX_LINES = 26;

const cases = JSON.parse(readFileSync(join(HERE, '..', '..', 'data', 'unit-cases.json'), 'utf8'));
const only = process.argv.slice(2);
const manifestPath = join(OUT, 'manifest-tests.json');
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const stripAnsi = (s) => s.replace(/\u001b\[[0-9;]*m/g, '');

/** Where the test lives, how to run it alone, and where its code starts and ends. */
function locate(ref) {
    const [where, fullName] = ref.split('::');
    if (where.startsWith('Tests.')) {
        // A test run once per data set is named 'test_x with data set "role"';
        // the function is test_x, and PHPUnit picks that one data set with test_x@role.
        const dataSet = fullName.match(/^(\w+) with data set "(.+)"$/);
        const name = dataSet ? dataSet[1] : fullName;
        const filter = dataSet ? `${name}@${dataSet[2]}` : name;
        const file = `${where.replace(/\./g, '/').replace(/^Tests/, 'tests')}.php`;
        const lines = readFileSync(join(REPO, file), 'utf8').split('\n');
        const start = lines.findIndex((l) => l.includes(`function ${name}(`));
        let end = lines.findIndex((l, i) => i > start && /^ {4}}\s*$/.test(l));
        if (start < 0 || end < 0) throw new Error(`cannot find ${name} in ${file}`);
        return {
            file, lines, start, end, language: 'php',
            command: ['php', 'artisan', 'test', file.replace(/\//g, '\\'), dataSet ? `--filter="${filter}"` : `--filter=${filter}`],
            run: () => execFileSync(PHP, ['artisan', 'test', file, `--filter=${filter}`], { cwd: REPO, encoding: 'utf8', stdio: 'pipe' }),
        };
    }
    const itName = fullName.split(' > ').at(-1);
    const lines = readFileSync(join(REPO, where), 'utf8').split('\n');
    const start = lines.findIndex((l) => l.includes(itName));
    const indent = lines[start].match(/^\s*/)[0];
    const end = lines.findIndex((l, i) => i > start && l.startsWith(`${indent}})`));
    if (start < 0 || end < 0) throw new Error(`cannot find "${itName}" in ${where}`);
    return {
        file: where, lines, start, end, language: 'tsx',
        command: ['npx', 'vitest', 'run', where, '-t', `"${itName}"`],
        run: () => execFileSync(process.execPath, [VITEST, 'run', where, '-t', itName], { cwd: REPO, encoding: 'utf8', stdio: 'pipe', env: { ...process.env, NO_COLOR: '1' } }),
    };
}

/** A light, editor-like colouring of one line of PHP or TSX. */
function highlight(line) {
    const out = [];
    const re = /(\/\/.*$|\/\*.*?\*\/|\*.*$)|('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)|(\$\w+)|\b(public|private|protected|function|return|new|fn|use|void|const|let|await|async|true|false|null|foreach|as|if|else|static|class|extends|expect|it|describe|test)\b|(\b\d+\b)/g;
    let last = 0;
    for (const m of line.matchAll(re)) {
        out.push(esc(line.slice(last, m.index)));
        const [tok] = m;
        const color = m[1] ? '#6a9955' : m[2] ? '#ce9178' : m[3] ? '#9cdcfe' : m[4] ? '#c586c0' : '#b5cea8';
        out.push(`<span style="color:${color}">${esc(tok)}</span>`);
        last = m.index + tok.length;
    }
    out.push(esc(line.slice(last)));
    return out.join('');
}

function render(loc, output, id) {
    const shown = loc.lines.slice(loc.start, Math.min(loc.end + 1, loc.start + MAX_LINES));
    const more = loc.end + 1 - loc.start > MAX_LINES;
    const code = shown.map((l, i) => `<div><span class="ln">${loc.start + i + 1}</span>${highlight(l) || '&nbsp;'}</div>`).join('')
        + (more ? `<div><span class="ln"></span><span style="color:#6a9955">// … (test continues)</span></div>` : '');
    const term = output.split('\n').filter((l) => l.trim()).map((l) => {
        const e = esc(l);
        if (/^\s*(PASS|✓)/.test(l) || /\bpassed\b/.test(l)) return `<div style="color:#4ec9b0">${e}</div>`;
        return `<div>${e}</div>`;
    }).join('');
    const name = loc.file.split('/').at(-1);

    return `<html><head><style>
        body{margin:0;width:1200px;height:750px;background:#1e1e1e;font:13px/1.45 Consolas,'Cascadia Mono',monospace;color:#d4d4d4;display:flex;flex-direction:column}
        .bar{background:#252526;height:34px;display:flex;align-items:flex-end;padding-left:8px}
        .tab{background:#1e1e1e;color:#fff;padding:7px 14px;border-top:2px solid #0078d4;font-family:'Segoe UI',sans-serif;font-size:12.5px}
        .crumbs{color:#a0a0a0;padding:4px 16px;font-family:'Segoe UI',sans-serif;font-size:12px}
        .code{flex:1;overflow:hidden;padding:2px 0;white-space:pre}
        .ln{display:inline-block;width:52px;text-align:right;padding-right:18px;color:#858585}
        .panel{height:250px;border-top:1px solid #3c3c3c;background:#1e1e1e}
        .ptabs{display:flex;gap:24px;padding:8px 20px;font-family:'Segoe UI',sans-serif;font-size:11px;color:#9d9d9d;letter-spacing:.5px}
        .ptabs b{color:#e7e7e7;border-bottom:1px solid #e7e7e7;font-weight:normal}
        .term{padding:2px 20px;white-space:pre}
    </style></head><body>
        <div class="bar"><span class="tab">${esc(name)}</span></div>
        <div class="crumbs">${esc(loc.file.replace(/\//g, ' › '))}</div>
        <div class="code">${code}</div>
        <div class="panel">
            <div class="ptabs"><span>PROBLEMS</span><span>OUTPUT</span><span>DEBUG CONSOLE</span><b>TERMINAL</b></div>
            <div class="term"><div style="color:#cccccc">PS D:\\Coding\\Projects\\gradconnect&gt; ${esc(loc.command.join(' '))}</div>${term}<div>PS D:\\Coding\\Projects\\gradconnect&gt; <span style="background:#d4d4d4">&nbsp;</span></div></div>
        </div>
    </body></html>`;
}

assertSafeToRunTests();
mkdirSync(OUT, { recursive: true });
const failed = [];
try {
    const b = await browser();
    for (const c of cases) {
        if (only.length && !only.includes(c.id)) continue;
        try {
            const loc = locate(c.testRef);
            let raw;
            try {
                raw = loc.run();
            } catch (e) {
                throw new Error(`test did not pass:\n${stripAnsi(String(e.stdout ?? e.message)).slice(-400)}`);
            }
            const output = stripAnsi(raw)
                .split('\n')
                .filter((l) => !/Option --colors|^\s*RUN\s|^\s*$/.test(l))
                .join('\n');
            if (!/\b1 passed\b|Tests\s+1 passed/.test(output)) throw new Error(`no single pass in output:\n${output.slice(-300)}`);

            const page = await b.newPage();
            await page.setViewport({ width: 1200, height: 750, deviceScaleFactor: 1 });
            await page.setContent(render(loc, output, c.id), { waitUntil: 'load' });
            await page.screenshot({ path: join(OUT, `${c.id}-test.jpg`), type: 'jpeg', quality: 70 });
            await page.close();
            manifest[c.id] = { file: loc.file, command: loc.command.join(' '), ranOn: new Date().toISOString().slice(0, 10) };
            writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
            console.log(`ok    ${c.id}`);
        } catch (e) {
            failed.push(c.id);
            console.log(`FAIL  ${c.id}: ${e.message.split('\n')[0]}`);
        }
    }
} finally {
    await closeBrowser();
}
console.log(failed.length ? `failed: ${failed.join(' ')}` : 'all test shots captured');
process.exitCode = failed.length ? 1 : 0;
