# Design System

## Tailwind CSS v4

- `@tailwindcss/postcss` plugin via `postcss.config.mjs`
- `tw-animate-css` for animation utilities
- CSS variables for theming, defined in `app/globals.css`

## ShadCN UI

Components are installed in `components/ui/`.

Available components: `alert-dialog`, `badge`, `button`, `card`, `chart`, `collapsible`, `dialog`, `form`, `input`, `label`, `pagination`, `scroll-area`, `select`, `separator`, `sheet`, `sidebar`, `skeleton`, `sonner`, `switch`, `table`, `tooltip`

Add a new component:

```bash
bunx --bun shadcn@latest add [component]
```

## Typography

- **Geist Sans** — primary body font
- **Geist Mono** — code and monospace contexts

Both applied via CSS variables on the `<body>` class in `app/layout.tsx`.

## Dark Mode

- `next-themes` `ThemeProvider` wraps the app in `app/layout.tsx`
- `ThemeToggle` component rendered in the sticky header
- All ShadCN components support dark mode through CSS variable overrides

## Layout

- Collapsible sidebar navigation
- Sticky header with bot status indicator
- Responsive grid layouts using `md:grid-cols-2` and `lg:grid-cols-4` breakpoints

## Design Context

### Users
Solo trader monitoring a personal Hyperliquid copy trading bot. The dashboard is a private tool — optimize for information density and fast scanning over onboarding or discoverability.

### Brand Personality
Technical, precise, calm. Bloomberg terminal energy — data-dense, no-nonsense, zero decoration.

### Aesthetic Direction
- **Theme**: Dark-first, terminal / hacker aesthetic. Monospace accents (Geist Mono for labels, version, section headers).
- **Color**: Teal/cyan primary (`oklch 0.55-0.7 0.15 200`). Semantic greens for profit/success, reds for loss/destructive. Muted backgrounds, high-contrast data.
- **Typography**: Geist Sans for body, Geist Mono for labels, values, and data. Dense but readable.
- **Spacing**: Tight. Favor density over whitespace. Cards and tables should pack information.
- **Anti-references**: Rounded, bubbly SaaS dashboards. Pastel palettes. Large hero sections. Marketing-oriented layouts.
- **References**: Bloomberg Terminal, TradingView, Grafana, htop/btop.

### Design Principles
1. **Data density over decoration** — Every pixel should serve information. No ornamental elements.
2. **Glanceable hierarchy** — Critical numbers (PnL, balance, position sizes) must be scannable in under 2 seconds.
3. **Calm precision** — No flashy animations or attention-grabbing UI. Subtle transitions, muted chrome, loud data.
4. **Terminal roots** — Monospace type for data, tight spacing, dark surfaces. The tool should feel like infrastructure.
5. **Function over form** — If a design choice doesn't improve usability or readability, skip it.
