import { useCohortSnapshot } from './hooks/useCohortSnapshot.js';
import { CohortHeader } from './components/CohortHeader.js';
import { GroupCard } from './components/GroupCard.js';
import { ConfigPanel } from './components/ConfigPanel.js';

// In a real app this would come from a URL param or a cohort selector
const COHORT_ID = 'a0000000-0000-0000-0000-000000000001';

export default function App() {
  const { data, isLoading, error } = useCohortSnapshot(COHORT_ID);

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center text-gray-500">
        Loading cohort snapshot…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex h-screen items-center justify-center text-red-500">
        Failed to load snapshot. Is the API running?
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <CohortHeader cohort={data} />
        <ConfigPanel cohortId={COHORT_ID} config={data.config} />
        {data.groups.map(g => (
          <GroupCard key={g.id} cohortId={COHORT_ID} group={g} attendanceThreshold={data.config.attendanceThreshold} />
        ))}
      </div>
    </div>
  );
}
