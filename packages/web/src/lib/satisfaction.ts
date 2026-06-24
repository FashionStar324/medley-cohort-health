export const SAT_ORDER = [
  'Very satisfied',
  'Satisfied',
  'Neutral',
  'Dissatisfied',
  'Very dissatisfied',
] as const;

// Solid colours for stacked distribution bars
export const SAT_BAR_COLOURS: Record<string, string> = {
  'Very satisfied':    'bg-green-500',
  'Satisfied':         'bg-teal-400',
  'Neutral':           'bg-gray-300',
  'Dissatisfied':      'bg-orange-400',
  'Very dissatisfied': 'bg-red-500',
};

// Light badge colours for inline satisfaction labels
export const SAT_BADGE_COLOURS: Record<string, string> = {
  'Very satisfied':    'bg-green-100 text-green-800',
  'Satisfied':         'bg-teal-100 text-teal-800',
  'Neutral':           'bg-gray-100 text-gray-700',
  'Dissatisfied':      'bg-orange-100 text-orange-700',
  'Very dissatisfied': 'bg-red-100 text-red-700',
};
