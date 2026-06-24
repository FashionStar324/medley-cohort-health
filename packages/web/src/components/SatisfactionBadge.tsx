import type { SatisfactionLevel } from '@medley/shared';
import { SAT_BADGE_COLOURS } from '../lib/satisfaction';

interface Props {
  value: SatisfactionLevel | null;
}

export function SatisfactionBadge({ value }: Props) {
  if (!value) return <span className="text-gray-400 text-xs">—</span>;
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${SAT_BADGE_COLOURS[value] ?? 'bg-gray-100 text-gray-700'}`}>
      {value}
    </span>
  );
}
