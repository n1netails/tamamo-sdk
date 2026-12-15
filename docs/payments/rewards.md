# Rewards: let players earn your token

Tamamo Rewards gives your game a **rewards pool**: a supply of your token that players earn by playing
and can spend in your shop or withdraw to their wallet. You fund it, and so can anyone else - your
project page shows the pool with a **Fund the pool** button, so fans and communities can top it up.

## How it works

- **The pool is your wallet.** Use a wallet of its own, not your receiving wallet. Tamamo never holds
  the tokens; it keeps the ledger of what each player has earned.
- **Your server credits players.** Only your game's server knows what a player did, so only it can
  credit them, with your secret key. A game client must never credit itself.
- **Every credit is backed.** Tamamo checks each credit against your daily caps and against what the
  pool wallet actually holds, so you can never promise players more than is there.
- **Spending recycles.** A player who spends earned tokens on an item moves nothing on chain - the
  tokens stay in the pool for other players to earn.
- **Players can top up.** Where the deployment allows it, a player can add your token from their own
  wallet to their balance. It goes straight into the pool wallet, and they spend it like earned tokens.
- **You pay withdrawals.** A withdrawal waits for the delay you choose (time to spot abuse), then you
  pay it from the dashboard: Tamamo builds the transfer and your pool wallet signs it.

## Set it up

1. **Payments → Settings → Your token**: accept your token for the mode (rewards pay out in it).
2. **Payments → Rewards**: enter the pool wallet, caps (for example 50 per player per day, 5,000 for
   the whole pool), the smallest withdrawal and the delay. Switch the pool on.
3. Send tokens to the pool wallet - or use **Fund the pool** on your project page.

## Credit, spend, withdraw

```ts
import { TamamoServer } from '@tamamo/sdk/server';
const tamamo = new TamamoServer({ secretKey: process.env.TAMAMO_SECRET_KEY! });

// A daily check-in: the reference makes a retry safe, and one per player per day.
const day = new Date().toISOString().slice(0, 10);
await tamamo.rewards.credit({ playerId, amount: '10000000000', reference: `checkin:${playerId}:${day}` });

// Pay for an item with earned tokens, then grant it yourself.
await tamamo.rewards.spend({ playerId, productId: 'golden_hat', reference: `spend:${orderId}` });
grantItem(playerId, 'golden_hat');

// Withdraw everything to the player's wallet.
await tamamo.rewards.withdraw({ playerId, address, reference: `withdraw:${requestId}` });

// Show the balance.
const { balance, earnedToday, dailyCap } = await tamamo.rewards.player(playerId);
```

Amounts are base units as strings: with 9 decimals, `"10000000000"` is 10 tokens. Show
`balance.display` to players. Errors to handle: `REWARD_CAP_REACHED` (come back tomorrow),
`REWARD_POOL_EMPTY` (the pool needs funding), `REWARD_BALANCE_TOO_LOW`, `WITHDRAWAL_TOO_SMALL`.
`err.playerMessage` has a sentence for each.

## Let players top up from their wallet

Spending earned tokens is instant and free, but a player who has not earned enough has to wait. A
**top-up** lets them add tokens from their own wallet in one transaction, then spend from the balance
as often as they like:

```ts
// Your server: the player tapped "Add 1,000" and their wallet (TON Connect) is connected.
const { topup, transactionRequest } = await tamamo.rewards.topup({
  playerId, wallet: connectedAddress, amount: '1000000000000', reference: `topup:${playerId}:${tapId}`,
});
// Your client: tonConnectUI.sendTransaction(transactionRequest), then poll your server, which asks:
const { status, credited } = await tamamo.rewards.topupStatus(topup.id);   // 'pending' -> 'credited'
```

- The tokens go from the player's wallet **to the pool wallet**: never through Tamamo, never to your
  receiving wallet. The new balance is backed by tokens that are already in the pool.
- Tamamo credits what actually arrived, read from the chain. Nothing a client reports counts.
- Top-ups don't count against your daily caps, and the player can spend or withdraw them like
  anything else in their balance.
- Each top-up is one token transfer, and the player's wallet attaches about 0.05 GRAM for network fees
  (most of it comes back). Offer amounts large enough to be worth that, for example 1,000 or more of
  your token, rather than the price of one cheap item.
- `GET /api/v1/rewards/players/{playerId}` returns `topups: true` when the deployment allows them.

## Good practice

- Credit for things that are hard to fake at scale: daily check-ins, streaks, completed levels - never
  for anything a script can repeat freely.
- Keep the per-player cap small and the withdrawal delay at least a day while you learn how players
  behave. Reject suspicious withdrawals from the dashboard; the tokens return to the player's balance.
- Spending in your shop costs nothing on chain. Encourage it over withdrawing.

See the [API reference](/docs/payments/api-reference.md#rewards-secret-key) for every field.
