import { test, expect } from '@playwright/test';

// Expected values derived from db/seed.sql — update if seed data changes.
//
// Active participants: 22 total - 1 left_company (p9) - 1 inactive (p11) = 20
//
// At-risk (active only, threshold attendance < 75% OR ≥2 consecutive unexcused):
//   p1  Client25-02  attendance 75% but zero surveys at all → AT RISK
//   p10 Client25-02  attendance 50%  (4/8 effective)         → AT RISK
//   p12 Client25-02  attendance 63%  (5/8 attended)          → AT RISK
//   Total = 3
//
// Group breakdown:
//   Client25-01: 0 at-risk
//   Client25-02: 3 at-risk  (p1, p10, p12)
//   Client25-03: 0 at-risk

test.describe('Cohort Health Snapshot — golden path', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Client25' })).toBeVisible({ timeout: 10_000 });
  });

  test('cohort header shows correct aggregate stats', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Client25' })).toBeVisible();
    await expect(page.getByTestId('stat-active-participants')).toHaveText('20');
    await expect(page.getByTestId('stat-at-risk-participants')).toHaveText('3');
  });

  test('all three group cards are rendered', async ({ page }) => {
    await expect(page.getByText('Client25-01')).toBeVisible();
    await expect(page.getByText('Client25-02')).toBeVisible();
    await expect(page.getByText('Client25-03')).toBeVisible();
  });

  test('group-level at-risk badges show correct counts', async ({ page }) => {
    // Client25-01: 0 at-risk — badge should not appear at all
    await expect(page.locator('button', { hasText: 'Client25-01' })).not.toContainText('at risk');
    // Client25-02: 3 at-risk (p1 no surveys, p10 low attendance, p12 low attendance)
    await expect(page.locator('button', { hasText: 'Client25-02' })).toContainText('3 at risk');
    // Client25-03: 0 at-risk — badge should not appear
    await expect(page.locator('button', { hasText: 'Client25-03' })).not.toContainText('at risk');
  });

  test('at-risk participants have the risk badge in their table row', async ({ page }) => {
    // Groups start expanded — all participant rows are immediately visible.
    const riskBadges = page.getByText('⚠ At risk');
    await expect(riskBadges).toHaveCount(3);
  });

  test('non-active participants show correct status labels', async ({ page }) => {
    // p9 (Client25-01) left the company after session 2
    await expect(page.getByText('Left company')).toBeVisible();
    // p11 (Client25-02) went inactive after session 7
    await expect(page.getByText('Inactive')).toBeVisible();
  });

  test('left-company and inactive participants show correct capped attendance', async ({ page }) => {
    // p9: 1 attended / 2 eligible sessions (cutoff at status_changed_at 2025-10-21) = 50%
    const p9Row = page.locator('tr', { hasText: 'FirstName9 LastName9' });
    await expect(p9Row).toContainText('50%');
    await expect(p9Row).toContainText('1/2 sessions');

    // p11: 2 attended / 7 eligible sessions (cutoff at 2026-02-04) ≈ 29%
    const p11Row = page.locator('tr', { hasText: 'FirstName11 LastName11' });
    await expect(p11Row).toContainText('29%');
    await expect(p11Row).toContainText('2/7 sessions');
  });
});
