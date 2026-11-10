import { expect, test, play, waitForPrompt } from './helpers';

test('course: starts with F on a string, holds correct answers, adds G once F is mastered', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Start the course' })).toBeVisible();
  await page.getByRole('link', { name: 'Course overview' }).click();
  await page.getByRole('button', { name: 'Computer keyboard' }).click();
  await page.getByRole('button', { name: 'Start' }).click();

  const session = page.locator('.session');
  let shown = await waitForPrompt(page, null);
  // Fretboard stage: a note name and a string, never the staff.
  await expect(page.locator('.ask .name')).toHaveText('F');
  await expect(page.locator('.ask .where')).toContainText(/on the [ED] string/);
  await expect(page.locator('.staff')).toHaveCount(0);

  // A correct answer stays on screen (1.5 s by default), showing where it was played.
  await play(page, Number(await session.getAttribute('data-target')));
  await expect(session).toHaveAttribute('data-phase', 'correct');
  await expect(page.locator('.board .mark.found')).toHaveCount(1);
  await page.waitForTimeout(1000);
  await expect(session).toHaveAttribute('data-phase', 'correct');

  // Keep answering until both F prompts are mastered and G is added.
  for (let i = 0; i < 19; i++) {
    shown = await waitForPrompt(page, shown);
    if ((await page.locator('.msg').count()) > 0) break;
    await play(page, Number(await session.getAttribute('data-target')));
    await expect(session).toHaveAttribute('data-phase', 'correct');
  }
  await expect(page.locator('.msg')).toContainText('New note: G');
  await expect(page.locator('.header .chip')).toHaveText([/^F/, /^G/]);

  // The course position survives a reload.
  await page.keyboard.press('Escape');
  await page.reload();
  await page.goto('/#/course');
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  await expect(page.locator('.now .chip')).toHaveText([/^F/, /^G/]);
});

test('course: skipping ahead to the clef stage prompts with the staff', async ({ page }) => {
  await page.goto('/#/course');
  await page.getByRole('button', { name: 'Computer keyboard' }).click();
  // First "Skip to here" under Bass clef = clef stage, frets 0-4.
  const clef = page.locator('ol.levels').nth(1);
  await clef.getByRole('button', { name: 'Skip to here' }).first().click();
  await expect(page.locator('.now .lvl-name')).toHaveText(/Bass clef · frets 0–4/);
  await page.getByRole('button', { name: 'Continue' }).click();
  await waitForPrompt(page, null);
  await expect(page.locator('.session .staff svg')).toBeVisible();
  await expect(page.locator('.ask')).toHaveCount(0);
  const target = Number(await page.locator('.session').getAttribute('data-target'));
  // Clef 0-4 starts with F: written F2 or F3, sounding F1 (29) or F2 (41).
  expect([29, 41]).toContain(target);
});

test('Home quick start continues the course', async ({ page }) => {
  await page.goto('/#/course');
  await page.getByRole('button', { name: 'Computer keyboard' }).click();
  await page.goto('/');
  await page.getByRole('button', { name: 'Start the course' }).click();
  await expect(page.locator('.session.prompt-name')).toBeVisible();
});
