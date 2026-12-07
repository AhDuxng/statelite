import type { StreamPayload } from './protocol';

const minHoldMs = 4000;
const startupTimeoutMs = 15000;

export interface HlsLevel {
  height: number;
}

export interface HlsInstance {
  levels: HlsLevel[];
  loadSource: (url: string) => void;
  attachMedia: (media: HTMLMediaElement) => void;
  on: (event: string, handler: (event: string, data: { level: number }) => void) => void;
  destroy: () => void;
}

export interface HlsConstructor {
  new (config?: Record<string, unknown>): HlsInstance;
  isSupported: () => boolean;
  Events: { LEVEL_SWITCHED: string };
}

export function levelName(height: number | undefined): string | null {
  if (!height) return null;
  return `${height}p`;
}

export interface LevelSpan {
  height: number;
  startMs: number;
  endMs: number;
}

export function highestHeldLevel(spans: LevelSpan[], minMs = minHoldMs): number | null {
  let best: number | null = null;
  for (const span of spans) {
    if (span.endMs - span.startMs >= minMs && (best === null || span.height > best)) best = span.height;
  }
  return best;
}

export async function runStreamTest(
  url: string,
  durationMs: number,
  loadHls: () => Promise<HlsConstructor>,
): Promise<StreamPayload> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.style.position = 'fixed';
  video.style.width = '1px';
  video.style.height = '1px';
  video.style.opacity = '0';
  video.style.pointerEvents = 'none';
  document.body.appendChild(video);

  const Hls = await loadHls();
  const nativeHls = !Hls.isSupported() && video.canPlayType('application/vnd.apple.mpegurl') !== '';
  let hls: HlsInstance | null = null;

  const spans: LevelSpan[] = [];
  let currentHeight: number | null = null;
  let currentSince = 0;
  let levelSwitches = 0;
  let playStarted = 0;
  let startupMs: number | null = null;
  let stalls = 0;
  let stallMs = 0;
  let stallSince: number | null = null;

  function closeSpan(now: number) {
    if (currentHeight !== null && startupMs !== null) {
      spans.push({ height: currentHeight, startMs: Math.max(currentSince, playStarted + startupMs), endMs: now });
    }
  }

  return new Promise<StreamPayload>((resolve) => {
    let finished = false;
    let stopTimer: ReturnType<typeof setTimeout> | null = null;
    const startupTimer = setTimeout(() => finish(), startupTimeoutMs);

    function finish() {
      if (finished) return;
      finished = true;
      const now = performance.now();
      if (stallSince !== null) stallMs += now - stallSince;
      closeSpan(now);
      clearTimeout(startupTimer);
      if (stopTimer) clearTimeout(stopTimer);
      const quality = typeof video.getVideoPlaybackQuality === 'function' ? video.getVideoPlaybackQuality() : null;
      video.pause();
      hls?.destroy();
      video.removeAttribute('src');
      video.load();
      video.remove();
      resolve({
        startupMs,
        stalls,
        stallMs,
        maxLevel: nativeHls ? null : levelName(highestHeldLevel(spans) ?? undefined),
        levelSwitches,
        droppedFrames: quality?.droppedVideoFrames ?? 0,
        nativeHls,
      });
    }

    video.addEventListener('playing', () => {
      const now = performance.now();
      if (startupMs === null) {
        startupMs = now - playStarted;
        currentSince = now;
        clearTimeout(startupTimer);
        stopTimer = setTimeout(finish, durationMs);
      }
      if (stallSince !== null) {
        stallMs += now - stallSince;
        stallSince = null;
      }
    });
    video.addEventListener('waiting', () => {
      if (startupMs !== null && stallSince === null) {
        stalls += 1;
        stallSince = performance.now();
      }
    });
    video.addEventListener('error', () => finish());

    if (nativeHls) {
      video.src = url;
    } else {
      const instance = new Hls({ capLevelToPlayerSize: false, startLevel: 0, maxBufferLength: 10 });
      hls = instance;
      instance.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        const now = performance.now();
        const height = instance.levels[data.level]?.height ?? null;
        if (height === currentHeight) return;
        if (currentHeight !== null) levelSwitches += 1;
        closeSpan(now);
        currentHeight = height;
        currentSince = now;
      });
      instance.loadSource(url);
      instance.attachMedia(video);
    }
    playStarted = performance.now();
    void video.play().catch(() => finish());
  });
}
