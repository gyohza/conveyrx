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

| Term                  | Means                                                                                         | In game                                                                                       |
| --------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **Observable**        | The stream itself — what a creation operator returns, and what you subscribe to.              | The tile you place onto a source. `ObservableEntity`, `state.observables`.                    |
| **Creation operator** | A function that _builds_ an Observable: `of()`, `from()`, `interval()`.                       | The toolbar's "Creation" section. `CreationKind`, `CREATION_KINDS`.                           |
| **Operator**          | A function that transforms a stream inside `.pipe()`: `map()`, `filter()`, `take()`, `zip()`. | The toolbar's "Operators" section. Confusingly still called `MachineEntity` in code.          |
| **Subscriber**        | The consumer at the end of a chain, holding `next` / `error` / `complete` handlers.           | The block at the end of the line, one column per handler. `Subscription`, `SubscriberColumn`. |
| **Subscription**      | The live connection created by `.subscribe()`, torn down by `.unsubscribe()`.                 | The one shared `state.subscribed` switch, and the sub/unsub control.                          |
| **Emission**          | One value delivered by an Observable.                                                         | One **packet** leaving an Observable tile.                                                    |
| **Completion**        | An Observable signalling it will emit nothing further.                                        | An Observable that has emitted its full count and gone idle.                                  |
| **Error**             | A terminal notification — nothing flows after it, and the subscription is torn down.          | A sell method handed a material it cannot sell. See `subscriptionErrored`.                    |
| **Error handler**     | The `error` callback of an observer — told why a stream died, never able to revive it.        | `AuditService.report()`, installed in the Subscriber's `error` column.                        |
| **Subject**           | Both an Observable and an Observer — something you can publish to and subscribe to.           | A 1×1 tile with no ports, carrying a **signal** and never a packet. `SubjectEntity`.          |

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

`interval`, `take`, and friends aside, RxJS has no notion of where a stream physically
lives, what it costs, or what it is made of. Everything in the next table is ours.

---

## Game terms

| Term          | Means                                                                                                                                                                                                       | In code                                                        |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| **Source**    | A **terrain tile** that yields material. An Observable must be built on one. Not a machine, not an entity — just ground.                                                                                    | `SourceSpec`, `SourceYield`, `state.sources`                   |
| **Packet**    | One unit of cargo moving through the network — a material, a tuple, or the **proceeds** of a sale. The single player-facing word for it — never "item", never "value".                                      | `Packet`, `state.packets`                                      |
| **Proceeds**  | What a sale settles into: a number riding a packet, which has forgotten what it used to be. No recipe consumes it, no filter matches it, no join packs it — `deposit()` is the only thing that accepts one. | `Cash`, `isCash`, `PacketMaterial`                             |
| **Material**  | What a packet is made of: sand, iron, glass, slag, …                                                                                                                                                        | `MaterialId`, `MATERIALS`                                      |
| **Tuple**     | The pair a join packs, riding one packet. It is not a material — nothing sells it until a `map()` recipe turns it into a product.                                                                           | `MaterialTuple`, `isTuple`, `isTupleRecipe`                    |
| **Yield**     | A source's weighted odds of producing each material.                                                                                                                                                        | `SourceYield { material, weight }`                             |
| **Byproduct** | The unwanted material in a multi-yield source — slag. What makes `filter()` worth having.                                                                                                                   | `hasByproduct()`                                               |
| **Pipe**      | A conveyor tile. Named for `.pipe()`, which is what a chain of them represents.                                                                                                                             | `ConveyorEntity`, `state.conveyors`                            |
| **Sink**      | Where proceeds are banked — the tile `deposit()` runs on. Selling happens upstream, inside the pipe. Lives inside the Subscriber's base.                                                                    | `SinkEntity`, `state.sinks`                                    |
| **Base**      | The walled, resizable region the Subscriber occupies.                                                                                                                                                       | `state.base`, `GridRect`                                       |
| **Upkeep**    | Cash drained every tick while subscribed — the cost of a leaked subscription.                                                                                                                               | `SUBSCRIPTION_UPKEEP_PER_TICK`                                 |
| **Expansion** | A gated parcel of new grid, plus the sources on it, folded into the same save.                                                                                                                              | `WorldExpansion`, `state.appliedExpansions`                    |
| **Milestone** | A single onboarding beat: a coach-mark, notice, or achievement.                                                                                                                                             | `MilestoneDef`, `MILESTONES`                                   |
| **Gate**      | The condition that unlocks something — cash, production count, flag, or `any` of those.                                                                                                                     | `GateCondition`, `isGateSatisfied`                             |
| **Join**      | An operator tile fed by two streams instead of one — `zip()` today. Its inputs are ports, one per feeding side, and they are its only arguments: it packs a **tuple** and transforms nothing.               | `machineInputCount`, `machineInputPort`                        |
| **Slot**      | One bought argument of an `of()`. It holds a _place_ in the emission, never a material — the source rolls that at emit time.                                                                                | `slotCosts`, `ofSlotCost`, `buyObservableSlot`                 |
| **Ceiling**   | How many packets one source hands out per subscription. Unsubscribing refills it; nothing refills it while subscribed.                                                                                      | `capacity`/`extracted` on `SourceSpec`, `SOURCE_YIELD_CEILING` |
| **Signal**    | What a Subject carries: the fact that something happened, with no material attached. It rides no belt and cannot be sold — publishers and listeners find each other by the Subject's name.                  | `SubjectEntity.fired`, `completesTo`, `TakeUntilConfig`        |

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

---

## Writing rules

- **Callables read as callables.** Anything that is a function or method shows its parens in the
  UI: `map()`, `of()`, `sellCarbon()`. A tile's sub-label carries its _arguments only_ — never its
  own name again.
- **Never say "mine" for the category.** Say "source". "Mine" is only ever part of a proper name.
- **Never say "item" or "value" for a packet.** Say "packet".
- **Never say a join "makes" anything.** `zip()` packs a tuple; the `map()` behind it makes the
  product. Say "pairs" or "packs", never "combines" or "joins into".
- **Never say "source" for an Observable**, or vice versa. They are a tile and the ground under it.
- **Never say a Subject carries a packet.** It carries a **signal**. Nothing physical travels along
  the dashed wire, which is why it is drawn unlike every conveyor on the board.
- **Never say the Subscriber sells.** The market sells, reached from a `switchMap()` inside the pipe;
  the Subscriber **deposits** what the sale returned. Say "sold" only of the operator that called it.
- **Never say a slot "is" a material.** No creation operator picks what it emits — the source rolls
  every packet against its yield odds as it emits it. Say "not drawn yet", not "chosen" or "set".
- **Prefer the RxJS word when teaching, the game word when directing.** "Your subscription errored"
  teaches; "drag `of()` onto the marked source" directs.
