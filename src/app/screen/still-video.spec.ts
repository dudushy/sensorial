import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RETRY_MILLISECONDS, STILL_VIDEO, StillVideo } from './still-video';

describe('StillVideo', () => {
  let video: HTMLVideoElement;
  let paused: boolean;
  const play = vi.fn<() => Promise<void>>();
  const load = vi.fn();

  beforeEach(() => {
    paused = true;
    play.mockReset().mockImplementation(async () => void (paused = false));
    load.mockReset();
    video = document.createElement('video');
    Object.defineProperty(video, 'paused', { get: () => paused });
    Object.assign(video, { play, load, pause: () => (paused = true) });
  });

  it('plays muted, so the browser allows it without a touch', () => {
    new StillVideo(video).play();
    expect(video.muted).toBe(true);
    expect(video.getAttribute('src')).toBe(STILL_VIDEO);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('leaves a playing video alone', () => {
    const still = new StillVideo(video);
    still.play();
    still.play();
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('tries again after the browser refuses', async () => {
    play.mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
    const still = new StillVideo(video);
    still.play();
    await Promise.resolve();
    still.play();
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('starts over when it ends', () => {
    new StillVideo(video).play();
    paused = true;
    video.dispatchEvent(new Event('ended'));
    expect(load).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('tries again by itself after a failure, unless stopped', () => {
    vi.useFakeTimers();
    try {
      const still = new StillVideo(video);
      still.play();
      paused = true;
      video.dispatchEvent(new Event('error'));
      vi.advanceTimersByTime(RETRY_MILLISECONDS);
      expect(play).toHaveBeenCalledTimes(2);
      video.dispatchEvent(new Event('error'));
      still.stop();
      vi.advanceTimersByTime(RETRY_MILLISECONDS);
      expect(play).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('frees the decoder when stopped and stays stopped', () => {
    const still = new StillVideo(video);
    still.play();
    still.stop();
    expect(paused).toBe(true);
    expect(video.hasAttribute('src')).toBe(false);
    video.dispatchEvent(new Event('ended'));
    expect(play).toHaveBeenCalledTimes(1);
  });
});
