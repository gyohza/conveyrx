import type { MaterialId } from '../content/materials';
import type { PacketId } from './types';

/**
 * What `zip` packs one packet from each of its inputs into. It rides the pipe as a single packet,
 * but it is not a material: nothing sells it and no source yields it, so it stays a tuple until a
 * `map` recipe destructures it into a product.
 */
export type MaterialTuple = readonly MaterialId[];

export type PacketMaterial = MaterialId | MaterialTuple;

export interface Packet {
  id: PacketId;
  material: PacketMaterial;
  bornTick: number;
}

export function isTuple(material: PacketMaterial): material is MaterialTuple {
  return Array.isArray(material);
}

/**
 * How a packet's contents read in an error the player sees. A tuple keeps its brackets, so
 * "cannot sell a [iron, carbon] packet" says plainly that nothing ever turned the pair into a
 * product.
 */
export function materialText(material: PacketMaterial): string {
  return isTuple(material) ? `[${material.join(', ')}]` : material;
}
