// Copies the developer docs into the package, so the published server searches Tamamo's own pages
// offline. The site serves the same files (apps/tamamo-web/public/docs), so they never disagree.
// In the public mirror of this package (scripts/mirror-public.sh) the same files sit in docs/ at
// the mirror's root instead.
import { cpSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const candidates = [
  join(root, '..', '..', 'apps', 'tamamo-web', 'public', 'docs'),
  join(root, '..', '..', 'docs'),
];
const source = candidates.find((dir) => existsSync(dir));
if (!source) {
  throw new Error(`Docs not found (looked in ${candidates.join(', ')})`);
}
const target = join(root, 'docs');
rmSync(target, { recursive: true, force: true });
cpSync(source, target, { recursive: true, filter: (path) => !/\.[^/]+$/.test(path) || path.endsWith('.md') });
console.log(`copied docs to ${target}`);
