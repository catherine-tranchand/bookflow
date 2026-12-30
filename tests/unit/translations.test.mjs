// Every key used in the code exists, and the three languages have the same keys.
// Run: node --test tests/unit/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const flatten = (obj, prefix = '') => Object.entries(obj).flatMap(([k, v]) =>
  typeof v === 'object' ? flatten(v, `${prefix}${k}.`) : [[prefix + k, v]]);
const load = (lang) => new Map(flatten(JSON.parse(readFileSync(`locals/${lang}/translation.json`, 'utf8'))));
const [fr, en, ru] = ['fr', 'en', 'ru'].map(load);
const variables = (text) => (text.match(/{{\w+}}/g) ?? []).sort().join();

test('all languages have the same keys and variables', () => {
  for (const other of [en, ru]) {
    assert.deepEqual([...other.keys()].sort(), [...fr.keys()].sort());
    for (const [key, text] of fr) assert.equal(variables(other.get(key)), variables(text), key);
  }
});

test('every key used in the code exists', () => {
  const groups = new Set([...fr.keys()].map((k) => k.split('.')[0]));
  const missing = [];
  for (const dir of ['app', 'components', 'constants', 'lib']) {
    for (const file of readdirSync(dir, { recursive: true }).filter((f) => /\.jsx?$/.test(f))) {
      const source = readFileSync(`${dir}/${file}`, 'utf8');
      for (const [, key] of source.matchAll(/['"]([a-zA-Z]+\.[a-zA-Z0-9_]+)['"]/g)) {
        if (groups.has(key.split('.')[0]) && !fr.has(key)) missing.push(`${dir}/${file}: ${key}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});
