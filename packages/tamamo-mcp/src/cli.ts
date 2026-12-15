#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { KeyRefused, createTamamoMcpServer } from './server.js';
import { VERSION } from './version.js';

// stdout carries the protocol, so anything for a person goes to stderr.
async function main(): Promise<void> {
  if (process.argv.includes('--version')) {
    process.stderr.write(`${VERSION}\n`);
    return;
  }
  const server = createTamamoMcpServer({
    secretKey: process.env.TAMAMO_SECRET_KEY,
    apiBaseUrl: process.env.TAMAMO_API_BASE_URL,
  });
  await server.connect(new StdioServerTransport());
  if (!process.env.TAMAMO_SECRET_KEY?.trim()) {
    process.stderr.write('tamamo-mcp: no TAMAMO_SECRET_KEY set; only the docs and status tools will work.\n');
  }
}

main().catch((cause) => {
  if (cause instanceof KeyRefused) {
    process.stderr.write(`tamamo-mcp: ${cause.message}\n`);
    process.exit(2);
  }
  process.stderr.write(`tamamo-mcp: ${cause instanceof Error ? cause.stack : String(cause)}\n`);
  process.exit(1);
});
