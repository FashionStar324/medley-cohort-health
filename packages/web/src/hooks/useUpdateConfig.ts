import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { CohortHealthConfig } from '@medley/shared';

export function useUpdateConfig(cohortId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (config: CohortHealthConfig) => {
      const res = await fetch(`/cohorts/${cohortId}/config`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      if (!res.ok) throw new Error('Failed to update config');
      return res.json() as Promise<CohortHealthConfig>;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cohort-snapshot', cohortId] });
    },
  });
}
