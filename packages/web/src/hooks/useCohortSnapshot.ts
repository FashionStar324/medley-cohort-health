import { useQuery } from '@tanstack/react-query';
import type { CohortSnapshot } from '@medley/shared';

async function fetchSnapshot(cohortId: string): Promise<CohortSnapshot> {
  const res = await fetch(`/cohorts/${cohortId}/snapshot`);
  if (!res.ok) throw new Error(`Failed to fetch snapshot: ${res.status}`);
  return res.json() as Promise<CohortSnapshot>;
}

export function useCohortSnapshot(cohortId: string) {
  return useQuery({
    queryKey: ['cohort-snapshot', cohortId],
    queryFn: () => fetchSnapshot(cohortId),
  });
}
