import { expect, test } from '@playwright/test';
import { answerEvents, fail, hang, mockAsk, stream } from './mock.ts';

test('sends / to the visitor language', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'es-ES' });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page).toHaveURL(/\/es$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pregunta sobre metal');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await context.close();
});

test('answers a question with its trace, bands, concerts, map and setlist', async ({ page }) => {
  const bodies = await mockAsk(page, [stream(answerEvents())]);
  await page.goto('/en');
  await page.getByRole('button', { name: 'Doom metal bands from Brazil formed after 2015' }).click();

  await expect(page.locator('[data-turn="done"]')).toBeVisible();
  expect(bodies[0]).toEqual({ question: 'Doom metal bands from Brazil formed after 2015', history: [] });

  const trace = page.getByRole('button', { name: /Agent trace/ });
  await expect(trace).toContainText('3 lookups');
  await expect(trace).toContainText('3.3 s');
  await expect(trace).toContainText('qwen3:8b');
  await expect(page.getByText('search_artists')).toBeVisible();
  await expect(page.getByText('2 of 9 concerts')).toBeVisible();

  const answer = page.getByTestId('answer');
  await expect(answer).toHaveText('Only Velvet Pyre toured: see setlist.fm.');
  await expect(answer.getByRole('link', { name: 'setlist.fm' })).toHaveAttribute('href', 'https://www.setlist.fm/x');

  // Only the band the answer names gets a card.
  await expect(page.getByRole('heading', { level: 3 })).toHaveText(['Velvet Pyre']);
  await expect(page.getByText('Curitiba, Brazil · formed 2019')).toBeVisible();
  await expect(page.getByText(/Genre tags come from the MusicBrainz community/)).toBeVisible();

  // Concerts, with the opened setlist picked by default.
  const concerts = page.getByRole('button', { name: /Velvet Pyre · (Barcelona|Essen)/ });
  await expect(concerts).toHaveCount(2);
  await expect(concerts.first()).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Velvet Pyre — Sala Apolo' })).toBeVisible();
  const songs = page.locator('aside ol li');
  await expect(songs).toContainText(['Intro (from tape)', 'Hollow Sun', 'Planet Caravan (Black Sabbath cover)', 'Encore', 'Pyre']);

  // Picking a concert whose songs were not fetched offers to ask for them.
  await page.getByRole('button', { name: /^Essen/ }).click();
  await expect(page.getByText('The songs of this concert were not looked up yet.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ask for the songs' })).toBeEnabled();
});

test('a follow-up sends the conversation so far', async ({ page }) => {
  const bodies = await mockAsk(page, [stream(answerEvents()), stream(answerEvents('Nothing else.'))]);
  await page.goto('/en');
  const box = page.getByRole('textbox', { name: 'Ask about metal' });
  await box.fill('Doom from Brazil?');
  await box.press('Enter');
  await expect(page.locator('[data-turn="done"]')).toHaveCount(1);
  await box.fill('And from Chile?');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('[data-turn="done"]')).toHaveCount(2);
  expect(bodies[1]!.question).toBe('And from Chile?');
  expect(bodies[1]!.history).toHaveLength(2);
});

test('the user can stop a slow answer', async ({ page }) => {
  await mockAsk(page, [hang()]);
  await page.goto('/en');
  await page.getByRole('textbox', { name: 'Ask about metal' }).fill('Tours in Spain?');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('answer')).toHaveText('Thinking…');
  await expect(page.getByRole('button', { name: 'Send' })).toBeDisabled();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('status')).toHaveText('Stopped.');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('a server error can be retried', async ({ page }) => {
  const bodies = await mockAsk(page, [fail(500), stream(answerEvents())]);
  await page.goto('/en');
  await page.getByRole('textbox', { name: 'Ask about metal' }).fill('Doom from Brazil?');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText('Something went wrong: HTTP 500');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('[data-turn="done"]')).toBeVisible();
  await expect(page.locator('[data-turn]')).toHaveCount(1);
  expect(bodies[1]).toEqual(bodies[0]);
});

test('switching language keeps the conversation', async ({ page }) => {
  await mockAsk(page, [stream(answerEvents())]);
  await page.goto('/en');
  await page.getByRole('textbox', { name: 'Ask about metal' }).fill('Doom from Brazil?');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-turn="done"]')).toBeVisible();
  await page.getByRole('link', { name: 'es', exact: true }).click();
  await expect(page).toHaveURL(/\/es$/);
  await expect(page.getByRole('button', { name: /Rastro del agente/ })).toContainText('3 consultas');
  await expect(page.getByText('Curitiba, Brasil · formada en 2019')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nueva pregunta' })).toBeVisible();
});
