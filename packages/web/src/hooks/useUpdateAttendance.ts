import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AttendanceStatus } from '@medley/shared';

interface Args {
  cohortId: string;
  participantId: string;
  sessionNum: number;
  status: AttendanceStatus;
  notes?: string;
}

export function useUpdateAttendance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ cohortId, participantId, sessionNum, status, notes }: Args) => {
      const res = await fetch(
        `/cohorts/${cohortId}/participants/${participantId}/sessions/${sessionNum}/attendance`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status, notes }),
        }
      );
      if (!res.ok) throw new Error('Failed to update attendance');
    },
    onSuccess: (_data, { cohortId }) => {
      queryClient.invalidateQueries({ queryKey: ['cohort-snapshot', cohortId] });
    },
  });
}
