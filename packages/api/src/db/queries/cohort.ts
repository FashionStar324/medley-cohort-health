import type { Pool } from 'pg';

export interface CohortRow {
  id: string;
  name: string;
  format: 'coach_led' | 'peer_led';
  total_sessions: number;
  started_at: string | null;
  ended_at: string | null;
}

export interface GroupRow {
  id: string;
  cohort_id: string;
  name: string;
  timeslot: string | null;
  coach_email: string | null;
  coach_name: string | null;
  coach_id: string | null;
}

export interface ParticipantRow {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: string | null;
  department: string | null;
  status: 'active' | 'inactive' | 'left_company';
  status_changed_at: string | null;
  group_id: string;
  midpoint_completed: boolean;
  endpoint_completed: boolean;
  midpoint_satisfaction: string | null;
  endpoint_satisfaction: string | null;
}

export async function getCohort(
  pool: Pool,
  cohortId: string
): Promise<CohortRow | null> {
  const { rows } = await pool.query<CohortRow>(
    `SELECT id, name, format, total_sessions, started_at, ended_at
     FROM cohorts WHERE id = $1`,
    [cohortId]
  );
  return rows[0] ?? null;
}

export async function getGroupsForCohort(
  pool: Pool,
  cohortId: string
): Promise<GroupRow[]> {
  const { rows } = await pool.query<GroupRow>(
    `SELECT
       g.id,
       g.cohort_id,
       g.name,
       g.timeslot,
       MIN(c.email) AS coach_email,
       MIN(c.name)  AS coach_name,
       MIN(c.id::text) AS coach_id
     FROM groups g
     LEFT JOIN group_coaches gc ON gc.group_id = g.id
     LEFT JOIN coaches       c  ON c.id = gc.coach_id
     WHERE g.cohort_id = $1
     GROUP BY g.id, g.cohort_id, g.name, g.timeslot
     ORDER BY g.name`,
    [cohortId]
  );
  return rows;
}

export async function getParticipantsForCohort(
  pool: Pool,
  cohortId: string
): Promise<ParticipantRow[]> {
  const { rows } = await pool.query<ParticipantRow>(
    `SELECT
       p.id,
       p.email,
       p.first_name,
       p.last_name,
       p.role,
       p.department,
       p.status,
       p.status_changed_at::text AS status_changed_at,
       p.group_id,
       -- survey completion: at least one submitted row per stage
       EXISTS (
         SELECT 1 FROM participant_surveys ps
         WHERE ps.participant_id = p.id AND ps.stage = 'midpoint'
       ) AS midpoint_completed,
       EXISTS (
         SELECT 1 FROM participant_surveys ps
         WHERE ps.participant_id = p.id AND ps.stage = 'endpoint'
       ) AS endpoint_completed,
       -- most recent satisfaction per stage (some participants have 1 row each)
       (
         SELECT ps.overall_satisfaction
         FROM participant_surveys ps
         WHERE ps.participant_id = p.id AND ps.stage = 'midpoint'
         ORDER BY ps.submitted_at DESC NULLS LAST
         LIMIT 1
       ) AS midpoint_satisfaction,
       (
         SELECT ps.overall_satisfaction
         FROM participant_surveys ps
         WHERE ps.participant_id = p.id AND ps.stage = 'endpoint'
         ORDER BY ps.submitted_at DESC NULLS LAST
         LIMIT 1
       ) AS endpoint_satisfaction
     FROM participants p
     JOIN groups g ON g.id = p.group_id
     WHERE g.cohort_id = $1
     ORDER BY g.name, p.last_name, p.first_name`,
    [cohortId]
  );
  return rows;
}

export interface CohortConfigRow {
  cohort_id: string;
  attendance_threshold: string;
  consecutive_unexcused_limit: number;
  partial_attendance_weight: string;
}

export async function getCohortConfig(
  pool: Pool,
  cohortId: string
): Promise<CohortConfigRow | null> {
  const { rows } = await pool.query<CohortConfigRow>(
    `SELECT cohort_id, attendance_threshold, consecutive_unexcused_limit, partial_attendance_weight
     FROM cohort_health_config WHERE cohort_id = $1`,
    [cohortId]
  );
  return rows[0] ?? null;
}

export async function upsertCohortConfig(
  pool: Pool,
  cohortId: string,
  cfg: { attendanceThreshold: number; consecutiveUnexcusedLimit: number; partialAttendanceWeight: number }
): Promise<CohortConfigRow> {
  const { rows } = await pool.query<CohortConfigRow>(
    `INSERT INTO cohort_health_config
       (cohort_id, attendance_threshold, consecutive_unexcused_limit, partial_attendance_weight)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (cohort_id) DO UPDATE SET
       attendance_threshold        = EXCLUDED.attendance_threshold,
       consecutive_unexcused_limit = EXCLUDED.consecutive_unexcused_limit,
       partial_attendance_weight   = EXCLUDED.partial_attendance_weight
     RETURNING *`,
    [cohortId, cfg.attendanceThreshold, cfg.consecutiveUnexcusedLimit, cfg.partialAttendanceWeight]
  );
  return rows[0];
}

export async function getCoachSurveysForCohort(
  pool: Pool,
  cohortId: string
): Promise<{
  coach_id: string;
  stage: string;
  overall_satisfaction: string | null;
  engagement_energy: string | null;
  trust_safety: string | null;
  whats_working: string | null;
  repeat_themes: string | null;
}[]> {
  const { rows } = await pool.query(
    `SELECT
       coach_id,
       stage,
       overall_satisfaction,
       engagement_energy,
       trust_safety,
       whats_working,
       repeat_themes
     FROM coach_surveys
     WHERE cohort_id = $1
     ORDER BY coach_id, stage`,
    [cohortId]
  );
  return rows;
}
