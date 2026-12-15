import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { TamamoServer, TamamoError, constructWebhookEvent } from '@tamamo/sdk/server';
import { CATALOG } from './catalog.js';
import { Store } from './store.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const sdkDist = join(root, 'node_modules', '@tamamo', 'sdk', 'dist');

/**
 * The demo game's backend. Plain node:http so there is nothing to learn but the payment flow:
 *
 *   POST /api/shop/buy          create a Tamamo payment for the signed-in player (secret key)
 *   POST /api/tamamo/webhook    verify the signature, grant the item exactly once
 *   GET  /api/me                the player's inventory - the game shows this, not client state
 */
export function createApp(env = process.env, options = {}) {
  const config = {
    secretKey: env.TAMAMO_SECRET_KEY ?? '',
    webhookSecret: env.TAMAMO_WEBHOOK_SECRET ?? '',
    publishableKey: env.TAMAMO_PUBLISHABLE_KEY ?? '',
    projectId: env.TAMAMO_PROJECT_ID ?? '',
    apiBaseUrl: env.TAMAMO_API_URL ?? 'https://tamamogram.com',
    publicUrl: (env.PUBLIC_URL ?? 'http://localhost:3000').replace(/\/$/, ''),
  };
  const store = options.store ?? new Store(join(root, 'data', 'game.json'));
  const tamamo = config.secretKey
    ? new TamamoServer({ secretKey: config.secretKey, apiBaseUrl: config.apiBaseUrl, fetch: options.fetch })
    : null;

  return createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    try {
      // ---- Tamamo webhook: raw body, verify, grant once ------------------------------------
      if (req.method === 'POST' && url.pathname === '/api/tamamo/webhook') {
        const raw = await readBody(req);
        let event;
        try {
          event = constructWebhookEvent(raw, req.headers['tamamo-signature'], config.webhookSecret);
        } catch (error) {
          console.warn('Rejected webhook:', error.message);
          return send(res, 400, { error: 'invalid signature' });
        }
        const outcome = store.applyEvent(event);
        console.log(`Webhook ${event.id} ${event.event} -> ${outcome}`);
        return send(res, 200, { received: true, outcome });
      }

      // ---- Demo sign-in. A real game uses its own auth; Tamamo only needs a stable player id.
      if (req.method === 'POST' && url.pathname === '/api/login') {
        const id = `player_${randomBytes(6).toString('hex')}`;
        store.player(id);
        res.setHeader('Set-Cookie', `player=${id}; Path=/; HttpOnly; SameSite=Lax`);
        return send(res, 200, { playerId: id });
      }

      if (req.method === 'GET' && url.pathname === '/config') {
        // Only values that are safe in a browser. Never the secret key or the webhook secret.
        return send(res, 200, {
          publishableKey: config.publishableKey,
          projectId: config.projectId,
          apiBaseUrl: config.apiBaseUrl,
          manifestUrl: `${config.publicUrl}/tonconnect-manifest.json`,
          catalog: Object.fromEntries(Object.entries(CATALOG).map(([id, item]) =>
            [id, { name: item.name, description: item.description }])),
        });
      }

      if (req.method === 'GET' && url.pathname === '/tonconnect-manifest.json') {
        return send(res, 200, {
          url: config.publicUrl,
          name: 'Tamamo Fishing (demo)',
          iconUrl: 'https://tamamogram.com/tamamo-icon-512.png',
        });
      }

      const playerId = cookie(req, 'player');

      if (req.method === 'GET' && url.pathname === '/api/me') {
        if (!playerId) return send(res, 401, { error: 'not signed in' });
        return send(res, 200, store.player(playerId));
      }

      if (req.method === 'POST' && url.pathname === '/api/fish') {
        if (!playerId) return send(res, 401, { error: 'not signed in' });
        return send(res, 200, store.addFish(playerId, 1));
      }

      // ---- Create a payment for the signed-in player -----------------------------------------
      if (req.method === 'POST' && url.pathname === '/api/shop/buy') {
        if (!playerId) return send(res, 401, { error: 'not signed in' });
        if (!tamamo) return send(res, 500, { error: 'TAMAMO_SECRET_KEY is not set on the server' });
        const body = JSON.parse((await readBody(req)) || '{}');
        if (!CATALOG[body.productId]) return send(res, 400, { error: 'unknown product' });
        try {
          const payment = await tamamo.payments.create({ productId: body.productId, playerId });
          // The client gets exactly what it needs to pay this one payment, and nothing else.
          return send(res, 200, { id: payment.id, clientSecret: payment.clientSecret });
        } catch (error) {
          const code = error instanceof TamamoError ? error.code : 'INTERNAL_ERROR';
          return send(res, 502, { error: code, message: error.message });
        }
      }

      // ---- Static files: the game, and the SDK's browser build ------------------------------
      if (req.method === 'GET' && url.pathname.startsWith('/sdk/')) {
        return serveFile(res, sdkDist, url.pathname.slice('/sdk/'.length));
      }
      if (req.method === 'GET') {
        return serveFile(res, join(root, 'public'), url.pathname === '/' ? 'index.html' : url.pathname.slice(1));
      }
      send(res, 404, { error: 'not found' });
    } catch (error) {
      console.error(error);
      send(res, 500, { error: 'internal error' });
    }
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 1_000_000) {
        reject(new Error('body too large'));
        req.destroy();
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function cookie(req, name) {
  const match = new RegExp(`(?:^|; )${name}=([^;]+)`).exec(req.headers.cookie ?? '');
  return match ? decodeURIComponent(match[1]) : null;
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

async function serveFile(res, base, relative) {
  const path = normalize(join(base, relative));
  if (!path.startsWith(base)) {
    return send(res, 403, { error: 'forbidden' });
  }
  try {
    const content = await readFile(path);
    res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' });
    res.end(content);
  } catch {
    send(res, 404, { error: 'not found' });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  createApp().listen(port, () => {
    console.log(`Tamamo Fishing demo on http://localhost:${port}`);
    if (!process.env.TAMAMO_SECRET_KEY) console.warn('TAMAMO_SECRET_KEY is not set - buying will fail. See README.');
  });
}
