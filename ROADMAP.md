# ConveyRx roadmap

The committed, durable record of where the game is headed — operators and sources, and every other
planned feature, not just RxJS content. This replaces the README's old dangling "see the project
plan" reference (no such plan ever existed in this repo). `BACKLOG.md` is a separate, git-ignored,
local-only file reserved for internal process notes, not feature planning — once an idea is real
enough to plan, it lives here instead.

## Shipped

- **Sources**: `of` (argument-slot source — player fills empty circular slots with specific material
  types; single-element arguments first, multi-element arguments later) and `from` (mine-yield
  source — emits the mine's full sequence). Both are subscribe-gated and drain a flat upkeep while
  subscribed-but-idle (the "memory leak" lesson). The `of` argument-slot mechanic teaches that
  explicit values produce predictable streams; `from` (introduced later) teaches that data sources
  produce varied streams.
- **Machines**: `map` (recipe-based transform), `filter` (material allow-list, genuinely drops
  non-matching packets), `take` (count-based, genuinely auto-unsubscribes the upstream source after
  N items, resets per fresh subscription).
- **Milestone-driven onboarding**: contextual coach-marks triggered by actual play progress, plus a
  Tutorials log of everything triggered so far, replacing a single upfront modal.
- **Subscriber base**: the sell block is a walled, player-resizable region
  (`src/sim/core/base.ts`) rather than a bare tile — framed as the `.subscribe()` side-effect's
  home, not a pipeline stage.
- **Subscriber redesign, Phase 1**: the Subscriber is now a placed entity (`{ type: 'subscriber' }`,
  `SUBSCRIBER_COST`), not pre-seeded — dropped onto an existing pipe like `map`/`filter`/`take`.
  Subscribing moved off each individual source and onto the endpoint itself: one shared
  `state.subscribed` switch (`toggleSubscribe`, no `sourceId`) stands in for a single downstream
  `.subscribe()` call. `state.base`/`state.sinks` are empty until placed; the walled-room visual and
  its power glow (`isBasePowered`) only render once it exists. Save version bumped (v3, old saves
  discarded rather than migrated — the shape changed too much). Phases 2 (success/error/complete
  columns + a function palette) and 3 (movable/multiple instances) remain as scoped below.
- **Resource system (Phases A–E) — materials, mines, calibrated economy, and slag-driven
  filtering**: the old carbon/diamond/slag/ice set is replaced by the 11-material graph below.
  `map`'s recipe choices are now `makeGlass` and `makeSilicon` (both sand → \*); `crystallize` is
  gone. Stage 1 ships with one mine (Sand Dune, pure sand) — Iron Mine, Coal Seam, and Copper Mine
  (each with a weighted-odds slag byproduct on Iron/Copper) are designed but deferred to Stage 2, so
  a first-time player only ever sees one starting source. `of` slots are bought one at a time at an
  escalating cost, resolved live against a mine's odds; `from` emits a fixed-length sample of the
  same odds. A `slag-reaches-subscriber` coach-mark fires the first time a sold packet is slag,
  ahead of the `filter-unlocked` nudge. See "Resource system" below for the full material table and
  mine positions.
- **MarketService — per-material sell dispatch, installed per-material by the player**: `stepSink`
  (`src/sim/core/sink.ts`) no longer looks up a generic `sellPrice` inline, and the Subscriber no
  longer has a single generic `sell` toggle. `MarketService` (`src/sim/content/market.ts`) is a
  class with one static method per material (`sellSand`, `sellIron`, ... `sellRover`); each throws
  if handed a packet of the wrong material, so a dispatch bug fails loud instead of silently
  mispricing a sale. `SubscriberFunctionKind` is now that same per-material method-name union, so
  the player installs a specific method (e.g. `sellIron`) into the `next` column — only packets of
  that exact material sell, everything else backs up at the port like any other full sink.
  `FunctionPickerComponent` surfaces this as a two-level menu: `MarketService` at the top, a
  submenu of its methods underneath. This is the "one method per material" half of the settled
  selling guideline — the success/error/complete-column-aware half described under Subscriber
  Phase 2 below is still unbuilt, blocked on that phase's own unresolved packet-classification
  design.

## Resource system

The production economy. Materials, sources, and recipes — the data that flows through operators.
Replaced the original carbon→diamond single-recipe system with a multi-source, multi-recipe
dependency graph. **All phases (A–E) are shipped — see "Shipped" above.** This section stays the
stable design-intent reference; exact current values live in the source files themselves
(`materials.ts`, `economy.ts`, `stage1-layout.ts`).

### Materials

| Material    | Kind          | Role                                                            |
| ----------- | ------------- | --------------------------------------------------------------- |
| Sand        | Source        | Base material for glass and silicon                             |
| Iron        | Source        | Structural material, paired with carbon for steel               |
| Carbon      | Source        | Paired with iron for steel                                      |
| Copper      | Source        | Electrical component for motor and solar panel                  |
| Glass       | Processed     | Sand → Glass (single-input recipe)                              |
| Silicon     | Processed     | Sand → Silicon (single-input recipe)                            |
| Steel       | Processed     | Iron + Carbon → Steel (multi-input recipe — deferred)           |
| Motor       | Manufacturing | Steel + Copper → Motor (multi-input — deferred)                 |
| Solar Panel | Manufacturing | Glass + Silicon + Copper → Solar Panel (multi-input — deferred) |
| Rover       | Manufacturing | Motor + Solar Panel → Rover (multi-input — deferred)            |
| Slag        | Waste         | Negative-value byproduct; teaches filtering                     |

### Dependency graph

```mermaid
flowchart LR
  SD["Sand Dune"] --> Sand
  IM["Iron Mine"] --> Iron
  CM["Coal Seam"] --> Carbon
  CP["Copper Mine"] --> Copper

  Sand --> Glass
  Sand --> Silicon

  Iron -.->|deferred| Steel
  Carbon -.->|deferred| Steel

  Steel -.->|deferred| Motor
  Copper -.->|deferred| Motor

  Glass -.->|deferred| SolarPanel
  Silicon -.->|deferred| SolarPanel
  Copper -.->|deferred| SolarPanel

  Motor -.->|deferred| Rover
  SolarPanel -.->|deferred| Rover
```

Solid lines = initial single-input recipes. Dashed lines = deferred until `combineLatest`
(Tier 4) provides multi-input machine support.

### Initial recipes (single-input only) — shipped

- **Glass**: Sand → Glass (`makeGlass`, map operator, single input)
- **Silicon**: Sand → Silicon (`makeSilicon`, map operator, single input)

### Deferred recipes (require multi-input architecture)

- **Steel**: Iron + Carbon → Steel
- **Motor**: Steel + Copper → Motor
- **Solar Panel**: Glass + Silicon + Copper → Solar Panel
- **Rover**: Motor + Solar Panel → Rover

These are blocked on the Tier 4 `combineLatest` architecture work, which allows 2+ inbound
conveyors into one machine tile. They should be scoped into that tier's design pass, not
attempted earlier.

### `of` argument-slot mechanic

`of` is the first source the player encounters. Instead of extracting from the mine's yield, the
player configures it by filling argument slots — empty circles in the source's configuration UI.
Each slot accepts one material type:

- **Single-element argument** (initial): one circle, one color. The player picks a material and
  the source emits that material repeatedly. Predictable, controlled, no filtering needed.
- **Multi-element argument** (later): one circle, split into two or more colors. The player picks
  multiple materials and the source emits them in sequence. Introduces the concept that a source
  can produce varied output — which creates the need for `filter`.

The mine tile is a placement constraint (you must build a source on a mine), not the source of
values. This separates the concept of "where you build" from "what gets produced" — a cleaner
mental model for teaching explicit values.

**Pedagogical sequence:**

1. `of` with single-element arguments → predictable, clean output
2. `of` with multi-element arguments → varied output, need for filtering
3. `filter` → remove unwanted materials
4. `from` → mine's full yield, needs filter (introduced after `filter`)

### Mines — shipped

Stage 1 has exactly **one** mine tile: Sand Dune, feeding the "lay pipe" tutorial's straight run to
the sink. Iron Mine, Coal Seam, and Copper Mine — along with their materials' recipes — are deferred
to the Stage 2 layout (see BACKLOG.md's Stage 2 prerequisite entry); a 4-mine Stage 1 shipped
briefly but was reverted for showing too many starting sources at once (see git history around
`feat(stage1): reduce mine grid to single sand dune`).

| Mine      | Position (stage 1, x,y) | Produces                                 |
| --------- | ----------------------- | ---------------------------------------- |
| Sand Dune | (1, 2)                  | Sand — `mines[0]`, the tutorial's target |
| Sink      | (5, 2)                  | —                                        |

`stage1-layout.ts` defines `STAGE1_MINES` as direct `{ position, yields }` objects — the earlier
text-grid DSL (`map-format.ts`, one-uppercase-letter mine tokens like `MSSSSS`) was removed once
material short labels became multi-character (periodic-table style, e.g. `Fe`, `Cu`), since tokens
could no longer be single characters. `types.ts`'s `toExcel`/`fromExcel` helpers exist for writing
positions in human-readable form (`"B3"`) if a future stage layout wants that readability back
without reviving the token format.

## Operator & source progression

Sequenced by engine architecture cost, not RxJS popularity — each tier introduces exactly one new
kind of engine capability over the last. Every machine today is a fixed 1×1 grid tile with exactly
one inferred input side and one output side (`src/sim/core/routing.ts`'s `machinePorts`), and
`src/sim/core/editing.ts`'s `entityPortConflict` actively rejects any placement where
`inCount > 1 || outCount > 1` — multi-input and multi-cell machines aren't just unbuilt, they're
currently disallowed by a placement check.

**Tier 2 — next up, no architecture changes needed** (single-cell, single-in, single-out):

- **`scan`** — a new machine kind whose defining, teachable trait is _statefulness_: unlike
  `map`/`filter` (pure per-item), `scan` carries an accumulator forward across emissions. Fits the
  same shape as `take`'s `internal` state field already does. Open design question: packets carry a
  discrete `MaterialId`, not an arbitrary number, so the accumulator needs a game-native framing
  rather than literal `(acc, val) => acc + val` — e.g. a small selectable set of "accumulator
  recipes" (mirroring `map`'s `RECIPES` pattern), such as a streak counter that upgrades every Nth
  matching item. Not resolved here — resolve it in that stage's own plan-mode session. **Must be
  designed with its `powerDraw` value from day one** — see BACKLOG.md's power-budget entry for why
  `scan` as the first unbounded stateful operator can't ship free.
- **`interval` source** — third source kind, never completes on its own. Low engineering risk: the
  `SourceKind` union and `SOURCE_KINDS` map already have the extension point (see the
  deferred-until doc comment at `src/sim/content/source-kinds.ts:1`). Implementation details in
  BACKLOG.md. Pairs naturally with `take` (the only way to stop it) and sets up Tier 3.

**Tier 3 — time-windowed, still single-cell**. Builds on Tier 2 — don't start before `interval`
ships, since it's what makes this tier compelling. **Prerequisite**: `arrivedTick` convention on
`MachineEntityBase.internal` (see BACKLOG.md) — `debounceTime`/`throttleTime` need a countdown
measured from arrival at the machine, not from packet birth.

- **`debounceTime`** — new machine kind holding one pending packet plus a per-tick countdown that
  resets on every new arrival; emits only after N ticks of silence. Demonstrable even against
  `of`/`from`'s fixed cadence, but much more compelling against `interval`'s continuous emission.
- **`throttleTime`** (likely companion, not a firm commitment) — a natural contrast: leading-edge
  pass-then-suppress vs. debounce's trailing-edge collapse. Worth adding in the same tier once
  `debounceTime` ships.

**Tier 4 — multi-input single-cell** (requires a scoped architecture change):

- **`combineLatest`** — needs `machinePorts`/`entityPortConflict` reworked to allow 2+ distinct
  inbound conveyors into one machine tile (today `inSide`/`outSide` are singular, and
  `inCount > 1` is rejected outright). A contained "N inputs, still 1 cell, still 1 output"
  problem — the first target for solving multi-port routing generically, since it's strictly
  simpler than Tier 5's multi-cell problem. Worth its own dedicated plan-mode session focused on
  `routing.ts`/`editing.ts`/rendering (multiple pipe stubs into one tile).

**Tier 5 — higher-order flattening** (deliberately not scoped here):

- **`switchMap`/`mergeMap`/`concatMap`/`exhaustMap`** — these don't just transform a passing
  packet, they _originate a new inner Observable_ per input value. Open questions, no decisions
  made:
  - Does the inner machine occupy one of the outer machine's own cells, or dock alongside it?
  - How does this interact with the existing `machinePorts` 1-in/1-out validation, which currently
    assumes a machine is a single point in the grid graph?
  - Visually: does this need multi-cell sprite/thumbnail handling (the current sprite pipeline
    bakes one texture per machine kind at a fixed `CELL_SIZE`)?
  - Does `switchMap`'s "cancel the in-progress inner work" semantic interact with the inner
    machine's own state when the outer one cancels it? Needs a new `PacketDiscarded` event —
    confirmed via grep that no `PacketDiscarded`/`packetDiscarded` exists in `src/` yet.

  Needs a dedicated design pass before it's scheduled for real, rather than guessing at a shape
  here. It shares its core unknown — does the engine support entities larger than 1×1 cell — with
  the Subscriber base expansion below; solve that generically once, for both, when this tier's
  design pass happens.

## Other planned features

**Subscriber redesign, Phase 2 — success / error / complete columns + a draggable function
palette.** Builds on Phase 1 (shipped — see above).

- Extend the endpoint from one sell-everything block into up to 3 independently colored columns
  (next/error/complete), each able to host one dragged-in operator-like function via a new
  cog/ellipsis-triggered floating palette.
- No drag-and-drop-a-widget interaction exists anywhere in the app yet (the closest precedent,
  painting a line of pipes in `pixi-app.ts`'s `bindPointerEvents`, is a drag-to-paint gesture, not
  drag-a-thing-and-drop-it) — this is new interaction plumbing, not a reuse of an existing pattern.
- Needs real packet classification: today nothing distinguishes "success" from "error" from
  "complete" once a packet reaches the base — everything just sells. What actually routes a packet
  to each column (upstream `filter` conditions? a thrown/failed recipe? `take`'s auto-unsubscribe
  for "complete"?) is unresolved and needs its own design pass before Phase 2 starts.
  `MarketService` (see "Shipped" above) already exists for per-material dispatch; Phase 2 just
  needs to call it from wherever `error`/`complete` packets end up, once that routing is designed.
- Also reopens the "no entity is bigger than 1×1" limitation flagged for Tier 5
  (`machinePorts`/`entityPortConflict`/sprite baking all assume single-cell), since 3 columns implies
  a wider footprint than today's single-cell-per-slot base rect — solve it once, here.
- Implementation detail: the operator-config placement-time modal (BACKLOG.md) generalizes
  `FunctionPickerComponent` from Subscriber-cell-anchored to any-machine-anchored, fed by
  `traceReachableMaterials`. The modal is also a natural home for `expandedDescription`/`docsUrl`
  from `MACHINE_DEFS`.

**Subscriber redesign, Phase 3 — movable / multiple subscriber instances.** Deliberately deferred
(Dan's own call) until Phase 2 is solid. Likely reuses the existing "reconfigure something already
placed" pattern (`redirectConveyor`, `resizeBaseEdge`) rather than needing new mechanics of its own.

**Onboarding opt-out flag** — a user-facing setting to disable coach-marks entirely for players who
don't want them. Blocked on confirming the milestone-onboarding coach-mark UI and Tutorials log are
both fully shipped first. Requires a settings panel (none exists yet — see BACKLOG.md). Open
questions: single global toggle, does dismissing every coach-mark implicitly count as opting out,
does it also hide the Tutorials log entry point or just the passive toasts?

**Drag-and-drop tool placement** — let a player drag a tool button directly from the toolbar and
drop it onto a grid cell to build, as an alternative to the current click-to-select-tool then
click-to-place flow. No drag-and-drop of any kind exists between the toolbar and the Pixi canvas
today (the only existing drag is painting a line of pipes across the grid itself, handled by
`pixi-app.ts`'s `bindPointerEvents`). Would need draggable toolbar buttons (`ToolButtonComponent`)
plus a drop handler wired into `GameCanvasComponent`/`PixiGameApp`'s pointer-event handling.
Deliberately low priority — revisit when there's room for it, nothing currently blocks it.

**Subjects** — introducing RxJS `Subject`s as a game mechanic, giving players an imperative escape
hatch alongside the declarative pipe-building loop. Rough shape floated so far: a Subject gets
instantiated somewhere in the pipe (likely inside a `map`-like machine), and the player then
interacts with it — calling `.next()` or similar — from functions/methods introduced inside `tap()`
or inside the Subscriber's own subscribe block. That's a genuine RxJS teaching point (a way to push
values into a stream from outside its normal flow) and a nice twist on the existing "operators only
ever react to what arrives" model. Not yet shaped beyond that: which specific Subject variant
(plain `Subject`, `BehaviorSubject`, `ReplaySubject`?), what in-game action triggers a `.next()`
call, whether it's its own placeable entity or an option on an existing operator, and how it fits
into the existing tier sequencing. Needs its own design pass before it can be scoped into a tier.

**Terraforming / ecological system** — a more hopeful, positive counterweight to the
mining-and-selling loop, ecology- or terraforming-flavored. Not yet shaped at all: unclear whether
it's a new material, a new sink type, a passive meter tied to how the player plays (e.g. filtering
out Slag instead of dumping it feeds into it), a separate minigame, or something else entirely.
Needs a dedicated brainstorm before it can be scoped into a tier — don't guess at a design from this
entry alone.

## Documentation conventions

`ROADMAP.md` (this file, committed) is the single source of truth for planned game work, whether
that's an operator tier or any other feature — update it when something ships (move it to
"Shipped") or when a new idea gets enough shape to plan. `BACKLOG.md` (git-ignored, local-only) is
reserved for internal process notes that aren't themselves feature planning; it's often empty.
