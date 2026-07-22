import { describe, expect, it } from 'vitest';
import { fromExcel, oppositeDirection, samePos, toExcel } from './types';

describe('samePos', () => {
  it('is true when both coordinates match', () => {
    expect(samePos({ x: 3, y: 5 }, { x: 3, y: 5 })).toBe(true);
  });

  it('is false when either coordinate differs', () => {
    expect(samePos({ x: 3, y: 5 }, { x: 4, y: 5 })).toBe(false);
    expect(samePos({ x: 3, y: 5 }, { x: 3, y: 6 })).toBe(false);
  });
});

describe('oppositeDirection', () => {
  it('flips north and south', () => {
    expect(oppositeDirection('north')).toBe('south');
    expect(oppositeDirection('south')).toBe('north');
  });

  it('flips east and west', () => {
    expect(oppositeDirection('east')).toBe('west');
    expect(oppositeDirection('west')).toBe('east');
  });
});

describe('toExcel', () => {
  it('converts origin to A1', () => {
    expect(toExcel({ x: 0, y: 0 })).toBe('A1');
  });

  it('converts column 1 row 0 to B1', () => {
    expect(toExcel({ x: 1, y: 0 })).toBe('B1');
  });

  it('converts column 0 row 1 to A2', () => {
    expect(toExcel({ x: 0, y: 1 })).toBe('A2');
  });

  it('converts column 25 to Z1', () => {
    expect(toExcel({ x: 25, y: 0 })).toBe('Z1');
  });

  it('converts column 26 to AA1', () => {
    expect(toExcel({ x: 26, y: 0 })).toBe('AA1');
  });

  it('converts column 51 to AZ1', () => {
    expect(toExcel({ x: 51, y: 0 })).toBe('AZ1');
  });

  it('converts column 52 to BA1', () => {
    expect(toExcel({ x: 52, y: 0 })).toBe('BA1');
  });
});

describe('fromExcel', () => {
  it('parses A1 to origin', () => {
    expect(fromExcel('A1')).toEqual({ x: 0, y: 0 });
  });

  it('parses B1 to column 1 row 0', () => {
    expect(fromExcel('B1')).toEqual({ x: 1, y: 0 });
  });

  it('parses A2 to column 0 row 1', () => {
    expect(fromExcel('A2')).toEqual({ x: 0, y: 1 });
  });

  it('parses Z1 to column 25', () => {
    expect(fromExcel('Z1')).toEqual({ x: 25, y: 0 });
  });

  it('parses AA1 to column 26', () => {
    expect(fromExcel('AA1')).toEqual({ x: 26, y: 0 });
  });

  it('parses AZ1 to column 51', () => {
    expect(fromExcel('AZ1')).toEqual({ x: 51, y: 0 });
  });

  it('parses BA1 to column 52', () => {
    expect(fromExcel('BA1')).toEqual({ x: 52, y: 0 });
  });

  it('throws on lowercase input', () => {
    expect(() => fromExcel('a1')).toThrow(/Invalid Excel coordinate/);
  });

  it('throws on empty string', () => {
    expect(() => fromExcel('')).toThrow(/Invalid Excel coordinate/);
  });

  it('throws on missing row number', () => {
    expect(() => fromExcel('A')).toThrow(/Invalid Excel coordinate/);
  });

  it('round-trips through toExcel', () => {
    const pos = { x: 3, y: 7 };
    expect(fromExcel(toExcel(pos))).toEqual(pos);
  });
});
