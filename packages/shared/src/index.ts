export type AttendanceStatus =
  | 'attended'
  | 'partially_attended'
  | 'excused_business'
  | 'excused_personal'
  | 'unexcused'
  | 'cancelled';

export type ParticipantStatus = 'active' | 'inactive' | 'left_company';

export type SatisfactionLevel =
  | 'Very satisfied'
  | 'Satisfied'
  | 'Neutral'
  | 'Dissatisfied'
  | 'Very dissatisfied';

export interface AttendanceRecord {
  sessionNum: number;
  scheduledAt: string;
  status: AttendanceStatus;
}

export interface ParticipantSnapshot {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string | null;
  department: string | null;
  status: ParticipantStatus;
  statusChangedAt: string | null;
  // Attendance computed from raw records (not pre-computed columns)
  // Denominator = sessions up to status_changed_at for left/inactive, else all sessions
  attendanceRate: number;
  sessionsEligible: number;
  attended: number;
  partiallyAttended: number;
  unexcused: number;
  excusedBusiness: number;
  excusedPersonal: number;
  consecutiveUnexcused: number;
  attendance: AttendanceRecord[];
  // Survey completion
  midpointCompleted: boolean;
  endpointCompleted: boolean;
  midpointSatisfaction: SatisfactionLevel | null;
  endpointSatisfaction: SatisfactionLevel | null;
  // Risk flags
  atRisk: boolean;
  riskReasons: string[];
}

export interface CoachSurveySnapshot {
  stage: 'midpoint' | 'endpoint';
  overallSatisfaction: SatisfactionLevel | null;
  engagementEnergy: string | null;
  trustSafety: string | null;
  whatsWorking: string | null;
  repeatThemes: string | null;
}

export interface GroupSnapshot {
  id: string;
  name: string;
  timeslot: string | null;
  coachEmail: string | null;
  coachName: string | null;
  totalSessions: number;
  // Group-level attendance rate (active participants only, excluding left/inactive by their cutoff)
  groupAttendanceRate: number;
  participants: ParticipantSnapshot[];
  coachSurveys: CoachSurveySnapshot[];
  // Aggregate survey sentiment
  midpointSatisfactionDist: Record<string, number>;
  endpointSatisfactionDist: Record<string, number>;
  surveyCompletionRate: { midpoint: number; endpoint: number };
}

export interface CohortHealthConfig {
  attendanceThreshold: number;
  consecutiveUnexcusedLimit: number;
  partialAttendanceWeight: number;
}

export interface CohortSnapshot {
  id: string;
  name: string;
  format: 'coach_led' | 'peer_led';
  totalSessions: number;
  startedAt: string | null;
  endedAt: string | null;
  groups: GroupSnapshot[];
  // Cohort-level rollup
  overallAttendanceRate: number;
  atRiskCount: number;
  totalActiveParticipants: number;
  config: CohortHealthConfig;
}
