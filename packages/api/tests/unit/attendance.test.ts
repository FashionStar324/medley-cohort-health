import { describe, it, expect } from 'vitest';
import { computeAttendanceMetrics } from '../../src/db/queries/attendance.js';
import type { AttendanceRecord } from '@medley/shared';

function rec(sessionNum: number, status: AttendanceRecord['status'], scheduledAt = `2026-01-${String(sessionNum).padStart(2, '0')}`): AttendanceRecord {
  return { sessionNum, scheduledAt, status };
}

describe('computeAttendanceMetrics', () => {
  it('counts attended sessions correctly', () => {
    const records = [
      rec(1, 'attended'),
      rec(2, 'attended'),
      rec(3, 'excused_business'),
      rec(4, 'attended'),
    ];
    const m = computeAttendanceMetrics(records, null);
    expect(m.attended).toBe(3);
    expect(m.excusedBusiness).toBe(1);
    expect(m.sessionsEligible).toBe(4);
    expect(m.attendanceRate).toBeCloseTo(3 / 4);
  });

  it('treats partial attendance as full by default', () => {
    const records = [
      rec(1, 'attended'),
      rec(2, 'partially_attended'),
      rec(3, 'unexcused'),
    ];
    const m = computeAttendanceMetrics(records, null);
    // 1 attended + 1 partial * 1.0 weight = 2 / 3
    expect(m.attendanceRate).toBeCloseTo(2 / 3);
    expect(m.partiallyAttended).toBe(1);
  });

  it('respects partialWeight = 0.5', () => {
    const records = [
      rec(1, 'attended'),
      rec(2, 'partially_attended'),
    ];
    const m = computeAttendanceMetrics(records, null, 0.5);
    // 1 + 0.5 * 1 = 1.5 / 2
    expect(m.attendanceRate).toBeCloseTo(1.5 / 2);
  });

  it('excludes sessions after status_changed_at for left_company participants', () => {
    // participant9: attended session 1, unexcused session 2, left after session 2.
    // Sessions 3-8 should NOT be counted.
    const records = [
      rec(1, 'attended',  '2025-09-30'),
      rec(2, 'unexcused', '2025-10-21'),
    ];
    const m = computeAttendanceMetrics(records, '2025-10-21');
    expect(m.sessionsEligible).toBe(2);
    expect(m.attended).toBe(1);
    expect(m.attendanceRate).toBeCloseTo(1 / 2);
  });

  it('returns rate 0 when no eligible sessions', () => {
    const m = computeAttendanceMetrics([], null);
    expect(m.attendanceRate).toBe(0);
    expect(m.sessionsEligible).toBe(0);
  });

  it('counts consecutive unexcused from most recent session', () => {
    // participant11: sessions 4, 5, 6, 7 all unexcused (4 consecutive at end)
    const records = [
      rec(1, 'attended'),
      rec(2, 'excused_business'),
      rec(3, 'attended'),
      rec(4, 'unexcused'),
      rec(5, 'unexcused'),
      rec(6, 'unexcused'),
      rec(7, 'unexcused'),
    ];
    const m = computeAttendanceMetrics(records, null);
    expect(m.consecutiveUnexcused).toBe(4);
  });

  it('resets consecutive streak when there is an attended session after absences', () => {
    const records = [
      rec(1, 'unexcused'),
      rec(2, 'unexcused'),
      rec(3, 'attended'), // breaks the streak
    ];
    const m = computeAttendanceMetrics(records, null);
    expect(m.consecutiveUnexcused).toBe(0);
  });

  it('handles all-attended records', () => {
    const records = Array.from({ length: 8 }, (_, i) => rec(i + 1, 'attended'));
    const m = computeAttendanceMetrics(records, null);
    expect(m.attendanceRate).toBe(1);
    expect(m.consecutiveUnexcused).toBe(0);
  });

  it('handles status_changed_at that falls before all sessions (no eligible records)', () => {
    const records = [
      rec(1, 'attended', '2026-02-01'),
    ];
    const m = computeAttendanceMetrics(records, '2025-01-01');
    expect(m.sessionsEligible).toBe(0);
    expect(m.attendanceRate).toBe(0);
  });

  it('counts excused_personal separately from excused_business', () => {
    const records = [
      rec(1, 'excused_personal'),
      rec(2, 'excused_business'),
      rec(3, 'excused_personal'),
    ];
    const m = computeAttendanceMetrics(records, null);
    expect(m.excusedPersonal).toBe(2);
    expect(m.excusedBusiness).toBe(1);
    expect(m.unexcused).toBe(0);
  });
});
