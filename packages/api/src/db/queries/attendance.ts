import type { Pool } from 'pg';
import type { AttendanceRecord, AttendanceStatus } from '@medley/shared';

export interface RawAttendanceRow {
  participant_id: string;
  session_num: number;
  scheduled_at: string;
  status: AttendanceStatus;
}

/**
 * Fetches raw attendance records for all participants in a cohort.
 * Attendance is sourced from raw records only — pre-computed columns
 * in the source data are not used.
 */
export async function getAttendanceForCohort(
  pool: Pool,
  cohortId: string
): Promise<Map<string, AttendanceRecord[]>> {
  const { rows } = await pool.query<RawAttendanceRow>(
    `SELECT
       a.participant_id,
       s.session_num,
       s.scheduled_at::date::text AS scheduled_at,
       a.status
     FROM attendance a
     JOIN sessions s ON s.id = a.session_id
     JOIN groups   g ON g.id = s.group_id
     WHERE g.cohort_id = $1
     ORDER BY a.participant_id, s.session_num`,
    [cohortId]
  );

  const map = new Map<string, AttendanceRecord[]>();
  for (const row of rows) {
    const list = map.get(row.participant_id) ?? [];
    list.push({
      sessionNum:  row.session_num,
      scheduledAt: row.scheduled_at,
      status:      row.status,
    });
    map.set(row.participant_id, list);
  }
  return map;
}

// Returns true if the record was written, false if participantId/sessionNum/cohortId didn't match.
export async function upsertAttendanceRecord(
  pool: Pool,
  cohortId: string,
  participantId: string,
  sessionNum: number,
  status: AttendanceStatus,
  notes: string | null
): Promise<boolean> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO attendance (participant_id, session_id, status, notes)
     SELECT $1, s.id, $3, $4
     FROM sessions s
     JOIN participants p ON p.id = $1
     JOIN groups      g ON g.id = s.group_id AND g.cohort_id = $5
     WHERE s.group_id = p.group_id AND s.session_num = $2
     ON CONFLICT (participant_id, session_id) DO UPDATE SET
       status = EXCLUDED.status,
       notes  = EXCLUDED.notes
     RETURNING id`,
    [participantId, sessionNum, status, notes, cohortId]
  );
  return rows.length > 0;
}

export interface AttendanceMetrics {
  sessionsEligible: number;
  attended: number;
  partiallyAttended: number;
  unexcused: number;
  excusedBusiness: number;
  excusedPersonal: number;
  consecutiveUnexcused: number;
  attendanceRate: number;
}

/**
 * Computes attendance metrics from raw records.
 *
 * Design decisions captured here:
 * - Partial attendance counts as attended (matches source pre-computed
 *   baseline; callers can override by adjusting weight).
 * - Participants who left or went inactive are evaluated only against
 *   sessions up to their status_changed_at date — remaining sessions
 *   are NOT counted as absences.
 * - consecutiveUnexcused scans from the most recent session backward
 *   to find the current streak.
 */
export function computeAttendanceMetrics(
  records: AttendanceRecord[],
  statusChangedAt: string | null,
  partialWeight: number = 1.0
): AttendanceMetrics {
  const eligible = records.filter(r => {
    if (r.status === 'cancelled') return false;
    if (statusChangedAt) {
      return r.scheduledAt <= statusChangedAt;
    }
    return true;
  });

  let attended = 0;
  let partiallyAttended = 0;
  let unexcused = 0;
  let excusedBusiness = 0;
  let excusedPersonal = 0;

  for (const r of eligible) {
    switch (r.status) {
      case 'attended':           attended++;           break;
      case 'partially_attended': partiallyAttended++;  break;
      case 'unexcused':          unexcused++;           break;
      case 'excused_business':   excusedBusiness++;    break;
      case 'excused_personal':   excusedPersonal++;    break;
    }
  }

  const effectiveAttended = attended + partiallyAttended * partialWeight;
  const sessionsEligible  = eligible.length;
  const attendanceRate    = sessionsEligible === 0
    ? 0
    : effectiveAttended / sessionsEligible;

  // Count consecutive unexcused from the most recent session backward.
  // Cancelled sessions are excluded from `eligible` before this loop,
  // so a cancelled session between two unexcused sessions makes them
  // appear consecutive. This is intentional: if the scheduled session
  // was cancelled the participant had no obligation to attend, so it
  // does not break or reset an unexcused streak.
  const sorted = [...eligible].sort((a, b) =>
    b.sessionNum - a.sessionNum
  );
  let consecutiveUnexcused = 0;
  for (const r of sorted) {
    if (r.status === 'unexcused') consecutiveUnexcused++;
    else break;
  }

  return {
    sessionsEligible,
    attended,
    partiallyAttended,
    unexcused,
    excusedBusiness,
    excusedPersonal,
    consecutiveUnexcused,
    attendanceRate,
  };
}
