import { Resource, type RequestOptions, type TotpRequestOptions } from '../core/http-client.js';
import type {
  CreateInternalTransferParams,
  CreateInternalTransferResponse,
  InternalTransferCurrenciesResponse,
  InternalTransferDepositResponse,
  InternalTransferSettingsParams,
  InternalTransferSettingsResponse,
  InternalTransferTargetResponse,
  InternalTransferWithdrawalResponse,
  OkResponse,
} from '../types/index.js';
import { toPositiveMonetaryString } from '../utils/format.js';
import {
  assertNonEmptyString,
  assertPathSegment,
  assertTotp,
  ensure,
} from '../utils/validation.js';

/** Maximum length of a transfer description. */
const DESCRIPTION_MAX_LENGTH = 1000;

/**
 * Instant, off-chain crypto transfers between the spot wallets of two Nobitex users.
 *
 * - **Receive**: call {@link InternalTransfersResource.updateSettings} once and share the returned
 *   `publicId` with the sender.
 * - **Send**: {@link InternalTransfersResource.create} a transfer, then
 *   {@link InternalTransfersResource.confirm} it with a 2FA code. No funds move before the
 *   confirmation, and until then it can be cancelled.
 *
 * Every endpoint requires internal transfers to be available to the user (`FeatureUnavailable`
 * otherwise).
 */
export class InternalTransfersResource extends Resource {
  /**
   * Transferable currencies with their limits and fee
   * (`POST /users/wallets/internal-transfer-options`). Empty when internal transfers are
   * unavailable to the user. Rate limit: 30/min. API keys need the `READ` permission.
   */
  getCurrencies(options?: RequestOptions): Promise<InternalTransferCurrenciesResponse> {
    return this.request(
      { method: 'POST', path: '/users/wallets/internal-transfer-options', idempotent: true },
      options,
    );
  }

  /**
   * Enables receiving internal transfers and sets whether senders see the user's full name
   * (`POST /users/wallets/internal-transfer-settings`). Returns the `publicId` to share with
   * senders. Rate limit: 10/hour. API keys need the `DEPOSIT` permission.
   */
  updateSettings(
    params: InternalTransferSettingsParams,
    options?: RequestOptions,
  ): Promise<InternalTransferSettingsResponse> {
    ensure(typeof params.showFullName === 'boolean', 'showFullName', 'must be a boolean');
    return this.request(
      {
        method: 'POST',
        path: '/users/wallets/internal-transfer-settings',
        body: { show_full_name: params.showFullName },
        idempotent: true,
      },
      options,
    );
  }

  /**
   * Optionally checks a receiver before sending
   * (`POST /v2/users/wallets/internal-transfer/resolve-target`). Fails with `TargetNotFound` when
   * the user does not exist or cannot receive transfers. Rate limit: 30/hour. API keys need the
   * `WITHDRAW` permission.
   *
   * @param target - The receiver's public id.
   */
  resolveTarget(target: string, options?: RequestOptions): Promise<InternalTransferTargetResponse> {
    assertNonEmptyString(target, 'target');
    return this.request(
      {
        method: 'POST',
        path: '/v2/users/wallets/internal-transfer/resolve-target',
        body: { target_query: target },
        idempotent: true,
      },
      options,
    );
  }

  /**
   * Creates a transfer that waits for confirmation
   * (`POST /v2/users/wallets/internal-transfer/request`). No funds move yet. Requires 2FA to be
   * enabled on the account. Rate limit: 30/hour. API keys need the `WITHDRAW` permission.
   *
   * @example
   * const { trackingId } = await client.internalTransfers.create({ currency: 'usdt', amount: '10', target: '0123456789' });
   * await client.internalTransfers.confirm(trackingId, { totp: '123456' });
   */
  create(
    params: CreateInternalTransferParams,
    options?: RequestOptions,
  ): Promise<CreateInternalTransferResponse> {
    assertNonEmptyString(params.currency, 'currency');
    assertNonEmptyString(params.target, 'target');
    const body: Record<string, unknown> = {
      currency: params.currency.toLowerCase(),
      amount: toPositiveMonetaryString(params.amount, 'amount'),
      target_query: params.target,
    };
    if (params.description !== undefined) {
      ensure(
        typeof params.description === 'string' &&
          params.description.length <= DESCRIPTION_MAX_LENGTH,
        'description',
        `must be a string of at most ${DESCRIPTION_MAX_LENGTH} characters`,
      );
      body.description = params.description;
    }
    return this.request(
      { method: 'POST', path: '/v2/users/wallets/internal-transfer/request', body },
      options,
    );
  }

  /**
   * Confirms a transfer, which **moves the funds**
   * (`POST /v2/users/wallets/internal-transfer/confirm`). A 2FA code is **required**
   * (`options.totp`). Rate limit: 30/hour. API keys need the `WITHDRAW` permission.
   *
   * Never retried automatically. After a timeout, check
   * {@link InternalTransfersResource.getWithdrawal} before trying again.
   */
  confirm(trackingId: string, options: TotpRequestOptions & { totp: string }): Promise<OkResponse> {
    assertPathSegment(trackingId, 'trackingId');
    assertTotp(options);
    return this.request(
      {
        method: 'POST',
        path: '/v2/users/wallets/internal-transfer/confirm',
        body: { tracking_id: trackingId },
      },
      options,
    );
  }

  /**
   * Cancels a transfer that has not been confirmed
   * (`PUT /v2/users/wallets/internal-transfer/cancel`); fails with `InvalidTransfer` otherwise.
   * Rate limit: 30/hour. API keys need the `WITHDRAW` permission.
   */
  cancel(trackingId: string, options?: RequestOptions): Promise<OkResponse> {
    assertPathSegment(trackingId, 'trackingId');
    return this.request(
      {
        method: 'PUT',
        path: '/v2/users/wallets/internal-transfer/cancel',
        body: { tracking_id: trackingId },
        idempotent: true,
      },
      options,
    );
  }

  /**
   * Status and details of a transfer the user **sent**
   * (`GET /v2/users/wallets/internal-transfer/withdraws/{trackingId}`). Fails with
   * `TransferNotFound` for other transfers. Rate limit: 60/min. API keys need the `READ`
   * permission.
   */
  getWithdrawal(
    trackingId: string,
    options?: RequestOptions,
  ): Promise<InternalTransferWithdrawalResponse> {
    assertPathSegment(trackingId, 'trackingId');
    return this.request(
      { method: 'GET', path: `/v2/users/wallets/internal-transfer/withdraws/${trackingId}` },
      options,
    );
  }

  /**
   * Details of a completed transfer the user **received**
   * (`GET /v2/users/wallets/internal-transfer/deposits/{trackingId}`). Fails with
   * `TransferNotFound` until the sender confirms it. Rate limit: 60/min. API keys need the `READ`
   * permission.
   */
  getDeposit(
    trackingId: string,
    options?: RequestOptions,
  ): Promise<InternalTransferDepositResponse> {
    assertPathSegment(trackingId, 'trackingId');
    return this.request(
      { method: 'GET', path: `/v2/users/wallets/internal-transfer/deposits/${trackingId}` },
      options,
    );
  }
}
