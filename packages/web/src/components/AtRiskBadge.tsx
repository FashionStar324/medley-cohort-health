interface Props {
  reasons: string[];
}

export function AtRiskBadge({ reasons }: Props) {
  if (reasons.length === 0) return null;
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700"
      title={reasons.join(' · ')}
    >
      ⚠ At risk
    </span>
  );
}
