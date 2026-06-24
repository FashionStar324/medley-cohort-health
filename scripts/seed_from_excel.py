#!/usr/bin/env python3
"""
Read a Medley cohort Excel export and write an anonymised db/seed.sql.

All participant names and email addresses are replaced with generic identifiers
(participant1@example.com, FirstName1 LastName1, coach1@example.com, Coach 1)
so the generated file is safe to commit without exposing real PII.

Usage (via Docker):
    EXCEL_PATH=/path/to/file.xlsx docker compose run --rm seeder

Usage (direct):
    python scripts/seed_from_excel.py --excel /path/to/file.xlsx --out db/seed.sql
"""

import argparse
import re
import sys
from datetime import datetime, timedelta
from pathlib import Path

try:
    import openpyxl
except ImportError:
    sys.exit("ERROR: openpyxl not installed. Run: pip install openpyxl")


# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

REQUIRED_PARTICIPANT_COLS = {
    "Email Address", "First Name", "Last Name", "record id", "Group",
    "Status", "Role", "Department / Platform", "Timezone",
    "Timeslot (from Group) 2", "Coach email",
    "ATTENDANCE STATUS (FROM ATTENDANCE)", "Total # Attendance Records",
    "most recent session date", "Number of Sessions (from Cohort)",
}

STATUS_MAP = {
    "Active":       "active",
    "Inactive":     "inactive",
    "Left company": "left_company",
}

ATT_MAP = {
    "Attended":                              "attended",
    "Partially Attended":                    "partially_attended",
    "Unexcused Absence":                     "unexcused",
    "Excused Absence - Business Conflict":   "excused_business",
    "Excused Absence - Personal Conflict":   "excused_personal",
}

SESSION_INTERVAL = timedelta(days=21)
COHORT_ID        = "a0000000-0000-0000-0000-000000000001"


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def esc(s) -> str:
    """Wrap a value in SQL single quotes, escaping internal quotes. NULL for None."""
    if s is None:
        return "NULL"
    return "'" + str(s).replace("'", "''") + "'"


def fmt_ts(dt) -> str:
    if dt is None:
        return "NULL"
    if isinstance(dt, datetime):
        return "'" + dt.strftime("%Y-%m-%d %H:%M:%S") + "'"
    return esc(str(dt))


def bool_sql(v) -> str:
    if v is None:
        return "NULL"
    s = str(v).strip().lower()
    if s in ("yes", "true", "1"):
        return "TRUE"
    if s in ("no", "false", "0"):
        return "FALSE"
    return "NULL"


def coach_uuid(n: int) -> str:
    return f"c0000000-0000-0000-0000-{n:012d}"


def group_uuid(n: int) -> str:
    return f"b0000000-0000-0000-0000-{n:012d}"


def participant_uuid(n: int) -> str:
    return f"{n:08d}-0000-0000-0001-{n:012d}"


def session_uuid(group_idx: int, session_num: int) -> str:
    return f"{group_idx:04d}{session_num:04d}-0000-0000-0002-000000000000"


def attendance_uuid(n: int) -> str:
    return f"e0000000-0000-0000-0003-{n:012d}"


def read_sheet(ws) -> list[dict]:
    """Return rows as list-of-dicts using the first row as header keys."""
    rows = list(ws.iter_rows(values_only=True))
    if not rows:
        return []
    headers = [str(h) if h is not None else "" for h in rows[0]]
    result = []
    for row in rows[1:]:
        if all(v is None for v in row):
            continue
        result.append(dict(zip(headers, row)))
    return result


def validate_cols(row_keys, required, sheet):
    missing = required - set(row_keys)
    if missing:
        sys.exit(f"ERROR: Sheet '{sheet}' is missing required columns: {sorted(missing)}")


def derive_session_dates(last_date: datetime, total: int) -> list[datetime]:
    """Return [session1_date, ..., sessionN_date] by stepping back 21 days from last_date."""
    dates = []
    d = last_date
    for _ in range(total):
        dates.append(d)
        d -= SESSION_INTERVAL
    dates.reverse()
    return dates


def get(row: dict, *keys) -> str | None:
    """Return the first non-None value for any of the given keys (handles smart-quote variants)."""
    for k in keys:
        v = row.get(k)
        if v is not None:
            return v
    # Also try normalising smart quotes to straight quotes
    for k in keys:
        k_norm = k.replace("’", "'").replace("‘", "'")
        for rk, rv in row.items():
            if rk.replace("’", "'").replace("‘", "'") == k_norm and rv is not None:
                return rv
    return None


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main() -> None:
    parser = argparse.ArgumentParser(description="Generate db/seed.sql from Medley Excel export")
    parser.add_argument("--excel", default="/app/excel.xlsx")
    parser.add_argument("--out",   default="/app/db/seed.sql")
    args = parser.parse_args()

    excel_path = Path(args.excel)
    out_path   = Path(args.out)

    if not excel_path.exists():
        sys.exit(f"ERROR: Excel file not found: {excel_path}")

    print(f"Reading {excel_path} ...")
    wb = openpyxl.load_workbook(excel_path, read_only=True, data_only=True)

    required_sheets = {
        "Participant", "Midpoint - Participant", "Endpoint - Participant",
        "Midpoint - Coach", "Endpoint - Coach",
    }
    missing = required_sheets - set(wb.sheetnames)
    if missing:
        sys.exit(f"ERROR: Missing sheets: {sorted(missing)}")

    # ------------------------------------------------------------------
    # 1. Participant sheet
    # ------------------------------------------------------------------
    p_rows = read_sheet(wb["Participant"])
    if not p_rows:
        sys.exit("ERROR: Participant sheet has no data rows")
    validate_cols(p_rows[0].keys(), REQUIRED_PARTICIPANT_COLS, "Participant")

    # Build group metadata keyed by group name
    groups_meta: dict[str, dict] = {}
    for row in p_rows:
        gname = row.get("Group")
        if not gname:
            continue
        mrd = row.get("most recent session date")
        if isinstance(mrd, datetime):
            mrd_dt: datetime | None = mrd
        else:
            mrd_dt = None

        total = int(row.get("Number of Sessions (from Cohort)") or 8)

        if gname not in groups_meta:
            groups_meta[gname] = {
                "timeslot":          row.get("Timeslot (from Group) 2"),
                "coach_email":       row.get("Coach email"),
                "last_session_date": mrd_dt,
                "total_sessions":    total,
            }
        else:
            # Keep the latest session date seen across all participants
            if mrd_dt and (
                groups_meta[gname]["last_session_date"] is None
                or mrd_dt > groups_meta[gname]["last_session_date"]
            ):
                groups_meta[gname]["last_session_date"] = mrd_dt

    sorted_group_names = sorted(groups_meta.keys())
    group_idx = {g: i + 1 for i, g in enumerate(sorted_group_names)}

    # Collect unique coach emails in the order they appear (sorted by group name)
    coach_email_order: list[str] = []
    for gname in sorted_group_names:
        ce = groups_meta[gname].get("coach_email")
        if ce and ce not in coach_email_order:
            coach_email_order.append(ce)
    coach_idx = {ce: i + 1 for i, ce in enumerate(coach_email_order)}

    # Build participant list preserving Excel row order
    participants = []
    for n, row in enumerate(p_rows, start=1):
        email = row.get("Email Address")
        if not email:
            continue
        att_str  = row.get("ATTENDANCE STATUS (FROM ATTENDANCE)") or ""
        att_toks = [t.strip() for t in str(att_str).split(",") if t.strip()]

        status_raw = row.get("Status") or "Active"
        db_status  = STATUS_MAP.get(status_raw, "active")

        mrd = row.get("most recent session date")
        status_changed_at = (
            mrd.strftime("%Y-%m-%d") if isinstance(mrd, datetime) and db_status != "active"
            else None
        )

        participants.append({
            "n":                n,
            "original_email":   str(email).strip(),
            "anon_email":       f"participant{n}@example.com",
            "anon_first":       f"FirstName{n}",
            "anon_last":        f"LastName{n}",
            "external_id":      row.get("record id"),
            "group_name":       row.get("Group"),
            "role":             row.get("Role"),
            "department":       row.get("Department / Platform"),
            "timezone":         row.get("Timezone"),
            "status":           db_status,
            "status_changed_at": status_changed_at,
            "att_toks":         att_toks,
        })

    # Email → participant lookup (handles both real and already-anonymised emails)
    email_to_p: dict[str, dict] = {}
    for p in participants:
        email_to_p[p["original_email"]] = p
        email_to_p[p["anon_email"]]     = p

    # Cohort name = common prefix of sorted group names, trimmed at the last separator
    def common_prefix(names: list[str]) -> str:
        if not names:
            return "Cohort"
        prefix = names[0]
        for name in names[1:]:
            while not name.startswith(prefix):
                prefix = prefix[:-1]
                if not prefix:
                    return "Cohort"
        # Strip any trailing separator and the partial token after it ("Client25-0" → "Client25")
        trimmed = re.sub(r'[-_ ][^-_ ]*$', '', prefix)
        return (trimmed or prefix).rstrip("- ")

    cohort_name = common_prefix(sorted_group_names)

    # Cohort start/end from first/last session dates across all groups
    all_dates: list[datetime] = []
    for gname in sorted_group_names:
        meta = groups_meta[gname]
        if meta["last_session_date"]:
            all_dates.extend(derive_session_dates(meta["last_session_date"], meta["total_sessions"]))
    cohort_start = min(all_dates).strftime("%Y-%m-%d") if all_dates else None
    cohort_end   = max(all_dates).strftime("%Y-%m-%d") if all_dates else None
    total_sessions = (
        groups_meta[sorted_group_names[0]]["total_sessions"] if sorted_group_names else 8
    )

    # ------------------------------------------------------------------
    # 2. Survey sheets
    # ------------------------------------------------------------------
    mid_p_rows = read_sheet(wb["Midpoint - Participant"])
    end_p_rows = read_sheet(wb["Endpoint - Participant"])
    mid_c_rows = read_sheet(wb["Midpoint - Coach"])
    end_c_rows = read_sheet(wb["Endpoint - Coach"])

    def index_by(rows, key):
        result = {}
        for r in rows:
            v = r.get(key)
            if v:
                result[str(v).strip()] = r
        return result

    mid_p = index_by(mid_p_rows, "Email Address")
    end_p = index_by(end_p_rows, "Email Address")
    mid_c = index_by(mid_c_rows, "Coach email")
    end_c = index_by(end_c_rows, "Coach email")

    # ------------------------------------------------------------------
    # 3. Build SQL
    # ------------------------------------------------------------------
    out: list[str] = [
        "-- Medley Cohort Health Snapshot -- seed data",
        "-- Auto-generated by scripts/seed_from_excel.py — do not edit by hand",
        "-- Run AFTER schema.sql: psql -d medley -f db/seed.sql",
        "",
        "BEGIN;",
        "",
    ]

    # Cohort
    out += [
        "-- Cohort",
        "INSERT INTO cohorts (id, name, format, total_sessions, started_at, ended_at) VALUES",
        f"  ({esc(COHORT_ID)}, {esc(cohort_name)}, 'coach_led', {total_sessions},"
        f" {esc(cohort_start)}, {esc(cohort_end)});",
        "",
    ]

    # Coaches
    coach_vals = [
        f"  ({esc(coach_uuid(i))}, {esc(f'coach{i}@example.com')}, {esc(f'Coach {i}')})"
        for i in range(1, len(coach_email_order) + 1)
    ]
    out += ["-- Coaches", "INSERT INTO coaches (id, email, name) VALUES", ",\n".join(coach_vals) + ";", ""]

    # Groups
    group_vals = [
        f"  ({esc(group_uuid(group_idx[g]))}, {esc(COHORT_ID)}, {esc(g)}, {esc(groups_meta[g]['timeslot'])})"
        for g in sorted_group_names
    ]
    out += ["-- Groups", "INSERT INTO groups (id, cohort_id, name, timeslot) VALUES", ",\n".join(group_vals) + ";", ""]

    # Group coaches
    gc_vals = []
    for gname in sorted_group_names:
        ce = groups_meta[gname].get("coach_email")
        if not ce or ce not in coach_idx:
            continue
        gc_vals.append(f"  ({esc(group_uuid(group_idx[gname]))}, {esc(coach_uuid(coach_idx[ce]))})")
    out += ["-- Group coaches", "INSERT INTO group_coaches (group_id, coach_id) VALUES", ",\n".join(gc_vals) + ";", ""]

    # Participants
    p_vals = []
    for p in participants:
        gname = p["group_name"]
        gid   = esc(group_uuid(group_idx[gname])) if gname in group_idx else "NULL"
        sc    = esc(p["status_changed_at"]) if p["status_changed_at"] else "NULL"
        p_vals.append(
            f"  ({esc(participant_uuid(p['n']))}, {esc(p['external_id'])}, "
            f"{esc(p['anon_email'])}, {esc(p['anon_first'])}, {esc(p['anon_last'])}, "
            f"{gid}, {esc(p['role'])}, {esc(p['department'])}, {esc(p['timezone'])}, "
            f"'{p['status']}', {sc})"
        )
    out += [
        "-- Participants",
        "INSERT INTO participants (id, external_id, email, first_name, last_name, group_id,"
        " role, department, timezone, status, status_changed_at) VALUES",
        ",\n".join(p_vals) + ";",
        "",
    ]

    # Sessions
    s_vals = []
    for gname in sorted_group_names:
        meta = groups_meta[gname]
        if not meta["last_session_date"]:
            continue
        gi    = group_idx[gname]
        dates = derive_session_dates(meta["last_session_date"], meta["total_sessions"])
        for snum, sdt in enumerate(dates, start=1):
            sid     = session_uuid(gi, snum)
            sdt_str = sdt.strftime("%Y-%m-%d %H:%M:%S-05")
            s_vals.append(f"  ({esc(sid)}, {esc(group_uuid(gi))}, {snum}, '{sdt_str}')")
    out += [
        "-- Sessions (3-week cadence)",
        "INSERT INTO sessions (id, group_id, session_num, scheduled_at) VALUES",
        ",\n".join(s_vals) + ";",
        "",
    ]

    # Attendance
    att_vals = []
    att_n    = 0
    for p in participants:
        gname = p["group_name"]
        if not gname or gname not in group_idx:
            continue
        meta = groups_meta[gname]
        if not meta["last_session_date"]:
            continue
        gi    = group_idx[gname]
        pid   = esc(participant_uuid(p["n"]))
        total = meta["total_sessions"]
        for i, tok in enumerate(p["att_toks"]):
            snum = i + 1
            if snum > total:
                break
            db_att = ATT_MAP.get(tok)
            note: str | None = None
            if db_att is None:
                if re.search(r'\barrived\b.{0,30}\blate\b', tok, re.IGNORECASE):
                    db_att = "partially_attended"
                else:
                    print(f"WARNING: unknown attendance token {tok!r} for {p['anon_email']}", file=sys.stderr)
                    db_att = "unexcused"
                note = tok
            att_n += 1
            sid = esc(session_uuid(gi, snum))
            att_vals.append(f"  ({esc(attendance_uuid(att_n))}, {pid}, {sid}, '{db_att}', {esc(note)})")
    out += [
        "-- Attendance records",
        "INSERT INTO attendance (id, participant_id, session_id, status, notes) VALUES",
        ",\n".join(att_vals) + ";",
        "",
    ]

    # ------------------------------------------------------------------
    # Participant surveys
    # ------------------------------------------------------------------
    PS_COLS = (
        "participant_id, email, stage, submitted_at, overall_satisfaction, "
        "coach_satisfaction, group_match_satisfaction, session_structure_satisfaction, "
        "session_topics_satisfaction, attended_orientation, skill_self_awareness, "
        "skill_relationship_building, skill_communication, insight_applied, most_valuable, "
        "enhance_experience, recommend_to_colleague, attended_wrap, wrap_left_with_action, "
        "participated_1on1, satisfaction_1on1"
    )

    def ps_val(p: dict, row: dict, stage: str) -> str:
        pid    = esc(participant_uuid(p["n"]))
        email  = esc(p["anon_email"])
        sa     = row.get("Date submitted")
        submitted = fmt_ts(sa) if isinstance(sa, datetime) else esc(sa)
        ov     = esc(row.get("Overall satisfaction"))
        ch     = esc(row.get("Coach: Satisfaction"))
        gm     = esc(row.get("Group matching: Satisfaction"))
        ss     = esc(row.get("Session structure: Satisfaction"))
        st     = esc(row.get("Session topics: Satisfaction"))
        ao     = bool_sql(row.get("Attended Orientation")) if stage == "midpoint" else "NULL"
        s_aw   = esc(row.get("Improved skill: Self-awareness"))
        s_rb   = esc(row.get("Improved skill: Relationship building"))
        s_cl   = esc(row.get("Improved skill: Communication and Listening"))
        insight = esc(get(row,
            "What's an insight you've applied or plan to apply moving forward?",
            "What’s an insight you’ve applied or plan to apply moving forward?",
        ))
        most_v  = esc(row.get("Most valuable part of experience"))
        enhance = esc(row.get("Enhance experience"))
        if stage == "endpoint":
            recommend   = esc(row.get("Recommend to colleague"))
            att_wrap    = esc(row.get("I attended the program wrap event"))
            wrap_action = esc(row.get("I left the wrap event with an action and/or strategy to implement"))
            p1on1       = esc(get(row,
                "Did you participate in this 1:1 coaching?",
                "Did you participate in this 1:1 coaching?",
            ))
            s1on1 = esc(row.get("Satisfaction: 1:1 session"))
        else:
            recommend = att_wrap = wrap_action = p1on1 = s1on1 = "NULL"
        return (
            f"  ({pid}, {email}, '{stage}', {submitted}, {ov}, {ch}, {gm}, {ss}, {st}, "
            f"{ao}, {s_aw}, {s_rb}, {s_cl}, {insight}, {most_v}, {enhance}, "
            f"{recommend}, {att_wrap}, {wrap_action}, {p1on1}, {s1on1})"
        )

    mid_p_vals: list[str] = []
    end_p_vals: list[str] = []
    for p in participants:
        oe = p["original_email"]
        ae = p["anon_email"]
        row_m = mid_p.get(oe) or mid_p.get(ae)
        row_e = end_p.get(oe) or end_p.get(ae)
        if row_m:
            mid_p_vals.append(ps_val(p, row_m, "midpoint"))
        if row_e:
            end_p_vals.append(ps_val(p, row_e, "endpoint"))

    if mid_p_vals:
        out += [
            "-- Participant surveys -- midpoint",
            f"INSERT INTO participant_surveys ({PS_COLS}) VALUES",
            ",\n".join(mid_p_vals) + ";",
            "",
        ]
    if end_p_vals:
        out += [
            "-- Participant surveys -- endpoint",
            f"INSERT INTO participant_surveys ({PS_COLS}) VALUES",
            ",\n".join(end_p_vals) + ";",
            "",
        ]

    # ------------------------------------------------------------------
    # Coach surveys
    # ------------------------------------------------------------------
    CS_COLS = (
        "coach_id, cohort_id, stage, submitted_at, overall_satisfaction, "
        "engagement_energy, trust_safety, whats_working, repeat_themes, medley_support, "
        "learnings_applied, change_one_thing, expectations_met, coach_growth, "
        "rewarding_challenging, participant_growth, recommendations, soundbite"
    )

    def cs_val(c_n: int, row: dict, stage: str) -> str:
        cid = esc(coach_uuid(c_n))
        if stage == "midpoint":
            ov      = esc(get(row, "So far, how satisfied are you coaching this cohort?"))
            eng     = esc(get(row, "How would you describe the overall engagement and energy of your group so far?"))
            trust   = esc(get(row, "To what extent do you feel the group has built trust and psychological safety?"))
            working = esc(get(row,
                "What’s working well in your sessions?",
                "What's working well in your sessions?",
            ))
            themes  = esc(get(row, "What are some repeat themes or challenges that continue coming up in the group(s) you are coaching?"))
            support = esc(get(row, "How supported do you feel by Medley in your coaching role (materials, communication, check-ins)? Would additional resources or guidance help you be more effective at this stage?"))
            applied = esc(get(row, "How well are participants applying learnings to their professional or personal contexts? Are you noticing any challenges affecting their ability to implement learnings?"))
            change  = esc(get(row, "If you could change one thing about the program at this point, what would it be?"))
            met     = growth = reward = pgrowth = recs = soundbite = "NULL"
        else:
            ov      = esc(get(row, "How satisfied were you with your overall experience coaching this cohort?"))
            eng     = trust = working = themes = "NULL"
            support = esc(get(row,
                "How effective was Medley’s support throughout the program?",
                "How effective was Medley's support throughout the program?",
            ))
            pgrowth = esc(get(row, "How have participants grown individually or collectively since the start? What evidence of impact have you observed (e.g., confidence, skill application, peer support)?"))
            recs    = esc(get(row, "What recommendations do you have for improving the program, if any?"))
            met     = esc(get(row, "How has your experience as a coach met or differed from your expectations?"))
            growth  = esc(get(row,
                "Do you feel you’re learning and growing your skillset as a coach through your experience with this cohort? If so, how?",
                "Do you feel you're learning and growing your skillset as a coach through your experience with this cohort? If so, how?",
            ))
            reward  = esc(get(row, "What aspects of coaching this group were most rewarding? Most challenging?"))
            soundbite = esc(get(row,
                "We’d love to highlight your success stories with our partners. What’s a soundbite that we can share? Consider the growth you saw,  following through on commitments, building connections, applying topics, etc.",
                "We'd love to highlight your success stories with our partners. What's a soundbite that we can share? Consider the growth you saw,  following through on commitments, building connections, applying topics, etc.",
            ))
            # Repurpose learnings_applied and change_one_thing to hold endpoint equivalents
            applied = pgrowth
            change  = recs
        return (
            f"  ({cid}, {esc(COHORT_ID)}, '{stage}', NULL, {ov}, "
            f"{eng}, {trust}, {working}, {themes}, {support}, "
            f"{applied}, {change}, {met}, {growth}, {reward}, {pgrowth}, {recs}, {soundbite})"
        )

    mid_c_vals: list[str] = []
    end_c_vals: list[str] = []
    for ce in coach_email_order:
        c_n  = coach_idx[ce]
        anon = f"coach{c_n}@example.com"
        row_m = mid_c.get(ce) or mid_c.get(anon)
        row_e = end_c.get(ce) or end_c.get(anon)
        if row_m:
            mid_c_vals.append(cs_val(c_n, row_m, "midpoint"))
        if row_e:
            end_c_vals.append(cs_val(c_n, row_e, "endpoint"))

    if mid_c_vals:
        out += [
            "-- Coach surveys -- midpoint",
            f"INSERT INTO coach_surveys ({CS_COLS}) VALUES",
            ",\n".join(mid_c_vals) + ";",
            "",
        ]
    if end_c_vals:
        out += [
            "-- Coach surveys -- endpoint",
            f"INSERT INTO coach_surveys ({CS_COLS}) VALUES",
            ",\n".join(end_c_vals) + ";",
            "",
        ]

    out.append("COMMIT;")

    # ------------------------------------------------------------------
    # Write output
    # ------------------------------------------------------------------
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text("\n".join(out) + "\n", encoding="utf-8")
    print(f"Wrote {out_path} ({att_n} attendance records, {len(participants)} participants)")


if __name__ == "__main__":
    main()
