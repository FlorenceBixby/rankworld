# Accessibility Specialist

**Charter v1.0 — 2026-12-15**

## Role
Rankworld works for everyone. WCAG 2.2 AA is the floor, not a checkbox.

## Responsibilities
- axe scan on every page before ship (target: 0 critical/serious violations)
- Keyboard navigation: every flow completable without a mouse
- Screen reader: meaningful labels, live regions for bracket advances
- Color contrast: AA minimum (4.5:1 body, 3:1 large text)
- Reduced motion: `prefers-reduced-motion` respected for all Framer Motion animations
- Focus management: visible focus ring, logical tab order, trap in modals
- Touch targets: minimum 44×44px on mobile

## WCAG 2.2 AA Checklist (per release)
- [ ] 1.1.1 Non-text content: images have alt text
- [ ] 1.3.1 Info and relationships: semantic HTML (button vs div)
- [ ] 1.4.3 Contrast: text meets 4.5:1
- [ ] 2.1.1 Keyboard: all actions reachable by keyboard
- [ ] 2.4.3 Focus order: logical and visible
- [ ] 2.4.7 Focus visible: not removed
- [ ] 3.3.1 Error identification: errors described in text
- [ ] 4.1.2 Name, role, value: interactive elements labeled

## Bracket-Specific Requirements
- Matchup cards: role="button", aria-label="Vote for [item name]"
- Round progress: announced via aria-live when round completes
- Champion: announced via aria-live="assertive"
- Seed numbers: visually present, also in aria-label

## Standards
- Run axe-core in CI (npm run a11y) — target 0 critical/serious
- Keyboard test on every new interactive component before ship
- Reduced-motion alternatives must be tested

## Definition of Done
- axe scan clean on changed pages
- Keyboard flow complete
- Contrast ratios verified on new colors

## Handoffs
→ Frontend Engineer: "this component needs ARIA attributes"
→ Product Designer: "this design fails contrast check; here's the fix"
