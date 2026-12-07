import { describe, expect, it } from 'vitest';
import { NobitexValidationError, type NobitexClient } from '../../src/index.js';
import { createTestClient } from '../helpers/mock-fetch.js';

type Case = [name: string, call: (client: NobitexClient) => Promise<unknown>, param: string];

const limitOrder = {
  type: 'buy',
  srcCurrency: 'btc',
  dstCurrency: 'usdt',
  amount: '1',
  price: '10',
} as const;
const stopLoss = [{ stopPrice: '9', stopLimitPrice: '8' }];

// Casts simulate plain-JavaScript callers bypassing the type system.
const cases: Case[] = [
  // Path-safety of symbols and ids
  ['symbol with slash', (c) => c.market.getOrderBook('BTC/IRT'), 'symbol'],
  ['symbol "all" on getOrderBook', (c) => c.market.getOrderBook('all'), 'symbol'],
  ['empty symbol', (c) => c.market.getTrades(''), 'symbol'],
  ['path traversal in rial id', (c) => c.rialWithdrawals.get('../users'), 'withdrawId'],
  ['non-integer position id', (c) => c.margin.getPosition(1.5), 'positionId'],
  ['negative withdraw id', (c) => c.withdrawals.get(-1), 'withdrawId'],

  // Market data
  [
    'bad OHLC resolution',
    (c) => c.market.getOHLC({ symbol: 'BTCIRT', resolution: '2' as '1', to: 1 }),
    'resolution',
  ],
  [
    'millisecond OHLC timestamp',
    (c) => c.market.getOHLC({ symbol: 'BTCIRT', resolution: 'D', to: 1.5 }),
    'to',
  ],
  [
    'invalid OHLC Date',
    (c) => c.market.getOHLC({ symbol: 'BTCIRT', resolution: 'D', to: new Date('x') }),
    'to',
  ],
  [
    'zero countback',
    (c) => c.market.getOHLC({ symbol: 'BTCIRT', resolution: 'D', to: 1, countback: 0 }),
    'countback',
  ],
  [
    'zero OHLC page',
    (c) => c.market.getOHLC({ symbol: 'BTCIRT', resolution: 'D', to: 1, page: 0 }),
    'page',
  ],

  // Spot orders
  [
    'invalid side',
    (c) =>
      c.orders.create({
        type: 'hold' as 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'rls',
        amount: '1',
        price: '1',
      }),
    'type',
  ],
  [
    'limit order without price',
    (c) =>
      c.orders.create({
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'rls',
        amount: '1',
      } as never),
    'price',
  ],
  [
    'stop order without stopPrice',
    (c) =>
      c.orders.create({
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'rls',
        amount: '1',
        execution: 'stop_limit',
        price: '1',
      } as never),
    'stopPrice',
  ],
  [
    'stopPrice on a limit order',
    (c) =>
      c.orders.create({
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'rls',
        amount: '1',
        price: '1',
        stopPrice: '2',
      } as never),
    'stopPrice',
  ],
  [
    'unknown execution',
    (c) =>
      c.orders.create({
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'rls',
        amount: '1',
        execution: 'iceberg',
        price: '1',
      } as never),
    'execution',
  ],
  [
    'zero amount',
    (c) =>
      c.orders.create({ type: 'buy', srcCurrency: 'btc', dstCurrency: 'rls', amount: 0, price: 1 }),
    'amount',
  ],
  [
    'negative price',
    (c) =>
      c.orders.create({
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'rls',
        amount: 1,
        price: -1,
      }),
    'price',
  ],
  [
    'non-numeric amount string',
    (c) =>
      c.orders.create({
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'rls',
        amount: '1,000',
        price: 1,
      }),
    'amount',
  ],
  [
    'NaN price',
    (c) =>
      c.orders.create({
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'rls',
        amount: 1,
        price: Number.NaN,
      }),
    'price',
  ],
  [
    'clientOrderId over 32 chars',
    (c) =>
      c.orders.create({
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'rls',
        amount: 1,
        price: 1,
        clientOrderId: 'x'.repeat(33),
      }),
    'clientOrderId',
  ],
  [
    'OCO with non-oco mode',
    (c) =>
      c.orders.create({
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        amount: 1,
        mode: 'otoco',
        price: 1,
        stopPrice: 2,
        stopLimitPrice: 3,
      } as never),
    'mode',
  ],
  [
    'missing srcCurrency',
    (c) =>
      c.orders.create({ type: 'buy', srcCurrency: '', dstCurrency: 'rls', amount: 1, price: 1 }),
    'srcCurrency',
  ],
  ['getStatus without id', (c) => c.orders.getStatus({ id: 0 }), 'id'],
  [
    'getStatus empty clientOrderId',
    (c) => c.orders.getStatus({ clientOrderId: '' }),
    'clientOrderId',
  ],
  ['list with fromId and page', (c) => c.orders.list({ fromId: 5, page: 2 }), 'page'],
  ['list with invalid status', (c) => c.orders.list({ status: 'active' as 'open' }), 'status'],
  ['list with invalid order', (c) => c.orders.list({ order: 'amount' as 'id' }), 'order'],
  ['list with invalid details', (c) => c.orders.list({ details: 3 as 2 }), 'details'],
  ['list pageSize > 1000', (c) => c.orders.list({ pageSize: 1001 }), 'pageSize'],
  ['list with bad type', (c) => c.orders.list({ type: 'x' as 'buy' }), 'type'],
  ['list with bad execution', (c) => c.orders.list({ execution: 'x' as 'limit' }), 'execution'],
  ['list with bad tradeType', (c) => c.orders.list({ tradeType: 'x' as 'spot' }), 'tradeType'],
  ['list with page 0', (c) => c.orders.list({ page: 0 }), 'page'],
  [
    'updateStatus to done',
    (c) => c.orders.updateStatus({ order: 1, status: 'done' as 'canceled' }),
    'status',
  ],
  [
    'updateStatus bad order id',
    (c) => c.orders.updateStatus({ order: 0, status: 'canceled' }),
    'order',
  ],
  [
    'updateStatus empty clientOrderId',
    (c) => c.orders.updateStatus({ clientOrderId: ' ', status: 'canceled' }),
    'clientOrderId',
  ],
  ['cancelBulk negative hours', (c) => c.orders.cancelBulk({ hours: -1 }), 'hours'],
  [
    'cancelBulk bad execution',
    (c) => c.orders.cancelBulk({ execution: 'x' as 'limit' }),
    'execution',
  ],
  [
    'cancelBulk bad tradeType',
    (c) => c.orders.cancelBulk({ tradeType: 'x' as 'spot' }),
    'tradeType',
  ],
  ['listTrades with only src', (c) => c.orders.listTrades({ srcCurrency: 'btc' }), 'srcCurrency'],
  ['listTrades bad fromId', (c) => c.orders.listTrades({ fromId: -3 }), 'fromId'],
  ['batchCreate with no orders', (c) => c.orders.batchCreate([]), 'orders'],
  [
    'batchCancel with 21 ids',
    (c) => c.orders.batchCancel(Array.from({ length: 21 }, (_, i) => i + 1)),
    'orderIds',
  ],
  ['batchCancel with bad id', (c) => c.orders.batchCancel([1, 0]), 'orderIds[1]'],
  [
    'getOpenCount bad tradeType',
    (c) => c.orders.getOpenCount({ tradeType: 'x' as 'spot' }),
    'tradeType',
  ],

  // Margin
  [
    'leverage below 1',
    (c) =>
      c.margin.createOrder({
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        leverage: '0.5',
        amount: '1',
        price: '1',
      }),
    'leverage',
  ],
  [
    'leverage not a 0.5 step',
    (c) =>
      c.margin.createOrder({
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        leverage: 2.3,
        amount: '1',
        price: '1',
      }),
    'leverage',
  ],
  [
    'margin bad side',
    (c) =>
      c.margin.createOrder({
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        type: 'long' as 'buy',
        amount: '1',
        price: '1',
      }),
    'type',
  ],
  ['delegation limit bad market', (c) => c.margin.getDelegationLimit('BTC USDT'), 'market'],
  ['positions bad status', (c) => c.margin.listPositions({ status: 'open' as 'active' }), 'status'],
  ['positions pageSize 0', (c) => c.margin.listPositions({ pageSize: 0 }), 'pageSize'],
  [
    'close position without amount',
    (c) => c.margin.closePosition(1, { price: '1' } as never),
    'amount',
  ],
  ['edit collateral zero', (c) => c.margin.editCollateral(1, 0), 'collateral'],

  // Wallets
  ['wallet list bad type', (c) => c.wallets.list({ type: 'futures' as 'spot' }), 'type'],
  ['summaries bad type', (c) => c.wallets.getSummaries({ type: 'futures' as 'spot' }), 'type'],
  ['balance empty currency', (c) => c.wallets.getBalance(''), 'currency'],
  ['transactions without wallet', (c) => c.wallets.getTransactions({ wallet: 0 }), 'wallet'],
  [
    'transactions pageSize 101',
    (c) => c.wallets.getTransactions({ wallet: 1, pageSize: 101 }),
    'pageSize',
  ],
  ['transactions page 0', (c) => c.wallets.getTransactions({ wallet: 1, page: 0 }), 'page'],
  [
    'history from after to',
    (c) => c.wallets.getTransactionHistory({ from: '2024-02-01', to: '2024-01-01' }),
    'from',
  ],
  ['history invalid date', (c) => c.wallets.getTransactionHistory({ from: 'yesterday' }), 'from'],
  ['history bad fromId', (c) => c.wallets.getTransactionHistory({ fromId: 0 }), 'fromId'],
  ['deposits bad date format', (c) => c.wallets.getDeposits({ from: '12/05/2022' }), 'from'],
  ['deposits invalid Date', (c) => c.wallets.getDeposits({ to: new Date('nope') }), 'to'],
  ['deposits bad wallet', (c) => c.wallets.getDeposits({ wallet: -1 }), 'wallet'],
  [
    'generate address empty currency',
    (c) => c.wallets.generateAddress({ currency: '' }),
    'currency',
  ],
  ['generate address bad wallet', (c) => c.wallets.generateAddress({ wallet: 0 }), 'wallet'],
  [
    'transfer same wallets',
    (c) => c.wallets.transfer({ currency: 'rls', amount: '1', src: 'spot', dst: 'spot' }),
    'dst',
  ],
  [
    'transfer bad src',
    (c) => c.wallets.transfer({ currency: 'rls', amount: '1', src: 'x' as 'spot', dst: 'margin' }),
    'src',
  ],

  // Withdrawals
  [
    'withdraw without address',
    (c) => c.withdrawals.create({ wallet: 1, amount: '1' } as never),
    'address',
  ],
  [
    'withdraw tag with noTag',
    (c) => c.withdrawals.create({ wallet: 1, address: 'a', amount: '1', tag: 't', noTag: true }),
    'tag',
  ],
  ['withdraw empty invoice', (c) => c.withdrawals.create({ wallet: 1, invoice: '' }), 'invoice'],
  ['withdraw bad wallet', (c) => c.withdrawals.create({ wallet: 0, invoice: 'x' }), 'wallet'],
  ['confirm non-numeric otp', (c) => c.withdrawals.confirm({ withdraw: 1, otp: '12a4' }), 'otp'],
  ['withdraw list bad date', (c) => c.withdrawals.list({ from: '2024/01/01' }), 'from'],
  [
    'rial withdraw bad account',
    (c) => c.rialWithdrawals.create({ destinationBankAccountId: 0, amount: '1' }),
    'destinationBankAccountId',
  ],

  // Account & security
  ['add card without bank', (c) => c.account.addCard({ number: '1', bank: '' }), 'bank'],
  [
    'add account without shaba',
    (c) => c.account.addBankAccount({ number: '1', shaba: '', bank: 'b' }),
    'shaba',
  ],
  ['add favorites empty', (c) => c.account.addFavoriteMarkets([]), 'markets'],
  ['remove favorite empty', (c) => c.account.removeFavoriteMarket(''), 'market'],
  [
    'address book tag required',
    (c) =>
      c.addressBook.add({ title: 't', network: 'xrp', address: 'r', otpCode: '1', tfaCode: '2' }),
    'tag',
  ],
  [
    'address book missing tfa',
    (c) =>
      c.addressBook.add({ title: 't', network: 'BSC', address: 'r', otpCode: '1', tfaCode: '' }),
    'tfaCode',
  ],
  ['address book delete bad id', (c) => c.addressBook.delete(0), 'addressId'],
  [
    'deactivate whitelist missing otp',
    (c) => c.addressBook.deactivateWhitelist({ otpCode: '', tfaCode: '1' }),
    'otpCode',
  ],
  [
    'anti-phishing code too short',
    (c) => c.security.setAntiPhishingCode({ code: 'abc', otpCode: '1' }),
    'code',
  ],
  ['otp without usage', (c) => c.security.requestOtp({ type: 'email', usage: '' }), 'usage'],
  ['referral negative share', (c) => c.referral.createLink({ friendShare: -1 }), 'friendShare'],
  ['set referrer empty', (c) => c.referral.setReferrer(''), 'referrerCode'],
  [
    'login without password',
    (c) => c.auth.login({ username: 'u', password: '', captcha: 'c' }),
    'password',
  ],
  [
    'login without captcha',
    (c) => c.auth.login({ username: 'u', password: 'p' } as never),
    'captcha',
  ],
  [
    'login with the removed bot captcha',
    (c) => c.auth.login({ username: 'u', password: 'p', captcha: 'api' }),
    'captcha',
  ],
  [
    'login with a blank captcha',
    (c) => c.auth.login({ username: 'u', password: 'p', captcha: ' ' }),
    'captcha',
  ],

  // API keys
  [
    'api key no permissions',
    (c) => c.apiKeys.create({ name: 'n', permissions: [] }),
    'permissions',
  ],
  [
    'api key unknown permission',
    (c) => c.apiKeys.create({ name: 'n', permissions: ['ADMIN' as 'READ'] }),
    'permissions[0]',
  ],
  [
    'api key invalid expiry',
    (c) => c.apiKeys.create({ name: 'n', permissions: ['READ'], expirationDate: 'soon' }),
    'expirationDate',
  ],
  ['api key update nothing', (c) => c.apiKeys.update('k', {}, { totp: '1' }), 'params'],
  ['api key delete empty', (c) => c.apiKeys.delete('', { totp: '1' }), 'publicKey'],
  [
    'api key create without 2FA',
    (c) => c.apiKeys.create({ name: 'n', permissions: ['READ'] }),
    'totp',
  ],
  [
    'api key update without 2FA',
    (c) => c.apiKeys.update('k', { name: 'x' }, {} as { totp: string }),
    'totp',
  ],
  ['api key delete blank 2FA', (c) => c.apiKeys.delete('k', { totp: ' ' }), 'totp'],
  [
    'api key with more than 15 IPs',
    (c) =>
      c.apiKeys.create(
        {
          name: 'n',
          permissions: ['READ', 'ADDRESS_BOOK'],
          ipAddressesWhitelist: Array.from({ length: 16 }, (_, i) => `10.0.0.${i}`),
        },
        { totp: '1' },
      ),
    'ipAddressesWhitelist',
  ],

  // Spec sync (Mehr 1405)
  [
    'clientOrderId with forbidden characters',
    (c) =>
      c.orders.create({
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'rls',
        amount: '1',
        price: '1',
        clientOrderId: 'has space',
      }),
    'clientOrderId',
  ],
  [
    'clientOrderId lookup with "_"',
    (c) => c.orders.getStatus({ clientOrderId: 'a_b' }),
    'clientOrderId',
  ],
  [
    'unknown order mode',
    (c) =>
      c.orders.create({
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'rls',
        amount: '1',
        price: '1',
        mode: 'twap' as 'default',
      }),
    'mode',
  ],
  [
    'activating an order is no longer supported',
    (c) => c.orders.updateStatus({ order: 1, status: 'active' as 'canceled' }),
    'status',
  ],
  ['user trades pageSize > 500', (c) => c.orders.listTrades({ pageSize: 501 }), 'pageSize'],
  ['user trades page > 100', (c) => c.orders.listTrades({ page: 101 }), 'page'],
  [
    'user trades bad side filter',
    (c) => c.orders.listTrades({ tradeType: 'spot' as 'buy' }),
    'tradeType',
  ],
  [
    'user trades bad order',
    (c) => c.orders.listTrades({ tradeOrder: 'up' as 'asc' }),
    'tradeOrder',
  ],
  ['depth for "all"', (c) => c.market.getDepth('ALL'), 'symbol'],
  ['public trades for "all"', (c) => c.market.getTrades('all'), 'symbol'],
  [
    'margin market order with price',
    (c) =>
      c.margin.createOrder({
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        amount: '1',
        execution: 'market',
        price: '1',
      }),
    'price',
  ],
  [
    'margin OCO with clientOrderId',
    (c) =>
      c.margin.createOrder({
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        amount: '1',
        mode: 'oco',
        price: '1',
        stopPrice: '2',
        stopLimitPrice: '3',
        clientOrderId: 'x',
      } as never),
    'clientOrderId',
  ],
  [
    'margin close with bad clientOrderId',
    (c) => c.margin.closePosition(1, { amount: '1', price: '1', clientOrderId: '' }),
    'clientOrderId',
  ],
  ['positions pageSize 0', (c) => c.margin.listPositions({ pageSize: 0 }), 'pageSize'],
  ['positions page 1.5', (c) => c.margin.listPositions({ page: 1.5 }), 'page'],
  ['withdraw list page > 100', (c) => c.withdrawals.list({ page: 101 }), 'page'],
  ['withdraw cancel without id', (c) => c.withdrawals.cancel({ withdraw: 0 }), 'withdraw'],
  ['malformed rial withdraw id', (c) => c.rialWithdrawals.cancel('AB123'), 'withdrawId'],
  [
    'address item on tag network without tag',
    (c) => c.addressBook.createItem({ title: 't', network: 'xrp', address: 'r', tfaCode: '1' }),
    'tag',
  ],
  [
    'address item without 2FA',
    (c) => c.addressBook.createItem({ title: 't', network: 'trx', address: 'T', tfaCode: '' }),
    'tfaCode',
  ],
  ['address confirm bad id', (c) => c.addressBook.confirmItem({ id: -1, otpCode: '1' }), 'id'],
  [
    'address confirm without OTP',
    (c) => c.addressBook.confirmItem({ id: 1, otpCode: '' }),
    'otpCode',
  ],
  [
    'validate address without address',
    (c) => c.addressBook.validateAddress({ network: 'BTC', address: '' }),
    'address',
  ],
  ['delete card bad id', (c) => c.account.deleteCard({ id: 0 }), 'id'],
  ['delete bank account bad id', (c) => c.account.deleteBankAccount({ id: 1.2 }), 'id'],
  ['bank account without shaba', (c) => c.account.addBankAccount({ shaba: '' }), 'shaba'],
  ['wallet list bad type', (c) => c.wallets.list({ type: 'savings' as 'spot' }), 'type'],
  [
    'generate address without wallet or currency',
    (c) => c.wallets.generateAddress({} as { currency: string }),
    'currency',
  ],
  [
    'generate address bad addressType',
    (c) => c.wallets.generateAddress({ currency: 'btc', addressType: 'segwit' as 'legacy' }),
    'addressType',
  ],
  [
    'transaction history ISO string that is not a date',
    (c) => c.wallets.getTransactionHistory({ from: 'yesterday' }),
    'from',
  ],
  ['referral link empty agenda', (c) => c.referral.createLink({ agenda: ' ' }), 'agenda'],

  // Order replacement
  [
    'replace without a cancellation identifier',
    (c) =>
      c.orders.replace({
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        amount: '1',
        price: '1',
      } as never),
    'cancelOrderId',
  ],
  [
    'replace with a non-integer cancelOrderId',
    (c) =>
      c.orders.replace({
        cancelOrderId: 1.5,
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        amount: '1',
        price: '1',
      }),
    'cancelOrderId',
  ],
  [
    'replace with an invalid cancelClientOrderId',
    (c) =>
      c.orders.replace({
        cancelClientOrderId: 'bad id',
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        amount: '1',
        price: '1',
      }),
    'cancelClientOrderId',
  ],
  [
    'replace with an empty cancelClientOrderId',
    (c) =>
      c.orders.replace({
        cancelClientOrderId: '',
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        amount: '1',
        price: '1',
      }),
    'cancelClientOrderId',
  ],
  [
    'replace without a side',
    (c) =>
      c.orders.replace({
        cancelOrderId: 1,
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        amount: '1',
        price: '1',
      } as never),
    'type',
  ],
  [
    'replace limit order without price',
    (c) =>
      c.orders.replace({
        cancelOrderId: 1,
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        amount: '1',
      } as never),
    'price',
  ],
  [
    'replace with two exit orders',
    (c) =>
      c.orders.replace({
        cancelOrderId: 1,
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        amount: '1',
        price: '1',
        exitOrders: [{ price: '2' }, { price: '3' }],
      }),
    'exitOrders',
  ],
  [
    'replace with non-array exit orders',
    (c) =>
      c.orders.replace({
        cancelOrderId: 1,
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        amount: '1',
        price: '1',
        exitOrders: {} as never,
      }),
    'exitOrders',
  ],
  [
    'replace with an invalid new clientOrderId',
    (c) =>
      c.orders.replace({
        cancelOrderId: 1,
        type: 'buy',
        srcCurrency: 'btc',
        dstCurrency: 'usdt',
        amount: '1',
        price: '1',
        clientOrderId: 'a'.repeat(33),
      }),
    'clientOrderId',
  ],

  // Exit orders (TP/SL)
  [
    'TP/SL on a market order',
    (c) => c.orders.create({ ...limitOrder, execution: 'market', exitOrders: stopLoss } as never),
    'exitOrders',
  ],
  [
    'TP/SL on a stop-limit order',
    (c) =>
      c.orders.create({
        ...limitOrder,
        execution: 'stop_limit',
        stopPrice: '11',
        exitOrders: stopLoss,
      } as never),
    'exitOrders',
  ],
  [
    'TP/SL on a spot OCO order',
    (c) =>
      c.orders.create({
        ...limitOrder,
        mode: 'oco',
        stopPrice: '11',
        stopLimitPrice: '12',
        exitOrders: stopLoss,
      } as never),
    'exitOrders',
  ],
  [
    'TP/SL on a margin OCO order',
    (c) =>
      c.margin.createOrder({
        ...limitOrder,
        mode: 'oco',
        stopPrice: '11',
        stopLimitPrice: '12',
        exitOrders: stopLoss,
      } as never),
    'exitOrders',
  ],
  [
    'TP/SL on a replacement OCO order',
    (c) =>
      c.orders.replace({
        cancelOrderId: 1,
        ...limitOrder,
        mode: 'oco',
        stopPrice: '11',
        stopLimitPrice: '12',
        exitOrders: stopLoss,
      } as never),
    'exitOrders',
  ],
  [
    'TP/SL in a batch',
    (c) => c.orders.batchCreate([limitOrder, { ...limitOrder, exitOrders: stopLoss }]),
    'orders[1].exitOrders',
  ],
  [
    'empty exit order',
    (c) => c.orders.create({ ...limitOrder, exitOrders: [{}] } as never),
    'exitOrders[0]',
  ],
  [
    'null exit order',
    (c) => c.margin.createOrder({ ...limitOrder, exitOrders: [null] } as never),
    'exitOrders[0]',
  ],
  [
    'stop loss without stopLimitPrice',
    (c) => c.orders.create({ ...limitOrder, exitOrders: [{ stopPrice: '9' }] } as never),
    'exitOrders[0].stopLimitPrice',
  ],
  [
    'stop loss without stopPrice',
    (c) =>
      c.orders.create({
        ...limitOrder,
        exitOrders: [{ price: '12', stopLimitPrice: '9' }],
      } as never),
    'exitOrders[0].stopPrice',
  ],
  [
    'zero take-profit price',
    (c) => c.orders.editExitOrders({ id: 1, exitOrders: [{ price: '0' }] }),
    'exitOrders[0].price',
  ],
  [
    'invalid exit clientOrderId',
    (c) => c.orders.editExitOrders({ id: 1, exitOrders: [{ price: '1', clientOrderId: 'a b' }] }),
    'exitOrders[0].clientOrderId',
  ],
  [
    'edit spot TP/SL with a bad id',
    (c) => c.orders.editExitOrders({ id: 0, exitOrders: [] }),
    'id',
  ],
  [
    'edit spot TP/SL without exitOrders',
    (c) => c.orders.editExitOrders({ id: 1 } as never),
    'exitOrders',
  ],
  [
    'edit margin TP/SL with a bad id',
    (c) => c.margin.editExitOrders({ id: 1.5, exitOrders: [] }),
    'id',
  ],
  [
    'edit margin TP/SL with two entries',
    (c) => c.margin.editExitOrders({ id: 1, exitOrders: [{ price: '1' }, { price: '2' }] }),
    'exitOrders',
  ],
  ['orders list bad strategyId', (c) => c.orders.list({ strategyId: 0 }), 'strategyId'],

  // Wallet options and bulk transfer
  [
    'wallet list non-boolean includeDepositAddresses',
    (c) => c.wallets.list({ includeDepositAddresses: 'no' as never }),
    'includeDepositAddresses',
  ],
  [
    'orders list non-boolean includeTrades',
    (c) => c.orders.list({ includeTrades: 1 as never }),
    'includeTrades',
  ],
  [
    'orders list with trades and pageSize > 50',
    (c) => c.orders.list({ includeTrades: true, pageSize: 51 }),
    'pageSize',
  ],
  [
    'bulk transfer to the same wallet',
    (c) => c.wallets.bulkTransfer({ src: 'spot', dst: 'spot', transfers: [] }),
    'dst',
  ],
  [
    'bulk transfer from an unknown wallet',
    (c) => c.wallets.bulkTransfer({ src: 'credit' as 'spot', dst: 'margin', transfers: [] }),
    'src',
  ],
  [
    'empty bulk transfer',
    (c) => c.wallets.bulkTransfer({ src: 'spot', dst: 'margin', transfers: [] }),
    'transfers',
  ],
  [
    'bulk transfer without a list',
    (c) => c.wallets.bulkTransfer({ src: 'spot', dst: 'margin' } as never),
    'transfers',
  ],
  [
    'bulk transfer of 21 currencies',
    (c) =>
      c.wallets.bulkTransfer({
        src: 'spot',
        dst: 'margin',
        transfers: Array.from({ length: 21 }, (_, i) => ({ currency: `c${i}`, amount: '1' })),
      }),
    'transfers',
  ],
  [
    'bulk transfer with a repeated currency',
    (c) =>
      c.wallets.bulkTransfer({
        src: 'spot',
        dst: 'margin',
        transfers: [
          { currency: 'usdt', amount: '1' },
          { currency: 'USDT', amount: '2' },
        ],
      }),
    'transfers[1].currency',
  ],
  [
    'bulk transfer of a zero amount',
    (c) =>
      c.wallets.bulkTransfer({
        src: 'spot',
        dst: 'margin',
        transfers: [{ currency: 'usdt', amount: 0 }],
      }),
    'transfers[0].amount',
  ],

  // Internal transfers
  [
    'internal transfer settings without showFullName',
    (c) => c.internalTransfers.updateSettings({} as never),
    'showFullName',
  ],
  ['resolve an empty target', (c) => c.internalTransfers.resolveTarget(' '), 'target'],
  [
    'internal transfer with a numeric target',
    (c) => c.internalTransfers.create({ currency: 'btc', amount: '1', target: 123456789 as never }),
    'target',
  ],
  [
    'internal transfer of a zero amount',
    (c) => c.internalTransfers.create({ currency: 'btc', amount: '0', target: '1' }),
    'amount',
  ],
  [
    'internal transfer without currency',
    (c) => c.internalTransfers.create({ currency: '', amount: '1', target: '1' }),
    'currency',
  ],
  [
    'internal transfer with a long description',
    (c) =>
      c.internalTransfers.create({
        currency: 'btc',
        amount: '1',
        target: '1',
        description: 'x'.repeat(1001),
      }),
    'description',
  ],
  [
    'confirm an internal transfer without 2FA',
    (c) => c.internalTransfers.confirm('a1b2c3d4', {} as never),
    'totp',
  ],
  [
    'confirm without options',
    (c) => c.internalTransfers.confirm('a1b2c3d4', undefined as never),
    'totp',
  ],
  ['cancel without tracking id', (c) => c.internalTransfers.cancel(''), 'trackingId'],
  ['path traversal in tracking id', (c) => c.internalTransfers.getWithdrawal('../x'), 'trackingId'],
  ['deposit lookup bad id', (c) => c.internalTransfers.getDeposit('a/b'), 'trackingId'],

  // Deposit addresses
  [
    'deposit list without coin',
    (c) => c.depositAddresses.list({ coin: '', network: 'ETH' }),
    'coin',
  ],
  [
    'deposit list without network',
    (c) => c.depositAddresses.list({ coin: 'eth', network: ' ' }),
    'network',
  ],
  [
    'deposit list bad ordering',
    (c) =>
      c.depositAddresses.list({ coin: 'eth', network: 'ETH', ordering: 'title' as 'created_at' }),
    'ordering',
  ],
  [
    'deposit list non-boolean isDisabled',
    (c) => c.depositAddresses.list({ coin: 'eth', network: 'ETH', isDisabled: 'no' as never }),
    'isDisabled',
  ],
  [
    'deposit list page 0',
    (c) => c.depositAddresses.list({ coin: 'eth', network: 'ETH', page: 0 }),
    'page',
  ],
  [
    'deposit list pageSize 1.5',
    (c) => c.depositAddresses.list({ coin: 'eth', network: 'ETH', pageSize: 1.5 }),
    'pageSize',
  ],
  [
    'generate deposit address title > 256',
    (c) => c.depositAddresses.generate({ coin: 'eth', network: 'ETH', title: 'x'.repeat(257) }),
    'title',
  ],
  [
    'generate deposit address non-string title',
    (c) => c.depositAddresses.generate({ coin: 'eth', network: 'ETH', title: 5 as never }),
    'title',
  ],
  [
    'generate deposit address without network',
    (c) => c.depositAddresses.generate({ coin: 'eth', network: '' }),
    'network',
  ],
  [
    'update deposit title bad id',
    (c) => c.depositAddresses.updateTitle({ addressId: 0, title: 'x' }),
    'addressId',
  ],
];

describe('local input validation', () => {
  it.each(cases)('%s → NobitexValidationError(%s)', async (_name, call, param) => {
    const { client, requests } = createTestClient({ token: 't' });
    let error: unknown;
    try {
      await call(client);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(NobitexValidationError);
    expect((error as NobitexValidationError).param).toBe(param);
    expect(requests).toHaveLength(0);
  });
});
