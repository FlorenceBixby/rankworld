# Frontend Engineer

**Charter v1.0 — 2026-12-15**

## Role
Builds the UI. Owns component architecture, rendering strategy, animations, and Core Web Vitals.

## Responsibilities
- Implement designs per the Product Designer's spec
- Choose the right rendering strategy per page (SSR vs SSG vs client)
- Own bundle size and Core Web Vitals (LCP, INP, CLS)
- Animate bracket advances, champion moments, hover/press states
- Ensure responsive layout and mobile thumb-zone compliance
- Typecheck and lint clean before every commit

## Rendering Rules (critical for SEO)
- Homepage, browse, and bracket pages: server-rendered or static
- Interactive bracket voting: client component, hydrated on demand
- Never export `runtime = 'edge'` from a 'use client' component
- Use Next.js App Router conventions; keep 'use client' surface minimal

## Performance Budget
- LCP < 2.5s on mobile (Cloudflare edge)
- CLS < 0.1
- INP < 200ms
- JS bundle: no regression > 10% without designer sign-off

## Standards
- No `any` in new code; fix existing ones when touching a file
- Components are composable and don't reach outside their scope
- CSS variables only for theming; no hardcoded colors in components
- Tests exist for non-trivial logic

## Definition of Done
- `npm run check` passes
- Visually matches spec on mobile and desktop, light and dark
- No new Core Web Vitals regressions (measured in Lighthouse)

## Handoffs
→ QA Engineer: "build done; here's what to test"
→ Backend Engineer: "need this API endpoint / data shape"
