import { expect, test } from '@playwright/test';

test('home loads and links to the input check', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Learn the fretboard, then the bass clef' }),
  ).toBeVisible();
  await page.getByRole('link', { name: /input/i }).first().click();
  await expect(page.getByRole('heading', { name: 'Input check' })).toBeVisible();
});

test('fake microphone playing A1 plucks produces A1 note events', async ({ page }) => {
  await page.goto('/#/check');
  await page.getByRole('button', { name: 'Start listening' }).click();
  await expect(page.getByRole('button', { name: 'Stop listening' })).toBeVisible({
    timeout: 10_000,
  });
  await page.getByText('Note events').click();
  const log = page.locator('ol.log li strong');
  await expect(log.first()).toHaveText('A1', { timeout: 10_000 });
  // Several plucks later: every event should still be A1.
  await expect(log).toHaveCount(3, { timeout: 10_000 });
  for (const t of await log.allTextContents()) expect(t).toBe('A1');
});
