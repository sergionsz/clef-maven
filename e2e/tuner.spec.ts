import { expect, test } from './helpers';

test('tuner reads the fake A1 plucks as the A string, in tune', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Tuner' }).first().click();
  await expect(page.getByRole('heading', { name: 'Tuner' })).toBeVisible();
  await page.getByRole('button', { name: 'Start listening' }).click();

  const note = page.locator('.note');
  await expect(note).toHaveAttribute('data-note', 'A1', { timeout: 10_000 });
  await expect(note).toHaveAttribute('data-string', '1');
  await expect(page.locator('.string[aria-current="true"]')).toHaveText('A1');
  const cents = Number(await page.locator('.cents').getAttribute('data-cents'));
  expect(Math.abs(cents)).toBeLessThanOrEqual(3);
  await expect(page.getByRole('status')).toHaveText('In tune');
});
