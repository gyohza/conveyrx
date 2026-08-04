import { describe, expect, it } from 'vitest';
import { AuditService } from './audit';

describe('AuditService.report', () => {
  it('hands back the failure it was given, which is the whole of what handling one buys', () => {
    expect(AuditService.report('sellIron cannot sell a sand packet')).toBe(
      'sellIron cannot sell a sand packet',
    );
  });
});
