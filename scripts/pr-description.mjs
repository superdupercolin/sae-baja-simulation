#!/usr/bin/env node
// A pull request's description has the template's four sections (.github/pull_request_template.md), each with real
// content: Why, What changed, Risk, Testing. Run by the "description" check on every pull request
// (.github/workflows/pr.yml), and by hand before opening one:
//
//   npm run pr:check -- body.md        a file
//   gh pr view 12 --json body -q .body | npm run pr:check     standard input
//
// Headings are level 2 or 3, any case, in any order; other sections may sit between them. HTML comments (the
// template's prompts) don't count as content.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const SECTIONS = [
  { name: 'Why', heading: /^why\b/i },
  { name: 'What changed', heading: /^what (changed|changes)\b/i },
  { name: 'Risk', heading: /^risks?\b/i },
  { name: 'Testing', heading: /^(testing|tests|test plan)\b/i },
];
const MIN_CHARS = 12; // "Low: docs only." passes; "N/A" and "-" don't
const EMPTY = /^(n\/?a|none|tbd|todo|-+|\.+)\.?$/i;

// The sections of a description: [{ title, text }] (text without comments, trimmed), in order.
export function sections(body) {
  const text = String(body ?? '').replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?(-->|$)/g, '');
  const out = [];
  let open = null;
  for (const line of text.split('\n')) {
    const h = /^\s{0,3}#{2,3}\s+(.*?)\s*#*\s*$/.exec(line);
    if (h) { open = { title: h[1], lines: [] }; out.push(open); } else if (open) open.lines.push(line);
  }
  return out.map(({ title, lines }) => ({ title, text: lines.join('\n').trim() }));
}

// What is wrong with a description: [] when it passes, else one message per problem.
export function checkDescription(body) {
  const found = sections(body);
  const problems = [];
  for (const s of SECTIONS) {
    const mine = found.filter((f) => s.heading.test(f.title));
    if (!mine.length) { problems.push(`missing the "## ${s.name}" section`); continue; }
    const text = mine.map((f) => f.text).join('\n').trim();
    if (!text) problems.push(`"## ${s.name}" is empty`);
    else if (EMPTY.test(text) || text.replace(/\s+/g, '').length < MIN_CHARS) problems.push(`"## ${s.name}" needs more than "${text}"`);
  }
  return problems;
}

function readBody(file) {
  if (process.env.PR_BODY !== undefined) return process.env.PR_BODY;
  return fs.readFileSync(file ?? 0, 'utf8');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const problems = checkDescription(readBody(process.argv[2]));
  if (!problems.length) {
    console.log(`The description has all ${SECTIONS.length} sections: ${SECTIONS.map((s) => s.name).join(', ')}.`);
  } else {
    const annotate = process.env.GITHUB_ACTIONS === 'true';
    for (const p of problems) console.log(annotate ? `::error title=Pull request description::${p}` : `- ${p}`);
    console.log(`\nThe description needs ${SECTIONS.map((s) => `"## ${s.name}"`).join(', ')}, each with content: see .github/pull_request_template.md.`);
    process.exitCode = 1;
  }
}
