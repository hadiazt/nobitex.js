import type { Currency, ISODateString, Monetary, MonetaryInput, OkResponse } from './common.js';

/** Internal-transfer conditions of one currency. */
export interface InternalTransferCurrency {
  /** Minimum amount. */
  min: Monetary;
  /** Maximum amount; `null` means no limit. */
  max: Monetary | null;
  /** Fee in the transferred currency, deducted from what the receiver gets. */
  fee: Monetary;
  /** Maximum number of decimals of the amount. */
  max_decimals: number;
}

/** `POST /users/wallets/internal-transfer-options` */
export interface InternalTransferCurrenciesResponse extends OkResponse {
  /** Keyed by currency, e.g. `btc`. Empty when internal transfers are unavailable to the user. */
  currencies: Record<string, InternalTransferCurrency>;
}

/** Parameters for `POST /users/wallets/internal-transfer-settings`. */
export interface InternalTransferSettingsParams {
  /** Whether senders may see the user's full name. */
  showFullName: boolean;
}

/** `POST /users/wallets/internal-transfer-settings` */
export interface InternalTransferSettingsResponse extends OkResponse {
  internalTransferConfigs: {
    /** 10-digit public id to share with senders (a string: it may start with `0`). */
    publicId: string;
    showFullName: boolean;
  };
}

/** The other party of an internal transfer. */
export interface InternalTransferParty {
  /** Full name, or `null` when the user hides it. */
  name: string | null;
  publicId: string | null;
}

/** `POST /v2/users/wallets/internal-transfer/resolve-target` */
export interface InternalTransferTargetResponse extends OkResponse {
  target: InternalTransferParty;
}

/** Parameters for `POST /v2/users/wallets/internal-transfer/request`. */
export interface CreateInternalTransferParams {
  /** Currency code, one of the keys of `internalTransfers.getCurrencies()`. */
  currency: Currency;
  /** Amount before the fee (the receiver gets `amount - fee`). */
  amount: MonetaryInput;
  /** The receiver's public id (a string: it may start with `0`). */
  target: string;
  /** Optional note, at most 1000 characters. */
  description?: string;
}

/** `POST /v2/users/wallets/internal-transfer/request` */
export interface CreateInternalTransferResponse extends OkResponse {
  /** Needed to confirm, cancel or look up the transfer. */
  trackingId: string;
  target: InternalTransferParty;
  createdAt: ISODateString;
  description: string;
}

/** An internal transfer as seen by the sender. */
export interface InternalTransferWithdrawal {
  trackingId: string;
  /** `new` (waiting for confirmation), `done` or `canceled`. */
  status: 'new' | 'done' | 'canceled';
  currency: string;
  /** Requested amount, before the fee. */
  amount: Monetary;
  /** Rial value of the requested amount when the transfer was created. */
  amountInRial: Monetary;
  target: InternalTransferParty & {
    /** Whether the receiver can currently receive internal transfers. */
    depositEnabled: boolean;
  };
  createdAt: ISODateString;
  confirmedAt: ISODateString | null;
  canceledAt: ISODateString | null;
  description: string | null;
}

/** `GET /v2/users/wallets/internal-transfer/withdraws/{trackingId}` */
export interface InternalTransferWithdrawalResponse extends OkResponse {
  transfer: InternalTransferWithdrawal;
}

/** An internal transfer as seen by the receiver. */
export interface InternalTransferDeposit {
  trackingId: string;
  currency: string;
  /** Received amount, after the fee. */
  amount: Monetary;
  /** Rial value of the amount requested by the sender when the transfer was created. */
  amountInRial: Monetary;
  source: InternalTransferParty;
  confirmedAt: ISODateString | null;
}

/** `GET /v2/users/wallets/internal-transfer/deposits/{trackingId}` */
export interface InternalTransferDepositResponse extends OkResponse {
  transfer: InternalTransferDeposit;
}
