---
name: BankBet
description: A graphite betting console where the day's plan, the bankroll and the evidence behind every stake sit in tiled panels.
colors:
  graphite-ground: "#0D1117"
  panel: "#151A22"
  panel-raised: "#1B212B"
  panel-sunken: "#10151C"
  hairline: "#262C36"
  hairline-strong: "#353C47"
  row-rule: "#21262D"
  ink: "#E6EDF3"
  ink-soft: "#C9D1D9"
  muted: "#8B949E"
  faint: "#7D8590"
  keyword-blue: "#79C0FF"
  string-green: "#56D364"
  number-violet: "#C678DD"
  warning-amber: "#E3B341"
  error-red: "#FF7B72"
  deposit-orange: "#F0883E"
  heat-loss-strong: "#F85149"
  heat-loss: "#4A1F21"
  heat-win: "#1A4027"
  heat-win-strong: "#3FB950"
typography:
  display:
    fontFamily: "Geist Mono, ui-monospace, Cascadia Mono, Consolas, monospace"
    fontSize: "2.5rem"
    fontWeight: 500
    lineHeight: 1.05
    letterSpacing: "-0.03em"
    fontFeature: "tnum"
  figure:
    fontFamily: "Geist Mono, ui-monospace, Cascadia Mono, Consolas, monospace"
    fontSize: "1.25rem"
    fontWeight: 500
    lineHeight: 1.3
    fontFeature: "tnum"
  title:
    fontFamily: "Geist, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "Geist, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "ss01"
  body-strong:
    fontFamily: "Geist, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.5
  meta:
    fontFamily: "Geist, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "0.78125rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Geist, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "0.78125rem"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "0.08em"
rounded:
  bar: "2px"
  sm: "4px"
  md: "6px"
  lg: "8px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.keyword-blue}"
    textColor: "{colors.graphite-ground}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.md}"
    padding: "6px 14px"
    height: "36px"
  button-secondary:
    backgroundColor: "{colors.panel-raised}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "6px 14px"
    height: "36px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.keyword-blue}"
    rounded: "{rounded.md}"
    padding: "6px 14px"
    height: "36px"
  button-danger:
    backgroundColor: "transparent"
    textColor: "{colors.error-red}"
    rounded: "{rounded.md}"
    padding: "6px 14px"
    height: "36px"
  panel:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "14px 16px"
  kpi-cell:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    typography: "{typography.figure}"
    padding: "10px 14px 12px"
  input:
    backgroundColor: "{colors.graphite-ground}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "7px 10px"
    height: "38px"
  chip:
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "1px 7px"
  segmented-on:
    backgroundColor: "{colors.panel-raised}"
    textColor: "{colors.ink}"
    typography: "{typography.meta}"
    rounded: "{rounded.sm}"
    height: "28px"
  nav-item-active:
    backgroundColor: "{colors.panel-raised}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "0 10px"
    height: "34px"
  capacity-bar:
    backgroundColor: "{colors.panel-raised}"
    rounded: "{rounded.bar}"
    height: "6px"
---

# Design System: BankBet

## Overview

**Creative North Star: "The Graphite Console"**

BankBet reads like a developer console that happens to keep a betting ledger. One desk, dark by default, where panels tile against a graphite ground with hairline seams and every figure is set in a monospaced face so columns of money line up like a build log. Nothing is decorated; colour arrives only when it means something, borrowed from the grammar of syntax highlighting: blue is what you can act on, green is money won, violet is a probability or an edge, amber is waiting, red is lost or destructive.

Density is high and calm. Hierarchy is carried by weight, by mono versus sans, and by one dominant number per screen (the bankroll on Home, the day's plan total on Segnali), never by a ladder of headline sizes. Panels sit flat on the ground; only layers that genuinely float (dialog, toast, chart tooltip, the add button) cast a shadow. The same information serves a phone thumb and a desktop analyst: a bottom bar on the phone, a 200px side rail on the desk.

A light theme mirrors every role with GitHub-light values (ground `#F6F8FA`, panel `#FFFFFF`, ink `#1F2328`, action `#0969DA`, won `#1A7F37`, value `#8250DF`, attention `#9A6700`, loss `#CF222E`); an automatic mode follows the system preference. Dark is the default and the canonical set.

**Key Characteristics:**
- Graphite ground, flat panels, 1px hairline seams, 6px corners.
- Geist for words, Geist Mono for every figure, tabular numerals everywhere.
- Three type sizes (12.5 / 14 / 20px) plus one dominant figure per screen.
- Five meaning colours; no decorative accent.
- Uppercase tracked labels head every panel, under a 1px rule.
- One authored motion: the toast emerging from blur.

## Colors

A cool graphite neutral field with five syntax-highlight accents, each bound to one meaning.

### Primary
- **Keyword Blue** (`keyword-blue`): action and fascia. Primary buttons, the add button, links, focus rings, the active nav icon, the planned share of the budget bar, selected chips, the current step in progressions, today in the calendar, the units of a stake.

### Secondary
- **String Green** (`string-green`): won bets and profit. Positive results, the registered share of the budget bar, "registered" badges and the faint wash on registered plan rows, live signals, goal meters.
- **Number Violet** (`number-violet`): probabilities, expected value and model edge. Model probability figures, EV lines in charts, calibration points, threshold proposals.

### Tertiary
- **Warning Amber** (`warning-amber`): pending and attention. Pending chips and dots, alerts, the new-signals nav dot, threshold drafts not yet sent to the VM.
- **Error Red** (`error-red`): losses and destructive actions. Negative results, drawdown shading, no-value tags, the dashed outline of destructive buttons, over-budget meters.
- **Deposit Orange** (`deposit-orange`): deposits and withdrawals on the bankroll chart only (dashed line, tooltip marker).

### Neutral
- **Graphite Ground** (`graphite-ground`): page, top bar and bottom bar background; input wells and segmented-control tracks.
- **Panel** (`panel`): every card, list and KPI cell.
- **Panel Raised** (`panel-raised`): secondary buttons, hover rows, selected segments, the active rail item, toasts and tooltips, empty bar tracks.
- **Panel Sunken** (`panel-sunken`): bet-ticket headers, dialog footers, expanded calibration bodies.
- **Hairline** (`hairline`) and **Hairline Strong** (`hairline-strong`): panel borders and seams; input and button borders.
- **Row Rule** (`row-rule`): dividers between rows inside a panel and chart gridlines.
- **Ink** (`ink`), **Ink Soft** (`ink-soft`), **Muted** (`muted`), **Faint** (`faint`): primary text, secondary text, labels and metadata, placeholders and inert days.
- **Heat ramp** (`heat-loss-strong`, `heat-loss`, `heat-win`, `heat-win-strong`): calendar day cells and win/loss history squares; strong steps take ground-coloured ink.

### Named Rules
**The Meaning-Only Rule.** Every accent is a statement: blue = act, green = won, violet = probability or value, amber = waiting, red = lost or destructive. If a colour would not change what the user understands, the element stays neutral.

**The Wash Rule.** Tinted states are `color-mix` of the meaning colour into transparency (8-14% fill, 35-55% border), never a new hex.

## Typography

**Display Font:** Geist Mono (with ui-monospace, Cascadia Mono, Consolas)
**Body Font:** Geist (with system-ui, Segoe UI)
**Label/Mono Font:** Geist Mono for every number, odds, time and amount

**Character:** A neutral grotesque for language and its mono sibling for figures: the pairing makes money look like data rather than marketing. Both are self-hosted variable woff2 files, one per subset, serving every weight.

### Hierarchy
- **Display** (Geist Mono 500, 2.5rem at every width, line-height 1.05, -0.03em): the single dominant figure of a screen, bankroll on Home, plan total on Segnali. Its currency sign drops to half size and muted.
- **Figure** (Geist Mono 500, 1.25rem, 1.3): KPI values, stake amounts, odds on tickets, ROI in the league.
- **Title** (Geist 600, 1.25rem, 1.3): page h1 only.
- **Body** (Geist 400, 0.875rem, 1.5, `ss01`): running text, row titles (500-600), buttons (500).
- **Meta** (Geist 400, 0.78125rem): row metadata, hints, table cells (in mono).
- **Label** (Geist 500, 0.78125rem, 0.08em, uppercase, muted): panel headers, KPI labels, breadcrumb, table heads, date separators.

### Named Rules
**The Three Sizes Rule.** Text lives at 12.5, 14 or 20px. Rank comes from weight (400/500/600), mono versus sans, and colour, not from new sizes. The display figure is the only exception, once per screen.

**The Mono Figures Rule.** Any number a user might compare (money, odds, percentages, times, counts in tables) is Geist Mono with tabular numerals. Words beside it stay in Geist.

## Layout

A 44px sticky top bar (brand, uppercase breadcrumb `section › sub`, balance in mono) sits over everything. Below 900px navigation is a 60px fixed bottom bar of five icon-and-label tabs and the add button floats above it; from 900px it becomes a 200px left rail with row items and the add button moves to the corner. Content is capped at 1240px with 12px gutters on phone and 20/24px on desktop.

Panels stack with a 12px gap. KPI groups tile as a grid with 1px gaps over the hairline colour, so the seams are the borders: 2 columns on phone, 3 from 600px, 6 from 1000px. Two-panel grids open at 720px. Plan and league rows use a three-column grid (time or rank, content, stake or ROI) that folds to two columns under 520-560px, the right column dropping beneath a dashed rule. Touch targets grow to 44px under `pointer: coarse`.

## Elevation & Depth

Flat by default. Depth is tonal: sunken (`panel-sunken`) under ground, panel, raised (`panel-raised`), separated by 1px hairlines. Shadows exist only on layers that truly float above the page.

### Shadow Vocabulary
- **Float** (`box-shadow: 0 8px 24px rgba(1, 4, 9, .55)`; light theme `rgba(31, 35, 40, .14)`): dialog, toast, chart tooltip, update bar, add button.

### Named Rules
**The Floating-Only Shadow Rule.** A panel never casts a shadow. If it is part of the page, a hairline separates it; only overlays float.

## Shapes

Gently squared corners: 6px for panels, buttons, alerts and the toast; 4px for inputs, chips, segments and rail items; 8px for the dialog and the add button (10px top corners when the dialog becomes a phone sheet); 2px for bars; 3px for calendar and history squares. Borders are always 1px. A dashed 1px border carries one of three meanings: destructive (red), provisional or future (calendar future days, next progression step, editable legs, suggestion boxes), or a ticket tear line under bet headers.

## Components

### Buttons
- **Shape:** gently squared (6px), 36px tall, 44px on touch.
- **Primary:** keyword-blue fill, ground-coloured text, weight 600; hover brightens 8%. One per region: "Registra tutte", "Salva".
- **Secondary:** panel-raised fill, strong hairline border; hover lifts the border to muted.
- **Ghost:** transparent, blue text; hover adds a 10% blue wash.
- **Danger:** transparent, red text, 1px dashed red border at 70%; hover turns the border solid and adds a 10% red wash. Always isolated (left of the dialog footer, alone in its row).
- **Focus:** 2px keyword-blue outline, 2px offset, on everything.

### Chips
- **Style:** text in the meaning colour, border at 45% and fill at 10% of `currentColor`, 4px radius, 11.5px weight 500.
- **State:** won/half-won green, lost red, pending amber, void and cashout muted. Filter chips turn blue-washed when on, with their count in mono.

### Cards / Containers
- **Corner Style:** 6px.
- **Background:** panel.
- **Shadow Strategy:** none (see Elevation).
- **Border:** 1px hairline.
- **Internal Padding:** 14px 16px; header row is an uppercase label over a 1px rule, with an optional blue link on the right.

### Inputs / Fields
- **Style:** ground-coloured well, 1px strong hairline, 4px radius, 38px tall; numeric inputs in mono, right-aligned where they hold amounts.
- **Focus:** border turns blue with a 2px blue outline at 55%.
- **Draft:** a threshold edited but not sent takes an amber border and text over a 7% amber row wash.

### Navigation
- **Phone:** bottom bar, muted icon and 11px label; active tab gets ink text and a blue icon. An amber dot marks new signals.
- **Desktop:** 200px rail, 34px rows, 4px radius; hover is panel fill, active is panel-raised fill with ink text.
- **Segmented controls:** ground track with 2px inset, selected segment panel-raised with an inset strong hairline.

### Budget Capacity Bar
The budget is a capacity that cannot overflow: a 6px track (panel-raised with an inset hairline, 2px radius) filled left to right with the registered share in green, then the rest of the plan in blue, both clamped at 100%. A meta line above reads "total su budget" and "liberi X" or "budget pieno". Goal meters reuse the track in green; an over-budget meter turns red.

### Registered Row Marking
Every list shows whether a stake is already in the ledger. In the plan, a registered row takes a 4% green wash, its amount softens to ink-soft and a green badge with a drawn check replaces the register button. In signals, the registered choice turns green-washed and inert. No-value rows mute to grey with a red-outlined tag.

### Toast
The one authored motion. The toast rises 10px and resolves out of a 6px blur while fading in, over 450ms on an exponential ease-out (`cubic-bezier(.16, 1, .3, 1)`); it sits above the bottom bar, panel-raised with a strong hairline and the float shadow, with an optional blue "Annulla" action. Under reduced motion it only fades (200ms linear).

## Do's and Don'ts

### Do:
- **Do** set every comparable number in Geist Mono with tabular numerals.
- **Do** keep text at 12.5, 14 or 20px and give each screen exactly one display figure.
- **Do** use the five meaning colours only for their meanings, as washes via `color-mix` when tinting.
- **Do** separate panels and rows with 1px hairlines; tile KPI cells with 1px seams.
- **Do** mark registered stakes in every list, and keep the budget bar clamped at its edge.
- **Do** isolate destructive actions with the dashed red outline.
- **Do** mirror every token in the light theme and keep dark as the default.

### Don't:
- **Don't** put a shadow on a panel; shadows are for dialog, toast, tooltip, update bar and the add button.
- **Don't** use blue, green, violet, amber or red as decoration or brand colour.
- **Don't** add new type sizes or headline ladders to create hierarchy; use weight and mono.
- **Don't** let a capacity bar or meter grow past its track.
- **Don't** add motion beyond state transitions (150ms colour/border) and the toast.
