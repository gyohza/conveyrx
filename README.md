# ConveyRx

[![Release](https://github.com/gyohza/conveyrx/actions/workflows/release.yml/badge.svg)](https://github.com/gyohza/conveyrx/actions/workflows/release.yml)
[![Version](https://img.shields.io/github/package-json/v/gyohza/conveyrx)](https://github.com/gyohza/conveyrx/releases)
[![Play](https://img.shields.io/badge/play-rx.gyohza.dev-38bdf8)](https://rx.gyohza.dev)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)
[![Package Manager](https://img.shields.io/badge/package%20manager-yarn-2c8ebb)](https://yarnpkg.com)
[![Angular](https://img.shields.io/github/package-json/dependency-version/gyohza/conveyrx/@angular/core)](https://angular.dev)
[![RxJS](https://img.shields.io/github/package-json/dependency-version/gyohza/conveyrx/rxjs)](https://rxjs.dev)
[![PixiJS](https://img.shields.io/github/package-json/dependency-version/gyohza/conveyrx/pixi.js)](https://pixijs.com)

A browser game about running an automated mineral-extraction rig on a carbon-rich asteroid, that teaches
[RxJS](https://rxjs.dev) by turning its operators into buildable machines. You build **Observables**
(`of()`, `from()`, `interval()`) onto **sources** — the terrain tiles that yield material — then lay conveyors and
operator-machines to wire them to a **Subscriber** (sell block); packets (events) flow through the network
exactly the way values flow through an Observable pipeline — including backpressure (a literal clogged belt
when a downstream machine can't keep up) and subscription lifecycle (nothing is extracted, and nothing costs
anything, until you `.subscribe()`).

Terminology is deliberate and load-bearing here — see [GLOSSARY.md](./GLOSSARY.md) for which words are
canonical RxJS and which are the game's own.

Rendering is [PixiJS](https://pixijs.com) (procedurally-drawn sprites, no external art tools); application UI
(top bar, build toolbar, welcome/help dialog) is Angular. The two are kept strictly decoupled from the simulation
core — see [Project structure](#project-structure).

This repository implements **Stage 1**: a buildable map that starts with 1 source and grows, 11 materials in
a dependency graph, 7 operator types (`map`, `filter`, `take`, `takeUntil`, `switchMap`, `zip`, `combineLatest`), 3 creation
operators (`of`, `from`, `interval`), Subjects that carry signals rather than packets, a placed Subscriber,
drag-to-place conveyors, a cost economy, and milestone-driven onboarding — enough to prove the tick
engine, the editing/backpressure model, the Pixi rendering pipeline, and the Angular integration all work
end-to-end before more RxJS operators are layered on. See [ROADMAP.md](./ROADMAP.md) for the full operator
progression and material graph design.

## Running the project

```bash
yarn install
yarn start      # dev server at http://localhost:4200
```

```mermaid
flowchart TD
    A["yarn install"] --> B["yarn test<br/>(TDD — should stay green)"]
    B --> C["yarn start<br/>ng serve"]
    C --> D["open http://localhost:4200"]
    D --> E{"Verifying a change?"}
    E -->|"before opening a PR"| F["yarn lint"]
    F --> G["yarn build"]
    E -->|"just playing"| H["watch packets flow, cash tick up"]
```

Other scripts (see `package.json`): `yarn test:ci` (non-watch, with coverage — what CI/agents should run),
`yarn lint`, `yarn build`. Package manager is **yarn only**; a `preinstall` guard blocks `npm`/`pnpm`.

## How the game works (player's perspective)

The map opens on one **source** tile (Sand Dune) and a **Subscriber** block the player places. Nothing happens
until _you_ build an Observable on that source, wire it to the Subscriber, and subscribe: pick a tool from the
toolbar (or press its shortcut letter, shown on the button), click/drag to build, then plug in the Subscriber
to switch it on. **Cursor** (or `Esc`) drops you back to a plain pointer — click a placed block to select it,
then `Delete`/`Backspace` erases it, same refund as the Erase tool.

```mermaid
flowchart LR
    S(["of() observable<br/>on the Sand Dune source<br/>⏻ .subscribe()"]) -- "conveyor ($1)" --> M["map machine<br/>Sand → Glass ($80)"]
    M -- "conveyor ($1)" --> W["switchMap operator<br/>marketService.sellGlass() ($25)"]
    W -- "conveyor ($1)" --> K(["Subscriber<br/>TreasuryService.deposit()"])
    K --> Cash["Cash"]
    Cash -. "funds more building" .-> S
```

Nine RxJS lessons are baked into the core loop:

- **Backpressure**: every conveyor cell holds at most one packet, and a machine won't accept a new packet until
  it has produced its output — so if anything downstream is slow, unbuilt, or full, the jam propagates backward
  and the Observable stops producing until room opens up.
- **Subscription lifecycle**: an `of()` Observable emits a small _fixed_ batch of packets, then **completes** —
  it just sits there, still subscribed, still costing a tiny upkeep, producing nothing. That's a real memory leak:
  forgetting to unsubscribe from a finished/idle Observable still costs you. Unsubscribing and subscribing again
  is what actually restarts it, exactly like calling `.subscribe()` a second time on a cold Observable.
- **Streams that never complete**: `interval()` is the counterexample to `of()` — it emits on a period you pay
  for and has no last packet, so nothing ever tears it down on its own. `take(n)`, `takeUntil()`, or your own
  `.unsubscribe()` are the only exits, which is what makes the upkeep drain a choice rather than an accident.
- **Inner streams, and what overlap costs**: nothing earns until a `switchMap` is in the pipe — it is the only
  way to reach the market, and the sell method it calls returns a stream of its own: a sale that takes ticks to
  settle before it emits what the goods fetched. `switchMap` subscribes to the newest sale and unsubscribes
  from the one before it, so a packet arriving mid-sale cancels that sale and its value is gone. Feed it slower
  than a sale settles and it behaves exactly like `concatMap` or `mergeMap` would — the three differ _only_ in
  what they do about overlap, which is the whole lesson.
- **Errors are terminal**: a sell method is written for one material and throws on anything else. The throw
  happens inside the pipe, in the `switchMap` that called the market, and the `error` notification goes
  straight past everything downstream to the Subscriber — tearing the whole subscription down and stopping the
  line, the same thing RxJS does, and the reason `filter()` matters before the packet ever arrives.
- **Handling an error is not saving it**: drag a Subscriber wall open to reveal its `error` column and install
  `AuditService.report()` there, and the stream still dies — it just tells you why instead of going quiet. The
  three outcomes are the lesson: nothing installed is terminal _and_ opaque, a handler is terminal but
  diagnosable, and only catching it upstream keeps the subscription alive.
- **Filtering**: once a multi-yield source introduces mixed output, `filter` drops unwanted materials —
  teaching that a downstream subscriber only sees what passes the allow-list.
- **Shutting a stream down from elsewhere**: a **Subject** is a tile with no ports and no belts — it carries a
  _signal_, not a packet, and publishers and listeners find it by name rather than by adjacency, exactly the way
  `destroy$` is found across a codebase. Wire a finite `of()`'s completion into one, put `takeUntil()` on an
  endless `interval()` branch, and the rig shuts itself down when the finite feed runs dry instead of bleeding
  upkeep until you remember to unsubscribe.
- **Joining two streams**: `zip()` takes one packet from each of its two inputs and emits them as a pair, so a
  second source (Coal Seam) is what makes it worth owning. It waits — a partner that never arrives backs the
  belt up behind it — and it pairs by arrival order without ever looking at what it is pairing, which is why
  `filter()` upstream stops being optional: hand `zip()` a pair its recipe can't use and the subscription dies.

`map` is deliberately _not_ an arbitrary math operator — it transforms a material using a recipe chosen at
build time (Sand → Glass or Sand → Silicon). A first playthrough is normally: lay a conveyor from your
Observable to the Subscriber, drop a `switchMap` on it and point it at `sellSand()`, install
`TreasuryService.deposit()` in the Subscriber's `next` column, and subscribe to get cash flowing — then place
`map` once you can afford it and re-point the `switchMap` to sell the refined material instead. `zip` works the
same way — Iron + Carbon → Steel, both spent.
Later stages introduce more operators (`scan`, `mergeMap`, `concatMap`, …), each mirroring the real operator's
semantics — see [ROADMAP.md](./ROADMAP.md) for the full progression.

## Project structure (developer's perspective)

The codebase is split into three layers with a strict, one-directional dependency rule: the simulation core never
imports from rendering or the app layer, and rendering never imports from the app layer.

```mermaid
flowchart TD
    subgraph sim["src/sim/ — pure TypeScript, framework-agnostic, deterministic"]
        core["core/<br/>grid, delivery (backpressure),<br/>conveyor/observable/sink/subject, subscription (⏻/leak upkeep),<br/>editing (place/erase), eval-order, tick(), state"]
        handlers["handlers/<br/>per-machine-kind strategy<br/>(registry.ts, map.ts, filter.ts, take.ts,<br/>take-until.ts, switch-map.ts, zip.ts, combine-latest.ts)"]
        content["content/<br/>materials.ts (11 materials), recipes.ts,<br/>creation-kinds.ts, stage1-layout.ts, machine-defs.ts,<br/>market.ts (sells), treasury.ts (banks), audit.ts (reports), economy.ts"]
        core --> handlers
        content --> core
    end

    subgraph render["src/render/ — PixiJS, no Angular"]
        sprites["sprites/<br/>shapes, baked textures"]
        sync["sync/world-renderer.ts<br/>SimEvent → tweened sprites,<br/>build/erase ghost preview"]
        pixiapp["pixi-app.ts<br/>Application bootstrap,<br/>layout, pointer input"]
        sprites --> sync
        sync --> pixiapp
    end

    subgraph app["src/app/ — Angular UI"]
        services["core/services/<br/>SimEngineService, SimClockService,<br/>BuildToolService, UiStateService,<br/>OnboardingService, PixiAppFactory,<br/>TileThumbnailService"]
        features["features/<br/>game-canvas/, toolbar/, hud/ (top bar),<br/>help/, onboarding/ (coach-marks, tutorials)"]
        services --> features
    end

    sim -->|"tick() / SimEvent / place() / erase()"| render
    sim -->|"tick() / SimEvent / place() / erase()"| app
    render -->|"PixiGameApp"| app
```

This boundary is enforced by an ESLint rule (`eslint.config.js`), not just convention: `sim/` is blocked from
importing `render/`, `app/`, `pixi.js`, or live RxJS timers (`interval`, `timer`) — the simulation must stay a
deterministic, fast-forwardable step function, since a future stage will use exactly that property to compute
offline/idle progress. Real time enters the system exactly once, in `SimClockService`, which ticks the engine on
an `interval(150)`.

`SimEngineService` mutates simulation entities in place for performance (important once a save can fast-forward
tens of thousands of ticks), then publishes a fresh top-level object to an Angular signal so change detection
sees it. One consequence: **never hold a `SimState` reference across a `tick()` call** — always re-read
`engine.state()`. `PixiAppFactory` exists purely as an injectable seam so `GameCanvasComponent` can be unit-tested
via Angular's `TestBed` provider overrides instead of mocking WebGL. `OnboardingService` drives milestone-triggered
coach-marks based on actual play progress (Observable placed, first subscription, first sale, etc.).

## Testing

TDD (red-green-refactor) throughout, using [Vitest](https://vitest.dev) via Angular's own test builder:

```bash
yarn test       # watch mode
yarn test:ci    # single run with coverage — thresholds enforced in angular.json
```

Almost everything is covered by real unit tests (1300+ tests, coverage comfortably above the thresholds in
`angular.json`), including the simulation engine (grid, routing, delivery, editing, subscriptions, economy),
handler logic (`map`/`filter`/`take`/`takeUntil`/the joins), the procedural sprite pipeline (texture baking, event-driven scene
updates, tween math) using PixiJS's real `Graphics`/`Container`/`Sprite`/`Text` classes (which run fine
headlessly in jsdom as long as nothing touches an actual GPU context), and Angular component tests via
`TestBed`. The one deliberate exception is `render/pixi-app.ts`: it calls `Application.init()`, which needs
a real WebGL context and can't be meaningfully unit-tested in jsdom — it's verified by running the app in a
real (headless) browser and watching it render instead.

## Releases & deployment

Versioning is fully automated by [semantic-release](https://semantic-release.gitbook.io/) (`release.config.js`),
driven entirely by [Conventional Commits](https://www.conventionalcommits.org) on `main`: `fix` bumps a patch,
`feat` bumps a minor, a `BREAKING CHANGE` footer (or `!` after the type) bumps a major — nothing is ever hand-edited
in `package.json`. Every push to `main` runs `.github/workflows/release.yml`, which lints and tests, then lets
semantic-release decide whether a release is warranted; if so it bumps the version, updates `CHANGELOG.md`, tags
the commit, and publishes a GitHub Release, then builds and deploys to GitHub Pages at
**[rx.gyohza.dev](https://rx.gyohza.dev)**.

The project is intentionally pre-1.0 (`0.x.y`) — semver's own convention for "still unstable, anything may change"
— so no separate `-beta` suffix is used; the in-app footer reads `package.json`'s version directly (via a JSON
import, so it's always in sync with no manual step) and labels any `0.x` version "beta" automatically.

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) for the human-contributor workflow, and [AGENTS.md](./AGENTS.md) for the
Angular/TypeScript/testing/commit conventions this repo follows.

## Additional resources

- [GLOSSARY.md](./GLOSSARY.md) — canonical terminology, and which half of it is RxJS vs the game
- [ROADMAP.md](./ROADMAP.md) — full operator progression, planned features, and material
  graph design
- [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli)
- [PixiJS v8 docs](https://pixijs.com/8.x/guides)
- [RxJS operator decision tree](https://rxjs.dev/operator-decision-tree) — the real semantics this game's
  machines are modeled on
