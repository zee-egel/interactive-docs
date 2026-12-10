import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

test('CAD payload retains stable IDs, normals, metre bounds and staged platform path', async () => {
  const data = readFileSync('public/models/columbot-v3.glb');
  const gltf = JSON.parse(
    data.subarray(20, 20 + data.readUInt32LE(12)).toString(),
  );
  expect(data.byteLength).toBeLessThan(250_000);
  expect(
    gltf.nodes.filter((node: { mesh?: number }) => node.mesh !== undefined),
  ).toHaveLength(17);
  for (const mesh of gltf.meshes)
    expect(mesh.primitives[0].attributes.NORMAL).toBeDefined();
  for (const node of gltf.nodes.filter(
    (item: { mesh?: number }) => item.mesh !== undefined,
  )) {
    expect(node.extras.partId).toBeTruthy();
    expect(node.matrix).toBeUndefined();
  }
  const report = JSON.parse(
    readFileSync('public/models/cad-report.json', 'utf8'),
  );
  [260, 254.223, 67.8].forEach((value, i) =>
    expect(report.assemblyEnvelopeMm[i]).toBeCloseTo(value, 2),
  );
  const source = ts.transpile(readFileSync('src/parts.ts', 'utf8'), {
    module: ts.ModuleKind.ESNext,
  });
  const { platformOffset, wheelMounts } = await import(
    `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`
  );
  expect(platformOffset(0)).toEqual([0, 0, 0]);
  expect(platformOffset(0.3)).toEqual([0, 0.1, 0]);
  expect(platformOffset(0.72)).toEqual([0.265, 0.1, 0]);
  expect(platformOffset(1)[1]).toBeCloseTo(-0.1268, 8);
  for (let i = 0; i <= 100; i++)
    expect(platformOffset(i / 100).every(Number.isFinite)).toBe(true);
  wheelMounts.forEach((mount: { angle: number }, index: number) => {
    const next = wheelMounts[(index + 1) % 3].angle;
    const separation = (next - mount.angle + 2 * Math.PI) % (2 * Math.PI);
    expect(separation).toBeCloseTo((2 * Math.PI) / 3, 10);
  });
});

test('desktop model, keyboard/list parity, history and interrupted platform motion', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByTestId('scene')).toHaveAttribute('data-ready', 'true');
  await expect(page.getByTestId('scene')).toHaveAttribute(
    'data-platform',
    'absent',
  );
  await page.getByRole('button', { name: 'RPLIDAR A2', exact: true }).click();
  await expect(page.locator('#part-heading')).toHaveText('RPLIDAR A2');
  await page
    .getByRole('button', { name: 'Components', exact: true })
    .last()
    .click();
  await page
    .getByRole('button', { name: '04 Raspberry Pi 5 Compute', exact: true })
    .focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#part-heading')).toHaveText('Raspberry Pi 5');
  await page.goBack();
  await page.goBack();
  await expect(page.locator('#part-heading')).toHaveText('RPLIDAR A2');
  await page.goForward();
  await page.goForward();
  await expect(page.locator('#part-heading')).toHaveText('Raspberry Pi 5');
  await page.getByRole('button', { name: 'Assembly', exact: true }).click();
  await page
    .getByRole('checkbox', { name: 'Expansion platform Proposal' })
    .check();
  await page
    .getByRole('button', { name: 'Detach platform', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Attach platform', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Detach platform', exact: true })
    .click();
  await expect(page.getByTestId('scene')).toHaveAttribute(
    'data-platform',
    'detached',
    { timeout: 15_000 },
  );
  await page.getByRole('button', { name: 'Reset view', exact: true }).click();
  await expect(page.getByTestId('scene')).toHaveAttribute(
    'data-platform',
    'detached',
  );
  await page
    .getByRole('button', { name: 'Attach platform', exact: true })
    .click();
  await expect(page.getByTestId('scene')).toHaveAttribute(
    'data-platform',
    'attached',
    { timeout: 15_000 },
  );
  await page
    .getByRole('checkbox', { name: 'Expansion platform Proposal' })
    .uncheck();
  await expect(page.getByTestId('scene')).toHaveAttribute(
    'data-platform',
    'absent',
  );
  expect(errors).toEqual([]);
});

test('document deep link, diagrams, image, internal anchor, download and modal focus', async ({
  page,
}) => {
  await page.goto('/#part=lidar&doc=overview%2Fruntime-walkthrough.md');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('.document-preview h1')).toHaveText(
    'Control and telemetry walkthrough',
  );
  await expect(page.locator('.diagram svg').first()).toBeVisible({
    timeout: 20_000,
  });
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Markdown source' }).click();
  expect((await download).suggestedFilename()).toBe('runtime-walkthrough.md');
  await page.getByRole('button', { name: 'Close project files' }).click();
  await expect(
    page.getByRole('button', { name: 'Project files', exact: true }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'About this model' }).click();
  await page.getByRole('link', { name: 'CAD geometry notes' }).click();
  await expect(page.locator('.document-preview h1')).toContainText('CAD');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
});

test('mobile layout, reduced motion and unknown docs remain readable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#part=imu');
  await expect(page.locator('#part-heading')).toHaveText('IMU');
  await expect(page.getByTestId('scene')).toHaveAttribute('data-ready', 'true');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole('button', { name: 'Assembly', exact: true }).click();
  await page
    .getByRole('checkbox', { name: 'Expansion platform Proposal' })
    .check();
  await page
    .getByRole('button', { name: 'Detach platform', exact: true })
    .click();
  await expect(page.getByTestId('scene')).toHaveAttribute(
    'data-platform',
    'detached',
  );
  await page
    .getByRole('button', { name: 'Project files', exact: true })
    .click();
  await page.getByRole('textbox', { name: 'Find a file' }).fill('pi/imu.md');
  await expect(page.locator('.file-row')).toHaveCount(1);
  await page.locator('.file-row').click();
  await expect(page.locator('.document-preview h1')).toBeVisible();
  await page.goto('/#doc=missing.md');
  await expect(
    page.getByRole('heading', { name: 'Outside this field guide' }),
  ).toBeVisible();
});

test('WebGL disabled and missing model preserve documentation', async ({
  browser,
}) => {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
    ) {
      if (type.startsWith('webgl') || type === 'experimental-webgl')
        return null;
      return Reflect.apply(original, this, [type]);
    } as typeof original;
  });
  const page = await context.newPage();
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: '3D unavailable' }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator('.scene-fallback img')
        .evaluate((image: HTMLImageElement) => image.naturalWidth),
    )
    .toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Components', exact: true }).click();
  await page.getByRole('button', { name: '01 RPLIDAR A2 Perception' }).click();
  await expect(page.locator('#part-heading')).toHaveText('RPLIDAR A2');
  await context.close();
  const missing = await browser.newPage();
  await missing.route('**/columbot-v3.glb', (route) => route.abort());
  await missing.goto('/');
  await expect(
    missing.getByRole('heading', { name: '3D unavailable' }),
  ).toBeVisible();
  await missing.close();
});
