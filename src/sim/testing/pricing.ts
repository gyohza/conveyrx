import { MATERIALS, type MaterialId } from '../content/materials';

/**
 * What a recipe earns per packet, stated independently of the production formula so a spec
 * asserting it is guarding the rule rather than restating the implementation.
 */
export function gainPerPacket(inputs: readonly MaterialId[], output: MaterialId): number {
  return (
    MATERIALS[output].sellPrice -
    inputs.reduce((total, input) => total + MATERIALS[input].sellPrice, 0)
  );
}
