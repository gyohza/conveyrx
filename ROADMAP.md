# ConveyRx roadmap

Committed, durable record of **planned** game work. Terminology follows
[GLOSSARY.md](./GLOSSARY.md). Shipped work isn't tracked here — the code and git history are its
record; an entry leaves this file when it lands.

## Deferred recipes

The manufacturing half of the material graph is designed but unbuilt, blocked on a 3-input join and
on `makeMotor`/`makeSolarPanel`/`makeRover` handlers. Exact values live in `materials.ts`,
`economy.ts` and `stage1-layout.ts`.

```mermaid
flowchart LR
  Steel -.->|deferred| Motor
  Copper -.->|deferred| Motor

  Glass -.->|deferred| SolarPanel
  Silicon -.->|deferred| SolarPanel
  Copper -.->|deferred| SolarPanel

  Motor -.->|deferred| Rover
  SolarPanel -.->|deferred| Rover
```

Every recipe runs on `map`, the only operator that transforms anything — a single recipe table with
two arities today (`isTupleRecipe`), since `makeSteel` already eats the tuple a `zip` packs. A
3-input recipe needs a three-wide tuple, which chained joins produce by concatenating rather than
nesting (the game's tuple is flat, not RxJS's `[[a, b], c]`). Codegen has never had to print one;
revisit its destructuring when it does.

## Operator progression

Sequenced by engine architecture cost, not RxJS popularity — each tier adds exactly one new engine
capability. Tier numbers are stable identifiers; gaps are tiers that have fully landed. Every machine
is a 1×1 tile with inferred input/output sides (`machinePorts` in `src/sim/core/routing.ts`), and
`entityPortConflict` (`src/sim/core/editing.ts`) rejects multi-cell machines by placement check, not
just non-implementation.

**`merge` should never become its own operator tile.** Conveyor-to-conveyor fan-in is unrestricted
while exactly one base entry conveyor may exist, so the belt already _is_ `merge()` and the map
forces the player through it.

### Tier 2 — single-cell, single-in/out

- **`scan`** — a machine whose teachable trait is _statefulness_: unlike pure `map`/`filter`, it
  carries an accumulator across emissions, fitting `take`'s `internal` state shape. Open question:
  packets carry a discrete `MaterialId`, not a number, so the accumulator needs a game-native framing
  (e.g. selectable "accumulator recipes" mirroring `map`'s `RECIPES`, like a streak counter upgrading
  every Nth match) — resolve in that stage's own plan-mode session.

### Tier 3 — multi-input, single-cell

Port count is content, not structure (`MACHINE_DEFS.<kind>.inputs`, read through
`machineInputCount`), so a new join is a def plus a handler.

- **`forkJoin` (last of the joins)** — waits for every input to complete, then emits one combined
  value and completes: one Steel per subscription, economically dead as a production machine. Its
  prerequisite has landed — completion is now a real latched flag plus an `observableCompleted`
  event (`ObservableEntity.completed`, `stepObservable`) — but that signal is published by
  identity through a `Subject`, not down the pipe, so `forkJoin` still needs a way to read the
  completion of the streams _wired into its own ports_. That, and the Subscriber's `complete`
  column, are the same unbuilt piece, so `forkJoin` should land with Subscriber Phase 2.

### Tier 5 — higher-order flattening (deliberately not scoped)

**`switchMap`/`mergeMap`/`concatMap`/`exhaustMap`** originate a new inner Observable per input value
rather than transforming a passing packet. Open questions:

- Does the inner machine occupy one of the outer machine's cells, or dock alongside it?
- How does it interact with `machinePorts`' 1-in/1-out validation?
- Does it need multi-cell sprite/thumbnail handling (today's pipeline bakes one texture per machine
  kind at a fixed `CELL_SIZE`)?
- Does `switchMap`'s "cancel the in-progress inner work" need a new `PacketDiscarded` event?

Needs a dedicated design pass. Shares its core unknown — can an entity be larger than 1×1 — with
Subscriber Phase 2 below; solve that generically once, for both.

## Other planned features

**Subscriber redesign, Phase 2 — success/error/complete columns + a draggable function palette.**

- Extend the endpoint from one sell-everything block into up to 3 independently colored columns, each
  hosting one dragged-in operator-like function via a new cog/ellipsis-triggered floating palette.
- No drag-and-drop-a-widget interaction exists yet (the closest precedent, painting pipes in
  `pixi-app.ts`'s `bindPointerEvents`, is drag-to-paint) — new plumbing, not reuse.
- Needs real packet classification: nothing distinguishes success/error/complete once a packet reaches
  the base. What routes a packet to each column (upstream `filter` conditions? a failed recipe?
  `take`'s auto-unsubscribe for "complete"?) is unresolved and needs its own design pass first.
  `MarketService` already exists for per-material dispatch; Phase 2 just calls it once routing exists.
- Reopens the "no entity bigger than 1×1" limitation flagged for Tier 5 — solve it once, here.
- The operator-config placement-time modal generalizes `FunctionPickerComponent` from
  Subscriber-cell-anchored to any-machine-anchored, fed by `traceReachableMaterials`. Natural home for
  `expandedDescription`/`docsUrl` from `MACHINE_DEFS`.

**Subscriber redesign, Phase 3 — movable / multiple instances.** Deferred until Phase 2 is solid.
Likely reuses the existing "reconfigure something already placed" pattern (`redirectConveyor`,
`resizeBaseEdge`) rather than needing new mechanics.

**Onboarding opt-out flag** — a setting to disable coach-marks. Blocked on a settings panel, which
doesn't exist yet. Open: single global toggle? does dismissing every coach-mark implicitly count as
opting out? does it hide the Tutorials log entry point?

**Drag-and-drop tool placement** — drag a toolbar button onto a grid cell to build, alongside
click-to-select-then-place. Needs draggable `ToolButtonComponent`s plus a drop handler in
`GameCanvasComponent`/`PixiGameApp`'s pointer handling. Low priority.

**Terraforming / ecological system** — a hopeful counterweight to the mining-and-selling loop. Not
yet shaped: a new material, a new sink type, a passive meter tied to how the player plays (e.g.
filtering out Slag feeding into it), a separate minigame? Needs a dedicated brainstorm.

## Standing design rules

Constraints that outlive any one feature, kept here so a future stage doesn't relitigate them.

- **No splitters.** `entityPortConflict` rejects `outCount > 1`, so a join can never be fed by one
  Observable branching in two — it takes two distinct Observables, hence two sources.
- **No multicast of materials.** A packet is matter and matter does not copy, so two subscribers can
  never each get their own iron and a `tap()` can never observe a packet and let it stay on the belt.
  A `Subject` therefore carries a **signal**, never a packet — which is also what real codebases use
  one for. See `GLOSSARY.md`'s "Matter and information are different things".
- **Backpressure is never the answer to "this handler can't cope."** A packet that can't be delivered
  backs up the belt only where waiting is the operator's defined semantics (a join awaiting its
  partner); it is never dropped or errored to relieve a handler.
- **Ports are unordered.** Input ports are ordered by an invisible compass sweep, so which physical
  side a packet arrived on must never change an outcome — tuples match as an unordered multiset.
- **One gate → one consequence → one achievement.** No gate may reveal two things at once, which is
  why source reveals ride `production`/`cash` conditions rather than reusing an operator's flag.
- **Codegen prints the tool the player placed.** Generated code shows the exact operator name on the
  tile (`zip(a$, b$)`), never a same-but-differently-spelled equivalent (`zipWith`).
- **The save must not grow without bound.** An endless operator never appends to `sequence`.

## Documentation conventions

`ROADMAP.md` (this file, committed) is the single source of truth for planned game work. Add an entry
when an idea gets enough shape to plan; delete it when it ships.
