import { useEffect, useState } from 'react';
import type { CohortHealthConfig } from '@medley/shared';
import { useUpdateConfig } from '../hooks/useUpdateConfig.js';

interface Props {
  cohortId: string;
  config: CohortHealthConfig;
}

export function ConfigPanel({ cohortId, config }: Props) {
  const [open, setOpen] = useState(false);
  const [local, setLocal] = useState(config);
  const [saveError, setSaveError] = useState<string | null>(null);
  const { mutate, isPending } = useUpdateConfig(cohortId);

  // Only sync from server when the panel is closed — avoids clobbering in-progress edits
  useEffect(() => { if (!open) setLocal(config); }, [config, open]);

  function handleSave() {
    setSaveError(null);
    mutate(local, {
      onSuccess: () => setOpen(false),
      onError: () => setSaveError('Failed to save. Check that all values are valid.'),
    });
  }

  return (
    <div>
      <button
        onClick={() => setOpen(v => !v)}
        className="text-xs text-gray-500 hover:text-gray-700 flex items-center gap-1"
      >
        <span>⚙</span>
        <span>Configure thresholds</span>
      </button>

      {open && (
        <div className="mt-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm space-y-4 max-w-sm">
          <h3 className="text-sm font-semibold text-gray-800">At-risk thresholds</h3>

          <label className="block">
            <span className="text-xs text-gray-600">
              Attendance threshold — {Math.round(local.attendanceThreshold * 100)}%
            </span>
            <input
              type="range" min={0} max={100} step={5}
              value={Math.round(local.attendanceThreshold * 100)}
              onChange={e => setLocal(l => ({ ...l, attendanceThreshold: Number(e.target.value) / 100 }))}
              className="mt-1 w-full accent-indigo-600"
            />
          </label>

          <label className="block">
            <span className="text-xs text-gray-600">
              Consecutive unexcused limit
            </span>
            <input
              type="number" min={1} max={10}
              value={local.consecutiveUnexcusedLimit}
              onChange={e => setLocal(l => ({ ...l, consecutiveUnexcusedLimit: Number(e.target.value) }))}
              className="mt-1 w-20 rounded border border-gray-300 px-2 py-1 text-sm"
            />
          </label>

          <label className="block">
            <span className="text-xs text-gray-600">
              Partial attendance weight — {local.partialAttendanceWeight.toFixed(2)}
            </span>
            <input
              type="range" min={0} max={100} step={25}
              value={Math.round(local.partialAttendanceWeight * 100)}
              onChange={e => setLocal(l => ({ ...l, partialAttendanceWeight: Number(e.target.value) / 100 }))}
              className="mt-1 w-full accent-indigo-600"
            />
            <span className="text-xs text-gray-400">0 = not counted, 1 = fully counted</span>
          </label>

          {saveError && (
            <p className="text-xs text-red-600">{saveError}</p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              onClick={handleSave}
              disabled={isPending}
              className="rounded bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {isPending ? 'Saving…' : 'Save'}
            </button>
            <button
              onClick={() => { setLocal(config); setOpen(false); }}
              className="rounded border border-gray-200 px-3 py-1.5 text-xs text-gray-600 hover:bg-gray-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
