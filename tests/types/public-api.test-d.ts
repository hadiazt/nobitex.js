/** Compile-time tests for the public type surface (run by `vitest --typecheck`). */
import { describe, expectTypeOf, it } from 'vitest';
import type {
  CandleEvent,
  ChannelPayload,
  MarketSymbol,
  NobitexClient,
  NobitexErrorCode,
  OcoOrderResponse,
  OrderBookEvent,
  OrderResponse,
  PrivateOrderEvent,
  PrivateOrderFailedEvent,
  ReplaceOcoOrderResponse,
  ReplaceOrderResponse,
} from '../../src/index.js';
import { type channels } from '../../src/index.js';

declare const client: NobitexClient;

describe('order creation overloads', () => {
  it('returns a single order for regular orders and two for OCO', () => {
    expectTypeOf(
      client.orders.create({
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'rls',
        amount: '1',
        price: '1',
      }),
    ).resolves.toEqualTypeOf<OrderResponse>();

    expectTypeOf(
      client.orders.create({
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        amount: '1',
        mode: 'oco',
        price: '1',
        stopPrice: '2',
        stopLimitPrice: '3',
      }),
    ).resolves.toEqualTypeOf<OcoOrderResponse>();
  });

  it('types order replacement like order creation', () => {
    expectTypeOf(
      client.orders.replace({
        cancelOrderId: 1,
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        amount: '1',
        price: '1',
      }),
    ).resolves.toEqualTypeOf<ReplaceOrderResponse>();

    expectTypeOf(
      client.orders.replace({
        cancelClientOrderId: 'old',
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        amount: '1',
        mode: 'oco',
        price: '1',
        stopPrice: '2',
        stopLimitPrice: '3',
      }),
    ).resolves.toEqualTypeOf<ReplaceOcoOrderResponse>();

    // A cancellation identifier is required.
    void client.orders.replace(
      // @ts-expect-error neither cancelOrderId nor cancelClientOrderId
      { type: 'buy', srcCurrency: 'btc', dstCurrency: 'usdt', amount: '1', price: '1' },
    );
  });

  it('accepts TP/SL on limit orders only', () => {
    const base = { srcCurrency: 'btc', dstCurrency: 'usdt', amount: '1', type: 'buy' } as const;
    expectTypeOf(
      client.orders.create({ ...base, price: '10', exitOrders: [{ price: '12' }] }),
    ).resolves.toEqualTypeOf<OrderResponse>();
    void client.margin.createOrder({
      ...base,
      price: '10',
      exitOrders: [{ price: '12', stopPrice: '9', stopLimitPrice: '8' }],
    });
    // @ts-expect-error TP/SL is not available for market orders
    void client.orders.create({ ...base, execution: 'market', exitOrders: [{ price: '12' }] });
    void client.orders.editExitOrders({
      id: 1,
      // @ts-expect-error a stop loss needs both stop prices
      exitOrders: [{ stopPrice: '9' }],
    });
  });

  it('rejects invalid parameter combinations at compile time', () => {
    // @ts-expect-error -- limit orders need a price
    void client.orders.create({ type: 'buy', srcCurrency: 'btc', dstCurrency: 'rls', amount: '1' });

    // @ts-expect-error -- stop orders need stopPrice, not stopLimitPrice
    void client.orders.create({
      type: 'buy',
      srcCurrency: 'btc',
      dstCurrency: 'rls',
      amount: '1',
      execution: 'stop_market',
      stopLimitPrice: '1',
    });

    void client.orders.create({
      // @ts-expect-error -- unknown side
      type: 'long',
      srcCurrency: 'btc',
      dstCurrency: 'rls',
      amount: '1',
      price: '1',
    });
  });
});

describe('WebSocket channel payloads', () => {
  it('infers payload types from channel names', () => {
    expectTypeOf<ChannelPayload<'public:orderbook-BTCIRT'>>().toEqualTypeOf<OrderBookEvent>();
    expectTypeOf<ChannelPayload<'public:candle-BTCIRT-15'>>().toEqualTypeOf<CandleEvent>();
    expectTypeOf<ChannelPayload<'private:orders#abc'>>().toEqualTypeOf<
      PrivateOrderEvent | PrivateOrderFailedEvent
    >();
    expectTypeOf<
      ChannelPayload<ReturnType<typeof channels.orderBook>>
    >().toEqualTypeOf<OrderBookEvent>();
    expectTypeOf<
      ChannelPayload<ReturnType<typeof channels.orderBookDepth>>
    >().toEqualTypeOf<OrderBookEvent>();
    expectTypeOf<ChannelPayload<'something-else'>>().toBeUnknown();
  });
});

describe('literal helpers', () => {
  it('MarketSymbol accepts IRT/USDT markets only', () => {
    expectTypeOf<'BTCIRT'>().toExtend<MarketSymbol>();
    expectTypeOf<'ETHUSDT'>().toExtend<MarketSymbol>();
    expectTypeOf<'btc-rls'>().not.toExtend<MarketSymbol>();
  });

  it('error codes autocomplete but accept unknown strings', () => {
    expectTypeOf<'SmallOrder'>().toExtend<NobitexErrorCode>();
    expectTypeOf<'SomeFutureCode'>().toExtend<NobitexErrorCode>();
  });
});
