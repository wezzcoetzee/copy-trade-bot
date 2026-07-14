# Quality Score

## Type Safety

- Strict TypeScript, no `any` or `@ts-ignore` allowed
- Prisma generates a typed client from `prisma/schema.prisma`
- Zod validates form inputs on settings pages (wallet, trading, notifications)
- Core trading types (`Position`, `Fill`, `OrderResult`) defined in `src/trading/types.ts`

## Test Coverage

Vitest test suite with colocated `__tests__/` directories throughout `src/`.

Tests exist for:

| Module | File |
|--------|------|
| Trade sizing | `trade-sizing.utils.spec.ts`, `trade-sizing-edge-cases.spec.ts` |
| Margin validation | `margin-validation.utils.spec.ts` |
| Position utils | `position.utils.spec.ts` |
| Constants | `trade.constants.spec.ts` |
| PnL calculation | `pnl-calculation.utils.spec.ts` |
| Copy trade service | `copy-trade.service.spec.ts` |
| Order aggregator | `order-aggregator.service.spec.ts` |
| Position sync | `position-sync.service.spec.ts` |
| Trade executor | `trade-executor.service.spec.ts` |
| Wallet balance | `wallet-balance.service.spec.ts` |
| Notification service | `notification.service.spec.ts` |
| Bot runtime | `bot-runtime.spec.ts` |
| Bot config | `bot-config.service.spec.ts` |
| Event emitter | `bot-event-emitter.spec.ts` |
| Logger | `logger.spec.ts` |
| Error handler | `error-handler.spec.ts` |
| Position close | `position-close.service.spec.ts` |
| Position rebalance | `position-rebalance.service.spec.ts` |
| Hyperliquid trading adapter | `hyperliquid-trading.adapter.spec.ts` |
| Hyperliquid WebSocket adapter | `hyperliquid-websocket.adapter.spec.ts` |

Run: `bun run test`

## Lint

ESLint 9 with `eslint-config-next`.

Run: `bun run lint`

## Code Conventions

- kebab-case file names
- PascalCase for classes, types, and interfaces
- camelCase for functions and variables
- SCREAMING_SNAKE_CASE for constants
- Named exports preferred over default exports
- No commented-out code
- No obvious or redundant comments
