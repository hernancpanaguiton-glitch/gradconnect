/**
 * Runs one spec file of unit-test screenshots. A case that throws is
 * reported and skipped; the others still run.
 * Usage: node figures/unit-shots/run.mjs specs/login.mjs [U1 U2 ...]
 */
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { closeBrowser } from '../../lib/render.mjs';
import { helpers, loadManifest, saveManifest } from './lib.mjs';

const [specPath, ...only] = process.argv.slice(2);
const name = basename(specPath, '.mjs');
const specs = (await import(pathToFileURL(resolve(specPath)).href)).default;
const manifest = loadManifest(name);
const failed = [];

try {
    for (const [id, fn] of Object.entries(specs)) {
        if (only.length && !only.includes(id)) continue;
        const t = helpers(id, manifest);
        try {
            await fn(t);
            if (!manifest[id].action || !manifest[id].result) throw new Error('needs both an action and a result shot');
            console.log(`ok    ${id}`);
        } catch (e) {
            failed.push(id);
            console.log(`FAIL  ${id}: ${e.message.split('\n')[0]}`);
        } finally {
            await t.close();
            saveManifest(name, manifest);
        }
    }
} finally {
    await closeBrowser();
}
console.log(failed.length ? `failed: ${failed.join(' ')}` : 'all cases captured');
process.exitCode = failed.length ? 1 : 0;
