// The game client. It shows what the server says the player owns, and it never grants anything
// itself: a purchase resolving here only means "go and ask the server again".
import { TonConnectUI } from 'https://esm.sh/@tonconnect/ui@2';
import { Tamamo, TamamoError, stageLabel } from '/sdk/index.js';

const $ = (id) => document.getElementById(id);
const config = await fetch('/config').then((r) => r.json());

let me = await fetch('/api/me').then((r) => (r.ok ? r.json() : null));
if (!me) {
  await fetch('/api/login', { method: 'POST' });
  me = await fetch('/api/me').then((r) => r.json());
}

const tonConnectUI = new TonConnectUI({ manifestUrl: config.manifestUrl, buttonRootId: 'ton-connect' });
let tamamo = null;
try {
  tamamo = new Tamamo({
    publishableKey: config.publishableKey,
    projectId: config.projectId || undefined,
    apiBaseUrl: config.apiBaseUrl,
    tonConnectUI,
  });
  $('mode').textContent = tamamo.mode === 'test'
    ? 'Test mode: pay with free testnet GRAM.'
    : 'Live mode: real GRAM.';
} catch (error) {
  $('mode').textContent = `Payments are not configured: ${error.message}`;
}

function render() {
  $('player').textContent = `Playing as ${me.id}${me.premium ? ' · ⭐ Premium' : ''}`;
  $('fish').textContent = me.fish;
  $('coins').textContent = me.coins.toLocaleString();
  const owned = [...me.cosmetics, ...me.characters, ...me.unlocked];
  $('owned').textContent = owned.length ? `Owned: ${owned.join(', ')}` : '';
  $('lake').textContent = me.cosmetics.includes('golden_rod') ? '🌊✨' : '🌊';
}

$('cast').onclick = async () => {
  me = await fetch('/api/fish', { method: 'POST' }).then((r) => r.json());
  render();
};

async function loadShop() {
  const shop = $('shop');
  if (!tamamo) return;
  let products;
  try {
    products = await tamamo.getProducts();
  } catch (error) {
    shop.textContent = `Could not load the shop: ${error.message}`;
    return;
  }
  shop.replaceChildren();
  for (const product of products.filter((p) => config.catalog[p.externalProductId])) {
    const card = document.createElement('div');
    card.className = 'item';
    card.innerHTML = '<h3></h3><p class="desc"></p><p class="price"></p><button type="button">Buy with GRAM</button>';
    card.querySelector('h3').textContent = product.name;
    card.querySelector('.desc').textContent = config.catalog[product.externalProductId].description;
    card.querySelector('.price').textContent = `${product.priceGram} GRAM`;
    card.querySelector('button').onclick = () => buy(product.externalProductId, card.querySelector('button'));
    shop.appendChild(card);
  }
}

const STEPS = ['connecting_wallet', 'awaiting_wallet_confirmation', 'processing', 'confirmed'];

async function buy(productId, button) {
  button.disabled = true;
  openDialog();
  try {
    await tamamo.purchase({
      // The server creates the payment for the signed-in player, so it knows whom to grant.
      createPayment: async () => {
        const response = await fetch('/api/shop/buy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ productId }),
        });
        const body = await response.json();
        if (!response.ok) throw new TamamoError(body.error ?? 'INTERNAL_ERROR', body.message ?? 'Could not start the purchase');
        return body;
      },
      onStage: (stage) => updateDialog(stage),
    });
    updateDialog('confirmed');
    // The webhook delivers the item on the server; give it a moment, then show what the server says.
    for (let i = 0; i < 10; i++) {
      const before = JSON.stringify(me);
      me = await fetch('/api/me').then((r) => r.json());
      if (JSON.stringify(me) !== before) break;
      await new Promise((r) => setTimeout(r, 1500));
    }
    render();
    closeDialog('Item delivered! 🎉', true);
  } catch (error) {
    closeDialog(error instanceof TamamoError ? error.playerMessage : 'Something went wrong. Please try again.', false);
  } finally {
    button.disabled = false;
  }
}

function openDialog() {
  $('overlay').hidden = false;
  $('dialog-close').hidden = true;
  $('dialog-title').className = 'dialog-title';
  updateDialog('creating_payment');
}

function updateDialog(stage) {
  $('dialog-title').textContent = stageLabel(stage);
  const index = STEPS.indexOf(stage);
  $('steps').replaceChildren(...STEPS.map((step, i) => {
    const li = document.createElement('li');
    li.textContent = `${i < index || stage === 'confirmed' ? '✓' : i === index ? '●' : '○'} ${stageLabel(step)}`;
    li.className = i <= index ? 'on' : '';
    return li;
  }));
}

function closeDialog(message, ok) {
  $('dialog-title').textContent = message;
  $('dialog-title').className = `dialog-title ${ok ? 'good' : 'bad'}`;
  $('dialog-close').hidden = false;
}
$('dialog-close').onclick = () => ($('overlay').hidden = true);

render();
loadShop();
