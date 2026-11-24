---
status: accepted
date: 2026-11-24
decision-makers: project author
---

# Quality alone decides how detailed and how heavy the picture is

## Context and Problem Statement

Each look drew more on a bigger screen and less on a phone, so the same settings cost a different amount on each screen, and visitors couldn't tell why. There was no single control over how hard the picture works the computer.

## Considered Options

1. Quality decides the detail of every look, and the picture stays sharp at the screen's own size.
2. Quality also decides the picture's resolution, scaled up to the screen. Declined: big screens would look soft, and a recorded clip's size would follow Quality instead of the screen.

## Decision Outcome

Chosen option: "Quality decides the detail", because one visible setting should explain the whole cost of the picture.

1. Every look is tuned to look right at Quality 10, the default.
2. Higher Quality draws more detail and works the computer harder; lower Quality draws less and is lighter.
3. The same Quality draws the same detail on every screen size and shape.
4. A Quality change shows at once, with no reload or resize.

### Consequences

- Good, because a visitor has one setting to trade detail for smoothness, and it means the same thing on every device.
- Bad, because a larger screen still costs somewhat more, since it has more pixels to fill.
- Bad, because the highest Quality values can be too heavy for most computers.

### Confirmation

1. At Quality 10, each look matches its usual picture.
2. Raise or lower Quality while music plays: the picture gains or loses detail at once.
3. Change the window size: the amount of detail stays the same.

## More Information

- Confidence: Stated
- Evidence:
  - agent memory (local), 2026-11-24
  - `studio/view/visualizations/` (point counts follow the analysis length that Quality sets)
  - `studio/controllers/visualization-worker.ts` (redraw on a Quality change)
  - `studio/index.html` (Quality definition)
- Related: [0013](0013-the-app-never-changes-your-choices.md). Quality changes only when the visitor changes it.
