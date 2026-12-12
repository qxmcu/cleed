---
name: "Cleed — Mid-Century Editorial Dark"
description: "A tactile, warm dark-paper editorial design system for Cleed, where student and indie builders share builds, devlogs, and structured feedback."
---

# Cleed Design System

## Overview

Cleed (`cleed.`) is a calm, warm, human community for student and indie builders to post projects ("builds"), share devlogs, get structured feedback, and hold thoughtful discussions. The visual direction is a **mid-century editorial magazine printed on dark paper**—inspired by Matisse paper cut-outs, *New Yorker* spot illustrations, tactile printmaking, matte gouache, and dry-brush ink linework.

The interface is as restrained and legible as a classic literary journal: flat colour blocking, low-saturation earthy pigments on warm ink-black paper (`#161513`), subtle 4–6% risograph paper grain across the canvas, and crisp 1 px hairline rules instead of shadows or gradients.

### Do's and Don'ts

- **Do** use flat colour blocking, 1 px `#3A362F` rules, and tonal surface steps (`#161513` → `#1F1D1A` → `#2A2723`) for hierarchy.
- **Do** use sentence case everywhere, including buttons, tabs, badges, and navigation items.
- **Do** use inline `<svg>` thin-line icons (`1.5px` stroke, `#EDE6D6` or `currentColor`) and at least `44px` tap targets for interactive controls.
- **Do** apply a subtle paper grain texture (4–6% opacity) across the page background.
- **Never use** drop shadows, glows, neon, gradients, glassmorphism (`backdrop-blur`), glossy 3D, isometric tech scenes, stock photos, emoji as icons, pure white `#FFFFFF`, or pure black `#000000`.

## Colors

Cleed defaults to a warm **Dark Ink** theme (`#161513` background, `#EDE6D6` cream paper text) with a secondary **Light Paper** theme (`#EDE6D6` background, `#1F1D1A` ink text). Semantic accents are earthy, low-saturation pigments:

- **Terracotta (`#C1663F` dark / `#A6522F` light):** Primary actions, "+ New" button, and "Ship Friday" highlights.
- **Ochre (`#C9A24B`):** 2 px keyboard focus outlines and letterpress achievement Marks.
- **Olive (`#7C8455`):** Success states and the "Builder" badge.
- **Dusty Blue (`#6E8CA0`):** Hyperlinks and "News" flair/items.
- **Clay (`#C48A7A`):** "Mature" label and warnings.

```yaml
colors:
  ochre: "#C9A24B"
  on-ochre: "#161513"
  olive: "#7C8455"
  on-olive: "#161513"
  dusty-blue: "#6E8CA0"
  on-dusty-blue: "#161513"
  clay: "#C48A7A"
  on-clay: "#161513"
  dark:
    background: "#161513"
    on-background: "#EDE6D6"
    surface: "#1F1D1A"
    on-surface: "#EDE6D6"
    surface-raised: "#2A2723"
    on-surface-raised: "#EDE6D6"
    on-surface-muted: "#A89F8D"
    border: "#3A362F"
    terracotta: "#C1663F"
    on-terracotta: "#161513"
  light:
    background: "#EDE6D6"
    on-background: "#1F1D1A"
    surface: "#E4DCC9"
    on-surface: "#1F1D1A"
    surface-raised: "#D9CFB8"
    on-surface-raised: "#1F1D1A"
    on-surface-muted: "#5E574B"
    border: "#C4B99F"
    terracotta: "#A6522F"
    on-terracotta: "#F0EADC"
```

## Typography

Headings and the `cleed.` wordmark use **Fraunces** (SemiBold 600 for headings, Black 900 for the wordmark and `c.` compact mark) at `1.2` line-height. All UI chrome, navigation, metadata, and body copy use **Inter** at `1.5` line-height. Code snippets, terminal commands, and technical identifiers use **JetBrains Mono**.

Icons: Inline SVG (1.5 px stroke, round caps/joins, no icon font or emoji).

```yaml
typography:
  display-lg:
    fontFamily: "Fraunces"
    fontSize: 40px
    fontWeight: 600
    lineHeight: 48px
    letterSpacing: -0.4px
  display-lg-mobile:
    fontFamily: "Fraunces"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 38px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Fraunces"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 38px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Fraunces"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 29px
    letterSpacing: -0.2px
  headline-sm:
    fontFamily: "Fraunces"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.1px
  wordmark:
    fontFamily: "Fraunces"
    fontSize: 24px
    fontWeight: 900
    lineHeight: 28px
    letterSpacing: -0.4px
  body-lg:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
  body-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 18px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 21px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 18px
  code-md:
    fontFamily: "JetBrains Mono"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
```

## Layout & Spacing

Desktop (`1440px`) uses a 64 px top bar and a three-column editorial shell: a `240px` left navigation rail, a `640px` primary feed column, and a `300px` right rail, separated by generous `24px`–`32px` gutters and `1px` borders. Mobile (`390px`) collapses to a single column with a compact top bar (`c.` mark, search icon, avatar) and a 5-slot bottom bar (Home, News, round terracotta `+` button, Communities, Notifications).

Spacing follows a strict `4, 8, 12, 16, 24, 32, 48, 64` px scale. Interactive tap targets are at least `44px` in height or hit area.

```yaml
spacing:
  4: 4px
  8: 8px
  12: 12px
  16: 16px
  24: 24px
  32: 32px
  48: 48px
  64: 64px
```

## Elevation & Depth

Cleed is strictly flat—**zero drop shadows, zero glows, zero blurs**. Depth is communicated exclusively through tonal surface stepping (`#161513` ink background → `#1F1D1A` card surface → `#2A2723` raised menus/hover states) and crisp `1px` `#3A362F` rules.

## Shapes

Corner radii are restrained and tactile, like trimmed card stock: `4px` on form inputs, `6px` on cards and buttons, and `9999px` (fully round) on flair chips, status pills, avatars, and letterpress Marks.

```yaml
rounded:
  input: 4px
  DEFAULT: 6px
  card: 6px
  button: 6px
  full: 9999px
```

## Motion & Micro-interaction

Interactions feel like crisp printmaking tools: immediate `100ms` color and border shifts on hover and focus, with `2px` Ochre (`#C9A24B`) focus rings appearing cleanly without layout shift. Nothing bounces, pulses, or loops.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Tone:** Warm, plain-spoken, builder-to-builder. Celebrates shipping small, real things without startup hype or buzzwords.
- **Capitalisation:** Sentence case everywhere—headings, buttons (`+ New`, `Feedback (8)`, `Discuss`), tabs (`For you`, `Ship Friday`), and badges (`AI-assisted`, `Mature`).
- **Terminology:** Projects are **builds**, weekly showcases are **Ship Friday**, progress notes are **devlogs**, and achievement stamps are **Marks** (rendered as single-colour, slightly off-register letterpress round stamps).
- **Illustration & Texture:** Spot illustrations use flat cut-paper shapes with uneven edges, 2–4 palette colours, dry-brush ink lines, and risograph grain—always a conceptual visual metaphor, never a literal screenshot of UI.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
