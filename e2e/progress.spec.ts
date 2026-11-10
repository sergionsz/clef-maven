import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { playSession } from './helpers';

test('stats survive a reload, show on Progress, and round-trip through export/import', async ({
  page,
}, info) => {
  test.setTimeout(90_000); // seven 2-second answer reveals
  await page.goto('/#/progress');
  await expect(page.getByText('No practice recorded yet.')).toBeVisible();

  await page.goto('/#/play/read');
  await page.getByRole('button', { name: 'Computer keyboard' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  // Miss every third note (two wrong notes reveal the answer), get the rest right.
  await playSession(page, 20, (t, i) => (i % 3 === 0 ? [t + 1, t + 2] : [t]));
  await expect(page.getByText(/of 20 right/)).toBeVisible();

  await page.reload();
  await page.goto('/#/progress');
  await expect(page.getByRole('heading', { name: 'On the fretboard' })).toBeVisible();
  const weak = page.locator('.tile', { hasText: 'weak' }).locator('.value');
  const fresh = page.locator('.tile', { hasText: 'new' }).locator('.value');
  const before = Number(await weak.textContent()) + Number(await fresh.textContent());
  expect(before).toBeGreaterThan(0);
  await expect(page.locator('.tile', { hasText: 'sessions' }).locator('.value')).toHaveText('1');
  expect(await page.locator('.fretboard .mark').count()).toBeGreaterThan(0);
  // One 20-note session cannot give any note the 5 tries needed for mastery.
  await expect(page.locator('.tile', { hasText: 'mastered' }).locator('.value')).toHaveText('0');
  await expect(page.locator('.fretboard .mark.heat-mastered')).toHaveCount(0);

  // Export, wipe the browser's storage, import, and the numbers come back.
  await page.goto('/#/settings');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export progress' }).click();
  const file = info.outputPath('export.json');
  await (await download).saveAs(file);
  const exported = JSON.parse(fs.readFileSync(file, 'utf8'));
  expect(exported.format).toBe('clef-maven-progress');
  expect(Object.keys(exported.stats).length).toBeGreaterThan(0);

  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase('keyval-store');
        req.onsuccess = req.onerror = req.onblocked = () => resolve();
      }),
  );
  await page.reload();
  await page.goto('/#/progress');
  await expect(page.getByText('No practice recorded yet.')).toBeVisible();

  await page.goto('/#/settings');
  await page.getByLabel('Import progress…').setInputFiles(file);
  await page.getByRole('button', { name: 'Replace my progress' }).click();
  await expect(page.getByRole('status')).toContainText('Imported');
  await page.goto('/#/progress');
  await expect(page.locator('.tile', { hasText: 'sessions' }).locator('.value')).toHaveText('1');
  expect(Number(await weak.textContent()) + Number(await fresh.textContent())).toBe(before);
});

test('import rejects a file that is not an export', async ({ page }, info) => {
  const file = info.outputPath('junk.json');
  fs.writeFileSync(file, '{"hello":1}');
  await page.goto('/#/settings');
  await page.getByLabel('Import progress…').setInputFiles(file);
  await expect(page.getByRole('alert')).toContainText('not a Clef Maven progress export');
});
