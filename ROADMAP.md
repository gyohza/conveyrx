# ConveyRx roadmap

The committed, durable record of where the game is headed — operators, Observables, and every other
planned feature. Terminology throughout follows [GLOSSARY.md](./GLOSSARY.md). `BACKLOG.md` is a separate, git-ignored, local-only file for internal process
notes, not feature planning — once an idea is real enough to plan, it lives here instead.

## Shipped

- **Creation operators**: `of` (argument-slot Observable — player fills empty circular slots with
  specific material types), `from` (source-yield Observable — draws live from the source's odds), and
  `interval` (endless — emits on a player-bought period and never completes). All three are
  subscribe-gated and drain a flat upkeep while subscribed-but-idle (the "memory leak" lesson).
- **`interval` — the stream that never completes.** Placed unconfigured like a machine and a no-op
  until the player buys a period from its adjacent arg picker; `intervalPeriodCost` scales inversely
  with the period, so a faster stream is never simply better against flat per-tick upkeep. Its
  `observableCap` is `Infinity` and it deliberately never appends to `sequence` (an endless stream
  recording its own history would grow the save without bound), so its counter reads `∞` rather than
  a remaining count. Gated on `everPlacedFrom` — last of the creation operators, because "never
  completes" only means something once `of` and `from` have both been watched running dry. `take` is
  the in-game exit, which is what pairs the two.
- **Machines**: `map` (recipe-based transform), `filter` (material allow-list, drops non-matching
  packets), `take` (count-based, auto-unsubscribes the upstream Observable after N items, resets per
  fresh subscription).
- **Milestone-driven onboarding**: contextual coach-marks triggered by actual play progress, plus a
  Tutorials log of everything triggered so far.
- **Subscriber base**: the sell block is a walled, player-resizable region (`src/sim/core/base.ts`)
  — the `.subscribe()` side-effect's home, not a bare tile.
- **Subscriber redesign, Phase 1**: the Subscriber is a placed entity (`{ type: 'subscriber' }`),
  dropped onto an existing pipe like `map`/`filter`/`take`, not pre-seeded. One shared
  `state.subscribed` switch (`toggleSubscribe`) stands in for a single downstream `.subscribe()`
  call. Phases 2 (success/error/complete columns + function palette) and 3 (movable/multiple
  instances) remain, scoped below.
- **Resource system**: the 11-material graph below (materials, sources, calibrated economy,
  slag-driven filtering) replaced the original carbon/diamond/slag/ice set. The map opens on one
  source (Sand Dune, pure sand) and grows from there; Coal Seam and Copper Mine are designed but
  unplaced. `of` slots are bought one at a time at an escalating cost, resolved against the source's
  odds; `from` emits a fixed-length sample of the same odds.
- **World expansions**: the map is not a fixed rectangle. A `WorldExpansion`
  (`src/sim/core/expansion.ts`) is a gated parcel of extra grid plus the sources standing on it,
  applied into the same save once its `GateCondition` opens — no stage files, no stage-select UI.
  `iron-ridge` is the first: placing `take` (or banking enough cash to have moved past it) grows
  the map from 7×5 to 11×7 and reveals the slag-byproducing Iron Ridge, which is what makes `filter`
  worth unlocking.
- **Terminal errors**: a sell method only accepts the one material it is typed for. A packet no
  installed method can sell reaches one anyway and throws, and `stepSink` turns that into a
  `subscriptionErrored` event that tears the subscription down — RxJS's own "at most one terminal
  notification, nothing after it" semantics, and the mechanical reason `filter()` matters.
- **MarketService — per-material sell dispatch**: `MarketService` (`src/sim/content/market.ts`)
  has one static method per material (`sellSand`, `sellIron`, ... `sellRover`), each throwing if
  handed the wrong material. `SubscriberFunctionKind` is that same method-name union — the player
  installs a specific method (e.g. `sellIron`) into the `next` column; only matching packets sell.
  `FunctionPickerComponent` surfaces this as `MarketService` → method submenu. The
  success/error/complete-column-aware half of selling is still unbuilt — blocked on Subscriber
  Phase 2's packet-classification design.

## Resource system

The production economy. Materials, sources, and recipes — the data that flows through operators.
Exact current values live in the source files (`materials.ts`, `economy.ts`, `stage1-layout.ts`);
this section stays the stable design-intent reference. Terminology follows
[GLOSSARY.md](./GLOSSARY.md): a **source** is the terrain tile, an **Observable** is what you build
on it.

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
  IM["Iron Ridge"] --> Iron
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

Solid lines = shipped single-input recipes (`makeGlass`, `makeSilicon`, both `map` operators).
Dashed lines = deferred until `combineLatest` (Tier 4) provides multi-input machine support.

### `of` argument-slot mechanic

`of` is the first creation operator the player encounters. Instead of drawing from the source's
yield, the player fills argument slots — empty circles in the Observable's configuration UI:

- **Single-element argument** (initial): one circle, one color. The Observable emits that material
  repeatedly. Predictable, no filtering needed.
- **Multi-element argument** (later): one circle split into two or more colors, emitted in
  sequence. Introduces the need for `filter`.

The source tile is a placement constraint (you must build an Observable on a source), not the origin
of values — separating "where you build" from "what gets produced."

**Pedagogical sequence:** `of` single-element → `of` multi-element (needs filtering) → `filter` →
`from` (the source's full yield, needs filter already learned) → `interval` (endless, needs both
finite kinds already watched running dry).

### Sources — shipped

The map opens on exactly **one** source tile: Sand Dune, feeding the "lay pipe" tutorial's straight
run to the sink. Iron Ridge arrives with the `iron-ridge` expansion once `take` has been placed.
Coal Seam and Copper Mine — and their recipes — are designed but not yet placed behind a gate.
"Mine" is a proper name here, never the category: see [GLOSSARY.md](./GLOSSARY.md).

| Source     | Position (x,y) | Produces                                     |
| ---------- | -------------- | -------------------------------------------- |
| Sand Dune  | (1, 2)         | Sand — `sources[0]`, the tutorial's target   |
| Sink       | (5, 2)         | —                                            |
| Iron Ridge | (9, 5)         | Iron 80% / Slag 20% — `iron-ridge` expansion |

## Operator progression

Sequenced by engine architecture cost, not RxJS popularity — each tier introduces exactly one new
engine capability over the last. Every machine today is a fixed 1×1 grid tile with exactly one
inferred input side and one output side (`src/sim/core/routing.ts`'s `machinePorts`), and
`src/sim/core/editing.ts`'s `entityPortConflict` actively rejects `inCount > 1 || outCount > 1` —
multi-input and multi-cell machines are currently disallowed by a placement check, not just unbuilt.

**Tier 2 — `interval` shipped, `scan` remains** (single-cell, single-in, single-out; no architecture
changes needed):

- **`scan`** — a new machine kind whose teachable trait is _statefulness_: unlike `map`/`filter`
  (pure per-item), `scan` carries an accumulator forward across emissions. Fits the same shape as
  `take`'s `internal` state field. Open question: packets carry a discrete `MaterialId`, not an
  arbitrary number, so the accumulator needs a game-native framing (e.g. a small selectable set of
  "accumulator recipes" mirroring `map`'s `RECIPES` pattern, such as a streak counter that upgrades
  every Nth matching item) — resolve in that stage's own plan-mode session.

**Tier 3 — time-windowed, still single-cell**. Unblocked now that `interval` has shipped — it is what
makes this tier compelling. **Prerequisite**: `arrivedTick` convention on
`MachineEntityBase.internal` (see BACKLOG.md) — `debounceTime`/`throttleTime` need a countdown
measured from arrival at the machine, not from packet birth.

- **`debounceTime`** — holds one pending packet plus a per-tick countdown that resets on every new
  arrival; emits only after N ticks of silence.
- **`throttleTime`** (likely companion) — leading-edge pass-then-suppress, contrasting debounce's
  trailing-edge collapse. Add in the same tier once `debounceTime` ships.

**Tier 4 — multi-input single-cell** (requires a scoped architecture change):

- **`combineLatest`** — needs `machinePorts`/`entityPortConflict` reworked to allow 2+ distinct
  inbound conveyors into one machine tile. A contained "N inputs, still 1 cell, still 1 output"
  problem — the first target for solving multi-port routing generically. Worth its own dedicated
  plan-mode session focused on `routing.ts`/`editing.ts`/rendering.

**Tier 5 — higher-order flattening** (deliberately not scoped here):

- **`switchMap`/`mergeMap`/`concatMap`/`exhaustMap`** — these originate a new inner Observable per
  input value, not just transform a passing packet. Open questions:
  - Does the inner machine occupy one of the outer machine's own cells, or dock alongside it?
  - How does this interact with `machinePorts`' 1-in/1-out validation?
  - Does it need multi-cell sprite/thumbnail handling (today's pipeline bakes one texture per
    machine kind at a fixed `CELL_SIZE`)?
  - Does `switchMap`'s "cancel the in-progress inner work" semantic need a new `PacketDiscarded`
    event?

  Needs a dedicated design pass before scheduling. Shares its core unknown — can an entity be
  larger than 1×1 cell — with the Subscriber base expansion below; solve that generically once,
  for both.

## Other planned features

**Subscriber redesign, Phase 2 — success / error / complete columns + a draggable function
palette.** Builds on Phase 1 (shipped).

- Extend the endpoint from one sell-everything block into up to 3 independently colored columns
  (next/error/complete), each hosting one dragged-in operator-like function via a new
  cog/ellipsis-triggered floating palette.
- No drag-and-drop-a-widget interaction exists anywhere in the app yet (the closest precedent,
  painting a line of pipes in `pixi-app.ts`'s `bindPointerEvents`, is drag-to-paint, not
  drag-a-thing-and-drop-it) — new interaction plumbing, not reuse.
- Needs real packet classification: nothing today distinguishes "success" from "error" from
  "complete" once a packet reaches the base — everything just sells. What actually routes a packet
  to each column (upstream `filter` conditions? a thrown/failed recipe? `take`'s auto-unsubscribe
  for "complete"?) is unresolved and needs its own design pass first. `MarketService` already
  exists for per-material dispatch; Phase 2 just calls it once routing is designed.
- Also reopens the "no entity is bigger than 1×1" limitation flagged for Tier 5 — 3 columns implies
  a wider footprint than today's single-cell-per-slot base rect — solve it once, here.
- Implementation detail: the operator-config placement-time modal (BACKLOG.md) generalizes
  `FunctionPickerComponent` from Subscriber-cell-anchored to any-machine-anchored, fed by
  `traceReachableMaterials`. Natural home for `expandedDescription`/`docsUrl` from `MACHINE_DEFS`.

**Subscriber redesign, Phase 3 — movable / multiple subscriber instances.** Deliberately deferred
until Phase 2 is solid. Likely reuses the existing "reconfigure something already placed" pattern
(`redirectConveyor`, `resizeBaseEdge`) rather than needing new mechanics.

**Onboarding opt-out flag** — a setting to disable coach-marks entirely. Blocked on a settings
panel (none exists yet — see BACKLOG.md). Open questions: single global toggle, does dismissing
every coach-mark implicitly count as opting out, does it also hide the Tutorials log entry point?

**Drag-and-drop tool placement** — drag a tool button from the toolbar and drop it onto a grid
cell to build, as an alternative to click-to-select-tool then click-to-place. No drag-and-drop
exists between the toolbar and the Pixi canvas today. Would need draggable toolbar buttons
(`ToolButtonComponent`) plus a drop handler wired into `GameCanvasComponent`/`PixiGameApp`'s
pointer-event handling. Low priority.

**Subjects** — introducing RxJS `Subject`s as a game mechanic: a Subject instantiated somewhere in
the pipe (likely inside a `map`-like machine), and the player calling `.next()` on it from
functions introduced inside `tap()` or the Subscriber's own subscribe block — an imperative escape
hatch alongside the declarative pipe-building loop. Not yet shaped: which Subject variant (plain,
`BehaviorSubject`, `ReplaySubject`?), what in-game action triggers `.next()`, whether it's its own
placeable entity or an option on an existing operator, how it fits the tier sequencing. Needs its
own design pass.

**Terraforming / ecological system** — a hopeful counterweight to the mining-and-selling loop.
Not yet shaped: unclear whether it's a new material, a new sink type, a passive meter tied to how
the player plays (e.g. filtering out Slag feeds into it), a separate minigame, or something else.
Needs a dedicated brainstorm before it can be scoped into a tier.

## Documentation conventions

`ROADMAP.md` (this file, committed) is the single source of truth for planned game work — update
it when something ships (move it to "Shipped") or when a new idea gets enough shape to plan.
`BACKLOG.md` (git-ignored, local-only) is reserved for internal process notes that aren't
themselves feature planning; it's often empty.
