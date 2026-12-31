---
name: BankBet
description: A pink sports-page ledger, sibling of Pronos, where bankroll and slips are set in black ink with team crests and 3D sport objects.
colors:
  pink-ground: "#f6dcd2"
  paper: "#fbeee9"
  blush: "#f1d0c3"
  blush-light: "#f8e3da"
  hairline: "#d6a594"
  hairline-strong: "#b58370"
  row-rule: "#e9c3b5"
  ink: "#16120f"
  ink-soft: "#3a2f2a"
  muted: "#65544c"
  bar: "#16120f"
  signal-red: "#c4122f"
  pick-red: "#a90f28"
  win-green: "#0e6035"
  loss-red: "#a3122b"
  value-violet: "#5b2aa8"
  attention-ochre: "#6e4a00"
  deposit-orange: "#8a3d08"
typography:
  display:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "8rem"
    fontWeight: 800
    lineHeight: 0.92
    letterSpacing: "-0.035em"
  page-title:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "4.25rem"
    fontWeight: 800
    lineHeight: 0.98
    letterSpacing: "-0.03em"
  section:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "1.4375rem"
    fontWeight: 800
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 800
    lineHeight: 1.15
    letterSpacing: "-0.01em"
  figure:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "1.6875rem"
    fontWeight: 800
    lineHeight: 1.25
  body:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
  meta:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.5
  narrow:
    fontFamily: "Archivo Narrow, Archivo, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 600
    lineHeight: 1.25
rounded:
  slip: "0px"
  sm: "3px"
  full: "50%"
spacing:
  xs: "4px"
  sm: "8px"
  md: "14px"
  lg: "20px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.sm}"
    padding: "6px 16px"
    height: "42px"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "6px 16px"
    height: "42px"
  slip:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.slip}"
  odds-box:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.narrow}"
    padding: "5px 0"
  nav-item-active:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    height: "45px"
---

# Design System: BankBet

## Overview

**Creative North Star: "The Pink Sports Page"**

Chosen by the user on 31/12/2026 among four mockups: the same family as Pronos. Pink paper, black ink, one red. The bankroll is printed as a headline figure, the bets are slips with the crest of every team, and each page opens with a big title and a 3D object made for this app (coins, slips, scoreboard, tactics board, podium, whistle).

Light is the default. Dark (`data-theme="dark"`, or `auto` with the system) swaps paper for warm black and ink for pink; every role keeps its token name.

## Colors

Ink does the structure: 4px rule under the page title, 3px rule on top of slips and panels, 1px rules around rows of figures, filled primary buttons and active items. Red (`signal-red`) marks only what is chosen or happening now, plus the profit line. Green and dark red are results. Violet is a probability or a value, ochre is attention. Never use a meaning colour as decoration.

## Typography

Archivo (variable width) for everything, Archivo Narrow for times, odds, selections and table figures. Titles are heavy and condensed (800, width 78-90%); the brand is the only expanded setting (118%). No uppercase tracked labels. Tabular numerals on every comparable number.

## Elevation

Flat. Only dialog, toast, chart tooltip, update bar and the round add button cast a shadow. Buttons have a darker lower edge, not a shadow. Slips and panels have square corners; controls 3px.

## Components

- **Page header** (`testata()` in js/app.js): title, one line, image, optional controls, closed by the 4px rule. Home has its own, with the bankroll as the title figure.
- **Account selector** (`.conto-seg`): full-width cells; the chosen one is blush with a 4px red underline.
- **Slip** (`betItem()`): header with the sport ball and the type, one row per match (time, crests and team names, selection in red, odds in a black box), blush footer with stake and return, then the result buttons for singles.
- **Figures row** (`.kpis`): cells between two black rules, separated by hairlines, never boxed.
- **Crests** (`js/loghi.js`): cut from one sheet that lives only in the private data repository. Unknown team: neutral shirt. Not a match, or no crest known in a list row: the ball of the sport. In dark theme every crest sits on a light tile.
- **Navigation**: black top bar; pink rail with ruled rows on desktop; black bottom bar with a red line on the active tab on phones.

## Do's and Don'ts

- Do keep crests and any user data out of this public repository.
- Do keep the user's own words for statuses and markets.
- Don't add empty panels to fill a column: a section appears only when it has something to say.
- Don't add a second accent, gradients, or shadows on panels.
- Don't change `js/live.js`, `diretta.js`, `calc.js`, `sistema.js` without copying them to `pronos_code/js/bankbet/`.
