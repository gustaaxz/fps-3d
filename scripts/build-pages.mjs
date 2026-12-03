import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const output = join(root, 'dist');

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

await cp(join(root, 'client'), join(output, 'client'), {
  recursive: true,
  filter: (source) => !['_diag.html', '_light.html'].includes(basename(source)),
});
await cp(join(root, 'shared'), join(output, 'shared'), { recursive: true });
await mkdir(join(output, 'server'), { recursive: true });

for (const file of ['room.js', 'gamePlayer.js', 'combat.js']) {
  await cp(join(root, 'server', file), join(output, 'server', file));
}

await mkdir(join(output, 'vendor'), { recursive: true });
for (const file of ['three.module.js', 'three.core.js']) {
  await cp(join(root, 'node_modules', 'three', 'build', file), join(output, 'vendor', file));
}

const sourceHtml = await readFile(join(root, 'client', 'index.html'), 'utf8');
const pagesHtml = sourceHtml.replace(
  '</head>',
  '    <meta name="neon-breach-mode" content="training" />\n  </head>'
);
await writeFile(join(output, 'index.html'), pagesHtml);
await writeFile(join(output, '.nojekyll'), '');

console.log(`GitHub Pages files prepared at ${output}`);
