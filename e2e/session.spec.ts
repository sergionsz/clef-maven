import { expect, test, type Page } from '@playwright/test';

const LETTERS = ['C', 'C', 'D', 'D', 'E', 'F', 'F', 'G', 'G', 'A', 'A', 'B'];
const SHARP = [1, 3, 6, 8, 10];

/** Plays a sounding MIDI note on the keyboard input source. */
async function play(page: Page, midi: number) {
  const octave = Math.floor(midi / 12) - 1;
  const pc = midi % 12;
  await page.keyboard.press(String(octave));
  await page.keyboard.press(
    SHARP.includes(pc) ? `Shift+${LETTERS[pc]}` : LETTERS[pc]!.toLowerCase(),
  );
}

async function waitForPrompt(page: Page, after: string | null): Promise<string> {
  const session = page.locator('.session');
  await expect(session).toHaveAttribute('data-phase', 'prompt');
  if (after !== null) {
    await expect.poll(async () => (await session.getAttribute('data-shown')) !== after).toBe(true);
  }
  return (await session.getAttribute('data-shown'))!;
}

test('a 20-note Read and play session with the keyboard source', async ({ page }) => {
  await page.goto('/#/play/read');
  await page.getByRole('button', { name: 'Computer keyboard' }).click();
  await page.getByRole('button', { name: 'With sharps' }).click();
  await page.getByRole('button', { name: 'Start' }).click();

  const session = page.locator('.session');
  let shown: string | null = null;
  for (let i = 0; i < 20; i++) {
    shown = await waitForPrompt(page, shown);
    const target = Number(await session.getAttribute('data-target'));
    if (i === 3) {
      // One wrong note: ghost shown, prompt kept.
      await play(page, target + 1);
      await expect(page.getByText(/that was/)).toBeVisible();
      await expect(session).toHaveAttribute('data-phase', 'prompt');
    }
    if (i === 7) {
      // Two wrong notes: answer revealed, counts as missed.
      await play(page, target + 2);
      await play(page, target - 1);
      await expect(session).toHaveAttribute('data-phase', 'revealed');
      continue;
    }
    await play(page, target);
    await expect(session).toHaveAttribute('data-phase', 'correct');
  }

  await expect(page.getByRole('heading', { name: 'Results' })).toBeVisible({ timeout: 5000 });
  await expect(page.getByText('19 of 20 right')).toBeVisible();
  await expect(page.getByText('95%')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Missed' })).toBeVisible();

  // Settings survive a reload.
  await page.reload();
  await page.goto('/#/play/read');
  await expect(page.getByRole('button', { name: 'With sharps' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('Esc stops a session early and shows results', async ({ page }) => {
  await page.goto('/#/play/read');
  await page.getByRole('button', { name: 'Computer keyboard' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  const session = page.locator('.session');
  await expect(session).toHaveAttribute('data-phase', 'prompt');
  await play(page, Number(await session.getAttribute('data-target')));
  await expect(session).toHaveAttribute('data-phase', 'correct');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Results (stopped early)' })).toBeVisible();
  await expect(page.getByText('1 of 1 right')).toBeVisible();
});

test('fake microphone playing A1 answers an A1 prompt', async ({ page }) => {
  await page.goto('/#/play/read');
  await page.getByRole('button', { name: 'My bass (mic)' }).click();
  // Only the open A string: every prompt is A1, matching the fake mic's WAV.
  for (const name of ['E', 'D', 'G']) await page.getByRole('button', { name, exact: true }).click();
  await page.getByRole('button', { name: '0–4' }).click();
  await page.getByLabel('to').selectOption('0');
  await page.getByRole('button', { name: 'Start' }).click();
  const session = page.locator('.session');
  await expect(session).toHaveAttribute('data-target', '33');
  await expect(session).toHaveAttribute('data-phase', 'correct', { timeout: 10_000 });
  await expect(page.locator('.count')).toHaveText('1 / 20');
});
