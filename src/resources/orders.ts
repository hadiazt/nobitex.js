import { BATCH_CANCEL_MAX_ORDERS } from '../constants.js';
import { Resource, type RequestOptions } from '../core/http-client.js';
import type {
  BatchCancelOrdersResponse,
  BatchCreateOrdersResponse,
  CancelOrdersParams,
  CreateOrderParams,
  EditExitOrdersParams,
  ListOrdersParams,
  ListOrdersResponse,
  ListUserTradesParams,
  ListUserTradesResponse,
  OcoOrderParams,
  OcoOrderResponse,
  OkResponse,
  OpenOrdersCountResponse,
  OrderLookup,
  OrderResponse,
  ReplaceOcoOrderParams,
  ReplaceOcoOrderResponse,
  ReplaceOrderParams,
  ReplaceOrderResponse,
  SingleOrderParams,
  TradeTypeParam,
  UpdateOrderStatusParams,
  UpdateOrderStatusResponse,
} from '../types/index.js';
import { toPositiveMonetaryString } from '../utils/format.js';
import {
  assertIntegerInRange,
  assertNonEmptyString,
  assertOneOf,
  assertPositiveInteger,
  ensure,
} from '../utils/validation.js';
import {
  ORDER_EXECUTIONS,
  ORDER_SIDES,
  TRADE_TYPES,
  assertClientOrderId,
  buildExitOrders,
  buildPriceFields,
  exitOrdersField,
  marketPair,
} from './order-helpers.js';

const LIST_STATUSES = ['all', 'open', 'done', 'close'] as const;
const SORT_KEYS = ['id', '-id', 'created_at', '-created_at', 'price', '-price'] as const;

function buildSpotOrderBody(params: CreateOrderParams): Record<string, unknown> {
  assertOneOf(params.type, 'type', ORDER_SIDES);
  assertClientOrderId(params.clientOrderId);
  const priceFields = buildPriceFields(params);
  return {
    type: params.type,
    ...marketPair(params.srcCurrency, params.dstCurrency),
    amount: toPositiveMonetaryString(params.amount, 'amount'),
    ...priceFields,
    ...(params.clientOrderId !== undefined && { clientOrderId: params.clientOrderId }),
    ...(params.pro && { pro: true }),
    ...exitOrdersField(params, priceFields),
  };
}

/** Builds the body of `POST /market/orders/replace` (validates both the target and the new order). */
function buildReplaceBody(
  params: ReplaceOrderParams | ReplaceOcoOrderParams,
): Record<string, unknown> {
  const { cancelOrderId, cancelClientOrderId } = params as {
    cancelOrderId?: unknown;
    cancelClientOrderId?: unknown;
  };
  ensure(
    cancelOrderId !== undefined || cancelClientOrderId !== undefined,
    'cancelOrderId',
    'either "cancelOrderId" or "cancelClientOrderId" is required',
  );
  if (cancelOrderId !== undefined) assertPositiveInteger(cancelOrderId, 'cancelOrderId');
  if (cancelClientOrderId !== undefined) {
    assertNonEmptyString(cancelClientOrderId, 'cancelClientOrderId');
    ensure(
      /^[A-Za-z0-9-]{1,32}$/.test(cancelClientOrderId),
      'cancelClientOrderId',
      'must be at most 32 characters: letters, digits and "-"',
    );
  }
  assertOneOf(params.type, 'type', ORDER_SIDES);
  assertClientOrderId(params.clientOrderId);
  const priceFields = buildPriceFields(params);
  return {
    ...(cancelOrderId !== undefined && { cancelOrderId }),
    ...(cancelClientOrderId !== undefined && { cancelClientOrderId }),
    type: params.type,
    ...marketPair(params.srcCurrency, params.dstCurrency),
    amount: toPositiveMonetaryString(params.amount, 'amount'),
    ...priceFields,
    ...(params.clientOrderId !== undefined && { clientOrderId: params.clientOrderId }),
    ...exitOrdersField(params, priceFields),
  };
}

/** Length of `value` when it is an array, otherwise -1 (guards plain-JavaScript callers). */
function arrayLength(value: unknown): number {
  return Array.isArray(value) ? value.length : -1;
}

function lookupBody(lookup: OrderLookup): Record<string, unknown> {
  if ('id' in lookup) {
    assertPositiveInteger(lookup.id, 'id');
    return { id: lookup.id };
  }
  assertClientOrderId(lookup.clientOrderId);
  return { clientOrderId: lookup.clientOrderId };
}

/** Spot trading: placing, inspecting and cancelling orders, and the user's trade history. */
export class OrdersResource extends Resource {
  /**
   * Places a spot order (`POST /market/orders/add`). Rate limit: 300 per 10 min, shared with
   * margin orders. API keys need the `TRADE` permission.
   *
   * Placing an order does not mean it is executed — track it with {@link OrdersResource.getStatus}
   * or the private WebSocket orders channel. Prices in rial markets are in **rials** (not tomans).
   * Orders are never retried automatically.
   *
   * @example Limit order
   * await client.orders.create({ type: 'buy', srcCurrency: 'btc', dstCurrency: 'rls', amount: '0.01', price: '5200000000' });
   * A `limit` order can carry its take profit and/or stop loss in `exitOrders` (experimental,
   * enabled by Nobitex for some users). Nobitex places them in the opposite direction once the
   * order is filled completely, or is partially filled and the rest is cancelled. Change or
   * remove them with {@link OrdersResource.editExitOrders}.
   *
   * @example Limit order with take profit and stop loss
   * await client.orders.create({
   *   type: 'buy', srcCurrency: 'btc', dstCurrency: 'usdt', amount: '0.01', price: '50000',
   *   exitOrders: [{ price: '55000', stopPrice: '48000', stopLimitPrice: '47900' }],
   * });
   * @example Market order with a slippage guard
   * await client.orders.create({ type: 'sell', srcCurrency: 'usdt', dstCurrency: 'rls', amount: '50', execution: 'market', price: '600000' });
   * @example OCO order
   * await client.orders.create({ type: 'buy', srcCurrency: 'btc', dstCurrency: 'usdt', amount: '0.01', mode: 'oco', price: '42390', stopPrice: '42700', stopLimitPrice: '42715' });
   */
  create(params: OcoOrderParams, options?: RequestOptions): Promise<OcoOrderResponse>;
  create(params: SingleOrderParams, options?: RequestOptions): Promise<OrderResponse>;
  create(
    params: CreateOrderParams,
    options?: RequestOptions,
  ): Promise<OrderResponse | OcoOrderResponse>;
  create(
    params: CreateOrderParams,
    options?: RequestOptions,
  ): Promise<OrderResponse | OcoOrderResponse> {
    return this.request(
      { method: 'POST', path: '/market/orders/add', body: buildSpotOrderBody(params) },
      options,
    );
  }

  /**
   * Status of one order by `id` or `clientOrderId` (`POST /market/orders/status`). A
   * `clientOrderId` lookup only searches open (New/Active/Inactive) orders. Rate limit: 300/min.
   * API keys need the `READ` permission.
   */
  getStatus(lookup: OrderLookup, options?: RequestOptions): Promise<OrderResponse> {
    return this.request(
      {
        method: 'POST',
        path: '/market/orders/status',
        body: lookupBody(lookup),
        idempotent: true,
      },
      options,
    );
  }

  /**
   * Lists the user's orders (`GET /market/orders/list`), 100 by default, up to 1000. With
   * `includeTrades: true` each order carries its trades, and a page holds at most 50 orders.
   * Rate limit: 30/min. API keys need the `READ` permission.
   *
   * @example
   * const { orders } = await client.orders.list({ status: 'open', srcCurrency: 'btc', dstCurrency: 'usdt', details: 2 });
   */
  list(params: ListOrdersParams = {}, options?: RequestOptions): Promise<ListOrdersResponse> {
    if (params.status !== undefined) assertOneOf(params.status, 'status', LIST_STATUSES);
    if (params.type !== undefined) assertOneOf(params.type, 'type', ORDER_SIDES);
    if (params.execution !== undefined) {
      assertOneOf(params.execution, 'execution', ORDER_EXECUTIONS);
    }
    if (params.tradeType !== undefined) assertOneOf(params.tradeType, 'tradeType', TRADE_TYPES);
    if (params.order !== undefined) assertOneOf(params.order, 'order', SORT_KEYS);
    if (params.details !== undefined) {
      ensure(([1, 2] as unknown[]).includes(params.details), 'details', 'must be 1 or 2');
    }
    if (params.fromId !== undefined) {
      assertPositiveInteger(params.fromId, 'fromId');
      ensure(params.page === undefined, 'page', 'cannot be combined with "fromId"');
    }
    if (params.strategyId !== undefined) assertPositiveInteger(params.strategyId, 'strategyId');
    if (params.page !== undefined) {
      ensure(
        Number.isInteger(params.page) && params.page >= 1,
        'page',
        'must be a positive integer',
      );
    }
    if (params.includeTrades !== undefined) {
      ensure(typeof params.includeTrades === 'boolean', 'includeTrades', 'must be a boolean');
    }
    if (params.pageSize !== undefined) {
      assertIntegerInRange(params.pageSize, 'pageSize', 1, params.includeTrades ? 50 : 1000);
    }
    return this.request(
      {
        method: 'GET',
        path: '/market/orders/list',
        query: {
          status: params.status,
          type: params.type,
          execution: params.execution,
          tradeType: params.tradeType,
          srcCurrency: params.srcCurrency?.toLowerCase(),
          dstCurrency: params.dstCurrency?.toLowerCase(),
          strategyId: params.strategyId,
          details: params.details,
          includeTrades: params.includeTrades,
          fromId: params.fromId,
          order: params.order,
          page: params.page,
          pageSize: params.pageSize,
        },
      },
      options,
    );
  }

  /**
   * Cancels an order (`POST /market/orders/update-status`); `canceled` is the only target status
   * the API supports. Cancelling one leg of an OCO cancels both. Rate limit: 90/min. API keys
   * need the `TRADE` permission.
   *
   * When the order can no longer be cancelled (e.g. it is already `Done`), Nobitex answers
   * `status: "failed"` with the current `updatedStatus` and `order` but no error code; the SDK
   * then throws a {@link NobitexApiError} whose `body` holds that data.
   */
  updateStatus(
    params: UpdateOrderStatusParams,
    options?: RequestOptions,
  ): Promise<UpdateOrderStatusResponse> {
    assertOneOf(params.status, 'status', ['canceled'] as const);
    let body: Record<string, unknown>;
    if ('order' in params) {
      assertPositiveInteger(params.order, 'order');
      body = { order: params.order, status: params.status };
    } else {
      assertNonEmptyString(params.clientOrderId, 'clientOrderId');
      assertClientOrderId(params.clientOrderId);
      body = { clientOrderId: params.clientOrderId, status: params.status };
    }
    return this.request(
      { method: 'POST', path: '/market/orders/update-status', body, idempotent: true },
      options,
    );
  }

  /**
   * Replaces an open order in one request (`POST /market/orders/replace`): the old order is
   * canceled and a new order is created in the same market, atomically — if the new order is
   * rejected, the old order stays untouched. Funds released by the cancellation are available to
   * the new order. Rate limit: 300 per 10 min (plus the shared order-creation limits). API keys
   * need the `TRADE` permission.
   *
   * - Select the old order with `cancelOrderId` (wins when both are sent) or
   *   `cancelClientOrderId`.
   * - Send the **complete** new order: nothing is copied from the old one, and existing fills are
   *   not subtracted from `amount`.
   * - The new order gets a **new id**; `clientOrderId` names the new order.
   *
   * **Not idempotent and never retried automatically.** After a timeout, check the order state
   * before retrying: prefer `cancelOrderId` plus a distinct new `clientOrderId`, because reusing
   * `cancelClientOrderId` as the new `clientOrderId` can make a retry replace the new order.
   *
   * @example Move a partially filled 0.01 BTC buy order (0.004 filled) to a new price
   * const { canceledOrder, order } = await client.orders.replace({
   *   cancelOrderId: 123456, type: 'buy', srcCurrency: 'btc', dstCurrency: 'usdt',
   *   amount: '0.006', price: '50100', clientOrderId: 'btc-buy-v2',
   * });
   */
  replace(
    params: ReplaceOcoOrderParams,
    options?: RequestOptions,
  ): Promise<ReplaceOcoOrderResponse>;
  replace(params: ReplaceOrderParams, options?: RequestOptions): Promise<ReplaceOrderResponse>;
  replace(
    params: ReplaceOrderParams | ReplaceOcoOrderParams,
    options?: RequestOptions,
  ): Promise<ReplaceOrderResponse | ReplaceOcoOrderResponse>;
  replace(
    params: ReplaceOrderParams | ReplaceOcoOrderParams,
    options?: RequestOptions,
  ): Promise<ReplaceOrderResponse | ReplaceOcoOrderResponse> {
    return this.request(
      { method: 'POST', path: '/market/orders/replace', body: buildReplaceBody(params) },
      options,
    );
  }

  /**
   * Replaces the take profit / stop loss of an open spot `limit` order
   * (`POST /market/orders/edit-exit-orders`). Send the complete new TP/SL, or `[]` to remove it.
   * Rate limit: 300 per 10 min. API keys need the `TRADE` permission.
   *
   * Fails with `OrderNotFound`, `OrderNotEditable` (e.g. the order is closed),
   * `ExitOrderNotSupported`, `PriceConditionFailed`, or `FeatureUnavailable` when the
   * (experimental) feature is not enabled for the user.
   *
   * @example
   * await client.orders.editExitOrders({ id: 25, exitOrders: [{ price: '55000' }] }); // only a take profit
   * await client.orders.editExitOrders({ id: 25, exitOrders: [] }); // remove
   */
  editExitOrders(params: EditExitOrdersParams, options?: RequestOptions): Promise<OrderResponse> {
    assertPositiveInteger(params.id, 'id');
    return this.request(
      {
        method: 'POST',
        path: '/market/orders/edit-exit-orders',
        body: { id: params.id, exitOrders: buildExitOrders(params.exitOrders) },
        idempotent: true,
      },
      options,
    );
  }

  /**
   * Cancels a single order by id or `clientOrderId` — shorthand for
   * `updateStatus({ order, status: 'canceled' })`.
   */
  cancel(
    order: number | { clientOrderId: string },
    options?: RequestOptions,
  ): Promise<UpdateOrderStatusResponse> {
    return this.updateStatus(
      typeof order === 'number'
        ? { order, status: 'canceled' }
        : { clientOrderId: order.clientOrderId, status: 'canceled' },
      options,
    );
  }

  /**
   * Bulk-cancels active orders matching the filters (`POST /market/orders/cancel-old`).
   * With no filters **every** active order is cancelled. Inactive non-OCO stop orders are kept.
   * Rate limit: 30/min. API keys need the `TRADE` permission.
   *
   * @example Cancel BTC/RLS limit orders that are older than two hours
   * await client.orders.cancelBulk({ hours: 2, execution: 'limit', srcCurrency: 'btc', dstCurrency: 'rls' });
   */
  cancelBulk(params: CancelOrdersParams = {}, options?: RequestOptions): Promise<OkResponse> {
    if (params.hours !== undefined) {
      ensure(
        Number.isFinite(params.hours) && params.hours > 0,
        'hours',
        'must be a positive number',
      );
    }
    if (params.execution !== undefined) {
      assertOneOf(params.execution, 'execution', ORDER_EXECUTIONS);
    }
    if (params.tradeType !== undefined) assertOneOf(params.tradeType, 'tradeType', TRADE_TYPES);
    const body: Record<string, unknown> = {};
    if (params.hours !== undefined) body.hours = params.hours;
    if (params.execution !== undefined) body.execution = params.execution;
    if (params.tradeType !== undefined) body.tradeType = params.tradeType;
    if (params.srcCurrency !== undefined) body.srcCurrency = params.srcCurrency.toLowerCase();
    if (params.dstCurrency !== undefined) body.dstCurrency = params.dstCurrency.toLowerCase();
    return this.request(
      { method: 'POST', path: '/market/orders/cancel-old', body, idempotent: true },
      options,
    );
  }

  /**
   * The user's trades of the last 180 days (`GET /market/trades/list`). Rate limit: 30/min.
   * API keys need the `READ` permission.
   */
  listTrades(
    params: ListUserTradesParams = {},
    options?: RequestOptions,
  ): Promise<ListUserTradesResponse> {
    ensure(
      (params.srcCurrency === undefined) === (params.dstCurrency === undefined),
      'srcCurrency',
      'srcCurrency and dstCurrency must be provided together',
    );
    if (params.fromId !== undefined) assertPositiveInteger(params.fromId, 'fromId');
    if (params.tradeType !== undefined) assertOneOf(params.tradeType, 'tradeType', ORDER_SIDES);
    if (params.tradeOrder !== undefined) {
      assertOneOf(params.tradeOrder, 'tradeOrder', ['asc', 'desc'] as const);
    }
    if (params.page !== undefined) assertIntegerInRange(params.page, 'page', 1, 100);
    if (params.pageSize !== undefined) assertIntegerInRange(params.pageSize, 'pageSize', 1, 500);
    return this.request(
      {
        method: 'GET',
        path: '/market/trades/list',
        query: {
          srcCurrency: params.srcCurrency?.toLowerCase(),
          dstCurrency: params.dstCurrency?.toLowerCase(),
          fromId: params.fromId,
          tradeType: params.tradeType,
          tradeOrder: params.tradeOrder,
          page: params.page,
          pageSize: params.pageSize,
        },
      },
      options,
    );
  }

  /**
   * Places several orders in one request (`POST /market/orders/batch-add`). Each order is
   * validated independently; check every entry of `results`. Counts toward the shared
   * 300-orders-per-10-minutes limit. `exitOrders` (TP/SL) are not documented for batches and are
   * rejected locally.
   *
   * Not part of the OpenAPI reference; the API-key guide lists it under the `TRADE` permission.
   *
   * @experimental Beta endpoint — may change or be withdrawn by Nobitex.
   */
  batchCreate(
    orders: readonly CreateOrderParams[],
    params: { pro?: boolean } = {},
    options?: RequestOptions,
  ): Promise<BatchCreateOrdersResponse> {
    ensure(arrayLength(orders) > 0, 'orders', 'must be a non-empty array');
    const data = orders.map((order, i) => {
      const body = buildSpotOrderBody(order);
      ensure(
        body.exitOrders === undefined,
        `orders[${i}].exitOrders`,
        'are not supported in batch orders',
      );
      delete body.pro; // Pro mode applies to the whole batch, not to single orders.
      return body;
    });
    return this.request(
      {
        method: 'POST',
        path: '/market/orders/batch-add',
        body: { data, ...(params.pro && { pro: 'yes' }) },
      },
      options,
    );
  }

  /**
   * Cancels up to 20 orders by id (`POST /market/orders/cancel-batch`). Rate limit: 10/min.
   *
   * @experimental Beta endpoint — may change or be withdrawn by Nobitex.
   */
  batchCancel(
    orderIds: readonly number[],
    options?: RequestOptions,
  ): Promise<BatchCancelOrdersResponse> {
    const count = arrayLength(orderIds);
    ensure(
      count > 0 && count <= BATCH_CANCEL_MAX_ORDERS,
      'orderIds',
      `must contain between 1 and ${BATCH_CANCEL_MAX_ORDERS} ids`,
    );
    orderIds.forEach((id, i) => {
      assertPositiveInteger(id, `orderIds[${i}]`);
    });
    return this.request(
      {
        method: 'POST',
        path: '/market/orders/cancel-batch',
        body: { orderIds },
        idempotent: true,
      },
      options,
    );
  }

  /**
   * Number of open orders (`GET /market/orders/open-count`). Rate limit: 15/min.
   *
   * @experimental Documented as an internal endpoint by Nobitex.
   */
  getOpenCount(
    params: { tradeType?: TradeTypeParam } = {},
    options?: RequestOptions,
  ): Promise<OpenOrdersCountResponse> {
    if (params.tradeType !== undefined) assertOneOf(params.tradeType, 'tradeType', TRADE_TYPES);
    return this.request(
      { method: 'GET', path: '/market/orders/open-count', query: { tradeType: params.tradeType } },
      options,
    );
  }
}
