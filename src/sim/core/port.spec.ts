import { describe, expect, it } from 'vitest';
import {
  createPort,
  peekPort,
  portHasRoom,
  singleInput,
  singleOutput,
  tryPushToPort,
  tryTakeFromPort,
} from './port';

describe('port', () => {
  describe('tryPushToPort', () => {
    it('accepts a packet when the queue has spare capacity', () => {
      const port = createPort(2);

      expect(tryPushToPort(port, 1)).toBe(true);
      expect(port.queue).toEqual([1]);
    });

    it('rejects a packet once the queue is at capacity, modelling a stalled/backpressured port', () => {
      const port = createPort(1);
      tryPushToPort(port, 1);

      expect(tryPushToPort(port, 2)).toBe(false);
      expect(port.queue).toEqual([1]);
    });
  });

  describe('tryTakeFromPort', () => {
    it('removes and returns the oldest queued packet (FIFO)', () => {
      const port = createPort(2);
      tryPushToPort(port, 1);
      tryPushToPort(port, 2);

      expect(tryTakeFromPort(port)).toBe(1);
      expect(port.queue).toEqual([2]);
    });

    it('returns undefined when the port is empty', () => {
      const port = createPort(1);

      expect(tryTakeFromPort(port)).toBeUndefined();
    });
  });

  describe('peekPort', () => {
    it('returns the oldest queued packet without removing it', () => {
      const port = createPort(2);
      tryPushToPort(port, 1);

      expect(peekPort(port)).toBe(1);
      expect(port.queue).toEqual([1]);
    });

    it('returns undefined when the port is empty', () => {
      const port = createPort(1);

      expect(peekPort(port)).toBeUndefined();
    });
  });

  describe('portHasRoom', () => {
    it('is true while the queue is below capacity', () => {
      const port = createPort(2);
      tryPushToPort(port, 1);

      expect(portHasRoom(port)).toBe(true);
    });

    it('is false once the queue is at capacity', () => {
      const port = createPort(1);
      tryPushToPort(port, 1);

      expect(portHasRoom(port)).toBe(false);
    });
  });

  describe('singleInput / singleOutput', () => {
    it('returns the only port in a single-element array', () => {
      const port = createPort(1);

      expect(singleInput([port])).toBe(port);
      expect(singleOutput([port])).toBe(port);
    });

    it('throws when a machine has 0 ports', () => {
      expect(() => singleInput([])).toThrow();
      expect(() => singleOutput([])).toThrow();
    });

    it('throws when a machine has 2+ ports', () => {
      const ports = [createPort(1), createPort(1)];

      expect(() => singleInput(ports)).toThrow();
      expect(() => singleOutput(ports)).toThrow();
    });
  });
});
