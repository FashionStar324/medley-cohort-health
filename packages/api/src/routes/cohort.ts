import { Router } from 'express';
import type { Pool } from 'pg';
import type { CohortSnapshot, GroupSnapshot, ParticipantSnapshot, SatisfactionLevel } from '@medley/shared';
import {
  getCohort,
  getGroupsForCohort,
  getParticipantsForCohort,
  getCoachSurveysForCohort,
} from '../db/queries/cohort.js';
import { getAttendanceForCohort, computeAttendanceMetrics } from '../db/queries/attendance.js';

// At-risk thresholds — product decisions captured here so they're easy to find and change
const RISK_ATTENDANCE_THRESHOLD = 0.75;  // below this rate → at risk
const RISK_CONSECUTIVE_UNEXCUSED = 2;    // 2+ consecutive unexcused → at risk

function flagRisk(p: Omit<ParticipantSnapshot, 'atRisk' | 'riskReasons'>): {
  atRisk: boolean;
  riskReasons: string[];
} {
  if (p.status !== 'active') {
    return { atRisk: false, riskReasons: [] };
  }
  const reasons: string[] = [];
  if (p.attendanceRate < RISK_ATTENDANCE_THRESHOLD) {
    reasons.push(`Attendance ${Math.round(p.attendanceRate * 100)}% < ${RISK_ATTENDANCE_THRESHOLD * 100}% threshold`);
  }
  if (p.consecutiveUnexcused >= RISK_CONSECUTIVE_UNEXCUSED) {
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
    const { cohortId } = req.params;

    const [cohortRow, groupRows, participantRows, attendanceMap, coachSurveyRows] =
      await Promise.all([
        getCohort(pool, cohortId),
        getGroupsForCohort(pool, cohortId),
        getParticipantsForCohort(pool, cohortId),
        getAttendanceForCohort(pool, cohortId),
        getCoachSurveysForCohort(pool, cohortId),
      ]);

    if (!cohortRow) {
      res.status(404).json({ error: 'Cohort not found' });
      return;
    }

    // Build participant snapshots
    const participantSnapshots = new Map<string, ParticipantSnapshot>();
    for (const p of participantRows) {
      const records = attendanceMap.get(p.id) ?? [];
      const metrics = computeAttendanceMetrics(records, p.status_changed_at);
      const base = {
        id:                  p.id,
        email:               p.email,
        firstName:           p.first_name,
        lastName:            p.last_name,
        role:                p.role,
        department:          p.department,
        status:              p.status,
        statusChangedAt:     p.status_changed_at,
        ...metrics,
        attendance:          records,
        midpointCompleted:   p.midpoint_completed,
        endpointCompleted:   p.endpoint_completed,
        midpointSatisfaction: p.midpoint_satisfaction as SatisfactionLevel | null,
        endpointSatisfaction: p.endpoint_satisfaction as SatisfactionLevel | null,
      };
      const { atRisk, riskReasons } = flagRisk(base);
      participantSnapshots.set(p.id, { ...base, atRisk, riskReasons });
    }

    // Group coach surveys by coach_id
    const coachSurveysByCoach = new Map<string, typeof coachSurveyRows>();
    for (const cs of coachSurveyRows) {
      const list = coachSurveysByCoach.get(cs.coach_id) ?? [];
      list.push(cs);
      coachSurveysByCoach.set(cs.coach_id, list);
    }

    // Build group snapshots
    const groups: GroupSnapshot[] = groupRows.map(g => {
      const members = participantRows
        .filter(p => p.group_id === g.id)
        .map(p => participantSnapshots.get(p.id)!)
        .filter(Boolean);

      // Group attendance rate: active participants only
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

      const activeAndLeft = members.filter(p => p.status !== 'left_company' || p.midpointCompleted || p.endpointCompleted);
      const midpointEligible = members.filter(p => p.status === 'active' || p.midpointCompleted);
      const endpointEligible = members.filter(p => p.status === 'active' || p.endpointCompleted);

      return {
        id:                      g.id,
        name:                    g.name,
        timeslot:                g.timeslot,
        coachEmail:              g.coach_email,
        coachName:               g.coach_name,
        totalSessions:           cohortRow.total_sessions,
        groupAttendanceRate,
        participants:            members,
        coachSurveys,
        midpointSatisfactionDist: satisfactionDist(members, 'midpoint'),
        endpointSatisfactionDist: satisfactionDist(members, 'endpoint'),
        surveyCompletionRate: {
          midpoint: midpointEligible.length === 0
            ? 0
            : members.filter(p => p.midpointCompleted).length / midpointEligible.length,
          endpoint: endpointEligible.length === 0
            ? 0
            : members.filter(p => p.endpointCompleted).length / endpointEligible.length,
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
      atRiskCount:              allParticipants.filter(p => p.atRisk).length,
      totalActiveParticipants:  activeParticipants.length,
    };

    res.json(snapshot);
  });

  return router;
}
