import {
  Resource,
  type HttpClient,
  type RequestOptions,
  type TotpRequestOptions,
} from '../core/http-client.js';
import type {
  LoginParams,
  LoginResponse,
  LogoutResponse,
  WebSocketTokenResponse,
} from '../types/index.js';
import { assertNonEmptyString, ensure } from '../utils/validation.js';

/** Captcha values of the bot login that Nobitex removed in November 2026. */
const REMOVED_CAPTCHAS: readonly unknown[] = [undefined, 'api', 'app', 'ip'];

let loginDeprecationWarned = false;

/** Emits a one-time deprecation warning (Node.js `process.emitWarning`, no-op elsewhere). */
function warnLoginDeprecated(): void {
  if (loginDeprecationWarned) return;
  loginDeprecationWarned = true;
  const proc = (globalThis as { process?: { emitWarning?: (msg: string, opts: object) => void } })
    .process;
  proc?.emitWarning?.(
    'client.auth.login() needs a solved captcha since Nobitex removed the bot login in November ' +
      '2026. For bots, create an API key in the Nobitex panel and pass ' +
      '`apiKey: { key, privateKey }` (or NOBITEX_API_KEY / NOBITEX_API_PRIVATE_KEY).',
    { type: 'DeprecationWarning', code: 'NOBITEX_LOGIN_DEPRECATED' },
  );
}

/** Options for {@link AuthResource.login}. */
export interface LoginOptions extends TotpRequestOptions {
  /** Use the returned token for subsequent requests of this client (default `true`). */
  useToken?: boolean | undefined;
}

/** Token lifecycle and WebSocket authentication. */
export class AuthResource extends Resource {
  readonly #setToken: (token: string | undefined) => void;

  /** @internal */
  constructor(http: HttpClient, setToken: (token: string | undefined) => void) {
    super(http);
    this.#setToken = setToken;
  }

  /**
   * Obtains a token with username/password (`POST /auth/login/`). Rate limit: 30 per 10 min.
   *
   * Needs the answer of a **solved captcha**: Nobitex removed the captcha-less bot login
   * (`captcha: 'api'`, `'app'` or `'ip'`) in November 2026, so those values are rejected locally.
   * Accounts with 2FA also need the current code in `options.totp`. The token lifetime is
   * returned in `expiresIn`.
   *
   * @deprecated Not usable by bots any more. Use API-key authentication instead:
   *   `new NobitexClient({ apiKey: { key, privateKey } })`. A one-time `DeprecationWarning` is
   *   emitted when this method is called.
   */
  async login(params: LoginParams, options: LoginOptions = {}): Promise<LoginResponse> {
    assertNonEmptyString(params.username, 'username');
    assertNonEmptyString(params.password, 'password');
    ensure(
      !REMOVED_CAPTCHAS.includes(params.captcha),
      'captcha',
      'must be a solved captcha: Nobitex removed the captcha-less bot login. ' +
        'Use an API key instead: new NobitexClient({ apiKey: { key, privateKey } })',
    );
    assertNonEmptyString(params.captcha, 'captcha');
    warnLoginDeprecated();
    const { useToken = true, ...requestOptions } = options;
    const response = await this.request<LoginResponse>(
      {
        method: 'POST',
        path: '/auth/login/',
        auth: 'none',
        body: {
          username: params.username,
          password: params.password,
          captcha: params.captcha,
          ...(params.captchaType !== undefined && { captchaType: params.captchaType }),
          ...(params.captchaKey !== undefined && { key: params.captchaKey }),
          ...(params.remember && { remember: 'yes' }),
          ...(params.device !== undefined && { device: params.device }),
        },
      },
      requestOptions,
    );
    if (useToken) this.#setToken(response.key);
    return response;
  }

  /** Revokes the current token (`POST /auth/logout/`) and clears it from the client. */
  async logout(options?: RequestOptions): Promise<LogoutResponse> {
    const response = await this.request<LogoutResponse>(
      { method: 'POST', path: '/auth/logout/' },
      options,
    );
    this.#setToken(undefined);
    return response;
  }

  /**
   * JWT for private WebSocket channels (`GET /auth/ws/token/`), valid for 1200 seconds. API keys
   * need the `READ` permission.
   */
  getWebSocketToken(options?: RequestOptions): Promise<WebSocketTokenResponse> {
    return this.request({ method: 'GET', path: '/auth/ws/token/' }, options);
  }
}
