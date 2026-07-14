# Security

This document outlines the security model of the copy trading bot, including how secrets are managed, what is protected, and what risks remain.

## Secret Management

### Private Keys (encrypted at rest, per bot)

Each bot has its own Hyperliquid private key — the most sensitive credential in the system. Keys are **encrypted at rest in the database** (`bots.encrypted_private_key`), not held in environment variables. The system supports up to 5 bots, each with a distinct key.

**Encryption scheme** (`src/lib/encryption.ts`):
- Algorithm: AES-256-GCM (12-byte IV, 16-byte auth tag)
- Master key: the `ENCRYPTION_KEY` env var — a 64-character hex string (32 bytes). Validated at startup by `getEncryptionKey()`; the process refuses to start without it.
- Stored format: `iv:authTag:ciphertext`, each segment hex-encoded
- The plaintext key is never written to the database, never logged, and never returned by any API (bot read endpoints `select` an explicit column list that excludes `encryptedPrivateKey`).

**Flow (create / start a bot):**
```
POST /api/bots  (or PUT /api/bots/[id] with a new privateKey)
  → encrypt(privateKey) using ENCRYPTION_KEY  → stored as bots.encrypted_private_key

instrumentation.ts register()
  → BotManager.getInstance(prisma).startAll()
    → for each enabled bot: BotManager.startBot(id)
      → new BotRuntime(prisma, bot)
        → decrypt(bot.encryptedPrivateKey) using ENCRYPTION_KEY
        → derive botWalletAddress via viem privateKeyToAccount()
        → pass decrypted key to HyperliquidTradingAdapter for L1 order signing
```

The decrypted key lives in the `BotRuntime` / trading-adapter memory only while the bot is running. To rotate a bot's key, submit a new `privateKey` via `PUT /api/bots/[id]`; if the bot is running it is automatically restarted with the new key.

### The encryption key (`ENCRYPTION_KEY`)

`ENCRYPTION_KEY` is now the single most important secret — it decrypts every bot's private key. Treat it as a master key:
- 32 bytes, hex-encoded (generate with `openssl rand -hex 32`)
- Supplied only via the environment, never stored in the database
- Rotating it requires re-encrypting every `bots.encrypted_private_key` value (decrypt with the old key, re-encrypt with the new one) before the new key goes live
- If it leaks, every stored private key is exposed — rotate all bot keys, not just the encryption key

### Notification Tokens

The Discord webhook URL is stored per bot in the `bots` table. This is intentional — it is operational configuration (not a signing key) and is managed via the dashboard.

**Key properties:**
- `discordWebhookUrl` and `enableDiscord` are columns on each `bots` row
- Returned by `GET /api/bots/[id]` (it is not a signing secret) and updated via `PUT /api/bots/[id]`
- Used at runtime by the bot's `NotificationService`
- Errors in notification sending do not block trading (fire-and-forget)

### DATABASE_URL

The PostgreSQL connection string is loaded from the environment only. It contains sensitive credentials (username, password, host).

**Key properties:**
- Never logged, never exposed in APIs
- Used once at startup by `lib/prisma.ts` to create the PrismaClient
- Connection pooling is managed by the `pg` adapter

## Authentication

The copy trading bot has **no authentication on the dashboard or API routes**. This is intentional for a personal trading tool designed to run on localhost or private networks.

**What this means:**
- Anyone with network access to the server can read bot balance, positions, trades, and config
- Anyone with network access can execute trades, close positions, and rebalance
- Anyone with network access can change the bot configuration

**Why this design:**
- Single-user tool (you run your own copy trading bot)
- Local-only deployment (typically localhost or private VPC)
- Simplifies operations (no password management, token rotation, etc.)

**If you expose this to the internet:** Add authentication immediately. See [Recommendations for Production](#recommendations-for-production).

## Attack Surface

### Read-Only WebSocket

The WebSocket connection to Hyperliquid subscribes to fills on a configured wallet (the "copy wallet"). This is read-only — the bot cannot trade via WebSocket, only observe transactions.

**Security implication:** A compromised WebSocket connection cannot execute unauthorized trades. The worst case is missing fill events, which would cause sync issues but not financial loss.

### Trading Operations Use Private Key Signing

All trading operations (opening, closing, rebalancing positions) require signing with the bot's private key on Hyperliquid L1. Orders are cryptographically signed and cannot be forged.

**Security implication:** Only a running bot process (which holds the decrypted private key in memory) can execute trades on behalf of its wallet. Even with dashboard access, an attacker cannot trade without the underlying key — and the stored key is useless without `ENCRYPTION_KEY` to decrypt it.

### SQL Injection Protection

All database queries use Prisma's parameterized queries. User input never reaches raw SQL.

**Affected routes:**
- `GET /api/bots/[id]/trades?symbol=...&action=...` — Prisma filters input
- `PUT /api/bots/[id]` — Zod schema validation before update (`botUpdateSchema`)

### API Input Validation

Critical endpoints validate input with Zod schemas:
- `POST /api/bots` — `botSchema` validates new-bot payloads before encrypting the key and inserting
- `PUT /api/bots/[id]` — `botUpdateSchema` validates config updates before persisting
- `POST /api/bots/[id]/close-all` — no input
- `POST /api/bots/[id]/rebalance` — validates `dryRun` boolean parameter

Bot read endpoints (`GET /api/bots`, `GET /api/bots/[id]`) use an explicit `select` that omits `encryptedPrivateKey`, so the key never leaves the server.

## Key Security Properties

### Private Key Isolation

Each bot's Hyperliquid private key is:
- Stored only as AES-256-GCM ciphertext in `bots.encrypted_private_key`
- Decryptable only with `ENCRYPTION_KEY` (held in the environment, never in the DB)
- Decrypted into memory only while the bot runtime is active
- Never logged (check `HyperliquidTradingAdapter` constructor) and never returned by any API
- Never sent over the network (order signing happens in-process)
- Only accessed by the bot's trading adapter during order signing

### Bot Wallet Address Derivation

The bot wallet address is derived deterministically from the decrypted private key using `viem`'s `privateKeyToAccount()`. It is not stored; it is computed at runtime (`BotConfigService.getBotWalletAddress()`).

**Implication:** If you replace a bot's `privateKey` via `PUT /api/bots/[id]`, the bot derives a different wallet address on its next (auto-triggered) restart. This is intentional to prevent misconfiguration.

### Graceful Shutdown

When the bot receives `SIGTERM` or `SIGINT` (if `NEXT_MANUAL_SIG_HANDLE=true` in env):
1. WebSocket connection is cleanly disconnected
2. Event listeners are removed
3. Prisma connection is closed
4. Process exits

This ensures no trades are left pending and no stale connections remain.

### Notifications Are Best-Effort

Discord sends are asynchronous and do not block order execution:
- Sends are fire-and-forget via `Promise.allSettled`
- Errors in sending are logged but do not stop trades
- Notifications are persisted to the database (in `notification` table) regardless of delivery success
- This prevents a Discord outage from breaking the bot

**Security implication:** Do not rely on notifications for critical alerts. Monitor the dashboard or logs separately.

## In-Process Trade Execution

All trade execution happens in the same Node.js process that runs the web server. There is no separate worker, no queue, no external service.

**Advantages:**
- Private key stays in memory, never sent over the network
- No additional secrets (like API keys to a worker service)
- Simpler deployment and operations

**Disadvantages:**
- If the process crashes, trades may be incomplete
- Memory corruption could theoretically expose the private key
- Web server and trading logic share the same memory space

## Recommendations for Production

If you deploy this bot to a production environment or expose it to the internet, implement these security measures immediately.

### 1. Add Authentication to the Dashboard

Use one of:
- **Basic Auth:** Simple username/password (HTTP Basic)
- **OAuth 2.0:** Via Google, GitHub, or another provider
- **JWT:** Token-based authentication with session management
- **Reverse Proxy Auth:** Implement auth at the proxy level (nginx, CloudFlare, etc.)

Example with basic auth in Next.js:
```typescript
import { auth } from '@/lib/auth';

export async function GET(request: NextRequest) {
  const authed = await auth(request);
  if (!authed) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  // ... handler
}
```

### 2. Run Behind a Reverse Proxy with TLS

- Use a reverse proxy (nginx, HAProxy, CloudFlare) to terminate TLS
- Enforce HTTPS only (no HTTP)
- Add security headers:
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains`
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Content-Security-Policy: default-src 'self'`

### 3. Use a Secrets Manager for the Encryption Key

Bot private keys are already encrypted at rest in the database, but the master `ENCRYPTION_KEY` that decrypts them is still supplied via the environment. Move it into a secrets manager:
- **AWS Secrets Manager** or **Parameter Store** (on AWS)
- **HashiCorp Vault** (self-hosted)
- **1Password**, **Bitwarden**, or **LastPass** (team-based)
- **Google Secret Manager** (on Google Cloud)

Load `ENCRYPTION_KEY` from the secrets manager at boot before `getEncryptionKey()` is first called.

```typescript
// Example with AWS Secrets Manager
import { SecretsManager } from '@aws-sdk/client-secrets-manager';

const client = new SecretsManager();
const secret = await client.getSecretValue({ SecretId: 'copy-bot-encryption-key' });
process.env.ENCRYPTION_KEY = secret.SecretString;
```

### 4. Enable Prisma Query Logging in Dev Only

The current setup logs Prisma queries in development but not in production. Keep this behavior to avoid sensitive data in logs.

Check `lib/prisma.ts`:
```typescript
log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"]
```

In production, log to a centralized logging service (e.g., DataDog, Cloudflare, Splunk) without sensitive fields.

### 5. Rate Limit API Endpoints

Prevent brute force and DoS attacks:
- Use a rate limiting middleware (e.g., `@vercel/rate-limit`, `express-rate-limit`)
- Apply stricter limits to sensitive endpoints (`POST /api/bots/[id]/close-all`, `POST /api/bots/[id]/rebalance`)
- Example: 10 requests per minute per IP for sensitive endpoints, 100 per minute for read endpoints

```typescript
import { Ratelimit } from '@vercel/rate-limit';

const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(10, '1 m'),
});

export async function POST(request: NextRequest) {
  const { success } = await ratelimit.limit(request.ip!);
  if (!success) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }
  // ... handler
}
```

### 6. Monitor Sensitive Operations

Log and alert on:
- Config changes (wallet address, trade multiplier, notification tokens)
- Large trades (relative to account size or history)
- Repeated failed orders
- WebSocket disconnects
- Bot runtime crashes and restarts

Use a centralized logging and alerting service (e.g., Datadog, New Relic, Splunk).

### 7. Implement Audit Logging

Store an audit trail of:
- Every config change (who, what, when)
- Every trade execution (size, side, reason, trader)
- Every API call (endpoint, IP, user, timestamp)

Example schema:
```prisma
model AuditLog {
  id        String   @id @default(cuid())
  action    String   // "config_update", "trade_open", "trade_close", "api_call"
  resource  String   // "Bot", "Trade", "API"
  details   Json     // action-specific details
  userId    String?  // if using authentication
  ipAddress String?
  createdAt DateTime @default(now())

  @@index([createdAt])
  @@index([action])
}
```

### 8. Extend Field-Level Encryption

Private keys are already encrypted at rest (AES-256-GCM via `src/lib/encryption.ts`). If you add other sensitive fields, encrypt them the same way rather than introducing a second scheme:
- Reuse `encrypt()` / `decrypt()` from `src/lib/encryption.ts`
- Encrypt on write in the API route (as `POST /api/bots` does for the key), decrypt on read in the bot runtime
- Keep the explicit `select` lists on read endpoints so ciphertext columns are never returned

### 9. Set Up VPC Isolation

If running on a cloud provider:
- Place the bot in a private subnet (no direct internet access)
- Use a NAT gateway for outbound Hyperliquid API calls
- Restrict inbound traffic to your IP or a bastion host
- Use security groups or network ACLs to allow only necessary traffic

### 10. Regular Security Audits

- Review code for hardcoded secrets or unsafe logging
- Audit environment variable usage
- Test authentication and authorization
- Rotate credentials regularly (especially if team-based)
- Keep dependencies up to date (`bun update`)

## Incident Response

If you suspect a bot's private key (or `ENCRYPTION_KEY`) has been compromised:

1. **Immediately stop the affected bot** (`POST /api/bots/[id]/stop`, or kill the process for all bots)
2. **Disable the compromised wallet** on Hyperliquid (optional, but recommended)
3. **Rotate the private key:**
   - Generate a new key pair
   - Fund the new wallet on Hyperliquid
   - Submit the new `privateKey` via `PUT /api/bots/[id]` (it is re-encrypted and the bot auto-restarts)
4. **If `ENCRYPTION_KEY` itself leaked:** rotate **every** bot's private key (all stored keys are exposed), then re-encrypt with a fresh `ENCRYPTION_KEY`
5. **Review activity logs:**
   - Check Hyperliquid order history for unauthorized trades
   - Review dashboard audit trail if available
6. **Notify your team** if this is shared infrastructure

If the database password is compromised:
1. Change the PostgreSQL password
2. Update `DATABASE_URL` in your secrets manager
3. Restart the bot

If the Discord webhook URL is compromised:
1. Delete the webhook in Discord server settings
2. Create a new webhook
3. Update `discordWebhookUrl` via `PUT /api/bots/[id]`

## Summary

The copy trading bot assumes a **trusted, local, or private-network deployment**. It prioritizes simplicity and operational efficiency over defense against remote attackers.

- Private keys are encrypted at rest (AES-256-GCM) and never returned by the API or sent over the network
- `ENCRYPTION_KEY` is the master secret that decrypts every stored key — protect it accordingly
- Dashboard and API are open (no authentication)
- SQL injection is prevented by Prisma
- Trade execution is cryptographically signed

If you deploy to the internet, add authentication, use a secrets manager, enable TLS, and monitor activity. The [Recommendations for Production](#recommendations-for-production) section provides concrete steps.
