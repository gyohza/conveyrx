# ConveyRx glossary

The authoritative terminology for this project. Every identifier, comment, coach-mark, README
sentence, and commit message uses these words with exactly these meanings.

Two vocabularies coexist here, and keeping them apart is the entire point of this file:

- **RxJS terms** are borrowed, not invented. They mean precisely what [rxjs.dev](https://rxjs.dev)
  says they mean, and the game is wrong if it uses them any other way. Teaching them correctly is
  the reason the game exists.
- **Game terms** are ours. They name things the physical world of the game has that RxJS does not
  — terrain, cash, cargo — and they are deliberately _not_ RxJS words, so a player never has to
  guess which vocabulary a word belongs to.

The one rule that governs both: **a word means exactly one thing.** If a game concept and an RxJS
concept want the same word, the RxJS concept wins and the game concept gets renamed.

---

## RxJS terms

Used exactly as RxJS uses them.

| Term                  | Means                                                                                                                          | In game                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| **Observable**        | The stream itself — what a creation operator returns, and what you subscribe to.                                               | The tile you place onto a source. `ObservableEntity`, `state.observables`.                                 |
| **Creation operator** | A function that _builds_ an Observable: `of()`, `from()`, `interval()`.                                                        | The toolbar's "Creation" section. `CreationKind`, `CREATION_KINDS`.                                        |
| **Operator**          | A function that transforms a stream: `map()`, `filter()`, `take()`, `takeUntil()`, `switchMap()`, `zip()`, `combineLatest()`.  | The toolbar's "Operators" section. Confusingly still called `MachineEntity` in code.                       |
| **Pipeable**          | An operator that goes _inside_ `.pipe()`. `zip()` and `combineLatest()` do not — they are standalone functions taking streams. | Everything but a join. `pipeableOperators()` in the codegen, which routes joins down a separate path.      |
| **Observer**          | The bundle of `next` / `error` / `complete` callbacks handed to `.subscribe()`.                                                | Whatever the player installed across the Subscriber's columns. `observerArg()`, `SubscriberFunctions`.     |
| **Notification**      | One thing an Observable tells an Observer: a `next` value, an `error`, or a `complete`. At most one of the latter two, ever.   | One column each, revealed by dragging the Subscriber's wall open. `SubscriberColumn`.                      |
| **Subscriber**        | The consumer at the end of a chain, holding `next` / `error` / `complete` handlers.                                            | The block at the end of the line, one column per handler. `Subscription`, `SubscriberColumn`.              |
| **Subscription**      | The live connection created by `.subscribe()`, torn down by `.unsubscribe()`.                                                  | The one shared `state.subscribed` switch, and the sub/unsub control.                                       |
| **Emission**          | One value delivered by an Observable.                                                                                          | One **packet** leaving an Observable tile.                                                                 |
| **Cold**              | An Observable that starts its work per subscriber, so every subscription runs it again from the top.                           | Every stream here. Unsubscribing rewinds each Observable and refills every source. `resetSequence()`.      |
| **Completion**        | An Observable signalling it will emit nothing further.                                                                         | An Observable that has emitted its full count and gone idle.                                               |
| **Error**             | A terminal notification — nothing flows after it, and the subscription is torn down.                                           | A sell method handed a material it cannot sell. See `subscriptionErrored`.                                 |
| **Error handler**     | The `error` callback of an observer — told why a stream died, never able to revive it.                                         | `AuditService.report()`, installed in the Subscriber's `error` column.                                     |
| **Teardown**          | The cleanup a subscription runs when it ends, however it ends — unsubscribe, completion, or error alike.                       | Every packet in flight is discarded, every Observable rewinds, every source refills. `unsubscribeAll()`.   |
| **Inner Observable**  | A stream returned by a callback rather than subscribed to directly — what a flattening operator subscribes to on your behalf.  | The sale a `MarketService` sell method returns inside `switchMap()`. `quoteSale()`, `PendingSale`.         |
| **Predicate**         | The boolean-returning callback `filter()` tests each value with.                                                               | The allow-list picked from `filter()`'s arg picker. `FilterConfig.allow`.                                  |
| **Multicast**         | One execution of an Observable shared across many subscribers, each receiving the same values.                                 | Not modeled for packets — see below. A Subject's **signal** is the only thing here that reaches many ears. |
| **Subject**           | Both an Observable and an Observer — something you can publish to and subscribe to.                                            | A 1×1 tile with no ports, carrying a **signal** rather than a packet. `SubjectEntity`.                     |

### Matter and information are different things

Up until it is sold, a packet carries **matter**: unduplicatable, and the reason multicast is not in
this game. Two subscribers cannot each get their own iron, a `tap()` cannot observe a packet and let
it stay on the belt, and a Subject cannot relay one without either printing money or being a worse
conveyor.

Selling is where that stops. A sale settles into **proceeds** — a number, not a thing — and the same
packet rides on carrying it to the Subscriber. That is the one point in the game where a stream
visibly changes what it is a stream _of_, which is `Observable<T>` changing its `T`.

So a Subject here carries a **signal** rather than a packet — information, which duplicates freely
and honestly, and which is what real codebases overwhelmingly use a Subject for anyway (`destroy$`,
notifiers, event buses). That is the one deliberate departure from RxJS in this glossary, taken so
the rest of the vocabulary stays true: **multicast of materials is not modeled, and never will be.**

### Things RxJS does _not_ have

RxJS has no notion of where a stream physically lives, what it costs, or what it is made of.
Everything in the tables below is ours.

The sharpest of those is **backpressure**. RxJS has no backpressure protocol at all — a fast producer
simply overwhelms a slow consumer, and the buffer that absorbs it is invisible until it is a problem.
Here it is the most visible thing on the board: a conveyor cell holds one packet, a machine's input
port holds one packet, and a stalled consumer backs the jam up the belt until the Observable itself
stops producing.

---

## Game terms

### Ground and cargo

| Term          | Means                                                                                                                                                                                                       | In code                                                        |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| **Source**    | A **terrain tile** that yields material. An Observable must be built on one. Not a machine, not an entity — just ground.                                                                                    | `SourceSpec`, `SourceYield`, `state.sources`                   |
| **Yield**     | A source's weighted odds of producing each material.                                                                                                                                                        | `SourceYield { material, weight }`                             |
| **Byproduct** | The unwanted material in a multi-yield source — slag. What makes `filter()` worth having.                                                                                                                   | A `SourceSpec` with more than one entry in `yields`            |
| **Ceiling**   | How many packets one **source** hands out per subscription. Unsubscribing refills it; nothing refills it while subscribed.                                                                                  | `capacity`/`extracted` on `SourceSpec`, `SOURCE_YIELD_CEILING` |
| **Cap**       | How many packets one **Observable** emits before completing: `of`'s bought slots, `from`'s fixed six, and nothing at all for `interval`.                                                                    | `observableCap()`, `CreationKindDef.sequenceLength`            |
| **Packet**    | One unit of cargo moving through the network — a material, a tuple, or the **proceeds** of a sale. The one player-facing word for it; "item" and "value" were retired.                                      | `Packet`, `state.packets`                                      |
| **Material**  | What a packet is made of: sand, iron, glass, slag, …                                                                                                                                                        | `MaterialId`, `MATERIALS`                                      |
| **Tuple**     | The pair a join packs, riding one packet. It is not a material — nothing sells it until a `map()` recipe turns it into a product.                                                                           | `MaterialTuple`, `isTuple`, `isTupleRecipe`                    |
| **Proceeds**  | What a sale settles into: a number riding a packet, which has forgotten what it used to be. No recipe consumes it, no filter matches it, no join packs it — `deposit()` is the only thing that accepts one. | `Cash`, `isCash`, `PacketMaterial`                             |
| **Recipe**    | The transformation `map()` is configured with, named for what it makes: `makeGlass`, `makeSteel`. Bought once, with the tile.                                                                               | `RecipeDef`, `RECIPES`, `MapConfig`                            |
| **Product**   | What a recipe yields. A source can never yield one — every product in the game exists because some `map()` made it.                                                                                         | `RecipeDef.to`                                                 |

### The line

| Term             | Means                                                                                                                                                                                      | In code                                                 |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| **Pipe**         | A conveyor tile. Named for `.pipe()`, which is what a chain of them represents.                                                                                                            | `ConveyorEntity`, `state.conveyors`                     |
| **Port**         | The doorway on a tile's side that packets queue at. Every machine and Observable port holds exactly one, which is where backpressure comes from; only the sink buffers more.               | `Port`, `createPort()`, `machineInputCount()`           |
| **Backpressure** | A full downstream refusing delivery, and the stall propagating upstream until the Observable itself stops.                                                                                 | `tryPushToPort()`, `portHasRoom()`, `tryDeliverTo()`    |
| **Join**         | An operator tile fed by two streams instead of one — `zip()` and `combineLatest()`. Their inputs are ports, one per feeding side, and they are their only arguments: nothing to configure. | `isJoinKind()`, `machineInputPort`, `JoinMachineEntity` |
| **Base**         | The walled, resizable region the Subscriber occupies.                                                                                                                                      | `state.base`, `GridRect`                                |
| **Sink**         | Where proceeds are banked — the tile `deposit()` runs on. Selling happens upstream, inside the pipe. Lives inside the Subscriber's base.                                                   | `SinkEntity`, `state.sinks`                             |
| **Channel**      | A Subject, addressed by name rather than by adjacency: `a$`, `b$`, …. Naming one is the entire cost of a Subject.                                                                          | `SubjectEntity.name`, `nextSubjectName()`               |
| **Signal**       | What a Subject carries: the fact that something happened, with no material attached. It rides no belt and cannot be sold — publishers and listeners find each other by the Subject's name. | `SubjectEntity.fired`, `completesTo`, `TakeUntilConfig` |
| **Rig**          | The whole built thing, informally — Observables, belts, operators and Subscriber together. Flavour rather than a modeled entity; the game has no `Rig`.                                    | —                                                       |

### Money and time

| Term            | Means                                                                                                                                                                                   | In code                                         |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| **Tick**        | The simulation's unit of time, and the unit every rate, period and settle time is quoted in. Real milliseconds only appear in generated code, because RxJS operators take milliseconds. | `TICK_MS`, `SimState.tick`, `ticksToMs()`       |
| **Market**      | The counterparty you sell _to_. Reachable only from inside a pipe, through a `switchMap()` — it prices goods and banks nothing.                                                         | `quoteSale()`, `SELL_METHOD_NAMES`              |
| **Sell method** | One market call, written for exactly one material: `sellGlass()`, `sellSlag()`. Handed anything else, it throws.                                                                        | `SellMethodName`, `sellMethodName()`            |
| **Sale**        | A request, not an assignment — it settles after a delay proportional to what the goods fetch, and can be cancelled in flight.                                                           | `PendingSale`, `SaleQuote`, `saleSettleTicks()` |
| **Treasury**    | Your own books, as opposed to the market. It takes proceeds and puts them in an account, and is the only thing in the game with a side effect on the economy.                           | `TreasuryService.deposit`                       |
| **Audit**       | The failure side of the treasury: the treasury books what a stream earned, the audit books why one died.                                                                                | `AuditService.report`                           |
| **Cash**        | Spending money — what a cash sink banks and what everything is priced in.                                                                                                               | `Economy.cash`, `START_CASH`, `CASH_FLOOR`      |
| **Research**    | The second account a sink can bank into. Designed and wired through `deposit()`, but no research sink is placeable yet.                                                                 | `Economy.research`, `SinkType`                  |
| **Upkeep**      | Cash drained every tick while subscribed — the cost of a leaked subscription.                                                                                                           | `SUBSCRIPTION_UPKEEP_PER_TICK`                  |

### Building and configuring

| Term           | Means                                                                                                                                                                        | In code                                                       |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| **Tool**       | One thing the toolbar can hand you — a creation operator, an operator, or a Subject. Selecting one arms the next click; Cursor disarms it.                                   | `ToolId`, `BuildKind`, `buildRequestFor()`                    |
| **Ghost**      | The translucent preview of what a click would build, painted under the cursor while a tool is armed.                                                                         | `omnidirectionalGhost`, the renderer's `ghost` sprite         |
| **Arg picker** | The little menu that opens beside a placed tile to choose its argument — a recipe, an allow-list, a count, a Subject, a sell method, a period. Never a header or status bar. | `MachineArgPickerComponent`, `ObservableArgPickerComponent`   |
| **Slot**       | One bought argument of an `of()`. It holds a _place_ in the emission, never a material — the source rolls that at emit time.                                                 | `slotCosts`, `ofSlotCost()`, `buyObservableSlot()`            |
| **Period**     | `interval()`'s own argument: how many ticks between emissions. Priced inversely, so the fastest is never simply the best.                                                    | `periodTicks`, `availablePeriodTicks`, `intervalPeriodCost()` |

### Progression and panels

| Term            | Means                                                                                                                                             | In code                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| **Expansion**   | A gated parcel of new grid, plus the sources on it, folded into the same save.                                                                    | `WorldExpansion`, `state.appliedExpansions` |
| **Gate**        | The condition that unlocks something — cash, production count, flag, or `any` of those.                                                           | `GateCondition`, `isGateSatisfied()`        |
| **Flag**        | A monotonic "has this ever happened" switch, so a gate survives the thing that opened it being erased.                                            | `GateFlags`                                 |
| **Milestone**   | A single onboarding beat, at one of three intensities: a blocking `walkthrough` step, a non-blocking `notice`, or an `achievement`.               | `MilestoneDef`, `MILESTONES`, `intensity`   |
| **Coach mark**  | The tooltip a walkthrough milestone anchors to a tile or a control, usually with a spotlight darkening everything else.                           | `CoachMarkComponent`, `spotlight`           |
| **Code panel**  | The sidebar transcribing the board into live RxJS — declarations, the `.pipe()`, the `.subscribe()`, and why the last subscription ended.         | `RxLogService`, `RxSidebarComponent`        |
| **Recipe book** | The modal drawing the whole material graph, including the parts not built yet.                                                                    | `RecipesModalComponent`, `recipe-graph.ts`  |
| **Planned**     | Designed in ROADMAP, drawn in the recipe book, and deliberately unreachable by the simulation — kept apart so nothing can accidentally build one. | `PlannedRecipeDef`, `PlannedSourceDef`      |

### Named sources

Individual sources have flavour names. **"Mine" is one of those names, not the category** — a dune
is not a mine, and calling the category "mine" was the confusion this glossary exists to end. The
names, positions and yields all live in `sim/content/sources.ts`; the starting map and every
expansion build their `SourceSpec`s from it.

| Name        | Yields              | Arrives with                 |
| ----------- | ------------------- | ---------------------------- |
| Sand Dune   | Sand                | The starting map             |
| Iron Ridge  | Iron 80% / Slag 20% | The `iron-ridge` expansion   |
| Coal Seam   | Carbon              | The `coal-seam` expansion    |
| Copper Mine | Copper              | The `copper-flats` expansion |

---

## Collisions, and how they were resolved

**"Source" meant two things.** RxJS docs occasionally call `of`/`from` "source operators", and the
codebase had taken `source` for the placed `of()`/`from()` tile — while _also_ calling the terrain
under it a "mine". So the tile and the ground it stood on had unrelated names, and neither matched
what a player would say.

Resolved in favour of the physical world, because that is the half the player looks at:

| Concept                       | Was          | Now                |
| ----------------------------- | ------------ | ------------------ |
| The terrain tile              | `mine`       | **`source`**       |
| The placed `of()`/`from()`    | `source`     | **`observable`**   |
| The set of creation functions | `SourceKind` | **`CreationKind`** |

`of()` is therefore described as "a creation operator that builds an Observable", never as "a
source operator" — that phrasing is technically defensible in RxJS but unusable here, since
"source" now names the ground.

**"Operator" is still overloaded.** In RxJS, `of()` is a creation operator and `map()` is a
pipeable operator; the game's toolbar splits them into "Creation" and "Operators" sections, which
is accurate but not obviously so. The code calls the second group `MachineEntity`, which is a game
word for an RxJS thing — a genuine inconsistency, left alone for now because renaming it would
collide with "operator" being the player's word for _any_ placed tile.

**"Slot" means three things in code, and one thing to a player.** `of()` has bought argument slots,
a conveyor cell has a `slot` holding its one packet, and the Subscriber has column/row slots you
click to install a function. Only the first is the glossary's **slot**; the other two are internal
field names that never surface in the UI, and prose that says "slot" without qualification means an
`of()` argument.

**"Capacity" likewise.** A port's capacity is how many packets it may hold, a source's is how many
it may still hand out this subscription, and a Subscriber column's is how many functions fit in it.
They share a word because they are all "how many fit", and they are never interchangeable — which
is why the source-side one is called the **ceiling** everywhere a player can see it.

---

## Where the words collapse into each other

Every distinction above survives or dies in prose. A handful of them collapse easily, and each
collapse costs something specific.

**Source and Observable.** The ground, and the tile standing on it. Trade the two and "place an
Observable onto a source" — the central gesture of the game — stops parsing. "Mine" is the same
confusion approached from the other side: it belongs to a proper name (Copper Mine), not to the
category of terrain.

**Packet.** One word for the thing on the belt, precisely because what it carries changes — a
material, a tuple, the proceeds of a sale — while the thing carrying it does not. "Item" and "value"
each quietly assert which of those it is.

**Market and treasury.** The market is who you sell to; the treasury is where the money lands.
Folding them into one "bank" loses the reason the sale sits inside the pipe while the deposit sits
at the end of it — which is the whole shape of "keep your side effects at the edge".

**Selling and depositing.** The sale happens in a `switchMap()` inside the pipe; the Subscriber
banks what came back. Saying the Subscriber sells hides the operator that made the call, and that
operator is the one that can error — which is the lesson the whole error path exists to deliver.

**What a join does.** `zip()` pairs two streams and packs a tuple. The `map()` downstream is what
turns that tuple into a product. "Combines" reads as if the join did the manufacturing, and then the
recipe behind it looks like a redundant extra step rather than the point.

**The two joins are opposites.** `zip()` spends both inputs; `combineLatest()` spends neither,
re-pairing whatever each side delivered last. Calling both "pairs two streams" and stopping there
hides the only thing worth knowing about them — that one is a recipe and the other, used as one,
manufactures steel out of a single carbon forever.

**Ceiling and cap.** The ground runs out, and the stream runs out, and they are different limits with
different fixes: a spent source needs an unsubscribe, a spent `of()` needs another slot bought. One
word for both turns two distinct dead ends into one mysterious stall.

**Signals, not packets.** A Subject carries the fact that something happened. Nothing physical
travels the dashed wire, which is why the wire is drawn unlike every conveyor on the board, and why
a Subject may have many listeners where a conveyor may not.

**A slot has not been drawn yet.** It holds a place in an emission, not a material: no creation
operator picks what it emits, because the source rolls each packet against its yield odds at the
moment it emits. "Chosen" or "set" implies a decision that nothing in the simulation ever makes.

**Callables read as callables.** Anything that is a function or a method shows its parens in the
UI: `map()`, `of()`, `sellCarbon()`. A tile's sub-label carries its arguments alone — repeating the
name printed directly above it spends the one line a player reads at a glance.

**RxJS words teach; game words direct.** "Your subscription errored" is a lesson. "Drag `of()` onto
the marked source" is an instruction. Mixed together, lessons start sounding like chores and chores
like lessons.
