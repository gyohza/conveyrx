import { describe, expect, it } from 'vitest';
import { Application, Container, Graphics, Sprite, Text, Texture } from './pixi';

describe('the pixi facade', () => {
  it('exports the classes the render layer builds scenes from', () => {
    expect(new Container()).toBeInstanceOf(Container);
    expect(new Graphics()).toBeInstanceOf(Graphics);
    expect(new Sprite()).toBeInstanceOf(Sprite);
    expect(new Text()).toBeInstanceOf(Text);
    expect(Application).toBeTypeOf('function');
    expect(Texture.WHITE).toBeDefined();
  });

  it('registers the graphics pipeline the tile sprites are drawn with', () => {
    const graphics = new Graphics().rect(0, 0, 10, 10).fill({ color: 0xffffff });
    expect(graphics.context.instructions).toHaveLength(1);
  });

  it('mixes the event target into Container, so tiles can take pointer input', () => {
    const container = new Container();
    container.eventMode = 'static';
    expect(container.isInteractive()).toBe(true);
  });
});
