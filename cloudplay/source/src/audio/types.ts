export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export type EqPresetName =
  | 'balanced'
  | 'flat'
  | 'bass'
  | 'vocal'
  | 'treble'
  | 'warm'
  | 'lateNight'
  | 'electronic';

export const DEFAULT_EQ_GAINS: readonly number[] = [
  -1.5, 0.5, -0.5, -1.0, 0, 0.5, 0.5, -0.5, 1.0, 0.5,
];

export const EQ_PRESETS: Record<EqPresetName, { label: string; gains: number[] }> = {
  balanced: { label: 'Balanced', gains: [...DEFAULT_EQ_GAINS] },
  flat: { label: 'Flat', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  bass: { label: 'Bass Boost', gains: [4.5, 3.5, 2.0, 0.5, -0.5, 0, 0.5, 0.5, 1.0, 0.5] },
  vocal: { label: 'Vocal', gains: [-2.0, -1.0, -0.5, 1.5, 3.0, 3.5, 2.5, 1.0, 0, -1.0] },
  treble: { label: 'Treble', gains: [-1.0, -0.5, 0, 0, 0.5, 1.0, 2.5, 3.5, 4.5, 4.5] },
  warm: { label: 'Studio Warm', gains: [1.5, 2.0, 1.0, 0, -0.5, -0.5, -0.5, 0, 0.5, 0] },
  lateNight: { label: 'Late Night', gains: [-4.0, -2.5, -1.0, 1.0, 2.0, 1.5, 0.5, -1.0, -2.5, -3.5] },
  electronic: { label: 'Electronic', gains: [3.5, 2.5, 0.5, -1.0, -1.0, 0.5, 2.0, 3.0, 3.5, 3.0] },
};

export interface AudioStateSnapshot {
  playing: boolean;
  loading: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  crossfadeEnabled: boolean;
  crossfadeSeconds: number;
  isCrossfading: boolean;
  activeDeck: 'A' | 'B';
  eqGains: number[];
  playbackSpeed: number;
  effectivePlaybackRate: number;
  toneShift: number;
  preserveTone: boolean;
  autoBeatMatch: boolean;
  targetBpm: number;
  detectedBpm: number | null;
  hasVideo: boolean;
  videoMuted: boolean;
  bgVideoActive: boolean;
  bgVideoPlaying: boolean;
  bgVideoMuted: boolean;
  musicDucked: boolean;
}

export type AudioEngineEventMap = {
  state: AudioStateSnapshot;
  timeupdate: { currentTime: number; duration: number };
  ended: void;
  bgVideoEnded: void;
  crossfadeTrigger: void;
  error: { message: string; recoverable: boolean };
};

export type AudioEngineListener<K extends keyof AudioEngineEventMap> = (
  payload: AudioEngineEventMap[K]
) => void;

export interface AudioAnalysisData {
  freq: Uint8Array<ArrayBuffer>;
  wave: Uint8Array<ArrayBuffer>;
  rms: number;
  peak: number;
  hasSignal: boolean;
}

/**
 * Portability boundary from CloudPlay v0.3 handoff:
 * Player depends ONLY on IAudioEngine, never HTMLAudioElement or AudioContext directly.
 * Allows swapping Web Audio on Desktop with native Media3 / AVPlayer on mobile ports.
 */
export interface IAudioEngine {
  play(
    url: string,
    options?: {
      startAt?: number;
      crossfade?: boolean;
      fadeDurationSec?: number;
      fadeInFromSilence?: boolean;
      revokeOnCleanup?: boolean;
      isLiveStream?: boolean;
      expectVideo?: boolean;
    }
  ): Promise<void>;
  pause(): void;
  resume(): Promise<void>;
  restartCurrent(): Promise<void>;
  togglePlayPause(): Promise<void>;
  unlockFromUserGesture?: () => void;
  hasLoadedMedia(): boolean;
  stop(): void;
  stopBackgroundVideo(): void;
  playBackgroundVideo(
    url: string,
    options?: { revokeOnCleanup?: boolean; muted?: boolean }
  ): Promise<void>;
  restartBackgroundVideo(): Promise<void>;
  setVideoMuted(muted: boolean): void;
  toggleVideoMute(): void;
  toggleBackgroundVideoPlayPause(): Promise<void>;
  fadeOutAndStop(fadeSeconds: number): void;
  seek(seconds: number): void;
  setVolume(value: number): void;
  setMuted(muted: boolean): void;
  setMusicDucked(ducked: boolean): void;
  setCrossfadeEnabled(enabled: boolean): void;
  setCrossfadeSeconds(seconds: number): void;
  setSuppressCrossfade(suppress: boolean): void;
  setEqBand(index: number, gainDb: number): void;
  setEqGains(gains: number[]): void;
  setPlaybackSpeed(speed: number): void;
  setToneShift(semitones: number): void;
  setPreserveTone(preserve: boolean): void;
  setAutoBeatMatch(enabled: boolean): void;
  setTargetBpm(bpm: number): void;
  resetMixdown(): void;
  getSnapshot(): AudioStateSnapshot;
  getAnalysis(freqOut: Uint8Array<ArrayBuffer>, waveOut: Uint8Array<ArrayBuffer>): {
    rms: number;
    peak: number;
    hasSignal: boolean;
  };
  on<K extends keyof AudioEngineEventMap>(
    event: K,
    listener: AudioEngineListener<K>
  ): () => void;
  dispose(): void;
}
