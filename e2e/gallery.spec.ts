import { expect, test } from '@playwright/test';

test('gallery draws every note in range on staff and fretboard', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/#/dev/gallery');
  // 4-string in E, 20 frets: E1 (28) to the 20th fret of G (63) = 36 notes.
  const cards = page.locator('section.note');
  await expect(cards).toHaveCount(36);
  await expect(cards.first().locator('.staff svg')).toBeVisible();
  // Every card has a staff with one notehead and a fretboard with its positions.
  await expect(page.locator('section.note .staff svg')).toHaveCount(36);
  await expect(page.locator('[data-midi="40"] .mark')).toHaveCount(3); // E2: D2, A7, E12
  await page.getByRole('combobox').first().selectOption('standard5');
  await expect(cards).toHaveCount(41); // B0 (23) to 63
  expect(errors).toEqual([]);
});
