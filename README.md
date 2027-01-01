# Copy Trade Bot

A Next.js copy trading bot for Hyperliquid perpetual futures. It monitors configured copy wallets and can replicate trades proportionally from the dashboard-managed bot wallet configuration.

## Disclaimer

**This software trades real money with leverage. Use it at your own risk.**

- Perpetual futures are high risk. You can lose your entire deposit, and losses can exceed your initial margin. Nothing here is financial advice.
- The bot holds a **private key with full trading and withdrawal authority** over the wallet you give it. It is encrypted at rest, but anyone who gains access to the host and `ENCRYPTION_KEY` controls those funds.
- There is **no authentication on the dashboard or API routes** by default. Do not expose it to the public internet.
- Copy trading replicates another wallet's positions. A profitable copy wallet does not make your results profitable — sizing, slippage, funding, and timing all differ.

Start on a throwaway wallet with an amount you are willing to lose entirely.

## Local Debugging

Use Docker Compose for Postgres, then run the Next.js app locally with Bun so hot reload and breakpoints work normally.

### Prerequisites

- Bun
- Docker Desktop or Docker Engine with Compose

### First Run

```bash
bun install
cp .env.example .env
```

Generate an encryption key and set it in `.env`:

```bash
openssl rand -hex 32
```

Start Postgres:

```bash
docker compose up -d postgres
```

Apply migrations and run the seed script:

```bash
bun run db:migrate
bun run db:seed
```

Start the app:

```bash
bun run dev
```

Open [http://localhost:3000](http://localhost:3000), then create a bot from `/bots/new` with a private key and copy wallet address. Private keys are encrypted before being stored in Postgres.

### Day-to-Day Development

```bash
docker compose up -d postgres
bun run dev
```

Useful commands:

```bash
bun run lint
bun run test
bun run build
bunx prisma studio
```

To stop local services:

```bash
docker compose down
```

To remove the local database volume and start from a clean database:

```bash
docker compose down -v
```

## Container Smoke Test

For a production-like container run, apply migrations first, then start the container profile:

```bash
docker compose up -d postgres
bun run db:migrate
docker compose --profile container up --build app
```

The containerized app listens on [http://localhost:3006](http://localhost:3006).

## Database

Prisma 8 reads `prisma/schema.prisma`. After editing it, run:

```bash
bunx prisma contract emit
bunx prisma migration plan --name <change>
bun run db:migrate
```

`bun run test:db` runs the real queries. Point `TEST_DATABASE_URL` at a throwaway Postgres server: the suite creates its own database there and drops it afterwards.

### Upgrading a database created before Prisma 8

Do this once for each existing database, before deploying the Prisma 8 version. Take a backup first, and set `DATABASE_URL` to that database.

```bash
bunx prisma db sign --no-advance-ref      # checks the tables, then records that they match
bunx prisma db migrate --no-advance-ref   # must print "(no operations)"
```

Neither command changes your tables or rows. They only add Prisma's own records in a `prisma` schema, and the previous version of the app keeps working against a signed database.

If `db sign` exits with code 2, the tables differ from the schema. Do not run `db update` to force a match. When it reports that `bot_id` is nullable, the multi-bot data migration was never finished: run `bun prisma/migrate-to-multi-bot.ts` with `HL_PRIVATE_KEY` and `ENCRYPTION_KEY` set, then sign again.

## Environment

The default `.env.example` `DATABASE_URL` points at the Compose Postgres service from the host:

```bash
DATABASE_URL=postgresql://copy_trade_bot:copy_trade_bot@localhost:5432/copy_trade_bot
```

Required values:

- `DATABASE_URL`
- `ENCRYPTION_KEY`

Optional values:

- `PORT`
- `NEXT_MANUAL_SIG_HANDLE`

## License

[MIT](./LICENSE)
