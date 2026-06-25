import { RISK_ATTENDANCE_THRESHOLD } from '../lib/constants';

interface Props {
  rate: number;
  threshold?: number;
}

export function AttendanceBar({ rate, threshold = RISK_ATTENDANCE_THRESHOLD }: Props) {
  const pct = Math.round(rate * 100);
  const threshold_pct = Math.round(threshold * 100);
  const colour =
    pct >= 90            ? 'bg-green-500' :
    pct >= threshold_pct ? 'bg-yellow-400' :
                           'bg-red-500';
  return (
    <div className="flex items-center gap-2">
      <div className="w-24 h-2 rounded-full bg-gray-200 overflow-hidden">
        <div className={`h-full rounded-full ${colour}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs tabular-nums text-gray-600">{pct}%</span>
    </div>
  );
}
