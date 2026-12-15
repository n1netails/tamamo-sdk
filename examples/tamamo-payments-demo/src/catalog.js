/**
 * The game's items, keyed by the externalProductId used in Tamamo.
 *
 * This is the one place that maps "what Tamamo says was bought" to "what the game gives". Prices
 * live in Tamamo (scripts/setup-products.js creates them); the game never decides what something
 * costs, so a modified client cannot change a price.
 */
export const CATALOG = {
  expansion_pack: {
    name: 'Expansion Pack: Frozen Lake',
    description: 'DLC - a new lake with 12 new fish.',
    priceGram: '10',
    grant: (player) => { player.unlocked.push('frozen_lake'); },
  },
  golden_rod: {
    name: 'Golden Fishing Rod',
    description: 'Cosmetic - your rod shines like the sun.',
    priceGram: '5',
    grant: (player) => { player.cosmetics.push('golden_rod'); },
  },
  coins_1000: {
    name: '1,000 Coins',
    description: 'In-game currency.',
    priceGram: '2',
    grant: (player) => { player.coins += 1000; },
  },
  shadow_knight: {
    name: 'Shadow Knight',
    description: 'Character - a mysterious angler.',
    priceGram: '25',
    grant: (player) => { player.characters.push('shadow_knight'); },
  },
  premium_pass: {
    name: 'Premium Game Pass',
    description: 'Game access - double catches forever.',
    priceGram: '15',
    grant: (player) => { player.premium = true; },
  },
};

export function newPlayer(id) {
  return { id, coins: 0, fish: 0, unlocked: [], cosmetics: [], characters: [], premium: false };
}
