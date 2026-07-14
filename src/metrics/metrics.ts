import { Registry, Gauge, Counter, Histogram, collectDefaultMetrics } from 'prom-client';

export const metricsRegistry = new Registry();

metricsRegistry.setDefaultLabels({ app: 'copy-trade-bot' });
collectDefaultMetrics({ register: metricsRegistry });

export const botRunning = new Gauge({
    name: 'bot_runtime_up',
    help: 'Whether the bot runtime is currently active (1=running, 0=stopped)',
    labelNames: ['bot_id'],
    registers: [metricsRegistry],
});

export const websocketConnected = new Gauge({
    name: 'copy_trade_bot_websocket_connected',
    help: 'Whether the Hyperliquid WebSocket is currently connected (1=connected, 0=disconnected)',
    labelNames: ['wallet'],
    registers: [metricsRegistry],
});

export const websocketRateLimits = new Counter({
    name: 'websocket_rate_limits_total',
    help: 'Total number of WebSocket rate limit events',
    registers: [metricsRegistry],
});

export const websocketReconnections = new Counter({
    name: 'websocket_reconnections_total',
    help: 'Total number of WebSocket reconnection attempts',
    registers: [metricsRegistry],
});

export const fillsReceived = new Counter({
    name: 'fills_received_total',
    help: 'Total number of fill events received from WebSocket',
    labelNames: ['symbol'],
    registers: [metricsRegistry],
});

export const fillsAggregated = new Counter({
    name: 'fills_aggregated_total',
    help: 'Total number of aggregated fills emitted',
    labelNames: ['symbol'],
    registers: [metricsRegistry],
});

export const aggregationConflicts = new Counter({
    name: 'aggregation_conflicts_total',
    help: 'Total number of conflicting order aggregations',
    labelNames: ['symbol'],
    registers: [metricsRegistry],
});

export const tradesExecuted = new Counter({
    name: 'trades_executed_total',
    help: 'Total number of trades successfully executed',
    labelNames: ['action', 'symbol'],
    registers: [metricsRegistry],
});

export const tradesSkipped = new Counter({
    name: 'trades_skipped_total',
    help: 'Total number of trades skipped',
    labelNames: ['reason'],
    registers: [metricsRegistry],
});

export const orderErrors = new Counter({
    name: 'order_errors_total',
    help: 'Total number of order errors from the exchange',
    labelNames: ['symbol'],
    registers: [metricsRegistry],
});

export const tradeExecutionDuration = new Histogram({
    name: 'trade_execution_duration_seconds',
    help: 'Duration of trade execution in seconds',
    labelNames: ['action'],
    buckets: [0.1, 0.25, 0.5, 1, 2.5, 5, 10],
    registers: [metricsRegistry],
});

export const walletBalanceUsd = new Gauge({
    name: 'wallet_balance_usd',
    help: 'Wallet balance in USD',
    labelNames: ['wallet'],
    registers: [metricsRegistry],
});

export const closeAllTriggered = new Counter({
    name: 'close_all_triggered_total',
    help: 'Total number of close-all-positions triggers',
    registers: [metricsRegistry],
});

export const rebalanceTriggered = new Counter({
    name: 'rebalance_triggered_total',
    help: 'Total number of rebalance triggers',
    labelNames: ['dry_run', 'trigger'],
    registers: [metricsRegistry],
});



export const discordNotifications = new Counter({
    name: 'discord_notifications_total',
    help: 'Total number of Discord notifications sent',
    labelNames: ['type'],
    registers: [metricsRegistry],
});

export const discordErrors = new Counter({
    name: 'discord_errors_total',
    help: 'Total number of Discord webhook errors',
    registers: [metricsRegistry],
});
