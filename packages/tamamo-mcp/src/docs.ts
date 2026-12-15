import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The developer docs, bundled into the package at build time (scripts/copy-docs.mjs copies
 * apps/tamamo-web/public/docs). Searching a local copy keeps the server working offline and means an
 * agent reads Tamamo's own pages, never whatever a search engine returns for "tamamo payments".
 */
export interface DocSection {
  /** Page path as the site serves it, without `.md`: `payments/testing`. */
  page: string;
  heading: string;
  text: string;
}

export interface DocHit {
  page: string;
  heading: string;
  url: string;
  excerpt: string;
  score: number;
}

const SITE = 'https://tamamogram.com/docs/';

export class DocsIndex {
  private readonly pages = new Map<string, string>();
  private readonly sections: DocSection[] = [];

  constructor(dir: string) {
    for (const file of walk(dir)) {
      const page = relative(dir, file).split(sep).join('/').replace(/\.md$/, '');
      const markdown = readFileSync(file, 'utf8');
      this.pages.set(page, markdown);
      this.sections.push(...splitSections(page, markdown));
    }
  }

  get pageCount(): number {
    return this.pages.size;
  }

  list(): { page: string; title: string; url: string }[] {
    return [...this.pages.entries()]
      .map(([page, markdown]) => ({ page, title: firstHeading(markdown) ?? page, url: urlOf(page) }))
      .sort((a, b) => a.page.localeCompare(b.page));
  }

  read(page: string): { page: string; url: string; markdown: string } | undefined {
    const key = page.trim().replace(/^\/?(docs\/)?/, '').replace(/\.md$/, '');
    const markdown = this.pages.get(key);
    return markdown === undefined ? undefined : { page: key, url: urlOf(key), markdown };
  }

  /**
   * A plain term-frequency search: every word of the query that a section contains scores, more in
   * its heading than in its body. The docs are small (a few hundred sections), so this is instant
   * and needs no index format of its own.
   */
  search(query: string, limit = 5): DocHit[] {
    const terms = tokens(query);
    if (terms.length === 0) {
      return [];
    }
    const hits: DocHit[] = [];
    for (const section of this.sections) {
      const heading = section.heading.toLowerCase();
      const body = section.text.toLowerCase();
      let score = 0;
      let matched = 0;
      for (const term of terms) {
        const inHeading = heading.includes(term);
        const inBody = count(body, term);
        if (inHeading || inBody > 0) {
          matched++;
        }
        score += (inHeading ? 5 : 0) + Math.min(inBody, 5);
      }
      if (matched === 0) {
        continue;
      }
      // A section that has every word beats one that repeats a single word many times.
      score *= matched / terms.length;
      if (section.page === 'payments/api-reference') {
        score *= 1.2; // authoritative: the reference wins a tie
      }
      hits.push({
        page: section.page,
        heading: section.heading,
        url: urlOf(section.page) + anchorOf(section.heading),
        excerpt: excerpt(section.text, terms),
        score: Math.round(score * 100) / 100,
      });
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, Math.max(1, Math.min(limit, 20)));
  }
}

/**
 * Where the bundled docs are: `docs/` beside `dist/` in the package, else the repository's copy -
 * the web app's in the main repository, `docs/` at the root of the public mirror.
 */
export function defaultDocsDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    join(here, '..', 'docs'),
    join(here, '..', '..', '..', 'apps', 'tamamo-web', 'public', 'docs'),
    join(here, '..', '..', '..', 'docs'),
  ];
  const found = candidates.find((dir) => existsSync(dir) && statSync(dir).isDirectory());
  if (!found) {
    throw new Error(`Tamamo docs not found (looked in ${candidates.join(', ')}). Run npm run build.`);
  }
  return found;
}

function walk(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(path));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      files.push(path);
    }
  }
  return files.sort();
}

function splitSections(page: string, markdown: string): DocSection[] {
  const sections: DocSection[] = [];
  let heading = firstHeading(markdown) ?? page;
  let lines: string[] = [];
  let inFence = false;
  const flush = () => {
    const text = lines.join('\n').trim();
    if (text) {
      sections.push({ page, heading, text });
    }
    lines = [];
  };
  // \r?\n, not \n: a Windows checkout has CRLF docs, and `.` never matches \r, so with a bare \n
  // split no heading matches and every page collapses into a single section.
  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
    }
    const match = !inFence && /^(#{1,4})\s+(.*)$/.exec(line);
    if (match) {
      flush();
      heading = match[2].trim();
    } else {
      lines.push(line);
    }
  }
  flush();
  return sections;
}

function firstHeading(markdown: string): string | undefined {
  return /^#\s+(.*)$/m.exec(markdown)?.[1]?.trim();
}

function urlOf(page: string): string {
  return `${SITE}${page}.md`;
}

/** The anchor the docs site gives a heading; the same rule as `slugify` in the web app's markdown.ts. */
function anchorOf(heading: string): string {
  const slug = heading.toLowerCase().replace(/`/g, '').replace(/[^a-z0-9 _-]/g, '').trim().replace(/\s+/g, '-');
  return slug ? `#${slug}` : '';
}

function tokens(query: string): string[] {
  return [...new Set(query.toLowerCase().split(/[^a-z0-9_.-]+/).filter((t) => t.length >= 2))].slice(0, 12);
}

function count(haystack: string, needle: string): number {
  let n = 0;
  for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, at + needle.length)) {
    n++;
  }
  return n;
}

function excerpt(text: string, terms: string[], width = 600): string {
  const lower = text.toLowerCase();
  const first = Math.min(...terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0));
  const start = Number.isFinite(first) ? Math.max(0, first - 150) : 0;
  const slice = text.slice(start, start + width).trim();
  return (start > 0 ? '…' : '') + slice + (start + width < text.length ? '…' : '');
}
