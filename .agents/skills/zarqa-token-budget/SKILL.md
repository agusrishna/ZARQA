---
name: zarqa-token-budget
description: >-
  Keeps agent sessions on the ZARQA repo cheap: read less, run quieter
  commands, keep output short, and hand off before the context fills. Use at
  the start of any long ZARQA task, when a session feels slow or close to its
  context limit, or when the user asks to save tokens ("hemat token", "biar
  irit", "compact").
---

# ZARQA token budget

Every line you read or print stays in context for the rest of the session and
is paid for again on each turn. Spend it on decisions, not on bulk text.

## Read less

- Search before reading: `git grep -n` or `rg -n` with a narrow path
  (`functions/services`, `app/seller`, `lib/`), then read only the lines
  around the hit (`sed -n 120,180p file`, or an offset and limit).
- Never read whole generated or vendored files: `package-lock.json`,
  `node_modules/`, `.next/`, `functions/venv/`, `rust/target/`,
  `.rust-local/`, `firestore-debug.log`, emulator exports.
- `docs/GRANDPLAN.md` and `replica/*.md` are long. Grep for the section you
  need (`Pekerjaan terbuka`, `Batas implementasi`, a feature name) instead of
  reading them top to bottom.
- `scripts/phase1-checkout.cjs` is long: grep for the step function by name.
- Do not re-read a file you just edited to check the edit; the edit tool
  already failed loudly if it did not apply.

## Run quieter commands

- Trim output at the source: `pytest -q`, `| tail -20`, `--stat`,
  `git log --oneline -10`, `gh pr view N --json <fields> --jq ...`.
- Emulator runs print a lot. Keep only the summary:
  `firebase emulators:exec ... 2>&1 | tail -25`.
- Long servers (emulators, `next dev`) go to the background; read their log
  only for the ready line or an error.
- `tsc --noEmit` and `eslint` on the changed paths, not the whole repo, while
  iterating; run the full gate once before committing.

## Write less

- Answer in the user's language (Indonesian for this owner), short sentences,
  no recap of what the tools already showed.
- Show diffs or code only when asked or when the user must review them.
- Do not paste logs back; quote the one failing line.

## Keep the session small

- One task per session. When the work changes to something unrelated, start
  a new session (or hand off) instead of carrying the old context along.
- Before compacting, write the state that must survive into the plan or the
  PR description: branch, worktree path, what passed, what is left.
- Delegate broad searches to a subagent and keep only its conclusion.
- Prefer cheaper models for read-only exploration when the tool allows it.

## ZARQA facts worth not rediscovering

Paths below are for the owner's Windows machine; elsewhere, check them first.

- Worktrees live next to the repo (`D:\Project\ZARQA-*`), each with a
  `node_modules` junction to `D:\Project\ZARQA\node_modules`.
- Python: `D:/Project/ZARQA/functions/venv/Scripts/python.exe`; run tests
  from the repo root with `PYTHONPATH=functions`.
- Emulator project `demo-zarqa`; seed with `tsx scripts/seed_emulator.ts`.
- CI quick gate lists its tests in `.github/workflows/verify.yml`; add new
  test files there instead of rediscovering how CI runs them.
