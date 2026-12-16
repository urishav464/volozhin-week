---
name: quick
description: Use for a small change the owner asks for — wording, layout on one screen, a small rule or bug with no schema change — or whenever the owner says «מהיר». One person, one commit, one PR, no agents.
---

# A small change, done small

The bar is the same as for any change; the process is not. Use this when the change touches no
schema, no permission, no personal data and no money. If it turns out to touch one of those,
stop and switch to the `schema-change` skill (and its dedicated review).

## Do

1. **Read only what the change touches.** If you don't know where it lives, read the one
   paragraph of `docs/CODEMAP.md` for that area — not the whole file, not DECISIONS.
2. **Change it yourself.** No plan mode, no mockup, no builder or reviewer agents.
3. **Test what changed:** a unit test for a rule or builder (`src/domain`, `src/exports`,
   `src/screens/**/<name>.test.ts`); for a screen, the one e2e spec that covers it (the map is
   in the `ship` skill). Update a test whose wording changed; never skip one.
4. **Docs only when a reader would be misled:** a line in `docs/GUIDE.he.md` if what the team
   sees changes. DECISIONS only for a real decision (a choice someone could ask about later), in
   two or three lines. No CODEMAP or CONTRACT change for a small change.
5. **Checks:** `npm run typecheck && npm run test:unit && npm run build && npm run scan:pii`,
   plus the touched e2e spec(s):
   `PW_CHROMIUM=/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell npx playwright test tests/e2e/<spec> --trace off`.
6. **One commit, one PR** — follow the `ship` skill from "Commit".

## Keep

- Hebrew UI rules: RTL, gender-neutral («מדריך/ה»), no emoji, a time range in a Hebrew string
  takes an LRM, in JSX a `<bdi dir="ltr">`.
- Never invent content (names, dates, amounts); a threshold the owner hasn't confirmed is «הצעה».
