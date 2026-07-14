import type { HyperliquidTradingAdapter } from "../trading/adapters/hyperliquid-trading.adapter";
import { createLogger } from "../bot/logger";
import { walletBalanceUsd } from "../metrics/metrics";

const logger = createLogger({ component: "WalletBalanceService" });

export interface WalletBalances {
  copyBalance: number;
  botBalance: number;
}

export class WalletBalanceService {
  constructor(
    private readonly tradingService: HyperliquidTradingAdapter,
    private readonly copyWalletAddress: string,
    private readonly botWalletAddress: string
  ) {}

  async getBothBalances(): Promise<WalletBalances> {
    const [copyBalance, botBalance] = await Promise.all([
      this.tradingService.getWalletBalance(this.copyWalletAddress),
      this.tradingService.getWalletBalance(this.botWalletAddress),
    ]);
    walletBalanceUsd.set({ wallet: 'copy' }, copyBalance);
    walletBalanceUsd.set({ wallet: 'bot' }, botBalance);
    logger.debug("Wallet balances fetched", { copyBalance, botBalance });
    return { copyBalance, botBalance };
  }

  async getBotBalance(): Promise<number> {
    const balance = await this.tradingService.getWalletBalance(this.botWalletAddress);
    walletBalanceUsd.set({ wallet: 'bot' }, balance);
    logger.debug("Bot balance fetched", { botBalance: balance });
    return balance;
  }

  areBothBalancesValid(balances: WalletBalances): boolean {
    return balances.copyBalance > 0 && balances.botBalance > 0;
  }
}
