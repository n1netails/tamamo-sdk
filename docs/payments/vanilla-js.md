# Vanilla JS (no framework, no bundler)

Use an ES module build from a CDN, or serve `node_modules/@tamamo/sdk/dist` yourself.

```html
<div id="shop">
  <div class="item">
    <h3>Expansion Pack</h3>
    <p>10 GRAM</p>
    <div id="buy-expansion"></div>
  </div>
  <p id="status"></p>
</div>

<script type="module">
  import { TonConnectUI } from 'https://esm.sh/@tonconnect/ui@2';
  import { Tamamo } from 'https://esm.sh/@tamamo/sdk';
  import { mountBuyButton } from 'https://esm.sh/@tamamo/sdk/ui';

  const tonConnectUI = new TonConnectUI({ manifestUrl: 'https://your-game.example/tonconnect-manifest.json' });
  const tamamo = new Tamamo({ publishableKey: 'tm_test_pk_...', tonConnectUI });

  mountBuyButton(document.querySelector('#buy-expansion'), {
    tamamo,
    label: 'Buy for 10 GRAM',
    createPayment: () =>
      fetch('/api/shop/buy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: 'dlc_expansion_01' }),
      }).then((r) => r.json()),
    onConfirmed: () => location.reload(),   // or refresh inventory from your server
  });
</script>
```

`mountBuyButton` renders the button and a small dialog that walks the player through
**Connect your wallet → Confirm the payment in your wallet → Processing your payment… → Payment
confirmed ✓**, and shows a plain-language message on failure.

Prefer your own UI? Call `tamamo.purchase({ ..., onStage })` and render each stage yourself - see
[JavaScript](/docs/payments/javascript).

Canvas / engine games (Phaser, PixiJS, Three.js, Godot web export): call `tamamo.purchase()` from your
in-game button handler and pause input while it runs. Wallet dialogs are HTML overlays above the
canvas.

The complete runnable version of this page is `examples/tamamo-payments-demo`.
