import { expect, test, type Page } from '@playwright/test';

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

test.describe('Municipal Command Dashboard (/)', () => {
  test('enforces auth gate, runs dispatcher GIS/fleet/optimization/triage workflows, and verifies admin RBAC', async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = attachRuntimeErrorMonitors(page);

    // 1. Unauthenticated / shows LoginGate and /api/state returns 401
    const unauthApi = await page.request.get('/api/state');
    expect(unauthApi.status()).toBe(401);

    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('#operator-login-heading')).toContainText(
      'Operator Sign In'
    );

    // 2. Sign in via Demo dispatcher quick-fill
    await page.getByTestId('quickfill-dispatcher').click();
    await page.getByTestId('login-submit-btn').click();

    await expect(page.getByTestId('demo-data-badge')).toContainText('DEMO DATA');
    await expect(page.getByTestId('simulated-fleet-badge')).toContainText(
      'SIMULATED FLEET'
    );
    await expect(page.getByTestId('operator-role-badge')).toContainText(
      'dispatcher (dispatcher)'
    );

    // 3. City filter switch (LKO -> VNS -> KNU -> ALL -> LKO)
    const citySelect = page.getByTestId('city-filter-select');
    for (const nextCity of ['VNS', 'KNU', 'ALL', 'LKO'] as const) {
      const stateRespPromise = page.waitForResponse(
        (resp) =>
          resp.url().includes(`/api/state?city=${nextCity}`) &&
          resp.request().method() === 'GET'
      );
      await citySelect.selectOption(nextCity);
      const stateResp = await stateRespPromise;
      expect(stateResp.status()).toBe(200);
    }

    // 4. Map tab: verify MapLibre + deck.gl canvas (or 2D fallback) renders with non-zero box & layer toggles work
    await page.getByTestId('dashboard-tab-map').click();
    const mapContainer = page.getByTestId('map-canvas-container');
    await expect(mapContainer).toBeVisible();

    const canvasOrSvg = mapContainer.locator('canvas, svg').first();
    await expect(canvasOrSvg).toBeVisible();
    const box = await canvasOrSvg.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(200);
    expect(box!.height).toBeGreaterThan(200);

    const fifoToggle = page.getByRole('button', { name: 'FIFO Baseline' });
    await expect(fifoToggle).toHaveAttribute('aria-pressed', 'false');
    await fifoToggle.click();
    await expect(fifoToggle).toHaveAttribute('aria-pressed', 'true');
    await fifoToggle.click();
    await expect(fifoToggle).toHaveAttribute('aria-pressed', 'false');

    // 5. Vehicles tab: verify simulated fleet cards render
    await page.getByTestId('dashboard-tab-vehicles').click();
    await expect(page.getByTestId('vehicles-tab')).toBeVisible();
    await expect(page.getByTestId('vehicles-tab')).toContainText(
      'SIMULATED FLEET TELEMETRY'
    );
    const vehicleCards = page.locator('[data-testid^="vehicle-card-"]');
    expect(await vehicleCards.count()).toBeGreaterThan(0);

    // 6. Route Optimization tab: Optimize Dispatch, check FIFO vs Optimized, open Telemetry, check dispatcher 403 RBAC
    await page.getByTestId('dashboard-tab-optimization').click();
    await expect(page.getByTestId('optimization-tab')).toBeVisible();

    const optimizeRespPromise = page.waitForResponse(
      (resp) =>
        resp.url().includes('/api/dispatch/optimize') &&
        resp.request().method() === 'POST'
    );
    await page.getByTestId('optimize-dispatch-btn').click();
    const optimizeResp = await optimizeRespPromise;
    expect(optimizeResp.status()).toBe(200);

    await expect(page.getByTestId('optimization-tab')).toContainText('FIFO Baseline');
    await expect(page.getByTestId('optimization-tab')).toContainText(
      'Optimized (Clarke-Wright + 2-Opt)'
    );
    await expect(page.getByTestId('distance-savings-pct')).toBeVisible();

    await page.getByTestId('solver-telemetry-toggle').click();
    await expect(page.getByTestId('solver-telemetry-panel')).toBeVisible();
    await expect(page.getByTestId('solver-telemetry-panel')).toContainText('Iterations');
    await expect(page.getByTestId('solver-telemetry-panel')).toContainText(
      'Composite Cost (Opt/FIFO)'
    );

    await expect(page.getByTestId('admin-reset-dispatch-btn')).toBeDisabled();
    await expect(page.getByTestId('admin-export-audit-btn')).toBeDisabled();

    // Server-side 403 check for dispatcher calling admin-only endpoints
    const dispResetApi = await page.request.post('/api/dispatch/reset', {
      data: { cityCode: 'LKO' },
    });
    expect(dispResetApi.status()).toBe(403);
    const dispAuditApi = await page.request.get('/api/audit/export?city=LKO');
    expect(dispAuditApi.status()).toBe(403);

    // 7. Reports tab: Verify/Override triage and Resolve an incident
    await page.getByTestId('dashboard-tab-reports').click();
    await expect(page.getByTestId('reports-tab')).toBeVisible();

    const firstResolveBtn = page.locator('[data-testid^="resolve-btn-"]').first();
    await expect(firstResolveBtn).toBeVisible();
    const resolveTestId = await firstResolveBtn.getAttribute('data-testid');
    const targetIncidentId = resolveTestId!.replace('resolve-btn-', '');
    const targetRow = page.getByTestId(`incident-row-${targetIncidentId}`);

    await page.getByTestId(`verify-btn-${targetIncidentId}`).click();
    await expect(page.getByTestId('verify-override-modal')).toBeVisible();
    await page.locator('#override-severity').selectOption('critical');
    await page
      .locator('#override-note')
      .fill('Verified urgent safety priority via E2E check');
    await page.getByTestId('confirm-verify-btn').click();
    await expect(page.getByTestId('verify-override-modal')).toHaveCount(0);
    await expect(targetRow).toContainText('Human Override');

    await page.getByTestId(`resolve-btn-${targetIncidentId}`).click();
    await expect(page.getByTestId('resolve-incident-modal')).toBeVisible();
    await page.getByTestId('confirm-resolve-btn').click();
    await expect(page.getByTestId('resolve-incident-modal')).toHaveCount(0);
    await expect(targetRow).toContainText('resolved');
    await expect(page.getByTestId(`resolve-btn-${targetIncidentId}`)).toHaveCount(0);

    // 8. Sign out and verify Admin RBAC for Export Audit & Reset Dispatch
    await page.getByTestId('logout-btn').click();
    await expect(page.locator('#operator-login-heading')).toBeVisible();

    await page.getByTestId('quickfill-admin').click();
    await page.getByTestId('login-submit-btn').click();
    await expect(page.getByTestId('operator-role-badge')).toContainText('admin (admin)');

    await page.getByTestId('dashboard-tab-optimization').click();
    await expect(page.getByTestId('admin-reset-dispatch-btn')).toBeEnabled();
    await expect(page.getByTestId('admin-export-audit-btn')).toBeEnabled();

    const downloadPromise = page.waitForEvent('download');
    const auditRespPromise = page.waitForResponse(
      (resp) =>
        resp.url().includes('/api/audit/export') &&
        resp.request().method() === 'GET'
    );
    await page.getByTestId('admin-export-audit-btn').click();
    const auditResp = await auditRespPromise;
    expect(auditResp.status()).toBe(200);
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('nagarpulse-audit-');

    const resetRespPromise = page.waitForResponse(
      (resp) =>
        resp.url().includes('/api/dispatch/reset') &&
        resp.request().method() === 'POST'
    );
    await page.getByTestId('admin-reset-dispatch-btn').click();
    const resetResp = await resetRespPromise;
    expect(resetResp.status()).toBe(200);
    await expect(page.getByTestId('optimization-tab')).toContainText(
      'Demo dispatch reset'
    );

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
