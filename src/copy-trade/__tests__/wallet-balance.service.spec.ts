import { WalletBalanceService } from '../wallet-balance.service';
import type { HyperliquidTradingAdapter } from '../../trading/adapters/hyperliquid-trading.adapter';
import type { Mock } from 'vitest';

describe('WalletBalanceService', () => {
  let service: WalletBalanceService;
  let mockGetWalletBalance: Mock;

  const COPY_WALLET = '0xcopy';
  const BOT_WALLET = '0xbot';

  beforeEach(() => {
    mockGetWalletBalance = vi.fn();

    const mockTradingService = {
      getWalletBalance: mockGetWalletBalance,
    } as unknown as HyperliquidTradingAdapter;

    service = new WalletBalanceService(
      mockTradingService,
      COPY_WALLET,
      BOT_WALLET
    );
  });

  describe('getBothBalances', () => {
    it('should fetch both balances concurrently', async () => {
      // #given
      const copyBalance = 10000;
      const botBalance = 1000;
      mockGetWalletBalance
        .mockResolvedValueOnce(copyBalance)
        .mockResolvedValueOnce(botBalance);

      // #when
      const result = await service.getBothBalances();

      // #then
      expect(result).toEqual({ copyBalance, botBalance });
    });

    it('should use correct wallet addresses when fetching balances', async () => {
      // #given
      mockGetWalletBalance.mockResolvedValue(1000);

      // #when
      await service.getBothBalances();

      // #then
      expect(mockGetWalletBalance).toHaveBeenCalledWith(COPY_WALLET);
      expect(mockGetWalletBalance).toHaveBeenCalledWith(BOT_WALLET);
    });

    it('should handle trading service errors', async () => {
      // #given
      const error = new Error('Network failure');
      mockGetWalletBalance.mockRejectedValue(error);

      // #when #then
      await expect(service.getBothBalances()).rejects.toThrow('Network failure');
    });

    it('should handle zero balances', async () => {
      // #given
      mockGetWalletBalance
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0);

      // #when
      const result = await service.getBothBalances();

      // #then
      expect(result).toEqual({ copyBalance: 0, botBalance: 0 });
    });
  });

  describe('getBotBalance', () => {
    it('should fetch only bot wallet balance', async () => {
      // #given
      const botBalance = 5000;
      mockGetWalletBalance.mockResolvedValue(botBalance);

      // #when
      const result = await service.getBotBalance();

      // #then
      expect(result).toBe(botBalance);
    });

    it('should use bot wallet address', async () => {
      // #given
      mockGetWalletBalance.mockResolvedValue(1000);

      // #when
      await service.getBotBalance();

      // #then
      expect(mockGetWalletBalance).toHaveBeenCalledWith(BOT_WALLET);
      expect(mockGetWalletBalance).toHaveBeenCalledTimes(1);
    });

    it('should handle trading service errors', async () => {
      // #given
      const error = new Error('Timeout');
      mockGetWalletBalance.mockRejectedValue(error);

      // #when #then
      await expect(service.getBotBalance()).rejects.toThrow('Timeout');
    });
  });

  describe('areBothBalancesValid', () => {
    it('should return true when both balances are positive', () => {
      // #given
      const balances = { copyBalance: 10000, botBalance: 1000 };

      // #when
      const result = service.areBothBalancesValid(balances);

      // #then
      expect(result).toBe(true);
    });

    it('should return false when copy balance is zero', () => {
      // #given
      const balances = { copyBalance: 0, botBalance: 1000 };

      // #when
      const result = service.areBothBalancesValid(balances);

      // #then
      expect(result).toBe(false);
    });

    it('should return false when bot balance is zero', () => {
      // #given
      const balances = { copyBalance: 10000, botBalance: 0 };

      // #when
      const result = service.areBothBalancesValid(balances);

      // #then
      expect(result).toBe(false);
    });

    it('should return false when both balances are zero', () => {
      // #given
      const balances = { copyBalance: 0, botBalance: 0 };

      // #when
      const result = service.areBothBalancesValid(balances);

      // #then
      expect(result).toBe(false);
    });

    it('should return false when copy balance is negative', () => {
      // #given
      const balances = { copyBalance: -100, botBalance: 1000 };

      // #when
      const result = service.areBothBalancesValid(balances);

      // #then
      expect(result).toBe(false);
    });

    it('should return false when bot balance is negative', () => {
      // #given
      const balances = { copyBalance: 10000, botBalance: -100 };

      // #when
      const result = service.areBothBalancesValid(balances);

      // #then
      expect(result).toBe(false);
    });

    it('should return true with very small positive balances', () => {
      // #given
      const balances = { copyBalance: 0.01, botBalance: 0.01 };

      // #when
      const result = service.areBothBalancesValid(balances);

      // #then
      expect(result).toBe(true);
    });
  });
});
