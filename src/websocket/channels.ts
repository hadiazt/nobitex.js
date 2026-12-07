import { OHLC_RESOLUTIONS, ORDER_BOOK_DEPTHS, ORDER_BOOK_INTERVALS_MS } from '../constants.js';
import type { OhlcResolution, OrderBookDepth, OrderBookIntervalMs } from '../types/common.js';
import {
  assertNonEmptyString,
  assertOneOf,
  assertPathSegment,
  ensure,
} from '../utils/validation.js';

/**
 * Builders for Nobitex WebSocket channel names. Market symbols are upper-cased automatically.
 *
 * @example
 * channels.orderBook('btcirt'); // 'public:orderbook-BTCIRT'
 * channels.privateTrades(profile.websocketAuthParam); // 'private:trades#…'
 */
export const channels = {
  /** Order-book updates (sent only when the book changes). */
  orderBook(symbol: string): `public:orderbook-${string}` {
    assertPathSegment(symbol, 'symbol');
    return `public:orderbook-${symbol.toUpperCase()}`;
  },
  /**
   * Order-book snapshots with a chosen depth (5 or 24 levels per side) and update interval (100 or
   * 1000 ms), available in **selected markets**. Published only when a visible level or the last
   * trade price changes. Use {@link channels.orderBook} in other markets.
   *
   * @example
   * channels.orderBookDepth('BTCIRT', { depth: 5, intervalMs: 100 }); // 'public:orderbook-BTCIRT-5-100ms'
   */
  orderBookDepth<D extends OrderBookDepth, I extends OrderBookIntervalMs>(
    symbol: string,
    options: { depth: D; intervalMs: I },
  ): `public:orderbook-${string}-${D}-${I}ms` {
    assertPathSegment(symbol, 'symbol');
    const { depth, intervalMs } = options;
    // The server silently accepts unknown combinations and then never publishes.
    ensure(
      (ORDER_BOOK_DEPTHS as readonly number[]).includes(depth),
      'depth',
      `must be one of ${ORDER_BOOK_DEPTHS.join(', ')}`,
    );
    ensure(
      (ORDER_BOOK_INTERVALS_MS as readonly number[]).includes(intervalMs),
      'intervalMs',
      `must be one of ${ORDER_BOOK_INTERVALS_MS.join(', ')}`,
    );
    return `public:orderbook-${symbol.toUpperCase()}-${depth}-${intervalMs}ms`;
  },
  /** OHLC candle updates (about every 10 seconds). */
  candle(symbol: string, resolution: OhlcResolution): `public:candle-${string}` {
    assertPathSegment(symbol, 'symbol');
    assertOneOf(resolution, 'resolution', OHLC_RESOLUTIONS);
    return `public:candle-${symbol.toUpperCase()}-${resolution}`;
  },
  /** Every public trade of a market. */
  trades(symbol: string): `public:trades-${string}` {
    assertPathSegment(symbol, 'symbol');
    return `public:trades-${symbol.toUpperCase()}`;
  },
  /** 24h statistics of one market. */
  marketStats(symbol: string): `public:market-stats-${string}` {
    assertPathSegment(symbol, 'symbol');
    return `public:market-stats-${symbol.toUpperCase()}`;
  },
  /** 24h statistics of every market. */
  allMarketStats(): 'public:market-stats-all' {
    return 'public:market-stats-all';
  },
  /** The user's order events. Requires a connection token. */
  privateOrders(websocketAuthParam: string): `private:orders#${string}` {
    assertNonEmptyString(websocketAuthParam, 'websocketAuthParam');
    return `private:orders#${websocketAuthParam}`;
  },
  /** The user's trades. Requires a connection token. */
  privateTrades(websocketAuthParam: string): `private:trades#${string}` {
    assertNonEmptyString(websocketAuthParam, 'websocketAuthParam');
    return `private:trades#${websocketAuthParam}`;
  },
} as const;
