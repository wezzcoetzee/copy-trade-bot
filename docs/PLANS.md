# Plans

## Current Priorities

- **Monitoring**: Prometheus metrics are instrumented (`src/metrics/metrics.ts`), need Grafana dashboards or alerting integration
- **Error recovery**: Order failures currently log and notify but do not retry — see `src/copy-trade/trade-executor.service.ts`
- **Dashboard**: Position PnL chart, historical balance tracking

## Shipped

- **Discord notifications**: Discord webhook support (`src/notifications/notification.service.ts`). Configurable via `enableDiscord` flag.
- **Auto-rebalance**: Automatic position rebalancing every 3 hours (`AUTO_REBALANCE_INTERVAL_MS` in `src/bot/bot-runtime.ts`). Runs silently unless adjustments are needed.

## Deferred

- Multi-exchange support (GRVT adapter was removed, could re-introduce if needed)
- Authentication for dashboard (currently no auth, designed for local use)
- Rate limiting on API routes
- WebSocket for real-time dashboard updates (currently polls every 10s)
- Backtesting framework
- Multiple copy wallet targets
