# The grid contract (Phase 1), the speaker pool (milestone 2), from placement to arrival (milestone 3), outputs and knowledge (milestone 4), links and מכריכה לכריכה (milestone 5a), sources and the reader (milestone 5ב-1), memorial times and logistics (milestone 5ב-2), the import of 5786, after the week (milestone 6), the speakers rethought (schema v14), and the reset's data foundation (schema v18)

The commands the grid issues, and exactly what each does. **Two implementations must agree on
every line of this file:** the SQL RPCs in `supabase/schema.sql` (the real thing) and
`src/data/engine.ts` (in memory, behind `DemoPort`, so the demo and the decision gate behave
exactly like production). `tests/parity/` runs the same scenarios against both and compares the
resulting state and error codes.

Types are those of `src/domain/types.ts`. Times are minutes since the day column's midnight,
375–1830 — the grid's day opens at 06:15 since v27 (`src/domain/time.ts`), and the staff's clock, the rota's tables, since v32; a range is half-open `[start, end)`.

## Actors and permission

Every command runs as a signed-in member of the edition (`app.my_role(edition)` not null), else
`not_member`. Roles: `admin`, `content`, `logistics` and (v22) `logistics_staff` — «צוות לוגיסטיקה»,
who are logistics in every rule below (`app.is_logistics_role` ≡ `isLogisticsRole`) and alone decide payments («v22» at
the end of this file). **Logistics may not issue any command of the
grid or the pool** (`forbidden`) — what logistics may do is said where it is: `set_paid`, a
transport's details (`get/set_transport_details` — since v18 from the request on, while it is
`pending` or `approved`; before, approved only), the rota, `set_transport_driver` (v18; from v18 to v21 also
`decide_payments` — since v22 `logistics_staff`'s alone), and since v21 `set_escort`, the roster and מכריכה לכריכה's
registration (the window, placing, the sign-up link — «v21» at the end of this file). An `archive`-kind or `archived`-status
edition refuses every command from non-admins (`archived`).

`actor` = the caller's `members.id`. "Owner or admin" = the approach's `owner_member_id` is the
actor, or the actor is admin of the edition. An approach nobody holds (`owner_member_id` null — an
admin sent the speaker back to the pool) is no one's: only an admin passes "owner or admin" for it
(v6 made the SQL say so; the engine always did). **v28:** for a pitch, a groupmate of that owner in
their group's slot passes too; for a closed lesson, the slot's whole group («v28», at the end). **v29:** "owner" is
any of its handlers — the owner's content group and the second too — but in `hand_over` and `set_second_handler` («v29», at the end).

## Invariants (enforced by the database itself, mirrored by the engine)

| Name | Rule | Code |
|---|---|---|
| one handler | `approaches` unique on `(edition_id, speaker_id)` | `approach_owned` (when someone else holds it) |
| room | two non-cancelled lessons of an edition never share a room at overlapping times — drafts included | `room_taken` |
| speaker | a speaker is never in two **closed** lessons at overlapping times (lead or co) | `speaker_busy` |
| pitch | `pitches` unique on `(lesson_id, approach_id)` | (revive, never duplicate) |
| bounds | `375 ≤ start < end ≤ 1830` (v27; 390 before), both multiples of 5, `day` 0–4 | `bad_shape` |
| closing | a closed `lesson`-kind lesson has ≥1 speaker, each `vetted='approved'` with known gender | `not_vetted` / `gender_unknown` |
| version | every update of a lesson/approach that carries a `version` must match it; a successful update increments it | `stale` |

"Lesson row" = a `grid_rows` row of kind `lesson` that is active on the day (its `days` include
it, and the edition's window — Sunday from `first_day_from`, Thursday until `last_day_until` —
does not exclude it; see `rowActive` in `src/grid/layout.ts`).

## Commands

### `propose(edition, speaker, target, mode)` → `{ lesson_id, pitch_id }`

"This speaker, for this cell" — the call comes after it (v14: `setStatus` records its result). `target` is
either `{ lesson_id }` (an existing draft) or `{ day, start_min, end_min, room_id | null }` (a cell). `mode` is
`self` (default) or `offer` (put the speaker forward to their current owner).

1. Speaker must exist and not be `retired` → else `speaker_retired`.
2. Target lesson:
   - `{ lesson_id }`: must be a non-cancelled `lesson`-kind lesson of the edition in state
     `draft` → else `cell_closed`.
   - a cell: the range must lie within one lesson row of that day → else `outside_grid`.
     `room_id null` = the edition's default room; a room of another edition → `bad_shape`
     (as in `move_lesson`). If a draft with exactly that
     `(day, start, end, room)` exists, use it; else create a draft there (the room invariant may
     refuse with `room_taken`).
3. Approach for `(edition, speaker)` (v14 — placing a speaker is not calling them):
   - none → create `{ owner = actor, status = 'claimed' }` («לפני שיחה»), logged;
   - owner null (sent back to the pool) → the actor takes it as `claim` does: `owner = actor`,
     `offered_to = null`, `version + 1`, its status as it was;
   - owned by the actor → nothing is written;
   - owned by someone else: `mode = self` → `approach_owned`; `mode = offer` → use THEIR approach
     as it is (`proposed_by = actor` on the pitch).
4. The pitch is always `candidate` (v14): where the call stands is the approach's status, and the
   instructor's approval is asked only by `close_lesson`. The speaker's vetting is not checked here.
5. If a pitch `(lesson, approach)` exists: live (`candidate`/`approached`) → left as it is; dead
   (`declined`, `withdrawn`, `superseded`) → revived as `candidate`, `proposed_by = actor`.
   `accepted` cannot occur on a draft.
6. Return the lesson and pitch ids.

### `unpropose(pitch)`

Owner-of-the-approach, the pitch's proposer, or admin. Pitch must be live → else no-op.
Sets it `withdrawn`. Then, if its lesson is a draft that is **plain** (no live pitches left,
no title, `parallel_reason` null, it is exactly one lesson row in the default room) the draft is
deleted, giving the cell back.

### `set_pitch(pitch, state)` — `state ∈ {candidate, approached, declined}`

Owner or admin (`forbidden`); the lesson a draft (`cell_closed`); a pitch neither live nor declined → no-op.
No vetting check (v14: `close_lesson` is the one gate). **«החזרה לתהליך»** is this one command: a `declined`
pitch set back to `candidate` or `approached` while its approach is `declined` also sets the approach
`claimed` («לפני שיחה»), `version + 1`, logged. Under a live approach the pitch alone comes back; declining a
pitch leaves the approach as it is.

### `close_lesson(pitch)`

Owner or admin. The pitch must be live (a `candidate` closes as an `approached` one does) and its lesson a
draft (`cell_closed` otherwise).
1. Not retired (`speaker_retired`), vetted (`not_vetted` — **the one vetting gate**, v14: placing a speaker,
   the call and its result never ask for it), gender known (`gender_unknown`).
2. Lesson → `closed`; `lesson_speakers (lesson, speaker, 'lead')`. The speaker invariant may
   refuse with `speaker_busy` (then nothing changes).
3. This pitch → `accepted`; other live pitches **on this lesson** → `superseded`; other live
   pitches **of this approach** on other lessons → `withdrawn`.
4. Approach status → `positive`.

### `reopen_lesson(lesson)`

Owner-of-the-lead-speaker's-approach or admin. Closed → draft. If `approval = 'approved'` and the
actor is not admin → `approved_locked`; (v25) if the transport is arranged (`transport_arranged`) and the actor is not
admin → `transport_arranged`; if `paid_at` is set → `paid_locked`, for everyone (money
that went out is not erased with the speaker: «שולם» is undone first). Deletes its
`lesson_speakers`; its `accepted` pitch → `approached`. Does not change times, title, category,
audience or teaching time. **Its stages start over** — they belonged to the speaker who leaves
(«From placement to arrival»): the lesson's `transport_details` row is deleted, and every stage
column goes back to its default (`pay_amount` null, `transport` none, `transport_arranged` false (v25), `approval` none,
`approval_note approved_by approved_at confirm_sent_at confirm_sent_by` null, `needs_reconfirm`
false, `escort_roster_id` null, `self_intro` false, `escort_note` null, `sources_kind` pending,
`print_when` none, `sources_note presentation_url` null, `in_reader` false). So whoever closes the
lesson next — another member, another speaker — never inherits the last speaker's pickup address,
approved amount or «נשלחה».

### `move_lesson(lesson, day, start_min, end_min, room_id)`

Owner or admin for a closed lesson; any content member for a draft. Bounds and
lesson-row containment as in `propose` (a range may span several consecutive lesson rows of
the day — a merged lesson moved whole). Room and speaker invariants apply (`room_taken`,
`speaker_busy`). A closed lesson whose message was sent is flagged by the reconfirm rule
(«From placement to arrival»). Increments `version`.

### `reshape(edition, day, row_start, op, …)`

Content or admin. Acts on the lesson row of `day` that starts at `row_start`.
The two splits act on the row's **cell** (v13): the row widened to every non-cancelled lesson
that overlaps it (`cellSpan`, `src/domain/shape.ts`) — a merged lesson is split whole, from
either of its rows, never with one-row drafts beside it.
- `split_parallel(count ∈ {2,3}, reason)`: make the cell hold `count` lessons covering the whole
  cell, each in a different room. Existing non-cancelled lessons covering exactly the cell count;
  new drafts of the cell's length go to the rooms free of every lesson overlapping the cell, in
  `rooms.sort` order, with `parallel_reason = reason`. Not enough free rooms → `room_taken`.
  `reason` must be non-empty → `bad_shape`.
- `split_time(parts[])`: `parts` are minutes, at least two, each ≥ 15 and a multiple of 5,
  summing to the cell's length, and each part starting inside a lesson row and ending inside one
  (as `move_lesson` asks of a range; `timeSplitOk`) → else `bad_shape`. A lesson in the cell's range
  that sticks out of it (a parallel draft moved to start or end outside it) → `bad_shape` — it is
  never deleted whole (`sticksOut`). A closed lesson or a memorial slot anywhere in the cell →
  `cell_closed`. Result: one draft per part in the default
  room, back to back from the cell's start. Live pitches of the drafts that were in the cell move
  to the FIRST part (deduplicated per approach); the old drafts are deleted.
- `merge_next()`: the row's single lesson (a draft or closed; create a plain draft if the row is
  free) is extended to the end of the next lesson row of that day (the nearest lesson row
  starting at or after its end). Any closed lesson in the swallowed range → `merge_blocked`.
  Drafts in the swallowed range: their live pitches move onto the extended lesson (deduplicated),
  then they are deleted. Room and speaker invariants apply. A closed lesson that changes time
  with `confirm_sent_at` set → `needs_reconfirm` (the reconfirm rule).
- `reset()`: the lessons overlapping the row: any closed → `cell_closed`. Otherwise all are
  deleted; if they held live pitches, one plain draft is created on the row (default room)
  carrying them (deduplicated per approach). A merged lesson that started on this row is reset to
  this row.

### `update_lesson(lesson, version, patch)`

`patch ⊆ { title, category_id, audience, teach_min }`. Content or admin. A memorial slot →
`memorial_slot` (v11). Version must match
(`stale`). `title` and `audience` are trimmed; an empty one becomes null. `teach_min` must be > 0 and ≤ the lesson's length → `bad_shape`. Increments
`version`. A new title or teaching time after the message was sent → the reconfirm rule.

## Errors

Exactly the codes above and those of «The speaker pool» below, each with a Hebrew message in
`src/errors.ts`:
`not_member forbidden archived speaker_retired approach_owned not_vetted gender_unknown room_taken
speaker_busy cell_closed merge_blocked bad_shape outside_grid approved_locked paid_locked stale` — and (v25)
`transport_arranged`, `reopen_lesson`'s for a non-admin while the transport is arranged, and `move_lesson`'s for a
non-admin moving it to another day or start.
SQL raises them as `raise exception using message = '<code>', errcode = 'P0001'` (constraints
are caught and re-raised under their code), so PostgREST returns the code as the error message.

## RPC signatures (PostgREST, schema `public`)

All `SECURITY DEFINER` functions that check the caller themselves (DECISIONS, phase 1 §5) — `load_week` alone is `SECURITY INVOKER`, so RLS decides what it returns — granted to `authenticated` only.
Parameter names are part of the contract — `SupabasePort` calls them by name.

| RPC | Parameters | Returns |
|---|---|---|
| `load_week` | `p_edition bigint` | `jsonb` — the `Week` shape of `src/domain/types.ts` (keys `edition rows rooms categories speakers approaches slotAvailability lessons lessonSpeakers pitches team roster escortTicks`; `roster` since v7, `escortTicks` since v9, `slotAvailability` since v14 in place of `availability`) |
| `propose` | `p_edition bigint, p_speaker bigint, p_lesson bigint` (null for a cell), `p_day int, p_start int, p_end int, p_room bigint` (null = default room), `p_mode text` (`self`/`offer`) | `jsonb {lesson_id, pitch_id}` |
| `unpropose` | `p_pitch bigint` | `void` |
| `set_pitch` | `p_pitch bigint, p_state text` | `void` |
| `close_lesson` | `p_pitch bigint` | `void` |
| `reopen_lesson` | `p_lesson bigint` | `void` |
| `move_lesson` | `p_lesson bigint, p_day int, p_start int, p_end int, p_room bigint` | `void` |
| `reshape` | `p_edition bigint, p_day int, p_row_start int, p_op text, p_count int, p_reason text, p_parts int[]` (unused ones null) | `void` |
| `update_lesson` | `p_lesson bigint, p_version int, p_patch jsonb` | `void` |

`load_week` is a function (not a set of table reads) so the grid loads in one round trip; it
returns only what the caller's RLS lets them see, and never a contact detail.

# The speaker pool (milestone 2, schema v6)

The same two implementations: the SQL functions of `supabase/schema.sql` «Milestone 2» and
`src/data/engine.ts` (behind `DemoPort`, through `src/data/demoSpeakers.ts`); `tests/parity` runs
the same scenarios on both. As in the grid, `authenticated` has SELECT only on `speakers`,
`speaker_contacts`, `approaches` and `slot_availability` (v14; `availability` before); every write below is
a `SECURITY DEFINER` function in `public` (`search_path = ''`) that checks the caller.

## Text and lists (what both sides accept)

| Rule | Detail | Code |
|---|---|---|
| one line | runs of ASCII whitespace → one space, trimmed; empty → null; counted in characters (code points) | `bad_value` past the limit |
| a block (notes) | CRLF → LF, ASCII whitespace trimmed at both ends | `bad_value` past the limit |
| limits | name 120 · disambiguator 60 · title 40 · affiliation 120 · bio_short 400 (block) · topic 40, at most 10 · hand-over note 200 · a call's note (`set_approach_status`) 5000 (block; v30, before: a line of 200) · vetting note 300 · availability note 120 · phone 40 · email 120 · secretary_note 300 (block) · contact notes 1000 (block) | `bad_value` |
| name | required; its key (`app.name_key`) must not be empty | `name_required` |
| title | null, or one of the edition's `settings.titles` (a non-empty array of strings), else ד״ר · פרופ׳ · הרב · הרבנית · עו״ד · הרב ד״ר · הרבנית ד״ר (`DEFAULT_TITLES` ≡ `app.titles`; the last three v17) | `bad_value` |
| gender | `m`, `f` or null (unknown) — what someone chose, **never guessed** | `bad_value` |
| contact_pref | `phone`, `whatsapp`, `email`, `secretary` or null | `bad_value` |
| topics | a JSON array of strings (or absent/null = none); empty ones and repeats (the first kept) dropped | `bad_value` |
| phone | at least 6 digits | `bad_phone` |
| contact email | `^[^ @]+@[^ @]+\.[^ @]+$`, kept as typed | `bad_contact_email` |

**Similar names.** Two name keys are *similar* when pg_trgm's `similarity(a, b) ≥ 0.6` — inclusive,
like pg_trgm's `%` operator («הצעה», `app.similar_threshold()` = `SIMILAR_THRESHOLD`). `src/domain/trigram.ts` is pg_trgm's similarity
in the browser (lower-case; words of letters and digits; each padded «␣␣word␣»; distinct
trigrams; shared / (a + b − shared), a 4-byte float).

**A closed lesson stands.** A speaker teaching a closed lesson in a **live real** edition (kind
`real`, status ≠ `archived`) cannot be un-approved, have the gender cleared or be retired
(`lesson_closed`). An archive, an archived edition and a practice or demo week pin nothing in the
pool. An approach with a closed lesson **in its own edition** can only be `positive` (any kind).

**The pool's record is cross-year.** Who may rewrite a speaker's own fields (`update`) is decided by
the same editions the contacts rule counts: a global admin anywhere; otherwise only in a real,
non-archived edition. A practice or demo edition (anyone there may claim any pool speaker) and an
archived one give no right over the pool.

## Reads

### `matches(name)` — `speaker_matches(p_name)` → `jsonb[]`

Any member (`not_member`). The key of `name`; empty → `[]`. Every speaker (retired too) whose key
is the same (`match = 'same'`) or similar (`'similar'`), same first, then by similarity, at most
20. Fields: `id title name disambiguator gender affiliation vetted retired match similarity`.

### `contacts(speaker)` — `get_speaker_contacts(p_speaker)` → `jsonb | null`

`SECURITY INVOKER`: read through the policy `speaker_contacts_read`, whose predicate is
`app.may_see_contacts(speaker)` — a **global admin**, or whoever handles the speaker (owns its
approach, as content or admin) in a **real, non-archived** edition (unchanged from v3). Anyone else
gets null; no row yet → four nulls. Never in `load_week`, never in Realtime.

### `history(speaker)` — `speaker_history(p_speaker)` → `jsonb[]`

Any member. The speaker's closed lessons in editions of kind `real` or `archive` (not practice or
demo): past years (an `archive` edition, or one whose status is `archived`) for every member; a live
edition only when the caller can see it (`app.can_see_edition`, as the `lessons` policy). Fields
`edition_id edition_label edition_kind start_date day start_min end_min title category role`, newest
edition first. No contact, no payment.

### `activity(speaker)` — `speaker_activity(p_speaker)` → `jsonb[]`

Any member. Newest first, at most 200: the speaker's own events (any edition) and the
`approaches` / `pitches` rows about them in editions the caller can see. Ids, states, field names
and short notes only — never a contact value. (The demo logs the pool's commands only.)

## Commands

### `create(edition, fields, {claim, approve, confirmed})` — `create_speaker` → `{speaker_id, approach_id}`

Content or admin of the edition (`not_member` / `forbidden` / `archived`, as `app.require_editor`).
In this order:
1. name (`bad_value`, `name_required`), disambiguator, title, gender, affiliation, bio_short,
   topics, contact_pref — each cleaned and checked as above.
2. `approve` by anyone but a global admin → `forbidden`.
3. Search first: the same key **and** the same disambiguator (null = '') → `speaker_exists`; the
   same key with no disambiguator given → `disambiguator_required`; unless `confirmed`, the same
   key or a similar one → `speaker_similar`.
4. Insert: `vetted = 'approved'` (`vetted_by` = the global admin) when `approve`, else `pending`;
   `created_by` = actor. Logged (`speakers insert`). (Storage only, not in a Week: from a `demo`
   edition the row's `source` is `synthetic`, so `unseed_gate.sql` removes it with the gate.)
5. `claim` → an approach in the edition, owner = actor, status `claimed`.

### `update(edition, speaker, version, patch)` — `update_speaker` → `void`

Content or admin of the edition; the speaker must exist (`stale`); the actor is a global admin, or
the edition is real and not archived and the actor owns the speaker's approach there or is admin
there (`not_handler` — also for anyone in a practice, demo or archived edition); `version` must
match (`stale`). Keys present in `patch` (null clears; unknown keys ignored): those of `create`,
and `retired` (a JSON boolean, `bad_value`; a global admin's, `forbidden`). A new key/disambiguator: taken by another speaker →
`speaker_exists`; the key taken and no disambiguator → `disambiguator_required`. Clearing the
gender or retiring under a live closed lesson → `lesson_closed`. Nothing changed → no-op;
else `version + 1`, logged with the changed field names.

### `vet(speakers[], state, note)` — `vet_speakers` → `void`

A global admin (`forbidden`); `state ∈ {approved, rejected, pending}` (`bad_value`). Each id in
ascending order, all or nothing: missing → `stale`; not `approved` under a live closed lesson →
`lesson_closed`; already that state with that note → unchanged; else `vetted`, `vetted_note`,
`vetted_by`, `vetted_at`, `version + 1`, logged (`speakers vet`, no edition).

### `setContacts(speaker, {phone, email, secretary_note, notes})` — `set_speaker_contacts` → `void`

Any member (`not_member`); the speaker must exist (`stale`); `may_see_contacts` (`contacts_hidden`).
All four replaced (null clears); nothing changed → no-op; logged with the field names only.

### `claim(edition, speaker)` — `claim_speaker` → approach id

Content or admin; the speaker exists and is not retired (`speaker_retired`). No approach → one,
owner = actor, `claimed`; owner null → the actor takes it (`version + 1`); the actor's → as is;
someone else's → `approach_owned` (also when two claim at once: one wins).

### `setStatus(approach, version, status, note)` — `set_approach_status` → `void`

The call's result, from the lesson panel, «המרצים שלי» or the speaker sheet. The approach must exist
(`stale`); editor of its edition; owner or admin (`not_handler`); version (`stale`);
`status ∈ {claimed, approached, positive, declined, no_answer}` (`bad_value`); note. Any status for any
speaker — v14 dropped `not_vetted` here (the approval is `close_lesson`'s). Anything but `positive` with a
closed lesson in the edition → `lesson_closed`. The same status and no note → no-op. `declined`: the
approach's live pitches → `declined`. `version + 1`; logged with the note (with `positive`, the lesson's topic
and the answer about volunteering, as the instructor asked). `claimed` is «החזרה לתהליך» for a declined
speaker placed again (a live pitch); one whose pitch was declined comes back through `set_pitch`.

### `handOver(approach, to, note)` — `hand_over` → `void`

The approach must exist (`stale`); editor of its edition. **Admin** of the edition: owner := `to`
(null = back to the pool), any pending offer cleared. **Owner**: `offered_to := to` (null withdraws
the offer). Anyone else → `not_handler`. `to` must be an active content or admin member of the
edition (or of every edition), and not the owner offering to themselves → `bad_member`. No
change and no note → no-op; else `version + 1`, logged with the note.

### `answerHandOver(approach, accept, note)` — `answer_handover` → `void`

The approach must exist (`stale`); editor of its edition; an offer waiting for the actor, else
`stale`. Accept → owner := actor; either way `offered_to := null`, `version + 1`, logged.

### `setSlotAvailability(edition, speaker, day, row, kind, note)` — `set_slot_availability` → `void` (v14)

One slot — a lesson row in play on a day — is `can` («יכול/ה»), `cannot` («לא») or unknown (`kind` null: no
row). Any editor of the edition marks it: no approach is needed, and it is not only the handler's. In this order:
1. editor of the edition (`not_member` / `forbidden` / `archived`, as `app.require_editor`);
2. the speaker exists and is not retired (`speaker_retired`);
3. `day` 0–4 (`bad_value`);
4. the row is one of that day's lesson rows (`app.lesson_rows` ≡ `activeLessonRows`, `src/domain/availability.ts`)
   — a fixed or kk row, another edition's row, Sunday before the opening, Thursday after the close →
   `outside_grid`;
5. `kind ∈ {can, cannot, null}` (`bad_value`);
6. the note: one line, ≤ 120 (`bad_value` — checked even when `kind` is null, which then drops it).

Then `kind` null deletes the row (none: no-op); the same kind and note → no-op; else the row is written,
`updated_by` = actor. Only a change is logged: `approaches · availability`, under the speaker's approach in the
edition (or none), detail `{speaker, day, start, end, kind}` — never the note (one emptied in the sheet must not
live on in the log) — so `activity`
finds it by `detail.speaker` as before.

`slot_availability` (`id, edition_id, speaker_id, day, row_id → grid_rows on delete cascade, kind, note,
updated_by, updated_at`, unique per edition, speaker, day and row) is read by the edition's whole team
(`app.can_see_edition`), in `load_week` as `slotAvailability: [{id, speaker_id, day, row_id, kind, note,
updated_by}]`, and in Realtime. What a lesson or a cell fits — over every row it covers: «לא» if any is «לא»,
«יכול/ה» only if every one is — is the browser's (`slotFit`). A row a later window leaves out keeps its mark; the
screens read only the rows in play.

v13's ranges per approach and part of a day were converted once, by `schema.sql` (v14): for each approach, day
and lesson row in play, `cannot` when a «לא» range overlaps the row, else `can` when a «יכול/ה» range covers the
whole row, else nothing; the range's note copied onto each row; no activity row written. Then the old table and
`set_availability` were dropped.

**Since v18 a call is no longer one slot only.** `setAvailabilityRanges` — `set_availability_ranges` («v18», at the end
of this file) writes whole days at once from time ranges, by the conversion's rule above: the same rows, the one
store. It logs one `approaches · availability` line per call, with another detail (`{speaker, days, ranges, marked,
rest}`); `activity` returns both shapes (it matches `detail.speaker`). `set_slot_availability` is as it was.

## Errors (the pool)

`speaker_exists disambiguator_required speaker_similar not_handler lesson_closed bad_member
contacts_hidden bad_phone bad_contact_email name_required bad_value` — plus the grid's
`not_member forbidden archived stale not_vetted speaker_retired approach_owned`.

## RPC signatures (the pool)

| RPC | Parameters | Returns |
|---|---|---|
| `speaker_matches` | `p_name text` | `jsonb` |
| `create_speaker` | `p_edition bigint, p_fields jsonb, p_claim boolean, p_approve boolean, p_confirmed boolean` (all three default false) | `jsonb {speaker_id, approach_id}` |
| `update_speaker` | `p_edition bigint, p_speaker bigint, p_version integer, p_patch jsonb` | `void` |
| `vet_speakers` | `p_speakers bigint[], p_state text, p_note text` | `void` |
| `get_speaker_contacts` | `p_speaker bigint` (invoker) | `jsonb` or null |
| `set_speaker_contacts` | `p_speaker bigint, p_phone text, p_email text, p_secretary_note text, p_notes text` | `void` |
| `speaker_history` | `p_speaker bigint` | `jsonb` |
| `speaker_activity` | `p_speaker bigint` | `jsonb` |
| `claim_speaker` | `p_edition bigint, p_speaker bigint` | `bigint` |
| `set_approach_status` | `p_approach bigint, p_version integer, p_status text, p_note text` | `void` |
| `hand_over` | `p_approach bigint, p_to bigint, p_note text` | `void` |
| `answer_handover` | `p_approach bigint, p_accept boolean, p_note text` | `void` |
| `set_slot_availability` | `p_edition bigint, p_speaker bigint, p_day integer, p_row bigint, p_kind text, p_note text` (default null) — v14, in place of `set_availability` | `void` |
| `set_availability_ranges` | `p_edition bigint, p_speaker bigint, p_days integer[], p_ranges jsonb, p_rest text` (default null) — v18 («v18», below) | `integer` |

`load_week` (v6) also returns each speaker's `disambiguator contact_pref vetted_by vetted_note
version` and each approach's `offered_to` — still never a contact detail.

# From placement to arrival (milestone 3, schema v7)

A closed lesson's stages: payment and transport (with an approval — the instructor's, and since v18
also the edition's admins' or its logistics members': one is enough), the summary
message to the speaker, the escort, the sources. The same two implementations: the SQL functions
of `supabase/schema.sql` «Milestone 3» and `src/data/engine.ts` (behind `DemoPort`); the cleaning
rules are `src/data/stageRules.ts` in the browser. `tests/parity` runs the same scenarios on both.
`lessons` stays SELECT-only for a browser; every write below is a `SECURITY DEFINER` function in
`public` (`search_path = ''`) that checks the caller.

"Handler" = the owner of the approach of the lesson's **lead** speaker in the edition
(v29: or their content group, or its second handler — `app.is_handler`); a closed lesson has one. "Handler or admin" = that member, or an admin of
the edition — or, v28, a member of the slot's group (`app.require_handler`: `not_closed` for a lesson that is not closed, then
`not_handler`). A lesson the command names that does not exist (or is cancelled) → `stale`.
Every successful lesson write increments `version` and sets `updated_by`.

## The reconfirm rule (all commands)

A **closed** lesson whose `confirm_sent_at` is set gets `needs_reconfirm = true` when a command
changes what the message says: `day start_min end_min room_id title teach_min pay_amount`, or
when it becomes closed again with its message still marked (`reopen_lesson` clears the mark, so
only a hand edit gets there: a lesson closed again after a reopen has a first message to send,
not a reconfirm). A write that sets a **new** `confirm_sent_at` (the message re-sent) is the one
exception. In SQL this is one trigger (`app.lessons_reconfirm`, so it holds for any write path —
the SQL Editor too); in the engine, one check after every command (`Engine.reconfirm`). Drafts are
never flagged. Only `mark_confirm_sent` clears the flag.

`{{תאריך}}` and `{{יום}}` come from the edition's opening Sunday, so moving `editions.start_date`
from one date to another (or back to TBD) flags every closed lesson of the edition whose message
was sent, with `version + 1` (`app.editions_reconfirm`, a trigger on `editions` — the «מחזור» tab
writes the row directly; `DemoSettings.updateEdition` in the demo). Setting a date that was TBD
flags nothing: no message carried one.

## Text and values (what both sides accept)

| Rule | Detail | Code |
|---|---|---|
| amount | `null` (none asked: a volunteer, or not decided — never a default), or a whole number 1–100000 (a typo guard, «הצעה») | `bad_amount` |
| transport | `none`, `one_way`, `round_trip` | `bad_value` |
| decision | `approved` or `rejected`; note one line ≤ 300 | `bad_value` |
| escort | a `roster` row **of the lesson's edition**, or null; `self_intro` a boolean; note a block ≤ 300 | `bad_escort` / `bad_value` |
| sources | kind `pending sheet presentation sheet_presentation sheet_video none other`; print_when `none before same_day`; note a block ≤ 500; `in_reader` a boolean, stored **false** for `pending`, `none` and `presentation` (nothing to print) | `bad_value` |
| presentation_url | null, or one line ≤ 500 matching `^https?://[^ ]+$` (case-insensitive) | `bad_url` |
| transport details | pickup_address ≤ 200, pickup_time ≤ 60 (as the team writes it), driver_name ≤ 80 — one line each; driver_phone ≤ 40 with ≥ 6 digits; `arranged` true/false (null = false); v18: `pickup_min` null or a whole number 0–1830 (`set_transport_request` only) | `bad_value` / `bad_phone` |
| template | a block ≤ 4000; empty removes it | `bad_value` |
| duty phrases | a JSON array of `{when, text}`: `when` ∈ `always self_intro escort_intro transport memorial`, `text` one line ≤ 200; empty texts and repeats (the first kept) dropped; at most 30; empty removes them | `bad_value` |

## Commands

### `setPayment(lesson, version, amount, transport)` — `set_payment` → `void`

Editor (`app.require_editor`: logistics `forbidden`, an archive `archived` for non-admins);
handler or admin; `version` (`stale`); amount and transport (above). The same amount and transport
as stored, and the approval not `rejected` → no-op. A lesson marked paid (`paid_at` set) keeps its
amount: a different one (null included) → `paid_locked` — «שולם» is undone first (`setPaid`, by
logistics or an admin), so a new amount is never shown as paid; the transport may still change.
Otherwise: `pay_amount`, `transport`;
`approval` := `none` when nothing is asked (amount null and transport `none`), else `pending`;
`approval_note`, `approved_by`, `approved_at` := null. So changing an approved request sends it
back for approval, and asking a rejected one again re-opens it. Transport `none` deletes the
lesson's transport details (and so does `reopen_lesson`: they were the speaker's).

### `decidePayments(items[{lesson, version}], decision, note)` — `decide_payments` → `void`

**Who (v22; v18–v21 an edition's admin or logistics member as well; a global admin only before v18):** a global
admin, in any edition — or, lesson by lesson, a member whose **own row of that lesson's edition** (`members.edition_id`
= it, active) is **«צוות לוגיסטיקה»** (`logistics_staff`) while the edition is `real` and not `archived`. Never an
all-editions row, and never `app.my_role` (which prefers one): a staff row is per edition. An edition's admins and its logistics trainees see the
requests (the Week, and the transports' read) and decide none. Until the transports are logistics' own, the transport
asked with a payment is approved by the same decision. One approval is enough; nothing asks for a second. In this order:
1. no active membership at all → `not_member`;
2. decision (`bad_value`); `p_lessons` and `p_versions` of one length (`bad_value`); the note — for every member alike:
   there is no gate before the lessons (the v22 review), so a member's empty batch is nothing (`ok`);
3. each item in ascending (lesson, version) order, all or nothing: the lesson missing → `stale`;
   the caller not a global admin and with no active `logistics_staff` row **of this lesson's edition**, or that
   edition a practice, demo, archive or archived one → `forbidden` (so content, logistics, an edition's admin, the
   staff of another edition, an all-editions staff row, and an archived edition's own «צוות לוגיסטיקה», are refused
   here); then the lesson at another version, not
   `pending`, or not `closed` → `stale` (the queue on screen is out of date; an amount changed since
   is never approved unseen; a draft's request is no one's — `reopen_lesson` clears it, so only a
   hand edit leaves one).

Sets `approval`, `approval_note`, `approved_by` and `updated_by` (the caller's member row **for that
lesson's edition** — `app.my_member_id`), `approved_at`; `version + 1`. That is a change for one
caller: a global admin who also has a member row in the lesson's edition is recorded by that row
now (before v18, `approved_by` was always their all-editions row; `updated_by` already was the
edition's), so the payment stage may name them by the edition row's `display_name`. Nothing else about it changed
in v18: `set_payment` still sends a changed request back to `pending`, `mark_confirm_sent` still
waits for the decision, `reopen_lesson`'s `approved_locked` is still lifted by an admin of the
edition only. (The approvals screen is still the global admins': v18 changed the rule, no screen.) The browser's
twin of the rule is `mayDecide` (`src/domain/approvals.ts`): the buttons and the header's badge (`approvalsBadge`)
follow it; who reads the transports is `maySeeTransports`, a rule of its own since v22.

### `markConfirmSent(lesson, version)` — `mark_confirm_sent` → `void`

Editor; handler or admin; `version`; approval `pending` → `approval_pending`, `rejected` →
`approval_rejected` (DESIGN: no summary while a payment or transport waits). Sets
`confirm_sent_at = now`, `confirm_sent_by`, `needs_reconfirm = false` — every time (sending again
refreshes it).

### `setEscort(lesson, version, {roster_id, self_intro, escort_note})` — `set_escort` → `void`

An escort writer — since v21 any admin, content **or logistics** member of the edition
(`app.require_escort_writer`: `not_member`; an archive or archived edition its admins' alone, `archived`; before v21
`app.require_editor`, which refused logistics `forbidden`); the lesson closed (`not_closed`) — a memorial slot an admin's
(`forbidden`) with a plan placed (`no_plan`); `version`; values (above). Nothing changed → no-op.

### `setSources(lesson, version, {sources_kind, print_when, sources_note, presentation_url, in_reader})` — `set_sources` → `void`

Editor; closed (`not_closed`); `version`; values in that order (above). Nothing changed → no-op.

### `setPaid(lesson, paid)` — `set_paid` → `void`

`app.require_logistics`: logistics or an admin of the edition (content → `forbidden`; an archive
`archived` for non-admins). The lesson has an amount and `approval = 'approved'`, else
`payment_not_approved`; `paid` a boolean (`bad_value`). Already so → no-op; else `paid_at` :=
now / null.

### Transport details — `get_transport_details` / `set_transport_details`

Personal data (an address, a driver's phone): `transport_details(lesson_id PK, pickup_address,
pickup_time, driver_name, driver_phone, arranged, pickup_min)` (`pickup_min` since v18), never in
`load_week`, never in Realtime.
`app.may_see_transport(lesson)` (v18): a **global admin**; or, in a **real, non-archived** edition,
an **admin of the edition** (v18 — before, only when the handler), the lesson's **handler** (a
content member there) — and that edition's **logistics** members while the lesson's transport is
not `none` and `approval` is `pending` or `approved` (v18: from the moment a transport is asked —
before, only once approved; never when nothing is asked or the request was rejected). Nobody else:
not another content member, not a practice or demo week's team, not last year's, and in an
`archive` edition a global admin alone, as before (so `lesson_import_notes`, which shares the
predicate, is unchanged). Because the handler is whoever handles the lesson's *current* lead
speaker, the row never outlives that speaker: `reopen_lesson` deletes it with the other stages.
- `transport(lesson)` — `get_transport_details(p_lesson)`, `SECURITY INVOKER` (read through the
  policy `transport_details_read`, whose predicate is the same function): null when hidden; no row
  yet → four nulls and `arranged: false`.
- `set_transport_details` — **no screen calls it since the reset's phase 5**, and the TypeScript port has no
  command for it any more (`WeekCommands.setTransport` and the old form, `TransportBlock`/`mergeTransport`, were
  deleted): the lesson page and the transport board write the row in two parts (v18, below), and an archive's
  lesson only reads it. It stays in v19 for the schema — the function, its grant and `schema.test`'s pin — and
  parity pins it on the engine (`Engine.setTransport`, `cleanTransportDetails`); a later schema version may drop it.
  Rows it wrote keep a stale `pickup_min` (`boardPickupMin`, `src/screens/logistics/lanes.ts`, still guards them).
  The function: any member (`not_member`); the lesson exists (`stale`);
  `may_see_transport` (`transport_hidden`); `transport <> 'none'` (`no_transport`); values (above).
  All five replaced (`pickup_min` is never touched by it); nothing changed → no-op; logged (`lessons
  transport {fields}`) with the field names only, never a value. Its body is as it was: v18's wider
  predicate is what lets an edition's admin, and logistics on a pending request, through. The same
  row is also written in two parts since v18 — `set_transport_request` (the pickup, by the handler,
  before the approval) and `set_transport_driver` (the driver, by logistics, after it): «v18», at
  the end of this file. Since v9 the escort's link writes `pickup_address` too
  (`escort_pickup`); until phase 5 the lesson panel saved the fields its form changed over the details read
  again at the moment of saving, never a stale copy (that form is gone — the driver's half never writes the pickup).

### Templates — `set_confirm_template` / `set_duty_phrases` / `set_call_template`

An admin of the edition (`app.require_edition_admin`: `not_member`, then `forbidden`). They write
`editions.settings.confirm_template` (the summary message's template — `src/domain/message.ts`)
and `editions.settings.duty_phrases` (the escorts' phrases — `src/domain/escorts.ts`), the
instructor's own wording: **never seeded**, absent until pasted. `start_edition` carries them over
from the live real edition (else the newest real one) to the new one.

`set_call_template(edition, body)` (v14) writes `editions.settings.call_template`, «נקודות לשיחה» — the points
for the phone call (`src/domain/callPoints.ts`): cleaned as a block (≤ 4000, `bad_value`), empty or null removes
it, not logged — `set_confirm_template`'s rules. Absent, the screens use the instructor's own text, built into the
code (`DEFAULT_CALL_TEMPLATE`): it is in no database row and is never seeded. `start_edition` carries a saved one
over like the others.

## Errors (milestone 3)

`not_closed not_handler bad_amount approval_pending approval_rejected bad_escort bad_url
no_transport transport_hidden payment_not_approved paid_locked bad_phone bad_value` — plus
`not_member forbidden archived stale`. (`paid_locked` is also `reopen_lesson`'s.) v25 adds `transport_arranged`
(«v25», below): the request side, `escort_pickup` and a non-admin's `reopen_lesson` once logistics arranged the transport.

## RPC signatures (milestone 3)

| RPC | Parameters | Returns |
|---|---|---|
| `set_payment` | `p_lesson bigint, p_version integer, p_pay_amount numeric` — v25 (v18–v24 also `p_transport text`: dropped) | `void` |
| `decide_payments` | `p_lessons bigint[], p_versions integer[], p_decision text, p_note text` (default null) | `void` |
| `mark_confirm_sent` | `p_lesson bigint, p_version integer` | `void` |
| `set_escort` | `p_lesson bigint, p_version integer, p_roster bigint, p_self_intro boolean, p_note text` (default null) | `void` |
| `set_sources` | `p_lesson bigint, p_version integer, p_kind text, p_print_when text, p_note text, p_url text, p_in_reader boolean` | `void` |
| `set_paid` | `p_lesson bigint, p_paid boolean` | `void` |
| `get_transport_details` | `p_lesson bigint` (invoker) | `jsonb` or null |
| ~~`set_transport_details`~~ | dropped in v25 (`p_lesson bigint, p_pickup_address text, p_pickup_time text, p_driver_name text, p_driver_phone text, p_arranged boolean`) | — |
| `set_transport_request`, `set_transport_driver` | `p_lesson bigint, p_fields jsonb` — v18 («v18», below); v25 their keys («v25») | `void` |
| `set_confirm_template` | `p_edition bigint, p_body text` | `void` |
| `set_duty_phrases` | `p_edition bigint, p_phrases jsonb` | `void` |
| `set_call_template` | `p_edition bigint, p_body text` — v14 | `void` |

`load_week` (v7) also returns the edition's `roster` (`id full_name gender` — names only), and each
lesson's stage columns (`pay_amount transport approval approval_note approved_by approved_at
paid_at confirm_sent_at confirm_sent_by needs_reconfirm escort_roster_id self_intro escort_note
sources_kind print_when sources_note presentation_url in_reader`) — never a transport detail.

# Outputs and knowledge (milestone 4, schema v8)

The outputs — the tracking table, the escorts' list, the designer's export, the archive — are made
in the browser from a loaded Week (`src/exports/`, pure and unit-tested); nothing is uploaded but a
designer export's snapshot. The database adds three tables and one function (`supabase/schema.sql`
«Milestone 4»), reached as `port.outputs` (`src/data/outputs.ts`) and `port.knowledge`
(`src/data/knowledge.ts`), each with a Supabase and a Demo implementation. Unlike the grid, these
are **direct writes under RLS** (as «הגדרות»): column grants, and a guard trigger that stamps who and
when and keeps what one statement cannot. A refusal is a code of `src/errors.ts`.

## Reads and writes

| What | Read | Write | Rules |
|---|---|---|---|
| `export_snapshots(id, edition_id, kind 'designer', payload jsonb, created_by, created_at)` | the edition's admins (`app.my_role = 'admin'`, a global admin included) | INSERT `(edition_id, kind, payload)` by the same; never UPDATE or DELETE | `payload` an array (≤ 2000 rows, ≤ 1 MB) of objects whose keys are only `lesson_id kind day date time speaker title category room parallel` with scalar values, else `bad_value`; `created_by`/`created_at` the database's |
| `notes(id, edition_id NULL, section, title, body_md, version, created_by, updated_by, created_at, updated_at)` | cross-year (`edition_id` null): every member; an edition's: whoever sees it | cross-year: a global admin; an edition's: its admins — INSERT `(edition_id, section, title, body_md)`, UPDATE `(section, title, body_md)`, DELETE | `section ∈ process lessons_learned challenges templates` (`23514`); title one line ≤ 120, required (`title_required`); body a block ≤ 20000 (`bad_value`); `version + 1` on every update (the browser updates `where version = <seen>`: no row → `stale`); `edition_id`, authors and times never the browser's |
| `milestones(id, edition_id, title, days_before, done_at, done_by, created_by, created_at)` | the edition's members | its admins — INSERT `(edition_id, title, days_before)`, UPDATE `(title, days_before, done_at)`, DELETE | `days_before` −90…365 (`23514`; negative = after the week, W+n); title as a note's; `done_at` set → the database's `now()` and the marker as `done_by` (a second «done» keeps the first time), null → both null |

`start_edition` copies the milestones (title, days_before — none done) of the edition whose settings it
carries over (the live real one, else the newest real). `app.member_has_history` counts notes,
milestones and snapshots. None of the three tables is ever published to Realtime.

## `phones(lessons)` — `get_contacts_for(p_lessons bigint[])` → `jsonb` (an array of `{lesson_id, speaker_id, phone}`)

`SECURITY INVOKER`: `lesson_speakers` and `speaker_contacts` are read through their policies, and every
row also passes `app.may_see_contacts(speaker)` — the predicate of `get_speaker_contacts`. Rows
`{lesson_id, speaker_id, phone}` for the given lessons' speakers (at most the first 1000 ids) whose phone
is set; phones only. Never more than `get_speaker_contacts` would show one speaker at a time
(`tests/sql/outputs.test.ts` holds the two equal for every member and lesson); `[]` for a null or empty list.

## The archive's reads

A global admin's archive reads `activity` (the edition's rows, in pages of 1000), `speaker_contacts`
(the speakers the edition touched) and `transport_details` (its lessons) **directly, through their
policies** — the grants were already SELECT; what comes back is exactly what the caller may see.

## Errors (milestone 4)

`title_required` — plus `bad_value forbidden stale`.

## RPC signatures (milestone 4)

| RPC | Parameters | Returns |
|---|---|---|
| `get_contacts_for` | `p_lessons bigint[]` (invoker) | `jsonb` |

# Links and מכריכה לכריכה (milestone 5a, schema v9; מכריכה לכריכה week-long since v15)

Links without an account (DESIGN «גישה בלי חשבון»): an escort's link, the class's sign-up link for
מכריכה לכריכה, the schedule link. The same two implementations: the SQL functions of
`supabase/schema.sql` «Milestone 5a» and `src/data/engine.ts` (behind `DemoPort`, through
`src/data/demoLinks.ts`); `tests/parity` runs the same scenarios on both — the public pages' answers
included. This is the first surface for `anon`: it may execute `ping` and the six functions of «The
anon functions» below, and nothing else — no table, no other function. Since v12 `ping` runs as the caller
(`SECURITY INVOKER`: it reads nothing), so anon's `SECURITY DEFINER` functions are exactly the six, and every
function in `public` and `app` pins its `search_path` (`tests/sql/schema.test.ts`; SETUP «Security Advisor»).

## Links

`share_links(id, edition_id, scope escort|kk_signup|schedule, subject_id, token_hash, created_by,
created_at, expires_at, revoked_at)`. `subject_id` is the escort (a `roster` row of the edition) for
`escort`, null otherwise. **The token** is 128 random bits (`extensions.gen_random_bytes(16)`),
base64url (22 characters), returned once by `issue_link`; the database keeps only
`sha256(token)` and finds a link by the hash of what was presented, never by the plaintext. No
browser role may read `token_hash` (column grants): an edition's admins read every other column of
their edition's links (`share_links_read`) — since v21 its logistics members the sign-up link's rows (`kk_signup`)
too, which they issue and revoke — everyone else nothing. A link opens at `/e#<token>`,
`/k#<token>`, `/s#<token>` — after `#`, so the token reaches no log and no Referer.

| Rule | Detail |
|---|---|
| expiry («הצעה») | `escort`, `schedule`: the end of the week, Friday 00:00 Israel time (`start_date + 5`); while the date is TBD, 720 hours after issue. `kk_signup`: `settings.kk_window.closes_at`; no window, 720 hours after issue (`app.link_expiry`, `linkExpiry`). Stored in `expires_at` and recomputed, for links not revoked, whenever the edition's `start_date` or `kk_window` changes (`app.editions_link_expiry`; `Engine.refreshLinkExpiry`) |
| rate limit («הצעה») | 10 minutes. An `escort` link (one person's) is one count: 60 calls. A class link (`kk_signup`, `schedule`, held by the whole class) is counted **per caller's address** — Cloudflare's `cf-connecting-ip`, else the first entry of `X-Forwarded-For` from PostgREST's `request.headers`, kept only as its sha256; none reported is a count of its own — 1200 calls each (`share_link_hits(token_hash, client_hash, window_start, hits)`, `app.link_rate` / `linkRate`, `app.link_client` / `linkClient`). There is no count the class shares, so nobody can use up the link for the others. A refused call is rolled back with everything else, so only answered calls count; a counted call clears the link's counts whose window has passed |
| one live link | per `(edition, scope, subject)`: issuing again revokes the live one (replace) |

### `issue(edition, scope, subject)` — `issue_link` → `{link_id, token, expires_at}`

`app.require_edition_admin` (`not_member`, then `forbidden`) — for `kk_signup` (v21) `app.require_kk_registrar`
(an admin, or logistics while the edition is live: `not_member`, `forbidden`, `archived`), decided before anything
about the scope; an archive or archived edition `archived`; `scope` one of the three (`bad_value`); `escort` needs a trainee of the edition
(`bad_escort`), the others none (`bad_value`); an expiry already past — the week over, the window
closed — `link_past`. Then the live link of the same subject is revoked, and the new one inserted
(`created_by` = the caller's member row). `expires_at` as `app.iso` writes it.

### `revoke(link)` — `revoke_link` → `void`

The link must exist (`stale`); an admin of its edition — the sign-up link (v21) a kk registrar
(`app.require_kk_registrar`), by the link's own scope; already revoked → nothing.

## The anon functions

Each is `SECURITY DEFINER`, `search_path = ''`, takes the token first, and answers a fixed shape.
**One refusal for every link problem: `link_invalid`** (P0001, no detail, no hint) — a token
outside 16–64 characters, unknown, of another scope, revoked, expired, of an archived or archive
edition, or past its rate limit; and, for the escort's writes, a lesson that is not closed, not in
the link's edition, or not escorted by its trainee. In that order: the shape, the lookup and the
link's state, the edition, then the count (`app.link_for`, `Engine.linkFor`).

### `escortView(token)` — `escort_view` → `jsonb`

`{edition: {label, start_date}, escort: {full_name, gender}, phones_from, lessons: [...]}` — the
link's trainee's **closed** lessons in its edition, in grid order (day, start, the room's sort, id).
Each lesson exactly: `lesson_id kind day date start_min end_min room speaker title self_intro
duty_notes escort_note phone transport driver ticks`.
- `date`: the day column's date (`start_date + day`) or null; `start_min`/`end_min`: the teaching
  time (`app.teach_end` = the lesson's `teach_min`, else min(`settings.lesson_minutes` ?? 75, the
  slot); a memorial slot its whole length).
- `speaker`: the lead speaker's `{name (title + name), gender}`, or null.
- `duty_notes`: the edition's duty phrases that apply, in their order — `app.duty_notes`, the rule
  of `src/domain/escorts.ts` (`dutyNotes`). Never the amount.
- `phone`: the lead speaker's `speaker_contacts.phone` — only in a `real` edition whose
  `start_date` is set, and only from W−7: the date in Israel ≥ `start_date − 7`. Else null.
  `phones_from` is that date (`start_date − 7`) in a real edition, else null.
- `transport`: transport asked and approved (`transport <> 'none' and approval = 'approved'`).
- `driver`: `{name, phone}` from `transport_details` once `transport` and `arranged`, in a real
  edition; else null.
- `ticks`: `{reminded, met, introduced, gift}` — when each was ticked, or null.

Never an amount, an approval or its note, an e-mail, the pickup address or time, any note but
`escort_note`, another escort's lesson, a draft.

### `escortTick(token, lesson, item, on)` — `escort_tick` → `jsonb` (the lesson's four ticks)

The lesson as above (`link_invalid`); `item ∈ {reminded, met, introduced, gift}`, `on` a boolean,
and a lesson, not a memorial slot (`bad_value` — the four are a speaker's escort's; a liaison's slot
has none, and answers as an item that does not exist, after the link's one refusal: nothing the page
does not show already). On → `escort_ticks(lesson, item, at = now)` unless there (the first time is
kept); off → deleted.

### `escortPickup(token, lesson, address)` — `escort_pickup` → `void`

The lesson as above; transport approved, else `no_transport`; `address` one line ≤ 200, required
(`bad_value`). Upserts `transport_details.pickup_address` (the rest untouched). **Write-only**: no
function returns it through a link. Logged (`lessons transport {fields: [pickup_address], via:
escort_link}`, actor null) — never the value.

### `kkForm(token)` — `kk_form` → `jsonb`

`{edition: {label, start_date}, window: {opens_at, closes_at}, open, roster: [{id, full_name}],
sessions: [{day, date, start_min, end_min}], groups: [{id, title, author, place, leaders: [{kind,
name}], full}]}` (schema v15: a group is the whole week's).
- `open`: `opens_at ≤ now < closes_at`.
- `roster`: the edition's trainees **who lead no group** (a trainee leader of any group of the
  edition, offered or not, is left out — the page says why), names only, by name — nothing about who
  signed up.
- `sessions`: the week's kk sessions, `app.kk_rows(edition, day)` for days 0–4 (≡ `kkSessions`,
  `src/domain/kk.ts`), by day, start, end; `date` = `start_date + day` or null. Information only:
  every group meets in each.
- `groups`: those **on offer** — a book (`title` set), a `capacity` entered, `open` — by title, then
  id; `leaders` in their order, a trainee's name from the roster, anyone else's as typed; `full`: the
  sign-ups ≥ the capacity (a count, never who).

Lists the SQL orders by collation (trainees, groups by title) are compared sorted.

**The residuals** (accepted, `tests/sql/kk.test.ts` «RESIDUAL»):
1. `full` together with a sign-up can tell whether a named trainee already has a sign-up this week
   (for any book) — sign them up for a group with exactly one place left and read the form again:
   still not full means they had one. One bit per probe. For a trainee with no sign-up yet the
   probe is itself a sign-up (`via 'link'`) the staff see; for one who has a sign-up it records
   nothing, and leaves no trace.
2. A trainee missing from `roster` leads a group — perhaps one not on offer yet, whose leaders the
   form does not otherwise show. A leader's name is no secret from the class.

The link never *answers* who signed up.

### `kkSignup(token, roster, group)` — `kk_signup` → `{status: 'received'}`, always

Records `kk_signups(edition, group, roster, via 'link')` only when **all** hold: the group is of the
link's edition and on offer (a title, a capacity, `open`); the window open now; the trainee of the
edition and leading no group; fewer sign-ups than the capacity; and no sign-up of that trainee this
week yet (**one book a week, and an existing sign-up is never changed through the link**; only
`kk_place` moves one). Counted under the edition's kk lock, which every kk write takes
(`pg_advisory_xact_lock(hashtext('kk'), edition)`; one queue per edition — the engine runs one command
at a time). Otherwise nothing. The answer is the same in every case: the link is no oracle of who
signed up.

### `scheduleView(token)` — `schedule_view` → `jsonb`

`{edition: {label, start_date}, rows: [...]}` — closed lessons and memorial slots (not cancelled), in
grid order, each exactly `kind day date start_min end_min speaker title category room parallel`:
the facts of `scheduleEntries` (`src/exports/designer.ts`), from which the designer's rows are
written. `speaker`: the names (title + name), the lead first then by speaker id, joined « · »;
`category`, `room`: names or ""; `parallel`: a lesson-kind lesson overlapping another closed
lesson-kind lesson of the day (by the slot). Never a contact, an amount or a note.
**Since v19** the answer is `{edition, rows, people, fixed}`: each row adds `note` and `people`, beside the
approved speakers and the grid's fixed rows — «v19», below.

## The escorts' ticks for the team

`escort_ticks(lesson_id, item, at)`, read by the edition's members (`escort_ticks_read`) and in
`load_week` as `escortTicks: [{lesson_id, item, at}]`. A lesson whose `escort_roster_id` changes —
`set_escort`, `reopen_lesson`, a trainee deleted (`on delete set null`) — loses its ticks
(`app.lessons_escort_ticks`; `Engine.dropStaleTicks` after every command). No browser writes them
but through a link.

## מכריכה לכריכה

Week-long since schema v15 (DECISIONS «מכריכה לכריכה לפי שבוע — גרסה 15»): a group reads one book
across **every** kk session of the week, in one place of the campus, led by its leaders; a trainee
signs up for one book for the week. The sessions are never stored: they are the grid's kk rows active
each day (`app.kk_rows` ≡ `kkSessions`).

`kk_groups(edition, title | null, author, place | null, place_key, capacity, open)` — `title` null
while the leaders have not chosen the book; `place_key` = `app.name_key(place)` (≡ `nameKey`),
null when that is empty (no place yet, or marks alone such as `״` or `-`: `nullif(…, '')`), and
unique per edition: two groups never share a place, and a place with no key never clashes. `kk_leaders(group, kind staff|trainee|ein_prat,
roster_id | label, sort)`; a trainee leads one group (unique `roster_id`). `kk_signups(edition, group,
roster, via link|staff, created_at)`, unique `(edition, roster)` — one book a week; the group and the
trainee inside the edition by composite keys. `book_orders(group, copies, ordered_at)`. The window:
`editions.settings.kk_window = {opens_at, closes_at}` (instants as `toISOString` writes them). Nothing
is seeded: books, leaders, places and capacities are what an admin typed. Every member of the edition
reads them (`load_kk`, RLS); a browser writes none directly. Deleting a trainee deletes their leader
rows and their sign-up (cascade). **A leader is part of their group**: never signed up as a
participant, never «עוד לא נרשמו», not offered the link.

### Fields (what both sides accept — `app.kk_clean_group` / `cleanGroupFields`, in this order)

| Key | Rule | Code |
|---|---|---|
| `title` | null or blank (no book yet), or one line ≤ 200 | `bad_value` |
| `author` | null, or one line ≤ 120 | `bad_value` |
| `place` | null, or one line ≤ 80 — where the group meets all week | `bad_value` |
| `capacity` | null (not offered through the link yet — never a default), or a whole number 1–1000 | `bad_value` |
| `open` | a boolean (a new group: true) | `bad_value` |
| `leaders` | an array of `{kind: 'trainee', roster_id}` (a trainee of the edition, else `bad_trainee`) or `{kind: 'staff'\|'ein_prat', label}` (one line ≤ 80); repeats dropped, the first kept; at most 6 («הצעה») | `bad_value` / `bad_trainee` |

Unknown keys are ignored; a patch writes only the keys present (`leaders` replaces them all). A name
picked from the team list, or typed, that is one trainee's (`nameKey`) is sent as that trainee
(`leaderInput`, `src/domain/kk.ts`) — the screen's rule; the functions see only what is sent.

### Commands — an admin of the edition (`app.require_edition_admin`), except the registration and book orders

Every command below but `setWindow` takes the edition's kk lock once it has found its edition and
checked the caller (the admin; for the registration — `place`, `unplace`, `setWindow` — since v21 a kk registrar,
`app.require_kk_registrar`: an admin, or logistics while the edition is live, content `forbidden`, logistics of an
archive or archived edition `archived`; for book orders, logistics), before any other rule; a command on a
group reads the group again under the lock (`stale` if it was deleted while waiting).

- `addGroup(edition, fields)` — `kk_add_group` → group id. The admin (`not_member`, then
  `forbidden`); the fields; then, between groups: a place another group of the edition has
  (`place_taken`); a trainee leader who leads another group (`leader_elsewhere`); a trainee leader
  signed up for a book (`leader_signed_up`).
- `updateGroup(group, patch)` — `kk_update_group`: the group (`stale`), the admin, the fields; a
  title the group has, cleared (null or blank) while anyone is signed up for it
  (`group_has_signups` — a group with no book yet takes `title: null` whoever is placed in it); then `place_taken`,
  `leader_elsewhere`, `leader_signed_up` as above (the group itself not counted as «another»; a
  trainee signed up for this very group is `leader_signed_up` too).
- `deleteGroup(group)` — `kk_delete_group`: `stale`, the admin; signed-up trainees →
  `group_has_signups`. Its leaders and its order go with it.
- `place(group, roster)` — `kk_place`: `stale`, a kk registrar (v21); a trainee of the edition (`bad_trainee`);
  not a leader of any group (`is_leader`); a new sign-up `via staff`, or the trainee's sign-up for the
  week moved here (`via staff`); already here → nothing. Not bound by the window, the capacity or the
  offer: the staff decide.
- `unplace(edition, roster)` — `kk_unplace`: a kk registrar of the edition (v21); the trainee's sign-up for the
  week deleted, if any.
- `setWindow(edition, opens, closes)` — `kk_set_window`: a kk registrar (v21); both or neither (`bad_value`), `opens <
  closes` (`bad_value`); neither removes the window (closed). The sign-up link's expiry follows.
- `setBookOrder(group, copies, ordered)` — `set_book_order`: `stale`; `app.require_logistics`
  (logistics or an admin; content `forbidden`); `ordered` a boolean, `copies` 0–1000 or null —
  null removes the line (and may not be `ordered`) (`bad_value`); copies for a group with no book
  yet → `no_book` (removing a line never is); `ordered_at` := the first time it was ordered, or null.

`load(edition)` — `load_kk(p_edition)`, invoker: `{groups, leaders, signups, orders}`
(`signups[].created_at`, `orders[].ordered_at` as `toISOString` writes them); null for an edition
the caller does not see.

None of `share_links`, `share_link_hits`, `escort_ticks` or the kk tables is ever published to
Realtime (the never-publish list of `schema.sql`).

## Errors (milestone 5a)

`link_invalid link_past bad_trainee group_has_signups` — plus `not_member forbidden archived stale
bad_value bad_escort no_transport` and (v25) `transport_arranged` (`escort_pickup` once the transport is arranged). Since v15 also `place_taken leader_elsewhere leader_signed_up
is_leader no_book`; the kk functions no longer raise `title_required` or `outside_grid`.

## RPC signatures (milestone 5a)

| RPC | Parameters | Returns | Role |
|---|---|---|---|
| `escort_view` | `p_token text` | `jsonb` | anon |
| `escort_tick` | `p_token text, p_lesson bigint, p_item text, p_on boolean` | `jsonb` | anon |
| `escort_pickup` | `p_token text, p_lesson bigint, p_address text` | `void` | anon |
| `kk_form` | `p_token text` | `jsonb` | anon |
| `kk_signup` | `p_token text, p_roster bigint, p_group bigint` | `jsonb` | anon |
| `schedule_view` | `p_token text` | `jsonb` | anon |
| `issue_link` | `p_edition bigint, p_scope text, p_subject bigint` (default null) | `jsonb` | authenticated |
| `revoke_link` | `p_link bigint` | `void` | authenticated |
| `load_kk` | `p_edition bigint` (invoker) | `jsonb` | authenticated |
| `kk_add_group` | `p_edition bigint, p_fields jsonb` (v15) | `bigint` | authenticated |
| `kk_update_group` | `p_group bigint, p_patch jsonb` | `void` | authenticated |
| `kk_delete_group` | `p_group bigint` | `void` | authenticated |
| `kk_place` | `p_group bigint, p_roster bigint` | `void` | authenticated |
| `kk_unplace` | `p_edition bigint, p_roster bigint` (v15) | `void` | authenticated |
| `kk_set_window` | `p_edition bigint, p_opens timestamptz, p_closes timestamptz` | `void` | authenticated |
| `set_book_order` | `p_group bigint, p_copies integer, p_ordered boolean` | `void` | authenticated |

The public pages call the anon functions through `SupabasePublic` (`src/data/supabaseLinks.ts`): a
plain POST to `/rest/v1/rpc/<function>` with the publishable key in `apikey` and **no
Authorization header**, the token in the body — no session read or refreshed, so PostgREST runs it as
`anon`. A public page gets it from `loadPublicPort()` (`src/data/publicEntry.ts`), which in production
never loads supabase-js or `SupabasePort` at all; the pages call nothing else (`tests/e2e/links.spec.ts`
checks every request on the wire).

# Sources and the reader (milestone 5ב-1, schema v10)

A closed lesson's source files, and the reader built from them (DESIGN «תוצרים» 5). The same two
implementations: the SQL of `supabase/schema.sql` «Milestone 5ב-1» with the Storage policies, and
`src/data/engine.ts` (an in-memory bucket, `PoolShared.objects`, behind `DemoSources`);
`tests/parity` runs the same scenario on both — the uploads, the registrations, the refusals, the
cover and the headers included. The reader itself (`src/reader/`) is pure browser code over a loaded
Week: nothing of it is in the database but two settings.

## The bucket

Supabase Storage, bucket `sources`, created by `schema.sql`: **private** (a re-run makes it private
again, with a warning, and never rewrites its size or types), `file_size_limit` 25 MB (26214400),
`allowed_mime_types` `application/pdf image/png image/jpeg` and DOCX
(`application/vnd.openxmlformats-officedocument.wordprocessingml.document`). The bucket and its
policies are two `do` blocks, each with its own handler (no privilege on `storage`): a failed block
rolls back alone and warns — the bucket as it was before the run, or the previous policies (on a
first run none: no upload) — so the bucket goes private even when the policies cannot be
(re)created; the rest of the file applies.

**The path** (`app.source_path_re()` ≡ `SOURCE_PATH_RE` in `src/data/sourceRules.ts`, a unit test
compares the two): `<edition id>/<lesson id | cover>/<uuid>-<safe name>.<ext>` — ids without leading
zeros; the uuid lower-case hex; the safe name `[A-Za-z0-9][A-Za-z0-9_-]{0,59}` (`safeName`: the
original's base, anything else → `-`, "file" when nothing is left); `ext` one of `pdf png jpg jpeg
docx`. The original name is never in the path; it is the row's `display_name`.

| Who (policies on `storage.objects`, `bucket_id = 'sources'`) | Rule | Function |
|---|---|---|
| upload (INSERT, `authenticated`) | `app.source_refusal(name)` is null — below — and **no `source_files` row holds the path**: a path is used once (a row whose object a half-way removal deleted is never fronted by someone else's new bytes; a real upload always has a new uuid) | `app.may_upload_source` |
| read (SELECT, `authenticated`) | a member of the path's edition, any role (logistics print) | `app.may_read_source` |
| delete (DELETE, `authenticated`) | an admin of the edition; else (not an archive) its uploader — the row's `uploaded_by` is the caller's member row, or, for an object never registered, its `owner_id` is the caller's JWT `sub` | `app.may_delete_source` |
| update | nobody — a replacement is a delete and an upload | — |
| `anon` | nothing | — |

Every one of them is also a **restrictive** policy (`sources_cap_read/upload/update/delete`, and
`sources_cap_anon` for every command of `anon`), ANDed with every permissive policy on
`storage.objects`: a policy someone adds later cannot widen this bucket.

**`app.source_refusal(path)`** — in this order: not the convention → `bad_path`; the caller is no
member of the path's edition (or it does not exist) → `not_member`; logistics → `forbidden`; an
archive-kind or archived edition and not an admin → `archived`; `cover`: not an admin → `forbidden`,
a `.docx` → `bad_file`, else allowed; a lesson that is not the edition's → `bad_path`; a memorial
slot: cancelled or no plan placed on it → `no_plan`, else allowed (5ב-2); a lesson not `closed` →
`not_closed`. It is the rule of
`set_sources` (content or admin, a closed lesson). Engine: `Engine.sourceRefusal`; the upload
policy's whole predicate (with the used path): `Engine.mayUploadSource`.

The Storage API's own answers, as the browser maps them (`SupabaseSources`; `Engine.storeObject`):
over the bucket's size (413) → `file_too_big`; not one of its types (415) → `bad_file`; a policy refusal (401/403) →
`upload_refused` — a path a row already holds included; anything else, or an unregistered object
already at the path → `upload_failed`.

**What the Storage API knows of a file** (`objects.metadata`): `size` is measured by Storage itself;
`mimetype` is the uploader's declared `Content-Type`, held only to the bucket's four types — Storage
never looks at the bytes. `register_source_file` holds the type to the path's extension as well, but a
row marked `application/pdf` can still hold any bytes. The reader therefore checks the bytes
themselves — at upload and at the build, by one check (`src/reader/readable.ts`, below).

**Every upload carries `Cache-Control: private, no-store`**, which Storage stores and sends back on
every read of the file, signed URLs included: no browser or shared cache keeps a copy past its signed
URL or past a removal.

## `source_files`

`source_files(id, edition_id, lesson_id null — the poster or a lesson deleted since (on delete set
null), cover, speaker_id — the lesson's lead speaker when the file arrived (on delete set null),
storage_path unique, display_name, mime, size_bytes ≤ 26214400, page_count 1–5000 | null,
uploaded_by → members (on delete set null), uploaded_at)`. Read under RLS by every member of the
edition, in `load_week` as `sourceFiles` (`uploaded_at` as `toISOString` writes it). No browser
writes it but through the functions below. **Never published to Realtime** (the never-publish list):
the week reloads after an upload. `member_has_history` counts `uploaded_by`.

**A file of the previous speaker:** `speaker_id` is not the lesson's lead any more — after
`reopen_lesson` (which keeps every file) or a lead replaced. Listed «מהמרצה הקודם», for removal; never
in the reader; `register_source_file`'s "first file" counts only the current speaker's.

## Commands

### `upload(edition, lesson | null, file, {pages})` — Storage, then `register_source_file` → the row

The browser checks the pick (`checkPicked`, each reason its own code: a poster that is not a PDF or
a picture → `cover_bad_file`; a type we do not take → `bad_file`; over 25 MB → `file_too_big`),
reads the bytes as the reader will (`readerPages`, `src/reader/pages.ts` → `readableSource`: a PDF's
pages, a picture 1, null when the reader cannot print it — protected, damaged, not what its name
says; Word null, never read), POSTs the bytes to `/storage/v1/object/sources/<path>` with the
member's own access token (never a service key), then calls:

`register_source_file(p_edition, p_lesson, p_path, p_display_name, p_pages)` — in this order (since v19 a sixth
argument, `p_kind`, and three checks after the type's — «v19», below):
- the caller not a member of `p_edition` → `not_member`;
- `p_path` not the convention for exactly this edition and this lesson (`cover` when `p_lesson` is
  null) → `bad_path`;
- the lesson row locked (`for update`, this edition's) **before any other check**: a `reopen_lesson`
  that commits while this waits is seen by every check after it (→ `not_closed`), never a file
  registered on the draft and its stages set again;
- a row already at `p_path` → that row again (a retry — the browser lost the first answer —
  answered even if the lesson was reopened since), unless it is another edition's or lesson's
  (`bad_path`);
- `app.source_refusal(p_path)` → its code;
- no live object at `p_path`, or not uploaded by the caller (`owner_id` ≠ the JWT `sub`) → `no_file`;
- the object's `metadata.mimetype` not one of the four (v19: five, PowerPoint for a presentation) or not
  matching the extension, or its `metadata.size` missing or over 25 MB → `bad_file` — the size as Storage
  measured it; the type as the uploader declared it (Storage held it to the bucket's types, never sniffing the bytes);
- `display_name` one line ≤ 200, required; `p_pages` null or 1–5000 → else `bad_value`. The browser
  sends the picked file's name shortened to fit before the bytes go up (`displayNameOf`: cut before
  the extension, which stays — «….pdf»), so a long name is never refused after the upload.

Then the row: `page_count` = `p_pages` for a PDF; for an image 1 when the browser read it (`p_pages`
not null), else null; null for Word. **A PDF or picture with no page count was not read**
(«לא נקרא»): never printable (`readableFile`, `src/reader/model.ts`), never fetched by the build.
`speaker_id` = the lesson's lead; `uploaded_by` = the caller's member row. **A lesson's file:** `sources_kind`
`pending` → `sheet` (a file arrived); and when it is the current speaker's first file and the kind
prints something (not `pending none presentation`), `in_reader` := true — only then, so a lesson
someone unmarked stays unmarked. `version + 1` when either changed. **A poster:** the edition's first
one the browser read (`page_count` not null) becomes the cover (`settings.reader_cover`), when none
is marked; one it could not read never does (the build would not fetch it). Engine:
`Engine.registerSourceFile` (`arrived`, `pagesFor`).

A registration the database refuses (a `CommandError`) removes the uploaded object again (the
browser, under the delete policy), and the refusal is shown. A registration with no answer (a
dropped connection, a 5xx — no refusal) is asked once more with the same arguments: the row it made,
or the row now, or a refusal (→ the object removed). No answer twice: the object is kept — it may be
registered — and the error shown.

### `remove(file)` — Storage, then `remove_source_file(p_file)` → `void`

The stored object first, through the Storage API under the delete policy — a refused delete is no
error there (nothing is deleted, the answer an empty list), so the refusal comes from
`remove_source_file` (`not_uploader`, or `file_present`); a failed call to the Storage API →
`remove_failed`. Then: no such row → nothing; not a member → `not_member`; an archive and not an
admin → `archived`; not an admin and not its uploader → `not_uploader`; **the object still in the
bucket → `file_present`**; else the row goes, and `settings.reader_cover` with it when it named the
file. So a failure half-way leaves a row whose file is gone — visible, removed again with one tap —
never an object nobody can see.

### `urls(edition, paths)` — signed URLs

`createSignedUrls` for 600 seconds (`SIGNED_URL_SECONDS`), at most 20 per call when the reader is
built; the bucket has no public URL. The demo: object URLs of its in-memory blobs.

### `setHeaders(edition, left, right)` — `set_reader_headers` → `void`

`app.require_edition_admin`; each one line ≤ 120 (`clean_line`); both empty removes
`settings.reader_headers`, else it is `[left ?? '', right ?? '']`. **Never seeded:** absent, the
reader has no running headers.

### `setCover(edition, file | null)` — `set_reader_cover` → `void`

`app.require_edition_admin`; a file must be a poster (`cover`) of this edition, not Word, and one the
browser could read (`page_count` not null — the build never fetches one it could not), else
`bad_value`; null removes `settings.reader_cover` (the reader opens with a schedule page).

## The reader (browser only — `src/reader/`)

`readerManifest(week)` (`model.ts`): one row per `scheduleEntries` entry — every closed lesson and
memorial slot, not cancelled, in grid order — with its status:

| Status | When |
|---|---|
| `no_sources` | `sources_kind = none` |
| `presentation_only` | `sources_kind = presentation` (whatever `in_reader` says) |
| `included` | `in_reader`, and a PDF or an image of the current speaker that was read (a page count) |
| `needs_pdf` | `in_reader`, none read, and Word files |
| `unreadable` («צריך קובץ אחר») | `in_reader`, none read, no Word, and PDFs or images not read |
| `missing` | `in_reader` and no file; or not marked, not pending, and no file |
| `pending` | not marked, `sources_kind = pending` |
| `not_marked` | not marked, files arrived (read or not) |
| `memorial` | a memorial slot: always in, its header page (its materials: `memorialFiles`, 5ב-2) |

A row's files split into `printable` (read: what the build merges), `word` and `unread`; an
`included` row counts `printable`, then names the rest («ועוד קובץ Word אחד שלא נכנס — צריך PDF»,
«ועוד קובץ אחד שלא נקרא — צריך קובץ אחר»; `wordText`, `unreadText` — the lesson page's words too; the grid panel's until the reset's phase 5).
`manifestTotals` counts each status (`unreadable` included). The marked poster is the cover only when
it was read; else the schedule is. The screen's estimate is `readerEstimate(manifest,
scheduleLines(week))`: the build's own plan, the cover the poster's pages or the schedule's
(`scheduleCoverPages`).

The PDF (`layout.ts`, `assemble.ts`, in a module worker): first the cover — the marked poster's
pages, else schedule pages made from the designer's rows; the table of contents (each day, each
entry with the page it starts on); then each day: every `included` row — a header strip «מרצה –
כותרת» (TBD for a missing name or title) with its day and teaching time on its first page, then its
files' pages, each scaled to fit A4 with its aspect and rotation kept — and every memorial slot; a
«סיכום יום» page closes every day. Running headers `[left, right]` alternate (an odd page the left
one); page numbers count from the cover's first page as 1; the cover carries neither. Hebrew is drawn on an OffscreenCanvas and
embedded as PNG. Only read files are fetched; the screen names the unread ones at once, under «לא
נכנסו (צריך להעלות קובץ אחר):» — every one of every lesson marked `in_reader`, a row left out
(`unreadable`) as well as an `included` one (`unreadForReader`, `src/reader/model.ts`), in schedule
order, then what the build left out (never the same file: it fetches only read ones). Every file is
opened — `openSource` (`src/reader/readable.ts`), the same steps as the upload's `readableSource` —
and embedded before the pages are planned; a file that
cannot be read — a PDF that does not open or is protected, has no pages, or one whose pages pdf-lib
cannot decode (all its pages or none), a picture that is neither PNG nor JPEG by its bytes, a PNG
whose image data does not inflate to its end (`src/reader/png.ts`, before pdf-lib's decoder, which
never returns on data cut short), a JPEG whose structure cannot be followed or whose frame pdf-lib
does not take (its own header read, `JpegEmbedder.for`, on the cleaned bytes: not 1, 3 or 4
components) or whose frame has no width or height — is left out and named, and the build goes on. A picture is drawn as what its bytes are (a PNG saved as .jpg is a PNG). **A
JPEG goes in without its metadata** (`src/reader/jpeg.ts`): only APP0, APP14, the tables, the frame
and the scans are kept — EXIF (GPS, camera, time), XMP, ICC, MPF, comments and anything after the
image are dropped, and so is a marker without a length (RST0–7, TEM) outside a scan, which libjpeg
ignores; its EXIF orientation is read first and honoured. A PDF's pages are copied with
**their printing annotations and filled form fields painted in** (`src/reader/annotations.ts`, as a
viewer prints, PDF 32000-1 §12.5.5: the Print flag and not Hidden, never a Popup or a Link; the
normal appearance — a check box's by its /AS — its /BBox through its /Matrix onto its /Rect; one
that cannot be followed is skipped alone, never the file); an annotation with no appearance stream
is not drawn. A page's box is taken with its corners in order (`[0 842 595 0]` is an upright A4).
An image inside a PDF keeps what it carries. The result is downloaded — never uploaded.

**The lesson's «מקראה» stage** (`stagesOf(lesson, readerFilesOf(week, id))`, `src/domain/stages.ts`)
says what the manifest says (`readerFilesOf` → `{printable, word, unread}`): «במקראה» (done) only
for `included`; marked with no PDF or picture of the current speaker that was read → open, «חסר
קובץ», «צריך PDF» when Word files came, or «צריך קובץ אחר» when only unread ones did.
`nextLessonStep` then still says `sources` for such a lesson («המרצים שלי», the tracking table).

The build's button shows on a computer — `(min-width: 1024px), (pointer: fine)`: a mouse at any
width, or 1024px and up; elsewhere the screen says it is built on a computer.

The Word skeleton (`docx.ts`, docx 9.8.1): a title «תוכן העניינים» and a TOC field updated on open,
a heading per day (Heading 1, outline level 0) opening a page with its first entry under it, every
lesson marked `in_reader` (not `presentation_only`, not `no_sources` — whatever its files) and every
memorial slot as a heading (Heading 2, outline level 1) on its own page, a «סיכום יום» page per day of
22 ruled lines (a bottom and a between border: a bottom alone is drawn once under the whole block),
right to left by default (`pPrDefault` `w:bidi` — the TOC's paragraphs too), A4, the same running
headers and a page number.

## Errors (milestone 5ב-1)

`bad_path no_file bad_file not_uploader file_present not_closed` from the database; `upload_refused
upload_failed remove_failed read_failed`, and `file_too_big` (413), from the Storage API as the
browser maps it; `bad_file cover_bad_file file_too_big` from the browser's own check of a pick
(`checkPicked`) — plus `not_member forbidden archived bad_value`.

## RPC signatures (milestone 5ב-1)

| RPC | Parameters | Returns | Role |
|---|---|---|---|
| `register_source_file` | `p_edition bigint, p_lesson bigint, p_path text, p_display_name text, p_pages integer` (v19: `, p_kind text default 'source'`) | `jsonb` (the row) | authenticated |
| `remove_source_file` | `p_file bigint` | `void` | authenticated |
| `set_reader_headers` | `p_edition bigint, p_left text, p_right text` | `void` | authenticated |
| `set_reader_cover` | `p_edition bigint, p_file bigint` | `void` | authenticated |

`authenticated` may also execute `app.may_upload_source`, `app.may_read_source` and
`app.may_delete_source` — the policies run as the browser's role (`tests/sql/schema.test.ts` pins
them).

# Memorial times and logistics (milestone 5ב-2, schema v11)

Memorial times (DESIGN «זיכרון», «זמני זיכרון»), and the one read the logistics screen adds. The same
two implementations: `supabase/schema.sql` «Milestone 5ב-2» and `src/data/engine.ts` (behind
`DemoPort`, `DemoMemorial`); `tests/parity` runs the fallen, the contacts, slots, plans, placing,
the policy and the transports on both and compares results, refusals and state. Every write is a
`SECURITY DEFINER` function in `public`; the reads are invoker, under RLS.

## The tables

| Table | What | Who reads | Who writes |
|---|---|---|---|
| `fallen` | one cross-year list: `name` (one line ≤ 120), `gender` (`m`/`f`/null — chosen, never guessed), `note` (≤ 500), `active` | `app.may_see_fallen`: a global admin, any admin, or the team of an edition with a plan for them | a global admin (`save_fallen`, `delete_fallen`) |
| `fallen_contacts` | the family's contact person: `contact_name`, `relation`, `phone`, `email`, `note` — **personal data of a bereaved family** | `app.may_see_fallen_contacts`: a global admin, or an admin of a **real, non-archived** edition with a plan for that fallen — one fallen at a time (`get_fallen_contacts`) | the same people (`set_fallen_contacts`) |
| `memorial_plans` | one per fallen per edition: `family_status` (`not_contacted invited confirmed cannot_come other_speaker`), `speaker_text` (≤ 200), `planned_minutes` (1–180 or null), `hard_stop`, `materials_note` (≤ 500), `lesson_id` (the slot it is placed on — one plan per slot), `version` | the edition's whole team (`app.can_see_edition`), in `load_week` | the edition's admins (functions below) |

`fallen_contacts` is **never** in `load_week`, Realtime, a link (`escort_view`, `schedule_view`,
`kk_form`), the tracking table, the escorts' list, the designer's export or the logistics lists — only
in the admin's archive, in its personal-data file. None of the three tables is published to Realtime
(`tests/sql/schema.test.ts`). `source_files.fallen_id` (on delete set null): a memorial slot's file
remembers the fallen of the plan it was uploaded for.

`load_week` adds `memorialPlans` (every column above) and `fallen` (`id, name, gender` of the fallen
those plans are for — never the note, never a contact), and `sourceFiles[].fallen_id`.

## Slots

A memorial slot is a lesson of kind `memorial` (a draft, always). DESIGN «בכל מקום ובכל משך»: an
admin makes one anywhere inside a memorial row of the grid, any part of it, any room.

### `addMemorialSlot(day, start, end, room | null)` — `add_memorial_slot(p_edition, p_day, p_start, p_end, p_room)` → `bigint`
An admin of the edition. The bounds (`app.check_bounds`: 5-minute steps → `bad_shape`); the day locked; `[start, end)` inside one of the
day's memorial rows as the edition's window allows it (`app.memorial_rows`, rowActive) →
`outside_grid`; a room not of the edition → `bad_shape`; null → the default room; the room invariant
→ `room_taken`. Returns the new lesson's id.

### `removeMemorialSlot(lesson)` — `remove_memorial_slot(p_lesson)` → `void`
An admin. Not a memorial slot → `stale`; a plan placed on it → `memorial_placed`. Its files' rows
stay (lesson_id null) for removal.

A slot never moves by drag (`move_lesson` → `memorial_slot`), its title, category and minutes are
not written (`update_lesson` → `memorial_slot`, for everyone: its title reaches the anon links, and no
screen edits one), and a merge that would swallow one is
refused (`reshape` `merge_next` → `merge_blocked`; `split_time`/`reset` treat it as a closed cell).

## Plans

### `addMemorialPlan(fallen)` — `add_memorial_plan(p_edition, p_fallen)` → `bigint`
An admin. The fallen is not active (or does not exist) → `bad_value`; already planned in this
edition → `duplicate`. The fallen's row is locked (`for share`) before that check, so a
`delete_fallen` or a deactivation on another connection either lands first (→ `bad_value`, never a
raw foreign-key error, never a plan for an inactive fallen) or waits for the plan and sees it
(`in_use`). In the tray (`lesson_id` null), `not_contacted`. Logged in the edition's activity
(`memorial_plans`, `insert`, `{fallen}`, the caller's member id): a plan is what opens the family's
contact to the edition's admins.

### `updateMemorialPlan(plan, version, patch)` — `update_memorial_plan(p_plan, p_version, p_patch jsonb)` → `void`
An admin (`app.memorial_plan`: no plan → `stale`). Another version → `stale`; not an object →
`bad_value`. The keys present, in this order (`cleanPlanPatch`): `family_status` (one of five),
`speaker_text` (string or null, one line ≤ 200), `planned_minutes` (a whole number 1–180 — a typo
guard, «הצעה» — or null), `hard_stop` (a boolean), `materials_note` (string or null, block ≤ 500);
anything else → `bad_value`; unknown keys ignored. Nothing changed → nothing; else version + 1.

### `placeMemorialPlan(plan, version, lesson | null)` — `place_memorial_plan(p_plan, p_version, p_lesson)` → `void`
An admin, at the version. Onto a memorial slot of the plan's edition, not cancelled (`bad_value`),
holding no other plan (`memorial_taken`) — or off it (null). The same slot again: nothing. **The
liaison goes with the plan**: the slot it leaves loses `escort_roster_id` and `escort_note`, the slot
it comes to takes them (both versions + 1; the escorts' ticks of both start over).

### `deleteMemorialPlan(plan)` — `delete_memorial_plan(p_plan)` → `void`
An admin. Placed → `memorial_placed`. Logged like the insert (`delete`, `{fallen}`).

### The liaison
DESIGN «בזמני זיכרון, המלווה הוא איש הקשר של המשפחה»: the slot's escort, through `setEscort` —
on a memorial slot only an admin of the edition (`forbidden`), only once a plan is placed
(`no_plan`), never a self-introduction (`bad_value`). The escort's link and the escorts' list show
the slot (the fallen's name in the list; the link shows «זמן זיכרון») — never a family's contact.
Neither shows the speaker's four ticks for it (`ticksApply`, `src/domain/escorts.ts`: a lesson's
only): the link says the liaison's role in their gender instead, and counts lessons and memorial times
apart. `escort_tick` refuses a memorial slot too (`bad_value`, as an unknown item — never a wider
answer to anon); a tick of the liaison's own is the instructor's to decide, if ever.

### Materials
`app.source_refusal`: a memorial slot with a plan placed on it takes uploads from content and admins
(else `no_plan`); `register_source_file` writes the plan's `fallen_id` on the row and leaves the
lesson alone. The reader (`memorialFiles`) takes the files of the plan's fallen wherever the plan is
placed now, with a lesson's verdicts: `memorial_received` (a printable file), `memorial_needs_pdf`
(Word only), `memorial_unreadable` (only files the browser could not read), `memorial_missing` (a
plan, nothing yet), `memorial` (no plan); the header «זמן זיכרון – <name>» is in the reader in every
one of them. A plan in the tray keeps its files — `Manifest.waiting`, «ממתין לשיבוץ», shown on its
card in «זמני זיכרון» and on «מקראה» — never for removal. Only the files of a fallen with no plan in
the edition (the plan deleted) are a slot's leftovers (`memorialLeftovers`: «מתוכנית שנמחקה
מהמחזור»), never in the reader.

## The grid's rules — `setGridRules(rules)` — `set_grid_rules(p_edition, p_gender_tolerance, p_max_category_per_day)` → `void` (v13)
An admin of the edition. `settings.gender_tolerance` (0–5) and `settings.max_category_per_day` (1–10),
else `bad_value`; a null removes that rule — its «הצעה» default returns (`DEFAULT_GENDER_TOLERANCE` = 1,
`DEFAULT_MAX_CATEGORY_PER_DAY` = 3). Never seeded. A day whose closed lessons' women and men are
further apart than the tolerance is «לא מאוזן» (`unbalanced`, `src/rules/balance.ts`): the warning
`gender_day`, keyed by the day (`gender_day:<d>`), on no lesson. Drafts never count for it — their
leading candidates only tint the open cells (`need`).

## The policy — `setMemorialPolicy(policy)` — `set_memorial_policy(p_edition, p_placement, p_max_minutes, p_warn_adjacent_meal)` → `void`
An admin. `settings.memorial = {placement?, max_minutes?, warn_adjacent_meal?}` — never seeded; the
staff meeting decides it. `max_minutes` 1–180 or null (`bad_value`), `placement` a block ≤ 500; only
the parts given are kept; all three empty removes it. Warnings (`src/rules/warnings.ts`): a plan
longer than its slot always (`memorial_over_slot`); longer than `max_minutes` (`memorial_too_long`)
and a slot next to a meal row (`memorial_near_meal`, a slot a plan is placed on: the grid's memorial
rows sit next to lunch by design) only once the policy sets them. A memorial slot is never in the
gender balance or the category load. Every warning keeps its time range left to right inside the
Hebrew (`dayRange`: an LRM before it).

## The fallen and their families (`port.memorial`, `src/data/memorial.ts`)

| Call | RPC / read | Who | Refusals |
|---|---|---|---|
| `fallen()` | `select` on `fallen` (RLS) | as `app.may_see_fallen` | — |
| `saveFallen(id \| null, fields)` | `save_fallen(p_fallen, p_name, p_gender, p_note, p_active)` → `bigint` | a global admin | `not_member forbidden name_required bad_value stale` |
| `deleteFallen(id)` | `delete_fallen(p_fallen)` | a global admin | `forbidden stale in_use` (planned somewhere: deactivate instead) |
| `contacts(fallen)` | `get_fallen_contacts(p_fallen)` (invoker) → `jsonb` or null | `app.may_see_fallen_contacts`; no row yet → five nulls; not theirs → null | — |
| `setContacts(fallen, c)` | `set_fallen_contacts(p_fallen, p_contact_name, p_relation, p_phone, p_email, p_note)` | the same | `stale contacts_hidden bad_phone bad_contact_email` |

All five contact fields are replaced (null clears one); the activity log records which fields
changed, never their values. The row goes in the edition whose plan gives the caller access
(`app.fallen_contacts_edition` / `Engine.fallenContactsEdition`: the newest real, non-archived edition
with a plan for that fallen in which the caller is an admin), as the caller's member row there — so
it is in that edition's log and archive. A global admin with no such plan: no edition, their own id
(the row is then only in the database, not in an edition's log). The fallen's row is locked
(`for key share` — the lock the foreign key takes anyway) before the `stale` check, so a
`delete_fallen` on another connection either lands first (→ `stale`, never a raw foreign-key error)
or waits for the write and then deletes the fallen with their contact; a rename does not wait.

## The logistics screen's transports — `transports()` — `get_transports_for(p_edition)` → `jsonb`
Invoker. The edition's closed lessons with `transport <> 'none'` and `approval` **`pending` or
`approved`** (v18; `approved` only before), each `{lesson_id, pickup_address, pickup_time,
driver_name, driver_phone, arranged}` exactly as `get_transport_details` shows it (no row yet →
nulls and `arranged` false) and, since v18, **`approval`** (the lesson's: `pending` or `approved`)
and **`pickup_min`** (null when not set, or no row) — and **only** the lessons
`app.may_see_transport` lets the caller see — never more than the one-lesson call. A rejected
request, and a lesson that asks for no transport, are never in the list. Ordered by lesson
id. Never in a Week or Realtime. Edited in two parts (`set_transport_request`, `set_transport_driver`: v18) — no
screen calls `set_transport_details` since the reset's phase 5.

**«לוגיסטיקה ← הסעות» still shows the approved transports only.** The filter is the builder's
(`transportRows`, `src/exports/logistics.ts`): the Week's lessons decide the rows (closed, a
transport asked, `approval = 'approved'`), and of the read only a row whose `approval` is
`approved` gives its details — the five fields, never `approval` or `pickup_min`. A missing
`approval` (an answer of before v18) is read as `approved`.

The four lists themselves are browser code over a loaded Week (`src/exports/logistics.ts`): הסעות
(the pickup address and the driver's phone only behind «כולל כתובות וטלפונים»), תשלומים (approved
amounts, «שולם» through `setPaid`, the totals), ספרים (`port.kk`, `set_book_order`), הדפסות
(`print_when` before / same_day, the current speaker's files, their pages — no copy count).

## Errors (milestone 5ב-2)

`no_plan memorial_taken memorial_placed memorial_slot contacts_hidden bad_contact_email in_use
duplicate outside_grid room_taken stale bad_value forbidden name_required merge_blocked`; the
archive's `archive_cancelled` is the browser's.

## RPC signatures (milestone 5ב-2)

| RPC | Parameters | Returns | Role |
|---|---|---|---|
| `get_fallen_contacts` | `p_fallen bigint` | `jsonb` | authenticated (invoker) |
| `get_transports_for` | `p_edition bigint` | `jsonb` | authenticated (invoker) |
| `save_fallen` | `p_fallen bigint, p_name text, p_gender text, p_note text, p_active boolean default true` | `bigint` | authenticated |
| `delete_fallen` | `p_fallen bigint` | `void` | authenticated |
| `set_fallen_contacts` | `p_fallen bigint, p_contact_name text, p_relation text, p_phone text, p_email text, p_note text default null` | `void` | authenticated |
| `add_memorial_slot` | `p_edition bigint, p_day integer, p_start integer, p_end integer, p_room bigint default null` | `bigint` | authenticated |
| `remove_memorial_slot` | `p_lesson bigint` | `void` | authenticated |
| `add_memorial_plan` | `p_edition bigint, p_fallen bigint` | `bigint` | authenticated |
| `update_memorial_plan` | `p_plan bigint, p_version integer, p_patch jsonb` | `void` | authenticated |
| `place_memorial_plan` | `p_plan bigint, p_version integer, p_lesson bigint` | `void` | authenticated |
| `delete_memorial_plan` | `p_plan bigint` | `void` | authenticated |
| `set_memorial_policy` | `p_edition bigint, p_placement text, p_max_minutes integer, p_warn_adjacent_meal boolean` | `void` | authenticated |
| `set_grid_rules` (v13) | `p_edition bigint, p_gender_tolerance integer, p_max_category_per_day integer` | `void` | authenticated |

`authenticated` may also execute `app.may_see_fallen` and `app.may_see_fallen_contacts` — the
policies run as the browser's role (`tests/sql/schema.test.ts` pins them).

# The import of 5786 (schema v12)

Last year's files (תשפ"ו) into the database (DESIGN «ייבוא תשפ"ו»; DECISIONS «ייבוא תשפ"ו»). The same two
implementations: `supabase/schema.sql` «Import 5786» and `src/data/engine.ts` (`importCommit`, `importLookup`,
behind `DemoPort`'s `imports`); `tests/parity` runs candidates, an archive (made, then replaced) and the escorts on
both and compares results, refusals and state — and, with after the week, an imported archive as a past year, a
review that keeps a re-run from replacing it, and its purge («the import meets after the week»). Both functions are `SECURITY DEFINER` in `public`, and both are a
**global admin's** (`app.require_global_admin`: not a member → `not_member`; a member who is not a global admin —
an edition's admin included → `forbidden`).

**What travels.** The files never reach the server. The wizard («הגדרות ← ייבוא», `src/screens/settings/ImportTab.tsx`)
reads a paste or an .xlsx/.docx in the page (`src/import/`), the admin maps, reviews and decides, and only the
reviewed rows arrive, as one payload. Nothing raw is stored — not in the database, not in the browser's storage. The
pool is read as `load_week` gives a speaker (`port.imports.pool()`: `speakers` without any contact column). The admin
may correct a speaker card's name, title and affiliation in the preview («עריכה», DECISIONS «סבב שישי»): what travels
is then the corrected values, in the same fields — the payload's shape is unchanged, and they are checked as any row is
(below; the wizard refuses an edit with a phone or an e-mail before it is saved). A pool speaker a correction now
matches is asked about with one more `import_lookup` (its booleans only).

## `lookup(speakers[], phoneKeys[])` — `import_lookup(p_speakers bigint[], p_phone_keys text[])` → `jsonb`
`stable`. At most 5000 of each (`import_too_big`). Returns `{phones: [{key, speaker_id}], contacts: [{speaker_id,
phone, email, secretary_note, notes}]}`: the pool speakers whose stored phone has one of the keys (by
`app.phone_key`), and, for the speakers asked about and those the phones found, **which** contact fields are filled
— booleans, never a value. Ordered by key then speaker; contacts by speaker.

## The phone key — `app.phone_key(text)` ≡ `phoneKey` (`src/import/phone.ts`)
The digits; a leading `972` or `00972` becomes a `0`, and **one** `0` written after it is dropped («+972 (0)…»); 8–9
digits with no leading `0` get it back (a number cell ate it — «הצעה»); fewer than 6 digits → null. The two are held
equal value for value (`tests/sql/import.test.ts`).

## A contact inside text — `app.has_contact(text)` ≡ `hasContact` (`src/import/phone.ts`) — `contact_in_text`
A phone or an e-mail is kept in `speaker_contacts`' `phone` and `email` only — **never** in any other text of the
payload. One definition, written the same on both sides (the function's expressions are the browser's `PHONE` and
`EMAIL_RUN`, and `app.contact_fold`'s lists are `FORMAT_RANGES` and `DIGIT_ZEROS`, character for character) and held
equal string for string (`tests/sql/import.test.ts`: fixed cases, 10,000 seeded ones — 4,000 of them built of the
numbering plan's pieces — and the fold character by character). The text is **folded** first (`app.contact_fold` ≡
`foldContact`): what shows nothing taken out — Unicode's format characters (Cf, as of 17.0: bidi controls, zero widths,
the soft hyphen, tags), NEL (U+0085) and U+180E — and every decimal digit of every script (Nd, as of 17.0) written as its ASCII digit
(٠, ۰, ０, 𝟎 → 0). Then: an **e-mail** — no space, `@`, `<`, `>`, `(` or `)` around an `@` (or «@@», or a fullwidth
«＠»), a dot after it; or, in the usual letters, with spaces around the `@` and the dots («someone @ example .org»), its
last part letters; or a **phone by Israel's numbering plan** — never «any seven digits» (since «סבב חמישי»):
- an **Israeli number**, of a fixed length and tried first: `0` and a landline (2, 3, 4, 8, 9 and seven digits) or a
  mobile / 07X (5 or 7 and eight digits); `972`, `+972` or `00972` before it, a `0` (or «(0)») after it or not — so a
  sum after «+972 52-…» stays text (since «סבב שישי»); `1-700`, `1-800`, `1-599` and six digits. Its
  digits apart by white space, dashes of every kind, brackets, «·», «•», «‧», «_», «|», «;», «,» right before a digit,
  «.» and «/» unless between two groups of one or two digits (a date's «12.3», «05/10»), «:» only between two groups
  of three or more («000:000:0000» — never a time's «20:00», a verse's «119:1»);
- a **number abroad**: `+` or `00` and 8–15 digits;
- **7–15 digits beside a word that says a phone** — «טל'» / «טל.» / «טל:», «טלפון», «נייד», «פלאפון», «סלולרי»,
  «פקס», «פל'» (after up to two prefix letters: «בטלפון», «והנייד»), tel, telephone, phone, mobile, mob, fax, cell, ☎,
  ☏, 📞, 📱 — before it or after it, up to four spaces, dashes, brackets or punctuation apart; and a **star number**
  («*2345», «2345*») only beside such a word.
A number never begins inside a number, right after a time's «20:» or «8.» or a list's «1,», at a time («20:00»,
«8.30»), at a date whose year has four digits («05-10-2026», «05.2026», «2026-02-10»), or at the day, the month or the
year of a date with a two-digit year written with dashes or with spaces («05-10-26», «03 11 25»: a day to 31, a month to
12 — pairs that the same separator goes on with, «03-12-34-56-7», are a number; since «סבב שישי»); it never ends at a time's
hour or at a group of one or two digits that a date's «.» or «/» goes on from. A number of no fixed length (abroad,
«00…», beside a word) takes «/», «,», «;», «|» only right between two digits, and a group after a separator never
begins a time, a date or an Israeli number: it never runs into the next number. Everything else is **text**: verses
(«תהלים 119:1-176», «ישעיהו 40:1-41:10»), dates and times in every form (the xlsx reader's own «2026-02-10 08:30»),
page lists, prices («1,500,000 ₪»), years and their chains. Not recognised (DECISIONS «סבב חמישי»): six digits, «at» for
the `@`, a phone typed with no `0` and no such word in free text, an e-mail with no TLD or a comma for its dot. White
space is written out (JavaScript's `\s`), never
`[[:space:]]`. The commit checks every text field **after** cleaning it (cleaning only collapses white
space, which the definition reads alike): a row's → `import_bad_row` «row:contact_in_text»; the payload's `label` or
`source` → `contact_in_text` (no row). The wizard never sends one: it takes every contact out of every non-contact
field first (`stripContacts`; a note's are replaced — `scrubContacts`; four digits or more right after one, a group of
three or more first, leave with it — never a time, a date, a year or «1,500»), attaching one to the row's phone or e-mail
only when that is unambiguous, else dropping it with a warning beside the row; `src/import/privacy.property.test.ts`
holds it on thousands of random tables, and that the backstop never refuses what the wizard sends.

## `commit(kind, payload)` — `import_commit(p_kind text, p_payload jsonb)` → `jsonb`
One transaction: **every row or none.** In this order: `p_kind` one of `candidates tracking escorts` and `p_payload`
an object, else `bad_value`; more than 1000 rows (`tracking`: speakers + lessons) or more than 1,000,000 bytes →
`import_too_big`. A row the function refuses aborts the whole call with `import_bad_row`, its detail `«row:reason»`
(the row's `row`, or −1; the reason one of this file's codes); the browser's `ImportRowError(row, reason)`.

### A speaker row (`candidates` rows, `tracking` speakers) — `app.import_speaker`
Checked in this order (`cleanSpeakerRow`, `src/data/importRules.ts`, the same): `action` `new`/`merge` → else
`bad_value`; `name` one line ≤ 120 with a non-empty name key → else `name_required`; `title` one of the titles of
`titles_from`'s edition (null: the default list) → else `bad_value`; `gender` `m`/`f`/null **and never the other
gender than the title says** (`app.title_gender`: הרב, הרב ד״ר → m; הרבנית, הרבנית ד״ר → f (v17); any other title or none → null; v13: where the
title says none, a gender the sheet's «מגדר» column gave is kept) → else `bad_value`;
`affiliation` ≤ 120; `topics` as `create_speaker` takes them; `phone` ≤ 40 with ≥ 6 digits → else `bad_phone`;
`email` ≤ 120, one `@` and a dot after it → else `bad_contact_email`; `notes` a block ≤ 1000; **no phone or e-mail
in the name, the title, the affiliation, a tag or the notes** (`app.has_contact`, above) → else `contact_in_text`.

Resolved:
- `merge`: the speaker `speaker_id` (locked) — gone → `stale`.
- `new`: the one pool speaker with this name key (two → `disambiguator_required`) — including one an earlier row of
  the same payload just added; else a **new** speaker: `vetted='pending'`, `source` the payload's, `created_by` the
  caller, the title and gender as given (a name taken a moment ago by another connection → `speaker_exists`).
  So a re-run **completes** — never a second copy. **A phone alone never resolves a `new` row** (review of v12): two
  names on one line (a couple, an office) are two people. A phone the pool has is the preview's «אותו טלפון כמו …»,
  and the browser sends that row as an explicit `merge`; two rows of one table that share a phone, or whose names
  are 0.6 alike, are «עמום» in the preview, and «אותו/ה מרצה כמו שורה N» travels as a `new` row under row N's name.
- Completing **fills only what is empty**: the speaker's `title`, `gender`, `affiliation`, `topics` (an empty array is
  empty), and `speaker_contacts`' `phone`, `email`, `notes`. A field with a value is never overwritten. **A gender
  the speaker's own title contradicts is never filled** (the pool's «הרבנית» with no gender and a row «הרב»: no
  gender; a title that says none — «ד״ר» — takes the row's), **and the mirror: a title that says the other gender
  than the speaker's is never filled** (`app.title_gender(title)` against the speaker's gender — its own, or the one
  filled by this row: the pool's man with no title and a row «הרבנית» keeps no title; a title that says no gender —
  «ד״ר» — is filled). The preview names the title it would fill, or «תואר: לא ימולא — במאגר המגדר …». A speaker
  whose own record got a field: `version + 1`.

### `candidates` — `{source, titles_from, rows: SpeakerRow[]}`
`rows` an array, else `bad_value`; `source` one line ≤ 60, else `bad_value`, with no phone or e-mail → else
`contact_in_text`. Each row as above.

### `tracking` — `{label, start_date, source, titles_from, speakers: SpeakerRow[], lessons: ArchiveLessonRow[]}`
In this order: `speakers` and `lessons` arrays → else `bad_value`; `label` one line ≤ 60 → else `label_required`,
taken in its key's form (`app.label_key` ≡ `labelKey`: ״ “ ” ″ as `"`, ׳ ‘ ’ as `'`, spaces single — stored so),
with no phone or e-mail → else `contact_in_text`;
`start_date` null/`""` or `yyyy-mm-dd`, a real date → else `bad_value`, a Sunday → else `not_sunday`; the editions
are found **by that key** — two that answer to it (made before it) → `label_ambiguous`; one that is not of kind
`archive` → `edition_exists`; an archive edition with this label that has a
`lesson_reviews` row (an admin wrote «איך עבר» on one of its lessons — after the week, below) → `archive_reviewed`: the
replace would delete it with its lesson, so nothing is replaced; `source` as above (`contact_in_text` too). Then the
speakers (as above), then:
- **No edition with this label:** a new one — `kind='archive'`, `status='archived'`, `start_date` only as given; its
  grid rows copied from `grid_template` (as `start_edition` makes them), one default room «בית מדרש» (the same label
  made a moment ago by another import → `stale`).
- **An archive edition with this label:** **all its lessons are deleted** (their speakers with them) and replaced
  by these; its `start_date` set to the one given (null included); its speakers stay in the pool.
- Each lesson, checked in this order (`cleanLessonRow`): an object; `day` 0–4, `375 ≤ start_min < end_min ≤ 1830`,
  multiples of 5 → else `bad_shape`; **within the archive edition's own week** — on Thursday (`day` 4) `end_min ≤`
  its `last_day_until` (1140: last year's week ended at 19:00), on Sunday (`day` 0) `start_min ≥` its
  `first_day_from` when that is known → else `bad_shape` (the server holds the rule, not only the browser's preview);
  `room` 0–9 → else `bad_value` (0 the default room; k «מקביל k+1», made when first
  needed); `title` ≤ 200; `category_id` null or a category → else `bad_value`; `audience` ≤ 120; `sources_kind` one of
  the kinds, `print_when` one of `none before same_day` → else `bad_value`; `sources_note` ≤ 500; `pay_amount` null or
  a whole 1–100000 → else `bad_amount`; `import_note` a block ≤ 1000; **no phone or e-mail in the title, the
  audience, the sources note or the import note** → else `contact_in_text`; `speakers` a non-empty array of distinct
  indexes into the payload's `speakers` → else `bad_value`.
- Inserted `kind='lesson'`, `state='closed'`, `updated_by` the caller; its speakers — the first `lead`, the rest `co`;
  two rows that resolved to one pool speaker are one speaker here. The room invariant → `room_taken`, the speaker
  invariant → `speaker_busy` (the row named). **The closing invariant is not applied**: an archive's lesson is a
  record of what was, its speakers may be pending, their gender unknown.
- `import_note` (v12) goes to **`lesson_import_notes`** (`lesson_id` → its own row, `edition_id`, `note`), never to
  the lesson: what the sheet said that has no field of its own («הסעה/תשלום» words — pickup places, drivers — and
  «קיבל הודעת סיכום מ», a note, never a member), cleared of phones and e-mails in the browser. Transport words are
  personal data, so the table has **the transport details' rule**: read under `app.may_see_transport` (for an
  archive, a global admin only), one lesson at a time — `get_import_note(p_lesson)` (invoker; null when there is
  none or it is not the caller's); never in `load_week`, Realtime or the device's offline copy (`import_note` is a
  `PERSONAL_KEYS` key). Written by this import only (a replace deletes the old ones with their lessons);
  `purge_edition_private` deletes them (after the week, «The purge»). In the engine: `shared.importNotes`, by
  `<edition>:<lesson>`, read by `importNoteOf`; an archive lesson's page shows it in «תשלום והסעה» («מגיליון המעקב של אשתקד», a global
  admin's). The browser also clears phones and e-mails from an «אחר» sources note (`sources_note`), with a warning.
- The archive's lessons are in `speaker_history` like any edition's; after the week, the archive is a past year for
  `edition_returning` and `speaker_reviews` (its kind is `archive`).

### `escorts` — `{rows: PrefsRow[]}` (schema v12, «סבב רביעי»)
A row is **the channel the admin chose from a fixed list and a note the admin typed — nothing of the file's text**:
the wizard shows the file's phrases only as the reason for the list's pre-selection («הצעה»), and the payload has no
field for them. `rows` an array → else `bad_value`. Each row, in this order: an object whose keys are only `row`,
`speaker_id`, `channel` and `note` → else `bad_value` (a phrase, an old page's `secretary_note` or `contact_pref`,
any other key — refused before the speaker is looked up); `speaker_id` a pool speaker → else `stale`; `channel` a
string, one of **`phone` · `whatsapp` · `email` · `secretary` · `other`** (the list: the pool's `contact_pref`, and
«אחר» — none of them) → else `bad_value`; `note` absent, null or a string → else `bad_value`, then a block ≤ 300
with no phone or e-mail — the note says how, never a number → else `contact_in_text`. **Fill only what is empty:**
`speakers.contact_pref` ← the channel (`version + 1`; `other` leaves it as it is), `speaker_contacts.secretary_note`
← the note. No speaker is added.

### The result and the log
`{created, merged, filled, contacts, notes, lessons, replaced, edition_id, speakers: [{row, speaker_id, created}]}`
— `merged` counts every speaker row that completed one (`escorts`: every row), `filled` those whose record got a
field, `contacts` those that got a phone or an e-mail (`escorts`: the secretary note), `notes` those whose private
note was filled — a note is never counted as a contact detail; `lessons` and `replaced` the archive's; `edition_id` null but for
`tracking`; `speakers` each speaker row as resolved, in order.
The activity log: per speaker `insert` (`{vetted, source}`), `update` and `contacts` (`{fields: […]}` — field names);
per call one `import` entry (entity `import`, the archive's edition and id for `tracking`, kind = the call's kind)
with the counts and the source. **Never a name, a phone, an e-mail or a note.**

## Errors (the import)

`not_member forbidden bad_value import_too_big import_bad_row` and, as a row's reason, `contact_in_text name_required bad_phone
bad_contact_email disambiguator_required speaker_exists stale bad_shape bad_amount room_taken speaker_busy`; for
`tracking`, `label_required not_sunday label_ambiguous edition_exists archive_reviewed stale`. The payload's size is
the bytes of its jsonb text (`p_payload::text`; the engine writes the same text, `jsonbText`). The browser's own, before anything is sent:
`import_too_big` (a file or a table past `IMPORT_LIMITS`), `import_bad_file`, `import_encrypted`.

## RPC signatures (the import)

| RPC | Parameters | Returns | Role |
|---|---|---|---|
| `import_lookup` | `p_speakers bigint[], p_phone_keys text[]` | `jsonb` | authenticated (a global admin's; definer) |
| `import_commit` | `p_kind text, p_payload jsonb` | `jsonb` | authenticated (a global admin's; definer) |
| `get_import_note` | `p_lesson bigint` | `text` | authenticated (invoker: `lesson_import_notes` under `app.may_see_transport`) |

The helpers (`app.phone_key`, `app.title_gender`, `app.jint`, `app.jlen`, `app.require_global_admin`,
`app.refuse_row`, `app.import_speaker`, `app.import_speakers`, `app.import_room`) are no API role's
(`tests/sql/import.test.ts`).

# After the week (milestone 6, schema v12)

«איך עבר» per lesson, the year's summary, the purge of the edition's private data, and the move to next
year (DESIGN «שלבים», שלב 4). Two implementations: `supabase/schema.sql` «Milestone 6» and
`src/data/engine.ts` (reviews, the purge — behind `DemoPort`, `DemoReviews`), with
`src/data/demoSettings.ts` for start_edition's option and its dry run (settings, like start_edition itself:
their unit tests hold them to the SQL tests' answers). `tests/parity` runs reviews (who writes, when,
who reads) and the purge on both and compares results, refusals and state.

## «איך עבר» — `lesson_reviews`

| Column | What |
|---|---|
| `lesson_id` | the closed lesson (primary key: one review per lesson; on delete cascade) |
| `edition_id` | its edition (written by the function; the policy reads it) |
| `speaker_id` | the lesson's lead speaker **when the review was written** — the review is about them (a lesson reopened and closed with someone else keeps the old review, said so in the panel) |
| `went_well`, `issues` | blocks of at most 2000 characters (`app.clean_block` / `cleanBlock`), or null |
| `invite_again` | `yes` / `no` / `maybe`, or null (not said) |
| `overran` | boolean, default false |
| `rating` | 1–5, or null — optional |
| `written_by`, `written_at`, `version` | who saved last (members.id), when (the database's clock), a version |

**Reads.** `lesson_reviews_read`: `app.my_role(edition_id) in ('admin', 'content')` — the edition's admins
and content members; **never logistics**. Never in `load_week` (so never the offline copy), Realtime, a
link (`escort_view`, `schedule_view`, `kk_form`), the designer's export or the tracking table. In the admin's
archive, in `reviews.json`. `member_has_history` counts `written_by`.

### `reviews.ofEdition(edition)` — `load_reviews(p_edition)` → `jsonb[]`
Invoker, under the policy: `{lesson_id, speaker_id, went_well, issues, invite_again, overran, rating,
written_by, written_at, version}` by lesson id; an edition the caller may not read → `[]`.

### `reviews.save(edition, lesson, version, fields)` — `save_lesson_review(p_lesson, p_version, p_went_well, p_issues, p_invite_again, p_overran, p_rating)` → `integer` (the version saved)
Refusals, in this order (engine and SQL alike):
1. the lesson missing or cancelled → `stale`;
2. not a member of its edition → `not_member`; logistics → `forbidden`;
3. an archive (or an archived edition) and not its admin → `archived`;
4. not a closed lesson of kind `lesson` (a draft, a memorial slot) → `not_closed`;
5. not an admin of the edition: not the lesson's handler (`app.answers_for_lesson`) → `not_handler`; the
   week's date TBD, or the Israel date before `app.review_opens_on(start_date, day, end_min)` → `review_closed`;
6. `version` ≠ the stored one (0 when there is none) → `stale`;
7. a text over 2000, an answer other than yes/no/maybe, a rating outside 1–5 → `bad_value`; nothing said
   at all (both texts empty, no answer, no rating, no overrun) → `review_empty`.

The same answers (and the same lead speaker) again change nothing and return the stored version.
Otherwise the row is written with `speaker_id` = the current lead, `written_by` = the caller, `written_at`
= now, `version` + 1.

**When it opens** (`reviewOpensOn`, `src/domain/reviews.ts`; `app.review_opens_on`): the day after the
calendar day the lesson ends on — `start_date + day + ⌊(end_min − 1) / 1440⌋ + 1`, compared with today's date in
Israel (`now() at time zone 'Asia/Jerusalem'` / `israelDate`). A lesson ending at 24:00 opens the next
day; a night lesson in a day's column (00:30–02:00) ends on the next date and opens the day after. An admin of
the edition writes at any time.

### `reviews.ofSpeaker(speaker)` — `speaker_reviews(p_speaker)` → `jsonb[]`
Definer. `not_member` for a non-member; `forbidden` unless `app.may_read_reviews()`: a global admin, or an
admin or content member of a real edition that is not archived (the people the contacts rule counts — a
practice or demo week, last year's team and logistics never). Returns the reviews whose `speaker_id` is the
speaker, in `real` and `archive` editions: a past year (`kind = 'archive'` or `status = 'archived'`) to
anyone allowed, a live edition only to its own admins and content members. Each `{edition_id,
edition_label, edition_kind, start_date, lesson_id, day, start_min, end_min, title, went_well, issues,
invite_again, overran, rating, written_at}` — never who wrote it. Newest year first (`start_date desc nulls
first`, then edition id desc), then day and time. The engine knows the actor's role in its own edition only
and asks that one.

### `reviews.returning(edition)` — `edition_returning(p_edition)` → `jsonb[]`
Definer; the edition's admins and content (`forbidden` for logistics, `not_member` for others). The speakers
of the edition's closed lessons (kind `lesson`, any role) who taught a closed lesson in an **earlier** `real` or
`archive` edition, each `{speaker_id, editions: [labels]}` (by date, nulls first). Earlier
(`app.earlier_edition` / `earlierEdition`): by the weeks' dates when both are known; otherwise a past year
(archive or archived) is before one that is not.

## The summary (browser only — `src/exports/summary.ts`)
`editionSummary(week, reviews, returning)`: closed lessons held; memorial times with a plan placed; per day
the closed lessons by their speakers' gender (`dayBalance(…).closed` — a co-taught lesson splits its one,
memorial times never count); closed lessons per category (+ «בלי קטגוריה»); speakers new vs returning;
reviews done of the closed lessons, and the missing ones; the `yes` / `no` / `maybe` lists. Counts only — no
threshold. `summaryTables` writes the same as five sheets through `toXlsx` (`guardCell` on every cell).

## The purge — `settings.purgeEdition(edition, confirm)` — `purge_edition_private(p_edition, p_confirm)` → `jsonb`
Definer. Refusals, in this order: not a global admin → `forbidden`; no such edition → `stale`; `p_confirm`
(trimmed of spaces) ≠ the edition's label → `confirm_mismatch`; the edition is not an archive, not archived,
and its week is not over → `week_not_over` («over»: the Israel date ≥ `start_date + 5` — Friday 00:00, when
the escort and schedule links expire; never while the date is TBD). Then:

- deletes the edition's `transport_details` (pickup addresses and times, drivers' names and phones);
- deletes its lessons' `lesson_import_notes` (the import of 5786: what last year's sheet said — its transport and
  payment words among it — on an archive's lessons; none elsewhere), the lessons untouched;
- deletes the `share_link_hits` of the edition's links (the hashed callers' addresses);
- revokes every live `share_links` row of the edition (`revoked_at` = now) — the anon functions answer
  `link_invalid` for them from then on, and nothing un-revokes a link;
- sets `editions.purged_at` the first time (a trigger keeps it from any other write);
- logs `activity (entity 'editions', kind 'purge', detail {transport_details, import_notes, links_revoked, link_hits})` —
  counts only;

and returns `{transport_details, import_notes, links_revoked, link_hits, purged_at}`. Idempotent: a second run deletes
nothing more, returns zeros and the first `purged_at`, and is logged again. Everything else stays
(DECISIONS «אבן דרך 6» has each table and why; «איחוד גרסה 12» the import note). In the engine: `shared.transport`
keys `<edition>:…`, `shared.importNotes` keys `<edition>:…`, `shared.linkHits` of the edition's tokens, `shared.links`,
`week.edition.purged_at`, the pool's log.

## Moving to next year
### `settings.startEdition(e, {deactivateTeam})` — `start_edition(p_label, p_start_date, p_first_day_from, p_room, p_deactivate_team default false)` → `bigint`
As before, and with `p_deactivate_team`: before the live real editions are archived, their members who are
not admins (content, logistics) become `active = false` — never deleted; admins of those editions and every
all-editions member stay. The screen sends it on by default («הצעה»). «The previous edition» is always of kind
`real`: an archive the import of 5786 made is never archived again, never carried from and never deactivated, however
new its id (`tests/sql/importAfter.test.ts`). v17: the edition's own title list (`settings.titles`), when it has one, carries
over too — else next year a title the pool already holds could not be chosen for a new speaker, and an import row
carrying it would be refused (an edit that leaves the title alone never sends it).

### `settings.previewStart(deactivateTeam)` — `start_edition_preview(p_deactivate_team default true)` → `jsonb`
Definer, **STABLE** (PL/pgSQL runs it read-only: it cannot write); a global admin (`forbidden`). `{archive:
[{id, label}] (the real editions not archived), carry_from: {id, label} | null (where the wording and
milestones come from: the live real edition, else the newest real), grid_rows (the template's), milestones
(carry_from's), confirm_template (boolean), call_template (boolean, v14 — false: the built-in text, nothing to
carry), duty_phrases (count), titles (boolean, v17: carry_from has its own title list, a non-empty array), deactivate (with the option: the active
non-admin members of the archived editions; without: 0), admins_stay, stays: {speakers (not retired),
categories (active), fallen (active), notes (cross-year)}}`.

## Errors (milestone 6)

`review_closed review_empty confirm_mismatch week_not_over`, and `stale not_member forbidden archived
not_closed not_handler bad_value`.

## RPC signatures (milestone 6)

| RPC | Parameters | Returns | Role |
|---|---|---|---|
| `save_lesson_review` | `p_lesson bigint, p_version integer, p_went_well text, p_issues text, p_invite_again text, p_overran boolean, p_rating integer` | `integer` | authenticated |
| `load_reviews` | `p_edition bigint` | `jsonb` | authenticated (invoker) |
| `speaker_reviews` | `p_speaker bigint` | `jsonb` | authenticated |
| `edition_returning` | `p_edition bigint` | `jsonb` | authenticated |
| `purge_edition_private` | `p_edition bigint, p_confirm text` | `jsonb` | authenticated |
| `start_edition_preview` | `p_deactivate_team boolean default true` | `jsonb` | authenticated |
| `start_edition` | `p_label text, p_start_date date, p_first_day_from integer default null, p_room text default 'בית מדרש', p_deactivate_team boolean default false` | `bigint` | authenticated |

No new `app.*` function is a browser's to run; anon gets nothing new.

# «תורנויות» — the campus duty roster (milestone 7, schema v16)

The duty roster that runs beside the lessons (DECISIONS «תורנויות — גרסה 16»): the cohorts on campus («מכינות») and
when each is there, their groups, the duties, which group does which duty in each shift, the staff's shifts and the
Saturday-night preparations. Two implementations: `supabase/schema.sql` «תורנויות» (direct writes under RLS with a
guard trigger per table, the knowledge notes' way; the heads' phones through two functions) and `src/data/demoRota.ts`
(in memory, the same rules and refusals). Shared cases: `src/testing/rotaCases.ts`, run on both
(`tests/sql/rota.test.ts`, `src/data/rotaPorts.test.ts`). Not grid commands: no engine, no parity harness.
**v20** changed the cohorts (three diet numbers and a staff contact instead of `diets`; the duties each helps in), the
groups' rule, the staff shifts (no `kind`), the contacts and `load_rota` — «v20» at the end of this file holds where
they differ.

## Who
- **Reads:** every member of the edition (`app.can_see_edition`) — the content team too («תוצרים ← תורנויות»).
- **Writes:** `app.may_write_rota(p_edition)` — an admin of the edition (`app.my_role = 'admin'`, a global admin
  included), or a logistics member of it while the edition is neither of kind `archive` nor `archived`
  (`app.require_logistics`'s rule). Anything else: RLS refuses (42501 → `forbidden`; an UPDATE/DELETE that matches no
  row it may write → no row back → `forbidden`). A DELETE of a scope rather than a row — `setPresence` absent,
  `clearSuggested` — has no row to miss: RLS makes it a no-op without an error, so the real port answers as if there
  were nothing to remove, while the demo refuses `forbidden` (the port, below). v24's unticking of «נקנה» (`setBought`
  false) is the one such delete the twins answer alike: ok, nothing changed (the food, below).
- **The heads' phones:** `app.may_see_rota_contacts(p_group)` — a global admin, or an admin or logistics member of the
  group's edition when that edition is of kind `real` and not `archived` (`app.may_see_transport`'s rule: a practice
  or demo week gives none).

## The shifts — `settings.rota_shifts` ≡ `src/domain/rota.ts`
Three a day, index 0 morning · 1 afternoon · 2 night, in the day's minutes (the night belongs to the day before it):
[375, a) · [a, b) · [b, 1830) (v32; 390 before), `{cuts: [a, b], labels: [three names]}`; absent = last year's `{cuts: [870, 1350],
labels: ["בוקר", "אחר צהריים", "לילה"]}`. **Active** (`app.rota_shift_active(p_edition, p_day, p_shift)` ≡
`rotaShiftActive`): on Sunday (`day 0`) the block must end after `first_day_from` (null: it does), on Thursday
(`day 4`) it must begin before `last_day_until` — rowActive's rule on the block. Its range as the week has it
(`rotaShiftRange`): Sunday's start raised to `first_day_from`, Thursday's end lowered to `last_day_until`.
`app.rota_shift_active` is NULL for an edition that is not there (the guard: `outside_week`); a cut that is not a whole
number limits nothing, as in the browser. `tests/sql/rota.test.ts` compares the two on 2,625 values (five cut settings ×
`first_day_from` ∈ {null, 390, 510, 870, 1000, 1350, 1830} × `last_day_until` ∈ {390, 870, 1140, 1350, 1830} × day × shift).

### `setShifts(e, s)` — `set_rota_shifts(p_edition bigint, p_shifts jsonb)` → `void`
SECURITY DEFINER; `not_member`, then an admin of the edition (`forbidden`). `p_shifts` null → the key removed (last
year's). Else in this order: an object with `cuts` (two integers, `375 < a < b < 1830`, multiples of 5) and `labels`
(three strings, each one line ≤ 20, `app.clean_line`, no contact) → else `bad_value` (an empty label `name_required` —
a JSON null label counts as empty —, a contact `rota_contact_in_text`). Stored as cleaned, `{cuts, labels}` only. Assignments keep their shift index; one on a shift the week no
longer has stays, and is warned about (`outside_week` in the screens' warnings), never deleted.

## The tables

| table | columns and rules |
|---|---|
| `rota_cohorts` | `id`, `edition_id` → editions (cascade), `letter` (`app.clean_line` ≤ 3, no digit or white space — JavaScript's `\d` and `\s`, written out; empty → `name_required`), `name` (≤ 80, required), `diets` jsonb `[]` (≤ 6 × `{label: line ≤ 40, count: integer 0–1000}`, stored with those two keys only; NULL → `[]`), `sort` int; `unique (id, edition_id)`; **`unique (edition_id, letter)` → `rota_letter_taken`** |
| `rota_presence` | `edition_id`, `cohort_id`, `day` 0–4, `shift` 0–2; PK `(cohort_id, day, shift)`; FK `(cohort_id, edition_id)` → cohorts (cascade). A row = on campus; **none = not marked** (never assumed present) |
| `rota_groups` | `id`, `edition_id` → editions (cascade), `cohort_id`, `number` 1–99, `size` 0–200 or null (TBD), `head_name` (line ≤ 80 or null); `unique (id, edition_id)`; **`unique (cohort_id, number)` → `rota_group_taken`**; FK `(cohort_id, edition_id)` → cohorts **no action** (a cohort with groups: 23503 → `in_use`; an edition's delete cascades both) |
| `rota_group_contacts` | `group_id` PK → rota_groups (cascade), `head_phone` text not null (line ≤ 40, ≥ 6 digits). No INSERT/UPDATE/DELETE grant: `set_rota_contact` only |
| `rota_duties` | `id`, `edition_id` → editions (cascade), `name` (line ≤ 40, required), `name_key` generated `app.name_key(name)`, `description` (block ≤ 500 or null), `need_morning`/`need_afternoon`/`need_night` 0–20 or null (not set), `min_people` 1–500 or null, `sort`; `unique (id, edition_id)`; **`unique (edition_id, name_key)` → `rota_duty_exists`** |
| `rota_assignments` | `id`, `edition_id`, `day` 0–4, `shift` 0–2, `duty_id`, `group_id`, `source` `'hand'`/`'suggested'` (default `'hand'`); FKs `(duty_id, edition_id)` and `(group_id, edition_id)` (cascade); **`constraint rota_assignments_one_duty unique (edition_id, day, shift, group_id)` → `rota_group_busy`** (in an apply: `stale`) |
| `rota_staff_shifts` | `id`, `edition_id` → editions (cascade), `day` 0–4, `start_min`/`end_min` 375–1830 (v32; 390 before), start < end, multiples of 5, `member_id` → members (set null), `name` (line ≤ 80 or null), `cohort_id` (FK `(cohort_id, edition_id)` → cohorts, cascade), `kind` `'shift'`/`'lead'`, `note` (line ≤ 200 or null); **exactly one of `name` and `cohort_id`** (`member_id` only with a `name`) → else `name_required` (neither) / `bad_value`; `kind` default `'shift'` |
| `rota_prep_tasks` | `id`, `edition_id` → editions (cascade), `text` (line ≤ 200, required), `group_id` (FK `(group_id, edition_id)` → groups, `on delete set null (group_id)`), `done` bool, `sort` |

**The composite foreign keys** (`(x_id, edition_id)` → `(id, edition_id)`) are what keeps a row's cohort, group and duty
in its own edition — RLS and the guards check only the row's own `edition_id`, so these keys alone hold every writer
(logistics, a global admin who may write in both editions, the owner): another edition's id is 23503 (→ `stale`), and
deleting there never cascades here. `tests/sql/rota.test.ts` pins each of the six.

**Every guard** (BEFORE INSERT OR UPDATE, SECURITY DEFINER, `search_path = ''`: `app.rota_cohorts_guard`,
`app.rota_groups_guard`, `app.rota_duties_guard`, `app.rota_assignments_guard`, `app.rota_staff_guard`,
`app.rota_prep_guard`, each on its table as `rota_<table>_guard`; `rota_presence` has no text and no UPDATE, and
`rota_group_contacts` is written by `set_rota_contact` alone, so neither has one) refuses to change `edition_id`
(`bad_value`) first, then checks the row's fields in this order — cohorts: `letter`, `name`, `diets`; groups: `number`,
`size`, `head_name`; duties: `name`, `description`, the three needs, `min_people`; preparations: `text`; staff shifts and
assignments below — each as `src/data/rota.ts`'s cleaner of it does: its text cleaned as
above (`app.clean_line` / `app.clean_block`; too long → `bad_value`) with no phone or e-mail in it (`app.rota_no_contact`
= `app.has_contact` → `rota_contact_in_text`), its ranges refused as `bad_value` (P0001 — the CHECKs are the same rules,
a backstop no guarded write reaches); a NULL `sort` is 0, a NULL `done` false. A guard runs before RLS's check, so a row
a member may not write is refused as `forbidden` only when its fields pass. Besides:
- `rota_assignments`: `day` 0–4 and `shift` 0–2 first (`bad_value`); on INSERT, and on an UPDATE that changes `day` or
  `shift`, `app.rota_shift_active` must hold → else `outside_week`; on every UPDATE `source := 'hand'`.
- `rota_staff_shifts`: in order — `day`, the times, the who (exactly one of a name and a cohort; a member only with a
  name), the member, `kind`, `note`. A `member_id` picked (on INSERT, or an UPDATE that changes it) must be an active
  member of the edition or of every edition → else `bad_value`; a row whose member was deactivated later stays and may
  still be edited; a member's row deleted leaves the shift by its name (`member_id` NULL).
- `rota_cohorts.diets`: the shape above (`app.rota_clean_diets`) → else `bad_value`.

**Grants** (`authenticated`; anon none): SELECT and DELETE on the seven non-contact tables (an id or `name_key` is never
a browser's: generated); INSERT
`rota_cohorts(edition_id, letter, name, diets, sort)`, `rota_presence(edition_id, cohort_id, day, shift)`,
`rota_groups(edition_id, cohort_id, number, size, head_name)`, `rota_duties(edition_id, name, description,
need_morning, need_afternoon, need_night, min_people, sort)`, `rota_assignments(edition_id, day, shift, duty_id,
group_id, source)`, `rota_staff_shifts(edition_id, day, start_min, end_min, member_id, name, cohort_id, kind, note)`,
`rota_prep_tasks(edition_id, text, group_id, done, sort)`; UPDATE the same columns but `edition_id`, `source` and
`rota_presence` (none); `rota_group_contacts` SELECT only. **Policies**: the seven read with `app.can_see_edition`,
insert/update/delete with `app.may_write_rota`; `rota_group_contacts` SELECT with `app.may_see_rota_contacts`.
**Realtime**: every `rota_*` table on the never-publish list.

## The port (`src/data/rota.ts` `RotaPort`)

| method | SupabaseRota | DemoRota |
|---|---|---|
| `load(e)` | `load_rota(p_edition)` (invoker, `stable`): `{cohorts, presence, groups, duties, assignments, staff, prep}`, each record exactly the fields of its `src/data/rota.ts` type (`name_key` not among them), ordered: cohorts by `sort`, `letter` (by code point, as JavaScript compares strings), `id`; presence by `cohort_id`, `day`, `shift`; groups by `cohort_id`, `number`; duties by `sort`, `id`; assignments by `day`, `shift`, `duty_id`, `group_id`; staff by `day`, `start_min`, `id`; prep by `sort`, `id`; **never a phone**; an edition the caller cannot see → null → `not_member` (a global admin sees every id: one with no edition gives the empty rota) | the same, but an edition id that does not exist → `not_member` for everyone |
| `addCohort / updateCohort / deleteCohort` | INSERT … `select('id')` / UPDATE `eq(id)` / DELETE `eq(id)` (no row → `forbidden`; 23505 → `rota_letter_taken`; 23503 → `stale` on an INSERT or UPDATE — the parent is gone or another edition's — and `in_use` on a DELETE) | the same codes |
| `setPresence(e, cohort, scope, present)` | reads the edition's `first_day_from, last_day_until, settings` first (no row → `not_member`); present: ONE insert of every active slot (`rotaSlots`) in the scope, `onConflict` ignore; absent: ONE delete `eq(cohort_id)` (+ `eq(day)`, `eq(shift)`) — for a member who may not write, RLS leaves it a no-op without an error | the same, but a member who may not write → `forbidden` (the screens never offer it to one) |
| `addGroup / updateGroup / deleteGroup` | as cohorts; 23505 → `rota_group_taken` | the same |
| `addDuty / updateDuty / deleteDuty` | as cohorts; 23505 → `rota_duty_exists` | the same |
| `assign(e, a)` | INSERT (`source` `'hand'`); 23505 → `rota_group_busy`; `outside_week` from the guard | the same |
| `moveAssignment(id, duty)` | UPDATE `duty_id` (the guard makes it `'hand'`) | the same |
| `unassign(id)` | DELETE `eq(id)` | the same |
| `applySuggestion(e, rows)` | ONE `insert([...])` with `source: 'suggested'` — all or nothing; 23505 or 23503 → `stale` | all or nothing, `stale` |
| `clearSuggested(e)` | ONE `delete().eq('edition_id', e).eq('source', 'suggested')`, returns the count — for a member who may not write, RLS leaves it 0 rows without an error, so it returns 0 (not `forbidden`: the delete cannot tell «not allowed» from «nothing to clear») | the same, but a member who may not write → `forbidden` (the screens never offer it to one) |
| `addStaffShift / updateStaffShift / deleteStaffShift` | as cohorts | the same |
| `addPrepTasks(e, texts)` | ONE insert, `sort` after the last, in order | the same |
| `updatePrepTask / deletePrepTask` | as cohorts | the same |
| `setShifts(e, s)` | `set_rota_shifts` | the same refusals |
| `contacts(e)` | `get_rota_contacts(p_edition)` (invoker): `[{group_id, head_phone}]` of the edition's groups the caller may see, by group id — the per-group rule row by row, never wider; none → `[]` | the same |
| `setContact(group, phone)` | `set_rota_contact(p_group, p_phone)`: SECURITY DEFINER; in order: no membership at all → `not_member`; the group locked (FOR KEY SHARE; gone → `stale`); not a member of its edition → `not_member`; `app.may_see_rota_contacts` → else `rota_contact_hidden`; blank/null deletes; else `app.clean_line` ≤ 40 (longer `bad_value`) with ≥ 6 digits → else `bad_phone`; upsert. Never logged | the same |

The browser cleans every write first with `src/data/rota.ts`'s cleaners (≡ the guards), so a refusal is the
server's backstop.

## Next year, after the week, the archive
- **`start_edition`** copies from the edition it carries from (the same as the milestones): its duties (name,
  description, the three needs, `min_people`, sort), its preparations (text, sort; no group, not done) and
  `settings.rota_shifts`. Never the cohorts, presence, groups, heads, assignments or staff shifts.
  **`start_edition_preview`** gains `rota_duties` and `rota_prep_tasks` (counts of `carry_from`'s) and
  `rota_shifts` (boolean).
- **`purge_edition_private`** deletes the edition's `rota_group_contacts` and returns (and logs) `rota_contacts`, the
  count; the groups, the head names, assignments, staff shifts and tasks stay.
- **The archive** (`format_version` 5): `rota.json` = `load_rota`'s answer (no phone); the heads' phones go to the
  personal-data file as `rota_head_phones` (`[{group, group_id, head_phone}]` — `group` the code), only those the exporter may
  see. `rota.json` also carries `format`, `exported_at` and `shifts` (the edition's shifts as `rotaShiftsOf` gives them).

## Errors (milestone 7)
`rota_letter_taken rota_group_taken rota_duty_exists rota_group_busy outside_week rota_contact_in_text
rota_contact_hidden`, and `stale not_member forbidden in_use bad_value bad_phone name_required`.

## RPC signatures (milestone 7)

| RPC | Parameters | Returns | Role |
|---|---|---|---|
| `load_rota` | `p_edition bigint` | `jsonb` | authenticated (invoker) |
| `get_rota_contacts` | `p_edition bigint` | `jsonb` | authenticated (invoker) |
| `set_rota_contact` | `p_group bigint, p_phone text` | `void` | authenticated |
| `set_rota_shifts` | `p_edition bigint, p_shifts jsonb` | `void` | authenticated |

`app.may_write_rota` and `app.may_see_rota_contacts` are granted to `authenticated` (the policies run them);
`app.rota_shift_active`, `app.rota_no_contact` and `app.rota_clean_diets` run inside the definer guards and functions
only (not granted). Anon gets nothing new: its reach stays the six link functions. The Security Advisor's count of
signed-in definer functions grows by two (`set_rota_contact`, `set_rota_shifts`). `on delete set null (group_id)`
needs PostgreSQL 15 or later (Supabase's).

# v18 — day owners, availability by ranges, transport in two parts (the reset, phase 1; schema v18)

(v26 dropped the day owners — `day_owners`, `set_day_owners`, `mark_day_seen`, `Week.dayOwners`: their clauses below
are the record of v18–v25 only. «v26» at the end of this file.)

What the reset's new screens will ask of the data (DECISIONS «הריסט — מסכים לפי תפקיד ושלב»): a pair of
trainees per day, availability typed as time ranges, a transport's request apart from its driver, and approvals
by the staff of both teams. **No screen was rebuilt in this phase**, and none calls the five new functions
yet; a few sentences of wording were corrected with the rules they state — the lesson panel's line for logistics
whose details are closed (`src/screens/stages/PaymentStage.tsx`), beside `transport_hidden`'s text
(`src/errors.ts`), the approvals queue's note on who sees, «לוגיסטיקה»'s «רק הסעות / סכומים שאושרו» (who approves is
no longer the instructor alone: `ApprovalsScreen.tsx`, `LogisticsScreen.tsx`), and «עזרה» (`docs/GUIDE.he.md`). What an old screen reads through
a rule that changed, changes with the rule (below): the lesson panel's transport details now open for an edition's
admin who is not the handler, and for logistics on a pending request; and «לוגיסטיקה ← הסעות», which still lists
the **approved** transports only (`transportRows`), now shows an edition's admin who handles none of them every
row's details (the pickup time and the driver; the address and the phone behind «כולל כתובות וטלפונים»), its
«סימון «סודר»» and «עריכה» (`set_transport_details`, which now lets that admin through), the «סודרו N» count and
the files with personal data — where before every row read `transport_hidden`'s text.

The same two implementations: `supabase/schema.sql` and `src/data/engine.ts` (behind `DemoPort`), held together by
`tests/parity`; the permissions per role, every refusal and the visibility matrix are `tests/sql/reset.test.ts`.
**No new refusal code and no new role**: `members.role` stays `admin`, `content`, `logistics` (in the reset the
trainees are `content`, the two content staff are admins, the logistics staff are `logistics`). Checks run in the
order written; the first failure wins.

## Day owners — `day_owners`

A pair of trainees answers for each day of the week. `day_owners(edition_id → editions on delete cascade, day
smallint 0–4, member_id → members on delete cascade, seen_at timestamptz, primary key (edition_id, day,
member_id))`: at most two members a day (the function's rule, not a constraint); a member may own several days;
`seen_at` is when that owner last looked at the day's notices (null = never).

- **Read:** the edition's whole team — RLS on, one policy, `day_owners_read`: SELECT for `authenticated` where
  `app.can_see_edition(edition_id)`. `authenticated` has SELECT only (no INSERT, UPDATE or DELETE grant: both
  writes are functions); anon nothing.
- **In a Week:** `load_week` returns `dayOwners: [{day, member_id, seen_at}]`, ordered by day, then member id
  (`Week.dayOwners`, `DayOwner` in `src/domain/types.ts`; `seen_at` an ISO UTC string as the escorts' ticks are, or
  null). Ids and times only, so it is in the device's offline copy with the rest (`WEEK_KEYS`).
- **Not in Realtime** (on the never-publish list): the week reloads after the write.
- `start_edition` copies no owners (a new year, a new team); deleting a member deletes their rows (the foreign
  key; `DemoSettings.deleteMember` the same); `app.member_has_history` does not count them. The demo starts with none.

### `setDayOwners(day, members[])` — `set_day_owners(p_edition, p_day, p_members bigint[])` → `void`

Definer. In this order:
1. an admin of the edition, a global admin included (`app.require_edition_admin`, as `set_grid_rules`): no role
   there, or no such edition → `not_member`; not an admin → `forbidden`. No `archived` refusal — `set_grid_rules`
   has none: an archived edition's admin passes;
2. `p_day` 0–4 (`bad_value`; null too);
3. `p_members` (null = none): more than two, a null element, a repeat, or a member who cannot handle speakers in
   this edition — `app.can_handle(member, edition)`: an **active** member with role `content` or `admin`, of this
   edition or of every edition — → `bad_value`.

Then, one change to an edition's owners at a time (an advisory lock per edition): the same set as stored →
nothing written, nothing logged. Else the day's owners are **replaced**: the rows of members not listed are
deleted, a member already there keeps their `seen_at`, a new one starts at null. Logged once: `editions ·
day_owners`, `entity_id` the edition, detail `{day, members: [ids, ascending]}`.

A member is checked when the day is set: an owner deactivated later, or moved to logistics, keeps the row until
the day is set again.

### `markDaySeen(day)` — `mark_day_seen(p_edition, p_day)` → `void`

Definer. In this order:
1. no role in the edition (`app.my_role` null) → `not_member`;
2. `p_day` 0–4 (`bad_value`);
3. the caller is one of that day's owners — the row of their member id for this edition (`app.my_member_id`) —
   else `forbidden`.

Sets that row's `seen_at = now()`. Not logged. No `archived` refusal: an owner of an archived edition's day passes.

## Availability as time ranges — an input method

`slot_availability` stays the one store («The speaker pool», `setSlotAvailability`): a range is never saved, only
the slots it decides. Lesson rows are mostly 90 minutes, so a range and a row seldom meet edge to edge — the rule
below is the v6→v14 conversion's, word for word.

### `setAvailabilityRanges(edition, speaker, days[], ranges[], rest)` — `set_availability_ranges(p_edition, p_speaker, p_days integer[], p_ranges jsonb, p_rest text default null)` → `integer`

Definer; who, and which speaker, exactly as `set_slot_availability`. In this order:
1. editor of the edition (`app.require_editor`: `not_member` / `forbidden` for logistics / `archived` for a
   non-admin of an archive or archived edition);
2. the speaker exists and is not retired (`speaker_retired`);
3. `p_days`: one to five days, each 0–4, no repeat — the days this call REPLACES (`bad_value`; null or empty too);
4. `p_ranges` (null or a JSON null = none): a JSON array of at most 40 (`LIMITS.avail_ranges`) objects
   `{day, start, end, kind}` — exactly these four keys; `day` a whole number, one of `p_days`; `start` and `end`
   whole numbers 0–1830 (minutes from the day's 00:00, the grid's convention — the grid itself runs 375–1830; a
   multiple of 5 is not asked), `start < end`; `kind` `can` or `cannot`. Anything else → `bad_value`;
5. `p_rest`: null, `can` or `cannot` (`bad_value`) — what a lesson row of those days that NO range decides
   becomes (null = no mark).

Effect, one replacement at a time per edition and speaker (an advisory lock). For each day of `p_days` the
speaker's `slot_availability` rows of that day in this edition are deleted — every one, a row the window no longer
has included, their notes with them. Then every lesson row in play that day (`app.lesson_rows` ≡
`activeLessonRows`) gets a verdict, in this order:
- `cannot` if ANY `cannot` range of that day overlaps the row at all (`start < row.end_min and end > row.start_min`);
- else `can` if ONE `can` range of that day covers the row whole (`start ≤ row.start_min and end ≥ row.end_min` —
  two ranges never add up to a row);
- else `p_rest`.

A verdict that is not null is a row: `note` null, `updated_by` the actor. The other days are untouched. Returns
the number of rows written. So on the template's grid «יכול/ה 17:00–19:00» marks 17:30–19:00 alone (16:00–17:30
is only partly covered: no mark, or `p_rest`), while «לא 17:00–19:00» marks both.

**Logged always, once per call** — also when nothing was marked, or the rows came out as they were: `approaches ·
availability`, `entity_id` the speaker's approach in this edition (or null), detail `{speaker, days: [ascending],
ranges: <how many were given>, marked: <rows written>, rest}` — never a note, never a line per slot. `activity`
returns it (it matches `detail.speaker`); `timeline()` (`src/domain/activityText.ts`) reads a numeric `marked` as
«עודכנה הזמינות — N משבצות» («משבצת אחת» for 1), and the per-slot shape as before.

The pure twin is `rangesToSlots(rows, edition, days, ranges, rest)` (`src/domain/availability.ts`, beside
`coveredRows`): `{day, row_id, kind}[]`, by day, then the row's start; no validation. The engine writes what it
returns, and a screen may preview with it. The browser cleans first with `cleanAvailabilityRanges`
(`src/data/speakerRules.ts`, ≡ steps 3–5). `port.speakers.setAvailabilityRanges(edition, speaker, days, ranges,
rest?)` answers the count.

`set_slot_availability` is unchanged: a slot marked through it on a replaced day stands until the next replacement.

## Transport in two parts

`transport_details.pickup_min` (v18; added by `add column if not exists`): an integer, null or 0–1830 — the
pickup time as minutes from 00:00 of the lesson's grid day (the grid's convention: 24:30 is 1470), for a board
drawn along a time line. `pickup_time`, as typed, stays. It is the row's — personal data like the rest: never in
`load_week`, Realtime or the offline copy (`pickup_min` is a `PERSONAL_KEYS` key, `src/offline/snapshot.ts`), and
gone with the row (`set_payment` to `none`, `reopen_lesson`, the purge). Written by `set_transport_request` alone
(`set_transport_details` never touches it). Read by whoever may see the row — through `get_transports_for`, or the
table itself, whose SELECT grant and policy (`transport_details_read`, `app.may_see_transport`) cover the new column
as the rest (a direct `select pickup_min from transport_details`; the same people either way). `get_transport_details`
still answers its five fields, and the archive's personal-data file keeps its five (`supabaseOutputs.ts` names them).

Both functions PATCH. `p_fields` is a JSON object: a key that is there is written (a text cleaned and limited as
`set_transport_details` does — one line, empty → null), a key that is not there stays as it is, any other key →
`bad_value`. Neither takes a version or raises the lesson's (as `set_transport_details`). Nothing changed → no-op,
nothing logged; else logged as `set_transport_details` logs: `lessons · transport`, detail `{fields: [the changed
field names]}` — the names only, never a value. In the browser: `TransportRequestPatch`, `TransportDriverPatch`
(`src/data/commands.ts`), cleaned by `cleanTransportRequest` / `cleanTransportDriver` (`src/data/stageRules.ts`;
`STAGE_LIMITS.pickup_min_max` = 1830) — an `undefined` value is an absent key.

### `setTransportRequest(lesson, patch)` — `set_transport_request(p_lesson, p_fields jsonb)` → `void`

The request's part — where and when to collect the speaker. Definer; who as `set_payment`. In this order:
1. the lesson exists and is not cancelled (`stale`); it is locked;
2. editor of its edition (`app.require_editor`: `not_member` / `forbidden` for logistics / `archived` for a non-admin);
3. the lesson closed (`not_closed`), and the caller its handler or an admin of the edition (`not_handler`) —
   `app.require_handler`;
4. `transport <> 'none'` (`no_transport`);
5. the caller may read the row back — `app.may_see_transport` (below), as `set_transport_details` asks — else
   `transport_hidden`: who writes a pickup is who reads it. So a practice or demo week's handler and admin, and an
   archived edition's own admin (before the purge and after it — a purged edition's row stays gone), write none; a
   global admin still does;
6. `p_fields` an object (null, an array, a string → `bad_value`); its keys among `pickup_address`, `pickup_time`,
   `pickup_min` (`bad_value`); each text a JSON string or null (`bad_value`); `pickup_min` null or a whole number
   0–1830 (`bad_value`); `pickup_address` ≤ 200, `pickup_time` ≤ 60 (`bad_value`).

**Whatever the approval says** — `pending`, `approved` or `rejected`: the request is filled BEFORE it is approved.
The changed names are logged in the order `pickup_address`, `pickup_time`, `pickup_min`. (`set_payment` itself has
no gate on the edition's kind — an amount and the word «הסעה» are not personal data; the pickup is.)

### `setTransportDriver(lesson, patch)` — `set_transport_driver(p_lesson, p_fields jsonb)` → `void`

The driver's part. Definer; who as `set_paid`. In this order:
1. the lesson exists and is not cancelled (`stale`); it is locked;
2. logistics or an admin of its edition (`app.require_logistics`: `not_member`; a content member `forbidden`;
   `archived` for a non-admin of an archive or archived edition);
3. `transport <> 'none'` (`no_transport`);
4. `approval = 'approved'`, and the caller may read the row back (`app.may_see_transport`); either fault is
   `transport_hidden` — before the approval there is no driver to arrange (the code `set_transport_details` gave
   logistics before v18), and a practice or demo week's logistics and admin, or an archived edition's own admin,
   read no driver, so write none (a global admin still does);
5. `p_fields` an object; its keys among `driver_name`, `driver_phone`, `arranged`; a name or a phone a JSON string
   or null; `arranged` a JSON boolean (a null is refused) → `bad_value`; `driver_name` ≤ 80, `driver_phone` ≤ 40
   (`bad_value`); a phone with fewer than 6 digits → `bad_phone`.

The changed names are logged in the order `driver_name`, `driver_phone`, `arranged`. A first write with no row yet
makes one, `arranged` false unless given.

**`set_transport_details` stays as it is** in the schema, all five fields at once — but **no screen calls it since
the reset's phase 5** (the grid panel's form and an archive's lesson were its last callers; the port's
`setTransport` is gone; it stays in v19 for the schema, parity pins it, and a later schema version may drop it).
Through it the handler and the edition's admins, and since v18 logistics on a pending request, could still write
the driver before the approval and the pickup after it: the split is the screens' to keep, the two functions' to
enforce for them, and not yet a rule of the row.

## Who sees a lesson's transport details — `app.may_see_transport` (v18)

In a `real` edition that is not `archived`:

| caller | no transport asked (`transport = 'none'`) | asked, `pending` | asked, `approved` | asked, `rejected` |
|---|---|---|---|---|
| a global admin | yes | yes | yes | yes |
| an admin of the edition (v18) | yes | yes | yes | yes |
| the lesson's handler (content) | yes | yes | yes | yes |
| another content member | no | no | no | no |
| logistics of the edition | no | **yes** (v18) | yes | no |

In a practice, demo, archive or archived edition: a global admin alone, as before. «yes» with no transport asked
is the read's five nulls; a write there is `no_transport`. The one predicate is the policy `transport_details_read`,
`get_transport_details`, every writer of the row — `set_transport_details`, `set_transport_request` and
`set_transport_driver` (each `transport_hidden` for a caller it does not admit: nobody writes a pickup or a driver
they cannot read back) — every row of `get_transports_for` (pending and approved, each
with `approval` and `pickup_min` — «The logistics screen's transports», above) and `lesson_import_notes`
(`get_import_note`: on an archive's lessons, a global admin alone — unchanged). The escort's link is unchanged:
`escort_view` shows the driver once the transport is approved and arranged, never the pickup; `escort_pickup`
writes the address and reads nothing.

## Approvals by the staff of both teams — `decide_payments`

Stated where it lives («From placement to arrival», `decidePayments`): a global admin as before, or — lesson by
lesson — an admin or a logistics member of that lesson's own real, non-archived edition. One approval is enough.

## Who is refused, where the roles differ

| caller | `set_day_owners` | `mark_day_seen` | ranges | request | driver | `decide_payments` |
|---|---|---|---|---|---|---|
| logistics of ANOTHER edition | `not_member` | `not_member` | `not_member` | `not_member` | `not_member` | `forbidden` (at the lesson) |
| an archived edition's member, not an admin | `forbidden` | an owner passes | content `archived`, logistics `forbidden` | content `archived`, logistics `forbidden` | logistics `archived`, content `forbidden` | `forbidden` |
| an archived edition's own admin (not global) | passes | an owner passes | passes | `transport_hidden` | `transport_hidden` | `forbidden` (at the lesson) |
| a practice or demo week's team | its admin passes | an owner passes | content, admin pass | handler, admin `transport_hidden` | logistics, admin `transport_hidden` | `forbidden` |

## Errors (v18)

No new code: `bad_value forbidden not_member archived stale speaker_retired not_closed not_handler no_transport
transport_hidden bad_phone`. `transport_hidden`'s Hebrew (`src/errors.ts`) now says who sees: the handler, the
instructor, and the logistics staff from the moment a transport is asked — and that the driver is set after the
approval. It is also the two new writers' answer to a caller who may not read the row back (step 5 / step 4 above).

## RPC signatures (v18)

| RPC | Parameters | Returns | Role |
|---|---|---|---|
| `set_day_owners` | `p_edition bigint, p_day integer, p_members bigint[]` | `void` | authenticated |
| `mark_day_seen` | `p_edition bigint, p_day integer` | `void` | authenticated |
| `set_availability_ranges` | `p_edition bigint, p_speaker bigint, p_days integer[], p_ranges jsonb, p_rest text default null` | `integer` | authenticated |
| `set_transport_request` | `p_lesson bigint, p_fields jsonb` | `void` | authenticated |
| `set_transport_driver` | `p_lesson bigint, p_fields jsonb` | `void` | authenticated |

Changed under the same signatures: `decide_payments`, `get_transports_for` (invoker), `load_week` (invoker) and
`app.may_see_transport`. `get_transport_details`, `set_transport_details` and `set_slot_availability` are as they were.

The five are SECURITY DEFINER with `search_path = ''`, each checking its caller. No new `app.*` function is a
browser's to run; anon gets nothing new — its reach stays `ping` and the six link functions. The Security Advisor's
count of signed-in definer functions grows by five, 68 → 73 (80 warnings in all: 73 + 6 + 1); `tests/sql/schema.test.ts`
pins the list, `day_owners`' one policy and its grants. Nothing saved changes in the run: `tests/sql/upgrade.test.ts`
re-runs the file on five bases, v13–v17 (v17 = `035f6fa`, what production runs), and compares the catalog with a
fresh install.

On both ports for phases 2–3, called by no screen yet: `WeekCommands.setDayOwners`, `markDaySeen`,
`setTransportRequest`, `setTransportDriver` (`src/data/commands.ts`) and `port.speakers.setAvailabilityRanges`
(`src/data/speakers.ts`).

# v19 — the logistics home, and what the guests' site reads (the reset, phase 4; schema v19)

The last schema run of the reset: phase 5 (the guests' site, the presentations page, the cleanup) needs no
schema change, so everything it reads is here. The owner's decisions (19.11, DECISIONS «הריסט, שלב 4»): the guests'
site stays behind the EXISTING schedule link — **no new anon function**, anon's reach stays `ping` and the six link
functions; a speaker's photo is small and stored in the database (no Storage bucket), shown to a guest only through
`schedule_view`, only while that edition's approach has `public_ok` — taken back, gone at once; the grid's fixed rows
reach the guests (the label and times, no person); a lesson's note for guests is optional, ≤ 400.

The same two implementations: `supabase/schema.sql` and `src/data/engine.ts` (behind `DemoPort`), held together by
`tests/parity` (its six «v19» scenarios); the permissions per role and every refusal in order are
`tests/sql/v19.test.ts`. **No new refusal code and no new role.** Checks run in the order written; the first failure
wins.

## The new columns (each `add column if not exists`, its check named by PostgreSQL)

| column | type | default on every old row |
|---|---|---|
| `speakers.public_bio` | `text`, `char_length ≤ 600` | null |
| `approaches.public_ok` | `boolean not null` | `false` |
| `lessons.public_note` | `text`, `char_length ≤ 400` | null |
| `source_files.kind` | `text not null`, `source` or `presentation` | `source` |
| `rota_cohorts.helps_rota` | `boolean not null` | `true` |
| `rota_cohorts.can_drive` | `boolean not null` | `false` |
| `rota_prep_tasks.kind` | `text not null`, `task` or `item` | `task` |
| `rota_prep_tasks.qty` | `text`, `char_length ≤ 40` | null |

`source_files_mime_check` takes five types — PDF, PNG, JPEG, Word, PowerPoint
(`application/vnd.openxmlformats-officedocument.presentationml.presentation`), written one way in the table and in
the guarded block that replaces a v10–v18 check lacking PowerPoint (dropped and added again only then); beside it
`source_files_pptx_kind`: `mime <> PPTX or kind = 'presentation'` — a PowerPoint file is only ever a presentation.

## A speaker's photo — `speaker_photos`

`speaker_photos(speaker_id primary key → speakers on delete cascade, image bytea not null, octet_length 100–20480,
uploaded_by → members on delete set null, uploaded_at timestamptz not null default now())` — one per speaker, across
years, like the speaker's row. RLS on, one policy, `speaker_photos_read`: SELECT for `authenticated` where
`(select app.is_member())` (any member, as `speakers_read`). `authenticated` has SELECT only; anon nothing. **Never in
Realtime** (the never-publish list) and never in `load_week` (which says `has_photo` alone), the offline copy, a log
or a file. `app.member_has_history` counts `uploaded_by`; deleting a speaker deletes the photo.

**`app.photo_ok(bytea)` ≡ `photoOk` (`src/domain/photo.ts`)**, immutable, run by no API role: 100–20480 bytes; SOI
(`FFD8`); then marker segments, each `FF`, a marker and a two-byte length ≥ 2 that stays inside the file (no fill
bytes) — only APP0 (length ≥ 7, starting `JFIF\0`), APP14, DQT, DHT, DRI and exactly one SOF0/SOF1 (length ≥ 8, height
and width 1–512) — until one SOS, which needs that SOF; after the SOS segment every byte up to the last two is entropy
data, where `FF` is followed only by `00` or a restart marker `D0`–`D7` (an `FF` right before the end fails); the last
two bytes are EOI (`FFD9`), nothing after. Everything else is false — APP1–APP13 and APP15 (EXIF, XMP, ICC…), COM, a
progressive or any other SOF, a second scan, bytes after the end. The browser re-encodes a picked picture on a canvas
(≤ 512px, the quality stepped down to fit 20 KB), strips what is left (`src/reader/jpeg.ts`) and checks `photoOk`
before it sends; the database checks again.

### `setPhoto(edition, speaker, photo)` — `set_speaker_photo(p_edition bigint, p_speaker bigint, p_photo text)` → `void`

Definer. In this order:
1. editor of the edition (`app.require_editor`: `not_member` / `forbidden` for logistics / `archived` for a non-admin
   of an archive or archived edition);
2. the speaker, locked (`for update`); none → `stale`;
3. `app.may_edit_speaker(edition, speaker, me)` — a global admin; in a real, live edition its admins and the
   speaker's handler there — else `not_handler` (so a practice or demo week's team, and an archived edition's own
   admin, set no photo);
4. `p_photo` null: the row is deleted, and **only if there was one** logged `speakers · photo`, detail
   `{"set": false}`. Done.
5. `p_photo`: at most 27308 characters (20 KB as base64), a multiple of 4, `^[A-Za-z0-9+/]+={0,2}$` (no data: prefix,
   no line break, no URL-safe letters), decoded by PostgreSQL's `decode(…, 'base64')` (padding bits that are not
   zero are accepted: the bytes are the same), and `app.photo_ok` — any fault → `bad_file`.

Then stored, replacing the old one (`uploaded_by` the caller's member id, `uploaded_at` now), and logged `speakers ·
photo`, detail `{"set": true}` — every time, the same photo again included. The log never holds a byte of it. The
speaker's own row and version are untouched.

### `photo(speaker)` — `get_speaker_photo(p_speaker bigint)` → `jsonb`

Invoker, `language sql`, STABLE: exactly `{photo, uploaded_at}` — `photo` the stored bytes as canonical base64 with
no line breaks (`encode`'s are taken out), `uploaded_at` as `toISOString` writes it — or null: none stored, or not the
caller's to see (the table's policy). One speaker at a time.

## The approval to appear — `setPublicOk(edition, approach, version, ok)` — `set_public_ok(p_approach bigint, p_version integer, p_ok boolean)` → `void`

Definer; `set_approach_status`'s rule. In this order:
1. the approach, locked; none → `stale`;
2. editor of its edition (`app.require_editor`);
3. an admin of the edition, or the approach's owner — else `not_handler`;
4. a MARK (`p_ok` true) needs the speaker-edit rule too, `app.may_edit_speaker` (a global admin, or in a real edition
   that is not archived its admin or the speaker's handler there) — else `not_handler`. A practice or demo week, where
   anyone may claim any pool speaker, would otherwise publish the photo and words the real edition stored, which nobody
   asked the speaker for. Taking a mark back (`false`) needs no more than 3;
5. `p_version` ≠ the approach's version → `stale`;
6. `p_ok` null → `bad_value`.

The same value as stored: nothing written, no version change, nothing logged. Else `public_ok := p_ok`, `version + 1`;
the approaches trigger (`app.log_activity`) logs the update with its usual detail `{status, owner, speaker}` and, on an
UPDATE that changed it, `public_ok` (the new value) — `timeline()` reads it as «אושר/אושרה להופיע באתר האורחים» /
«הוסר/הוסרה מאתר האורחים», never as a note. In `load_week`'s approaches. `start_edition` copies no approach: every year
starts with nobody approved. A practice week's link therefore shows nobody its own team marked (step 4) — only what
a global admin chose to mark there.

## A speaker's public words — `public_bio` through `create_speaker` / `update_speaker`

`p_fields.public_bio` / `p_patch.public_bio`: `app.clean_block(…, 600)` (CRLF → LF, ASCII white space trimmed at both
ends, empty → null, longer → `bad_value`), then `app.has_contact` → `contact_in_text` — checked right after
`bio_short` (so a bad `bio_short` wins, and `public_bio` is checked before `topics`). In the changed-field list it
follows `bio_short` (`{fields: […, "bio_short", "public_bio", …]}`); engine `SPEAKER_FIELDS` the same. Who, as every
field of the record: `app.may_edit_speaker`. In `load_week`'s speakers, with `has_photo` (whether a photo is stored).

## A lesson's note for guests — `public_note` through `update_lesson`

`p_patch.public_note`, after the two `bad_shape` checks: `app.clean_block(p_patch ->> 'public_note', 400)` (the value
as `->>` reads it — a number written out) → `bad_value`; then `app.has_contact` → `contact_in_text`. A patch without
the key keeps the note. The rest of `update_lesson` is as it was: `cell_closed`, `require_editor`, `memorial_slot` (a
memorial slot has no note), `stale`. Not a stage: `reopen_lesson` keeps it, like the title. In `load_week` with the
lesson's row.

## «נשלח לדפוס» — `setReaderSent(edition, sent)` — `set_reader_sent(p_edition bigint, p_sent boolean)` → `void`

Definer. In this order:
1. logistics or an admin of the edition (`app.require_logistics`, as `set_book_order`): no role there or no such
   edition → `not_member`; a content member → `forbidden`; a non-admin of an archive or archived edition → `archived`;
2. `p_sent` null → `bad_value` (so a content member's null is `forbidden`: the role first).

`true`: `editions.settings.reader_sent := {at: now as toISOString writes it, by: the caller's member id}` — sending
again re-stamps both. `false`: the key removed; when there is none, the row is not even written. Not logged. In
`load_week` with the edition's settings. `start_edition` does not carry it. The browser's «נוספו N קבצים אחרי השליחה»
is `filesAfterSent(week)` (`src/reader/model.ts`): the edition's non-presentation files uploaded after `at`.

## Presentations — `source_files.kind`

### `register_source_file(p_edition, p_lesson, p_path, p_display_name, p_pages, p_kind text default 'source')` → `jsonb` (the row)

The five-argument signature is dropped (`drop function if exists`, its grant line replaced: a grant naming it would
fail the whole run), so the name is one function and a five-argument call still resolves — to `p_kind` `source`. The
order of «Sources and the reader» above, with the type check widened and three steps after it:
- … `no_file`; the object's type not one of the **five** or not its extension's (`app.source_mime_ok`: PowerPoint is
  `.pptx`), or its size → `bad_file`;
- `p_kind` null or not `source` / `presentation` → `bad_value`;
- a presentation on a memorial slot → `bad_value` (a slot's files are its fallen's, for the reader);
- a PowerPoint file as a source → `bad_file`;
- then the display name and the pages (`bad_value`), as before.

A retry (a row already at the path) answers that row whatever `p_kind` says. A presentation: on a lesson its slides —
any of the five types; it keeps the lesson's lead as `speaker_id`, exactly as a source does (so a reopen shows it «מהמרצה
הקודם» too), and its `page_count` as for a source (a PDF's pages, a picture 1, else null); on the cover path the week's
own («המצגת המלווה לשבוע»: the cover path is the edition's admins', as the poster — `app.source_refusal` is unchanged
and refuses Word alone there, so the browser's `checkPicked` refuses a Word presentation on that path before the bytes
go up, `bad_file`) — an EDITION-LEVEL presentation is exactly `lesson_id` null, `cover` false (and
`speaker_id` / `fallen_id` null), whatever the edition's cover is. **A presentation never touches the lesson** —
`sources_kind`, `in_reader`, `version` — **is never the reader's cover** (`cover` false; `set_reader_cover` refuses it,
`bad_value`) **and is never in the reader** (`readerFilesOf`, `readerManifest`, `unreadForReader`, `printRows` skip
it). The current speaker's «first file» counts sources only: a lesson whose first file was a presentation still goes
`pending` → `sheet` and into the reader with its first source. In `load_week`'s `sourceFiles` with `kind`.

The bucket: the guarded block that creates it inserts the five types, and on a bucket whose list lacks PowerPoint
appends it (`allowed_mime_types || array[PPTX]`; a list someone cleared — null, every type — is left alone); the rest
of the block is as it was (it never rewrites the size, it always makes the bucket private again). `app.source_path_re`
≡ `SOURCE_PATH_RE` takes `.pptx`.

## The cohorts' two flags, and Saturday night's shopping list («תורנויות»)

(v20: `helps_rota` became the duties a cohort helps in, `rota_cohort_duties`, and `not_helping` became `not_eligible` —
«v20» below.)

- `rota_cohorts.helps_rota` («עוזרת בתורנויות»): off, the fair suggestion leaves its groups out, `unevenLoad` ignores
  them, and an assignment made by hand to one is the warning `not_helping`; its presence still counts (the meals).
  `can_drive` («הצוות שלה יכול להסיע»): the transport board lists such cohorts (names only), those on campus that day
  first. The guard (`app.rota_cohorts_guard`), after `sort`: a null flag → `bad_value` (before the NOT NULL).
  Column grants: INSERT and UPDATE of both.
- `rota_prep_tasks.kind` (`task` / `item`) and `qty`: the guard (`app.rota_prep_guard`), after the text: `kind` null or
  unknown → `bad_value`; then `qty` := `app.rota_no_contact(app.clean_line(qty, 40))` (`bad_value` /
  `rota_contact_in_text`) WHATEVER the kind — a phone sent in a task's quantity refuses too — and a task's := null.
  «נקנה» is `done`. Column grants: INSERT and UPDATE of both.
  `addPrepTasks(edition, rows, kind)` is still ONE insert, its sort continuing the edition's last over both kinds.
- `load_rota`: cohorts exactly `id edition_id letter name diets sort helps_rota can_drive`; prep exactly `id edition_id
  text group_id done sort kind qty`.
- `start_edition` copies each preparation's `kind` and `qty` (no group, not done); the dry run's counts are as they
  were. The archive's `rota.json` is `format_version` 6.

## `schedule_view(p_token)` → `jsonb` — the guests' schedule (v19)

The same link and the same rules (`app.link_for`: `link_invalid` alike for every bad token, the rate limit). Exactly
`{edition, rows, people, fixed}`:
- `edition`: exactly `{label, start_date}`, as before;
- `rows`: closed lessons and memorial slots (not cancelled) in grid order (day, start, the room's sort, id), each
  exactly `kind day date start_min end_min speaker title category room parallel note people` — the ten keys as
  before (`speaker` still every name, the lead first, then by speaker id, joined « · », whatever was approved), and
  `note` (the lesson's `public_note`; a memorial slot's null) and `people` (indexes into `people`, in the lesson's
  order — lead first, then speaker id; a memorial slot's `[]`);
- `people`: exactly `[{label, bio, photo}]` — a speaker counts only when an approach exists with the link's
  edition, that speaker and `public_ok`; each speaker once, by first appearance (the rows' order, then the lesson's;
  a draft never counts); `label` = `app.speaker_label` (title + name), `bio` = `public_bio`, `photo` =
  `data:image/jpeg;base64,` and the stored bytes (canonical, no line breaks), or null;
- `fixed`: exactly `[{day, start_min, end_min, label}]` — the edition's `grid_rows` of kind `fixed` or `kk` (meals,
  prayers, «מכריכה לכריכה»), one per day 0–4 in the row's `days` that the window lets through (`rowActive` ≡
  `app.kk_rows`: not a Sunday row ending by `first_day_from`, not a Thursday row starting at `last_day_until` or
  later), by day, start, end, label (`collate "C"`). A row's words and times — never a person.

Never a contact, an amount, a note of the team's (`bio_short`, `vetted_note`, `sources_note`, `approval_note`), a
disambiguator, a photo's bytes outside a `people` entry, who uploaded it, or `public_ok` itself. No cap in SQL on the
answer's size: ≈ 20 KB a photo, so ≈ 1 MB for some fifty approved speakers with photos (the owner's budget). The
engine's twin is `publicSchedule(week, photoOf)` (`src/exports/publicSchedule.ts`); `ScheduleEntry` (the reader, the
rota, the designer) and `app.export_snapshots_guard` (ten keys) are unchanged. The types: `ScheduleView`,
`PublicScheduleRow`, `PublicPerson`, `FixedRow` (`src/data/publicPort.ts`).

**The guests' only door.** Nothing of a photo, a speaker's public words or a lesson's note reaches anon any other way:
`escort_view` and `kk_form` are as they were (`tests/sql/v19.test.ts` asserts their answers carry none of it), and
anon executes none of the four new functions and reads no table.

## `load_week` (v19)

Speakers add exactly `public_bio`, `has_photo`; approaches `public_ok`; `sourceFiles` `kind`; lessons `public_note`
(the row's `to_jsonb`); the edition's settings `reader_sent` when set. Never a photo's bytes.

## Errors (v19)

No new code: `bad_value bad_file forbidden not_member archived stale not_handler contact_in_text memorial_slot
bad_shape cell_closed no_file rota_contact_in_text name_required`.

## RPC signatures (v19)

| RPC | Parameters | Returns | Role |
|---|---|---|---|
| `set_reader_sent` | `p_edition bigint, p_sent boolean` | `void` | authenticated |
| `set_speaker_photo` | `p_edition bigint, p_speaker bigint, p_photo text` | `void` | authenticated |
| `get_speaker_photo` | `p_speaker bigint` | `jsonb` | authenticated (invoker) |
| `set_public_ok` | `p_approach bigint, p_version integer, p_ok boolean` | `void` | authenticated |
| `register_source_file` | `p_edition bigint, p_lesson bigint, p_path text, p_display_name text, p_pages integer, p_kind text default 'source'` | `jsonb` | authenticated |

Changed under the same signatures: `create_speaker`, `update_speaker`, `update_lesson`, `start_edition`, `load_week`
and `load_rota` (invoker), `schedule_view` (anon), `app.log_activity`, `app.member_has_history`, the two rota guards,
`app.source_path_re`, `app.source_mime_ok`. `app.photo_ok` runs inside `set_speaker_photo` only (no API role executes
it). The three writers are SECURITY DEFINER with `search_path = ''`, each checking its caller; the Security Advisor's
count of signed-in definer functions grows by three, 73 → 76 (83 warnings in all: 76 + 6 + 1); anon's reach is as it
was. `tests/sql/schema.test.ts` pins the lists; `tests/sql/upgrade.test.ts` re-runs the file on six bases, v13–v18
(v18 = `512ae35`, what production runs), checks the old rows' defaults, PowerPoint appended to the bucket's list, and
that what v19 writes between two runs — a photo, an approval, «נשלח לדפוס», an item — survives the second, and
compares the catalog with a fresh install.

On both ports: `port.sources.setReaderSent`, `UploadOptions.kind` (`src/data/sources.ts`); `port.speakers.photo`,
`setPhoto`, `setPublicOk`, `SpeakerFields.public_bio` (`src/data/speakers.ts`); `LessonPatch.public_note`
(`src/data/commands.ts`); `RotaPort.addPrepTasks(edition, rows, kind)` (`src/data/rota.ts`).

# v20 — the cohorts' numbers and help, the staff's schedule, the escort's presentation (schema v20)

The owner's feedback on logistics and presentations (DECISIONS «גרסה 20 — הערות הלוגיסטיקה והמצגות»). Where this section and «תורנויות» or v19's
«The cohorts' two flags» differ, this one holds. Still no engine for the rota: `src/data/demoRota.ts` and
`src/testing/rotaCases.ts` hold it to the SQL; the escort's page is a link answer, so it is parity-tested
(`tests/parity/scenariosV20.ts`, every step pinned with `is`).

## A cohort's numbers and its staff contact — `rota_cohorts`

- **Gone:** `diets` (v16–v19's free-typed labels and counts — the run drops the column: no edition held a cohort) and
  `helps_rota` (v19's flag — converted, below). `app.rota_clean_diets` is dropped.
- **New, each NULL = TBD:** `trainees`, `diet_veg` («צמחוני/טבעוני»), `diet_gf` («ללא גלוטן»), `diet_both` («מהם גם וגם»),
  each a whole number 0–1000; `contact_name` («איש/אשת קשר מהצוות»: one line ≤ 80, no phone or e-mail — its phone has its
  own table). The browser's split (`dietSplit`, `src/domain/rota.ts`): veg only = veg − both, gluten-free only = gf −
  both, both, regular = trainees − veg − gf + both — each null where a number it needs is TBD.
- **The guard** (`app.rota_cohorts_guard`), in this order (≡ `cleanCohortFields`, `src/data/rota.ts`): `edition_id`
  unchanged (`bad_value`), `letter`, `name`, `contact_name` (`bad_value` / `rota_contact_in_text`), the four numbers
  (`bad_value`), then between them, where both sides are known: both ≤ veg and both ≤ gf, veg ≤ trainees and gf ≤
  trainees (the review: either above the trainees can never fit, whatever is typed later — both ≤ each, so veg + gf −
  both ≥ either), and — all four known — veg + gf − both ≤ trainees → else **`rota_diets_exceed`**; the sort;
  `can_drive` (a null `bad_value`).
- Column grants: INSERT and UPDATE of `letter name trainees diet_veg diet_gf diet_both contact_name sort can_drive`
  (and INSERT `edition_id`).

## The duties a cohort helps in — `rota_cohort_duties`

`(edition_id, cohort_id, duty_id)`, PK `(cohort_id, duty_id)`; FKs `(cohort_id, edition_id)` → cohorts and `(duty_id,
edition_id)` → duties, both cascade (another edition's id is 23503 → `stale`). A row = the cohort helps in that duty;
**no row for a cohort = it helps in none** (its presence still counts — the meals). Read with `app.can_see_edition`,
insert and delete with `app.may_write_rota`; grants SELECT, INSERT `(edition_id, cohort_id, duty_id)`, DELETE (no
UPDATE). Never in Realtime.

- **A group needs a helping cohort:** `app.rota_groups_guard`, after its fields, on an INSERT or an UPDATE that changes
  `cohort_id`: a cohort of the row's edition with no `rota_cohort_duties` row → **`cohort_not_helping`** (a cohort that is
  not the edition's is left to the FK: `stale`). A group already in a cohort is never refused for staying there. The
  duties are read `FOR KEY SHARE` (the review): a delete of the cohort's last duty at the same moment waits for the
  group's transaction and then answers `in_use`; a delete made first makes the group wait, then `cohort_not_helping` —
  never a cohort with groups and no duty (`tests/sql/v20.test.ts`, two connections).
- **A cohort with groups keeps a duty:** `app.rota_cohort_duties_guard` (BEFORE DELETE, SECURITY INVOKER — it raises
  `in_use` itself): deleting a cohort's last row while it has groups → `in_use`, whether the row is deleted or the duty
  is (taking it). Deleting the cohort or the edition is never refused here.
- **The conversion** (once, in the schema run): v19's `helps_rota` true → every duty of its edition, false → none, then
  the column goes; on a v16–v18 database (no flag) every cohort → every duty. A v20 database has neither column and
  nothing to convert; what v20 wrote survives a second run (`tests/sql/upgrade.test.ts`).
- **The browser's rule** (`src/domain/rota.ts`): `cohortDutyIds(data, cohort)`, `cohortHelps(data, cohort)` (any duty),
  `groupHelpsIn(data, group, duty)`, `helpingGroups(data)` (the groups of cohorts that help in some duty). The fair
  suggestion (`src/domain/rotaSuggest.ts`) places a group only in a duty its cohort helps in (`eligible`), the least
  flexible first; an assignment made by hand outside them is the warning **`not_eligible`** (`src/domain/rotaWarnings.ts`;
  v19's `not_helping` is gone).

## A cohort's staff contact's phone — `rota_cohort_contacts`

`cohort_id` PK, `edition_id`, `phone` (one line ≤ 40, ≥ 6 digits); FK `(cohort_id, edition_id)` → cohorts (cascade).
Personal data, as a head's phone: read under `app.may_see_cohort_contacts(p_cohort)` (invoker; a global admin, or an
admin or logistics member of the cohort's edition when it is `real` and not `archived`), SELECT only — written by
`set_rota_contact` alone; never in `load_rota`, a Week, Realtime, the offline copy, a log or a file but the archive's
personal-data file.

- **`get_rota_contacts(p_edition)`** (invoker) answers the heads' rows `{group_id, head_phone}` (by group id), then the
  cohorts' `{cohort_id, phone}` (by cohort id), each row passing its own rule. `RotaPort.contacts` answers
  `RotaContactRow[]` (`isHeadContact` / `isCohortContact`).
- **`set_rota_contact(p_kind text, p_id bigint, p_phone text)`** (SECURITY DEFINER; v16–v19's `(bigint, text)` dropped with
  its grant), in this order: not a member `not_member`; `p_kind` not `group` / `cohort` `bad_value`; the row locked FOR
  KEY SHARE (gone `stale`); not of an edition the caller sees `not_member`; not the caller's to see (`may_see_rota_contacts`
  / `may_see_cohort_contacts`) `rota_contact_hidden`; blank or NULL deletes; else ≥ 6 digits (`bad_phone`); upsert. Never
  logged. `RotaPort.setContact({group: id} | {cohort: id}, phone)`.

## «חלוקה לקבוצות» — `splitCohort(e, cohort, sizes)` — `rota_split_cohort(p_edition bigint, p_cohort bigint, p_sizes integer[])` → `jsonb`

SECURITY INVOKER (every row through the caller's RLS and the guards; it raises its own refusals). In this order: no
sizes, more than 99, a size missing or outside 0–200 `bad_value`; not `app.may_write_rota` `forbidden`; the cohort not
the edition's `stale`; then the cohort's groups are deleted (their assignments and heads' phones with them; their
Saturday-night tasks keep their text without a group) and new ones inserted, numbered 1…n with these sizes (the guard:
`cohort_not_helping`). Answers the new groups as `load_rota` has them, by number. ONE call, one transaction. The
screen's «הצעה» is `splitSizes(trainees, perGroup)` (`src/domain/rota.ts`: ⌈trainees / perGroup⌉ groups, as equal as
possible, the larger first; an invalid input `[]`). `cleanSplitSizes` (`src/data/rota.ts`) ≡ the first check.

## `setCohortDuties(e, cohort, dutyIds)` — the set replaced

`cleanDutyIds` first (an array of positive whole numbers, deduplicated; else `bad_value`). **SupabaseRota:** ONE upsert
of the set (`onConflict (cohort_id, duty_id)`, duplicates ignored), then ONE delete of the cohort's other rows — two
requests, not one transaction: a delete refused (`in_use`) leaves the rows added. For a member who may not write, the
insert is RLS's `forbidden`; an empty set is a delete alone, which RLS makes a no-op without an error (as
`clearSuggested`). **DemoRota:** the same rules, `forbidden` for a non-writer always.

## The staff's shifts — no kind

`rota_staff_shifts.kind` is dropped (a lead's row stays as a shift; no «אחראי/ת» anywhere); the guard checks `day`, the
times, the who, the member, `note`; the grants lose `kind`. `staffOn(edition, staff, day, shift)` (`src/domain/rota.ts`)
is who is on in a shift; «לו״ז צוות» is `staffScheduleRows` / `staffScheduleTable` (`src/exports/staffSchedule.ts`).
v19's warning `no_lead` is gone.

## `load_rota` (v20)

Cohorts exactly `id edition_id letter name trainees diet_veg diet_gf diet_both contact_name sort can_drive`; staff
exactly `id edition_id day start_min end_min member_id name cohort_id note`; a new key **`cohortDuties`**
`[{cohort_id, duty_id}]` by `cohort_id`, `duty_id`. Never a phone.

## Next year, after the week, the archive (v20)

- **`start_edition`** also copies the cohorts (`letter name can_drive sort`; the numbers, the contact's name and phone
  TBD again) and the duties each helps in (by the duty's `name_key` in the new edition). Never presence, groups, heads,
  assignments or staff shifts. **`start_edition_preview`** gains `rota_cohorts` and `rota_cohort_duties` (counts).
- **`purge_edition_private`** also deletes the edition's `rota_cohort_contacts`, counted in `rota_contacts`.
- **The archive** (`format_version` 7): `rota.json` carries `cohortDuties` and no phone; the personal-data file adds
  `rota_cohort_contacts` (`[{cohort, cohort_id, contact_name, phone}]`, only those the exporter may see).

## `escort_view` — `presentation` (v20)

Every lesson gains exactly one key, `presentation`, a state — never a file's name, path or link:
- a memorial slot → `none`;
- else `file` when a `source_files` row of kind `presentation` is the lesson's and the CURRENT lead speaker's
  (`speaker_id`; a previous speaker's file does not count);
- else `link` when `presentation_url` is set;
- else `missing` when `sources_kind` is `presentation` or `sheet_presentation`;
- else `none`.
The engine's `escortPresentation` (`src/data/engine.ts`) is the twin; `EscortPresentation` / `EscortLesson.presentation`
in `src/data/publicPort.ts`. Anon's reach is as it was (the six link functions and `ping`).

## Errors (v20)

New: **`cohort_not_helping`** (a group into a cohort that helps in no duty), **`rota_diets_exceed`** (the numbers
between them). Also `in_use` (a cohort's last duty while it has groups), and `bad_value forbidden stale not_member
rota_contact_hidden rota_contact_in_text bad_phone name_required`.

## RPC signatures (v20)

| RPC | Parameters | Returns | Role |
|---|---|---|---|
| `set_rota_contact` | `p_kind text, p_id bigint, p_phone text` | `void` | authenticated |
| `rota_split_cohort` | `p_edition bigint, p_cohort bigint, p_sizes integer[]` | `jsonb` | authenticated (invoker) |

Changed under the same signatures: `load_rota` and `get_rota_contacts` (invoker), `escort_view` (anon), `start_edition`,
`start_edition_preview`, `purge_edition_private`, the cohorts', groups' and staff guards. `app.may_see_cohort_contacts` is
granted to `authenticated` (its policy runs it); `app.rota_cohort_duties_guard` is a trigger only. No new SECURITY
DEFINER function: the Security Advisor's count stays 83. `tests/sql/v20.test.ts`, `tests/sql/rota.test.ts`,
`tests/sql/links.test.ts`; `tests/sql/upgrade.test.ts` runs on seven bases, v13–v19 (v19 = `9952be4`, what production
runs).

# v21 — who writes escorts, the roster and מכריכה לכריכה's registration (the logistics areas, PR B; schema v21)

The instructor's answers of 11.12 (DECISIONS «הלוגיסטיקה מחדש», «גרסה 21»): the escorts' page is the whole team's, the
trainees' list is written by them too, and logistics run מכריכה לכריכה's registration. Functions and policies only — no
table, no column, no new function a browser may call. Where this section and an earlier one differ, this one holds.

| Write | Who (v21) | Before |
|---|---|---|
| `set_escort` | `app.require_escort_writer`: an admin, content or logistics member of the edition (`not_member`); an archive or archived edition its admins' (`archived`). A memorial slot still an admin's (`forbidden`, `no_plan`) | `app.require_editor` (logistics `forbidden`) |
| `roster` insert, update (RLS) | an admin of the edition, or its content or logistics members while it is live (neither `archive` nor `archived`) | admins |
| `roster` delete (RLS) | an admin; or its logistics members while it is live, of a trainee who is **neither a memorial time's liaison** (`escort_roster_id` of a `memorial` lesson) **nor a מכריכה לכריכה leader** (`kk_leaders`) — both the admins' to set («הצעה» — the instructor's call is pending). The delete takes the trainee's escorting (`on delete set null`), their sign-up, leading and escort's link (`on delete cascade`) with it, whoever deletes | admins |
| `roster` names (trigger) | `app.roster_guard`, BEFORE INSERT OR UPDATE, whoever writes: a name with a phone or an e-mail (`app.has_contact` ≡ `hasContact`) → `contact_in_text`. The browser's twin: `cleanTraineeName` (both ports) | — |
| `kk_set_window`, `kk_place`, `kk_unplace` | `app.require_kk_registrar`: an admin, or logistics while live; content `forbidden`; logistics of an archive or archived edition `archived` | admins |
| `issue_link` / `revoke_link`, scope `kk_signup` | a kk registrar (the scope decides before anything else is said; `revoke_link` reads the link's scope first, `stale` if none) | admins |
| after the purge (`editions.purged_at`) | `app.require_kk_registrar` — the window, placing, unplacing, the sign-up link — and `issue_link` of **every** scope refuse `archived` to everyone, the edition's admins and a global admin too: the purge revoked every link «so it never opens again» | (issued as before) |
| `share_links` read (RLS) | an edition's admins every link; its logistics members the `kk_signup` rows (never `token_hash`) | admins |
| everything else | as it was: building the groups (`kk_add_group`, `kk_update_group`, `kk_delete_group`, leaders) the admins'; the escort's and the schedule's links the admins'; book orders logistics and admins; every other user of `app.require_editor` unchanged | — |

The roster's column grants are as they were (`edition_id, full_name, gender` to insert; `full_name, gender` to update —
never the key, never a row moved to another edition). The policies are inline (the browser's role runs them): no new
`app.*` function is granted to it (`roster_delete` is created after the kk tables, as it reads `kk_leaders`;
`app.roster_guard` is a trigger function no API role may execute). `app.require_escort_writer` and `app.require_kk_registrar` run inside definer
functions only; `app.kk_locked_group(p_group, p_who text)` replaced v9's `(p_group, p_logistics boolean)` (dropped
first): `'admin'`, `'registrar'` (`kk_place`) or `'books'` (`set_book_order`).

**The twins.** `src/data/engine.ts` (`requireEscortWriter`, `requireKkRegistrar`, `links()` for logistics, the purge in
`issueLink`) behind DemoPort, and `DemoSettings` (`mayWriteRoster`, `mayDeleteRoster` with the liaison and the leader —
`forbidden`, as SupabaseSettings reads a refused or filtered write; `cleanTraineeName`); parity:
`tests/parity/scenariosV21.ts`, every step pinned. The browser asks the same rules — `mayAssignEscorts`,
`mayWriteRoster`, `mayDeleteRoster` (with `RosterTies`), `mayRegisterKk` (`src/screens/weekStore.tsx`); `SettingsPort`
gained `rosterLeadsKk` and `EscortedLesson.kind`, so the delete's confirmation says when only an admin may delete.

No new SECURITY DEFINER function for any role: the Security Advisor's count stays 83; anon's reach is as it was.
`tests/sql/v21.test.ts` (every rule allowed and refused, by role and by the edition's kind); `tests/sql/upgrade.test.ts`
runs on eight bases, v13–v20 (v20 = `a028dcb`, what production runs).

# v22 — «צוות לוגיסטיקה» and who decides a payment (the logistics, round three — phase א; schema v22)

The instructor's answers of 15.12 (DECISIONS «גרסה 22»): the staff who run the logistics get a role of their own, see and
do exactly what a logistics member does, and they alone — with a global admin as the backup — approve payments. No new
table, no new function a browser may call. Where this section and an earlier one differ, this one holds.

| What | v22 | Before |
|---|---|---|
| `members.role` | `admin`, `content`, `logistics`, **`logistics_staff`** — the check `members_role_check`, replaced by name on a v21 database (once) | three roles |
| every rule that asks «logistics?» | either logistics role: `app.is_logistics_role(role)` in the definer functions (`require_editor`, `require_logistics`, `require_kk_registrar`, `source_refusal`, `may_see_transport`, `may_write_rota`, `may_see_rota_contacts`, `save_lesson_review`, `edition_returning`); written out (`in ('logistics', 'logistics_staff')`) in the policies — the roster's three, `share_links_read` — and the invoker predicate `app.may_see_cohort_contacts`, which the browser's role runs and which may not execute the helper | `'logistics'` |
| `decide_payments` | a global admin; or a `logistics_staff` row of the lesson's own real, live edition — the row of that edition, never an all-editions one or `app.my_role`'s answer; no gate before the lessons (above) | v18–v21: an edition's admin or logistics member |
| `members` writes (RLS `members_admin_write`) | a global admin any row; an edition's admin its **content and logistics** rows — never an admin's, and never a `logistics_staff` row, nor makes anyone one (`42501` → `forbidden`) | an edition's admin: every non-admin row |

`app.is_logistics_role(p_role text) → boolean` is `language sql immutable`, its search_path pinned, executable by no API
role. `tests/sql/v22.test.ts` holds every function body and policy that names `'logistics'` to a `'logistics_staff'`
beside it, so no rule can treat the two apart by accident; and runs some forty operations as a logistics member and as
a `logistics_staff` member of a live, a practice, an archived and an imported-archive edition, the answers equal.

**The twins.** `src/data/engine.ts` (`Actor.role` takes `logistics_staff`; every role test `isLogisticsRole`;
`decidePayments` asks `Actor.editionRole` — the role of the member's row of the edition, when `role`, app.my_role's
answer, is another row's — and refuses at the lesson, as the SQL) behind DemoPort; `DemoSettings`
(`mayManage` with `GLOBAL_ONLY_ROLES`, the roster's rules with `isLogisticsRole`); `DemoRota`. Parity:
`tests/parity/scenariosV22.ts` and the v18 scenarios moved to the new rule, every step pinned. The browser: `isLogisticsRole`
(`src/data/types.ts`) wherever a role is compared to logistics (`src/data/roles.test.ts` fails on a comparison by hand);
the persona `logistics` (`personaOf`), «לוגיסטיקה» (`handlesLogistics`), the header's label (`topRole`, `ROLE_LABEL`);
`mayDecide` (on `actorIn`'s `editionRole`: the membership whose `edition_id` is the edition's) — the buttons on
«אישורים», the transport board and the lesson page, and the badge (`approvalsBadge`) — and
`maySeeTransports`, the one transports read of the board, the logistics home and «השבוע» (the reading staff are not the
deciding staff any more); a viewer with no buttons reads one line who decides (`decideNote`). «הגדרות ← צוות» offers
«צוות לוגיסטיקה» to a global admin alone. The demo: `?as=logistics_staff` — the logistics demo, signed in as its
«צוות לוגיסטיקה» member (member 6).

No new SECURITY DEFINER function for any role: the Security Advisor's count stays 83; anon's reach is as it was.
`tests/sql/upgrade.test.ts` runs on nine bases, v13–v21 (v21 = `987334c`, what production runs).

# v23 — the cohorts' staff, lodging, meals with the staff, and Saturday night by cohort (the logistics, round three — phase ג; schema v23)

The owner's notes (DECISIONS «גרסה 23»): each cohort's own staff — how many, their diets, who needs lodging —; the meals
count them and Ein Prat's staff; Saturday night's tasks are a cohort's, each cohort's list exported on its own. No new
table, no new function a browser may call. Where this section and an earlier one differ, this one holds. Still no engine
for the rota: `src/data/demoRota.ts` and `src/testing/rotaCases.ts` hold it to the SQL.

## A cohort's staff — `rota_cohorts`

- **New, each NULL = TBD, a whole number 0–1000:** `staff` («צוות שמגיע»), `staff_diet_veg`, `staff_diet_gf`,
  `staff_diet_both` (the trainees' three, of the staff), `staff_lodge_m`, `staff_lodge_f` (the men and the women who need
  lodging). The port's `RotaCohort` has them optional (absent = TBD: `staffCountsOf`); `load_rota` always sends them.
- **The guard** (`app.rota_cohorts_guard`), in this order (≡ `cleanCohortFields`, `checkCohortCounts`,
  `checkStaffCounts`): `edition_id`, `letter`, `name`, `contact_name`; **every one of the ten numbers** in range
  (`bad_value`); the trainees' rule (`rota_diets_exceed`); the same rule on the staff's three against `staff` →
  **`rota_staff_diets_exceed`**; then lodging, where both sides are known — `staff_lodge_m` ≤ `staff`, `staff_lodge_f` ≤
  `staff`, and (both known) their sum ≤ `staff` → **`rota_lodging_exceed`**; the sort; `can_drive`.
- Column grants: INSERT and UPDATE of the six beside v20's (and INSERT `edition_id`). The writers are unchanged
  (`app.may_write_rota`).
- `staffDietSplit` (`src/domain/rota.ts`) is the staff's `dietSplit`.

## Saturday night by cohort — `rota_prep_tasks`

| Column | v23 | Before |
|---|---|---|
| `cohort_id` | `bigint`, FK `rota_prep_tasks_cohort_fk (cohort_id, edition_id)` → `rota_cohorts (id, edition_id)` `on delete set null (cohort_id)`; index `rota_prep_tasks_cohort` | — |
| `group_id` | **dropped**, with its FK and `rota_prep_tasks_group` — after each task (`kind = 'task'`) was given its group's cohort, once (dynamic SQL; a fresh install never had it) | FK → `rota_groups`, `on delete set null` |

- **The guard** (`app.rota_prep_guard`): after the quantity, an item's `cohort_id` is set NULL (the shopping list is the
  edition's until phase ד), as a task's `qty` is. A cohort not the edition's: the foreign key's `stale`.
- **The port:** `RotaPrepTask.cohort_id` (no `group_id`); `PrepPatch` takes `cohort_id`; **`addPrepTasks(e, rows, kind?,
  cohortId?)`** — the tasks of ONE insert given to that cohort (absent or null: none; an item's always null). Deleting a
  cohort leaves its tasks without one; deleting or re-splitting groups touches no task.
- Column grants: INSERT and UPDATE of `text cohort_id done sort kind qty` (`group_id` gone).
- **The exports** (`src/exports/rota.ts`): `prepByCohort` (each cohort in its order — one with no task too —, then «בלי
  מכינה» when some task has none or a cohort not in the list); `prepTable` — `מכינה # משימה בוצע`, numbered in each
  cohort's list; `cohortPrepTable(data, cohort)` — one cohort's page (`/print/rota?view=prep&cohort=<id>`); and
  `cohortPrepText(data, cohort, label?)` — «מה על מכינת X לעשות במוצ״ש (שבוע וולוז'ין <label>):» and a line per task, «N.
  text», « (בוצע)» after one done; «אין משימות.» for none; «» for a cohort not there (`cohortTitle`: a name that starts
  with «מכינה»/«מכינת» is not prefixed again).

## The meals and the lodging (`src/exports/rota.ts`)

- **`mealCounts`** — each meal also has `cohortStaff` (the same cohorts' own staff, `staffDietsOf`), `einPrat` (the
  names of the staff shifts of a person — never a cohort's whole staff — whose hours overlap the meal, each once by
  `nameKey`: `einPratStaffAt`) and `total` (trainees + cohorts' staff + Ein Prat's, by diet; Ein Prat's counted regular).
  TBD as the trainees' are (a cohort marked nowhere makes every meal's counts TBD; Ein Prat's stays known).
- **`mealsTable`**: `יום ארוחה מכינות-בקמפוס חניכים צוות-מכינות «צוות עין פרת (הצעה)» סה״כ` and the four diet columns of
  the total. **`foodTable`**: per cohort `מכינה חניכים צוות-המכינה יחד` and the diets of the two together.
- **`lodgingNights` / `lodgingTable`** (sheet «לינה»): every night shift the week has × the cohorts marked on campus in it
  — `staff_lodge_m`, `staff_lodge_f`, their sum — and a «סה״כ» band per night («אין מכינות בקמפוס» for none); a cohort
  marked nowhere makes every sum TBD (and is named). Ein Prat's staff and the trainees are not in it. In `rotaWorkbook`
  after «תזונה לפי מכינה»; `/print/rota?view=lodging`.

- **The review:** `staff` 0 means every other staff number is 0 (`staffKnown`, `src/data/rota.ts`; `staffDietSplit`) —
  the meals, the lodging and the cohort's line read it so, and the cohort form saves the five left empty as 0. The
  lodging's nights are `nightLodged` (`src/domain/rota.ts`): a night shift the week has that runs to DAY_END — never a
  Thursday «night» the week ends in that evening. **`dinersAt(data, day, shift, start, end)`** is the one rule of who eats:
  `mealCounts` per meal, and **`kitchenSheet`** per shift (its headers `… חניכים-בקמפוס צוות-מכינות «צוות עין פרת (הצעה)»
  סה״כ-סועדים תזונת-הסועדים ארוחות`).

## Next year and the archive (v23)

- **`start_edition`** copies the cohorts first, then the preparations — each task with its cohort **by the cohort's
  letter** in the new edition (an item none); never a cohort's staff numbers. The dry run is as it was.
- **The archive** (`format_version` 8): `rota.json`'s cohorts carry the six (null where absent), a preparation its
  `cohort_id` (an item's null) and no `group_id`.

## Errors (v23)

New: **`rota_staff_diets_exceed`**, **`rota_lodging_exceed`** (the cohort form says them before anything is sent).

No new SECURITY DEFINER function for any role: the Security Advisor's count stays 83; anon's reach is as it was.
`tests/sql/rota.test.ts` (the shared cases, the cleaners ≡ the guard, the writers' matrix with the new columns, the
cascade, the next year), `tests/sql/upgrade.test.ts` runs on ten bases, v13–v22 (v22 = `f9e49f2`) — a v16–v22 task of a
group moved to that group's cohort.

# v24 — meals, the caterer, base quantities and shopping runs through the week (the logistics, round three — phase ד; schema v24)

The owner's words (DECISIONS «גרסה 24»): lunch is a caterer's — each day it is sent how many eat —; breakfast, dinner and
the night are cooked here, bought for by several shopping runs through the week; a meal has a base quantity for N people,
and the system multiplies. Four tables of «תורנויות», the rota's model: direct writes under RLS, a guard each (cleaned
first in the browser by the same rules — `src/data/rota.ts`), written by `app.may_write_rota` (an edition's admins, its
logistics while live), read by the edition's team, in `load_rota`, **never in Realtime**. No new function a browser may
call; one helper in `app` (`app.rota_is_meal`, run inside the guards and `start_edition` only). Where this section and an
earlier one differ, this one holds. Still no engine for the rota: `src/data/demoRota.ts` and `src/testing/rotaCases.ts`
hold it to the SQL.

## A meal — its key

A meal is a fixed row of the edition's grid whose label is a meal's (`strpos(label, 'ארוח') > 0` ≡ mealCounts' `/ארוח/`)
on a day among its `days` — kept by **(day, start_min)**, the same from year to year (the grid is the template's), never
by the row's id. `app.rota_is_meal(edition, day, start)` ≡ `isMealOf` (`src/domain/shopping.ts`); whether the week has it
that day (`rowActive`: the opening, the close) is the screens' — a meal outside them is kept and not shown.

## `rota_meal_settings` — a meal's kind, base N and «נשלח»

| Column | |
|---|---|
| `id`, `edition_id` | as every rota table; unique `(edition_id, day, start_min)` |
| `day` 0–4, `start_min` 375–1830 | the meal (INSERT only — no UPDATE grant) |
| `kind` | `'catering'` \| `'cook'`; NULL: not set — derived (`mealKindOf`: a lunch, «צהריים», the caterer's «הצעה»; any other cooked here) |
| `base_n` | 1–1000, how many people the menu's quantities are for; NULL = TBD |
| `catering_sent_at` | «נשלח» to the caterer — the database's moment: a non-NULL value written (inserted, or changed from what it was) becomes `now()`; the same value kept; NULL clears it |

- **The guard** (`app.rota_meal_settings_guard`), in this order (≡ `cleanMealKey`, `cleanMealKind`, `cleanBaseN`): the
  row stays in its edition and on its meal; day 0–4 and start 375–1830; on INSERT the meal must be the edition's
  (`app.rota_is_meal`); kind; base N — each else **`bad_value`**; then the stamp.
- **The port:** `setMeal(e, {day, start_min}, {kind?, base_n?, sent?})` — an UPDATE by the key (`select("id")`); no row
  back — none there yet, or not the caller's — the INSERT (RLS refuses a non-writer: `forbidden`); an INSERT made
  meanwhile on another device (23505) is updated after all. `sent: true` sends the browser's time (the guard replaces
  it), `false` NULL. An empty patch sends nothing.

## `rota_meal_items` — a meal's base menu

`id`, `edition_id`, `day`, `start_min` (the meal — INSERT only), `name` (one line ≤ 80, required), `qty` (`numeric`, > 0,
≤ 100000, two decimals at most), `unit` (one line ≤ 20; NULL: none), `diet` (`'veg'` \| `'gf'`; NULL: everyone), `sort`.

- **The guard** (≡ `cleanMealItem`): the row stays in its edition and meal; the meal as above (`bad_value`); the name
  (`name_required`, no phone or e-mail: `rota_contact_in_text`); the quantity (`bad_value`); the unit; the diet
  (`bad_value`).
- **The port:** `addMealItems(e, meal, rows)` — ≤ 200 rows (else `bad_value`), each cleaned (`cleanItemQty` takes a
  float's dust off: 0.1 + 0.2 is sent as 0.3), ONE insert after the meal's last `sort` (read once); `updateMealItem(id,
  patch)`, `deleteMealItem(id)`.

## `rota_shop_runs` — when someone goes shopping

`id`, `edition_id`, `name` (one line ≤ 40, required), `day` (−1 = מוצ"ש, the Saturday night before; 0–4), `time_min`
(375–1830, a multiple of 5 — the day's minutes: after midnight, the night of that day). Unique `(id, edition_id)` for the
extras' composite key.

- **The guard** (≡ `cleanShopRun`): its edition; the name (`name_required`, `rota_contact_in_text`); day and time
  (`bad_value`).
- **The port:** `addShopRun(e, run)` → its id; `updateShopRun(id, patch)`; `deleteShopRun(id)` — its own lines and marks
  go with it (cascade).
- **What a run covers is computed, never stored** (`runCoverage`, `src/domain/shopping.ts`): the cooked meals (kind
  `cook`, set or derived) from its moment (inclusive) to the next run's (exclusive) — moments `day × 1440 + minute`,
  runs ordered by day, time, id; two runs at one moment: the first covers nothing; the last to the week's end. The
  cooked meals before the first run are no run's (`before`, named on the page and counted on the home).

## `rota_shop_extras` — a run's own lines and «נקנה» marks

`id`, `edition_id`, `run_id` (FK `(run_id, edition_id)` → `rota_shop_runs (id, edition_id)` `on delete cascade`),
`kind` (`'line'` \| `'mark'`), `name`, `qty`, `unit`, `line_key`, `bought`, `sort`; unique `(run_id, line_key)`.

- **A line** (typed into the run): `name` one line ≤ 200 (v19's items moved here are up to 200), required; `qty` as typed
  ≤ 40; `unit` ≤ 20 — no phone or e-mail in any; `line_key` NULL; `bought` true/false.
- **A mark** («נקנה» of a computed line): `line_key` — the line's key as `shopLineKey` folds it (one line ≤ 120,
  required; at most 105 as it makes them) — and nothing else (the guard NULLs `name`, `qty`, `unit` and makes `bought` true). One per run and key.
- **The guard:** the row stays in its edition, run and kind (no UPDATE grant on `run_id`, `kind` or `line_key`); kind
  else `bad_value`; then the line's or the mark's fields as above.
- **The port:** `addShopLines(e, run, rows)` (ONE insert after the run's last line), `updateShopLine(id, patch)` /
  `deleteShopLine(id)` (a line only: `kind = eq.line` — a mark's id matches nothing, `forbidden`), and **`setBought(e,
  run, key, bought)`** — true: ONE upsert `on_conflict=run_id,line_key` with `resolution=ignore-duplicates` (a mark
  already there stays); false: ONE delete of the mark (none there: nothing). A run not the edition's or gone: `stale`.
  **For a member who may not write** (or cannot see the edition), true is RLS's `forbidden` on both twins; false is a
  delete RLS filters without an error, so both answer ok and nothing changes — a delete cannot tell «may not» from «not
  there» (v24's review: DemoRota's refusal dropped to match; the screens never offer the box to a non-writer).

## The computing (`src/domain/shopping.ts`, `src/exports/rota.ts`)

- **`mealPlans`** gives each meal of `mealCounts` (who eats: trainees, the cohorts' staff, Ein Prat's «הצעה» — `total`)
  its settings and items. **`dinersFor(total, diet)`**: everyone `total.trainees`; `veg` = `veg_only + both`; `gf` =
  `gf_only + both`; TBD where a part is.
- **`shopLines(meals)`** (a run's covered meals): per item, Σ `qty × diners ÷ base_n` — added up exactly by line
  (`shopLineKey(name, unit, diet)`: NFC, ״/׳ and their ASCII look-alikes one, white space one, no case; a unit's common
  spellings one — ק״ג = קג = קילו = kg, ליטר = ל׳, גרם = ג׳, יח׳ = יחידה; «|veg» / «|gf» after a diet's item only, so a
  diet's item is its own line and everyone's key is as before), then rounded UP once: to a tenth for ק״ג and ליטר, to a
  whole for any other unit or none (`roundUp`: only a float's dust — 1e-9 of a step — is forgiven: 0.1 + 0.2 ק״ג is 0.3;
  6.000000001 ק״ג is 6.1). Each line carries its `diet`; `lineName` writes it beside the name — «לחם (ללא גלוטן)» —
  wherever a line is shown (the page, its «נקנה» box, `shopText`, `shopRunTable`). A meal with no `base_n`,
  or whose diners (of that diet) are TBD, makes its lines TBD (`qty` null) with a line per meal and cause in `missing`.
  Lines in the items' Hebrew order.
- **`shoppingOf(data, edition, rows)`** — the page's, the prints', the file's and the home's one model: `meals`, `runs`
  (each with `lines`, its `own` lines, its `bought` marks) and `before`. **`shopRunTable`** (`# פריט כמות יחידה נקנה
  הערה`; a TBD line «חסר: …», an own line «נוסף ביד»), **`shopTables`** — a sheet per run in `rotaWorkbook` (after
  «מוצ״ש»), `/print/rota?view=shop` (every run, a page each) or `&run=<id>` (one). **`shopText`** — «קניות: <name>
  (<when>), שבוע וולוז'ין <label>», a line per item («- name: qty unit», a diet's «- name (diet): …», TBD with what is missing), «נוסף:» and the own
  lines, « (נקנה)» after what was bought.
- **The caterer:** `cateringText(meal, edition)` — «ארוחת צהריים, יום שני 15.2: 63 סועדים — צמחוני/טבעוני 5 · ללא גלוטן 2 ·
  גם וגם 1 · רגיל 55» (the meal's name before « / », the day with its date while known — a night meal «ליל …» —, the
  total and its four diet columns; TBD where unknown). `cateringOf(plans, day)`: the day's meals of kind `catering`.
- **A pasted menu:** `parseMenuPaste(text)` → rows of text to fix before saving — «פריט — כמות יחידה» (the last dash with
  spaces around it), «פריט, כמות יחידה» (the last comma that is not a decimal one), «פריט כמות יחידה» (the last number,
  its unit after it), or a spreadsheet's two or three tab-separated columns (a number first and an item second read the
  other way); a numbering «1.» / «2)» or a bullet off, empty lines dropped; «ללא גלוטן:» / «צמחוני:» / «צמחוני/טבעוני:» /
  «טבעוני:» at a line's start — that diet. `qtyOf` reads «1,5» as 1.5 and «2,25» as 2.25; a thousands' comma («1,500»,
  «1,000,000» — commas between groups of three) is NaN, never 1.5: the paste reads it whole and its row says «הכמות: בלי
  פסיק של אלפים — 1500, או 1.5 לאחד וחצי» (so do «+ פריט» and «עריכה», before anything is sent). A row whose name holds a
  digit («קולה 6 בקבוקים של», 1.5 ליטר — the last number is the quantity) gets a soft warning, «בשם יש מספר — לבדוק את
  הכמות» (`pastedWarning`), that never blocks the insert.

## Saturday night — tasks alone

v19–v23's shopping list (`rota_prep_tasks` of kind `'item'`) moved, once, into each edition's Saturday-night run — its
first run on day −1, else a new «מוצ״ש» at 21:00 (the time a suggestion: DECISIONS) — as `line` rows (the text, the
quantity as typed, «נקנה» as `bought`, in the list's order after the run's last line); the items then deleted. **The
prep guard refuses an item since** (`bad_value`, as an unknown kind; the column's check still names it) and so does
`cleanPrepKind`: a second run of the file finds nothing to move. `prepCounts` counts the tasks alone; `shoppingTable`
and the sheet «קניות מוצ״ש» of the tasks' print are gone (a run named «מוצ״ש» has a sheet «קניות מוצ״ש» of its own).

## The logistics home (`src/screens/logistics/tasks.ts`)

Under «אוכל וקניות» (`rota/food`), from `shoppingOf` alone (no date threshold): **`shopping`** «יציאות קניות» — none:
empty «עוד אין יציאות קניות»; else «יציאות קניות: N · נקנו X מתוך Y» (computed and typed lines; «עוד אין פריטים ברשימות»
for none), «ב-K רשימות חסרים נתונים (TBD)», «M ארוחות לפני היציאה הראשונה» — done when every line is bought and nothing
is TBD or left out. **`catering`** «קייטרינג» — no meal the caterer's: empty «אין ארוחות בקייטרינג»; during the week
(`todayColumn`: today is one of its days) today's caterer's meals: one not sent — open «לא נשלח היום»; all sent — done
«נשלח היום ב-HH:MM» (Israel); none today — done «אין קייטרינג היום»; before the week or its date TBD — empty «N ארוחות
בקייטרינג · שולחים את המספרים בכל יום»; after — empty «השבוע הסתיים». A failed `load_rota` turns both «לא נטען».

## Next year and the archive (v24)

- **`start_edition`** copies each meal's `kind` and `base_n` (a row with neither is not copied; never
  `catering_sent_at`), every menu item, the runs (name, day, time) and each run's **lines** (`bought` false) — never a
  mark — where the new edition's grid has the meal (`app.rota_is_meal`). **The dry run** adds `rota_meal_items` and
  `rota_shop_runs` (counts of the edition carried from).
- **The archive** (`format_version` 9): `rota.json` adds `meals`, `mealItems`, `shopRuns`, `shopExtras` as `load_rota`
  answered them.
- The four tables are in the Realtime list a run takes back out if someone published them; deleting an edition takes them
  (cascade).

## Errors (v24)

None new: a key that is no meal, a kind, a base N, a quantity, a day or a time out of range are `bad_value`; an item or a
run's name or line missing `name_required`; a phone or an e-mail in any text `rota_contact_in_text`; a run gone `stale`.

No new SECURITY DEFINER function for any role: the Security Advisor's count stays 83; anon's reach is as it was.
`tests/sql/rota.test.ts` (the shared cases with the food, the writers' matrix, the composite keys, `load_rota`'s shapes and
orders, the next year), `tests/sql/food.test.ts` (the move of the items on a database that holds them, once; an item
refused; «נשלח»'s moment; a key no meal; the cascades), `tests/sql/upgrade.test.ts` runs on eleven bases, v13–v23 (v23 =
`abea5fc`) — a v19–v23 item moved into a run «מוצ״ש», and what v24 writes between the runs kept.

# v25 — transports owned by logistics, apart from the payment's approval (the logistics, round three — phase E; schema v25)

The instructor's answers (DECISIONS «גרסה 25»): a transport has **no approval**. The handler asks it; logistics arrange
it and close it; «אישורים» decides payments alone. Where this section and an earlier one differ, this one holds.

## The two states

| What | v25 | Before |
|---|---|---|
| `lessons.approval` | the **payment's** alone: `pending` only with an amount (`pay_amount` not null) | the payment and the transport together |
| a transport's state | `none` (`transport = 'none'`); **`requested`** («התבקשה»: a kind, not arranged); **`arranged`** («סודרה»: `lessons.transport_arranged` — a driver and a time set by logistics) | `approval` + `transport_details.arranged` |
| `lessons.transport_arranged` | new column, `boolean not null default false`, check `lessons_transport_arranged_check` (`transport <> 'none' or not transport_arranged`); in `load_week`, the Week, Realtime and the archive's lessons | — |
| `transport_details.arranged` | **dropped** (moved once to the lesson, below) | the row's flag |

Why a column on the lesson and not a state derived from `transport_details`: the state is read by every member — the
stage dot, «הבא» on «היום שלי», the board's counts, the escorts' duty notes — and the details are personal data that
never travel in the Week; the state survives the purge (which deletes the details); Realtime fires on `lessons`.

## Who does what

| Action | Who | Refused |
|---|---|---|
| ask / change / withdraw a transport — `set_transport_request` | the handler or an admin of the edition (`require_editor` + `require_handler`), on a closed lesson, **while not arranged** | `transport_arranged` once arranged (from then on they ask logistics); `not_handler`, `not_closed`, `forbidden`, `archived`, `not_member` as before |
| arrange, change the arrangement, un-arrange, cancel — `set_transport_driver` | a **global admin**, or **logistics (either role) of the lesson's edition**, not an archive or archived (`app.require_transport_logistics`) | an edition's admin and content: `forbidden`; another edition's: `not_member`; an archived edition's logistics: `archived` |
| read the details — `get_transport_details`, `get_transports_for` (`app.may_see_transport`) | a global admin; in a real, live edition its admins, the handler, and logistics **from the moment a transport is asked** | as before (`transport_hidden` / null) |
| decide a payment — `decide_payments` | unchanged from v22 (a global admin; «צוות לוגיסטיקה» of the real, live edition) | unchanged |

## `setPayment(lesson, version, amount)` — `set_payment(p_lesson, p_version, p_pay_amount)` → `void`

The amount alone (the four-argument function is dropped). Editor, handler or admin, closed, the version, `paid_locked`
as before. The same amount again, not rejected → no-op. v30: no amount is an answer that is saved — `pay_none` := no
amount (false: nobody decided; saved already → no-op; an amount or a reopen clears it). Else `pay_amount` := the amount, `approval` := `pending` with
an amount and `none` without, the note, `approved_by`, `approved_at` := null, the version + 1. A rejected request asked
again as it was re-opens it. **The transport is never touched.**

## `setTransportRequest(lesson, patch)` — `set_transport_request(p_lesson, p_fields jsonb)` → `void`

Keys: `transport` (`none`, `one_way`, `round_trip`), `pickup_address`, `pickup_time`, `pickup_min` (as v18). In this
order: the lesson (`stale`), the editor, the handler; `transport_arranged`; the shape (`bad_value`: another key, a text
that is not one, a kind not one of the three, or `transport: 'none'` with any pickup key — a withdrawal is the kind
alone); the values (`bad_value`); a pickup key with no kind, stored or asked: `no_transport`; a pickup key by who may not
read it back: `transport_hidden` (the kind alone needs no such right — not personal data).
- `transport: 'none'` withdraws it: the details row deleted, `transport` := `none`, the version + 1, one log line
  `{fields: ["transport"]}`; on a lesson with none: nothing.
- Else only what differs is written; a kind changed raises the version; the row is written only for a pickup key that
  changed. One log line names the fields in the order `transport, pickup_address, pickup_time, pickup_min` — never a value.

## `setTransportDriver(lesson, patch)` — `set_transport_driver(p_lesson, p_fields jsonb)` → `void`

Keys: `driver_name` (≤ 80), `driver_phone` (≤ 40, ≥ 6 digits), `arranged` (a JSON boolean), `pickup_time` (≤ 60),
`pickup_min` (0–1830 or null) — or `cancel` (JSON `true`, **alone**). In this order: the lesson (`stale`), the caller
(`require_transport_logistics`), a transport asked (`no_transport`), `may_see_transport` (`transport_hidden`), the shape
(`bad_value`), the values (the minute, the name, the phone's length, the time; then the phone's digits: `bad_phone`).
The row as the patch leaves it must be whole:
- **arranged** («סודרה»): a driver's name and a pickup minute set, else `bad_value`; the phone optional.
- **not arranged** («התבקשה»): no driver given (`bad_value`); `arranged: false` **un-arranges** — the name and the phone
  cleared, the time kept. Logistics may set the time while it is requested (they plan first).
- **`cancel`**: the transport withdrawn whatever its state — the row deleted, `transport` := `none`,
  `transport_arranged` := false, the version + 1, log `{fields: ["transport"]}`.
Only what differs is written; `arranged` changed raises the version; one log line names the fields in the order
`driver_name, driver_phone, arranged, pickup_time, pickup_min`.

## Elsewhere

- `get_transport_details` — the four fields and `arranged` (the lesson's).
- `get_transports_for(p_edition)` — every closed lesson with a transport the caller may see, **requested and arranged**,
  each `{lesson_id, pickup_address, pickup_time, driver_name, driver_phone, arranged, state ('requested' | 'arranged'),
  pickup_min}`; no `approval`. The browser reads an answer of before v25 (no `state`) by its `arranged`.
- `mark_confirm_sent` — waits for the payment alone (`approval_pending`, `approval_rejected`); a transport not yet
  arranged does not hold the message.
- `reopen_lesson` — `transport_arranged` for a non-admin while arranged; resets `transport_arranged`.
- `app.duty_notes` — «הסעה» applies from the moment a transport is asked.
- `escort_view` — `transport`: a pickup address may be written (asked, **not arranged**); `driver` once arranged, in a
  real edition. `escort_pickup` — `no_transport` with none, `transport_arranged` once arranged.
- `set_transport_details` — **dropped**: it let an edition's admin write a driver, around «only logistics arranges».
- The stage dot «תשלום/הסעה» and «הבא» (`src/domain/stages.ts` `payStageSettled`): settled when the payment is approved
  or has no amount **and** the transport is none or arranged; a payment refused is a problem.

## The migration (once, in `schema.sql`, while `transport_details.arranged` exists)

1. `lessons.transport_arranged` := true (the version + 1) where a transport is asked and its row was `arranged` **with
   a driver's name**; every other transport is `requested` — a v24 request still waiting or refused included.
2. A lesson with **no amount** whose `approval` is not `none` (a transport-only request: pending, approved or
   rejected) → `approval` := `none`, its note, `approved_by`, `approved_at` := null (the version + 1). A payment's
   decision — pending, approved or **rejected** — stays as it was.
3. `transport_details.arranged` dropped. A re-run finds the column gone and does nothing.

## The archive

`format_version` 10: a lesson carries `transport_arranged`; the personal-data file's transport rows keep their five fields
(`arranged` read from the lesson).

## The review of the first v25 commit (no new version)

- **`move_lesson`** — a lesson whose transport is arranged, moved to another **day or start**:
  - by anyone but an admin of the edition or a global admin (its handler, a practice week's) — **`transport_arranged`**,
    checked right after who may move it (`forbidden`) and before the bounds, the grid and anything written (the second
    review: else a drag away and back would wipe the driver and reopen the request side);
  - by an admin — un-arranged in the same write, as `set_transport_driver`'s `arranged: false` does: `transport_arranged`
    := false, the driver's name and phone cleared, the address and the time kept; one `transport` log line `{fields:
    [driver_name?, driver_phone?, "arranged"], via: "move"}`. The move's own version + 1 is the only one. The grid asks
    the admin once before it (`MOVE_UNARRANGES`), and says so after.
  Another room alone (the same day and start) changes nothing of it, for anyone.
- **`set_transport_driver`** — also takes `pickup_address` (one line ≤ 200, empty → null) and the kind, `transport`
  (`one_way` or `round_trip`; `none` is `bad_value` — the withdrawal is `cancel`), for the same callers: logistics fix an
  arranged transport's address or kind without wiping its driver. The values in the order: the minute, the name, the
  phone's length, the time, the address, then the phone's digits. The kind changed raises the version (once, with
  `arranged`); the log's field order is `transport, driver_name, driver_phone, arranged, pickup_address, pickup_time,
  pickup_min`.
- **`reopen_lesson`** — by an admin of the edition on an arranged transport (the handler is refused, above): the
  transport still goes with the stages, now with a `transport` log line `{fields: ["transport"], via: "reopen"}`.
- **The migration** — a request that was `rejected` is never made «סודרה», whatever its old row said (its driver would
  have shown on the escort's link); a `pending` one marked arranged with a driver is.
- **`nextLessonStep`** (`src/domain/stages.ts`) — waits for the payment alone (`pending`, or `rejected`, with an amount):
  a transport not yet arranged holds none of the handler's steps; the dot (`payStageSettled`) still waits for it, and
  «היום שלי» says «ההסעה מחכה לסידור של הלוגיסטיקה» beside the step (`TRANSPORT_WAIT`).
- **`escort_pickup`'s `transport_arranged`** on the escort's page: its own sentence («ההסעה כבר סודרה על ידי
  הלוגיסטיקה…», `ESCORT_ARRANGED`) in the lesson's card — where it stays once the page is read again (the form goes then:
  `escort_view` answers `transport` false once arranged) — and the driver shown. A request's form sends nothing while a kind is chosen and its
  pickup is not read (loading, or the read failed).
- Known and kept: a member row with no edition (`edition_id` null) and a logistics role arranges in every real, live
  edition — no screen makes such a row, and reads have answered it the same way since v18. A new start date for the
  edition (`app.editions_reconfirm`) leaves arranged transports arranged: it marks the lessons `needs_reconfirm`, and
  logistics confirm them again.

## Errors (v25)

New: **`transport_arranged`** — «ההסעה כבר סודרה, ולכן רק צוות הלוגיסטיקה משנה או מבטל אותה. כדי להזיז את השיעור או
לפתוח אותו מחדש פונים לצוות המחזור.» (`set_transport_request`, `escort_pickup`, a non-admin's `reopen_lesson`, and — the
second review — a non-admin's `move_lesson` to another day or start). The words of
`approval_pending`, `approval_rejected` and `approved_locked` speak of the payment alone; `transport_hidden`'s no longer
promises a driver «after the approval».

## RPC signatures (v25)

| RPC | Parameters | Returns |
|---|---|---|
| `set_payment` | `p_lesson bigint, p_version integer, p_pay_amount numeric` | `void` |
| `set_transport_request` | `p_lesson bigint, p_fields jsonb` — keys above | `void` |
| `set_transport_driver` | `p_lesson bigint, p_fields jsonb` — keys above | `void` |

`app.require_transport_logistics(p_edition bigint) → bigint` (a global admin passes) is a helper, executable by no API
role. **No new SECURITY DEFINER function a browser may call; one dropped** (`set_transport_details`): the Security
Advisor's count goes from 83 to **82**; anon's reach is as it was. `tests/sql/v25.test.ts` holds the matrix (request,
change, withdraw, arrange, un-arrange, cancel, read the details, `get_transports_for`, decide a payment × the handler,
other content, an edition's admin, logistics, «צוות לוגיסטיקה», another edition's logistics, an archived edition's
logistics, an inactive member, a global admin, anon) and the catalog; `tests/sql/upgrade.test.ts` runs on twelve bases,
v13–v24 (v24 = `eb03132`), with the migration's cases; `tests/parity/scenariosV25.ts` pins the engine to the SQL.

# v26 — the week built speaker-first (the homes by speakers, phase B; schema v26)

The instructor's notes of 16.12 (DECISIONS «גרסה 26»). Where this section and an earlier one differ, this one holds.

## The day pairs leave

`day_owners`, `set_day_owners`, `mark_day_seen` and `Week.dayOwners` are gone (the engine's `setDayOwners` and
`markDaySeen` too). A v25 database's rows go with the table; the log keeps its `day_owners` lines.

## `setApproachStatus(approach, version, status, note?, followUp?)` — `set_approach_status(p_approach, p_version, p_status, p_note, p_follow_up date, p_set_follow_up boolean)` → `void`

The four-argument signature is dropped. As before (the approach `stale`; an editor; the handler or an edition admin
`not_handler`; the version `stale`; the status `bad_value`; a non-`positive` status with a closed lesson
`lesson_closed`), and «לחזור ב-»: `p_set_follow_up` true writes `p_follow_up` (a date; null clears it) — with the
result, or on its own (the same status); false leaves it as it is (`p_set_follow_up` null: `bad_value`). The same
status, no note and the same date: nothing. Else the status and the date, `version + 1`, one log line (`follow_up_on` in
its detail when the date changed) and a touch. A date outside 2000–2999 (infinity, year 1, a date BC) is `bad_value`,
in SQL as in the engine. The engine takes `followUp` undefined for «as it is»; the port cleans a date first
(`cleanFollowUp`: YYYY-MM-DD with a year 2000–2999, a real calendar date, else `bad_value`).

## `touched_at` — «תקוע»

`approaches.touched_at` (not null, default `now()`): when anything last happened to the speaker in the edition. Set by
`app.touch_approach(p_edition, p_speaker)` (and `app.touch_lesson(p_lesson)`: its lead speaker's) — the engine's
`touch` / `touchLesson` — from: `propose`, `unpropose`, `set_pitch`, `close_lesson`, `reopen_lesson`, `claim_speaker`
(an approach nobody held; a new one starts touched), `set_approach_status`, `set_slot_availability`,
`set_availability_ranges`, and every stage write of a closed lesson: `set_payment`, `decide_payments`,
`mark_confirm_sent`, `set_escort`, `set_sources`, `set_paid`, `set_transport_request`, `set_transport_driver` — each
only when it writes something, but `propose`: it touches on every call that passes its checks, a live pitch proposed
again (which writes nothing) included — someone is working on the speaker. A touch alone is never a line of the log
(`approaches_activity` fires on an UPDATE of the approach's own columns only) and raises no version. The migration
dates an old approach by its last line of the log — its own, or a pitch's (`entity = 'pitches'`, `detail ->> 'approach'`
compared as text) — else its `created_at`, once. The rule is the browser's (`src/domain/pipeline.ts`): a row that is neither
closed nor declined, touched at least `settings.stale_days` whole days ago (absent: 7, «הצעה»).

## `setGridRules(rules)` — `set_grid_rules(p_edition, p_gender_tolerance, p_max_category_per_day, p_stale_days)` → `void`

The three-argument signature is dropped. `stale_days` 1–60 or null (removed: its «הצעה» returns); else `bad_value`. An
edition admin, as before; every call writes the three together (`GridRules.stale_days`).

## `lessons.transport_asked_at`, `lessons.pay_asked_at`

The database's clock: `set_transport_request` stamps `transport_asked_at` on any change but a withdrawal (a kind asked
or changed — with `version + 1`, as before — or a pickup alone — the time alone, no version); `set_payment` stamps
`pay_asked_at` when an amount is set, changed or asked again after a refusal (a withdrawal leaves it). Logistics'
`set_transport_driver` never stamps it. `reopen_lesson` clears both (`LESSON_STAGE_DEFAULTS`). In the Week, with the
lesson's row. An UPDATE of a lesson that changes only these two stamps is no line of the log (`app.log_activity`): a
pickup-only `set_transport_request` writes its one `transport` line, as before v26.

## `speaker_recommendations` — the staff's recommendations (direct writes, `port.recommendations`)

One row per (edition, speaker): `priority` `high` | `normal`, `note` (one line ≤ 300, `app.clean_line`, never a phone
or an e-mail: `contact_in_text`), `suggested_to` (an active content member of the edition or of every edition —
`bad_suggested_to`; checked on an INSERT and when an UPDATE changes it, so a row whose member has since been
deactivated or moved to another role stays editable — kept as it is, or cleared), `created_by` / `created_at` (the
guard's). A new row's speaker in the pool and active (`speaker_retired`). Write: an admin of the edition (a global admin
too) while it is neither an archive nor archived. The guard's first word on a browser's INSERT (the role
`authenticated`) is that check — else `forbidden`, before any other code, so no refusal tells a stranger about another
edition's members; an UPDATE or DELETE RLS hides changes nothing. The SQL Editor's owner, whom RLS does not bind, is
not checked. Screens read «מוצע ל-» live (`RecRow.to`, `liveSuggestion`): a member no longer an active content member
is nobody — on a trainee's home, in «תמונת מצב»'s counts, in the filter «לא הוצע לאף אחד/ת» — and the forms show the
stored member as an option of its own (`suggestedLabel`: «<name> (לא בצוות התוכן)», «חבר/ת צוות (לא פעיל/ה)»). Read: the edition's team, and `load_week`'s `recommendations` (by id). Not in Realtime; not
carried by `start_edition`. The browser's twin: `cleanRecommendation(fields, team, stored?)` (the guard's order: the priority,
the note, «מוצע ל-» — not checked when it equals `stored`, the row's own), `mayRecommend(actor, edition)`.
`set(edition, speaker, fields, team, stored?)` updates the speaker's row,
else inserts (a unique-violation meanwhile: the update again); `clear(edition, speaker)` deletes it (a row RLS keeps:
`forbidden`). «נלקח/ה» is derived (`src/domain/recommend.ts`): an approach for the speaker in the edition with an owner.

## `logistics_area_owners` — an owner per logistics area (direct writes, `port.logisticsHome`)

(edition, area) → `member_id`: the area one of `speakers`, `rota`, `staff`, `trainees`, `prints` (`bad_value`), the
owner an active logistics-role member of the edition or of every edition (`bad_area_owner`). Write:
`app.may_write_rota` (the edition's admins; its logistics roles while live) — the guard's first word on a browser's
INSERT, else `forbidden`, as the recommendations'. An owner no longer of the logistics team is nobody on the cards and
in «שלי» (`activeAreaOwner`, `myAreas`); the select names them (`ownerLabel`) so «אין» clears the row. Read: the team, `load_week`'s `areaOwners`
(by area). `setAreaOwner(edition, area, member | null, team)`: an update, else an insert; null deletes.

## `logistics_visits` — my last visit to the logistics home

(edition, member) → `visited_at`. Own row only (RLS on `app.my_member_id`): the guard sets the member (none: `not_member`)
and the time (`now()`, whatever is sent). Read, inserted, updated — never deleted, never in a Week.
`lastVisit(edition)` → ISO or null; `markVisit(edition)` (an update, else an insert). The home reads the last visit on
opening and records this one right after; «חדש מאז הביקור הקודם» counts the closed lessons asked since (a transport still
asked; an amount still asked) — `newSince` in `src/screens/logistics/dashboard.ts`.

## Errors (v26)

New: **`bad_suggested_to`** — «אפשר להציע מרצה רק לחניך/ה פעיל/ה מצוות התוכן של המחזור.»; **`bad_area_owner`** — «אחראי/ת
על תחום הוא/היא רק מי שבצוות הלוגיסטי של המחזור.»

## RPC signatures (v26)

| RPC | Parameters | Returns |
|---|---|---|
| `set_approach_status` | `p_approach bigint, p_version integer, p_status text, p_note text, p_follow_up date, p_set_follow_up boolean` | `void` |
| `set_grid_rules` | `p_edition bigint, p_gender_tolerance integer, p_max_category_per_day integer, p_stale_days integer` | `void` |

Dropped: `set_day_owners`, `mark_day_seen`, and the old signatures of the two above. `app.touch_approach`,
`app.touch_lesson` and the three guards are executable by no API role. **No new SECURITY DEFINER function a browser
may call; two dropped:** the Security Advisor's count goes from 82 to **80**; anon's reach is as it was.
`tests/sql/v26.test.ts` (written first: the writers and readers of each table, the guards against the shared cases
`src/testing/v26Cases.ts`, «לחזור ב-»'s matrix, the touches, the asked-at times, `stale_days`, the day pairs gone),
`tests/sql/upgrade.test.ts` on v23–v25 (v25 = `81b1410`: day owners seeded and dropped, the touch backfilled, what v26
writes between the runs kept), `tests/parity/scenariosV26.ts` (every step pinned; the state compares each approach's
`fu=` and whether the step touched it, `t=`, and each lesson's `tra=` / `paa=`).

---

# v28 — a slot's group answers for its lessons (schema v28)

`settings.content_groups` — `[{name, topics[], members[members.id], slots: [{day, start, topic}]}]`, written by a global
admin alone (RLS on `editions`) — gives permissions. **The slot's group:** the edition's active lesson row the lesson's
start falls inside, and the first group with a name that lists (day, that row's start); a memorial slot is nobody's. A
value of another shape is nobody's and never an error. `app.in_slot_group(edition, day, start, member)` ≡ `inSlotGroup`.

| Who | What |
|---|---|
| **answers for a closed lesson** — its handler, or a member of its slot's group (`app.answers_for_lesson` ≡ `answersFor`) | `reopen_lesson`, `move_lesson` (`forbidden`); every «handler or admin» stage command (`not_handler`); `save_lesson_review`; the transport details (`app.may_see_transport`, the lesson closed) |
| **answers for a pitch** — the approach's owner, or a member of the draft's slot's group when that owner is in the group too (`app.answers_for_pitch` ≡ `answersForPitch`) | `set_pitch`, `close_lesson`, `unpropose` (which its proposer may too) |
| **reads and writes a speaker's contacts** (`app.contacts_edition`) | as before; and a content member or admin in the group of the slot of a CLOSED lesson the speaker leads, in a real edition that is not archived |

Every other check of a command (role, archive, version, `approved_locked`, `transport_arranged`, …) is as it was. The
handler's alone, as before: `set_approach_status`, `hand_over`, `set_public_ok`, `update_speaker`, the photo. No new
command, table or error; the three helpers are executable by no API role: the Security Advisor's count stays **80**.
Tests: `tests/sql/v28.test.ts` (every caller), `tests/parity/scenariosV28.ts` (every step pinned).

---

# v29 — the handler's group, and a second handler (schema v29)

`approaches.second_member_id` (null: none) — one more member who handles the speaker beside the owner, never the owner;
in `load_week`. **A handler** is the owner, every member of a content group the owner is in (`app.same_group` ≡
`sameGroup`; read live from `settings.content_groups`, nothing is stored on the approach), or the second — whose own
group is not: `app.is_handler(edition, owner, second, member)` ≡ `isHandler`. Wherever this file says the approach's
owner acts — «v28» too — every handler does, before a lesson is closed and in any slot: the contacts (`app.contacts_edition`), `propose` (`self`),
`claim_speaker` (as is), `set_approach_status`, `set_public_ok`, `update_speaker` and the photo (`app.may_edit_speaker`),
`set_pitch` / `close_lesson` / `unpropose`, and everything on their closed lesson (`app.answers_for_lesson`). For a
draft in a group's slot, a groupmate of the second passes too (`app.answers_for_pitch`, which takes both now).

### `setSecondHandler(approach, version, member)` — `set_second_handler` → `void`

In this order: the approach exists (`stale`); editor of its edition; an admin of it, the owner — or the second, only to
step down (`member` null) — else `not_handler`; the version (`stale`); `member` null, or one who may handle here
(`app.can_handle`), not the owner, beside an owner — else `bad_member`. The same second → no-op; else `version + 1`,
at once (no answer is asked), logged with `second` (the member, or null). It is not a touch (`touched_at`).

**Who handles is the owner's to choose:** `hand_over` refuses the second and the group (`not_handler`), and so does
`set_second_handler` but for the second's stepping down. The group follows the owner: a hand-over moves it. A hand-over keeps the second
beside the new owner — unless they are the new owner, or the speaker goes back to the pool: then none (logged with
`second: null`), in `hand_over` and in `answer_handover`. Taking an approach nobody holds starts with none.

One new browser function: the Security Advisor's count is **81**. `app.lesson_handler` is dropped. The archive's
`format_version` is 12. Tests: `tests/sql/v29.test.ts` (every caller), `tests/parity/scenariosV29.ts` (every step pinned).

---

# v31 — «לינה»: the buildings and who sleeps in them (schema v31)

Two tables of «תורנויות», by its model (direct writes under RLS; `app.may_write_rota` writes, the edition's team reads; in
`load_rota`; never in Realtime). Counts alone — never a name.

- **`rota_lodgings`** — `name` (one line ≤ 40, unique in the edition: `rota_lodging_exists`), `kind` caravan | yurt,
  `gender` m | f | null (either, never both on one night), `beds` 1–200 or null (TBD), `map_col` 1–10 with `map_row` 1–8,
  both or neither, `sort`. Its guard (`cleanLodging`, then `checkLodgingChange`): `name_required`, `rota_contact_in_text`,
  `bad_value`; a change that who sleeps there does not allow — `rota_lodging_yurt_staff`, `rota_lodging_mixed`,
  `rota_lodging_full`. Deleting one takes its stays.
- **`rota_lodging_stays`** — a building × night (the day it starts on, 0–4) × cohort × `who` (trainees | staff), once
  (`duplicate`): `gender` m | f, `people` 1–200. Only `people` changes after the insert. Its guard (`cleanStay`, then
  `checkStay`), in this order: on a browser's insert `forbidden` for whoever may not write, before anything of the building
  is read; `bad_value`; `rota_lodging_yurt_staff`; `rota_lodging_mixed`; `rota_lodging_staff_apart`; `rota_lodging_full`
  (beds null: not checked). The building's row is locked, so two writers are held one after the other. A building or a
  cohort not the edition's: `stale`. A deleted cohort takes its stays.

The port: `addLodgings` (one insert, after the last), `updateLodging` (the map's two cells together), `deleteLodging`,
`addStays` (several nights, one insert, all or nothing), `setStayPeople`, `deleteStay`, `deleteStays` (several, one delete). `start_edition` carries the
buildings, never the stays (`rota_lodgings` in its dry run). The archive's `format_version` is 14 (`rota.json`: `lodgings`,
`lodgingStays`). No new browser function: the Security Advisor stays at 81. Tests: the shared cases
(`src/testing/rotaCases.ts`), `tests/sql/rota.test.ts`, `src/data/rotaPorts.test.ts`.

---

# v33 — «לינה»'s drawn map (schema v33)

`rota_lodgings.map_col` / `map_row` are dropped (what they held with them). In their place:

- **`map_x`, `map_y`** 0–1000 (the centre, from the left and from the top) and **`map_angle`** −90–90 degrees: all three or
  none; the guard and `cleanLodging` write 0 for an angle not given, and null with no place. Else `bad_value`.
- **`kind` 'place'** — a name on the map (a hall): no `gender`, no `beds` (`bad_value`), and nobody sleeps there: a stay in
  one, or a building with stays made one, is **`rota_lodging_place`** (checked first after `bad_value`). `lodgingAt` leaves
  them out, and so does `start_edition`'s dry run count; `start_edition` carries them.

`updateLodging`: `map_x` and `map_y` together, the angle with them. A pasted list: a name already there, with a place, only
moves (one `updateLodging` each); the rest is one insert. The archive's `format_version` is 15. No new browser function: 81.
