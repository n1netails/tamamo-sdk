# NFTs: sell game items players can own and resell

Tamamo can sell a game item as a **standard TON NFT** (TEP-62/64, with TEP-66 royalties). The player
pays once, the item is minted to the wallet that paid, and from then on it is theirs: they can keep
it, send it to a friend or resell it on [tamamogram.com/nfts](/nfts), and you earn a royalty on every
resale. Your game checks who holds the item, so it moves with its owner.

NFTs are available where the deployment turns them on: `GET /api/config` returns
`"nftMarketplace": true`. **The collection, item and sale contracts are Tamamo's own and have not
been audited yet.**

## How it works

- **One collection per game.** You deploy it once per mode from the payments dashboard. Its payout
  wallet is your receiving wallet for that mode, and you choose the resale royalty (up to 10% by
  default). Both are fixed for good once it is deployed.
- **You pick which items are NFTs.** Mark a product "Mint as NFT". Everything else sells as an
  ordinary item, exactly as before.
- **The purchase mints.** The player's wallet sends the price plus 0.1 GRAM for the mint (the unused
  part comes back) to your collection. In that one transaction the collection mints the NFT to the
  buyer, sends your share to your wallet and Tamamo's fee to Tamamo's. Tamamo never holds the money.
- **Confirmed like any payment.** You get the usual `payment.confirmed` webhook and an entitlement,
  both with `nft: { collection, buyer }`.
- **Resales pay you.** When a player resells the item on Tamamogram, the sale contract pays your
  royalty, Tamamo's fee and the seller in the same transaction that hands over the NFT.
- **Metadata comes from your product.** Each NFT's name, description and picture are served by
  Tamamo from the product, so wallets and marketplaces show what you sell.

## Set it up

1. In the payments dashboard, **Products → NFT items**: choose the royalty, connect the wallet that
   signs and press **Create collection**. It shows as `pending`, then `active` once Tamamo sees it on
   chain.
2. In the products table, switch on **Mint as NFT** for each item (`mintAsNft` on dashboard product
   create/update).
   Only GRAM-priced products can be minted: a token payment for one is refused with
   `CURRENCY_UNAVAILABLE`. Until the collection is active they sell as ordinary items.
3. Sell it the usual way. `Tamamo.purchase()` connects the wallet and sends the minting request, so
   your purchase code does not change:

```ts
import { Tamamo } from '@tamamo/sdk';
const tamamo = new Tamamo({
  publishableKey: 'tm_live_pk_...',
  tonConnectManifestUrl: 'https://your-game.example/tonconnect-manifest.json',
});

const result = await tamamo.purchase({ createPayment: () => yourServer.buy('golden_rod') });
// result.payment.nft is { collection, buyer } when the item was minted as an NFT.
// Grant the item on your server, from the webhook, as with any purchase.
```

A player can also buy the item on your Tamamogram page. Your game gets the same webhook.

## Make it look like a collectible

Telegram's gifts move, sit on coloured backdrops and carry small symbols. Your items can too. In the
products table, press **NFT look** next to an item's **Mint as NFT** switch:

- **Animation:** upload a Lottie file, `.json` or Telegram's `.tgs`, up to 1 MB and 60 seconds. It
  plays on the item's Tamamogram page, on its tile when hovered, and in wallets that play Telegram
  gifts, because the NFT's metadata names it in the same `lottie` field. Tamamo removes fonts and
  expressions from the file, so nothing in it can run code or load anything.
- **Video:** for art a Lottie cannot carry, such as a rendered scene, upload an MP4 in the same place
  instead: H.264, up to 5 MB and 60 seconds, played muted and in a loop. On phones it also plays in the
  marketplace while its tile is on screen, so keep it small. Make it square, and make
  the item's picture its first frame. An item has one animation, so a video replaces a Lottie and the
  other way round. The metadata names it as `animation_url` and `content_url`.
- **Backdrop:** two colours, one in the middle fading to one at the edges.
- **Symbol:** a small PNG or JPEG, such as your game's logo, repeated faintly across the backdrop.

Every copy of an item looks the same: there is no random rarity, because a paid mint whose look is
left to chance would be a loot box. Changes reach NFTs already minted, since their metadata is served
live, though a wallet may show the old look for a while. Wallets show one still picture, so Tamamo
draws the backdrop, symbols and the item's picture into it; Tamamogram draws the backdrop live
behind the animation.

### Traits

Give a product an `nftAttributes` object in its metadata to show traits such as rarity on the item's
page and in every wallet:

```ts
await tamamo.products.update('ember_holo', {
  metadata: { nftAttributes: { Rarity: 'Mythic', Finish: 'Holographic' } },
});
```

Up to 12, each name and value a short text or a number (64 characters). `nftAttributes` is the only
part of a product's metadata that is ever public.

## Mint something the player already has

Some items should not be for sale to anyone who finds them: a card a player pulled, a fish they
caught. Under **NFT look → Who can sell it**, tick **Only my game's server** (`serverOnly` on dashboard
product create/update). The item then leaves your shop, the **Mint new** shelf and
`GET /api/v1/client/products`, and a payment for it can be created only with your secret key.
Anything else answers `SECRET_KEY_REQUIRED`. Your server checks that the player has the item, creates
the payment, and gives the client its `id` and `clientSecret`; `purchase()` does the rest. Players
resell what they minted like any other NFT.

To show these items on your page without selling them, turn on **Settings → Items on your Tamamo page →
Also show items only my game's server can sell**. Your **Shop** tab then has a gallery of them, with their
animations, rarity and price to mint, that sends people into your game. It is off until you choose it,
so nothing you are keeping secret appears by itself.

## Give the item to whoever holds it

An NFT can change hands, so grant the item to the wallet that **holds it now**, not to the player who
first bought it. Wallet addresses are public, so first prove the player controls the wallet with
TON Connect's `ton_proof`, then read what it holds:

```ts
import { TamamoServer } from '@tamamo/sdk/server';
const tamamo = new TamamoServer({ secretKey: process.env.TAMAMO_SECRET_KEY! });

// 1. Before the player connects: a challenge for TON Connect.
const { payload } = await tamamo.walletProofs.challenge();
// Client: tonConnectUI.setConnectRequestParameters({ state: 'ready', value: { tonProof: payload } });

// 2. After they connect: check the proof the wallet signed for your site.
const { address } = await tamamo.walletProofs.verify({
  address: account.address,
  proof: wallet.connectItems.tonProof.proof,
  domains: ['fishing.example'],
});

// 3. What that wallet holds from your game right now.
const held = await tamamo.nfts.items({ owner: address, project: 'my-game', limit: 100 });
const owned = new Set(held.map((item) => item.externalProductId ?? item.productId));
```

Check again when the player comes back rather than granting the item for good: once they sell or
send it, it is no longer in their wallet. While a player has the item listed for sale, the sale
contract holds it, so it is not in their wallet either.

`tamamo.entitlements.list({ wallet: address })` is different: it lists what that wallet **paid
for**, NFTs and ordinary items alike. Use it to restore ordinary purchases; for NFTs, use
`nfts.items` so a resold item follows its new owner.

## Fees and the marketplace

- `GET /api/config` publishes `"nftFeeBps"`: Tamamo's fee on a mint and on a resale, in basis points
  of the price (the same rate as the payment fee).
- Every item you switch to "Mint as NFT" also shows under **Mint new** on
  [tamamogram.com/nfts](/nfts), as long as your items show on your project page. Players mint it
  there with the same purchase as on your page; it needs site checkout to be bought there, and links
  to your page otherwise.
- Players list, buy and cancel on [tamamogram.com/nfts](/nfts). The marketplace also takes any other
  standard TON NFT, such as a Getgems item or a Telegram gift, and plays its animation where it has
  one.
- The marketplace endpoints, item and listing shapes are in the
  [API reference](/docs/payments/api-reference), under "Game items as NFTs" and "NFT marketplace".

## Test it first

A test-mode collection is deployed on testnet: deploy one, mark a product and buy it with a testnet
wallet before you turn it on for live players. Tamamogram's marketplace trades live-mode items on
mainnet.
