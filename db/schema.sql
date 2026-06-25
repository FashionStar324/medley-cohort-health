-- Medley Cohort Health Snapshot — database schema
-- Run: psql -d <db_name> -f db/schema.sql

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS cohorts (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name           TEXT NOT NULL,
  format         TEXT NOT NULL CHECK (format IN ('coach_led', 'peer_led')),
  total_sessions INT  NOT NULL,
  started_at     DATE,
  ended_at       DATE
);

CREATE TABLE IF NOT EXISTS coaches (
  id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  name  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS groups (
  id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cohort_id UUID NOT NULL REFERENCES cohorts(id),
  name      TEXT NOT NULL,
  timeslot  TEXT,
  UNIQUE (cohort_id, name)
);

CREATE TABLE IF NOT EXISTS group_coaches (
  group_id  UUID NOT NULL REFERENCES groups(id),
  coach_id  UUID NOT NULL REFERENCES coaches(id),
  PRIMARY KEY (group_id, coach_id)
);

CREATE TABLE IF NOT EXISTS participants (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id       TEXT UNIQUE,
  email             TEXT NOT NULL UNIQUE,
  first_name        TEXT NOT NULL,
  last_name         TEXT NOT NULL,
  group_id          UUID NOT NULL REFERENCES groups(id),
  role              TEXT,
  department        TEXT,
  timezone          TEXT,
  -- 'active' | 'inactive' | 'left_company'
  status            TEXT NOT NULL DEFAULT 'active',
  status_changed_at DATE
);

CREATE TABLE IF NOT EXISTS sessions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id     UUID NOT NULL REFERENCES groups(id),
  session_num  INT  NOT NULL,
  scheduled_at TIMESTAMPTZ,
  UNIQUE (group_id, session_num)
);

-- attendance.status values:
--   'attended' | 'partially_attended'
--   | 'excused_business' | 'excused_personal'
--   | 'unexcused' | 'cancelled'
CREATE TABLE IF NOT EXISTS attendance (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id UUID NOT NULL REFERENCES participants(id),
  session_id     UUID NOT NULL REFERENCES sessions(id),
  status         TEXT NOT NULL,
  notes          TEXT,
  UNIQUE (participant_id, session_id)
);

-- Participant surveys (midpoint + endpoint)
CREATE TABLE IF NOT EXISTS participant_surveys (
  id                               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id                   UUID REFERENCES participants(id),  -- nullable: unlinked rows
  email                            TEXT NOT NULL,
  stage                            TEXT NOT NULL CHECK (stage IN ('midpoint', 'endpoint')),
  submitted_at                     TIMESTAMPTZ,
  overall_satisfaction             TEXT,
  coach_satisfaction               TEXT,
  group_match_satisfaction         TEXT,
  session_structure_satisfaction   TEXT,
  session_topics_satisfaction      TEXT,
  attended_orientation             BOOLEAN,
  skill_self_awareness             TEXT,
  skill_relationship_building      TEXT,
  skill_communication              TEXT,
  insight_applied                  TEXT,
  most_valuable                    TEXT,
  enhance_experience               TEXT,
  recommend_to_colleague           TEXT,   -- endpoint only
  attended_wrap                    TEXT,   -- TEXT not BOOLEAN — one row has freetext
  wrap_left_with_action            TEXT,
  participated_1on1                TEXT,
  satisfaction_1on1                TEXT
);

-- Per-cohort thresholds for at-risk flagging; falls back to hardcoded defaults if absent
CREATE TABLE IF NOT EXISTS cohort_health_config (
  cohort_id                   UUID    PRIMARY KEY REFERENCES cohorts(id),
  attendance_threshold        NUMERIC NOT NULL DEFAULT 0.75,
  consecutive_unexcused_limit INT     NOT NULL DEFAULT 2 CHECK (consecutive_unexcused_limit >= 1),
  partial_attendance_weight   NUMERIC NOT NULL DEFAULT 1.0
);

-- Coach surveys (midpoint + endpoint)
-- Linked to cohort, not group: coach2 covers two groups with one response
CREATE TABLE IF NOT EXISTS coach_surveys (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_id              UUID NOT NULL REFERENCES coaches(id),
  cohort_id             UUID NOT NULL REFERENCES cohorts(id),
  stage                 TEXT NOT NULL CHECK (stage IN ('midpoint', 'endpoint')),
  submitted_at          TIMESTAMPTZ,
  overall_satisfaction  TEXT,
  engagement_energy     TEXT,
  trust_safety          TEXT,
  whats_working         TEXT,
  repeat_themes         TEXT,
  medley_support        TEXT,
  learnings_applied     TEXT,
  change_one_thing      TEXT,
  expectations_met      TEXT,   -- endpoint only
  coach_growth          TEXT,
  rewarding_challenging TEXT,
  participant_growth    TEXT,
  recommendations       TEXT,
  soundbite             TEXT
);
