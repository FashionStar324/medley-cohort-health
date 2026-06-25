import { Router } from 'express';
import type { Pool } from 'pg';
import type { AttendanceStatus, CohortHealthConfig, CohortSnapshot, GroupSnapshot, ParticipantSnapshot, SatisfactionLevel } from '@medley/shared';
import {
  getCohort,
  getGroupsForCohort,
  getParticipantsForCohort,
  getCoachSurveysForCohort,
  getCohortConfig,
  upsertCohortConfig,
} from '../db/queries/cohort.js';
import { getAttendanceForCohort, computeAttendanceMetrics, upsertAttendanceRecord } from '../db/queries/attendance.js';

const DEFAULT_CONFIG: CohortHealthConfig = {
  attendanceThreshold: 0.75,
  consecutiveUnexcusedLimit: 2,
  partialAttendanceWeight: 1.0,
};

const VALID_STATUSES = new Set<AttendanceStatus>([
  'attended', 'partially_attended', 'excused_business', 'excused_personal', 'unexcused', 'cancelled',
]);

function resolveConfig(row: { attendance_threshold: string; consecutive_unexcused_limit: number; partial_attendance_weight: string } | null): CohortHealthConfig {
  if (!row) return DEFAULT_CONFIG;
  return {
    attendanceThreshold:       Number(row.attendance_threshold),
    consecutiveUnexcusedLimit: row.consecutive_unexcused_limit,
    partialAttendanceWeight:   Number(row.partial_attendance_weight),
  };
}

function flagRisk(
  p: Omit<ParticipantSnapshot, 'atRisk' | 'riskReasons'>,
  config: CohortHealthConfig
): { atRisk: boolean; riskReasons: string[] } {
  if (p.status !== 'active') return { atRisk: false, riskReasons: [] };
  const reasons: string[] = [];
  if (p.attendanceRate < config.attendanceThreshold) {
    reasons.push(`Attendance ${Math.round(p.attendanceRate * 100)}% < ${config.attendanceThreshold * 100}% threshold`);
  }
  if (p.consecutiveUnexcused >= config.consecutiveUnexcusedLimit) {
    reasons.push(`${p.consecutiveUnexcused} consecutive unexcused absences`);
  }
  if (!p.midpointCompleted && !p.endpointCompleted) {
    reasons.push('No surveys completed');
  }
  return { atRisk: reasons.length > 0, riskReasons: reasons };
}

function satisfactionDist(
  participants: ParticipantSnapshot[],
  stage: 'midpoint' | 'endpoint'
): Record<string, number> {
  const dist: Record<string, number> = {};
  for (const p of participants) {
    const val = stage === 'midpoint' ? p.midpointSatisfaction : p.endpointSatisfaction;
    if (val) dist[val] = (dist[val] ?? 0) + 1;
  }
  return dist;
}

export function cohortRouter(pool: Pool): Router {
  const router = Router();

  router.get('/:cohortId/snapshot', async (req, res) => {
    try {
      const { cohortId } = req.params;

      const [cohortRow, groupRows, participantRows, attendanceMap, coachSurveyRows, configRow] =
        await Promise.all([
          getCohort(pool, cohortId),
          getGroupsForCohort(pool, cohortId),
          getParticipantsForCohort(pool, cohortId),
          getAttendanceForCohort(pool, cohortId),
          getCoachSurveysForCohort(pool, cohortId),
          getCohortConfig(pool, cohortId),
        ]);

      if (!cohortRow) {
        res.status(404).json({ error: 'Cohort not found' });
        return;
      }

      const config = resolveConfig(configRow);

      const participantSnapshots = new Map<string, ParticipantSnapshot>();
      for (const p of participantRows) {
        const records = attendanceMap.get(p.id) ?? [];
        const metrics = computeAttendanceMetrics(records, p.status_changed_at, config.partialAttendanceWeight);
        const base = {
          id:                   p.id,
          email:                p.email,
          firstName:            p.first_name,
          lastName:             p.last_name,
          role:                 p.role,
          department:           p.department,
          status:               p.status,
          statusChangedAt:      p.status_changed_at,
          ...metrics,
          attendance:           records,
          midpointCompleted:    p.midpoint_completed,
          endpointCompleted:    p.endpoint_completed,
          midpointSatisfaction: p.midpoint_satisfaction as SatisfactionLevel | null,
          endpointSatisfaction: p.endpoint_satisfaction as SatisfactionLevel | null,
        };
        const { atRisk, riskReasons } = flagRisk(base, config);
        participantSnapshots.set(p.id, { ...base, atRisk, riskReasons });
      }

      const coachSurveysByCoach = new Map<string, typeof coachSurveyRows>();
      for (const cs of coachSurveyRows) {
        const list = coachSurveysByCoach.get(cs.coach_id) ?? [];
        list.push(cs);
        coachSurveysByCoach.set(cs.coach_id, list);
      }

      const groups: GroupSnapshot[] = groupRows.map(g => {
        const members = participantRows
          .filter(p => p.group_id === g.id)
          .map(p => participantSnapshots.get(p.id)!)
          .filter(Boolean);

        const activeMembers = members.filter(p => p.status === 'active');
        const groupAttendanceRate = activeMembers.length === 0
          ? 0
          : activeMembers.reduce((sum, p) => sum + p.attendanceRate, 0) / activeMembers.length;

        const surveys = g.coach_id ? (coachSurveysByCoach.get(g.coach_id) ?? []) : [];
        const coachSurveys = surveys.map(cs => ({
          stage:               cs.stage as 'midpoint' | 'endpoint',
          overallSatisfaction: cs.overall_satisfaction as SatisfactionLevel | null,
          engagementEnergy:    cs.engagement_energy,
          trustSafety:         cs.trust_safety,
          whatsWorking:        cs.whats_working,
          repeatThemes:        cs.repeat_themes,
        }));

        return {
          id:                       g.id,
          name:                     g.name,
          timeslot:                 g.timeslot,
          coachEmail:               g.coach_email,
          coachName:                g.coach_name,
          totalSessions:            cohortRow.total_sessions,
          groupAttendanceRate,
          participants:             members,
          coachSurveys,
          midpointSatisfactionDist: satisfactionDist(members, 'midpoint'),
          endpointSatisfactionDist: satisfactionDist(members, 'endpoint'),
          surveyCompletionRate: {
            midpoint: members.length === 0
              ? 0
              : members.filter(p => p.midpointCompleted).length / members.length,
            endpoint: members.length === 0
              ? 0
              : members.filter(p => p.endpointCompleted).length / members.length,
          },
        };
      });

      const allParticipants = [...participantSnapshots.values()];
      const activeParticipants = allParticipants.filter(p => p.status === 'active');

      const snapshot: CohortSnapshot = {
        id:            cohortRow.id,
        name:          cohortRow.name,
        format:        cohortRow.format,
        totalSessions: cohortRow.total_sessions,
        startedAt:     cohortRow.started_at,
        endedAt:       cohortRow.ended_at,
        groups,
        overallAttendanceRate: activeParticipants.length === 0
          ? 0
          : activeParticipants.reduce((s, p) => s + p.attendanceRate, 0) / activeParticipants.length,
        atRiskCount:             allParticipants.filter(p => p.atRisk).length,
        totalActiveParticipants: activeParticipants.length,
        config,
      };

      res.json(snapshot);
    } catch (err) {
      console.error('GET /snapshot error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  router.get('/:cohortId/config', async (req, res) => {
    try {
      const { cohortId } = req.params;
      const row = await getCohortConfig(pool, cohortId);
      res.json(resolveConfig(row));
    } catch (err) {
      console.error('GET /config error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  router.put('/:cohortId/config', async (req, res) => {
    try {
      const { cohortId } = req.params;
      const { attendanceThreshold, consecutiveUnexcusedLimit, partialAttendanceWeight } = req.body as CohortHealthConfig;

      if (
        typeof attendanceThreshold !== 'number'       || attendanceThreshold < 0       || attendanceThreshold > 1 ||
        typeof consecutiveUnexcusedLimit !== 'number' || consecutiveUnexcusedLimit < 1 ||
        typeof partialAttendanceWeight !== 'number'   || partialAttendanceWeight < 0   || partialAttendanceWeight > 1
      ) {
        res.status(400).json({ error: 'Invalid config values' });
        return;
      }

      const row = await upsertCohortConfig(pool, cohortId, { attendanceThreshold, consecutiveUnexcusedLimit, partialAttendanceWeight });
      res.json(resolveConfig(row));
    } catch (err) {
      console.error('PUT /config error:', err);
      if ((err as { code?: string }).code === '23503') {
        res.status(404).json({ error: 'Cohort not found' });
        return;
      }
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  router.put('/:cohortId/participants/:participantId/sessions/:sessionNum/attendance', async (req, res) => {
    try {
      const { cohortId, participantId, sessionNum } = req.params;
      const { status, notes } = req.body as { status: AttendanceStatus; notes?: string };

      if (!VALID_STATUSES.has(status)) {
        res.status(400).json({ error: `Invalid status: ${status}` });
        return;
      }

      const found = await upsertAttendanceRecord(pool, cohortId, participantId, Number(sessionNum), status, notes ?? null);
      if (!found) {
        res.status(404).json({ error: 'Participant or session not found in this cohort' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('PUT attendance error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}
