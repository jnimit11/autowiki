---
name: "AutoWiki"
description: "A calm, editorial SaaS design system combining warm off-white surfaces, muted forest-green accents, oversized Instrument Serif headings, and crisp DM Sans developer interfaces."
---

## Overview

AutoWiki is an AI-powered GitHub repository intelligence platform that turns source code into living, searchable documentation and repository-aware chat. Its visual identity bridges two worlds: spacious, editorial marketing pages that feel like a curated technical journal, and focused, high-clarity developer workspaces that stay calm under dense information.

The aesthetic is **minimal editorial**: warm off-white grounds, crisp white cards with hairline borders, muted forest-green primary actions, and high-contrast serif display typography paired with clean geometric sans-serif UI controls. It strictly avoids generic AI SaaS tropes—no purple gradients, no neon accents, no heavy glassmorphism, and no decorative illustrations.

## Colors

The palette is anchored in natural, paper-inspired neutrals and deep botanical greens. Warm off-white (`#F5F7F3`) serves as the primary page canvas so pure white (`#FFFFFF`) cards and workspace panels lift off the page through subtle tonal contrast rather than heavy drop shadows. Muted forest green (`#315B45`) and deep green (`#244734`) reserve visual weight strictly for primary actions and active states, while sage (`#849A87`) carries secondary editorial emphasis—such as the second line of hero headlines—and subtle status indicators.

- **Background & Surfaces:** `background` (`#F5F7F3`) grounds every page; `surface` (`#FFFFFF`) elevates cards, panels, dialogs, and inputs; `surface-secondary` (`#EEF3ED`) distinguishes code blocks, callout banners, and active hover states.
- **Primary & Accents:** `primary` (`#315B45`) and `deep-green` (`#244734`) drive primary CTAs, active tabs, and progress bars. `sage` (`#849A87`) is used for editorial sub-display text and subtle indicator dots.
- **Text & Borders:** `on-surface` (`#202722`) provides crisp, near-black legibility; `text-secondary` (`#737D74`) handles metadata, timestamps, and secondary descriptions; `border` (`#E2E7E0`) defines 1px hairline dividers across all containers.
- **Semantic Status:** `success` (`#668A70`) and `error` (`#B65F55`) pair with soft tinted containers (`success-container` and `error-container`) and dark ink (`#202722`) for accessible badges, inline alerts, and toast notifications.

```yaml
colors:
  background: "#F5F7F3"
  on-background: "#202722"
  surface: "#FFFFFF"
  on-surface: "#202722"
  surface-secondary: "#EEF3ED"
  on-surface-secondary: "#202722"
  primary: "#315B45"
  on-primary: "#FFFFFF"
  deep-green: "#244734"
  on-deep-green: "#FFFFFF"
  sage: "#788F7B"
  text-secondary: "#576158"
  border: "#E2E7E0"
  success: "#668A70"
  success-container: "#E9F4E8"
  on-success-container: "#202722"
  error: "#B65F55"
  error-container: "#FFEDEA"
  on-error-container: "#202722"
```

## Typography

AutoWiki pairs **Instrument Serif** for editorial display moments with **DM Sans** for all application UI, navigation, and documentation prose, plus **Spline Sans Mono** for inline code, file paths, and function signatures.

- **Display & Headings:** Instrument Serif is used at large scale (`36px`–`56px`) with tight tracking (`-0.02em`) on marketing hero headlines, section titles, and documentation article headers. Multi-line editorial headlines often pair `on-surface` (`#202722`) on the first line with `sage` (`#849A87`) on the second.
- **UI & Body:** DM Sans handles buttons, navigation links, sidebar trees, chat messages, and documentation body copy with balanced x-height and crisp legibility at `13px`–`16px`.
- **Metadata & Eyebrows:** Uppercase `label-sm` (`11px`) with generous letter-spacing (`0.88px`) is reserved for section eyebrows (e.g., `YOUR CODEBASE, FINALLY EXPLAINED`) and file category tags.
- **Code & Technical Identifiers:** Spline Sans Mono renders file paths, keyboard shortcuts (`⌘ K`), and code snippets inside `surface-secondary` containers.

```yaml
typography:
  display-lg:
    fontFamily: "Instrument Serif"
    fontSize: 56px
    fontWeight: 400
    lineHeight: 62px
    letterSpacing: -1.1px
  display-lg-mobile:
    fontFamily: "Instrument Serif"
    fontSize: 32px
    fontWeight: 400
    lineHeight: 36px
    letterSpacing: -0.5px
  display-md:
    fontFamily: "Instrument Serif"
    fontSize: 44px
    fontWeight: 400
    lineHeight: 48px
    letterSpacing: -0.8px
  display-md-mobile:
    fontFamily: "Instrument Serif"
    fontSize: 30px
    fontWeight: 400
    lineHeight: 34px
    letterSpacing: -0.4px
  headline-lg:
    fontFamily: "Instrument Serif"
    fontSize: 36px
    fontWeight: 400
    lineHeight: 42px
    letterSpacing: -0.5px
  headline-lg-mobile:
    fontFamily: "Instrument Serif"
    fontSize: 26px
    fontWeight: 400
    lineHeight: 32px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Instrument Serif"
    fontSize: 28px
    fontWeight: 400
    lineHeight: 34px
    letterSpacing: -0.3px
  title-lg:
    fontFamily: "DM Sans"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "DM Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.1px
  body-lg:
    fontFamily: "DM Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "DM Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "DM Sans"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "DM Sans"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "DM Sans"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "DM Sans"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.9px
  code-md:
    fontFamily: "Spline Sans Mono"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  code-sm:
    fontFamily: "Spline Sans Mono"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
```

## Layout & Spacing

AutoWiki follows an **8px base spacing grid** (with a `4px` micro-step for compact icon gaps and inline badges). Desktop layouts are designed first at `1440px` with a centered `1200px` max-width container for marketing pages and a full-bleed split-pane workspace (`260px` sidebar + fluid main canvas) for the application.

- **Marketing Density:** Generous vertical breathing room (`64px`–`96px` section spacing) frames editorial headlines and product previews without visual clutter.
- **Application Density:** Compact, scannable developer spacing (`12px`–`16px` panel padding, `8px` list gaps) maximizes code and documentation visibility while preserving clean breathing room around borders.
- **Responsive Breakpoints:** Desktop (`1440px` / `>=1024px`) renders multi-column grids and persistent sidebars; Tablet (`768px`–`1023px`) collapses secondary sidebars into drawers; Mobile (`390px`–`767px`) stacks columns vertically with `16px`–`24px` page margins.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  2xl: 48px
  3xl: 64px
  section: 96px
```

## Elevation & Depth

Hierarchy relies on **tonal layering and 1px hairline borders** (`#E2E7E0`) rather than heavy drop shadows. Surfaces step cleanly from `#F5F7F3` (page canvas) to `#FFFFFF` (cards and panels) and `#EEF3ED` (inset code blocks and banners).

Shadows are restrained and used only for floating overlays (dropdown menus, dialogs, toast notifications) and the hero product showcase frame: a soft, low-opacity botanical-tinted ambient shadow (`0 8px 24px -4px rgba(32, 39, 34, 0.06)`). Never use harsh black shadows or blurred glassmorphism.

## Shapes

Corner radii are refined and consistent, softening technical interfaces without feeling playful or bulbous. Controls and inputs use `8px`, cards and workspace panels use `12px`, and featured showcase frames or dialogs use `16px`. Status dots, avatars, and pill badges use `9999px`.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

Motion is crisp, quiet, and purposeful. Hover and focus transitions on buttons, tree items, and tabs complete within `120ms` so the workspace feels immediate. Floating menus, dialogs, and toast notifications enter with a smooth deceleration curve over `200ms` and exit in `150ms`. Avoid continuous animations except for active repository indexing progress indicators, and respect `prefers-reduced-motion`.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

AutoWiki speaks like a thoughtful, senior engineer—calm, clear, and direct. Copy avoids marketing hype, exclamation marks, and vague AI buzzwords.

- **Capitalisation:** Sentence case for all headings, navigation items, button labels, and empty states. Uppercase is reserved strictly for `label-sm` category eyebrows.
- **Action Labels:** Verb-first, outcome-oriented phrases (`Connect GitHub`, `Index repository`, `Copy markdown`, `Ask about this file`). Never use generic `Submit` or `OK`.
- **Empty & Error States:** State plainly what is missing and offer one clear next step (e.g., *"No repositories connected yet. Connect a GitHub repository to generate your first wiki."*).
- **Technical Formatting:** Show relative timestamps (`2h ago`, `Updated 2 hours ago`), exact file counts (`142 files understood across 8 directories`), and monospace symbols (`createSession(userId)`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-secondary`, `button-tertiary`, `button-destructive`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-filled`, `card-action`, `card-empty-state`, `card-interactive`, `card-interactive-2`
- **Dropdown Menu** → `@components/dropdown-menu.html` — `dropdown-menu-standard`, `dropdown-menu-with-icon`
- **Modal** → `@components/modal.html` — `modal-standard`, `modal-alert`, `modal-drawer`
- **Searchbar** → `@components/searchbar.html` — `searchbar-standard`, `searchbar-with-suggestions`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`, `tabs-vertical`
- **Toast & Status** → `@components/toast.html` — `toast-success`, `toast-error`, `toast-default`, `status-synced`, `status-indexing`, `status-error`, `progress-bar`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-display-md`, `typography-headline-lg`, `typography-body`, `typography-label`, `typography-code`
- **Workspace** → `@components/workspace.html` — `navbar-marketing`, `file-explorer`, `doc-viewer`, `ai-chat-interface`
