import fs from 'node:fs';
import { expect, test, play, waitForPrompt } from './helpers';

test('course: F on the D string first; once mastered, E on the D string is added', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Start the course' })).toBeVisible();
  await page.getByRole('link', { name: 'Course overview' }).click();
  await expect(page.locator('.now .new')).toHaveText('New note: F on the D string (fret 3)');
  await page.getByRole('button', { name: 'Computer keyboard' }).click();
  await page.getByRole('button', { name: 'Start' }).click();

  const session = page.locator('.session');
  let shown = await waitForPrompt(page, null);
  await expect(page.locator('.ask .name')).toHaveText('F');
  await expect(page.locator('.ask .where')).toHaveText(/on the D string, frets 0–11/);

  // A correct answer stays on screen (1.5 s by default), showing where it was played.
  await play(page, Number(await session.getAttribute('data-target')));
  await expect(session).toHaveAttribute('data-phase', 'correct');
  await expect(page.locator('.board .mark.found')).toHaveCount(1);
  await page.waitForTimeout(1000);
  await expect(session).toHaveAttribute('data-phase', 'correct');

  // Four more right answers master F; the level advances inside the same session.
  for (let i = 0; i < 4; i++) {
    shown = await waitForPrompt(page, shown);
    await play(page, Number(await session.getAttribute('data-target')));
    await expect(session).toHaveAttribute('data-phase', 'correct');
  }
  await expect(page.locator('.msg')).toContainText('New: E on the D string (fret 2)');
  await expect(page.locator('.header')).toContainText('New: E on the D string');
  await expect(page.locator('.header')).toContainText('+ 1 to review');

  // From now on both notes come up.
  const seen = new Set<string>();
  for (let i = 0; i < 6; i++) {
    shown = await waitForPrompt(page, shown);
    const t = Number(await session.getAttribute('data-target'));
    seen.add(String(t));
    await play(page, t);
  }
  expect(seen).toEqual(new Set(['40', '41'])); // E2 and F2

  await page.keyboard.press('Escape');
  await page.reload();
  await page.goto('/#/course');
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  await expect(page.locator('.now .lvl-name')).toHaveText(/^Level 2 of \d+$/);
});

test('course: jumping to the clef stage asks for F on the staff, mixed with review', async ({
  page,
}) => {
  await page.goto('/#/course');
  await page.getByRole('button', { name: 'Computer keyboard' }).click();
  await page.getByLabel('Go to level').selectOption({ label: '51. Bass clef: F3 on the staff' });
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await expect(page.locator('.now .new')).toHaveText('New note: F3 on the staff');
  await page.getByRole('button', { name: 'Continue' }).click();

  const session = page.locator('.session');
  let shown: string | null = null;
  let sawStaff = false;
  for (let i = 0; i < 12 && !sawStaff; i++) {
    shown = await waitForPrompt(page, shown);
    sawStaff = (await page.locator('.session.prompt-staff').count()) > 0;
    if (sawStaff) expect(Number(await session.getAttribute('data-target'))).toBe(41);
    await play(page, Number(await session.getAttribute('data-target')));
  }
  expect(sawStaff).toBe(true);
});

test('progress from the old region-based course carries over', async ({ page }, info) => {
  const mastered = {
    version: 1,
    attempts: 6,
    correct: 6,
    octaveSlips: 0,
    acc: 1,
    rt: 800,
    lastSeen: Date.now(),
  };
  const file = info.outputPath('v1.json');
  fs.writeFileSync(
    file,
    JSON.stringify({
      format: 'clef-maven-progress',
      settings: {},
      sessions: [],
      course: { version: 1, level: 0, introduced: 2 },
      stats: {
        'stats:v1:course:fb:0-4:F:D2': mastered,
        'stats:v1:course:fb:0-4:F:E1': mastered,
      },
    }),
  );
  await page.goto('/#/settings');
  await page.getByLabel('Import progress…').setInputFiles(file);
  await page.getByRole('button', { name: 'Replace my progress' }).click();
  await expect(page.getByRole('status')).toContainText('Imported');
  await page.goto('/#/course');
  // F on the D string is already mastered, so the course resumes at E on the D string.
  await expect(page.locator('.now .lvl-name')).toHaveText(/^Level 2 of \d+$/);
  await expect(page.locator('.now .new')).toHaveText('New note: E on the D string (fret 2)');
});

test('Home quick start continues the course', async ({ page }) => {
  await page.goto('/#/course');
  await page.getByRole('button', { name: 'Computer keyboard' }).click();
  await page.goto('/');
  await page.getByRole('button', { name: 'Start the course' }).click();
  await expect(page.locator('.session.prompt-name')).toBeVisible();
});
