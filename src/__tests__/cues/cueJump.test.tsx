/** @jest-environment jsdom */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { cueJumpFor, deathDomId, findAttachedVideo } from 'renderer/cueJump';

const video = (overrides: Record<string, unknown>) =>
  ({
    videoName: 'pull.mp4',
    cloud: false,
    ...overrides,
  }) as any;

describe('cue jump handoff helpers', () => {
  it('finds the attached local video by exact name and prefers non-cloud duplicates', () => {
    const local = video({ videoName: 'pull.mp4', cloud: false, id: 'local' });
    const cloud = video({ videoName: 'pull.mp4', cloud: true, id: 'cloud' });
    const other = video({ videoName: 'other.mp4', cloud: false, id: 'other' });

    expect(findAttachedVideo([cloud, other, local], 'pull.mp4')).toBe(local);
    expect(findAttachedVideo([cloud, other], 'pull.mp4')).toBe(cloud);
    expect(findAttachedVideo([local], 'missing.mp4')).toBeUndefined();
    expect(findAttachedVideo([local], undefined)).toBeUndefined();
    expect(findAttachedVideo([], 'pull.mp4')).toBeUndefined();
  });

  it('builds DOM death IDs that distinguish owners at the same timestamp', () => {
    expect(deathDomId('Player-1-12345678', 5)).toBe('Player-1-12345678-5');
    expect(deathDomId('Player-1-12345678', 5.7)).toBe('Player-1-12345678-5.7');
    expect(deathDomId('Player-1-87654321', 5)).not.toBe(
      deathDomId('Player-1-12345678', 5),
    );
  });

  it('creates a pending jump target with the request id, video, guid, and timestamp', () => {
    expect(cueJumpFor('pull.mp4', 'Player-1-12345678', 5.7, 42)).toEqual({
      requestId: 42,
      videoName: 'pull.mp4',
      guid: 'Player-1-12345678',
      timestamp: 5.7,
    });
    expect(cueJumpFor('pull.mp4', 'Player-1-12345678', 5.7, 42)).not.toEqual(
      cueJumpFor('pull.mp4', 'Player-1-12345678', 5.7, 43),
    );
  });
});
