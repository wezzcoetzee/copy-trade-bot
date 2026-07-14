# Frontend Documentation

## Technology Stack

The copy trading bot frontend is built with modern, production-ready technologies optimized for real-time trading data and responsive user interaction.

### Core Framework
- **Next.js 16 (App Router)** — Server-side rendering, static generation, API routes, incremental static regeneration
- **React 19** — Latest hooks, concurrent rendering, automatic batching
- **TypeScript** — Full type safety across the codebase

### Styling and UI
- **Tailwind CSS v4** — Utility-first CSS with tree-shaking optimization
- **tw-animate-css** — Extended animation library for smooth transitions
- **ShadCN UI** — Composable, unstyled component library in `components/ui/`
- **Geist Font** — Mono and sans-serif typefaces from Vercel (sans: `--font-geist-sans`, mono: `--font-geist-mono`)

### Data & Forms
- **Recharts 2.15.4** — Charts and visualizations (PnL charts, position comparisons)
- **React Hook Form** — Efficient form state management with zero re-renders
- **Zod** — Runtime schema validation for type-safe form data

### User Experience
- **Sonner** — Toast notifications (success, error, info)
- **next-themes** — Dark/light mode toggle with system preference detection
- **Swagger UI** — Interactive API documentation at `/docs`

---

## Layout Architecture

### Root Layout (`app/layout.tsx`)

The root layout sets up the complete page structure with three provider layers:

```
html
  body (Geist fonts applied)
    ThemeProvider (dark mode support)
      SidebarProvider (mobile-aware navigation state)
        AppSidebar (navigation menu)
        SidebarInset (main content area)
          header (sticky, backdrop blur)
            - SidebarTrigger (mobile nav toggle)
            - ThemeToggle (dark/light switcher)
            - BotStatusIndicator (live bot status badge)
          main (flex-1, padded)
            {children}
        Toaster (notification container)
```

Key design patterns:
- Sticky header with glassmorphism effect (backdrop blur, semi-transparent background)
- Sidebar responsive: full width on desktop, collapsible sheet on mobile
- Main content area auto-fills remaining space with consistent padding
- Toast notifications bubble up from body level for global visibility

---

## Pages

### Home / (`app/page.tsx`)
Redirects to `/dashboard`. No UI content.

```typescript
redirect("/dashboard");
```

### Dashboard (`app/dashboard/page.tsx`)
Real-time overview of trading activity and bot positions.

**Components:**
- `MetricsCards` — Four-card grid showing:
  - Balance (with currency indicator)
  - Total PnL (all-time, color-coded by positive/negative)
  - Open Positions (count of active trades)
  - Today's Trades (last 24 hours)

- `OpenPositionsCard` — Table of active positions with:
  - Symbol, side (long/short badge), size, entry/current price, unrealized PnL, leverage
  - Close individual position button with confirmation dialog
  - Close All button (disabled when no positions)
  - Confirmation dialog prevents accidental liquidation

- `PositionComparisonCard` — Side-by-side comparison of bot positions vs copy wallet positions
  - Highlights sizing mismatches to support rebalancing decisions

- `RebalanceDialog` — Modal for reviewing and confirming position rebalancing
  - Dry-run preview before execution
  - Shows proposed adjustments per symbol

**Data Fetching:**
- Uses `useMultiFetch` hook to fetch 4 endpoints in parallel: balance, positions, copyPositions, trades
- Polling interval: 10 seconds
- Automatic refetch after actions (close position, rebalance)
- Loading state shows skeleton cards while data streams in

**Error Handling:**
- Toast notifications on API failures (displayed once per request)
- Graceful null handling for balance data (displays "N/A")
- Manual refetch button available to users

### Trade History (`app/trades/page.tsx`)
Paginated history of all executed trades with filtering and visualization.

**Components:**
- `PnlChart` — Recharts bar chart aggregating PnL by symbol
  - Green bars for profitable symbols, red for losses
  - Uses Recharts color variables from CSS

- `TradeFilters` — Form controls for filtering:
  - Symbol (text input, case-insensitive)
  - Side (dropdown: all/long/short)
  - Action (dropdown: all/open/close)
  - Date range (from/to date inputs)
  - Filters trigger API refetch on each change

- `TradeTable` — Paginated table of 20 trades per page
  - Columns: symbol, side badge, size, entry price, exit price, PnL (color-coded), timestamp
  - Responsive: horizontal scroll on mobile

- `TablePagination` — Navigation controls
  - Previous/next buttons, page indicator, jump-to-page input
  - Disabled state when at first/last page

**Data Flow:**
1. User adjusts filter controls
2. `fetchTrades()` callback rebuilds query params and fetches `/api/bots/[id]/trades` for the active bot
3. Trades array is split into pages using `usePagination` hook
4. Chart and table re-render with filtered data

### Settings (`app/settings/layout.tsx` + nested pages)

Nested layout with three sub-pages. Header shows settings overview and tab navigation.

**Navigation Tabs:**
- Wallet (`/settings/wallet`) — Configure bot and copy wallet addresses
- Trading (`/settings/trading`) — Bot execution parameters (multiplier, debounce, leverage)
- Notifications (`/settings/notifications`) — Notification webhook and alert settings

Each tab is a full page component that reads and updates the active bot's config via `GET|PUT /api/bots/[id]`, where `[id]` is the currently selected bot.

**Layout:**
- Horizontal tab navigation bar below heading
- Active tab highlighted with background and ring
- Mobile shows icon only; desktop shows icon + label + description
- Child page rendered below tabs

### Notifications (`app/notifications/page.tsx`)
Log of notifications sent by the bot.

**Components:**
- `NotificationCard` — Individual notification item with:
  - Timestamp, message text, notification type (trade, error, rebalance)
  - Read/unread state indicator
  - Delete button with confirmation

**Data:**
- Fetches from `GET /api/bots/[id]/notifications` for the active bot
- Displays newest first
- Can be cleared individually or in bulk

### API Docs (`app/docs/page.tsx`)
Swagger UI integration for interactive API endpoint exploration.

```typescript
// Renders SwaggerUI from a statically imported OpenAPI spec
<SwaggerUI spec={openApiSpec} />
```

Users can test endpoints directly from the UI, view request/response schemas, and understand authentication requirements.

---

## Data Fetching Strategy

All pages are `"use client"` and fetch data client-side using custom hooks.

### `useFetch` Hook
Fetches a single endpoint with optional polling.

```typescript
const { data, loading, refetch } = useFetch<BalanceType>({
  url: `/api/bots/${activeBot.id}/balance`,
  pollInterval: 10000,        // Optional, in milliseconds
  errorMessage: "...",        // Toast message on failure
  transform: (raw) => {...},  // Optional data transformer
});
```

**Behavior:**
- Initial load shows `loading: true`
- Toast shown only on first fetch failure
- Polling interval stops when component unmounts
- `refetch()` returns a promise that completes when data arrives
- `transform` function applied to response before state update

### `useMultiFetch` Hook
Fetches multiple endpoints in parallel with single loading state.

```typescript
const { data, loading, refetch } = useMultiFetch<DashboardData>({
  fetchers: {
    balance: `/api/bots/${activeBot.id}/balance`,
    positions: `/api/bots/${activeBot.id}/positions`,
    copyPositions: `/api/bots/${activeBot.id}/positions/copy`,
    trades: `/api/bots/${activeBot.id}/trades`,
  },
  pollInterval: 10000,
});

// Access: data.balance, data.positions, etc.
```

**Behavior:**
- All requests fire simultaneously via `Promise.all()`
- Single `loading` state covers all requests
- Individual fetch failures are silent; component renders with partial data
- Better for pages requiring multiple data sources (dashboard)

### Polling Interval
- **Dashboard**: 10 seconds (real-time position updates)
- **Bot Status Indicator**: 10 seconds (up/down state)
- **Trades Page**: No polling (user-filtered, manual refetch)
- **Settings Pages**: No polling (rarely changes)

Intervals are cleared on component unmount to prevent memory leaks.

---

## Custom Hooks

### `usePagination`
Manages pagination state for paginated tables.

```typescript
const {
  currentPage,
  totalPages,
  paginatedItems,
  setCurrentPage,
  goToPrevious,
  goToNext,
  isFirstPage,
  isLastPage,
} = usePagination(items, { itemsPerPage: 20 });
```

- Automatically recalculates on item array changes
- Keeps current page in bounds if array shrinks

### `useBotStatus`
Fetches bot running status and wallet address from API.

```typescript
const { status, walletAddress, loading } = useBotStatus();

// status.running: boolean
// walletAddress: string (bot wallet from config)
```

- Polls every 10 seconds
- Used by `BotStatusIndicator` component
- Combines two separate API calls into one hook

### `useSettings`
Manages bot config state and updates.

```typescript
const { config, updateConfig, loading } = useSettings();
```

- Reads the active bot from `useActiveBot()` and builds an `/api/bots/[id]` prefix
- Fetches from `GET /api/bots/[id]`
- Sends updates via `PUT /api/bots/[id]`, and can restart via `POST /api/bots/[id]/restart`
- Provides optimistic UI updates

### `useActiveBot` / `ActiveBotProvider`
Context provider that lists bots from `GET /api/bots` (polled every 10s) and tracks the currently selected bot. All per-bot pages and hooks read `activeBot` from this context to scope their requests to `/api/bots/${activeBot.id}`.

### `useMobile`
Detects mobile viewport using media query.

```typescript
const isMobile = useMobile();
// Returns true if viewport width < 768px
```

- Used to conditionally render mobile-specific components
- Respects client-side hydration (no SSR mismatches)

---

## Components

### Shared Components (`components/`)

#### `app-sidebar.tsx`
Navigation sidebar with logo, nav items, and version footer.

```typescript
const navItems = [
  { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { title: "Trade History", href: "/trades", icon: History },
  { title: "Settings", href: "/settings", icon: Settings },
  { title: "Notifications", href: "/notifications", icon: Bell },
  { title: "API Docs", href: "/docs", icon: FileText },
];
```

Features:
- Active link highlighting (full item background + text color)
- Settings link active for `/settings*` (all sub-pages)
- Live status pulse in footer (animated green dot)
- Logo with icon and monospace subtitle

#### `bot-status-indicator.tsx`
Header badge showing bot running status.

```typescript
// Green indicator: bot is running
// Red indicator: bot stopped
// Shows bot wallet address on hover (tooltip)
```

Data source: `useBotStatus()` with 10s polling.

#### `theme-provider.tsx`
Wraps `next-themes` provider to enable dark mode.

```typescript
<ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
  {children}
</ThemeProvider>
```

- Attribute `class` adds `dark` class to `<html>` element
- Default theme: dark mode
- System preference fallback if user hasn't selected a theme
- Disables transition on mount (prevents color flash)

#### `theme-toggle.tsx`
Button to switch between dark and light modes.

```typescript
// Renders sun/moon icon
// Shows current mode in tooltip
// Uses next-themes useTheme() hook
```

#### `table-pagination.tsx`
Shared pagination controls for paginated tables.

```typescript
<TablePagination
  currentPage={1}
  totalPages={5}
  onPageChange={(page) => setCurrentPage(page)}
  onPrevious={() => goToPrevious()}
  onNext={() => goToNext()}
  isFirstPage={true}
  isLastPage={false}
/>
```

Features:
- Previous/next buttons with disabled state
- Page number input (can jump directly to page)
- Shows "Page X of Y" indicator
- Accessible keyboard navigation

### Dashboard Components (`components/dashboard/`)

#### `metrics-cards.tsx`
Four metric cards at top of dashboard.

```typescript
<MetricsCards
  balance={1234.56}
  currency="USDC"
  totalPnl={234.56}
  openPositionCount={3}
  todayTradeCount={5}
/>
```

Details:
- Balance card: shows account balance and currency ticker
- PnL card: total lifetime PnL with dynamic color (green/red via `getPnlClass()`)
- Positions card: count of open trades
- Today's Trades card: 24-hour trade count

All values use helper formatters: `formatDollar()`, `formatSize()`.

#### `open-positions-card.tsx`
Table of active positions with close actions.

```typescript
<OpenPositionsCard
  positions={[...]}
  onClosePosition={(symbol) => {...}}
  onCloseAll={() => {...}}
/>
```

Features:
- Table columns: symbol, side badge (long/short color), size, prices, PnL, leverage, close button
- Close All button with confirmation dialog
- Individual close buttons with confirmation per position
- Empty state message when no positions

#### `position-comparison-card.tsx`
Side-by-side comparison of bot vs copy wallet positions.

```typescript
<PositionComparisonCard
  positions={botPositions}
  copyPositions={copyWalletPositions}
  onRebalance={() => {...}}
/>
```

Shows:
- Bot positions and sizes
- Copy wallet positions and sizes
- Sizing delta to highlight drift
- Rebalance button to trigger dry-run preview

#### `rebalance-dialog.tsx`
Modal dialog for reviewing rebalancing actions.

```typescript
<RebalanceDialog
  open={true}
  onOpenChange={(open) => setOpen(open)}
  preview={[
    { symbol: "ETH", currentSize: 10, targetSize: 15, ... }
  ]}
  onConfirm={() => {...}}
/>
```

Content:
- Proposed adjustments per symbol (current → target)
- Action column (increase/decrease/open)
- Cancel/confirm buttons
- Closes on confirm, stays open on cancel

### Trade Components (`components/trades/`)

#### `pnl-chart.tsx`
Recharts bar chart of cumulative PnL by symbol.

```typescript
<PnlChart
  data={[
    { symbol: "BTC", pnl: 234.56, fill: "hsl(var(--chart-1))" }
  ]}
/>
```

Features:
- Green bars for positive PnL
- Red bars for negative PnL
- Tooltip on hover shows symbol and exact PnL
- Responsive container width
- Y-axis in dollars

#### `trade-filters.tsx`
Form controls for filtering trade history.

```typescript
<TradeFilters
  symbolFilter={symbol}
  onSymbolChange={setSymbol}
  fromDate={from}
  onFromDateChange={setFrom}
  toDate={to}
  onToDateChange={setTo}
  sideFilter={side}
  onSideChange={setSide}
  actionFilter={action}
  onActionChange={setAction}
/>
```

Inputs:
- Text input: symbol (ticker, e.g., "BTC")
- Date inputs: from/to (converted to ISO strings for API)
- Dropdowns: side (all/long/short), action (all/open/close)
- Clear button to reset all filters

#### `trade-table.tsx`
Paginated table of executed trades.

```typescript
<TradeTable
  trades={[
    { symbol: "BTC", side: "long", size: 1.0, entryPrice: 42000, ... }
  ]}
/>
```

Columns:
- Symbol
- Side (badge with color: long=blue, short=red)
- Size
- Entry Price
- Exit Price
- PnL (color-coded)
- Timestamp (human-readable format)

### Settings Components (`components/settings/`)

#### `wallet-config-card.tsx`
Form to update bot and copy wallet addresses.

```typescript
<WalletConfigCard
  config={botConfig}
  onSave={(updatedConfig) => {...}}
/>
```

Fields:
- Bot wallet address (text input, read-only or disabled during update)
- Copy wallet address (editable text input)
- Save button with validation feedback

#### `trading-parameters-card.tsx`
Form to adjust trading execution parameters.

```typescript
<TradingParametersCard
  config={botConfig}
  onSave={(updatedConfig) => {...}}
/>
```

Fields:
- Trade multiplier (slider or number input, 0.1–10.0)
- Debounce time (ms, prevents rapid-fire trades)
- Enable trading (toggle switch)
- Leverage (number input)
- Max position size (USD)

#### `notification-config-card.tsx`
Form to configure Discord notifications.

```typescript
<NotificationConfigCard
  config={botConfig}
  onSave={(updatedConfig) => {...}}
/>
```

Fields:
- Discord webhook URL (password input)
- Alert types to notify (checkboxes: trades, errors, rebalance)
- Test button to send sample notification

---

## ShadCN UI Components

All ShadCN components are in `components/ui/` and should not be modified directly. These components provide unstyled, accessible primitives:

**Layout & Structure:**
- `card` — Container with shadow, border, rounded corners
- `button` — Variants: default, secondary, destructive, outline, ghost
- `badge` — Inline label with color variants
- `separator` — Visual divider
- `sidebar` — Responsive navigation container with sheet overlay on mobile

**Forms:**
- `input` — Text input field with consistent styling
- `label` — Form field label
- `form` — React Hook Form integration (wrapper for form context)
- `switch` — Toggle switch for boolean settings
- `select` — Dropdown menu with keyboard navigation
- `dialog` — Modal dialog with backdrop
- `alert-dialog` — Confirmation modal (destructive actions)

**Data Display:**
- `table` — Semantic table with striped rows and hover state
- `skeleton` — Placeholder shimmer while loading
- `scroll-area` — Scrollable container with custom scrollbar

**Feedback:**
- `sonner` — Toast notifications (imported as `Toaster` component)
- `tooltip` — Hover tooltip for additional info

---

## Styling Patterns

### Color System
All colors use CSS custom properties defined in `globals.css`:

```css
--background      /* Page background */
--foreground      /* Text color */
--primary         /* Main brand color */
--secondary       /* Accent color */
--destructive     /* Red for delete/close actions */
--muted-foreground /* Disabled/secondary text */
--border          /* Border color, often with opacity */
--sidebar-foreground /* Text in sidebar */
```

Both light and dark mode variants are defined:
```css
@media (prefers-color-scheme: light) {
  :root { --background: #fff; --foreground: #000; }
}
@media (prefers-color-scheme: dark) {
  :root { --background: #000; --foreground: #fff; }
}
```

### Utility Classes
Tailwind classes handle layout, spacing, and typography:

- **Layout:** `flex`, `grid`, `space-y-*`, `gap-*`
- **Spacing:** `px-6`, `py-4`, `my-2` (powers of 0.25rem)
- **Colors:** `text-primary`, `bg-muted`, `border-border`
- **Typography:** `text-2xl`, `font-semibold`, `tracking-tight`
- **Responsive:** `md:grid-cols-2`, `hidden sm:block`
- **Effects:** `backdrop-blur-sm`, `shadow-sm`, `rounded-lg`

### Animation
tw-animate-css provides extended animations:

- `animate-pulse` — Gentle opacity pulse (status indicators, loading)
- `animate-spin` — Rotation (loading spinners)
- `animate-bounce` — Vertical bounce (notifications)

---

## Forms & Validation

### React Hook Form Pattern
Forms use `useForm` from React Hook Form for efficient state management:

```typescript
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";

const schema = z.object({
  symbol: z.string().min(1, "Symbol required"),
  multiplier: z.number().min(0.1).max(10),
});

export function MyForm() {
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { symbol: "", multiplier: 1 },
  });

  const onSubmit = async (data) => {
    // Handle submission
  };

  return (
    <form onSubmit={form.handleSubmit(onSubmit)}>
      <input {...form.register("symbol")} />
      {form.formState.errors.symbol && <span>Error</span>}
    </form>
  );
}
```

**Benefits:**
- Validation happens on blur and submit (not on every keystroke)
- Only changed fields trigger re-renders
- Type-safe via Zod schema
- Error messages tied to field names

### Validation Schema Example
```typescript
const botConfigSchema = z.object({
  botWalletAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/, "Invalid wallet"),
  copyWalletAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/, "Invalid wallet"),
  tradeMultiplier: z.number().min(0.1).max(10),
  debounceMs: z.number().min(100).max(60000),
  enableTrading: z.boolean(),
});
```

---

## Error Handling & User Feedback

### Toast Notifications
Sonner provides lightweight toast messages:

```typescript
import { toast } from "sonner";

// Success
toast.success("Position closed successfully");

// Error
toast.error("Failed to close position");

// Info
toast.info("Rebalancing in progress...");
```

**Guidelines:**
- Show on first fetch failure only (prevent spam)
- Success message after user action confirmation
- Error message with actionable hint (e.g., "Check wallet balance")
- Auto-dismiss after 5 seconds

### Loading States
Pages show skeleton cards while data loads:

```typescript
if (loading) {
  return (
    <Card>
      <Skeleton className="h-8 w-32" />
      <Skeleton className="h-4 w-24" />
    </Card>
  );
}
```

Alternatively, show spinner or disable button during async actions:

```typescript
<Button disabled={loading}>
  {loading ? "Loading..." : "Save"}
</Button>
```

### Empty States
Provide helpful messaging when no data is available:

```typescript
{positions.length === 0 ? (
  <p className="text-center text-muted-foreground py-8">
    No open positions
  </p>
) : (
  <Table>...</Table>
)}
```

---

## Responsive Design

### Breakpoints
Tailwind breakpoints used throughout:

- `sm` (640px) — Tablets, small screens
- `md` (768px) — Tablets, medium screens
- `lg` (1024px) — Desktops
- `xl` (1280px) — Large desktops

### Mobile Patterns
**Sidebar Navigation:**
- Desktop: Full sidebar on left
- Mobile: Collapsible sheet overlay (triggered by SidebarTrigger)

**Tables:**
- Desktop: Horizontal scroll if needed
- Mobile: Stack columns vertically or hide non-critical columns

**Grids:**
- Desktop: 4 columns (`lg:grid-cols-4`)
- Tablet: 2 columns (`md:grid-cols-2`)
- Mobile: 1 column (default)

Example from MetricsCards:
```typescript
<div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
  {/* 1 col mobile, 2 col tablet, 4 col desktop */}
</div>
```

---

## Performance Optimization

### Code Splitting
Next.js App Router automatically splits pages into separate bundles. Each page lazy-loads only its dependencies.

### Data Fetching
- `useMultiFetch` parallelizes requests (faster than sequential fetches)
- Polling intervals prevent constant refetches (10s for real-time, none for static data)
- Transform functions in `useFetch` prevent unnecessary state updates

### Component Optimization
- `useMemo` for expensive calculations (chart data aggregation)
- `useCallback` for stable function references (prevents child re-renders)
- ShadCN components are memoized
- Tailwind CSS v4 has automatic tree-shaking (unused styles removed)

### Image & Font Optimization
- Geist fonts are served as variable fonts (smaller than traditional font stacks)
- Next.js optimizes font delivery with `font-display: swap`

---

## Development Workflow

### Running the Frontend

```bash
# Development with hot reload
bun run dev

# Production build
bun run build

# Start production server
bun run start
```

### Adding New Components
Use ShadCN CLI to add components:

```bash
bunx --bun shadcn@latest add button
bunx --bun shadcn@latest add input
```

This copies the component source into `components/ui/` (customizable but generally left alone).

### Styling New Pages
1. Create page file in `app/` or `app/*/`
2. Add `"use client"` directive if using hooks or client-side interactivity
3. Import ShadCN components from `@/components/ui/*`
4. Use Tailwind classes for layout and spacing
5. Define custom components in `components/` if reusable

### Debugging
- Browser DevTools: React Profiler shows re-render sources and timing
- Inspect Network tab: Monitor API request timing and payloads
- Console: Logs from hooks (useFetch, useBotStatus) aid debugging
- next-themes: Check `<html class="dark">` to verify theme state

---

## API Integration

### Endpoints Used by Frontend

All per-bot endpoints are prefixed with `/api/bots/{id}` (the active bot). `GET /api/bots` returns the bot list for the selector.

```
GET /api/bots                              → [{ id, name, running, ... }]
GET /api/bots/{id}                         → { botWalletAddress, tradeMultiplier, running, ... }
PUT /api/bots/{id}                         → { ...bot, running }
GET /api/bots/{id}/status                  → { running }
GET /api/bots/{id}/balance                 → { balance, currency }
GET /api/bots/{id}/positions               → [{ symbol, side, size, ... }]
GET /api/bots/{id}/positions/copy          → [{ symbol, side, size, ... }]
POST /api/bots/{id}/positions/close        → { success, message }
POST /api/bots/{id}/close-all              → { success, message }
POST /api/bots/{id}/rebalance?dryRun=true  → { positions: [...] }
POST /api/bots/{id}/rebalance              → { summary: { adjusted, opened, failed } }
GET /api/bots/{id}/trades                  → [{ symbol, side, pnl, timestamp, ... }]
GET /api/bots/{id}/notifications           → [{ id, message, timestamp, ... }]
DELETE /api/bots/{id}/notifications        → { success }
```

All endpoints return JSON. Errors include `{ error: "message" }` with HTTP status code.

### Error Response Format
```json
{
  "error": "Insufficient balance to open position"
}
```

Frontend extracts error message and shows in toast.

---

## Accessibility

### Keyboard Navigation
- Tab order: Sidebar → Header controls → Main content
- Enter/Space to activate buttons and links
- Arrow keys for dropdown/select menus
- Escape to close modals
- Tab focus visible with ring style

### Color Contrast
- Text: 4.5:1 contrast ratio (WCAG AA standard)
- Interactive elements have visible focus rings
- Color not sole means of conveying information (badges have text labels)

### Semantic HTML
- `<button>` for clickable actions
- `<label>` associated with form inputs via `htmlFor`
- `<table>` for tabular data with `<thead>/<tbody>`
- `<nav>` for navigation sidebar
- ARIA labels on icon-only buttons (ShadCN provides)

### Screen Reader Support
- Alt text on images (none currently in UI, mostly icons)
- Form labels tied to inputs
- Alert dialogs announced as dialogs to screen readers
- Skip links not implemented (sidebar is first in tab order)

---

## Common Patterns & Examples

### Fetch and Update Pattern
```typescript
const { data, loading, refetch } = useFetch({
  url: `/api/bots/${activeBot.id}/positions`,
  pollInterval: 10000,
});

const handleClose = async (symbol: string) => {
  try {
    const res = await fetch(`/api/bots/${activeBot.id}/positions/close`, {
      method: "POST",
      body: JSON.stringify({ symbol }),
    });
    if (res.ok) {
      toast.success(`Closed ${symbol}`);
      await refetch(); // Re-fetch updated positions
    }
  } catch {
    toast.error("Failed to close position");
  }
};
```

### Form Submission Pattern
```typescript
const [loading, setLoading] = useState(false);

const onSubmit = async (data: FormData) => {
  setLoading(true);
  try {
    const res = await fetch(`/api/bots/${activeBot.id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
    if (res.ok) {
      toast.success("Config saved");
    } else {
      const err = await res.json();
      toast.error(err.error);
    }
  } finally {
    setLoading(false);
  }
};

return <Button onClick={form.handleSubmit(onSubmit)} disabled={loading}>
  {loading ? "Saving..." : "Save"}
</Button>;
```

### Conditional Rendering Pattern
```typescript
if (loading) return <LoadingState />;
if (!data) return <EmptyState />;
return <DataView data={data} />;
```

---

## Troubleshooting

### Dark Mode Not Applied
- Check `ThemeProvider` wraps entire app in `app/layout.tsx`
- Verify `<html suppressHydrationWarning>` is set (prevents flash)
- Check browser DevTools: inspect `<html>` element for `class="dark"`

### Toast Notifications Not Showing
- Ensure `<Toaster />` is rendered in root layout
- Check Sonner is imported correctly: `import { toast } from "sonner"`
- Verify toast message is triggered by user action or API response

### API Polling Not Updating
- Check `pollInterval` is set in fetch hook
- Verify component is not unmounting (useEffect cleanup)
- Inspect Network tab to confirm requests are firing every N seconds

### Form Validation Not Triggering
- Ensure Zod schema matches form field names exactly
- Check `zodResolver` is passed to `useForm`
- Test with `.parseAsync()` in console: `schema.parseAsync(data)`

### Responsive Layout Broken on Mobile
- Test in browser DevTools mobile emulator (Cmd+Shift+M on Mac)
- Check Tailwind breakpoint classes are correct (`md:`, `lg:`)
- Verify viewport meta tag in `app/layout.tsx`: `<meta name="viewport" content="width=device-width, initial-scale=1">`

