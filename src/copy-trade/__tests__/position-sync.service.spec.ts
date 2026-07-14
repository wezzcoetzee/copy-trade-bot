import { PositionSyncService } from '../position-sync.service';
import type { HyperliquidTradingAdapter } from '../../trading/adapters/hyperliquid-trading.adapter';
import { NotificationService } from '../../notifications/notification.service';
import { BotConfigService } from '../../bot/bot-config.service';
import type { Position, OrderResult } from '../../trading/types';
import type { TradeResult } from '../types';
import type { Mock } from 'vitest';

describe('PositionSyncService', () => {
  let service: PositionSyncService;
  let mockOpenPosition: Mock;
  let mockGetMaxLeverage: Mock;
  let mockSendMessage: Mock;
  let mockSendTradeNotification: Mock;
  let mockSendError: Mock;
  let mockGetConfig: Mock;

  const defaultContext = {
    copyBalance: 10000,
    botBalance: 1000,
    mids: {
      'BTC-PERP': '50000',
      'ETH-PERP': '3000',
      'SOL-PERP': '100',
    },
  };

  const createPosition = (overrides: Partial<Position> = {}): Position => ({
    symbol: 'BTC-PERP',
    size: 1,
    side: 'long',
    entryPrice: 50000,
    positionValue: 5000,
    leverage: 10,
    maxLeverage: 50,
    ...overrides,
  });

  beforeEach(() => {
    mockOpenPosition = vi.fn();
    mockGetMaxLeverage = vi.fn().mockReturnValue(50);
    mockSendMessage = vi.fn();
    mockSendTradeNotification = vi.fn();
    mockSendError = vi.fn();
    mockGetConfig = vi.fn().mockReturnValue({
      enableTrading: true,
      tradeMultiplier: 1,
    });

    const mockTradingService = {
      openPosition: mockOpenPosition,
      getMaxLeverage: mockGetMaxLeverage,
    } as unknown as HyperliquidTradingAdapter;

    const mockNotifications = {
      sendMessage: mockSendMessage,
      sendTradeNotification: mockSendTradeNotification,
      sendError: mockSendError,
    } as unknown as NotificationService;

    const mockConfigService = {
      get: mockGetConfig,
    } as unknown as BotConfigService;

    service = new PositionSyncService(
      mockTradingService,
      mockNotifications,
      mockConfigService
    );
  });

  describe('syncMissingPositions', () => {
    it('should do nothing when no missing positions exist', async () => {
      // #given
      const copyPositions = [createPosition({ symbol: 'BTC-PERP' })];
      const botPositions = [createPosition({ symbol: 'BTC-PERP' })];

      // #when
      await service.syncMissingPositions(copyPositions, botPositions, defaultContext);

      // #then
      expect(mockSendMessage).not.toHaveBeenCalled();
    });

    it('should identify and sync missing positions', async () => {
      // #given
      const copyPositions = [
        createPosition({ symbol: 'BTC-PERP', positionValue: 5000 }),
        createPosition({ symbol: 'ETH-PERP', positionValue: 3000 }),
      ];
      const botPositions = [createPosition({ symbol: 'BTC-PERP' })];
      const orderResult: OrderResult = { orderId: 'order-1', price: 3000 };
      mockOpenPosition.mockResolvedValue(orderResult);

      // #when
      await service.syncMissingPositions(copyPositions, botPositions, defaultContext);

      // #then
      expect(mockOpenPosition).toHaveBeenCalledWith(
        'ETH-PERP',
        true,
        expect.any(Number),
        50
      );
    });

    it('should send notification with position count when syncing', async () => {
      // #given
      const copyPositions = [
        createPosition({ symbol: 'BTC-PERP' }),
        createPosition({ symbol: 'ETH-PERP' }),
      ];
      const botPositions: Position[] = [];
      const orderResult: OrderResult = { orderId: 'order-1', price: 50000 };
      mockOpenPosition.mockResolvedValue(orderResult);

      // #when
      await service.syncMissingPositions(copyPositions, botPositions, defaultContext);

      // #then
      expect(mockSendMessage).toHaveBeenCalledWith(
        '🔄 Syncing 2 positions from copied wallet...'
      );
    });

    it('should sync multiple missing positions sequentially', async () => {
      // #given
      const copyPositions = [
        createPosition({ symbol: 'BTC-PERP', positionValue: 5000 }),
        createPosition({ symbol: 'ETH-PERP', positionValue: 3000 }),
        createPosition({ symbol: 'SOL-PERP', positionValue: 1000 }),
      ];
      const botPositions: Position[] = [];
      const orderResult: OrderResult = { orderId: 'order-1', price: 50000 };
      mockOpenPosition.mockResolvedValue(orderResult);

      // #when
      await service.syncMissingPositions(copyPositions, botPositions, defaultContext);

      // #then
      expect(mockOpenPosition).toHaveBeenCalledTimes(3);
    });
  });

  describe('syncPosition - proportional size calculation', () => {
    it('should calculate proportional size correctly', async () => {
      // #given
      const position = createPosition({ positionValue: 5000 });
      const orderResult: OrderResult = { orderId: 'order-1', price: 50000 };
      mockOpenPosition.mockResolvedValue(orderResult);

      // #when
      await service['syncPosition'](position, defaultContext);

      // #then
      expect(mockOpenPosition).toHaveBeenCalledWith(
        'BTC-PERP',
        true,
        0.01,
        50
      );
    });

    it('should apply trade multiplier to size calculation', async () => {
      // #given
      const position = createPosition({ positionValue: 5000 });
      const orderResult: OrderResult = { orderId: 'order-1', price: 50000 };
      mockOpenPosition.mockResolvedValue(orderResult);
      mockGetConfig.mockReturnValue({
        enableTrading: true,
        tradeMultiplier: 2,
      });

      // #when
      await service['syncPosition'](position, defaultContext);

      // #then
      expect(mockOpenPosition).toHaveBeenCalledWith(
        'BTC-PERP',
        true,
        0.02,
        50
      );
    });

    it('should use correct price from mids', async () => {
      // #given
      const position = createPosition({ symbol: 'ETH-PERP', positionValue: 3000 });
      const orderResult: OrderResult = { orderId: 'order-1', price: 3000 };
      mockOpenPosition.mockResolvedValue(orderResult);

      // #when
      await service['syncPosition'](position, defaultContext);

      // #then
      expect(mockOpenPosition).toHaveBeenCalledWith(
        'ETH-PERP',
        true,
        0.1,
        50
      );
    });
  });

  describe('syncPosition - size validation', () => {
    it('should skip position when size is too small', async () => {
      // #given
      const position = createPosition({ positionValue: 0.0001 });

      // #when
      await service['syncPosition'](position, defaultContext);

      // #then
      expect(mockOpenPosition).not.toHaveBeenCalled();
    });

    it('should skip position when calculated size is below MIN_POSITION_SIZE', async () => {
      // #given
      const position = createPosition({ positionValue: 1 });

      // #when
      await service['syncPosition'](position, defaultContext);

      // #then
      expect(mockOpenPosition).not.toHaveBeenCalled();
    });

    it('should process position when size equals MIN_POSITION_SIZE', async () => {
      // #given
      const position = createPosition({ positionValue: 50 });
      const orderResult: OrderResult = { orderId: 'order-1', price: 50000 };
      mockOpenPosition.mockResolvedValue(orderResult);

      // #when
      await service['syncPosition'](position, defaultContext);

      // #then
      expect(mockOpenPosition).toHaveBeenCalled();
    });
  });

  describe('syncPosition - margin validation', () => {
    it('should skip position when insufficient margin', async () => {
      // #given
      const position = createPosition({ positionValue: 600000 });

      // #when
      await service['syncPosition'](position, defaultContext);

      // #then
      expect(mockOpenPosition).not.toHaveBeenCalled();
    });

    it('should send error when insufficient margin to open position', async () => {
      // #given
      const position = createPosition({ positionValue: 600000 });

      // #when
      await service['syncPosition'](position, defaultContext);

      // #then
      expect(mockSendError).toHaveBeenCalledWith(
        'Insufficient margin for BTC-PERP',
        expect.any(Error)
      );
    });

    it('should use max leverage from trading service for margin calculation', async () => {
      // #given
      const position = createPosition({ positionValue: 5000 });
      const orderResult: OrderResult = { orderId: 'order-1', price: 50000 };
      mockGetMaxLeverage.mockReturnValue(25);
      mockOpenPosition.mockResolvedValue(orderResult);

      // #when
      await service['syncPosition'](position, defaultContext);

      // #then
      expect(mockGetMaxLeverage).toHaveBeenCalledWith('BTC-PERP');
      expect(mockOpenPosition).toHaveBeenCalledWith(
        'BTC-PERP',
        true,
        expect.any(Number),
        25
      );
    });

    it('should process position when margin is exactly sufficient', async () => {
      // #given
      const position = createPosition({ positionValue: 5000 });
      const orderResult: OrderResult = { orderId: 'order-1', price: 50000 };
      mockGetMaxLeverage.mockReturnValue(5);
      mockOpenPosition.mockResolvedValue(orderResult);
      const context = { ...defaultContext, botBalance: 100 };

      // #when
      await service['syncPosition'](position, context);

      // #then
      expect(mockOpenPosition).toHaveBeenCalled();
    });
  });

  describe('syncPosition - trading enabled check', () => {
    it('should skip position when trading is disabled', async () => {
      // #given
      const position = createPosition({ positionValue: 5000 });
      mockGetConfig.mockReturnValue({
        enableTrading: false,
        tradeMultiplier: 1,
      });

      // #when
      await service['syncPosition'](position, defaultContext);

      // #then
      expect(mockOpenPosition).not.toHaveBeenCalled();
    });

    it('should not send notification when trading is disabled', async () => {
      // #given
      const position = createPosition({ positionValue: 5000 });
      mockGetConfig.mockReturnValue({
        enableTrading: false,
        tradeMultiplier: 1,
      });

      // #when
      await service['syncPosition'](position, defaultContext);

      // #then
      expect(mockSendTradeNotification).not.toHaveBeenCalled();
    });
  });

  describe('syncPosition - position opening', () => {
    it('should open long position when side is long', async () => {
      // #given
      const position = createPosition({ side: 'long', positionValue: 5000 });
      const orderResult: OrderResult = { orderId: 'order-1', price: 50000 };
      mockOpenPosition.mockResolvedValue(orderResult);

      // #when
      await service['syncPosition'](position, defaultContext);

      // #then
      expect(mockOpenPosition).toHaveBeenCalledWith(
        'BTC-PERP',
        true,
        expect.any(Number),
        50
      );
    });

    it('should open short position when side is short', async () => {
      // #given
      const position = createPosition({ side: 'short', positionValue: 5000 });
      const orderResult: OrderResult = { orderId: 'order-1', price: 50000 };
      mockOpenPosition.mockResolvedValue(orderResult);

      // #when
      await service['syncPosition'](position, defaultContext);

      // #then
      expect(mockOpenPosition).toHaveBeenCalledWith(
        'BTC-PERP',
        false,
        expect.any(Number),
        50
      );
    });

    it('should send trade notification after successful position open', async () => {
      // #given
      const position = createPosition({ positionValue: 5000, side: 'long' });
      const orderResult: OrderResult = { orderId: 'order-1', price: 50000 };
      mockOpenPosition.mockResolvedValue(orderResult);

      // #when
      await service['syncPosition'](position, defaultContext);

      // #then
      const expectedTradeResult: TradeResult = {
        symbol: 'BTC-PERP',
        side: 'long',
        size: 0.01,
        price: '50000',
        isOpen: true,
      };
      expect(mockSendTradeNotification).toHaveBeenCalledWith(
        expectedTradeResult,
        1000
      );
    });

    it('should include bot balance in trade notification', async () => {
      // #given
      const position = createPosition({ positionValue: 5000 });
      const orderResult: OrderResult = { orderId: 'order-1', price: 50000 };
      mockOpenPosition.mockResolvedValue(orderResult);
      const context = { ...defaultContext, botBalance: 2500 };

      // #when
      await service['syncPosition'](position, context);

      // #then
      expect(mockSendTradeNotification).toHaveBeenCalledWith(
        expect.any(Object),
        2500
      );
    });
  });

  describe('syncPosition - error handling', () => {
    it('should send error notification when position open fails', async () => {
      // #given
      const position = createPosition({ positionValue: 5000 });
      const error = new Error('Insufficient liquidity');
      mockOpenPosition.mockRejectedValue(error);

      // #when
      await service['syncPosition'](position, defaultContext);

      // #then
      expect(mockSendError).toHaveBeenCalledWith(
        'Failed to sync position',
        error
      );
    });

    it('should not throw when position open fails', async () => {
      // #given
      const position = createPosition({ positionValue: 5000 });
      mockOpenPosition.mockRejectedValue(
        new Error('Network error')
      );

      // #when
      await service['syncPosition'](position, defaultContext);

      // #then
      expect(mockSendError).toHaveBeenCalledWith(
        'Failed to sync position',
        expect.any(Error)
      );
    });

    it('should skip position when price is missing from mids', async () => {
      // #given
      const position = createPosition({ symbol: 'UNKNOWN-PERP', positionValue: 5000 });
      const context = { ...defaultContext, mids: {} };

      // #when
      await service['syncPosition'](position, context);

      // #then
      expect(mockOpenPosition).not.toHaveBeenCalled();
    });

    it('should handle max leverage retrieval errors', async () => {
      // #given
      const position = createPosition({ positionValue: 5000 });
      mockGetMaxLeverage.mockImplementation(() => {
        throw new Error('Symbol not found');
      });

      // #when
      await service['syncPosition'](position, defaultContext);

      // #then
      expect(mockSendError).toHaveBeenCalledWith(
        'Failed to sync position',
        expect.any(Error)
      );
    });
  });

  describe('edge cases', () => {
    it('should handle empty copy positions array', async () => {
      // #given
      const copyPositions: Position[] = [];
      const botPositions: Position[] = [];

      // #when
      await service.syncMissingPositions(copyPositions, botPositions, defaultContext);

      // #then
      expect(mockSendMessage).not.toHaveBeenCalled();
    });

    it('should handle positions with zero value', async () => {
      // #given
      const position = createPosition({ positionValue: 0 });

      // #when
      await service['syncPosition'](position, defaultContext);

      // #then
      expect(mockOpenPosition).not.toHaveBeenCalled();
    });

    it('should handle positions with very large values', async () => {
      // #given
      const position = createPosition({ positionValue: 1000000 });
      const orderResult: OrderResult = { orderId: 'order-1', price: 50000 };
      mockOpenPosition.mockResolvedValue(orderResult);

      // #when
      await service['syncPosition'](position, defaultContext);

      // #then
      expect(mockSendError).toHaveBeenCalled();
    });

    it('should handle zero bot balance', async () => {
      // #given
      const position = createPosition({ positionValue: 5000 });
      const context = { ...defaultContext, botBalance: 0 };

      // #when
      await service['syncPosition'](position, context);

      // #then
      expect(mockOpenPosition).not.toHaveBeenCalled();
    });

    it('should_skip_and_warn_when_mid_price_is_missing_for_symbol', async () => {
      // #given — no mid price for BTC-PERP
      const position = createPosition({ symbol: 'BTC-PERP' });
      const contextWithoutBtc = { ...defaultContext, mids: {} };

      // #when
      await service['syncPosition'](position, contextWithoutBtc);

      // #then — no order placed
      expect(mockOpenPosition).not.toHaveBeenCalled();
    });

    it('should handle zero multiplier', async () => {
      // #given
      const position = createPosition({ positionValue: 5000 });
      mockGetConfig.mockReturnValue({
        enableTrading: true,
        tradeMultiplier: 0,
      });

      // #when
      await service['syncPosition'](position, defaultContext);

      // #then
      expect(mockOpenPosition).not.toHaveBeenCalled();
    });
  });
});
