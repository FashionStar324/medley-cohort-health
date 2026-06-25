import { useState } from 'react';
import type { GroupSnapshot } from '@medley/shared';
import { AttendanceBar } from './AttendanceBar.js';
import { ParticipantTable } from './ParticipantTable.js';
import { SurveySnapshot } from './SurveySnapshot.js';

interface Props {
  cohortId: string;
  group: GroupSnapshot;
  attendanceThreshold?: number;
}

export function GroupCard({ cohortId, group, attendanceThreshold }: Props) {
  const [open, setOpen] = useState(true);
  const atRiskCount = group.participants.filter(p => p.atRisk).length;

  return (
    <div className="rounded-xl border border-gray-200 bg-white shadow-sm">
      <button
        className="w-full flex items-center justify-between px-5 py-4 text-left"
        onClick={() => setOpen(v => !v)}
      >
        <div className="flex items-center gap-4">
          <span className="font-semibold text-gray-900 text-base">{group.name}</span>
          {group.timeslot && (
            <span className="text-xs text-gray-400">{group.timeslot}</span>
          )}
          {group.coachName && (
            <span className="text-xs text-gray-500">Coach: {group.coachName}</span>
          )}
        </div>
        <div className="flex items-center gap-4">
          {atRiskCount > 0 && (
            <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-700">
              {atRiskCount} at risk
            </span>
          )}
          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-500">Group attendance</span>
            <AttendanceBar rate={group.groupAttendanceRate} threshold={attendanceThreshold} />
          </div>
          <span className="text-gray-400">{open ? '▲' : '▼'}</span>
        </div>
      </button>

      {open && (
        <div className="px-5 pb-5 space-y-5">
          <SurveySnapshot group={group} />
          <ParticipantTable cohortId={cohortId} participants={group.participants} attendanceThreshold={attendanceThreshold} />
        </div>
      )}
    </div>
  );
}
