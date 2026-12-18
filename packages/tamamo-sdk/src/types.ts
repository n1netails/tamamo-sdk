/**
 * Types for the Tamamo Payments API (v1). Every amount is a string of whole base units: nanograms
 * for GRAM (1 GRAM = 1_000_000_000, so "5000000000" is 5 GRAM), or the token's own base units for a
 * payment in a project's token (see `Payment.jetton.decimals`). Never use floating point for money.
 */

export type PaymentStatus =
  | 'created'
  | 'awaiting_wallet'
  | 'submitted'
  | 'confirming'
  | 'confirmed'
  | 'failed'
  | 'expired'
  | 'cancelled';

export type PaymentMode = 'test' | 'live';

/** A finished TON Connect `sendTransaction` request, built by Tamamo. Pass it to the wallet unchanged. */
export interface TransactionRequest {
  /** Unix seconds. The wallet refuses to send after this. */
  validUntil: number;
  /** TON Connect chain id: "-239" mainnet, "-3" testnet. */
  network: string;
  messages: Array<{
    /**
     * The game's receiving wallet - or, for a token payment, the payer's own jetton wallet, or for a
     * payment that mints an NFT, the project's collection contract.
     */
    address: string;
    /** Nanograms, as a string: the price, or for a token payment the GRAM attached for gas (mostly returned). */
    amount: string;
    /**
     * Base64 BOC: the text comment "Tamamo pay_..." that ties the transfer to the payment, or for a
     * token payment a jetton transfer carrying that comment.
     */
    payload: string;
    /**
     * Base64 BOC of a contract's StateInit, when the message deploys one (an NFT sale listing, or
     * a collection from the dashboard). Absent otherwise. Pass it to the wallet unchanged.
     */
    stateInit?: string;
  }>;
}

export interface Payment {
  id: string;
  object: 'payment';
  status: PaymentStatus;
  projectId: string;
  productId: string;
  externalProductId: string;
  productName: string;
  /** Nanograms - or, when `currency` is "JETTON", base units of the project's token. */
  amount: string;
  /** The same amount in GRAM, for display only, e.g. "5" or "2.5". Null for a token payment. */
  amountGram: string | null;
  /** "GRAM", or "JETTON" for a payment in the project's own token. */
  currency: 'GRAM' | 'JETTON';
  /** The token a "JETTON" payment is in; null for GRAM. */
  jetton: PaymentJetton | null;
  /**
   * For a product priced in a national currency: the price `amount` was converted from when the
   * payment was created, and the rate used (units of `currency` per GRAM). Null otherwise. The
   * player always pays `amount` GRAM; this never changes after creation.
   */
  fiat: FiatSnapshot | null;
  mode: PaymentMode;
  livemode: boolean;
  network: 'mainnet' | 'testnet';
  playerId: string | null;
  /**
   * "server" when your backend created the payment; "client" when a game client did (playerId is
   * then unverified); "site" when a buyer signed in with Telegram bought it on your Tamamogram page
   * (playerId is then your player id format filled in with their Telegram id).
   */
  createdVia: 'server' | 'client' | 'site';
  metadata: Record<string, unknown>;
  destination: string;
  /**
   * Tamamo's platform fee, or null when the payment has none. The player pays `amount` in total, in
   * one signed transaction: `developerAmount` to your wallet and `fee.amount` to Tamamo's.
   */
  fee: {
    amount: string;
    amountGram: string | null;
    developerAmount: string;
    developerAmountGram: string | null;
    destination: string;
    transactionHash: string | null;
  } | null;
  /** The comment the transfer must carry: "Tamamo pay_...". */
  reference: string;
  transaction: {
    hash: string;
    lt: string | null;
    at: string | null;
    payer: string | null;
    receivedAmount: string | null;
  } | null;
  /**
   * Present only while a GRAM payment is awaiting the wallet and not expired. Always null for a
   * token payment: its request depends on the paying wallet - `purchase()` fetches it once the
   * wallet is connected (or call `getTransaction`).
   */
  transactionRequest: TransactionRequest | null;
  /**
   * Present only when buying this product mints an NFT to the paying wallet (the product's
   * `mintAsNft` is on and the project has an active collection in this mode). Like a token payment,
   * `transactionRequest` is then null until the wallet is known: `purchase()` fetches it once the
   * wallet is connected (or call `getTransaction`). The first wallet asked for is fixed as `buyer`.
   */
  nft?: PaymentNft | null;
  failure: { code: string; message: string } | null;
  entitlementId: string | null;
  simulated: boolean;
  /** Returned only when the payment is created. Lets a game client follow this one payment. */
  clientSecret: string | null;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  confirmedAt: string | null;
}

/** The token a payment is in. */
export interface PaymentJetton {
  /** The token's minter (jetton master) address. */
  master: string;
  symbol: string;
  decimals: number;
  /** `amount` as a decimal in the token, for display, e.g. "150". */
  amountDisplay: string;
  /** Where a client asks for the request to sign, with the paying wallet's address. */
  transactionRequestPath: string;
}

/** The NFT a payment mints. */
export interface PaymentNft {
  /** The collection contract the wallet pays through (bounceable, e.g. "EQ..."). */
  collection: string;
  /** The wallet the mint is signed for (non-bounceable), or null until a wallet asks for the request. */
  buyer: string | null;
  /** Where a client asks for the request to sign, with the paying wallet's address. */
  transactionRequestPath: string;
}

/** A product's price in the project's token, for the mode of the key that listed it. */
export interface ProductJettonPrice {
  master: string;
  symbol: string;
  decimals: number;
  /** Base units. */
  price: string;
  /** For display, e.g. "150". */
  priceDisplay: string;
}

/** The national-currency price a payment's GRAM amount was converted from. */
export interface FiatSnapshot {
  /** ISO 4217, e.g. "USD". */
  currency: string;
  /** In the currency's units, e.g. "4.99". */
  amount: string;
  /** Units of `currency` per one GRAM - `amount / rate` is the GRAM price, rounded up. */
  rate: string;
  rateAt: string;
}

export interface Product {
  id: string;
  object: 'product';
  externalProductId: string;
  name: string;
  description: string | null;
  /** Where Tamamo serves the product's picture, or null. Set with `products.setImage`. */
  imageUrl: string | null;
  /** "gram" for a fixed GRAM price; "fiat" for a price in a national currency, converted per payment. */
  pricing: 'gram' | 'fiat';
  /**
   * Nanograms. For a "fiat" product, what a payment created now would ask - indicative only, and
   * null when no current exchange rate is available.
   */
  price: string | null;
  /** For display only, e.g. "5". Null exactly when `price` is. */
  priceGram: string | null;
  currency: 'GRAM';
  /** For a "fiat" product, its price, e.g. "4.99". Null otherwise. */
  fiatPrice: string | null;
  /** For a "fiat" product, an ISO 4217 code such as "USD". Null otherwise. */
  fiatCurrency: string | null;
  /**
   * A second price in the project's token, in its base units; null when it sells for GRAM only. For
   * a discount product it is what a payment created now would ask, or null when there is no current
   * pool price.
   */
  jettonPrice: string | null;
  /** "fixed", "discount" (a percent off the GRAM price at the pool price) or null for no token price. */
  jettonPricing?: 'fixed' | 'discount' | null;
  /** For a discount product, how much cheaper than GRAM, e.g. "25". Null otherwise. */
  jettonDiscountPercent?: string | null;
  /** That price with its token, when this key's mode accepts one; null otherwise. */
  jetton: ProductJettonPrice | null;
  status: 'active' | 'archived';
  /**
   * Whether buying it mints an NFT to the paying wallet (switched on by the project owner in the
   * dashboard). It does only while the project has an active NFT collection for the payment's mode.
   */
  mintAsNft?: boolean;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

/**
 * A game item minted as an NFT (TEP-62), as Tamamogram's marketplace lists it. Addresses are
 * user-friendly: contracts bounceable ("EQ..."), wallets non-bounceable ("UQ...").
 */
export interface NftItem {
  address: string;
  collection: string;
  index: number;
  network: 'mainnet' | 'testnet';
  /** The wallet holding it, or a sale contract's address while it is listed. Null if not read yet. */
  owner: string | null;
  name: string | null;
  description: string | null;
  imageUrl: string | null;
  /** The product it was minted for, `prod_...`; null if Tamamo cannot tell. */
  productId: string | null;
  externalProductId: string | null;
  project: { slug: string; name: string; iconUrl: string | null };
  /** Resale royalty to the creator, in basis points (500 = 5%). */
  royaltyBps: number;
  mintedAt: string;
  /** Its active listing, or null. */
  listing: NftListing | null;
}

/** A fixed-price resale on Tamamogram. Amounts are nanograms. */
export interface NftListing {
  id: string;
  status: 'pending' | 'active' | 'sold' | 'cancelled';
  price: string;
  priceGram: string;
  feeAmount: string;
  royaltyAmount: string;
  sellerReceives: string;
  seller: string;
  saleAddress: string;
  createdAt: string;
  item: NftItem;
}

export interface Entitlement {
  id: string;
  object: 'entitlement';
  paymentId: string;
  productId: string;
  externalProductId: string;
  playerId: string | null;
  mode: PaymentMode;
  grantedAt: string;
  revokedAt: string | null;
  /**
   * The wallet that paid, as the chain recorded it (non-bounceable, e.g. "UQ..."), or null for a
   * payment in a token or a simulated one. Deliver by wallet only after the player proves it is
   * theirs: see `walletProofs`.
   */
  wallet: string | null;
  /** "tamamogram" when bought on your Tamamogram page; "api" for anything your game started. */
  source: 'tamamogram' | 'api';
  /**
   * The NFT this purchase minted, or null for an ordinary purchase. The item is the buyer's on
   * chain and can be resold, so a game that grants it for as long as it is held should check who
   * holds it now rather than rely on `wallet`. Absent from an API older than NFTs.
   */
  nft?: EntitlementNft | null;
}

/** The NFT behind an entitlement. */
export interface EntitlementNft {
  /** The project's collection contract (bounceable, e.g. "EQ..."). */
  collection: string;
  /** The wallet the item was minted to (non-bounceable, e.g. "UQ..."). */
  buyer: string;
}

/** A nonce for TON Connect's `tonProof`. Single use, valid for ten minutes. */
export interface WalletProofChallenge {
  object: 'wallet_proof_challenge';
  payload: string;
  expiresAt: string;
}

/** `ton_proof` as TON Connect returns it in `wallet.connectItems.tonProof.proof`. */
export interface TonProofInput {
  timestamp: number;
  domain: { lengthBytes: number; value: string };
  payload: string;
  signature: string;
}

export interface WalletProof {
  object: 'wallet_proof';
  /** Non-bounceable, the same form as `Entitlement.wallet`. */
  address: string;
  addressRaw: string;
  verified: true;
}

export interface List<T> {
  object: 'list';
  data: T[];
  hasMore: boolean;
  total: number | null;
}

export type WebhookEventType = 'payment.confirmed' | 'payment.failed' | 'payment.expired' | 'webhook.test';

/** The body Tamamo POSTs to your webhook endpoint. */
export interface WebhookEvent {
  /** Stable across retries. Deduplicate on it. */
  id: string;
  event: WebhookEventType;
  createdAt: string;
  livemode: boolean;
  mode: PaymentMode;
  projectId: string;
  paymentId?: string;
  status?: PaymentStatus;
  productId?: string;
  externalProductId?: string;
  productName?: string;
  amount?: string;
  currency?: 'GRAM' | 'JETTON';
  /** Present only for a payment in the project's token; `amount` is then in its base units. */
  jetton?: { master: string; symbol: string; decimals: number; amount: string };
  /** Present only for a product priced in a national currency. `amount` above is still the GRAM paid. */
  fiat?: { currency: string; amount: string; rate: string };
  /** Present only when the payment carried a platform fee. Nanograms, inside `amount`. */
  fee?: { amount: string; developerAmount: string };
  playerId?: string | null;
  createdVia?: 'server' | 'client' | 'site';
  metadata?: Record<string, unknown>;
  entitlementId?: string | null;
  transaction?: {
    hash: string;
    lt: string | null;
    payer: string | null;
    receivedAmount: string | null;
    network: 'mainnet' | 'testnet';
  } | null;
  failure?: { code: string; message: string } | null;
  simulated?: boolean;
  message?: string;
}

/** Where the client-side purchase flow is, for showing the player what is happening. */
export type PurchaseStage =
  | 'creating_payment'
  | 'connecting_wallet'
  | 'awaiting_wallet_confirmation'
  | 'processing'
  | 'confirmed'
  | 'failed'
  | 'cancelled'
  | 'expired';

/**
 * A token amount in Tamamo Rewards: `units` is the token's base units as a string of digits (do
 * arithmetic on it with BigInt, never Number), `display` the same amount as a decimal for players.
 */
export interface RewardAmount {
  units: string;
  display: string;
}

export interface RewardToken {
  master: string;
  symbol: string;
  decimals: number;
}

/** `topup`: tokens the player sent from their own wallet into the pool. */
export type RewardEntryKind = 'credit' | 'spend' | 'withdrawal' | 'release' | 'topup';

/** One change to a player's balance. Negative for spends and withdrawals. */
export interface RewardEntry {
  object: 'reward_entry';
  kind: RewardEntryKind;
  playerId: string;
  amount: RewardAmount;
  /** Your reference; null for entries Tamamo wrote itself (withdrawals and their releases). */
  reference: string | null;
  reason: string | null;
  productId: string | null;
  createdAt: string;
}

export type RewardWithdrawalStatus = 'requested' | 'sent' | 'cancelled' | 'rejected';

export interface RewardWithdrawal {
  id: string;
  object: 'reward_withdrawal';
  playerId: string;
  address: string;
  amount: RewardAmount;
  status: RewardWithdrawalStatus;
  reference: string;
  /** The earliest the project owner can pay it. */
  availableAt: string;
  sentAt: string | null;
  createdAt: string;
}

/** What a credit or spend returns: the entry and the player's balance after it. */
export interface RewardChange {
  object: 'reward_change';
  entry: RewardEntry;
  balance: RewardAmount;
  /** True when this reference was already recorded and nothing new happened. */
  replayed: boolean;
}

export interface RewardWithdrawalResult {
  object: 'reward_withdrawal_result';
  withdrawal: RewardWithdrawal;
  balance: RewardAmount;
  replayed: boolean;
}

export interface RewardPlayer {
  object: 'reward_player';
  playerId: string;
  token: RewardToken;
  balance: RewardAmount;
  earnedToday: RewardAmount;
  /** Null when the pool has no per-player daily cap. */
  dailyCap: RewardAmount | null;
  minWithdrawal: RewardAmount;
  withdrawalDelaySeconds: number;
  recent: RewardEntry[];
  withdrawals: RewardWithdrawal[];
  /** Whether players can add tokens from their own wallet (`rewards.topup`) on this deployment. */
  topups: boolean;
}

export type RewardTopupStatus = 'pending' | 'credited';

/**
 * A player adding tokens from their own wallet to their balance. The player's wallet sends
 * `amount` to `wallet` (the pool's) with `comment`; Tamamo credits what arrives, read from the chain.
 */
export interface RewardTopup {
  id: string;
  object: 'reward_topup';
  playerId: string;
  status: RewardTopupStatus;
  /** What the player meant to send. */
  amount: RewardAmount;
  /** What has arrived and been added to their balance. */
  credited: RewardAmount;
  wallet: string;
  comment: string;
  reference: string;
  transactionHash: string | null;
  creditedAt: string | null;
  createdAt: string;
}

export interface RewardTopupResult {
  object: 'reward_topup_result';
  topup: RewardTopup;
  /** The transfer for the player's wallet to sign (TON Connect `sendTransaction`); null once credited. */
  transactionRequest: TransactionRequest | null;
  replayed: boolean;
}

/** A project's public rewards pool, as its page shows it. */
export interface RewardPool {
  object: 'reward_pool';
  mode: 'test' | 'live';
  network: 'mainnet' | 'testnet';
  wallet: string;
  token: RewardToken;
  balance: RewardAmount | null;
  contributed: RewardAmount;
  contributors: number;
  earned: RewardAmount;
  spent: RewardAmount;
  players: number;
  recent: { sender: string | null; amount: RewardAmount; comment: string | null; transactionHash: string; receivedAt: string }[];
  top: { wallet: string; amount: RewardAmount }[];
}

/** A game badge. Generic badges are awarded by Tamamo; custom ones by your server. */
export interface Badge {
  object: 'badge';
  id: string;
  key: string;
  kind: 'generic' | 'custom';
  name: string;
  description: string | null;
  imageUrl: string | null;
  enabled: boolean;
  /** Whether it can be awarded now. */
  awardable: boolean;
  /** Hidden by Tamamo's moderators: it does not show to players. */
  hidden: boolean;
  archivedAt: string | null;
}

/** A custom badge to make with `badges.create`. */
export interface BadgeInput {
  /** Lowercase letters, digits, `-` and `_`; what your server awards it by. */
  key: string;
  name: string;
  description?: string;
}

export interface BadgeAward {
  object: 'badge_award';
  /** The badge's key. */
  badge: string;
  mode: 'test' | 'live';
  playerId: string;
  telegramId: string | null;
  /** Whether the player has signed in to Tamamo yet. An award waits for their first sign-in. */
  onTamamo: boolean;
  awardedAt: string;
  /** From `award`: false when the player already had the badge. */
  created?: boolean | null;
}

export interface BadgeRevocation {
  object: 'badge_award_revocation';
  badge: string;
  revoked: boolean;
}
