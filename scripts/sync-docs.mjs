import { readFile, writeFile, mkdir, copyFile, stat } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const source = path.resolve(
  process.env.ROBOT_SOURCE || path.join(root, '../h-robo-twin-rsl'),
);
const docs = path.join(source, 'docs');
const output = path.join(root, 'public/content');
await mkdir(output, { recursive: true });
const nav = await readFile(path.join(source, 'mkdocs.yml'), 'utf8');
const index = [];
let folder = 'Project guide';
for (const line of nav.split('\n')) {
  const group = line.match(/^    - ([^:]+):\s*$/);
  if (group) folder = group[1];
  const item = line.match(/^\s+- ([^:]+): ([\w/.-]+\.md)$/);
  if (item) index.push({ title: item[1], path: item[2], folder });
}
// Explicit public additions only. Never copy teamdocs, local profiles or repo globs.
index.push({
  title: 'Geometry & model notes',
  path: 'model-notes.md',
  folder: 'Hardware and firmware',
});
index.push(
  {
    title: 'Three-wheel kinematics',
    path: 'hardware/Mecanum wheel kinematics.md',
    folder: 'Hardware and firmware',
  },
  {
    title: 'Motor measurement record',
    path: 'hardware/motor-testing/2026-11-09/README.md',
    folder: 'Hardware and firmware',
  },
  {
    title: 'Acceleration measurements',
    path: 'hardware/motor-testing/2026-11-09/acceleration/README.md',
    folder: 'Hardware and firmware',
  },
  {
    title: 'Loaded drive measurements',
    path: 'hardware/motor-testing/2026-11-09/loaded-drive/README.md',
    folder: 'Hardware and firmware',
  },
  {
    title: 'SLAM floor benchmark',
    path: 'deployment/benchmarks/2026-11-23-slam-floor/README.md',
    folder: 'Deployment',
  },
  {
    title: 'Performance benchmark record',
    path: 'deployment/benchmarks/2026-11-09/README.md',
    folder: 'Deployment',
  },
  {
    title: 'TCP server protocol',
    path: 'tcp-server-design.md',
    folder: 'Architecture',
  },
);
const approved = new Set(index.map((item) => item.path));
const broken = [];
const assets = new Set();
for (const item of index) {
  const local =
    item.path === 'model-notes.md'
      ? path.join(root, 'MODEL-NOTES.md')
      : path.join(docs, item.path);
  let text;
  try {
    text = await readFile(local, 'utf8');
  } catch {
    broken.push({
      from: 'mkdocs.yml',
      target: item.path,
      reason: 'Missing source',
    });
    continue;
  }
  for (const match of text.matchAll(
    /!?\[[^\]]*\]\(([^\s)]+)(?:\s+"[^"]*")?\)/g,
  )) {
    const ref = match[1];
    if (item.path === 'model-notes.md' && ref === '../models/cad-report.json')
      continue;
    if (/^(https?:|mailto:|#)/.test(ref)) continue;
    const target = path.posix.normalize(
      path.posix.join(
        path.posix.dirname(item.path),
        decodeURIComponent(ref.split('#')[0]),
      ),
    );
    if (target.startsWith('../') || path.isAbsolute(target)) {
      broken.push({
        from: item.path,
        target: ref,
        reason: 'Outside public documentation',
      });
      continue;
    }
    if (target.endsWith('.md')) {
      if (!approved.has(target))
        broken.push({
          from: item.path,
          target: ref,
          reason: 'Not in curated public index or missing source',
        });
      continue;
    }
    try {
      const file = path.join(docs, target);
      if (!(await stat(file)).isFile()) throw new Error('Not file');
      if (!/\.(png|jpe?g|webp|svg|pdf|FCStd|csv|drawio)$/i.test(target))
        throw new Error('Unapproved asset type');
      await mkdir(path.dirname(path.join(output, target)), { recursive: true });
      await copyFile(file, path.join(output, target));
      assets.add(target);
    } catch {
      broken.push({
        from: item.path,
        target: ref,
        reason: 'Missing or unapproved reference',
      });
    }
  }
  await mkdir(path.dirname(path.join(output, item.path)), { recursive: true });
  await writeFile(path.join(output, item.path), text);
}
// Used by the WebGL fallback and geometry comparisons, not referenced by current nav.
for (const name of [
  'Mecanum_drive_layout_labeledv2.png',
  'Mecanum_drive_layout_top.png',
  'Mecanum_drive_layout_side.png',
]) {
  await copyFile(
    path.join(docs, 'assets', name),
    path.join(output, 'assets', name),
  );
}
await writeFile(
  path.join(output, 'index.json'),
  JSON.stringify(index, null, 2),
);
await writeFile(
  path.join(output, 'references.json'),
  JSON.stringify({ assets: [...assets], broken }, null, 2),
);
console.log(
  `${index.length} approved documents; ${assets.size} assets; ${broken.length} unresolved references. See public/content/references.json.`,
);
