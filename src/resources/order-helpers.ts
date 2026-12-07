import { CLIENT_ORDER_ID_MAX_LENGTH } from '../constants.js';
import type {
  MonetaryInput,
  OcoParams,
  OrderExecutionParam,
  OrderExecutionParams,
} from '../types/index.js';
import { toPositiveMonetaryString } from '../utils/format.js';
import { assertNonEmptyString, assertOneOf, ensure } from '../utils/validation.js';

/** Accepted `execution` values. */
export const ORDER_EXECUTIONS: readonly OrderExecutionParam[] = [
  'limit',
  'market',
  'stop_limit',
  'stop_market',
];
/** Accepted order sides. */
export const ORDER_SIDES = ['buy', 'sell'] as const;
/** Accepted `tradeType` filter values. */
export const TRADE_TYPES = ['spot', 'margin'] as const;

/** Characters allowed in a `clientOrderId`. */
const CLIENT_ORDER_ID_PATTERN = /^[A-Za-z0-9-]+$/;

function isOco(params: OrderExecutionParams | OcoParams): params is OcoParams {
  const mode = (params as { mode?: unknown }).mode;
  if (mode === undefined || mode === 'default') return false;
  assertOneOf(mode, 'mode', ['default', 'oco'] as const);
  return true;
}

/** Options for {@link buildPriceFields}. */
export interface PriceFieldOptions {
  /** Send `execution: "limit"` with OCO orders (required by the margin endpoints). */
  ocoExecution?: boolean;
  /** Reject `price` on `market` / `stop_market` orders (margin endpoints do not accept it). */
  marketPriceForbidden?: boolean;
}

/**
 * Validates and serialises the price-related fields (`execution`, `price`, `stopPrice`,
 * `mode`, `stopLimitPrice`) shared by spot orders, margin orders and position-close orders.
 */
export function buildPriceFields(
  params: OrderExecutionParams | OcoParams,
  options: PriceFieldOptions = {},
): Record<string, string> {
  if (isOco(params)) {
    return {
      mode: 'oco',
      ...(options.ocoExecution && { execution: 'limit' }),
      price: toPositiveMonetaryString(params.price, 'price'),
      stopPrice: toPositiveMonetaryString(params.stopPrice, 'stopPrice'),
      stopLimitPrice: toPositiveMonetaryString(params.stopLimitPrice, 'stopLimitPrice'),
    };
  }

  const execution = params.execution ?? 'limit';
  assertOneOf(execution, 'execution', ORDER_EXECUTIONS);
  const fields: Record<string, string> = { execution };
  const needsPrice = execution === 'limit' || execution === 'stop_limit';
  const isStop = execution === 'stop_limit' || execution === 'stop_market';

  ensure(!needsPrice || params.price !== undefined, 'price', `is required for ${execution} orders`);
  ensure(
    needsPrice || !options.marketPriceForbidden || params.price === undefined,
    'price',
    `is not accepted for margin ${execution} orders`,
  );
  ensure(
    isStop === (params.stopPrice !== undefined),
    'stopPrice',
    isStop ? `is required for ${execution} orders` : `is only allowed for stop orders`,
  );

  if (params.price !== undefined) fields.price = toPositiveMonetaryString(params.price, 'price');
  if (params.stopPrice !== undefined) {
    fields.stopPrice = toPositiveMonetaryString(params.stopPrice, 'stopPrice');
  }
  return fields;
}

/** Validates an optional `clientOrderId` (≤ 32 characters: letters, digits and `-`). */
export function assertClientOrderId(value: unknown, param = 'clientOrderId'): void {
  if (value === undefined) return;
  assertNonEmptyString(value, param);
  ensure(
    value.length <= CLIENT_ORDER_ID_MAX_LENGTH,
    param,
    `must be at most ${CLIENT_ORDER_ID_MAX_LENGTH} characters`,
  );
  ensure(CLIENT_ORDER_ID_PATTERN.test(value), param, 'may only contain letters, digits and "-"');
}

/** Validates and serialises a TP/SL list (at most one entry; `[]` is allowed). */
export function buildExitOrders(value: unknown): Record<string, string>[] {
  ensure(
    Array.isArray(value) && value.length <= 1,
    'exitOrders',
    'must be an array with at most one entry',
  );
  return value.map((entry: unknown, i) => {
    const path = `exitOrders[${i}]`;
    ensure(typeof entry === 'object' && entry !== null, path, 'must be an object');
    const exit = entry as Partial<
      Record<'price' | 'stopPrice' | 'stopLimitPrice', MonetaryInput> & { clientOrderId: string }
    >;
    const hasStopLoss = exit.stopPrice !== undefined || exit.stopLimitPrice !== undefined;
    ensure(
      exit.price !== undefined || hasStopLoss,
      path,
      'needs a take profit ("price") and/or a stop loss ("stopPrice" and "stopLimitPrice")',
    );
    ensure(
      (exit.stopPrice === undefined) === (exit.stopLimitPrice === undefined),
      exit.stopPrice === undefined ? `${path}.stopPrice` : `${path}.stopLimitPrice`,
      'a stop loss needs both "stopPrice" and "stopLimitPrice"',
    );
    assertClientOrderId(exit.clientOrderId, `${path}.clientOrderId`);

    const fields: Record<string, string> = {};
    for (const key of ['price', 'stopPrice', 'stopLimitPrice'] as const) {
      const price = exit[key];
      if (price !== undefined) fields[key] = toPositiveMonetaryString(price, `${path}.${key}`);
    }
    if (exit.clientOrderId !== undefined) fields.clientOrderId = exit.clientOrderId;
    return fields;
  });
}

/**
 * Serialises the optional `exitOrders` of a new order. Rejected locally for anything but a plain
 * limit order, so a stop loss is never silently missing.
 *
 * @param priceFields - Result of {@link buildPriceFields} for the same order.
 */
export function exitOrdersField(
  params: object,
  priceFields: Record<string, string>,
): { exitOrders?: Record<string, string>[] } {
  const value = (params as { exitOrders?: unknown }).exitOrders;
  if (value === undefined) return {};
  const exitOrders = buildExitOrders(value);
  ensure(
    exitOrders.length === 0 || (priceFields.execution === 'limit' && priceFields.mode !== 'oco'),
    'exitOrders',
    'are only supported for limit orders',
  );
  // The API only documents the field for limit orders; an empty list means "none".
  return exitOrders.length === 0 ? {} : { exitOrders };
}

/** Validates a market pair and returns lower-cased currency codes. */
export function marketPair(
  srcCurrency: unknown,
  dstCurrency: unknown,
): { srcCurrency: string; dstCurrency: string } {
  assertNonEmptyString(srcCurrency, 'srcCurrency');
  assertNonEmptyString(dstCurrency, 'dstCurrency');
  return { srcCurrency: srcCurrency.toLowerCase(), dstCurrency: dstCurrency.toLowerCase() };
}
