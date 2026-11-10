import { test as base, expect, type Page } from '@playwright/test';

/** Playwright test that fails on any uncaught error in the page. */
export const test = base.extend<{ pageErrors: string[] }>({
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      await use(errors);
      expect(errors, 'uncaught errors in the page').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

const LETTERS = ['C', 'C', 'D', 'D', 'E', 'F', 'F', 'G', 'G', 'A', 'A', 'B'];
const SHARP = [1, 3, 6, 8, 10];

/** Plays a sounding MIDI note on the keyboard input source. */
export async function play(page: Page, midi: number) {
  const pc = midi % 12;
  await page.keyboard.press(String(Math.floor(midi / 12) - 1));
  await page.keyboard.press(
    SHARP.includes(pc) ? `Shift+${LETTERS[pc]}` : LETTERS[pc]!.toLowerCase(),
  );
}

/** Waits for a new prompt (different from `after`) and returns its id. */
export async function waitForPrompt(page: Page, after: string | null): Promise<string> {
  const session = page.locator('.session');
  await expect(session).toHaveAttribute('data-phase', 'prompt');
  if (after !== null) {
    await expect.poll(async () => (await session.getAttribute('data-shown')) !== after).toBe(true);
  }
  return (await session.getAttribute('data-shown'))!;
}

export async function target(page: Page): Promise<number> {
  return Number(await page.locator('.session').getAttribute('data-target'));
}

/** Plays a whole counted session; `answer` returns the note to play for each prompt (or several). */
export async function playSession(
  page: Page,
  count: number,
  answer: (target: number, i: number) => number[],
) {
  let shown: string | null = null;
  for (let i = 0; i < count; i++) {
    shown = await waitForPrompt(page, shown);
    for (const m of answer(await target(page), i)) await play(page, m);
    await expect(page.locator('.session')).not.toHaveAttribute('data-phase', 'prompt');
  }
  await expect(page.getByRole('heading', { name: /^Results/ })).toBeVisible({ timeout: 5000 });
}
