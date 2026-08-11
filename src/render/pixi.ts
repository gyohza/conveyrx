/**
 * The render layer's only door onto pixi, reached through `@pixi-lib/*` — a tsconfig path onto
 * pixi's own `lib/` rather than its public barrel.
 *
 * The barrel statically re-exports `WebGLRenderer`, `WebGPURenderer` and `CanvasRenderer`, so all
 * three land in the initial chunk even though `autoDetectRenderer` picks one at runtime behind a
 * dynamic import. Naming the modules directly leaves that split intact: the browser fetches the
 * backend it can actually use and nothing else, and the accessibility, filter, bitmap-font and
 * spritesheet subsystems the barrel also pulls in never enter the graph at all. Between them that
 * is roughly 240 kB of the initial bundle.
 *
 * The cost is that these are pixi's internals, not its API — an upgrade that moves a file fails the
 * build here rather than anywhere else, which is why every import lives in this one file and
 * `no-restricted-imports` keeps it that way.
 *
 * Each side-effect import registers one subsystem's extensions, the job pixi's barrel does by
 * importing all of them.
 */
import '@pixi-lib/rendering/init';
import '@pixi-lib/app/init';
import '@pixi-lib/events/init';
import '@pixi-lib/scene/graphics/init';
import '@pixi-lib/scene/text/init';

export { Application } from '@pixi-lib/app/Application';
export { Container } from '@pixi-lib/scene/container/Container';
export { Graphics } from '@pixi-lib/scene/graphics/shared/Graphics';
export { Sprite } from '@pixi-lib/scene/sprite/Sprite';
export { Text } from '@pixi-lib/scene/text/Text';
export { Texture } from '@pixi-lib/rendering/renderers/shared/texture/Texture';

export type { Renderer } from '@pixi-lib/rendering/renderers/types';
export type { FederatedPointerEvent } from '@pixi-lib/events/FederatedPointerEvent';
