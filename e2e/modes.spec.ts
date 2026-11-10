import { expect, test, play, playSession, waitForPrompt } from './helpers';

test('Fretboard to staff: a full session with the keyboard source', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /Fretboard to staff/ }).click();
  await expect(page.getByRole('heading', { name: 'Fretboard to staff' })).toBeVisible();
  await page.getByRole('button', { name: 'Computer keyboard' }).click();
  await expect(page.getByRole('heading', { name: /positions in play/ })).toBeVisible();
  await page.getByRole('button', { name: 'Start' }).click();

  // The prompt is a fretboard position marked "?"; the staff stays empty until answered.
  await waitForPrompt(page, null);
  await expect(page.locator('.prompt-board .mark.target')).toHaveCount(1);
  await expect(page.locator('.prompt-board .mark.target')).toContainText('?');

  await playSession(page, 20, (t, i) => (i === 2 ? [t + 1, t + 2] : [t]));
  await expect(page.getByText('19 of 20 right')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Missed' })).toBeVisible();
  await expect(page.locator('.results .fretboard .mark.missed')).toHaveCount(1);
});

test('Find every octave: every octave in any order completes a prompt', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/#/play/octaves');
  await page.getByRole('button', { name: 'Computer keyboard' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  const session = page.locator('.session');

  let shown: string | null = null;
  for (let i = 0; i < 20; i++) {
    shown = await waitForPrompt(page, shown);
    const targets = (await session.getAttribute('data-targets'))!.split(',').map(Number);
    expect(targets.length).toBeGreaterThanOrEqual(2);
    if (i === 0) {
      // Highest first, a repeat, and the counter moves.
      await play(page, targets[targets.length - 1]!);
      await play(page, targets[targets.length - 1]!);
      await expect(page.locator('.found-count')).toHaveText(`1 of ${targets.length} found`);
      for (const t of targets.slice(0, -1)) await play(page, t);
    } else if (i === 1) {
      // One octave found, then two wrong notes: the rest are revealed as missed.
      await play(page, targets[0]!);
      await play(page, targets[0]! + 1);
      await play(page, targets[0]! + 2);
      await expect(session).toHaveAttribute('data-phase', 'revealed');
      await expect(page.locator('.fretboard .mark.missed').first()).toBeVisible();
      continue;
    } else {
      for (const t of targets) await play(page, t);
    }
    await expect(session).toHaveAttribute('data-phase', 'correct');
  }
  await expect(page.getByRole('heading', { name: 'Results' })).toBeVisible({ timeout: 5000 });
  await expect(page.getByText('19 of 20 right')).toBeVisible();

  // Progress has a tab for this mode with its note names.
  await page.goto('/#/progress');
  await expect(page.getByRole('tab', { name: 'Find every octave' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByRole('heading', { name: 'Note names' })).toBeVisible();
});

test('Home quick start opens the last mode played', async ({ page }) => {
  await page.goto('/#/play/fret');
  await page.getByRole('button', { name: 'Computer keyboard' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await waitForPrompt(page, null);
  await page.keyboard.press('Escape');
  await page.goto('/');
  await page.getByRole('button', { name: 'Start Fretboard to staff' }).click();
  await expect(page.locator('.session.mode-fret')).toBeVisible();
});
