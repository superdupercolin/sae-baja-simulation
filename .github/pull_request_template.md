<!--
Title: what the change does, in the imperative, under 72 characters
("Move the rear toe link inboard to cut bump steer", not "Fix stuff").

The four sections below are required, each with real content; the "description" check (scripts/pr-description.mjs)
fails the pull request until they are. Check a description before opening: npm run pr:check -- body.md
Comments like this one don't count and can stay or go.
-->

## Why

<!-- The problem or goal, for a reader who wasn't there: what is wrong or missing today, who it affects, and why
now. Link the issue, discussion or earlier pull request. -->

## What changed

<!-- The approach, at the level a reviewer needs to read the diff: the decisions that matter, and the alternatives
you rejected and why. Note anything moved, renamed or deleted. -->

## Risk

<!-- What could break, how anyone would notice, and how to undo it. Name any of these that apply:
- numbers that moved: the test/golden/default-car.json diff, or the "Default results" in CLAUDE.md
- saved data: the profile format, localStorage keys, a database migration (does an older save still load?)
- the MCP tools or /api responses agents rely on
- layout at the widths the end-to-end specs cover (390, 1440, 1900, 2560 and 3840 px)
"Low: documentation only" is a fine answer when it is true. -->

## Testing

<!-- What you ran and what it showed, beyond "tests pass": tests added or changed, numbers before and after,
screenshots of anything visible. Say what you didn't test and why. -->
