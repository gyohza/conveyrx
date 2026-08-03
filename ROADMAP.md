# ConveyRx roadmap

Committed, durable record of planned game work — operators, Observables, and everything else.
Terminology follows [GLOSSARY.md](./GLOSSARY.md). `BACKLOG.md` (git-ignored, local-only) holds
internal process notes, not feature planning — ideas move here once they're real enough to plan.

## Shipped

- **Creation operators**: `of` (argument-slot — player buys empty slots, never contents), `from`
  (fixed-length batch), `interval` (endless, player-bought period, never completes). All three draw
  packets live from the source's yield odds, are subscribe-gated, and drain flat upkeep while
  subscribed-but-idle (the "memory leak" lesson).
- **Uncertain arguments.** No creation operator settles what it emits: an `of` slot is a bought
  _place_ in the emission, rolled against the source's odds when emitted, so the same layout
  produces a different run each subscription. The arg picker shows an undrawn slot as a two-tone `?`
  circle (`UncertainMaterialIconComponent`), swapping in the real icon once drawn. Single-yield
  sources have nothing to roll, so the slot settles instantly.
- **Source ceiling.** Each source hands out `SOURCE_YIELD_CEILING` packets per subscription
  (`capacity`/`extracted` on `SourceSpec`); unsubscribing refills it. Sized above `from`'s batch and
  any `of` slot count, so only `interval` — the one operator with no length of its own — can be
  capped by it. Every Observable's on-tile counter reads whichever runs out first: its own length or
  the source under it.
- **`interval` — the stream that never completes.** Placed unconfigured, a no-op until the player
  buys a period from its arg picker; `intervalPeriodCost` scales inversely with period, so faster is
  never simply better against flat upkeep. `observableCap` is `Infinity`, and it deliberately never
  appends to `sequence` (an endless history would grow the save without bound) — only the source's
  remaining ceiling stops it. Gated on `everPlacedFrom`, last of the creation operators: "never
  completes" only lands once `of` and `from` have both been watched running dry. `take` is the
  in-game exit, pairing the two.
- **Machines**: `map` (recipe-based transform), `filter` (material allow-list, drops non-matching
  packets), `take` (count-based, auto-unsubscribes the upstream Observable after N items, resets per
  fresh subscription).
- **`combineLatest` — the join that spends nothing.** Same two capacity-1 ports as `zip` and the
  opposite bookkeeping: every arrival replaces that input's remembered material and emits the whole
  set, so one carbon pairs with every iron that follows it. One arrival, one emission, one input
  served per step (round-robin, so a fast stream can't starve a slow one out of ever refreshing).
  Silent until every input has delivered once, exactly like RxJS. `latest` is cleared on every fresh
  subscription — a value surviving an unsubscribe would be one exploit past the lesson. Gated on
  steel sold ≥ 16 (`COMBINE_LATEST_UNLOCK_STEEL_SALE_COUNT`) OR its build cost, landing clear of
  Copper Flats' steel ≥ 8 so the two reveals stagger: the contrast only reads once `zip` spending
  both halves has actually been felt. Priced at 8× `ZIP_COST`, because as a crafting machine it
  strictly beats the join it contrasts with, and the price is what stops it simply replacing it.
- **`debounceTime` — the operator that waits for a pause.** Holds one packet plus a quiet-window
  counter; every arrival replaces what it was holding and restarts the window, so only the last
  packet of a burst gets out and a stream that never pauses emits nothing at all. That dead end is
  the lesson, not a bug — its gate is `everPlacedInterval` OR its build cost, so the metronome it
  cannot handle is already on the map when it arrives. Priced flat (`DEBOUNCE_TIME_COST`) rather
  than per-tick like `take`: a longer window is not a stronger machine, it is a greedier one.
  The first operator to park a packet outside its ports, which is why unsubscribing and erasing both
  go through `releaseMachinePackets` — a held packet is in flight, and nothing in flight survives a
  teardown. Its tile wraps the name across both rows with the argument inside the tail's parens
  (`debounce` / `Time(600)`), since `debounceTime()` will not fit one legible row.
- **`throttleTime` — the other edge.** `debounceTime` inverted: the packet that opens the window is
  the one that gets through, and everything behind it is dropped until the window closes. Together
  they are the whole leading-vs-trailing lesson — a stream that never pauses starves a `debounce`
  and still pays a `throttle` one packet per window, forever. Gated on `everPlacedDebounceTime` OR
  its build cost, priced above `DEBOUNCE_TIME_COST` so the cash branch cannot open the contrast
  before the thing it contrasts with. Its glyph is the debounce glyph mirrored: the surviving dot
  leads, and the ticks it shuts out crowd in behind it. Both take their window off the shared
  `isWindowedKind` predicate, derived from `availableTicks` the way `isJoinKind` is derived from
  `inputs`, so the arg picker, the tile label and the codegen cannot drift apart about which kinds
  take a span of ticks.
- **Milestone-driven onboarding**: contextual coach-marks triggered by actual play progress, plus a
  Tutorials log of everything triggered so far.
- **Subscriber base**: the sell block is a walled, player-resizable region (`src/sim/core/base.ts`)
  — the `.subscribe()` side-effect's home, not a bare tile.
- **Subscriber redesign, Phase 1**: the Subscriber is a placed entity (`{ type: 'subscriber' }`)
  dropped onto an existing pipe like `map`/`filter`/`take`, not pre-seeded. One shared
  `state.subscribed` switch (`toggleSubscribe`) stands in for a single downstream `.subscribe()`
  call. A live subscription freezes whole: `canEditSubscription` already blocked its functions, and
  `isEdgeGrowable`/`growSubscription` now block its walls too. `isSubscriberSlotFrozen` explains the
  refusal via a `not-allowed` cursor plus a status-strip line naming the plug as the way out. Phases
  2 (success/error/complete columns + function palette) and 3 (movable/multiple instances) remain,
  scoped below.
- **Resource system**: the 11-material graph below (materials, sources, calibrated economy,
  slag-driven filtering) replaced the original carbon/diamond/slag/ice set. The map opens on one
  source (Sand Dune, pure sand); every other source is gated, Copper Mine last. `of` slots are
  bought one at a time at escalating cost, resolved against the source's odds; `from` emits a
  fixed-length sample of the same odds.
- **World expansions**: the map isn't a fixed rectangle. A `WorldExpansion`
  (`src/sim/core/expansion.ts`) is a gated parcel of extra grid plus its sources, applied into the
  same save once its `GateCondition` opens — no stage files, no stage-select UI. `iron-ridge` is
  first: placing `take` (or banking enough cash) grows the map 7×5 → 11×7 and reveals the
  slag-byproducing Iron Ridge, which is what makes `filter` worth unlocking. Ladder: 7×5 → 11×7 →
  13×9 → 24×16 → 38×25 → 60×40 (`FINAL_GRID`) — the first three teach an operator via the source
  that justifies it and stay small so the lesson can't hide; the last three open ground faster than
  material, since once steel runs the scarce resource is room, not curriculum.
- **Terminal errors**: a sell method only accepts the one material it is typed for. A packet no
  installed method can sell reaches one anyway and throws, and `stepSink` turns that into a
  `subscriptionErrored` event that tears the subscription down — RxJS's own "at most one terminal
  notification, nothing after it" semantics, and the mechanical reason `filter()` matters.
- **MarketService — per-material sell dispatch**: `MarketService` (`src/sim/content/market.ts`)
  has one static method per material (`sellSand` … `sellRover`), each throwing on the wrong
  material. `SubscriberFunctionKind` is that method-name union — the player installs a specific
  method (e.g. `sellIron`) into the `next` column; only matching packets sell.
  `FunctionPickerComponent` surfaces it as `MarketService` → method submenu. The
  success/error/complete-column half is unbuilt, blocked on Phase 2's packet-classification design.
- **Map camera**: the grid is no longer locked to fit-the-viewport. `src/render/camera.ts` holds
  pure zoom/pan math, driven by wheel-to-cursor, `+`/`-`/`0`, the on-canvas zoom cluster, and
  hold-Space-to-drag. `zoom` is **absolute** — `1` draws a cell at `CELL_SIZE` px on every map size
  — with `fitZoom(grid, screen)` as the floor, so "fit" is a command, not the unit (it was
  fit-relative until the map outgrew it: pinning `1` to fit made the same zoom mean different cell
  sizes per map, and fit's hard `0.4` lower clamp quietly broke fitting past ~20×14). Pan is
  clamped to off-screen ground only, so a fitted view can't be lost. The view tracks fit until the
  player first zooms or pans, so a landing expansion reveals its new ground without yanking them
  afterward. `GameViewportService.gridCellRect` reads the camera signal, keeping DOM overlays (arg
  pickers, coach-mark spotlight) pinned to their tiles as the map moves.
- **Debug mode (dev builds only)**: a top-bar toggle that parks the real save and swaps in a
  sandbox — full map, every operator, `999,999,999`, no onboarding — so an operator can be checked
  directly instead of played up to. Not bypass flags: `createDebugState`
  (`src/sim/content/debug-state.ts`) saturates the three things every gate reads (peak cash,
  `GateFlags`, per-material sale counts), keeping gating code free of `if (debug)`. The sandbox
  never touches `localStorage` or advances real onboarding; exiting restores the parked game and its
  undo history. Gated behind `DEBUG_MODE_AVAILABLE` (`isDevMode()`).

## Resource system

The production economy — materials, sources, recipes flowing through operators. Exact values live
in source files (`materials.ts`, `economy.ts`, `stage1-layout.ts`); this section is the stable
design-intent reference. Terminology follows [GLOSSARY.md](./GLOSSARY.md): a **source** is the
terrain tile, an **Observable** is what you build on it.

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
run to the sink. Iron Ridge arrives with `iron-ridge` once `take` is placed, Coal Seam with
`coal-seam` once iron is sold, Copper Mine with `copper-flats` once steel is in production. The
3-input recipes are designed but unhandled. "Mine" is a proper name here, never the category: see
[GLOSSARY.md](./GLOSSARY.md).

| Source      | Position (x,y) | Produces                                     |
| ----------- | -------------- | -------------------------------------------- |
| Sand Dune   | (1, 2)         | Sand — `sources[0]`, the tutorial's target   |
| Sink        | (5, 2)         | —                                            |
| Iron Ridge  | (9, 5)         | Iron 80% / Slag 20% — `iron-ridge` expansion |
| Coal Seam   | (11, 7)        | Carbon 100% — `coal-seam` expansion          |
| Copper Mine | (20, 12)       | Copper 100% — `copper-flats` expansion       |

### Source rollout — one source, one mechanic

Each source exists to make exactly one operator necessary, landing one gate ahead of the operator
it justifies — the player owns the raw material before getting the tool that pairs it. Sources
arrive early, operators late, deliberately: the pain must be felt before the fix is sold.

| Source      | Justifies                                        | Gate                     | Status  |
| ----------- | ------------------------------------------------ | ------------------------ | ------- |
| Sand Dune   | `of` — one predictable material                  | none (starting tile)     | shipped |
| Iron Ridge  | `filter` — slag byproduct must be dropped        | `everPlacedTake` OR cash | shipped |
| Coal Seam   | `zip` — a second pure material to pair with iron | iron sold ≥ 12 OR cash   | shipped |
| Copper Mine | the 3-input recipes (Solar Panel, Motor)         | steel sold ≥ 8 OR cash   | shipped |

**Coal Seam must precede `zip`, not follow it.** There are no splitters — `entityPortConflict`
rejects `outCount > 1` — so a join can never be fed by one Observable branching in two; it needs two
distinct Observables, hence two sources. Sand Dune + Iron Ridge is the only pair available today and
no recipe joins sand and iron, so Steel (Iron + Carbon) is the first reachable join, gated on Coal
Seam existing.

**The belt is already `merge()`, and the map forces it.** Conveyor-to-conveyor fan-in is
unrestricted (`conveyorConflictsWithMachinePorts` only guards machine/observable neighbors), while
exactly one base entry conveyor may exist (`base-entry-taken`). The moment a player owns a second
Observable they're _obliged_ to converge both streams onto one belt, which interleaves them
first-come-first-served with no control and no pairing. That forced, meaningless merge is the
setup; `zip` is the punchline — and why **`merge` should never become its own operator tile**: the
conveyor already is one.

**Coal Seam's gate is `production` on iron sold, with a cash branch** — an `any` gate of
`{ kind: 'production', material: 'iron', count: N }` OR `{ kind: 'cash', threshold: … }`, threshold
derived from a cost rather than hardcoded, same as `iron-ridge` deriving from `takeCost(1)`.

Not a flag: every flag in the chain is spoken for (`from` fires on `everPlacedFilter`, `interval` on
`everPlacedFrom`, `unlock-gates.ts`), so reusing one would reveal Coal Seam _simultaneously_ with an
operator, breaking the "one gate → one consequence → one achievement" rule — the real objection to
`everPlacedInterval`, more than its lateness.

A `production` gate decouples Coal Seam from the operator ladder, landing it on the player's own
schedule rather than their next unlock click. It also inverts `filter`'s gate cleanly: `filter`
unlocks at "you've felt this pain twice," Coal Seam at "you've run this line successfully N times,
here's something to pair it with" — same vocabulary, opposite polarity — and self-paces, since a
player speed-running unlocks without producing won't trip it early.

`N` ships at **12** (`COAL_SEAM_IRON_SALE_COUNT`), a playtest value expected to move: iron
accumulates far faster than slag did (80/20 split, and slag gets filtered out), so
`FILTER_UNLOCK_SLAG_SALE_COUNT`'s "twice is a pattern" number doesn't transfer. The cash branch is
`INTERVAL_COST * 1.5`, mirroring `iron-ridge`'s `takeCost(1)` — the priciest tool on offer at that
point.

## Operator progression

Sequenced by engine architecture cost, not RxJS popularity — each tier adds exactly one new engine
capability over the last. Every machine today is a fixed 1×1 tile with one inferred input side and
one output side (`src/sim/core/routing.ts`'s `machinePorts`), and `entityPortConflict`
(`src/sim/core/editing.ts`) actively rejects `inCount > 1 || outCount > 1` — multi-input and
multi-cell machines are disallowed by a placement check, not just unbuilt.

**Tier 2 — `interval` shipped, `scan` remains** (single-cell, single-in, single-out; no
architecture changes needed):

- **`scan`** — a new machine kind whose teachable trait is _statefulness_: unlike `map`/`filter`
  (pure per-item), it carries an accumulator across emissions, fitting `take`'s `internal` state
  field shape. Open question: packets carry a discrete `MaterialId`, not an arbitrary number, so the
  accumulator needs a game-native framing (e.g. selectable "accumulator recipes" mirroring `map`'s
  `RECIPES` pattern, like a streak counter upgrading every Nth match) — resolve in that stage's own
  plan-mode session.

**Tier 3 — multi-input single-cell — `zip` and `combineLatest` shipped.** Pays off the dashed half
of the dependency graph (Steel → Motor/Solar Panel → Rover) and is the only thing that makes a
second and third source worth owning. `forkJoin` remains.

The joining operator taught first is **`zip`**, with `combineLatest` behind it as the contrast, and
`forkJoin` last:

- **`zip` (shipped)** — pairs inputs 1:1 and _consumes one from each_: half a crafting machine —
  one Iron + one Carbon leave as one packet holding the pair, both spent, and a `map` behind it
  makes the Steel. Factory games already implement zip semantics without naming them, so the
  mechanic reads as obvious while the RxJS name does the teaching. Its real footgun — an unbounded
  internal buffer when one input outpaces the other — becomes literally visible as a backed-up belt,
  good company for the upkeep-drain lesson.
- **`combineLatest` (shipped, as the contrast)** — emits on every arrival, reusing the _last_ value
  from other inputs, so nothing is consumed. One carbon arrives once and every iron thereafter
  becomes steel from that same lump: matter from nothing, breaking the exact thing Iron + Carbon →
  Steel teaches. Shipped _after_ `zip` precisely because it's the wrong crafting tool — the
  contrast is the lesson. Multi-port routing made it near-free, differing from `zip` only in the
  handler's internal state. Its honest use is an input that _shouldn't_ be consumed (a
  control/recipe-selector stream), not an ingredient.
- **`forkJoin` (last)** — waits for every input to complete, then emits one combined value and
  completes: one Steel per subscription, economically dead as a production machine. Also the most
  expensive to build, since the engine has no downstream completion signal — completion is implicit
  (`cursor >= sequence.length`) and only `take` acts on it, by unsubscribing. That same unbuilt
  notification channel blocks the Subscriber's `complete` column, so `forkJoin` should land with
  Subscriber Phase 2, not before.

### How multi-input landed

Port count is content, not structure: `MACHINE_DEFS.zip.inputs = 2`, read through
`machineInputCount`. Everything downstream is generic, so `combineLatest` is just a new def plus a
new handler.

- `machinePorts` gained `inSides: Direction[]` — every feeding side in compass order. That ordering
  _is_ the side→port mapping; `machineInputPort` is the single place it's applied.
- `entityPortConflict`/`conveyorConflictsWithMachinePorts` (`editing.ts`) compare `inCount` against
  `inputCapacityAt` instead of a hardcoded 1; `canPlace` passes the kind being placed, since the
  cell still holds a conveyor at that moment.
- `tryDeliverTo` routes by arrival side rather than `machine.inputs[0]`, so converging streams stay
  separated instead of racing for whichever port is free.
- `traceObservableChain` gained `joinedAt`: the stream on a join's _first_ port carries the pipe
  onwards, others end at the join — one stream downstream of a join, not two, which keeps generated
  code from duplicating everything below it.
- `traceUpstreamObservable`/`traceReachableMaterials` walk every feeding branch, not one: a
  dead-ended branch is skipped rather than ending the search, two belts merging contribute both
  their streams, and a join contributes the pairings its branches can actually produce. A tuple
  recipe is therefore reachable only when the streams either side of the join supply it — checked
  with `recipeAccepts`, the same predicate the `map` handler uses, so the trace and the sim can
  never disagree about what a recipe eats.

**Codegen reads as `zip(a$, b$)`, not the pipeable `zipWith`.** The in-game tool is literally named
`zip()`, so generated code shows the exact operator placed, not a same-but-differently-spelled
pipeable form: the primary stream's pre-join pipe becomes `zip()`'s first argument, the other stream
is declared above and passed as its second, and whatever follows the join continues in a `.pipe()`
off the `zip(...)` call. The other stream is named, never inlined, and deliberately never
`.subscribe()`d — `zip()` subscribes it internally (`feedsAnotherStream` suppresses that line).

**`zip` gets no buffer and no buffer cap.** It's the first machine that legitimately parks packets
awaiting its partner, but `createPort(1)` already bounds it: two capacity-1 input ports, no internal
buffer to grow. When iron arrives and carbon doesn't, `tryPushToPort`/`tryDeliverTo` return false and
the packet backs up the belt — the existing mechanism, unchanged, no special case. Being bounded
makes the lesson better: `zip`'s unbounded-buffer footgun is invisible in real code, which is why it
bites people; here it's a physical queue stacked up the conveyor.

Doesn't violate the standing backpressure rule (which forbids backpressure as the answer to "this
handler can't cope"): waiting for a partner _is_ `zip`'s defined semantics, and the parked packet is
neither dropped nor errored. Resolved as compatible; no change to the rule.

**`zip` packs a tuple and transforms nothing.** RxJS `zip` pairs positionally, ignores content, and
emits an array — it doesn't craft. The join takes the head of each input and emits one packet
carrying both materials (`MaterialTuple`, `isTuple` in `packet.ts`), with no config: its arguments
are the streams wired into its sides, so selecting one opens no arg picker. Turning a pair into a
product is `map`'s job, via a recipe whose `from` has two entries and whose generated callback
destructures it — `map(([iron, carbon]) => new Steel(iron, carbon))`. One recipe table, two arities
(`isTupleRecipe`), since `map` is the only operator that transforms anything.

Chained joins concatenate rather than nesting: the game's tuple is flat, so two joins build the
three-wide tuple a three-input recipe wants, not RxJS's `[[a, b], c]`. Revisit when codegen has a
three-input recipe to print.

**A tuple is not a material, and that's where the errors come from.** Nothing sells a pair, so a
tuple reaching the Subscriber lands on an installed sell method and throws — terminal, exactly like
the wrong-material throw, and precisely the "zipped but never mapped" mistake. A `filter` downstream
of a join drops tuples the same way, since a tuple matches none of a predicate's materials — so
filter the streams going _into_ a join. Iron Ridge yields 20% slag, so a player must still filter
upstream, or a slag/carbon pair reaches a `map` that can't consume it, held at the input while the
line visibly backs up rather than being dropped.

Which physical side each half arrived on isn't content, though — input ports are ordered by an
invisible compass sweep — so the pair matches as an unordered multiset; wiring carbon north vs. west
must never be the difference between steel and a dead subscription.

A `zip` with only one input wired holds forever, backs the belt up, and drains upkeep — not rejected
at placement time, since incremental building has to stay possible. `hasUnwiredInput` surfaces it as
the same stranded-tile warning an unconfigured machine gets; the `zip-placed` milestone anchors on
it.

**Tier 4 — time-windowed, still single-cell. Shipped in full**; see `debounceTime` and
`throttleTime` above.

The planned `arrivedTick` stamp on `MachineEntityBase.internal` turned out unnecessary: what a
time-windowed operator needs is how long _it_ has been waiting, which is a counter on its own
`internal` (`TakeInternal`'s precedent), not an arrival time carried on the packet.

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
- No drag-and-drop-a-widget interaction exists anywhere yet (the closest precedent, painting pipes
  in `pixi-app.ts`'s `bindPointerEvents`, is drag-to-paint, not drag-and-drop) — new interaction
  plumbing, not reuse.
- Needs real packet classification: nothing today distinguishes success/error/complete once a
  packet reaches the base — everything just sells. What routes a packet to each column (upstream
  `filter` conditions? a thrown/failed recipe? `take`'s auto-unsubscribe for "complete"?) is
  unresolved and needs its own design pass first. `MarketService` already exists for per-material
  dispatch; Phase 2 just calls it once routing is designed.
- Reopens the "no entity bigger than 1×1" limitation flagged for Tier 5 — 3 columns implies a wider
  footprint than today's single-cell-per-slot base rect — solve it once, here.
- Implementation detail: the operator-config placement-time modal (BACKLOG.md) generalizes
  `FunctionPickerComponent` from Subscriber-cell-anchored to any-machine-anchored, fed by
  `traceReachableMaterials`. Natural home for `expandedDescription`/`docsUrl` from `MACHINE_DEFS`.

**Subscriber redesign, Phase 3 — movable / multiple subscriber instances.** Deliberately deferred
until Phase 2 is solid. Likely reuses the existing "reconfigure something already placed" pattern
(`redirectConveyor`, `resizeBaseEdge`) rather than needing new mechanics.

**Onboarding opt-out flag** — a setting to disable coach-marks entirely. Blocked on a settings
panel (none exists yet — see BACKLOG.md). Open questions: single global toggle, does dismissing
every coach-mark implicitly count as opting out, does it also hide the Tutorials log entry point?

**Drag-and-drop tool placement** — drag a tool button from the toolbar and drop it onto a grid cell
to build, as an alternative to click-to-select then click-to-place. No drag-and-drop exists between
toolbar and Pixi canvas today; needs draggable toolbar buttons (`ToolButtonComponent`) plus a drop
handler wired into `GameCanvasComponent`/`PixiGameApp`'s pointer-event handling. Low priority.

**Subjects** — RxJS `Subject`s as a game mechanic: a Subject instantiated somewhere in the pipe
(likely inside a `map`-like machine), with the player calling `.next()` on it from functions inside
`tap()` or the Subscriber's subscribe block — an imperative escape hatch alongside the declarative
pipe-building loop. Not yet shaped: which variant (plain, `BehaviorSubject`, `ReplaySubject`?), what
in-game action triggers `.next()`, whether it's its own placeable entity or an option on an existing
operator, how it fits tier sequencing. Needs its own design pass.

**Terraforming / ecological system** — a hopeful counterweight to the mining-and-selling loop.
Not yet shaped: unclear whether it's a new material, a new sink type, a passive meter tied to how
the player plays (e.g. filtering out Slag feeds into it), a separate minigame, or something else.
Needs a dedicated brainstorm before it can be scoped into a tier.

## Documentation conventions

`ROADMAP.md` (this file, committed) is the single source of truth for planned game work — update
it when something ships (move it to "Shipped") or when a new idea gets enough shape to plan.
`BACKLOG.md` (git-ignored, local-only) is reserved for internal process notes that aren't
themselves feature planning; it's often empty.
