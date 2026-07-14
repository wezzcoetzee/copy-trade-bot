# Tech Debt Tracker

| Item | Severity | Location | Notes |
|------|----------|----------|-------|
| No dashboard auth | High | `app/` | Designed for local use but unsafe if exposed to a network |
| Polling instead of WebSocket for UI | Medium | `hooks/use-fetch.ts` | Dashboard polls every 10s; notifications page polls every 30s — could use Server-Sent Events |
| No trade retry logic | Medium | `src/copy-trade/trade-executor.service.ts` | Failed orders are logged and notified but not retried |
| No rate limiting | Medium | `app/api/` | API routes have no rate limiting middleware |
| No request validation middleware | Low | `app/api/` | Each route handles its own input validation independently |
| Position flip only closes | Medium | `src/copy-trade/copy-trade.service.ts` | On flip detection, bot closes the existing position but does not re-open in the opposite direction |
| No health check for WebSocket | Low | `src/trading/adapters/` | Reconnects on connection failure but does not detect stale subscriptions |
