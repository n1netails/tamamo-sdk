import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { CATALOG, newPlayer } from './catalog.js';

/**
 * A tiny JSON-file database, good enough for a demo. A real game uses its real database - the rules
 * below are what matters, and they translate directly into SQL (see /docs/payments/webhooks):
 *
 *   1. processedEvents is a set of Tamamo event ids: a redelivered event is recognised and ignored.
 *   2. grants is keyed by paymentId: one payment can never grant twice, even if the event set is lost.
 *   3. Both are written in the same save, so a crash cannot record one without the other.
 */
export class Store {
  constructor(file) {
    this.file = file;
    try {
      this.state = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      this.state = { players: {}, processedEvents: {}, grants: {} };
    }
  }

  player(id) {
    if (!this.state.players[id]) {
      this.state.players[id] = newPlayer(id);
      this.save();
    }
    return this.state.players[id];
  }

  addFish(id, count) {
    const player = this.player(id);
    player.fish += count;
    player.coins += count * (player.premium ? 2 : 1);
    this.save();
    return player;
  }

  /**
   * Apply a VERIFIED Tamamo webhook event. Returns what happened, for logging and tests.
   * Never call this with an event whose signature has not been checked.
   */
  applyEvent(event) {
    if (this.state.processedEvents[event.id]) {
      return 'duplicate_event';
    }
    let outcome = 'ignored';
    if (event.event === 'payment.confirmed') {
      const item = CATALOG[event.externalProductId];
      if (!event.playerId) {
        outcome = 'no_player';
      } else if (!item) {
        outcome = 'unknown_product';
      } else if (this.state.grants[event.paymentId]) {
        outcome = 'duplicate_payment';
      } else {
        item.grant(this.player(event.playerId));
        this.state.grants[event.paymentId] = {
          playerId: event.playerId,
          item: event.externalProductId,
          amount: event.amount,
          eventId: event.id,
          grantedAt: new Date().toISOString(),
        };
        outcome = 'granted';
      }
    }
    this.state.processedEvents[event.id] = { event: event.event, outcome, at: new Date().toISOString() };
    this.save();
    return outcome;
  }

  save() {
    mkdirSync(dirname(this.file), { recursive: true });
    const temp = `${this.file}.tmp`;
    writeFileSync(temp, JSON.stringify(this.state, null, 2));
    renameSync(temp, this.file);   // atomic replace: never a half-written file
  }
}
