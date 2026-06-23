import type { ParticipantSnapshot } from '@medley/shared';
import { AttendanceBar } from './AttendanceBar.js';
import { AtRiskBadge } from './AtRiskBadge.js';
import { SatisfactionBadge } from './SatisfactionBadge.js';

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

interface Props {
  participants: ParticipantSnapshot[];
}

export function ParticipantTable({ participants }: Props) {
  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200">
      <table className="min-w-full text-sm">
        <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
          <tr>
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
            <tr key={p.id} className={p.atRisk ? 'bg-red-50' : 'hover:bg-gray-50'}>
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
                <AttendanceBar rate={p.attendanceRate} />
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
          ))}
        </tbody>
      </table>
    </div>
  );
}
