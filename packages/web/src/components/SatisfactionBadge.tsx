import type { SatisfactionLevel } from '@medley/shared';

const colours: Record<string, string> = {
  'Very satisfied':    'bg-green-100 text-green-800',
  'Satisfied':         'bg-teal-100 text-teal-800',
  'Neutral':           'bg-gray-100 text-gray-700',
  'Dissatisfied':      'bg-orange-100 text-orange-700',
  'Very dissatisfied': 'bg-red-100 text-red-700',
};

interface Props {
  value: SatisfactionLevel | null;
}

export function SatisfactionBadge({ value }: Props) {
  if (!value) return <span className="text-gray-400 text-xs">—</span>;
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${colours[value] ?? 'bg-gray-100 text-gray-700'}`}>
      {value}
    </span>
  );
}
