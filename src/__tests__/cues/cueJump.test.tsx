/** @jest-environment jsdom */
import { cueJumpFor, deathDomId, findAttachedVideo } from 'renderer/cueJump';
import type { RendererVideo } from 'main/types';

const video = (videoName: string, cloud = false) =>
  ({ videoName, cloud }) as RendererVideo;

describe('cue jump handoff helpers', () => {
  const local = video('pull.mp4');
  const cloud = video('pull.mp4', true);
  const other = video('other.mp4');

  it('prefers the local duplicate over an earlier cloud duplicate', () => {
    expect(findAttachedVideo([cloud, other, local], 'pull.mp4')).toBe(local);
  });
  it('falls back to a cloud duplicate when no local exists', () => {
    expect(findAttachedVideo([cloud, other], 'pull.mp4')).toBe(cloud);
  });
  it('returns undefined when no exact-name video is attached', () => {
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

  it('creates a pending jump target with the card and request id', () => {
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
