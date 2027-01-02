import { expect, test, type Page } from '@playwright/test';

const VALID_1X1_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

function attachRuntimeErrorMonitors(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  return { pageErrors, consoleErrors };
}

test.describe('Citizen PWA (/report)', () => {
  test('defaults to everyday Hindi, toggles Hindi/English, and submits urban & private rural reports with PNG upload and PII-free lookup', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = attachRuntimeErrorMonitors(page);

    await page.goto('/report', { waitUntil: 'networkidle' });

    // 1. Default Hindi UI & zero technical jargon
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await expect(page.locator('h1')).toContainText('नगरपल्स यूपी');
    await expect(page.locator('[data-testid="citizen-step-1"] h2')).toContainText(
      'समस्या चुनें'
    );

    const bodyText = await page.locator('main').innerText();
    for (const jargon of ['H3', 'CVRP', 'PostgreSQL', 'PGlite', 'GeoJSON', 'OSRM', '2-Opt']) {
      expect(bodyText).not.toContain(jargon);
    }

    // 2. Toggle Hindi -> English -> Hindi
    await page.getByTestId('lang-toggle-btn').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('[data-testid="citizen-step-1"] h2')).toContainText(
      'Choose Problem Type'
    );

    await page.getByTestId('lang-toggle-btn').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await expect(page.locator('[data-testid="citizen-step-1"] h2')).toContainText(
      'समस्या चुनें'
    );

    // 3. Urban 3-step submission with PNG photo + optional reporter PII
    await page.getByTestId('category-card-drainage').click();
    await page.getByTestId('step1-next-btn').click();

    await expect(page.getByTestId('citizen-step-2')).toBeVisible();
    await page.getByTestId('area-urban-btn').click();
    await page.locator('#citizen-city-select').selectOption('LKO');
    await page.getByTestId('step2-next-btn').click();

    await expect(page.getByTestId('citizen-step-3')).toBeVisible();
    await expect(page.getByTestId('clear-description-btn')).toHaveCount(0);
    await page.locator('#incident-description-input').fill('गलत बोला गया टेक्स्ट');
    await expect(page.getByTestId('clear-description-btn')).toBeVisible();
    await page.getByTestId('clear-description-btn').click();
    await expect(page.locator('#incident-description-input')).toHaveValue('');
    await expect(page.getByTestId('clear-description-btn')).toHaveCount(0);

    await page
      .locator('#incident-description-input')
      .fill('हजरतगंज में नाली जाम है और सड़क पर गंदा पानी भर गया है');
    await page.locator('#reporter-name-input').fill('Ravi Shankar');
    await page.locator('#reporter-phone-input').fill('9839000123');

    await page.locator('#incident-photo-input').setInputFiles({
      name: 'drainage.png',
      mimeType: 'image/png',
      buffer: VALID_1X1_PNG,
    });
    await expect(page.locator('img[alt="Selected problem preview"]')).toBeVisible();

    await page.getByTestId('submit-report-btn').click();
    await expect(page.getByTestId('submission-success-card')).toBeVisible();

    const urbanRefCode = (
      await page.getByTestId('submitted-reference-code').innerText()
    ).trim();
    expect(urbanRefCode).toMatch(/^NP-LKO-[0-9A-HJKMNP-TV-Z]{6,}$/);

    // Verify public lookup drawer & API never expose reporterName/reporterPhone
    await page.locator('#lookup-ref-input').fill(urbanRefCode);
    await page.locator('[data-testid="citizen-status-lookup"] button[type="submit"]').click();
    await expect(page.getByTestId('lookup-result-card')).toBeVisible();
    await expect(page.getByTestId('lookup-result-card')).toContainText(urbanRefCode);

    const lookupApiRes = await page.request.get(
      `/api/incidents/lookup?ref=${encodeURIComponent(urbanRefCode)}`
    );
    expect(lookupApiRes.status()).toBe(200);
    const lookupJson = (await lookupApiRes.json()) as Record<string, unknown>;
    expect(lookupJson).not.toHaveProperty('reporterName');
    expect(lookupJson).not.toHaveProperty('reporterPhone');
    expect(JSON.stringify(lookupJson)).not.toContain('Ravi Shankar');
    expect(JSON.stringify(lookupJson)).not.toContain('9839000123');

    // 4. Rural 3-step submission with isPrivate = true
    await page.getByTestId('submission-success-card').getByRole('button', {
      name: 'नई शिकायत दर्ज करें',
    }).click();

    await page.getByTestId('category-card-water_supply').click();
    await page.getByTestId('step1-next-btn').click();

    await page.locator('#citizen-city-select').selectOption('VNS');
    await page.getByTestId('area-rural-btn').click();
    await expect(page.locator('#rural-district-select')).toBeVisible();
    await expect(page.locator('#rural-block-select')).toBeVisible();
    await expect(page.locator('#rural-gp-select')).toBeVisible();
    await expect(page.locator('#rural-village-select')).toBeVisible();
    await page.locator('#citizen-privacy-toggle').check();
    await page.getByTestId('step2-next-btn').click();

    await page
      .locator('#incident-description-input')
      .fill('गाँव में पेयजल पाइपलाइन फटी है और तीन दिन से पानी नहीं आ रहा');
    await page.locator('#reporter-name-input').fill('Geeta Devi');
    await page.locator('#reporter-phone-input').fill('9415000456');
    await page.getByTestId('submit-report-btn').click();

    await expect(page.getByTestId('submission-success-card')).toBeVisible();
    const ruralRefCode = (
      await page.getByTestId('submitted-reference-code').innerText()
    ).trim();
    expect(ruralRefCode).toMatch(/^NP-VNS-[0-9A-HJKMNP-TV-Z]{6,}$/);

    const privateLookupRes = await page.request.get(
      `/api/incidents/lookup?ref=${encodeURIComponent(ruralRefCode)}`
    );
    expect(privateLookupRes.status()).toBe(200);
    const privateJson = (await privateLookupRes.json()) as Record<string, unknown>;
    expect(privateJson.isPrivate).toBe(true);
    expect(privateJson).not.toHaveProperty('title');
    expect(privateJson).not.toHaveProperty('description');
    expect(privateJson).not.toHaveProperty('addressLabel');
    expect(privateJson).not.toHaveProperty('reporterName');
    expect(privateJson).not.toHaveProperty('reporterPhone');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('caches /report via Service Worker, reloads cleanly offline, queues draft, and auto-syncs idempotently online', async ({
    page,
    context,
  }) => {
    const { pageErrors } = attachRuntimeErrorMonitors(page);

    await page.goto('/report', { waitUntil: 'networkidle' });

    // Wait for SW registration & precache, then reload once so SW controller claims page and caches static chunks
    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.ready;
      }
    });
    await page.reload({ waitUntil: 'networkidle' });
    const hasController = await page.evaluate(() =>
      Boolean(navigator.serviceWorker && navigator.serviceWorker.controller)
    );
    expect(hasController).toBe(true);

    // Go offline and reload /report while offline
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('h1')).toContainText('नगरपल्स यूपी');
    await expect(page.getByTestId('offline-banner')).toBeVisible();
    await expect(page.getByTestId('citizen-step-1')).toBeVisible();

    // Submit a draft offline -> queued in offline drafts bar
    await page.getByTestId('category-card-pothole').click();
    await page.getByTestId('step1-next-btn').click();
    await page.getByTestId('step2-next-btn').click();
    await page
      .locator('#incident-description-input')
      .fill('ऑफ़लाइन टेस्ट: मुख्य सड़क पर गहरा गड्ढा है');
    await page.getByTestId('submit-report-btn').click();

    await expect(page.getByTestId('saved-offline-card')).toBeVisible();
    await expect(page.getByTestId('offline-drafts-section')).toBeVisible();

    // Restore connectivity -> dispatch online event (needed on loopback-only containers) -> auto-syncs idempotently
    await context.setOffline(false);
    await page.evaluate(() => {
      window.dispatchEvent(new Event('online'));
    });
    await expect(page.getByTestId('offline-drafts-section')).toHaveCount(0, {
      timeout: 15_000,
    });
    await expect(page.locator('main')).toContainText(/NP-LKO-[0-9A-HJKMNP-TV-Z]{6,}/);

    expect(pageErrors).toEqual([]);
  });

  test('marks 4xx validation failure on draft retry as needs_edit without endless retries', async ({
    page,
    context,
  }) => {
    const { pageErrors } = attachRuntimeErrorMonitors(page);

    await page.goto('/report', { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.ready;
      }
    });

    // Queue a draft while offline
    await context.setOffline(true);
    await page.getByTestId('category-card-pothole').click();
    await page.getByTestId('step1-next-btn').click();
    await page.getByTestId('step2-next-btn').click();
    await page
      .locator('#incident-description-input')
      .fill('Validation 4xx draft check');
    await page.getByTestId('submit-report-btn').click();
    await expect(page.getByTestId('offline-drafts-section')).toBeVisible();

    // Restore connectivity, intercept /api/incidents with HTTP 400 validation error
    let postAttempts = 0;
    await page.route('**/api/incidents', async (route) => {
      if (route.request().method() === 'POST') {
        postAttempts += 1;
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Mocked 400 validation error' }),
        });
        return;
      }
      await route.continue();
    });

    await context.setOffline(false);
    // In Chromium, restoring connectivity may auto-trigger the `online` flush;
    // only click manual retry if the draft hasn't already transitioned to needs_edit.
    await page.waitForTimeout(300);
    if (postAttempts === 0) {
      await page.getByRole('button', { name: 'अभी भेजें' }).click();
    }

    await expect(page.getByTestId('offline-drafts-section')).toContainText('सुधार ज़रूरी है');
    await expect(page.getByTestId('offline-drafts-section')).toContainText(
      'Mocked 400 validation error'
    );
    expect(postAttempts).toBe(1);

    // Triggering another online event must NOT auto-retry a needs_edit draft
    await page.evaluate(() => {
      window.dispatchEvent(new Event('online'));
    });
    await page.waitForTimeout(300);
    expect(postAttempts).toBe(1);

    // Clean up draft
    await page.getByRole('button', { name: 'हटाएँ' }).click();
    await expect(page.getByTestId('offline-drafts-section')).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });

  test('navigates cleanly from /report header link to / Operator Login Gate without stalling', async ({
    page,
  }) => {
    const { pageErrors } = attachRuntimeErrorMonitors(page);

    await page.goto('/report', { waitUntil: 'networkidle' });
    await page.locator('header a[href="/"]').click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Operator Sign In' })).toBeVisible();
    expect(pageErrors).toEqual([]);
  });
});
