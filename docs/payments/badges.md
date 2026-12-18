# Badges: let players show what they did in your game

Players collect **badges** from the games they play on Tamamo. Each badge shows on the player's
profile with your game's name and art, and your game page lists every badge it offers and how many
people have earned it. There are two kinds:

- **Generic badges** are Tamamo's own, the same on every game. You switch each one on and can give it
  your own art. Tamamo awards them from what the player did on Tamamo, so they need no code.
- **Custom badges** are yours: a name, a description and art you choose, awarded by your game's
  server with your secret key.

You can also **pay GRAM** for a custom badge or for Supporter. That part is optional; see
[GRAM rewards](#gram-rewards).

## Generic badges

| Key | Badge | Earned when the player |
| --- | --- | --- |
| `tamamo.library` | In my library | adds your game to their Tamamo library |
| `tamamo.comment` | Commenter | comments on your game's page (a comment that is still up) |
| `tamamo.first-play` | First play | plays your game in Tamamo's player for a minute |
| `tamamo.long-play` | One hour | plays your game in Tamamo's player for an hour in total |
| `tamamo.supporter` | Supporter | buys an item from your game with GRAM, on Tamamogram or in the game |

Switch them on in **Payments → Badges**. Switching one on awards everyone who already qualifies within
a minute or so; switching it off stops new awards, and badges already earned stay. Supporter counts a
purchase made in your game only when its player id names a Telegram account through your project's
**player id format** (Payments → Settings, for example `tg_{telegramId}`).

## Custom badges

Create them in **Payments → Badges**, or from your server with your secret key: a key (lowercase
letters, digits, `-` and `_`, up to 40 characters, fixed once made), a name, a description and
optionally art (a PNG or JPEG; Tamamo re-encodes and hosts it). A game can have up to 30 custom
badges, archived ones included. Archiving a badge stops new awards; the ones earned stay on
profiles. Archiving is final, so it is only in the dashboard.

Making them with the API suits a game with many badges, or one that keeps its badge list in code.
Badges belong to the game, not to a mode, so a test key and a live key make and change the same
ones. Picture uploads share the game's hourly allowance with item pictures.

```ts
import { readFile } from 'node:fs/promises';

const have = new Set((await tamamo.badges.list()).map((b) => b.key));
if (!have.has('first-boss')) {
  await tamamo.badges.create({ key: 'first-boss', name: 'First Boss', description: 'Beat the first boss.' });
  await tamamo.badges.setImage('first-boss', await readFile('art/first-boss.png'));
}
```

Award a badge from your server when the player earns it. The award is safe to repeat: a second award
of the same badge to the same player answers the first (`created: false`).

```ts
import { TamamoServer } from '@tamamo/sdk/server';
const tamamo = new TamamoServer({ secretKey: process.env.TAMAMO_SECRET_KEY! });

// The player beat the first boss.
await tamamo.badges.award('first-boss', { playerId });

// Or name them by Telegram id.
await tamamo.badges.award('first-boss', { telegramId: 123456789 });

// What they already have from your game, generic badges included.
const earned = await tamamo.badges.awards({ playerId });

// Took one by mistake? Take it back (and any unpaid GRAM claim with it).
await tamamo.badges.revoke('first-boss', { playerId });
```

Send **either** `telegramId` **or** `playerId`. A `playerId` works only when it fits your player id
format, because Tamamo puts the badge on the Telegram account it names. A player who has not signed in
to Tamamo yet keeps the badge, and it appears on their profile when they do.

A test key's awards are test awards: they show in the dashboard's test view and never on profiles or
your game page. Live awards are the ones players see.

Never award a badge because the game client said so. Award it where your server saw the thing happen,
the same rule as crediting rewards.

## GRAM rewards

You can attach GRAM to a custom badge or to Supporter. The other generic badges can't carry GRAM:
following, commenting and a minute of play are easy to repeat with spare accounts.

- **The fund is your wallet.** In **Payments → Badges → GRAM rewards**, enter a wallet of its own (not
  the one that receives payments), an optional daily budget and a review window (24 hours by default,
  up to 720). Send GRAM to it, or use **Top up**. Tamamo reads the balance and never holds the GRAM.
- **Set an amount per badge.** Changing it affects later claims; claims already made keep their amount.
- **Players claim on Tamamo.** A player with a live award claims the badge's reward from their
  profile, to a wallet they have linked to their Tamamo account. Each player and each wallet is paid
  once per badge. A claim is accepted only while the fund holds enough GRAM for everything owed and
  today's budget has room, so you never owe more than the wallet holds.
- **You review, then pay.** A claim waits out the review window. Reject one that looks like abuse
  (give a reason; the player sees it). When claims are due, **Pay** builds one transaction for a batch
  of them; your fund wallet signs it with TON Connect, and Tamamo marks them sent.
- **Only live, mainnet.** Test awards never earn GRAM.

Taking a badge back (`revoke`) rejects its unpaid claim. A paid claim stays paid.

## Errors

| Code | Status | Meaning |
| --- | --- | --- |
| `BADGES_DISABLED` | 404 | Badges are not enabled on this deployment. |
| `BADGE_NOT_FOUND` | 404 | Your project has no badge with that key. |
| `BADGE_KEY_TAKEN` | 409 | You already have a badge with that key. |
| `BADGE_LIMIT_REACHED` | 409 | You have as many custom badges as allowed (archived ones count). |
| `BADGE_NOT_AWARDABLE` | 409 | The badge is archived, hidden, or a generic badge Tamamo awards itself. |
| `PLAYER_NOT_RESOLVABLE` | 400 | Tamamo can't tell which Telegram account the player is. Send `telegramId`, or set your player id format. |
| `BADGE_REWARDS_DISABLED` | 404 | GRAM rewards for badges are not enabled on this deployment. |
| `BADGE_REWARD_NOT_ALLOWED` | 409 | Only custom badges and Supporter can carry GRAM. |
| `BADGE_REWARD_FUND_REQUIRED` | 409 | Set up the reward fund before giving a badge an amount. |

The full endpoint list is in the [API reference](/docs/payments/api-reference.md#badges-secret-key).
