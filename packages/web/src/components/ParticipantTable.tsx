import { Fragment, useState } from 'react';
import type { AttendanceStatus, ParticipantSnapshot } from '@medley/shared';
import { AttendanceBar } from './AttendanceBar.js';
import { AtRiskBadge } from './AtRiskBadge.js';
import { SatisfactionBadge } from './SatisfactionBadge.js';
import { useUpdateAttendance } from '../hooks/useUpdateAttendance.js';

const STATUS_LABELS: Record<string, string> = {
  active:       'Active',
  inactive:     'Inactive',
  left_company: 'Left company',
};

const STATUS_STYLES: Record<string, string> = {
  active:       'bg-green-50 text-green-700',
  inactive:     'bg-yellow-50 text-yellow-700',
  left_company: 'bg-gray-100 text-gray-500',
};

const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  attended:           'Attended',
  partially_attended: 'Partial',
  excused_business:   'Excused (business)',
  excused_personal:   'Excused (personal)',
  unexcused:          'Unexcused',
  cancelled:          'Cancelled',
};

const ATTENDANCE_STATUS_STYLES: Record<AttendanceStatus, string> = {
  attended:           'bg-green-100 text-green-800',
  partially_attended: 'bg-blue-100 text-blue-800',
  excused_business:   'bg-yellow-100 text-yellow-800',
  excused_personal:   'bg-yellow-100 text-yellow-700',
  unexcused:          'bg-red-100 text-red-800',
  cancelled:          'bg-gray-100 text-gray-500',
};

interface Props {
  cohortId: string;
  participants: ParticipantSnapshot[];
  attendanceThreshold?: number;
}

export function ParticipantTable({ cohortId, participants, attendanceThreshold }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const { mutate: updateAttendance, isPending } = useUpdateAttendance();

  function toggleExpand(id: string) {
    setExpanded(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function handleStatusChange(participantId: string, sessionNum: number, status: AttendanceStatus) {
    updateAttendance({ cohortId, participantId, sessionNum, status });
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200">
      <table className="min-w-full text-sm">
        <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
          <tr>
            <th className="px-4 py-2 w-8" />
            <th className="px-4 py-2">Participant</th>
            <th className="px-4 py-2">Status</th>
            <th className="px-4 py-2">Attendance</th>
            <th className="px-4 py-2 text-center">Unexcused</th>
            <th className="px-4 py-2 text-center">Consec.</th>
            <th className="px-4 py-2">Midpoint</th>
            <th className="px-4 py-2">Endpoint</th>
            <th className="px-4 py-2">Risk</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {participants.map(p => (
            <Fragment key={p.id}>
              <tr className={p.atRisk ? 'bg-red-50' : 'hover:bg-gray-50'}>
                <td className="px-2 py-2 text-center">
                  <button
                    onClick={() => toggleExpand(p.id)}
                    className="text-gray-400 hover:text-gray-600 text-xs"
                    title="Edit attendance"
                  >
                    {expanded.has(p.id) ? '▼' : '▶'}
                  </button>
                </td>
                <td className="px-4 py-2 font-medium text-gray-900">
                  {p.firstName} {p.lastName}
                  <div className="text-xs text-gray-400">{p.role ?? '—'}</div>
                </td>
                <td className="px-4 py-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[p.status] ?? ''}`}>
                    {STATUS_LABELS[p.status] ?? p.status}
                  </span>
                </td>
                <td className="px-4 py-2">
                  <AttendanceBar rate={p.attendanceRate} threshold={attendanceThreshold} />
                  <div className="text-xs text-gray-400">
                    {p.attended + p.partiallyAttended}/{p.sessionsEligible} sessions
                  </div>
                </td>
                <td className="px-4 py-2 text-center tabular-nums">{p.unexcused}</td>
                <td className="px-4 py-2 text-center tabular-nums">
                  {p.consecutiveUnexcused > 0
                    ? <span className="font-semibold text-red-600">{p.consecutiveUnexcused}</span>
                    : <span className="text-gray-400">0</span>}
                </td>
                <td className="px-4 py-2">
                  <SatisfactionBadge value={p.midpointSatisfaction} />
                </td>
                <td className="px-4 py-2">
                  <SatisfactionBadge value={p.endpointSatisfaction} />
                </td>
                <td className="px-4 py-2">
                  <AtRiskBadge reasons={p.riskReasons} />
                </td>
              </tr>

              {expanded.has(p.id) && (
                <tr className="bg-gray-50">
                  <td />
                  <td colSpan={8} className="px-4 py-3">
                    <div className="text-xs text-gray-500 font-medium mb-2">Session attendance</div>
                    <div className="flex flex-wrap gap-2">
                      {p.attendance.map(rec => (
                        <div key={rec.sessionNum} className="flex flex-col items-center gap-1">
                          <span className="text-xs text-gray-400">S{rec.sessionNum}</span>
                          <select
                            value={rec.status}
                            disabled={isPending}
                            onChange={e => handleStatusChange(p.id, rec.sessionNum, e.target.value as AttendanceStatus)}
                            className={`rounded border border-gray-200 px-1.5 py-0.5 text-xs font-medium cursor-pointer disabled:opacity-50 ${ATTENDANCE_STATUS_STYLES[rec.status]}`}
                          >
                            {(Object.keys(ATTENDANCE_STATUS_LABELS) as AttendanceStatus[]).map(s => (
                              <option key={s} value={s}>{ATTENDANCE_STATUS_LABELS[s]}</option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
