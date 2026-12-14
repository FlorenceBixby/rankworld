# Rankworld Design

## Direction

**Direction B — Studio Light** (chosen by Burke 2026-12-14, overriding Direction A default).

## Palette

| Token | Value | Usage |
|-------|-------|-------|
| `--bg` | `#fafafa` | Page background |
| `--surface` | `#ffffff` | Cards, panels |
| `--surface2` | `#f4f4f5` | Secondary surfaces |
| `--border` | `#e4e4e7` | Default borders |
| `--border2` | `#d1d1d6` | Stronger borders |
| `--text` | `#09090b` | Primary text |
| `--text2` | `#52525b` | Secondary text |
| `--text3` | `#a1a1aa` | Muted/disabled |
| `--accent` | `#2563eb` | Blue — CTAs, active states |
| `--accent-dim` | `rgba(37,99,235,0.07)` | Winner match background |
| `--accent-mid` | `rgba(37,99,235,0.15)` | Hover backgrounds |

## Typography

- **Body**: system stack (`-apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', sans-serif`)
- **Mono labels**: `'JetBrains Mono', 'Fira Code', 'SF Mono', monospace` — used for category tags, step indicators, round labels, stat readouts

## Responsive breakpoints

- **Desktop**: `> 768px` — 2-column hero grid, 3-column how-it-works
- **Mobile**: `≤ 768px` — single column, h1 at 48px (down from 72px)

## Screens

### Landing (`/`)
- Sticky nav: logo + Browse link + Create CTA button
- Hero: headline + body copy left; live demo bracket right (stacks on mobile)
- "How it works": 3 cards with motion.div whileInView animation
- Browse CTA section
- Footer: logo + domain

### Create (`/create`)
- 3-step flow: Setup → Add Items → Review
- Animated step indicator with checkmark on completed steps
- Size picker: 8 / 16 / 32 / 64 with quick/default/deep/epic labels
- Category chips
- Items grid: 2 columns with index number
- Progress bar on items step (fills as items are entered)

### Bracket Play (`/b/[token]`)
- Sticky nav with progress bar + Share + Report buttons
- Title + category tag + champion badge when done
- Full BracketView: left side → championship column → right side
- Horizontal scroll on small screens

### Browse (`/browse`)
- Masonry-style card grid (auto-fill, min 260px)
- Load state with pulsing dots
- Empty state with create CTA

## Component notes

- **DemoBracket**: stateful 4-match demo, picks stored in React state only (no API)
- **BracketView**: calculates match vertical spacing as `MATCH_H * 2^round`
- **Motion**: entrance animations (`whileInView`, `initial/animate`), hover states (`whileHover`)

## Design reference screenshots

Taken 2026-12-14 during Step 4 design check:
- Desktop landing: clean white, 72px headline, blue accent
- Mobile landing: 48px headline, stacked single column
- Create desktop: step indicator, size picker, category chips
- Create mobile: same layout, full-width controls

## Known gaps

- No dark mode (Direction B is light-only; CSS variable swap pattern is in place if needed)
- No Turnstile widget UI yet (backend blocked on token for dashboard config)
- Bracket play page scrolls horizontally on mobile — intentional for now, no affordance indicator yet (BUGS.md #2)
