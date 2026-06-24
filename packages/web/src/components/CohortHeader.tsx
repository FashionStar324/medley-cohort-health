import type { CohortSnapshot } from '@medley/shared';
import { AttendanceBar } from './AttendanceBar.js';

interface Props {
  cohort: CohortSnapshot;
}

export function CohortHeader({ cohort }: Props) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-6 py-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">{cohort.name}</h1>
          <div className="mt-1 text-sm text-gray-500 space-x-3">
            <span className="capitalize">{cohort.format.replace('_', ' ')}</span>
            <span>·</span>
            <span>{cohort.totalSessions} sessions</span>
            {cohort.startedAt && cohort.endedAt && (
              <>
                <span>·</span>
                <span>
                  {new Date(cohort.startedAt).toLocaleDateString()} –{' '}
                  {new Date(cohort.endedAt).toLocaleDateString()}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex gap-8">
          <Stat label="Active participants" value={cohort.totalActiveParticipants} />
          <Stat label="At-risk participants" value={cohort.atRiskCount} highlight={cohort.atRiskCount > 0} />
          <div>
            <div className="text-xs font-medium uppercase tracking-wide text-gray-500 mb-1">
              Cohort attendance
            </div>
            <AttendanceBar rate={cohort.overallAttendanceRate} />
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, highlight = false }: { label: string; value: number; highlight?: boolean }) {
  const testId = `stat-${label.toLowerCase().replace(/\s+/g, '-')}`;
  return (
    <div>
      <div className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</div>
      <div data-testid={testId} className={`mt-1 text-2xl font-bold ${highlight ? 'text-red-600' : 'text-gray-900'}`}>
        {value}
      </div>
    </div>
  );
}
