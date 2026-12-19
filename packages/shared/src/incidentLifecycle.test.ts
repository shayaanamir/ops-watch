import { describe, expect, it } from 'vitest';
import { hasTeamRole } from './constants';
import { canTransition, isOpenStatus, nextStatuses } from './incidentLifecycle';

describe('incident lifecycle', () => {
  it('allows forward moves, including skipping steps', () => {
    expect(canTransition('triggered', 'acknowledged')).toBe(true);
    expect(canTransition('triggered', 'resolved')).toBe(true);
    expect(canTransition('investigating', 'monitoring')).toBe(true);
  });

  it('allows stepping back between working states', () => {
    expect(canTransition('monitoring', 'investigating')).toBe(true);
  });

  it('never returns to triggered', () => {
    expect(canTransition('acknowledged', 'triggered')).toBe(false);
    expect(canTransition('monitoring', 'triggered')).toBe(false);
  });

  it('treats resolved as final', () => {
    expect(nextStatuses('resolved')).toEqual([]);
    expect(isOpenStatus('resolved')).toBe(false);
  });

  it('rejects a move to the same status', () => {
    expect(canTransition('identified', 'identified')).toBe(false);
  });

  it('lists next statuses in lifecycle order', () => {
    expect(nextStatuses('triggered')).toEqual([
      'acknowledged',
      'investigating',
      'identified',
      'monitoring',
      'resolved',
    ]);
  });
});

describe('team roles', () => {
  it('ranks owner above responder above viewer', () => {
    expect(hasTeamRole('owner', 'responder')).toBe(true);
    expect(hasTeamRole('responder', 'responder')).toBe(true);
    expect(hasTeamRole('viewer', 'responder')).toBe(false);
  });
});
