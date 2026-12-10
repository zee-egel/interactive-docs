import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

test('assembly retains saved placements, normals, source envelope and shaft axes', async () => {
  const data = readFileSync('public/models/columbot-v3.glb');
  const gltf = JSON.parse(
    data.subarray(20, 20 + data.readUInt32LE(12)).toString(),
  );
  expect(data.byteLength).toBeLessThan(400_000);
  const nodes = gltf.nodes.filter(
    (node: { mesh?: number }) => node.mesh !== undefined,
  );
  expect(nodes).toHaveLength(17);
  for (const mesh of gltf.meshes)
    expect(mesh.primitives[0].attributes.NORMAL).toBeDefined();
  const report = JSON.parse(
    readFileSync('public/models/assembly-v3-report.json', 'utf8'),
  );
  expect(report.sourceSha256).toBe(
    '5f501f3cb772940c9ac0e717675f8e3097df4e5743ae1546402e0667af0ae063',
  );
  expect(report.placementPolicy).toContain('never reapplied');
  [260, 254.223, 67.8].forEach((value, i) =>
    expect(report.assemblyEnvelopeMm[i]).toBeCloseTo(value, 2),
  );
  expect(report.sourceOverlaps).toHaveLength(3);
  for (const node of nodes) {
    expect(node.extras.partId).toBeTruthy();
    expect(node.matrix).toBeUndefined();
    const record = report.files.find(
      (item: { node: string }) => item.node === node.name,
    );
    const accessor =
      gltf.accessors[gltf.meshes[node.mesh].primitives[0].attributes.POSITION];
    record.renderBoundsM.forEach((bound: number[], side: number) =>
      bound.forEach((value, axis) => {
        expect((side ? accessor.max : accessor.min)[axis]).toBeCloseTo(
          value,
          6,
        );
      }),
    );
  }
  const source = ts.transpile(
    readFileSync('src/parts.ts', 'utf8')
      .replace(
        "import assembly from './assembly-v3.json';",
        `const assembly = ${readFileSync('src/assembly-v3.json', 'utf8')};`,
      )
      .replace(
        "export { default as wheelMounts } from './wheel-mounts.json';",
        `export const wheelMounts = ${readFileSync('src/wheel-mounts.json', 'utf8')};`,
      ),
    { module: ts.ModuleKind.ESNext },
  );
  const { wheelMounts, parts } = await import(
    `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`
  );
  expect(wheelMounts).toHaveLength(3);
  wheelMounts.forEach((mount: { shaft: number[]; angle: number }) => {
    expect(mount.shaft.every(Number.isFinite)).toBe(true);
    expect(mount.shaft[1]).toBeCloseTo(0.02515, 6);
    expect(Number.isFinite(mount.angle)).toBe(true);
  });
  expect(
    parts.find((part: { id: string }) => part.id === 'lidar').position[0],
  ).toBeCloseTo(0, 6);
});

test('desktop model, keyboard inspection, camera views and history', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByTestId('scene')).toHaveAttribute('data-ready', 'true');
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
  await page.getByRole('button', { name: 'Top', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Top', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Assembly', exact: true }).click();
  await expect(page.locator('.assembly-facts')).toContainText('17');
  await expect(page.locator('.assembly-panel')).toContainText(
    'Mecanum_assemblyv3.FCStd',
  );
  await expect(page.getByRole('button', { name: /Detach/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('document deep link, diagrams, download and modal focus', async ({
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
  await expect(page.locator('.document-preview h1')).toHaveText(
    'Columbot source-aligned assembly',
  );
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
});

test('mobile layout, reduced motion and unknown docs remain readable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#part=imu');
  await expect(page.locator('#part-heading')).toHaveText('IMU');
  await expect(page.locator('.part-detail')).toContainText(
    'Not present in the assembly CAD',
  );
  await expect(page.getByTestId('scene')).toHaveAttribute('data-ready', 'true');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const scene = await page.getByTestId('scene').boundingBox();
  const panel = await page.locator('.inspector').boundingBox();
  expect(scene!.y + scene!.height).toBeLessThanOrEqual(panel!.y + 1);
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
