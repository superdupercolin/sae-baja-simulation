// The pull request description check (scripts/pr-description.mjs): the template as given fails, filled in it passes,
// and a section that is missing, empty or only a placeholder is named.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { checkDescription, SECTIONS } from '../scripts/pr-description.mjs';

const template = fs.readFileSync(new URL('../.github/pull_request_template.md', import.meta.url), 'utf8');
const filled = (fill) => template.replace(/(## (\w[\w ]*)\n\n<!--[\s\S]*?-->)/g, (all, _, name) => `${all}\n${fill(name)}`);
const good = filled((name) => `Real ${name.toLowerCase()} content for this change.`);

test('the template lists the sections the check requires', () => {
  for (const s of SECTIONS) assert.match(template, new RegExp(`^## ${s.name}$`, 'm'));
});

test('the template as given fails, naming every empty section', () => {
  assert.deepEqual(checkDescription(template), SECTIONS.map((s) => `"## ${s.name}" is empty`));
  assert.equal(checkDescription('').length, SECTIONS.length);
  assert.equal(checkDescription(null).length, SECTIONS.length);
});

test('the template filled in passes, comments left in or taken out, with CRLF line ends', () => {
  assert.deepEqual(checkDescription(good), []);
  assert.deepEqual(checkDescription(good.replace(/<!--[\s\S]*?-->/g, '')), []);
  assert.deepEqual(checkDescription(good.replace(/\n/g, '\r\n')), []);
});

test('placeholders and one-word answers are not content', () => {
  for (const filler of ['N/A', 'n/a', 'None', 'TBD', '-', 'Done.']) {
    assert.deepEqual(checkDescription(filled((name) => (name === 'Risk' ? filler : 'Real content for this change.'))),
      [`"## Risk" needs more than "${filler}"`], filler);
  }
  assert.deepEqual(checkDescription(filled((name) => (name === 'Risk' ? 'Low: docs only.' : 'Real content for this change.'))), []);
});

test('headings: level 2 or 3, any case, any order, aliases, other sections between', () => {
  const body = ['### testing', 'Ran npm test and the e2e specs.', '## Notes', 'aside', '## WHAT CHANGES', 'The dock merges two rules.',
    '## Risks', 'Low: a CSS rule moved.', '## Why', 'Stylelint found a repeated selector.'].join('\n');
  assert.deepEqual(checkDescription(body), []);
  assert.deepEqual(checkDescription(body.replace('## Why', '## Motivation')), ['missing the "## Why" section']);
});

test('a section\'s content is only what is outside comments, up to the next heading', () => {
  const body = good.replace(/Real why content for this change\./, '<!-- filled in later -->');
  assert.deepEqual(checkDescription(body), ['"## Why" is empty']);
});
