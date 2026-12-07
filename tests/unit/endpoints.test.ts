import { describe, expect, it } from 'vitest';
import type { NobitexClient } from '../../src/index.js';
import { createTestClient, jsonResponse, queryOf } from '../helpers/mock-fetch.js';

interface EndpointCase {
  name: string;
  call: (client: NobitexClient) => Promise<unknown>;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
  query?: Record<string, string>;
  body?: unknown;
  /** `none` → no auth header may be sent even when credentials exist. */
  auth?: 'required' | 'none' | 'optional';
  totp?: string;
}

const cases: EndpointCase[] = [
  // --- Market (public) ---------------------------------------------------------------------
  {
    name: 'market.getOrderBook',
    call: (c) => c.market.getOrderBook('btcirt'),
    method: 'GET',
    path: '/v3/orderbook/BTCIRT',
    auth: 'none',
  },
  {
    name: 'market.getAllOrderBooks',
    call: (c) => c.market.getAllOrderBooks(),
    method: 'GET',
    path: '/v3/orderbook/all',
    auth: 'none',
  },
  {
    name: 'market.getDepth',
    call: (c) => c.market.getDepth('BTCIRT'),
    method: 'GET',
    path: '/v2/depth/BTCIRT',
    auth: 'none',
  },
  {
    name: 'market.getTrades',
    call: (c) => c.market.getTrades('BCHIRT'),
    method: 'GET',
    path: '/v2/trades/BCHIRT',
    auth: 'none',
  },
  {
    name: 'market.getStats',
    call: (c) => c.market.getStats({ srcCurrency: ['btc', 'usdt'], dstCurrency: 'rls' }),
    method: 'GET',
    path: '/market/stats',
    query: { srcCurrency: 'btc,usdt', dstCurrency: 'rls' },
    auth: 'none',
  },
  {
    name: 'market.getOHLC',
    call: (c) =>
      c.market.getOHLC({
        symbol: 'BTCIRT',
        resolution: 'D',
        from: 1562058167,
        to: new Date(1562230967_000),
        countback: 4,
        page: 2,
      }),
    method: 'GET',
    path: '/market/udf/history',
    query: {
      symbol: 'BTCIRT',
      resolution: 'D',
      from: '1562058167',
      to: '1562230967',
      countback: '4',
      page: '2',
    },
    auth: 'none',
  },
  {
    name: 'system.getOptions',
    call: (c) => c.system.getOptions(),
    method: 'GET',
    path: '/v2/options',
    auth: 'none',
  },

  // --- Account ------------------------------------------------------------------------------
  {
    name: 'account.getProfile',
    call: (c) => c.account.getProfile(),
    method: 'GET',
    path: '/users/profile',
  },
  {
    name: 'account.getLimitations',
    call: (c) => c.account.getLimitations(),
    method: 'POST',
    path: '/users/limitations',
  },
  {
    name: 'account.getRestrictions',
    call: (c) => c.account.getRestrictions(),
    method: 'GET',
    path: '/users/restrictions',
  },
  {
    name: 'account.addCard',
    call: (c) => c.account.addCard({ number: '5041721011111111', bank: 'رسالت' }),
    method: 'POST',
    path: '/users/cards-add',
    body: { number: '5041721011111111', bank: 'رسالت' },
  },
  {
    name: 'account.addCard (bank omitted)',
    call: (c) => c.account.addCard({ number: '5041721011111111' }),
    method: 'POST',
    path: '/users/cards-add',
    body: { number: '5041721011111111' },
  },
  {
    name: 'account.addBankAccount',
    call: (c) =>
      c.account.addBankAccount({
        number: '5041721011111111',
        shaba: 'IR111111111111111111111111',
        bank: 'ignored',
      }),
    method: 'POST',
    path: '/users/accounts-add',
    body: { shaba: 'IR111111111111111111111111', number: '5041721011111111' },
  },
  {
    name: 'account.addBankAccount (shaba only)',
    call: (c) => c.account.addBankAccount({ shaba: 'IR111111111111111111111111' }),
    method: 'POST',
    path: '/users/accounts-add',
    body: { shaba: 'IR111111111111111111111111' },
  },
  {
    name: 'account.deleteCard',
    call: (c) => c.account.deleteCard({ id: 12 }),
    method: 'POST',
    path: '/users/cards-delete',
    body: { id: 12 },
  },
  {
    name: 'account.deleteBankAccount',
    call: (c) => c.account.deleteBankAccount({ id: 7 }),
    method: 'POST',
    path: '/users/accounts-delete',
    body: { id: 7 },
  },
  {
    name: 'account.getFavoriteMarkets',
    call: (c) => c.account.getFavoriteMarkets(),
    method: 'GET',
    path: '/users/markets/favorite',
  },
  {
    name: 'account.addFavoriteMarkets',
    call: (c) => c.account.addFavoriteMarkets(['BTCIRT', 'DOGEUSDT']),
    method: 'POST',
    path: '/users/markets/favorite',
    body: { market: 'BTCIRT,DOGEUSDT' },
  },
  {
    name: 'account.removeFavoriteMarket',
    call: (c) => c.account.removeFavoriteMarket('All'),
    method: 'DELETE',
    path: '/users/markets/favorite',
    query: { market: 'All' },
  },

  // --- Wallets ------------------------------------------------------------------------------
  {
    name: 'wallets.list',
    call: (c) => c.wallets.list({ type: 'credit' }),
    method: 'POST',
    path: '/users/wallets/list',
    body: { type: 'credit' },
  },
  {
    name: 'wallets.list (without deposit addresses)',
    call: (c) => c.wallets.list({ includeDepositAddresses: false }),
    method: 'POST',
    path: '/users/wallets/list',
    body: { includeDepositAddresses: false },
  },
  {
    name: 'wallets.bulkTransfer',
    call: (c) =>
      c.wallets.bulkTransfer({
        src: 'spot',
        dst: 'margin',
        transfers: [
          { currency: 'USDT', amount: 10.4 },
          { currency: 'rls', amount: '1234' },
        ],
      }),
    method: 'POST',
    path: '/wallets/bulk-transfer',
    body: {
      srcType: 'spot',
      dstType: 'margin',
      transfers: [
        { currency: 'usdt', amount: '10.4' },
        { currency: 'rls', amount: '1234' },
      ],
    },
  },
  {
    name: 'wallets.list (default type)',
    call: (c) => c.wallets.list(),
    method: 'POST',
    path: '/users/wallets/list',
  },
  {
    name: 'wallets.getSummaries',
    call: (c) => c.wallets.getSummaries({ currencies: ['rls', 'btc'], type: 'spot' }),
    method: 'POST',
    path: '/v2/wallets',
    body: { currencies: 'rls,btc', type: 'spot' },
  },
  {
    name: 'wallets.getSummaries (no filters)',
    call: (c) => c.wallets.getSummaries(),
    method: 'POST',
    path: '/v2/wallets',
  },
  {
    name: 'wallets.getBalance',
    call: (c) => c.wallets.getBalance('LTC'),
    method: 'POST',
    path: '/users/wallets/balance',
    body: { currency: 'ltc' },
  },
  {
    name: 'wallets.getTransactions',
    call: (c) => c.wallets.getTransactions({ wallet: 4159, page: 2, pageSize: 10 }),
    method: 'GET',
    path: '/users/wallets/transactions/list',
    query: { wallet: '4159', page: '2', pageSize: '10' },
  },
  {
    name: 'wallets.getTransactionHistory',
    call: (c) =>
      c.wallets.getTransactionHistory({
        currency: 'ltc',
        tp: ['withdraw', 'deposit'],
        from: new Date('2018-10-01T00:00:00Z'),
        to: '2018-10-20T00:00:00.000000+00:00',
        fromId: 96124,
      }),
    method: 'GET',
    path: '/users/transactions-history',
    query: {
      currency: 'ltc',
      tp: 'withdraw,deposit',
      from: '1538352000',
      to: '1539993600',
      from_id: '96124',
    },
  },
  {
    name: 'wallets.getTransactionHistory (unix seconds)',
    call: (c) => c.wallets.getTransactionHistory({ from: 1538352000, to: 1539993600 }),
    method: 'GET',
    path: '/users/transactions-history',
    query: { from: '1538352000', to: '1539993600' },
  },
  {
    name: 'wallets.getDeposits',
    call: (c) =>
      c.wallets.getDeposits({ wallet: 4159, from: '2022-05-12', to: new Date('2022-07-22') }),
    method: 'GET',
    path: '/users/wallets/deposits/list',
    query: { wallet: '4159', from: '2022-05-12', to: '2022-07-22' },
  },
  {
    name: 'wallets.generateAddress',
    call: (c) => c.wallets.generateAddress({ currency: 'BTC', network: 'BSC' }),
    method: 'POST',
    path: '/users/wallets/generate-address',
    body: { currency: 'btc', network: 'BSC' },
  },
  {
    name: 'wallets.generateAddress (wallet id, legacy address)',
    call: (c) => c.wallets.generateAddress({ wallet: 4159, addressType: 'legacy' }),
    method: 'POST',
    path: '/users/wallets/generate-address',
    body: { wallet: 4159, addressType: 'legacy' },
  },
  {
    name: 'wallets.getDeposits (all wallets)',
    call: (c) => c.wallets.getDeposits({ wallet: 'all' }),
    method: 'GET',
    path: '/users/wallets/deposits/list',
    query: { wallet: 'all' },
  },
  {
    name: 'wallets.transfer',
    call: (c) =>
      c.wallets.transfer({ currency: 'rls', amount: 2500000000, src: 'spot', dst: 'margin' }),
    method: 'POST',
    path: '/wallets/transfer',
    body: { currency: 'rls', amount: '2500000000', src: 'spot', dst: 'margin' },
  },

  // --- Deposit addresses ----------------------------------------------------------------------
  {
    name: 'depositAddresses.list',
    call: (c) =>
      c.depositAddresses.list({
        coin: 'eth',
        network: 'ETH',
        ordering: 'created_at',
        isDisabled: false,
        search: 'main',
        page: 2,
        pageSize: 10,
      }),
    method: 'GET',
    path: '/users/wallets/deposit/address/list',
    query: {
      network: 'ETH',
      coin: 'eth',
      ordering: 'created_at',
      is_disabled: 'false',
      search: 'main',
      page: '2',
      pageSize: '10',
    },
  },
  {
    name: 'depositAddresses.generate',
    call: (c) => c.depositAddresses.generate({ coin: 'usdt', network: 'TRX', title: 'آدرس اصلی' }),
    method: 'POST',
    path: '/users/wallets/deposit/address/generate',
    body: { coin: 'usdt', network: 'TRX', title: 'آدرس اصلی' },
  },
  {
    name: 'depositAddresses.generate (no title)',
    call: (c) => c.depositAddresses.generate({ coin: 'eth', network: 'ETH' }),
    method: 'POST',
    path: '/users/wallets/deposit/address/generate',
    body: { coin: 'eth', network: 'ETH' },
  },
  {
    name: 'depositAddresses.updateTitle',
    call: (c) => c.depositAddresses.updateTitle({ addressId: 101, title: 'Main' }),
    method: 'POST',
    path: '/users/wallets/deposit/address/update',
    body: { address_id: 101, title: 'Main' },
  },
  {
    name: 'depositAddresses.updateTitle (clear)',
    call: (c) => c.depositAddresses.updateTitle({ addressId: 101, title: null }),
    method: 'POST',
    path: '/users/wallets/deposit/address/update',
    body: { address_id: 101, title: null },
  },

  // --- Internal transfers ---------------------------------------------------------------------
  {
    name: 'internalTransfers.getCurrencies',
    call: (c) => c.internalTransfers.getCurrencies(),
    method: 'POST',
    path: '/users/wallets/internal-transfer-options',
  },
  {
    name: 'internalTransfers.updateSettings',
    call: (c) => c.internalTransfers.updateSettings({ showFullName: false }),
    method: 'POST',
    path: '/users/wallets/internal-transfer-settings',
    body: { show_full_name: false },
  },
  {
    name: 'internalTransfers.resolveTarget',
    call: (c) => c.internalTransfers.resolveTarget('0123456789'),
    method: 'POST',
    path: '/v2/users/wallets/internal-transfer/resolve-target',
    body: { target_query: '0123456789' },
  },
  {
    name: 'internalTransfers.create',
    call: (c) =>
      c.internalTransfers.create({
        currency: 'BTC',
        amount: 0.01,
        target: '0123456789',
        description: 'invoice 42',
      }),
    method: 'POST',
    path: '/v2/users/wallets/internal-transfer/request',
    body: {
      currency: 'btc',
      amount: '0.01',
      target_query: '0123456789',
      description: 'invoice 42',
    },
  },
  {
    name: 'internalTransfers.create (no description)',
    call: (c) =>
      c.internalTransfers.create({ currency: 'btc', amount: '0.01', target: '0123456789' }),
    method: 'POST',
    path: '/v2/users/wallets/internal-transfer/request',
    body: { currency: 'btc', amount: '0.01', target_query: '0123456789' },
  },
  {
    name: 'internalTransfers.confirm',
    call: (c) => c.internalTransfers.confirm('a1b2c3d4', { totp: '123456' }),
    method: 'POST',
    path: '/v2/users/wallets/internal-transfer/confirm',
    body: { tracking_id: 'a1b2c3d4' },
    totp: '123456',
  },
  {
    name: 'internalTransfers.cancel',
    call: (c) => c.internalTransfers.cancel('a1b2c3d4'),
    method: 'PUT',
    path: '/v2/users/wallets/internal-transfer/cancel',
    body: { tracking_id: 'a1b2c3d4' },
  },
  {
    name: 'internalTransfers.getWithdrawal',
    call: (c) => c.internalTransfers.getWithdrawal('a1b2c3d4'),
    method: 'GET',
    path: '/v2/users/wallets/internal-transfer/withdraws/a1b2c3d4',
  },
  {
    name: 'internalTransfers.getDeposit',
    call: (c) => c.internalTransfers.getDeposit('a1b2c3d4'),
    method: 'GET',
    path: '/v2/users/wallets/internal-transfer/deposits/a1b2c3d4',
  },

  // --- Spot orders --------------------------------------------------------------------------
  {
    name: 'orders.create (limit)',
    call: (c) =>
      c.orders.create({
        type: 'buy',
        srcCurrency: 'BTC',
        dstCurrency: 'rls',
        amount: '0.6',
        price: 520000000,
        clientOrderId: 'order1',
      }),
    method: 'POST',
    path: '/market/orders/add',
    body: {
      type: 'buy',
      srcCurrency: 'btc',
      dstCurrency: 'rls',
      amount: '0.6',
      execution: 'limit',
      price: '520000000',
      clientOrderId: 'order1',
    },
  },
  {
    name: 'orders.create (stop_market, pro)',
    call: (c) =>
      c.orders.create({
        type: 'sell',
        srcCurrency: 'doge',
        dstCurrency: 'rls',
        amount: '64',
        execution: 'stop_market',
        stopPrice: 47500,
        pro: true,
      }),
    method: 'POST',
    path: '/market/orders/add',
    body: {
      type: 'sell',
      srcCurrency: 'doge',
      dstCurrency: 'rls',
      amount: '64',
      execution: 'stop_market',
      stopPrice: '47500',
      pro: true,
    },
  },
  {
    name: 'orders.create (explicit default mode)',
    call: (c) =>
      c.orders.create({
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'rls',
        amount: '1',
        price: '2',
        mode: 'default',
      }),
    method: 'POST',
    path: '/market/orders/add',
    body: {
      type: 'buy',
      srcCurrency: 'btc',
      dstCurrency: 'rls',
      amount: '1',
      execution: 'limit',
      price: '2',
    },
  },
  {
    name: 'orders.create (oco)',
    call: (c) =>
      c.orders.create({
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        amount: '0.01',
        mode: 'oco',
        price: 42390,
        stopPrice: 42700,
        stopLimitPrice: 42715,
      }),
    method: 'POST',
    path: '/market/orders/add',
    body: {
      type: 'buy',
      srcCurrency: 'btc',
      dstCurrency: 'usdt',
      amount: '0.01',
      mode: 'oco',
      price: '42390',
      stopPrice: '42700',
      stopLimitPrice: '42715',
    },
  },
  {
    name: 'orders.getStatus (id)',
    call: (c) => c.orders.getStatus({ id: 5684 }),
    method: 'POST',
    path: '/market/orders/status',
    body: { id: 5684 },
  },
  {
    name: 'orders.getStatus (clientOrderId)',
    call: (c) => c.orders.getStatus({ clientOrderId: 'order1' }),
    method: 'POST',
    path: '/market/orders/status',
    body: { clientOrderId: 'order1' },
  },
  {
    name: 'orders.list',
    call: (c) =>
      c.orders.list({
        status: 'all',
        srcCurrency: 'BTC',
        dstCurrency: 'usdt',
        details: 2,
        order: '-created_at',
        tradeType: 'spot',
        execution: 'limit',
        type: 'sell',
        page: 2,
        pageSize: 500,
      }),
    method: 'GET',
    path: '/market/orders/list',
    query: {
      status: 'all',
      srcCurrency: 'btc',
      dstCurrency: 'usdt',
      details: '2',
      order: '-created_at',
      tradeType: 'spot',
      execution: 'limit',
      type: 'sell',
      page: '2',
      pageSize: '500',
    },
  },
  {
    name: 'orders.updateStatus',
    call: (c) => c.orders.updateStatus({ order: 5684, status: 'canceled' }),
    method: 'POST',
    path: '/market/orders/update-status',
    body: { order: 5684, status: 'canceled' },
  },
  {
    name: 'orders.cancel (id)',
    call: (c) => c.orders.cancel(5684),
    method: 'POST',
    path: '/market/orders/update-status',
    body: { order: 5684, status: 'canceled' },
  },
  {
    name: 'orders.cancel (clientOrderId)',
    call: (c) => c.orders.cancel({ clientOrderId: 'order1' }),
    method: 'POST',
    path: '/market/orders/update-status',
    body: { clientOrderId: 'order1', status: 'canceled' },
  },
  {
    name: 'orders.cancelBulk',
    call: (c) =>
      c.orders.cancelBulk({
        execution: 'limit',
        srcCurrency: 'btc',
        dstCurrency: 'rls',
        hours: 2.4,
        tradeType: 'spot',
      }),
    method: 'POST',
    path: '/market/orders/cancel-old',
    body: {
      execution: 'limit',
      srcCurrency: 'btc',
      dstCurrency: 'rls',
      hours: 2.4,
      tradeType: 'spot',
    },
  },
  {
    name: 'orders.replace',
    call: (c) =>
      c.orders.replace({
        cancelOrderId: 123456,
        type: 'buy',
        execution: 'limit',
        srcCurrency: 'BTC',
        dstCurrency: 'usdt',
        amount: '0.006',
        price: '50100',
        clientOrderId: 'btc-buy-v2',
      }),
    method: 'POST',
    path: '/market/orders/replace',
    body: {
      cancelOrderId: 123456,
      type: 'buy',
      srcCurrency: 'btc',
      dstCurrency: 'usdt',
      amount: '0.006',
      execution: 'limit',
      price: '50100',
      clientOrderId: 'btc-buy-v2',
    },
  },
  {
    name: 'orders.replace (by client id, OCO)',
    call: (c) =>
      c.orders.replace({
        cancelClientOrderId: 'btc-buy-v1',
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        amount: '0.006',
        mode: 'oco',
        price: '51000',
        stopPrice: '49000',
        stopLimitPrice: '48900',
      }),
    method: 'POST',
    path: '/market/orders/replace',
    body: {
      cancelClientOrderId: 'btc-buy-v1',
      type: 'buy',
      srcCurrency: 'btc',
      dstCurrency: 'usdt',
      amount: '0.006',
      mode: 'oco',
      price: '51000',
      stopPrice: '49000',
      stopLimitPrice: '48900',
    },
  },
  {
    name: 'orders.replace (stop loss only)',
    call: (c) =>
      c.orders.replace({
        cancelOrderId: 7,
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        amount: '0.006',
        price: '50100',
        exitOrders: [{ stopPrice: '48000', stopLimitPrice: '47900' }],
      }),
    method: 'POST',
    path: '/market/orders/replace',
    body: {
      cancelOrderId: 7,
      type: 'buy',
      srcCurrency: 'btc',
      dstCurrency: 'usdt',
      amount: '0.006',
      execution: 'limit',
      price: '50100',
      exitOrders: [{ stopPrice: '48000', stopLimitPrice: '47900' }],
    },
  },
  {
    name: 'orders.create (take profit and stop loss)',
    call: (c) =>
      c.orders.create({
        type: 'sell',
        execution: 'limit',
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        amount: '0.01',
        price: '49000',
        clientOrderId: 'sell-order-1',
        exitOrders: [
          {
            price: 48000,
            stopPrice: '49500',
            stopLimitPrice: '49600',
            clientOrderId: 'buy-exit-order-1',
          },
        ],
      }),
    method: 'POST',
    path: '/market/orders/add',
    body: {
      type: 'sell',
      srcCurrency: 'btc',
      dstCurrency: 'usdt',
      amount: '0.01',
      execution: 'limit',
      price: '49000',
      clientOrderId: 'sell-order-1',
      exitOrders: [
        {
          price: '48000',
          stopPrice: '49500',
          stopLimitPrice: '49600',
          clientOrderId: 'buy-exit-order-1',
        },
      ],
    },
  },
  {
    name: 'orders.create (empty exitOrders is omitted)',
    call: (c) =>
      c.orders.create({
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        amount: '1',
        price: '2',
        exitOrders: [],
      }),
    method: 'POST',
    path: '/market/orders/add',
    body: {
      type: 'buy',
      srcCurrency: 'btc',
      dstCurrency: 'usdt',
      amount: '1',
      execution: 'limit',
      price: '2',
    },
  },
  {
    name: 'orders.editExitOrders',
    call: (c) => c.orders.editExitOrders({ id: 25, exitOrders: [{ price: '48000' }] }),
    method: 'POST',
    path: '/market/orders/edit-exit-orders',
    body: { id: 25, exitOrders: [{ price: '48000' }] },
  },
  {
    name: 'orders.editExitOrders (remove)',
    call: (c) => c.orders.editExitOrders({ id: 25, exitOrders: [] }),
    method: 'POST',
    path: '/market/orders/edit-exit-orders',
    body: { id: 25, exitOrders: [] },
  },
  {
    name: 'orders.list (with trades)',
    call: (c) => c.orders.list({ details: 2, includeTrades: true, pageSize: 50 }),
    method: 'GET',
    path: '/market/orders/list',
    query: { details: '2', includeTrades: 'true', pageSize: '50' },
  },
  {
    name: 'orders.list (TP/SL strategy)',
    call: (c) => c.orders.list({ status: 'all', strategyId: 42 }),
    method: 'GET',
    path: '/market/orders/list',
    query: { status: 'all', strategyId: '42' },
  },
  {
    name: 'orders.replace (both identifiers, market)',
    call: (c) =>
      c.orders.replace({
        cancelOrderId: 7,
        cancelClientOrderId: 'old',
        type: 'sell',
        srcCurrency: 'usdt',
        dstCurrency: 'rls',
        amount: '10',
        execution: 'market',
      }),
    method: 'POST',
    path: '/market/orders/replace',
    body: {
      cancelOrderId: 7,
      cancelClientOrderId: 'old',
      type: 'sell',
      srcCurrency: 'usdt',
      dstCurrency: 'rls',
      amount: '10',
      execution: 'market',
    },
  },
  {
    name: 'orders.listTrades',
    call: (c) =>
      c.orders.listTrades({
        srcCurrency: 'usdt',
        dstCurrency: 'rls',
        fromId: 10023,
        tradeType: 'sell',
        tradeOrder: 'asc',
        pageSize: 500,
      }),
    method: 'GET',
    path: '/market/trades/list',
    query: {
      srcCurrency: 'usdt',
      dstCurrency: 'rls',
      fromId: '10023',
      tradeType: 'sell',
      tradeOrder: 'asc',
      pageSize: '500',
    },
  },
  {
    name: 'orders.batchCreate',
    call: (c) =>
      c.orders.batchCreate(
        [
          { type: 'buy', srcCurrency: 'btc', dstCurrency: 'rls', amount: '0.6', price: 520000000 },
          {
            type: 'buy',
            srcCurrency: 'btc',
            dstCurrency: 'usdt',
            amount: '0.01',
            mode: 'oco',
            price: 42390,
            stopPrice: 42700,
            stopLimitPrice: 42715,
          },
        ],
        { pro: true },
      ),
    method: 'POST',
    path: '/market/orders/batch-add',
    body: {
      data: [
        {
          type: 'buy',
          srcCurrency: 'btc',
          dstCurrency: 'rls',
          amount: '0.6',
          execution: 'limit',
          price: '520000000',
        },
        {
          type: 'buy',
          srcCurrency: 'btc',
          dstCurrency: 'usdt',
          amount: '0.01',
          mode: 'oco',
          price: '42390',
          stopPrice: '42700',
          stopLimitPrice: '42715',
        },
      ],
      pro: 'yes',
    },
  },
  {
    name: 'orders.batchCancel',
    call: (c) => c.orders.batchCancel([1, 2]),
    method: 'POST',
    path: '/market/orders/cancel-batch',
    body: { orderIds: [1, 2] },
  },
  {
    name: 'orders.getOpenCount',
    call: (c) => c.orders.getOpenCount({ tradeType: 'margin' }),
    method: 'GET',
    path: '/market/orders/open-count',
    query: { tradeType: 'margin' },
  },

  // --- Margin -------------------------------------------------------------------------------
  {
    name: 'margin.getMarkets',
    call: (c) => c.margin.getMarkets(),
    method: 'GET',
    path: '/margin/markets/list',
    auth: 'optional',
  },
  {
    name: 'margin.getLiquidityPools',
    call: (c) => c.margin.getLiquidityPools(),
    method: 'GET',
    path: '/liquidity-pools/list',
    auth: 'optional',
  },
  {
    name: 'margin.getDelegationLimit',
    call: (c) => c.margin.getDelegationLimit('btcusdt'),
    method: 'GET',
    path: '/margin/v2/delegation-limit',
    query: { market: 'BTCUSDT' },
  },
  {
    name: 'margin.createOrder',
    call: (c) =>
      c.margin.createOrder({
        srcCurrency: 'btc',
        dstCurrency: 'rls',
        leverage: '2',
        amount: '0.01',
        price: '6400000000',
      }),
    method: 'POST',
    path: '/margin/orders/add',
    body: {
      srcCurrency: 'btc',
      dstCurrency: 'rls',
      type: 'sell',
      leverage: '2',
      amount: '0.01',
      execution: 'limit',
      price: '6400000000',
    },
  },
  {
    name: 'margin.createOrder (market, clientOrderId)',
    call: (c) =>
      c.margin.createOrder({
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        type: 'buy',
        amount: '0.01',
        execution: 'market',
        clientOrderId: 'm-1',
      }),
    method: 'POST',
    path: '/margin/orders/add',
    body: {
      srcCurrency: 'btc',
      dstCurrency: 'usdt',
      type: 'buy',
      amount: '0.01',
      execution: 'market',
      clientOrderId: 'm-1',
    },
  },
  {
    name: 'margin.createOrder (take profit and stop loss)',
    call: (c) =>
      c.margin.createOrder({
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        leverage: 2,
        amount: '0.01',
        price: '49000',
        exitOrders: [
          {
            price: '48000',
            stopPrice: '49500',
            stopLimitPrice: '49600',
            clientOrderId: 'exit-order-1',
          },
        ],
      }),
    method: 'POST',
    path: '/margin/orders/add',
    body: {
      srcCurrency: 'btc',
      dstCurrency: 'usdt',
      type: 'sell',
      leverage: '2',
      amount: '0.01',
      execution: 'limit',
      price: '49000',
      exitOrders: [
        {
          price: '48000',
          stopPrice: '49500',
          stopLimitPrice: '49600',
          clientOrderId: 'exit-order-1',
        },
      ],
    },
  },
  {
    name: 'margin.editExitOrders',
    call: (c) =>
      c.margin.editExitOrders({
        id: 25,
        exitOrders: [{ stopPrice: '49500', stopLimitPrice: '49600' }],
      }),
    method: 'POST',
    path: '/margin/orders/edit-exit-orders',
    body: { id: 25, exitOrders: [{ stopPrice: '49500', stopLimitPrice: '49600' }] },
  },
  {
    name: 'margin.createOrder (oco, buy)',
    call: (c) =>
      c.margin.createOrder({
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        type: 'buy',
        leverage: 1.5,
        amount: '0.01',
        mode: 'oco',
        price: '13400',
        stopPrice: '12600',
        stopLimitPrice: '12610',
      }),
    method: 'POST',
    path: '/margin/orders/add',
    body: {
      srcCurrency: 'btc',
      dstCurrency: 'usdt',
      type: 'buy',
      leverage: '1.5',
      amount: '0.01',
      mode: 'oco',
      execution: 'limit',
      price: '13400',
      stopPrice: '12600',
      stopLimitPrice: '12610',
    },
  },
  {
    name: 'margin.listPositions',
    call: (c) => c.margin.listPositions({ srcCurrency: 'btc', status: 'past', page: 1 }),
    method: 'GET',
    path: '/positions/list',
    query: { srcCurrency: 'btc', status: 'past', page: '1' },
  },
  {
    name: 'margin.getPosition',
    call: (c) => c.margin.getPosition(128),
    method: 'GET',
    path: '/positions/128/status',
  },
  {
    name: 'margin.closePosition',
    call: (c) => c.margin.closePosition(128, { amount: '0.0100150225', price: '6200000000' }),
    method: 'POST',
    path: '/positions/128/close',
    body: { amount: '0.0100150225', execution: 'limit', price: '6200000000' },
  },
  {
    name: 'margin.closePosition (stop_market, clientOrderId)',
    call: (c) =>
      c.margin.closePosition(128, {
        amount: '0.01',
        execution: 'stop_market',
        stopPrice: '6100000000',
        clientOrderId: 'close-1',
      }),
    method: 'POST',
    path: '/positions/128/close',
    body: {
      amount: '0.01',
      execution: 'stop_market',
      stopPrice: '6100000000',
      clientOrderId: 'close-1',
    },
  },
  {
    name: 'margin.editCollateral',
    call: (c) => c.margin.editCollateral(128, '230000000'),
    method: 'POST',
    path: '/positions/128/edit-collateral',
    body: { collateral: '230000000' },
  },

  // --- Withdrawals --------------------------------------------------------------------------
  {
    name: 'withdrawals.create (invoice)',
    call: (c) => c.withdrawals.create({ wallet: 3456, invoice: 'lnbc123m1' }, { totp: '123456' }),
    method: 'POST',
    path: '/users/wallets/withdraw',
    body: { wallet: 3456, invoice: 'lnbc123m1' },
    totp: '123456',
  },
  {
    name: 'withdrawals.create (address)',
    call: (c) =>
      c.withdrawals.create({
        wallet: 3456,
        network: 'XRP',
        address: 'rAddr',
        amount: 0.123,
        tag: '123456',
        explanations: 'note',
      }),
    method: 'POST',
    path: '/users/wallets/withdraw',
    body: {
      wallet: 3456,
      network: 'XRP',
      explanations: 'note',
      address: 'rAddr',
      amount: '0.123',
      tag: '123456',
    },
  },
  {
    name: 'withdrawals.confirm',
    call: (c) => c.withdrawals.confirm({ withdraw: 432, otp: '023005' }),
    method: 'POST',
    path: '/users/wallets/withdraw-confirm',
    body: { withdraw: 432, otp: '023005' },
  },
  {
    name: 'withdrawals.cancel',
    call: (c) => c.withdrawals.cancel({ withdraw: 432 }),
    method: 'POST',
    path: '/users/wallets/withdraw-cancel',
    body: { withdraw: 432 },
  },
  {
    name: 'withdrawals.get',
    call: (c) => c.withdrawals.get(433),
    method: 'GET',
    path: '/withdraws/433',
  },
  {
    name: 'withdrawals.list',
    call: (c) => c.withdrawals.list({ wallet: 3456, pageSize: 20 }),
    method: 'GET',
    path: '/users/wallets/withdraws/list',
    query: { wallet: '3456', pageSize: '20' },
  },
  {
    name: 'withdrawals.list (all wallets)',
    call: (c) => c.withdrawals.list({ wallet: 'all', page: 100 }),
    method: 'GET',
    path: '/users/wallets/withdraws/list',
    query: { wallet: 'all', page: '100' },
  },
  {
    name: 'rialWithdrawals.create',
    call: (c) =>
      c.rialWithdrawals.create({ destinationBankAccountId: 13568, amount: '2500000000' }),
    method: 'POST',
    path: '/cobank/withdraw',
    body: { destinationBankAccountId: 13568, amount: '2500000000' },
  },
  {
    name: 'rialWithdrawals.cancel',
    call: (c) => c.rialWithdrawals.cancel('CW430542'),
    method: 'POST',
    path: '/cobank/withdraw/CW430542/cancel',
  },
  {
    name: 'rialWithdrawals.get',
    call: (c) => c.rialWithdrawals.get('CW430542'),
    method: 'GET',
    path: '/cobank/withdraw/CW430542',
  },
  {
    name: 'rialWithdrawals.get (legacy id)',
    call: (c) => c.rialWithdrawals.get('WJ12'),
    method: 'GET',
    path: '/cobank/withdraw/WJ12',
  },
  {
    name: 'rialWithdrawals.getBanks',
    call: (c) => c.rialWithdrawals.getBanks(),
    method: 'GET',
    path: '/cobank/withdraw-banks',
  },

  // --- Address book -------------------------------------------------------------------------
  {
    name: 'addressBook.list',
    call: (c) => c.addressBook.list({ network: 'BSC' }),
    method: 'GET',
    path: '/address_book',
    query: { network: 'BSC' },
  },
  {
    name: 'addressBook.validateAddress',
    call: (c) => c.addressBook.validateAddress({ network: 'xrp', address: 'rAddr', tag: '42' }),
    method: 'GET',
    path: '/security/validate-address-network',
    query: { network: 'XRP', address: 'rAddr', tag: '42' },
  },
  {
    name: 'addressBook.createItem',
    call: (c) =>
      c.addressBook.createItem({ title: 'cold', network: 'trx', address: 'TAddr', tfaCode: '1' }),
    method: 'POST',
    path: '/security/address-book-item/create',
    body: { title: 'cold', network: 'TRX', address: 'TAddr', tfaCode: '1' },
  },
  {
    name: 'addressBook.createItem (tag)',
    call: (c) =>
      c.addressBook.createItem({
        title: 'x',
        network: 'XRP',
        address: 'rAddr',
        tag: '9',
        tfaCode: '1',
      }),
    method: 'POST',
    path: '/security/address-book-item/create',
    body: { title: 'x', network: 'XRP', address: 'rAddr', tag: '9', tfaCode: '1' },
  },
  {
    name: 'addressBook.confirmItem',
    call: (c) => c.addressBook.confirmItem({ id: 12, otpCode: '654321' }),
    method: 'POST',
    path: '/security/address-book-item/confirm',
    body: { id: 12, otpCode: '654321' },
  },
  {
    name: 'addressBook.add',
    call: (c) =>
      c.addressBook.add({
        title: 'test',
        network: 'bsc',
        address: '0xabc',
        otpCode: '123456',
        tfaCode: '654321',
      }),
    method: 'POST',
    path: '/address_book',
    body: { title: 'test', network: 'BSC', address: '0xabc', otpCode: '123456', tfaCode: '654321' },
  },
  {
    name: 'addressBook.delete',
    call: (c) => c.addressBook.delete(5),
    method: 'DELETE',
    path: '/address_book/5/delete',
  },
  {
    name: 'addressBook.activateWhitelist',
    call: (c) => c.addressBook.activateWhitelist(),
    method: 'POST',
    path: '/address_book/whitelist/activate',
  },
  {
    name: 'addressBook.deactivateWhitelist',
    call: (c) => c.addressBook.deactivateWhitelist({ otpCode: '1234', tfaCode: '12345' }),
    method: 'POST',
    path: '/address_book/whitelist/deactivate',
    body: { otpCode: '1234', tfaCode: '12345' },
  },

  // --- Security -----------------------------------------------------------------------------
  {
    name: 'security.getLoginAttempts',
    call: (c) => c.security.getLoginAttempts(),
    method: 'POST',
    path: '/users/login-attempts',
  },
  {
    name: 'security.activateEmergencyCancel',
    call: (c) => c.security.activateEmergencyCancel(),
    method: 'POST',
    path: '/security/emergency-cancel/activate',
  },
  {
    name: 'security.getEmergencyCancelCode',
    call: (c) => c.security.getEmergencyCancelCode(),
    method: 'POST',
    path: '/security/emergency-cancel/get-code',
  },
  {
    name: 'security.setAntiPhishingCode',
    call: (c) => c.security.setAntiPhishingCode({ code: 'sample_code', otpCode: '12345' }),
    method: 'POST',
    path: '/security/anti-phishing',
    body: { code: 'sample_code', otpCode: '12345' },
  },
  {
    name: 'security.getAntiPhishingCode',
    call: (c) => c.security.getAntiPhishingCode(),
    method: 'GET',
    path: '/security/anti-phishing',
  },
  {
    name: 'security.requestOtp',
    call: (c) => c.security.requestOtp({ type: 'email', usage: 'address_book' }),
    method: 'POST',
    path: '/v2/otp/request',
    body: { type: 'email', usage: 'address_book' },
  },

  // --- Referral -----------------------------------------------------------------------------
  {
    name: 'referral.listLinks',
    call: (c) => c.referral.listLinks(),
    method: 'POST',
    path: '/users/referral/links-list',
  },
  {
    name: 'referral.createLink',
    call: (c) => c.referral.createLink({ friendShare: 10 }),
    method: 'POST',
    path: '/users/referral/links-add',
    body: { friendShare: 10 },
  },
  {
    name: 'referral.createLink (agenda)',
    call: (c) => c.referral.createLink({ agenda: 'default' }),
    method: 'POST',
    path: '/users/referral/links-add',
    body: { friendShare: 0, agenda: 'default' },
  },
  {
    name: 'referral.getStatus',
    call: (c) => c.referral.getStatus(),
    method: 'POST',
    path: '/users/referral/referral-status',
  },
  {
    name: 'referral.setReferrer',
    call: (c) => c.referral.setReferrer('40404'),
    method: 'POST',
    path: '/users/referral/set-referrer',
    body: { referrerCode: '40404' },
  },

  // --- Portfolio ----------------------------------------------------------------------------
  {
    name: 'portfolio.getDailyProfit',
    call: (c) => c.portfolio.getDailyProfit({ monthly: true }),
    method: 'POST',
    path: '/users/portfolio/last-week-daily-profit',
    body: { monthly: true },
  },
  {
    name: 'portfolio.getDailyTotalProfit',
    call: (c) => c.portfolio.getDailyTotalProfit(),
    method: 'POST',
    path: '/users/portfolio/last-week-daily-total-profit',
  },
  {
    name: 'portfolio.getDailyTotalProfit (monthly)',
    call: (c) => c.portfolio.getDailyTotalProfit({ monthly: true }),
    method: 'POST',
    path: '/users/portfolio/last-week-daily-total-profit',
    body: { monthly: true },
  },
  {
    name: 'portfolio.getMonthlyTotalProfit',
    call: (c) => c.portfolio.getMonthlyTotalProfit(),
    method: 'POST',
    path: '/users/portfolio/last-month-total-profit',
  },

  // --- Auth & API keys ----------------------------------------------------------------------
  {
    name: 'auth.getWebSocketToken',
    call: (c) => c.auth.getWebSocketToken(),
    method: 'GET',
    path: '/auth/ws/token/',
  },
  {
    name: 'apiKeys.create',
    call: (c) =>
      c.apiKeys.create(
        {
          name: 'my-api-key',
          description: 'internal',
          permissions: ['READ', 'TRADE', 'READ'],
          ipAddressesWhitelist: ['192.168.1.10'],
          expirationDate: new Date('2025-12-31T23:59:59Z'),
        },
        { totp: '999999' },
      ),
    method: 'POST',
    path: '/apikeys/create',
    body: {
      name: 'my-api-key',
      description: 'internal',
      permissions: 'READ,TRADE',
      ipAddressesWhitelist: ['192.168.1.10'],
      expirationDate: '2025-12-31T23:59:59.000Z',
    },
    totp: '999999',
  },
  {
    name: 'apiKeys.list',
    call: (c) => c.apiKeys.list(),
    method: 'GET',
    path: '/apikeys/list',
  },
  {
    name: 'apiKeys.update (url-encodes the key)',
    call: (c) => c.apiKeys.update('ab/c+d=', { name: 'renamed' }, { totp: '111111' }),
    method: 'POST',
    path: '/apikeys/update/ab%2Fc%2Bd%3D',
    body: { name: 'renamed' },
    totp: '111111',
  },
  {
    name: 'apiKeys.delete',
    call: (c) =>
      c.apiKeys.delete('5XOCQZSPLQM4MiLzuUnZoBuqgYgTKl40W2X5j1pxfIA=', { totp: '222222' }),
    method: 'POST',
    path: '/apikeys/delete/5XOCQZSPLQM4MiLzuUnZoBuqgYgTKl40W2X5j1pxfIA%3D',
    totp: '222222',
  },
];

describe('endpoint mapping', () => {
  it.each(cases)('$name → $method $path', async (tc) => {
    const { client, last } = createTestClient({ token: 'secret-token' }, (request) =>
      jsonResponse(
        request.url.pathname === '/market/udf/history' ? { s: 'no_data' } : { status: 'ok' },
      ),
    );

    await tc.call(client);
    const request = last();

    expect(request.method).toBe(tc.method);
    expect(request.url.pathname).toBe(tc.path);
    expect(queryOf(request)).toEqual(tc.query ?? {});
    expect(request.body).toEqual(tc.body);

    if (tc.body === undefined) expect(request.headers['content-type']).toBeUndefined();
    else expect(request.headers['content-type']).toBe('application/json');

    if (tc.auth === 'none') expect(request.headers.authorization).toBeUndefined();
    else expect(request.headers.authorization).toBe('Token secret-token');

    expect(request.headers['x-totp']).toBe(tc.totp);
  });

  it('covers every public resource method', () => {
    const { client } = createTestClient();
    const resources = [
      'market',
      'system',
      'account',
      'wallets',
      'depositAddresses',
      'internalTransfers',
      'orders',
      'margin',
      'withdrawals',
      'rialWithdrawals',
      'addressBook',
      'security',
      'referral',
      'portfolio',
      'auth',
      'apiKeys',
    ] as const;
    const tested = new Set(cases.map((tc) => tc.name.split(' ')[0]));
    // Login/logout have dedicated tests because they mutate client state.
    const excluded = new Set(['auth.login', 'auth.logout']);

    const missing: string[] = [];
    for (const name of resources) {
      const proto = Object.getPrototypeOf(client[name]) as object;
      for (const method of Object.getOwnPropertyNames(proto)) {
        if (method === 'constructor') continue;
        const id = `${name}.${method}`;
        if (!tested.has(id) && !excluded.has(id)) missing.push(id);
      }
    }
    expect(missing).toEqual([]);
  });

  it('allows optional-auth endpoints without credentials', async () => {
    const { client, last } = createTestClient({}, () =>
      jsonResponse({ status: 'ok', markets: {} }),
    );
    await client.margin.getMarkets();
    expect(last().headers.authorization).toBeUndefined();
  });
});
