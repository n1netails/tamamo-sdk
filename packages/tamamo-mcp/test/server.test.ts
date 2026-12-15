import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import { checkSecretKey, createTamamoMcpServer, DocsIndex, KeyRefused, VERSION, type TamamoMcpOptions } from '../src/server.js';
import { fakeApi } from './fake-api.js';

// The source docs: the web app's copy in the main repository, docs/ at the root of the public mirror.
const DOCS = [
  join(__dirname, '..', '..', '..', 'apps', 'tamamo-web', 'public', 'docs'),
  join(__dirname, '..', '..', '..', 'docs'),
].find((dir) => existsSync(dir))!;
const TEST_KEY = 'tm_test_sk_abc123';

async function connect(options: TamamoMcpOptions) {
  const server = createTamamoMcpServer({ docsDir: DOCS, ...options });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const text = (result.content as { type: string; text: string }[])[0].text;
    return { isError: Boolean(result.isError), text, data: text.startsWith('{') ? JSON.parse(text) : undefined };
  };
  return { client, call };
}

describe('the key check', () => {
  it('refuses live keys, publishable keys and anything that is not a test secret key', () => {
    expect(() => checkSecretKey('tm_live_sk_abc')).toThrow(KeyRefused);
    expect(() => checkSecretKey('tm_live_pk_abc')).toThrow(/live key/);
    expect(() => checkSecretKey('tm_test_pk_abc')).toThrow(/publishable/);
    expect(() => checkSecretKey('sk_live_stripe')).toThrow(KeyRefused);
    expect(checkSecretKey(' tm_test_sk_abc ')).toEqual({ kind: 'test', key: 'tm_test_sk_abc' });
    expect(checkSecretKey(undefined)).toEqual({ kind: 'none' });
    expect(checkSecretKey('')).toEqual({ kind: 'none' });
  });

  it('will not build a server around a live key', () => {
    expect(() => createTamamoMcpServer({ secretKey: 'tm_live_sk_abc', docsDir: DOCS })).toThrow(KeyRefused);
  });

  it('stops every keyed tool when the API says the key is not in test mode', async () => {
    const api = fakeApi({ mode: 'live' });
    const { call } = await connect({ secretKey: TEST_KEY, fetch: api.fetch });
    const result = await call('tamamo_list_products');
    expect(result.isError).toBe(true);
    expect(result.data.error.code).toBe('LIVE_KEY_REFUSED');
    expect(api.requests.map((r) => r.path)).toEqual(['/api/v1/project']);
    // and stays stopped, without asking again
    expect((await call('tamamo_create_test_payment', { productId: 'golden_rod' })).data.error.code).toBe('LIVE_KEY_REFUSED');
    expect(api.requests).toHaveLength(1);
  });
});

describe('the tools', () => {
  it('lists the tools with annotations that say which ones change anything', async () => {
    const { client } = await connect({ secretKey: TEST_KEY, fetch: fakeApi().fetch });
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'tamamo_archive_test_product', 'tamamo_create_test_payment', 'tamamo_create_test_product', 'tamamo_get_payment',
      'tamamo_go_live_checklist', 'tamamo_list_entitlements', 'tamamo_list_products', 'tamamo_read_doc', 'tamamo_search_docs', 'tamamo_simulate_payment',
      'tamamo_status',
    ]);
    const readOnly = tools.filter((t) => t.annotations?.readOnlyHint).map((t) => t.name).sort();
    expect(readOnly).toEqual(['tamamo_get_payment', 'tamamo_go_live_checklist', 'tamamo_list_entitlements', 'tamamo_list_products', 'tamamo_read_doc',
      'tamamo_search_docs', 'tamamo_status']);
  });

  it('searches and reads the bundled docs without a key', async () => {
    const { call } = await connect({ fetch: fakeApi().fetch });
    const search = await call('tamamo_search_docs', { query: 'simulate underpay' });
    expect(search.data.results[0].heading).toMatch(/simulat/i);
    expect(search.data.results.map((r: { page: string }) => r.page)).toContain('payments/testing');
    expect(search.data.results[0].url).toMatch(/^https:\/\/tamamogram\.com\/docs\/payments\/[a-z-]+\.md#[a-z0-9_-]+$/);
    const page = await call('tamamo_read_doc', { page: 'payments/api-reference' });
    expect(page.text).toContain('# Tamamo Payments API reference');
    const list = await call('tamamo_read_doc');
    expect(list.data.pages.map((p: { page: string }) => p.page)).toContain('ai-integration');
    expect((await call('tamamo_read_doc', { page: '../../etc/passwd' })).isError).toBe(true);
  });

  it('reports status without a key and says what to set', async () => {
    const { call } = await connect({ fetch: fakeApi().fetch });
    const status = await call('tamamo_status');
    expect(status.data.deployment.paymentsEnabled).toBe(true);
    expect(status.data.key).toBeNull();
    expect((await call('tamamo_list_products')).data.error.code).toBe('CONFIGURATION_ERROR');
  });

  it('runs a purchase end to end in test mode', async () => {
    const api = fakeApi();
    const { call } = await connect({ secretKey: TEST_KEY, fetch: api.fetch, apiBaseUrl: 'https://tamamo.test/' });

    const status = await call('tamamo_status');
    expect(status.data.project).toMatchObject({ mode: 'test', readyForPayments: true, receivingWalletSet: true });

    const created = await call('tamamo_create_test_payment', { productId: 'golden_rod', playerId: 'player_1' });
    expect(created.data.payment).toMatchObject({ status: 'awaiting_wallet', amount: '5000000000', playerId: 'player_1' });
    expect(created.data.payment).not.toHaveProperty('clientSecret');

    const simulated = await call('tamamo_simulate_payment', { paymentId: created.data.payment.id });
    expect(simulated.data.payment).toMatchObject({ status: 'confirmed', simulated: true });

    const owned = await call('tamamo_list_entitlements', { playerId: 'player_1' });
    expect(owned.data.entitlements).toHaveLength(1);
    expect(owned.data.entitlements[0].paymentId).toBe(created.data.payment.id);

    const underpaid = await call('tamamo_create_test_payment', { productId: 'golden_rod', playerId: 'player_1' });
    const failed = await call('tamamo_simulate_payment', { paymentId: underpaid.data.payment.id, outcome: 'underpay' });
    expect(failed.data.payment).toMatchObject({ status: 'failed', failure: { code: 'TRANSACTION_MISMATCH' } });
    expect((await call('tamamo_get_payment', { paymentId: underpaid.data.payment.id })).data.payment.status).toBe('failed');

    // the mode is asked once, and every call names the MCP server
    expect(api.requests.filter((r) => r.path === '/api/v1/project')).toHaveLength(1);
    for (const request of api.requests) {
      expect(request.headers.get('User-Agent')).toBe(`tamamo-mcp/${VERSION}`);
      expect(request.headers.get('X-Tamamo-Client')).toBe(`tamamo-mcp/${VERSION}`);
    }
  });

  it('archives only the products it created', async () => {
    const api = fakeApi();
    const { call } = await connect({ secretKey: TEST_KEY, fetch: api.fetch });
    const made = await call('tamamo_create_test_product', { name: 'Test Rod', priceGram: '0.5', externalProductId: 'test_rod' });
    expect(made.data.product).toMatchObject({ price: '500000000', createdByThisServer: true });

    const refused = await call('tamamo_archive_test_product', { productId: 'golden_rod' });
    expect(refused.data.error.code).toBe('FORBIDDEN');
    expect(api.products.find((p) => p.id === 'prod_REAL')).toMatchObject({ status: 'active' });

    const archived = await call('tamamo_archive_test_product', { productId: 'test_rod' });
    expect(archived.data.product.status).toBe('archived');
  });

  it('will not archive a test product from an earlier run, or one the developer changed', async () => {
    const api = fakeApi();
    const first = await connect({ secretKey: TEST_KEY, fetch: api.fetch });
    await first.call('tamamo_create_test_product', { name: 'Kept Rod', priceGram: '1', externalProductId: 'kept_rod' });
    const changed = await first.call('tamamo_create_test_product', { name: 'Test Rod', priceGram: '1', externalProductId: 'test_rod' });
    api.products.find((p) => p.id === changed.data.product.id)!.name = 'Silver Rod';
    const renamed = await first.call('tamamo_archive_test_product', { productId: 'test_rod' });
    expect(renamed.data.error).toMatchObject({ code: 'FORBIDDEN', message: expect.stringMatching(/renamed or repriced/) });

    // a new run of the server, against the same project
    const second = await connect({ secretKey: TEST_KEY, fetch: api.fetch });
    const earlier = await second.call('tamamo_archive_test_product', { productId: 'kept_rod' });
    expect(earlier.data.error).toMatchObject({ code: 'FORBIDDEN', message: expect.stringMatching(/this run/) });
    expect(api.products.filter((p) => p.status === 'archived')).toHaveLength(0);
  });

  it('gives the go-live checklist in order, without a key and without changing anything', async () => {
    const { call } = await connect({});
    const plain = await call('tamamo_go_live_checklist');
    expect(plain.isError).toBe(false);
    expect(plain.data.steps.map((s: { id: string }) => s.id)).toEqual([
      'finish_testing', 'review_products', 'live_receiving_wallet', 'live_keys', 'live_webhook', 'live_token',
      'live_nft_collection', 'security_check', 'swap_env',
    ]);
    expect(plain.data.fromTestData).toBeNull();
    expect(plain.data.cannotSee).toMatch(/cannot see live-mode settings/);
    for (const url of plain.data.docs) expect(url).toMatch(/^https:\/\/tamamogram\.com\/docs\/payments\/.+\.md#[a-z0-9_-]+$/);
  });

  it('points the checklist at test products this server made, reading only', async () => {
    const api = fakeApi();
    const { call } = await connect({ secretKey: TEST_KEY, fetch: api.fetch });
    await call('tamamo_create_test_product', { name: 'Test Rod', priceGram: '0.5', externalProductId: 'test_rod' });
    api.products.push({ id: 'prod_NFT', object: 'product', externalProductId: 'nft_hat', name: 'Gift Hat', pricing: 'gram',
      price: '1000000000', priceGram: '1', status: 'active', metadata: {}, mintAsNft: true });
    const before = api.requests.length;

    const checklist = await call('tamamo_go_live_checklist');
    expect(checklist.data.fromTestData).toMatchObject({
      activeProducts: 3,
      activeProductsMadeByThisServer: [{ name: 'Test Rod' }],
      productsMintedAsNft: [{ id: 'prod_NFT', name: 'Gift Hat' }],
    });
    const step = (id: string) => checklist.data.steps.find((s: { id: string }) => s.id === id);
    expect(step('review_products').fromTestData.join(' ')).toMatch(/Test Rod/);
    expect(step('live_nft_collection').fromTestData.join(' ')).toMatch(/Gift Hat/);
    expect(step('live_keys').fromTestData).toBeUndefined();
    expect(api.requests.slice(before).every((r) => r.method === 'GET')).toBe(true);
    expect(api.products.filter((p) => p.status === 'archived')).toHaveLength(0);
  });

  it('passes API errors through with their codes', async () => {
    const { call } = await connect({ secretKey: TEST_KEY, fetch: fakeApi().fetch });
    const missing = await call('tamamo_create_test_payment', { productId: 'nope' });
    expect(missing).toMatchObject({ isError: true });
    expect(missing.data.error.code).toBe('INVALID_PRODUCT');
  });
});

it('splits docs with Windows line endings into sections', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tamamo-docs-'));
  writeFileSync(join(dir, 'page.md'), '# Page\r\n\r\nIntro.\r\n\r\n## Simulating outcomes\r\n\r\nCall simulate.\r\n');
  const hits = new DocsIndex(dir).search('simulating');
  expect(hits[0].heading).toBe('Simulating outcomes');
});

it('keeps VERSION equal to package.json', () => {
  const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'));
  expect(VERSION).toBe(pkg.version);
});

// The MCP Registry refuses a server.json whose name is not the npm package's mcpName, and lists
// whatever version server.json says - so a bump that misses either file publishes a stale entry.
it('keeps server.json in step with package.json for the MCP Registry', () => {
  const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'));
  const server = JSON.parse(readFileSync(join(__dirname, '..', 'server.json'), 'utf8'));
  expect(server.name).toBe(pkg.mcpName);
  expect(server.version).toBe(pkg.version);
  expect(server.description.length).toBeLessThanOrEqual(100);
  expect(server.packages).toEqual([
    expect.objectContaining({ registryType: 'npm', identifier: pkg.name, version: pkg.version }),
  ]);
});
