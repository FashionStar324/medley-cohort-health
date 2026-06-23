import type { GroupSnapshot } from '@medley/shared';

const SAT_ORDER = ['Very satisfied', 'Satisfied', 'Neutral', 'Dissatisfied', 'Very dissatisfied'];
const SAT_COLOURS: Record<string, string> = {
  'Very satisfied':    'bg-green-500',
  'Satisfied':         'bg-teal-400',
  'Neutral':           'bg-gray-300',
  'Dissatisfied':      'bg-orange-400',
  'Very dissatisfied': 'bg-red-500',
};

interface DistBarProps {
  dist: Record<string, number>;
  label: string;
  completionRate: number;
}

function DistBar({ dist, label, completionRate }: DistBarProps) {
  const total = Object.values(dist).reduce((s, v) => s + v, 0);
  return (
    <div>
      <div className="flex justify-between text-xs text-gray-500 mb-1">
        <span className="font-medium text-gray-700">{label}</span>
        <span>{Math.round(completionRate * 100)}% completed</span>
      </div>
      {total === 0 ? (
        <div className="text-xs text-gray-400 italic">No responses</div>
      ) : (
        <div className="flex h-3 w-full overflow-hidden rounded-full gap-px">
          {SAT_ORDER.map(level => {
            const count = dist[level] ?? 0;
            if (count === 0) return null;
            const pct = (count / total) * 100;
            return (
              <div
                key={level}
                className={`${SAT_COLOURS[level]} first:rounded-l-full last:rounded-r-full`}
                style={{ width: `${pct}%` }}
                title={`${level}: ${count}`}
              />
            );
          })}
        </div>
      )}
      <div className="flex flex-wrap gap-2 mt-1">
        {SAT_ORDER.filter(l => dist[l]).map(l => (
          <span key={l} className="text-xs text-gray-500">
            <span className={`inline-block w-2 h-2 rounded-full mr-0.5 ${SAT_COLOURS[l]}`} />
            {l}: {dist[l]}
          </span>
        ))}
      </div>
    </div>
  );
}

interface Props {
  group: GroupSnapshot;
}

export function SurveySnapshot({ group }: Props) {
  return (
    <div className="space-y-3">
      <DistBar
        label="Midpoint satisfaction"
        dist={group.midpointSatisfactionDist}
        completionRate={group.surveyCompletionRate.midpoint}
      />
      <DistBar
        label="Endpoint satisfaction"
        dist={group.endpointSatisfactionDist}
        completionRate={group.surveyCompletionRate.endpoint}
      />
      {group.coachSurveys.length > 0 && (
        <div className="text-xs text-gray-500 space-y-1">
          {group.coachSurveys.map((cs, i) => (
            <div key={i}>
              <span className="font-medium capitalize">{cs.stage} — coach:</span>{' '}
              {cs.overallSatisfaction ?? '—'}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
