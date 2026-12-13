// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

/** @param {string} dir @returns {string[]} */
function walk(dir) {
  return readdirSync(new URL(`../${dir}`, import.meta.url), { withFileTypes: true })
    .flatMap((d) => (d.isDirectory() ? walk(`${dir}/${d.name}`) : d.name.endsWith('.js') ? [`${dir}/${d.name}`] : []));
}

test('the offline cache lists every source file', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  for (const f of walk('src')) assert.ok(sw.includes(`'${f}'`), `sw.js FILES is missing ${f}`);
});
