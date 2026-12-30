# Your game in the Tamamo player

Tamamo can play a browser game inside its own page, so a player can move from one game to the
next without leaving. Your game stays on your domain and your servers. Nothing is copied, proxied
or re-hosted, and you do not need an SDK to be listed or played.

This page is for a developer who wants their game to load inside the player, or wants to know why
it opens in a new tab instead.

## How a game gets there

1. **List your game.** Create a project on Tamamo in the Games category and set its **Browser game
   link** to the address where the game itself runs, over `https://`.
2. **Describe it.** In your page's edit panel, fill in Game details: genre, mechanics, typical
   session length, and whatever else you know. Everything is optional. Leave blank what you are
   not sure of.
3. **Tamamo checks whether it can be framed.** An operator loads your game inside the player. If
   it works, it is marked as playing inside Tamamo. You cannot set this yourself.

Until step 3 is done your game still appears in the feed. It opens in a new tab.

## What your site has to allow

A browser will only put your game in a frame if your server allows it.

- **Do not send** `X-Frame-Options: DENY` or `X-Frame-Options: SAMEORIGIN` on the game's page.
- **If you send** a `Content-Security-Policy` with `frame-ancestors`, include Tamamo and Telegram:

  ```
  Content-Security-Policy: frame-ancestors 'self' https://tamamogram.com https://www.tamamogram.com https://web.telegram.org
  ```

  `web.telegram.org` matters because Telegram Web runs Tamamo inside a frame of its own, and
  `frame-ancestors` is checked against every page above yours.

If your site refuses to be framed, Tamamo respects that. The game is marked as opening in a new
tab and is never embedded. There is no workaround and Tamamo will not look for one.

## What your game can do inside the frame

The frame is sandboxed. Your game **can**:

- run scripts and use its own cookies, `localStorage` and IndexedDB, on its own origin
- submit forms
- lock the pointer
- go fullscreen, use a gamepad, and start audio

Your game **cannot**:

- open pop-ups or new windows, including wallet or sign-in pop-ups
- navigate the page around it
- start downloads
- use the camera, microphone or location
- read anything belonging to Tamamo, including who the player is

**Selling with Tamamo Payments?** Then your game *can* open your players' wallets. TON Connect
opens a wallet by opening its link in a new window, so a game whose project has an active
publishable key may open pop-ups inside the player. Nothing else changes: it still cannot navigate
the page around it, and browsers only open a pop-up when the player taps something.

If your game needs something on the second list to work, tell us. It will be listed as opening in
a new tab, where none of these limits apply.

## Linking to a place inside your game

Whatever follows `#` in a player link is passed to your game's address. If your game reads
`https://your-game.example/#create`, then `https://tamamogram.com/play/your-game#create` opens it
there.

- Use letters, numbers and `. _ ~ = & / -`, up to 4,096 characters. Any other ending is dropped and
  your game opens as usual.
- If your **Browser game link** already has a `#` part, that one is kept.
- Treat it as untrusted input: anybody can write a link.

## Design notes

- **Fill the frame.** The player gives your game the whole area it has, at any size and in either
  orientation. Lay out to the size of your own window rather than a fixed resolution.
- **Fixed-size games.** If your page draws at one fixed size (a 360 × 640 canvas, say), enter that
  size as the game's width and height in its details. The player then makes the frame exactly
  that size and scales it to fit the screen, keeping its shape.
- **Phones.** On a phone a running game gets nearly the whole screen. Tamamo's controls sit in a
  bar at the bottom that the player can fold away.
- **Keyboard.** While your game has focus, every key press is yours. Tamamo's shortcuts only work
  when focus is outside the frame.
- **Loading.** Show something quickly. After 15 seconds without your page finishing loading, the
  player offers to open your game in a new tab or move on.

## Optional: tell the player what is happening

You do not need to do this. If you want Tamamo to know when your game has loaded or when a player
finishes it, your game can post messages to the page around it:

```js
window.parent.postMessage({ source: 'tamamo-game', type: 'loaded' }, 'https://tamamogram.com');
```

| `type` | Meaning |
|---|---|
| `loaded` | The game is ready to play. The player removes its loading screen. |
| `session_start` | A play session began. |
| `session_end` | A play session ended. |
| `level_completed` | The player finished a level. |
| `completed` | The player finished the game. |
| `custom` | Anything else. |

An optional `payload` can carry up to 2,000 characters of JSON.

Tamamo only listens to messages from one origin per game, which an operator sets after you ask.
Until it is set, nothing your game sends is read. Messages are reports. None of them can make
Tamamo do anything on the player's behalf, and Tamamo never sends your game a message.

## What Tamamo measures

If the deployment has tracking switched on, Tamamo counts how often your game is shown, opened and
skipped in its feed, and how long it is actively played inside the player. "Actively" means your
game has loaded, the page is visible, and the window has focus. You can see these figures for your
own game in your page's edit panel. They are not shown publicly and do not rank your game.

Tamamo cannot see what happens inside your game, and does not try to.
