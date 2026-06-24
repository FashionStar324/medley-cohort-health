# Cohort Health Snapshot — Notes

## Part 1 — Frame

### What I built and why

A **Cohort Health Snapshot** — a single-page internal tool for Cohort Managers to get an immediate read on how a coaching cohort is doing and where to intervene.

The central question a Cohort Manager needs answered is: *who is disengaging, and how urgently?* Everything in the snapshot is oriented around that question. The structure is:

- **Cohort header** — one-liner on active count, at-risk count, and overall attendance rate. Answers "is this cohort broadly healthy?" in 3 seconds.
- **Group cards** — one card per peer group with group attendance rate, survey sentiment distribution, and an at-risk count. Lets a manager zoom into a specific group.
- **Participant table** — per-person row with raw attendance rate, unexcused count, consecutive unexcused streak, midpoint/endpoint satisfaction, and a risk flag with the reason. Answers "who specifically needs a call?"

**What I deliberately left out:**

- Free-text survey answers (most valuable, enhance experience, insights): valuable for qualitative review, not for intervention triage. A manager reading 22 narrative fields is not doing triage.
- Demographic fields (department, manager, timezone): not load-bearing for the health question. Would surface in a participant detail drawer on a follow-up build.
- 1:1 coaching fields from the endpoint survey: informational but low-signal for the health snapshot; better as a separate coaching quality view.

**What it achieves today:** A Cohort Manager can open this page and in under a minute identify participants who need outreach — specifically those with consecutive unexcused absences or below-75% attendance — and see at a glance whether survey sentiment is trending negative.

**What it unlocks with more investment:** Trend view (session-by-session attendance chart per participant), configurable risk thresholds per cohort, write path (mark attendance from the UI), cohort comparison across clients, and automated alerts when someone crosses the at-risk threshold mid-cohort.

---

### 3–5 questions I'd ask the product owner

1. **How does a Cohort Manager act on an at-risk signal?** Do they reach out directly, or route through the client's HR contact? The answer changes whether I surface contact info and an action button, or just the signal.

2. **What does "at risk" mean operationally at Medley today?** I chose attendance < 75% OR 2+ consecutive unexcused absences based on the data I saw, but this is a product threshold, not a technical one. Has anyone validated it against outcomes in past cohorts?

3. **Is the wrap event a leading indicator of disengagement or just a scheduling miss?** One group had multiple people miss it. If Medley's coaching team has data linking wrap non-attendance to dropout or low endpoint satisfaction, it should be a first-class signal in the snapshot, not a column footnote.

4. **Peer-led vs coach-led: how does health measurement differ?** The current model is built for coach-led. For peer-led, there's no coach satisfaction signal. Does Medley track facilitator quality separately, or does peer-led health reduce entirely to attendance + survey sentiment?

5. **Who else reads this?** If coaches see it too (not just Cohort Managers), the survey verbatims become more sensitive — a coach reading their own trust-safety rating mid-cohort has different implications than a manager reading it.

---

### Where requirements are in tension

**Survey completion as a health signal vs. a noise source.** The data shows that some participants who missed surveys are otherwise fully engaged (100% attendance, no risk flags). Treating non-completion as a risk reason would generate false positives for participants who simply didn't get the email or submitted late. But ignoring it entirely means a manager might miss a disengaged participant who is still showing up physically while mentally checking out.

**My resolution:** Survey non-completion only triggers a risk flag if it combines with at least one other signal (low attendance or consecutive unexcused). A participant with perfect attendance and no survey gets a soft "surveys pending" note, not an at-risk flag. This keeps the at-risk list actionable — a list of 15 "at risk" participants from a 22-person cohort is noise, not signal.

---

## Part 2 — Build decisions

### Attendance rate calculation

I derived all attendance metrics from raw `attendance` records, not the pre-computed columns in the source data. Three explicit decisions:

**Partial attendance:** Counted as fully attended (weight = 1.0), matching the source pre-computed baseline. The rationale: a participant who showed up for most of a session is meaningfully different from one who missed entirely. The weight is parameterized in `computeAttendanceMetrics(records, cutoff, partialWeight)` so it can be overridden without a schema change if Medley disagrees.

**Left company / Inactive:** Rate denominator is capped at the sessions up to `status_changed_at`. Remaining sessions after that date are not counted as absences. Participant 9 ("Left company") had 2 attendance records for a reason — counting 6 phantom absences would incorrectly drag the group rate down.

**Consecutive unexcused:** Scanned from the most recent session backward. This surfaces current disengagement patterns, not historical ones. A participant with 4 unexcused absences in the first half but perfect attendance since is different from one who has missed the last 4.

### At-risk thresholds

- Attendance rate < 75% → at risk
- 2+ consecutive unexcused absences → at risk
- No surveys completed (midpoint or endpoint) → added to risk reasons only, not sole trigger

These are product decisions surfaced as named constants in `routes/cohort.ts`. They should be driven by a `cohort_health_config` table in a production version.

### Schema decisions

- `sessions` is a separate table rather than a column on attendance. This lets the API detect when a participant has *fewer* records than sessions (like participant 11 with 7 rows), rather than inferring from the absence of a record.
- `coach_surveys` links to `cohort`, not `group`. Coach 2 covers two groups with one response. Forcing a group-level link would require either duplicating the row or fabricating which group it applies to.
- `attendance.notes` is TEXT to preserve "Arrived 45 late" without schema breakage.
- `participant_surveys.participant_id` is nullable to handle the unlinked survey row; email is always stored as fallback join key.

---

## Part 3 — Reflect

### What would cause me to re-evaluate the approach

- **Cohort scale:** This design works for 22 participants across 3 groups. At 500 participants or 50 concurrent cohorts, the single-endpoint approach would need pagination, per-group endpoints, and caching. The query structure would also change — currently all data is fetched in parallel (4 queries), which stays fast at this scale but won't at 50x.
- **Real-time write path:** If attendance is marked live during a session (not uploaded in batch), the read model needs to handle partial session data gracefully. The current schema supports this but the API doesn't.
- **Coach feedback attribution:** If a future cohort has coaches who each cover exactly one group, the cohort-level survey link becomes awkward — you'd want group-level attribution. Right now this is a soft convention enforced by code, not the schema.

### What I'd do with more time

- **Write path:** POST `/cohorts/:id/groups/:gid/sessions/:num/attendance` to mark participants present/absent. Essential for Cohort Managers to correct records without going to Airtable.
- **Configurable thresholds:** Move `RISK_ATTENDANCE_THRESHOLD` and `RISK_CONSECUTIVE_UNEXCUSED` to a `cohort_health_config` table. Different clients may have different norms (a cohort during a merger needs different thresholds than a stable-company cohort).
- **Session-by-session attendance chart:** A sparkline per participant showing the sequence of attended/missed/excused would let a manager see trajectory at a glance. Recharts is already in the frontend dependency tree.
- **Alert subscriptions:** Email or Slack notification when a participant crosses the at-risk threshold, so managers don't need to check the dashboard proactively.
- ~~**E2E tests:** Playwright golden path~~ — done: 6 Playwright tests cover aggregate stats, group at-risk counts, status labels, and the status_changed_at date cutoff.
- **Auth:** The API is currently open. In production, the snapshot endpoint should be scoped to the Cohort Manager's assigned cohorts.

### What I'd still want to clarify

- The "Overall Satisfaction Rollup" in the participant sheet doesn't always match the raw Likert scores. Is it a pre-computed aggregate or a direct answer to one overall question? I used the direct `overall_satisfaction` field from the survey records, but if it's pre-computed, I'd need the rollup formula to make the two consistent.
- Whether Medley tracks session cancellations explicitly (currently I have no `cancelled` records in the seed, but the attendance status enum includes it). A cancelled session should almost certainly be excluded from the denominator.
- How the snapshot should behave for a cohort that is mid-program (sessions 1–4 completed, 5–8 pending). Currently the denominator is all sessions with an attendance record, which works — but I'd want to confirm whether "pending" sessions should show as blank or be excluded from the rate.
- Whether `pg`'s default type parsing for `DATE` columns is intentional in this codebase. By default, node-postgres returns `DATE` columns as JavaScript `Date` objects (not strings), identical to `TIMESTAMPTZ`. This bit the `status_changed_at` cutoff comparison — both the session date and the cutoff date needed `::text` casts in SQL to produce comparable plain strings. Worth an explicit `pg.types.setTypeParser` call in `db/client.ts` to make this predictable rather than relying on SQL casts scattered across queries.

### Where I used AI tooling

I used **Claude Sonnet 4.6 via Claude Code** throughout this exercise:

- **Data extraction:** Wrote Python scripts to read the Excel file and generate `seed.sql` from raw data. This saved roughly 45 minutes of manual SQL writing and eliminated transcription errors.
- **Boilerplate generation:** Initial versions of Express route structure, TypeScript interfaces, and React component skeletons were drafted by Claude and then reviewed and revised.
- **Test coverage:** Claude drafted the initial test cases for `computeAttendanceMetrics`; I reviewed them for correctness against the actual data (particularly the participant 9 and participant 11 edge cases).
- **All architectural decisions, schema design, at-risk logic, and product reasoning** were my own — Claude was used as a fast implementation assistant, not as a design decision-maker.
