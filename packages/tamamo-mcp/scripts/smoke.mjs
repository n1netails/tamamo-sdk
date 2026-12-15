// Starts the built server the way an MCP client does (stdio) and checks it answers, and that a live
// key stops it before it serves anything. Run after `npm run build`.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'cli.js');

const live = spawnSync(process.execPath, [cli], {
  env: { ...process.env, TAMAMO_SECRET_KEY: 'tm_live_sk_smoke' }, input: '', encoding: 'utf8', timeout: 10000,
});
if (live.status !== 2 || !/live key/.test(live.stderr)) {
  console.error('expected the live key to be refused with exit 2, got', live.status, live.stderr);
  process.exit(1);
}

const env = { ...process.env };
delete env.TAMAMO_SECRET_KEY;
const client = new Client({ name: 'smoke', version: '0' });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli], env, stderr: 'ignore' }));
const { tools } = await client.listTools();
const result = await client.callTool({ name: 'tamamo_search_docs', arguments: { query: 'simulate payment outcome' } });
await client.close();
const text = result.content?.[0]?.text ?? '';
if (tools.length < 8 || !/simulate/i.test(text)) {
  console.error('unexpected smoke result', tools.map((t) => t.name), text.slice(0, 500));
  process.exit(1);
}
console.log(`smoke ok: ${tools.length} tools, docs search answers, live key refused`);
