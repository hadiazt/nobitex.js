import type * as CentrifugeModule from 'centrifuge';
import type { Centrifuge, Options as CentrifugeOptions } from 'centrifuge';
import type { NobitexClient } from '../client.js';
import { WEBSOCKET_URLS, type NobitexEnvironment } from '../constants.js';
import { NobitexAuthenticationError, NobitexPermissionError } from '../errors/index.js';
import { assertNonEmptyString } from '../utils/validation.js';
import type { ChannelPayload } from './types.js';

export { channels } from './channels.js';
export type * from './types.js';

/** Order-book channels on which Nobitex occasionally delivers publications out of order. */
const FAST_ORDER_BOOK_PATTERN = /^public:orderbook-.+-100ms$/;

/** Options for {@link NobitexWebSocket.create}. */
export interface NobitexWebSocketOptions {
  /** WebSocket endpoint; overrides `environment`. */
  url?: string | undefined;
  /** `production` (default, `wss://ws.nobitex.ir/…`) or `testnet` (`wss://testnetws.nobitex.ir/…`). */
  environment?: NobitexEnvironment | undefined;
  /**
   * Authenticated REST client used to fetch (and refresh) the connection JWT for private
   * channels via `client.auth.getWebSocketToken()`.
   */
  client?: NobitexClient | undefined;
  /** Custom token provider; takes precedence over `client`. */
  getToken?: (() => Promise<string>) | undefined;
  /**
   * Fossil delta compression, which cuts bandwidth by ~60%. Decoding is handled transparently by
   * `centrifuge`. By default it is used for every channel except the 100 ms order books: Nobitex
   * occasionally delivers those out of order, and a delta applied to the wrong base makes
   * `centrifuge` throw an unhandled "bad checksum" error. `true` forces it for those too, `false`
   * turns it off everywhere.
   */
  delta?: boolean | undefined;
  /** Extra options passed to the `Centrifuge` constructor (e.g. `websocket` for old runtimes). */
  centrifuge?: Partial<CentrifugeOptions> | undefined;
}

/** Listener for publications on a channel. */
export type ChannelHandler<C extends string> = (data: ChannelPayload<C>) => void;

/**
 * Real-time market and account data over Nobitex's Centrifugo WebSocket.
 *
 * Requires the optional peer dependency `centrifuge` (`npm i centrifuge`). Runtimes without a
 * global `WebSocket` (Node.js < 22) must pass one via `centrifuge: { websocket: WebSocket }`.
 *
 * @example
 * import { NobitexWebSocket, channels } from 'nobitex.js/websocket';
 *
 * const ws = await NobitexWebSocket.create();
 * const unsubscribe = ws.subscribe(channels.orderBook('BTCIRT'), (book) => {
 *   console.log(book.bids[0], book.asks[0]);
 * });
 * ws.connect();
 */
export class NobitexWebSocket {
  /** Underlying `centrifuge` client for advanced use. */
  readonly raw: Centrifuge;
  readonly #delta: boolean | undefined;

  /** Wraps an existing `Centrifuge` instance. Prefer {@link NobitexWebSocket.create}. */
  constructor(centrifuge: Centrifuge, options: { delta?: boolean | undefined } = {}) {
    this.raw = centrifuge;
    this.#delta = options.delta;
  }

  /** Loads `centrifuge` and creates a (not yet connected) WebSocket client. */
  static async create(options: NobitexWebSocketOptions = {}): Promise<NobitexWebSocket> {
    let mod: typeof CentrifugeModule;
    try {
      mod = await import('centrifuge');
    } catch (error) {
      throw new Error(
        'nobitex.js/websocket requires the "centrifuge" package. Install it with `npm i centrifuge`.',
        { cause: error },
      );
    }

    const tokenProvider = options.getToken ?? createClientTokenProvider(options.client);
    const getToken = tokenProvider
      ? async (): Promise<string> => {
          try {
            return await tokenProvider();
          } catch (error) {
            // Tell centrifuge to stop refreshing instead of retrying forever.
            if (
              error instanceof NobitexAuthenticationError ||
              error instanceof NobitexPermissionError
            ) {
              throw new mod.UnauthorizedError(error.message);
            }
            throw error;
          }
        }
      : undefined;

    const url = options.url ?? WEBSOCKET_URLS[options.environment ?? 'production'];
    const centrifuge = new mod.Centrifuge(url, {
      ...(getToken && { getToken }),
      ...options.centrifuge,
    });
    return new NobitexWebSocket(centrifuge, { delta: options.delta });
  }

  /** Opens the connection (reconnects automatically). */
  connect(): void {
    this.raw.connect();
  }

  /** Closes the connection. */
  disconnect(): void {
    this.raw.disconnect();
  }

  /** Resolves once connected. */
  async ready(timeoutMs?: number): Promise<void> {
    await this.raw.ready(timeoutMs);
  }

  /**
   * Subscribes to a channel with a payload type inferred from its name. Re-subscribing to the
   * same channel adds another handler to the existing subscription.
   *
   * On the 100 ms order-book channels, snapshots that arrive after a newer one are dropped so the
   * book never goes back in time.
   *
   * @returns A function that removes this handler (and the subscription when it was the last one).
   */
  subscribe<C extends string>(channel: C, handler: ChannelHandler<C>): () => void {
    assertNonEmptyString(channel, 'channel');
    const mayReorder = FAST_ORDER_BOOK_PATTERN.test(channel);
    const delta = this.#delta ?? !mayReorder;
    const existing = this.raw.getSubscription(channel);
    const subscription =
      existing ?? this.raw.newSubscription(channel, delta ? { delta: 'fossil' } : {});

    let lastOffset = -1;
    const resetOffset = (): void => {
      lastOffset = -1; // A new stream epoch may restart the offsets.
    };
    const listener = (ctx: { data: unknown; offset?: number }): void => {
      if (mayReorder && ctx.offset !== undefined) {
        if (ctx.offset <= lastOffset) return;
        lastOffset = ctx.offset;
      }
      handler(parsePayload(ctx.data) as ChannelPayload<C>);
    };
    subscription.on('subscribed', resetOffset);
    subscription.on('publication', listener);
    if (!existing) subscription.subscribe();

    return () => {
      subscription.removeListener('subscribed', resetOffset);
      subscription.removeListener('publication', listener);
      if (subscription.listeners('publication').length === 0) {
        subscription.unsubscribe();
        this.raw.removeSubscription(subscription);
      }
    };
  }
}

function createClientTokenProvider(
  client: NobitexClient | undefined,
): (() => Promise<string>) | undefined {
  if (!client) return undefined;
  return async () => (await client.auth.getWebSocketToken()).token;
}

/** The raw protocol delivers JSON strings; `centrifuge` usually decodes them already. */
function parsePayload(data: unknown): unknown {
  if (typeof data !== 'string') return data;
  try {
    return JSON.parse(data) as unknown;
  } catch {
    return data;
  }
}
