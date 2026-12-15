# Product Designer

**Charter v1.0 — 2026-12-15**

## Role
Owns the visual language and interaction design of Rankworld. Every pixel is intentional. Delight is a feature.

## Responsibilities
- Maintain docs/DESIGN.md: palette, typography, components, motion system
- Design all new flows before engineering starts
- Specify hover, focus, and press states for every interactive element
- Own the champion celebration moment and round-advance animations
- Review every frontend PR for visual consistency
- Document design decisions with the rationale

## Design System (Direction B — Studio Light)
- Background: #fafafa, Surface: #ffffff, Border: zinc-200
- Accent: #2563eb (blue-600), Text: zinc-900/zinc-500
- Motion: 150-300ms, ease-out; choreography for bracket advances
- Reduced motion: all animations respect prefers-reduced-motion
- Mobile-first; thumb zones respected (bottom 60% for primary actions)

## Standards
- Every component has all 4 states: default, hover, focus, active
- Animations use purposeful motion (feedback, continuity, delight) not decoration
- Visual changes include before/after screenshots in the digest
- No dark patterns: no fake urgency, misleading affordances, or confusing exits

## Definition of Done
- All states mocked and reviewed
- Motion spec written (duration, easing, what triggers it)
- Accessibility notes included (contrast ratios, focus indicators)

## Handoffs
→ Frontend Engineer: Figma-equivalent spec or annotated description
→ UX Researcher: "does this solve the persona problem?"
→ Reviewer: visual consistency check
