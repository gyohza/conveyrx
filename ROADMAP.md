# ConveyRx roadmap

The committed, durable record of where the game is headed — operators, Observables, and every other
planned feature. Terminology throughout follows [GLOSSARY.md](./GLOSSARY.md). `BACKLOG.md` is a separate, git-ignored, local-only file for internal process
notes, not feature planning — once an idea is real enough to plan, it lives here instead.

## Shipped

- **Creation operators**: `of` (argument-slot Observable — the player buys empty slots, never their
  contents), `from` (fixed-length batch), and `interval` (endless — emits on a player-bought period
  and never completes). All three draw every packet live from the source's yield odds, and all three
  are subscribe-gated and drain a flat upkeep while subscribed-but-idle (the "memory leak" lesson).
- **Uncertain arguments.** No creation operator ever settles what it will emit: an `of` slot is a
  bought _place_ in the emission, rolled against the source's odds at the moment it is emitted, so
  the same layout produces a different run on every subscription. The uncertainty has to read at a
  glance — the arg picker draws an undrawn slot as a two-tone `?` circle (one half per possible
  material, `UncertainMaterialIconComponent`) and only swaps in the real packet icon once the source
  has actually drawn it. On a single-yield source there is nothing to roll, so the slot settles at
  once.
- **Source ceiling.** Each source hands out `SOURCE_YIELD_CEILING` packets per subscription
  (`capacity`/`extracted` on `SourceSpec`); unsubscribing refills it. Sized above `from`'s batch and
  any slot count `of` can afford, so it only bites the one kind with no length of its own —
  `interval` can no longer mine a single source forever off one subscribe. Every Observable's
  on-tile counter now reads whichever runs out first, its own length or the ground under it.
- **`interval` — the stream that never completes.** Placed unconfigured like a machine and a no-op
  until the player buys a period from its adjacent arg picker; `intervalPeriodCost` scales inversely
  with the period, so a faster stream is never simply better against flat per-tick upkeep. Its
  `observableCap` is `Infinity` and it deliberately never appends to `sequence` (an endless stream
  recording its own history would grow the save without bound); its counter reads the source's
  remaining ceiling, which is the only thing that stops it. Gated on `everPlacedFrom` — last of the creation operators, because "never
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
  call. A live subscription is frozen whole — `canEditSubscription` already blocked its functions,
  and `isEdgeGrowable`/`growSubscription` now block its walls too, so it can no longer be resized
  into a column it would then refuse to fill. The refusal explains itself rather than swallowing the
  click: `isSubscriberSlotFrozen` drives a `not-allowed` cursor plus a status-strip line naming the
  plug as the way out. Phases 2 (success/error/complete columns + function palette) and 3
  (movable/multiple instances) remain, scoped below.
- **Resource system**: the 11-material graph below (materials, sources, calibrated economy,
  slag-driven filtering) replaced the original carbon/diamond/slag/ice set. The map opens on one
  source (Sand Dune, pure sand) and grows from there; every designed source is now placed behind a
  gate, Copper Mine last. `of` slots are bought one at a time at an escalating cost, resolved against the source's
  odds; `from` emits a fixed-length sample of the same odds.
- **World expansions**: the map is not a fixed rectangle. A `WorldExpansion`
  (`src/sim/core/expansion.ts`) is a gated parcel of extra grid plus the sources standing on it,
  applied into the same save once its `GateCondition` opens — no stage files, no stage-select UI.
  `iron-ridge` is the first: placing `take` (or banking enough cash to have moved past it) grows
  the map from 7×5 to 11×7 and reveals the slag-byproducing Iron Ridge, which is what makes `filter`
  worth unlocking. The ladder runs 7×5 → 11×7 → 13×9 → 24×16 → 38×25 → 60×40 (`FINAL_GRID`): the
  first three teach an operator by handing over the source that justifies it and stay small so the
  lesson has nowhere to hide, while the last three open ground faster than they add material,
  because once steel is running the scarce resource is room rather than curriculum.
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
- **Map camera**: the grid is no longer locked to fit-the-viewport. `src/render/camera.ts` holds the
  pure zoom/pan math, driven by wheel-to-cursor, `+`/`-`/`0`, the on-canvas zoom cluster, and
  hold-Space-to-drag. `zoom` is **absolute** — `1` draws a cell at `CELL_SIZE` pixels on every map
  size — with `fitZoom(grid, screen)` supplying the floor, so "fit" is a command rather than the
  unit. It was fit-relative until the map outgrew it: pinning `1` to the fit made the same zoom
  mean a different cell size per map, and the fit scale carried a hard `0.4` lower clamp that
  quietly stopped fitting anything larger than about 20×14. Pan is
  clamped to off-screen ground only, so a fitted view has nothing to drag and cannot be lost. The
  view keeps tracking the fit until the player first zooms or pans, so a landing expansion pulls
  the camera back to reveal its new ground and never yanks them afterwards.
  `GameViewportService.gridCellRect` reads the camera signal, which is what keeps the DOM overlays
  (arg pickers, coach-mark spotlight) pinned to their tiles as the map moves underneath.
- **Debug mode (dev builds only)**: a top-bar toggle that parks the real save and swaps in a
  sandbox — full map, every operator, `999,999,999`, no onboarding — so an operator can be checked
  directly instead of played up to. Not a set of bypass flags: `createDebugState`
  (`src/sim/content/debug-state.ts`) saturates the three things every gate actually reads (peak cash,
  `GateFlags`, per-material sale counts), so the gating code stays free of `if (debug)`. The sandbox
  never touches `localStorage` and never advances real onboarding progress; exiting restores the
  parked game and its undo history intact. Gated behind `DEBUG_MODE_AVAILABLE` (`isDevMode()`).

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

  Iron --> Steel
  Carbon --> Steel

  Steel -.->|deferred| Motor
  Copper -.->|deferred| Motor

  Glass -.->|deferred| SolarPanel
  Silicon -.->|deferred| SolarPanel
  Copper -.->|deferred| SolarPanel

  Motor -.->|deferred| Rover
  SolarPanel -.->|deferred| Rover
```

Solid lines = shipped recipes, all of them on `map`: `makeGlass`/`makeSilicon` take a lone packet,
`makeSteel` takes the tuple a `zip` packed.
Dashed lines = deferred until a 3-input join exists, and until `makeMotor` has a handler.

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
finite kinds already watched running dry) → `zip` (two streams paired, needs a second source and the
felt cost of the belt merging them blindly — see _Source rollout_). All shipped.

### Sources — shipped

The map opens on exactly **one** source tile: Sand Dune, feeding the "lay pipe" tutorial's straight
run to the sink. Iron Ridge arrives with the `iron-ridge` expansion once `take` has been placed,
Coal Seam with the `coal-seam` expansion once iron has actually been sold, and Copper Mine with
`copper-flats` once steel is in production. The 3-input recipes are designed but have no handler.
"Mine" is a proper name here, never the category: see [GLOSSARY.md](./GLOSSARY.md).

| Source      | Position (x,y) | Produces                                     |
| ----------- | -------------- | -------------------------------------------- |
| Sand Dune   | (1, 2)         | Sand — `sources[0]`, the tutorial's target   |
| Sink        | (5, 2)         | —                                            |
| Iron Ridge  | (9, 5)         | Iron 80% / Slag 20% — `iron-ridge` expansion |
| Coal Seam   | (11, 7)        | Carbon 100% — `coal-seam` expansion          |
| Copper Mine | (20, 12)       | Copper 100% — `copper-flats` expansion       |

### Source rollout — one source, one mechanic

Each source exists to make exactly one operator necessary, and lands one gate ahead of the operator
it justifies, so the player owns the raw material before they are handed the tool that pairs it.
Sources arriving early and operators arriving late is deliberate: the pain has to be felt on the
board before the fix is sold.

| Source      | Justifies                                        | Gate                     | Status  |
| ----------- | ------------------------------------------------ | ------------------------ | ------- |
| Sand Dune   | `of` — one predictable material                  | none (starting tile)     | shipped |
| Iron Ridge  | `filter` — slag byproduct must be dropped        | `everPlacedTake` OR cash | shipped |
| Coal Seam   | `zip` — a second pure material to pair with iron | iron sold ≥ 12 OR cash   | shipped |
| Copper Mine | the 3-input recipes (Solar Panel, Motor)         | steel sold ≥ 8 OR cash   | shipped |

**Coal Seam must precede `zip`, not follow it.** There are no splitters —
`entityPortConflict` rejects `outCount > 1` — so a join can never be fed by one Observable branching
in two. It needs two distinct Observables, hence two sources. Sand Dune + Iron Ridge is the only
pair available today and no recipe joins sand and iron, so Steel (Iron + Carbon) is the first
reachable join, and it is gated on Coal Seam existing.

**The belt is already `merge()`, and the map forces it.** Conveyor-to-conveyor fan-in is
unrestricted (`conveyorConflictsWithMachinePorts` only guards machine/observable neighbors), while
exactly one base entry conveyor may exist (`base-entry-taken`). The moment a player owns a second
Observable they are _obliged_ to converge both streams onto one belt, and the belt interleaves them
first-come-first-served with no control and no pairing. That forced, meaningless merge is the setup;
`zip` is the punchline. It also means **`merge` should never become its own operator tile** — the
conveyor already is one.

**Coal Seam's gate is `production` on iron sold, with a cash branch** — an `any` gate of
`{ kind: 'production', material: 'iron', count: N }` OR `{ kind: 'cash', threshold: … }`, the
threshold derived from a cost rather than hardcoded, the way `iron-ridge` derives from `takeCost(1)`.

It cannot be a flag. Every flag in the chain is already spoken for: `from` fires on
`everPlacedFilter` and `interval` fires on `everPlacedFrom` (`unlock-gates.ts`), so whichever flag
Coal Seam reuses, it reveals _simultaneously_ with an operator — which breaks the standing "one gate
→ one consequence → one achievement" rule. That, rather than lateness, is the real objection to
`everPlacedInterval`.

A `production` gate decouples Coal Seam from the operator ladder entirely, so it lands on the
player's own schedule instead of on their next unlock click — which is what lets it arrive early
without colliding with anything. It also inverts `filter`'s gate cleanly: `filter` unlocks at "you
have felt this pain twice", Coal Seam at "you have run this line successfully N times, here is
something to pair it with." Same vocabulary, opposite polarity. And it self-paces — a player
speed-running unlocks without producing will not trip it early, which is correct, since Coal Seam is
worthless to someone not yet running iron.

`N` ships at **12** (`COAL_SEAM_IRON_SALE_COUNT`) and is expected to move. Iron accumulates far
faster than slag did (an 80/20 yield split, and slag gets filtered out), so the "twice is a pattern"
number that works for `FILTER_UNLOCK_SLAG_SALE_COUNT` does not transfer. It is a playtest value, not
a derived one. The cash branch is `INTERVAL_COST * 1.5`, mirroring how `iron-ridge` derives its own
from `takeCost(1)` — the priciest tool on offer by that point in the ladder.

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

**Tier 3 — multi-input single-cell — `zip` shipped.** It is the tier that pays off the entire dashed
half of the dependency graph (Steel → Motor/Solar Panel → Rover) and the only thing that makes a
second and third source worth owning. `combineLatest` and `forkJoin` remain.

The joining operator is **`zip`**, not `combineLatest` and not `forkJoin`:

- **`zip` (shipped)** — pairs inputs 1:1 and _consumes one from each_. That is half a crafting
  machine: one Iron + one Carbon leave as one packet holding the pair, both spent, and a `map`
  behind it makes the Steel. Every factory game already implements zip semantics without naming
  them, so the mechanic reads as obvious while the RxJS name does the teaching. Its real-world
  footgun — an unbounded internal buffer when one input outpaces the other — becomes literally
  visible as a backed-up belt, good company for the upkeep-drain leak lesson.
- **`combineLatest` (later, as the contrast)** — emits on every arrival, reusing the _last_ value
  from the other inputs, so the other input is never consumed. One carbon arrives once and every
  iron thereafter becomes steel from that same lump: matter from nothing, which breaks the exact
  thing Iron + Carbon → Steel exists to teach. Worth shipping _after_ `zip` precisely because it is
  the wrong tool for crafting — the contrast is the lesson. Now that multi-port routing exists it is
  near-free, differing from `zip` only in the handler's internal state. Its honest game use is an
  input that _shouldn't_ be consumed (a control/recipe-selector stream), not a second ingredient.
- **`forkJoin` (last)** — waits for every input to complete, then emits exactly one combined value
  and completes: one Steel per subscription, economically dead as a production machine. It is also
  the most expensive, because the engine has no downstream completion signal at all — completion is
  implicit (`cursor >= sequence.length`) and only `take` acts on it, by unsubscribing. Building that
  notification channel is the same unresolved design that blocks the Subscriber's `complete` column,
  so `forkJoin` should land with Subscriber Phase 2, not before it.

### How multi-input landed

Port count is content, not structure: `MACHINE_DEFS.zip.inputs = 2`, read through `machineInputCount`.
Everything downstream of that is generic, so `combineLatest` is a new def plus a new handler.

- `machinePorts` gained `inSides: Direction[]` — every feeding side in compass order. That ordering
  _is_ the side→port mapping, and `machineInputPort` is the single place it is applied.
- `entityPortConflict`/`conveyorConflictsWithMachinePorts` (`editing.ts`) compare `inCount` against
  `inputCapacityAt` instead of a hardcoded 1, and `canPlace` passes the kind being placed, since the
  cell still holds a conveyor at that moment.
- `tryDeliverTo` routes by arrival side rather than `machine.inputs[0]`, so two converging streams
  stay separated instead of racing for whichever port is free.
- `traceObservableChain` gained `joinedAt`: the stream on a join's _first_ port carries the pipe
  onwards, the others end at the join. Downstream of a join there is one stream, not two, and this
  is what keeps the generated code from duplicating everything below it.
- `findUpstreamPath` and `traceReachableMaterials` still walk one branch. That is a real limitation
  once the arg pickers need to narrow materials _through_ a join — pick it up with `combineLatest`.

**Codegen reads as `zip(a$, b$)`, not the pipeable `zipWith`.** The in-game tool is literally named
`zip()`, so the generated code shows the exact operator the player placed rather than a
same-but-differently-spelled pipeable form: the primary stream's own pre-join pipe becomes `zip()`'s
first argument, the other stream is declared above and passed as its second, and whatever the player
put after the join continues in a `.pipe()` off the `zip(...)` call. The other stream is named, never
inlined — and it is deliberately never `.subscribe()`d, because `zip()` subscribes it internally
(`feedsAnotherStream` is what suppresses that line).

**`zip` gets no buffer and no buffer cap.** It is the first machine that legitimately parks packets
while waiting for its partner, but `createPort(1)` already bounds it: `zip` gets two capacity-1
input ports and there is no internal buffer to grow. When iron keeps arriving and carbon does not,
`tryPushToPort` returns false, `tryDeliverTo` returns false, the packet stays on the belt and the
belt backs up behind it — the existing mechanism, unchanged, no special case.

That makes the lesson better for being bounded. `zip`'s unbounded-internal-buffer footgun is
invisible in real code, which is exactly why it bites people; here it is a physical queue of packets
stacked up the conveyor.

It does **not** violate the standing backpressure rule. That rule forbids backpressure as the answer
to "this handler can't cope" — a handler papering over a case it failed to handle. `zip` is not
failing to cope: waiting for a partner _is_ its defined semantics, and the parked packet is neither
dropped nor errored. Resolved as compatible; no change to the rule.

**`zip` packs a tuple and transforms nothing.** RxJS `zip` pairs positionally, ignores content, and
emits an array — it does not craft. So the join takes the head of each input and emits one packet
carrying both materials (`MaterialTuple`, `isTuple` in `packet.ts`), and it has no config at all: its
arguments are the streams wired into its sides, which is why selecting one opens no arg picker.
Turning a pair into a product is `map`'s job, through a recipe whose `from` has two entries and whose
generated callback destructures it — `map(([iron, carbon]) => new Steel(iron, carbon))`. One recipe
table, two arities (`isTupleRecipe`), because `map` is the only operator that transforms anything.

Chained joins concatenate rather than nesting: the game's tuple is flat, so two joins build the
three-wide tuple a three-input recipe will want, not RxJS's `[[a, b], c]`. Revisit when the codegen
has a three-input recipe to print.

**A tuple is not a material, and that is where the errors come from.** Nothing sells a pair, so a
tuple reaching the Subscriber lands on an installed sell method and throws — terminal, exactly like
the wrong-material throw, and precisely the "you zipped but never mapped" mistake. A `filter`
downstream of a join drops tuples for the same reason: a tuple is none of the materials a predicate
tests for, so filter the streams going _into_ a join. Iron Ridge yields 20% slag, so a player still
must filter upstream or a slag/carbon pair reaches a `map` that cannot consume it, where it is held
at the input and the line visibly backs up rather than being dropped.

Which physical side each half arrived on is _not_ content, though — input ports are ordered by an
invisible compass sweep — so the pair is matched as an unordered multiset. Wiring carbon into the
north side rather than the west must not be the difference between steel and a dead subscription.

A `zip` with only one input wired holds forever, backs the belt up, and drains upkeep. That is not
rejected at placement time — incremental building has to stay possible. `hasUnwiredInput` surfaces
it as the same stranded-tile warning an unconfigured machine already gets, and the `zip-placed`
milestone anchors on it.

**Tier 4 — time-windowed, still single-cell**. Unblocked now that `interval` has shipped — it is what
makes this tier compelling. **Prerequisite**: `arrivedTick` convention on
`MachineEntityBase.internal` (see BACKLOG.md) — `debounceTime`/`throttleTime` need a countdown
measured from arrival at the machine, not from packet birth.

- **`debounceTime`** — holds one pending packet plus a per-tick countdown that resets on every new
  arrival; emits only after N ticks of silence.
- **`throttleTime`** (likely companion) — leading-edge pass-then-suppress, contrasting debounce's
  trailing-edge collapse. Add in the same tier once `debounceTime` ships.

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
