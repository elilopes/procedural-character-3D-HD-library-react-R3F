/**
 * ProceduralFacialAnimationSystem
 *
 * Renderer-agnostic facial animation primitives. A character rig supplies a
 * FacialRigTarget adapter; audio decoding, phoneme recognition and playback
 * remain the responsibility of the host application.
 */

export type VisemeId =
  | "sil" | "PP" | "FF" | "TH" | "DD" | "kk" | "CH" | "SS"
  | "nn" | "RR" | "aa" | "E" | "I" | "O" | "U";

export type VisemeWeights = Partial<Record<VisemeId, number>>;
export type FacialExpression =
  | "neutral" | "happy" | "sad" | "angry" | "surprised"
  | "fearful" | "disgusted" | "confident" | "concerned";

export type EyePose = {
  blink: number;
  gazeX: number;
  gazeY: number;
  squint: number;
};

export interface FacialRigTarget {
  setVisemes?(weights: VisemeWeights): void;
  setExpression?(expression: FacialExpression, intensity: number): void;
  setEyePose?(pose: EyePose): void;
}

export type SpeechCue = {
  time: number;
  duration: number;
  viseme: VisemeId;
  weight?: number;
};

export type SpeechTimelineSnapshot = {
  duration: number;
  currentTime: number;
  activeViseme: VisemeId;
  cues: readonly SpeechCue[];
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
const smooth = (a: number, b: number, t: number) => {
  const x = clamp01((t - a) / Math.max(1e-6, b - a));
  return x * x * (3 - 2 * x);
};

export class VisemeController {
  private current: Record<VisemeId, number> = {
    sil: 1, PP: 0, FF: 0, TH: 0, DD: 0, kk: 0, CH: 0, SS: 0,
    nn: 0, RR: 0, aa: 0, E: 0, I: 0, O: 0, U: 0,
  };
  constructor(private readonly smoothing = 18) {}

  set(viseme: VisemeId, weight = 1) {
    for (const key of Object.keys(this.current) as VisemeId[]) this.current[key] = key === viseme ? clamp01(weight) : 0;
    if (this.current[viseme] === 0) this.current.sil = 1;
  }

  blend(weights: VisemeWeights) {
    const sum = Object.values(weights).reduce((n, v) => n + clamp01(v ?? 0), 0);
    for (const key of Object.keys(this.current) as VisemeId[]) this.current[key] = clamp01(weights[key] ?? 0);
    if (sum <= 1e-6) this.current.sil = 1;
  }

  update(deltaSeconds: number, target?: VisemeWeights): VisemeWeights {
    const alpha = 1 - Math.exp(-Math.max(0, deltaSeconds) * this.smoothing);
    if (target) {
      for (const key of Object.keys(this.current) as VisemeId[]) {
        this.current[key] += (clamp01(target[key] ?? 0) - this.current[key]) * alpha;
      }
    }
    return { ...this.current };
  }

  snapshot(): VisemeWeights { return { ...this.current }; }
  reset() { this.set("sil", 1); }
}

export class SpeechTimeline {
  private cues: SpeechCue[] = [];
  private duration = 0;
  private currentTime = 0;

  load(cues: SpeechCue[]) {
    this.cues = cues
      .filter(c => Number.isFinite(c.time) && Number.isFinite(c.duration) && c.time >= 0 && c.duration > 0)
      .map(c => ({ ...c, weight: clamp01(c.weight ?? 1) }))
      .sort((a, b) => a.time - b.time);
    this.duration = this.cues.reduce((end, c) => Math.max(end, c.time + c.duration), 0);
    this.currentTime = 0;
  }

  seek(seconds: number) { this.currentTime = Math.max(0, Math.min(this.duration, seconds)); }
  update(seconds: number) { this.seek(seconds); return this.getWeights(); }
  getWeights(): VisemeWeights {
    const weights: VisemeWeights = {};
    for (const cue of this.cues) {
      const t = this.currentTime - cue.time;
      if (t < 0 || t > cue.duration) continue;
      const fade = Math.min(smooth(0, Math.min(0.035, cue.duration * 0.25), t), 1 - smooth(cue.duration - Math.min(0.045, cue.duration * 0.3), cue.duration, t));
      weights[cue.viseme] = Math.max(weights[cue.viseme] ?? 0, clamp01(cue.weight ?? 1) * fade);
    }
    if (!Object.values(weights).some(v => (v ?? 0) > 0.01)) weights.sil = 1;
    return weights;
  }

  getSnapshot(): SpeechTimelineSnapshot {
    const weights = this.getWeights();
    const activeViseme = (Object.entries(weights).sort((a, b) => b[1]! - a[1]!)[0]?.[0] ?? "sil") as VisemeId;
    return { duration: this.duration, currentTime: this.currentTime, activeViseme, cues: this.cues.slice() };
  }
  clear() { this.cues = []; this.duration = 0; this.currentTime = 0; }
}

export class LipSyncEngine {
  readonly timeline = new SpeechTimeline();
  private enabled = true;
  private audioLevel = 0;
  private manualWeights: VisemeWeights | null = null;

  loadPhonemeTimeline(cues: SpeechCue[]) { this.timeline.load(cues); this.manualWeights = null; }
  setViseme(viseme: VisemeId, weight = 1) { this.manualWeights = { [viseme]: clamp01(weight) }; }
  /** Feed normalized RMS/volume from Web Audio AnalyserNode or another audio engine. */
  feedAudioLevel(level: number) { this.audioLevel = clamp01(level); }
  setEnabled(enabled: boolean) { this.enabled = enabled; }
  seek(timeSeconds: number) { this.timeline.seek(timeSeconds); }

  update(playbackTimeSeconds: number): VisemeWeights {
    if (!this.enabled) return { sil: 1 };
    if (this.manualWeights) return { ...this.manualWeights };
    const timed = this.timeline.update(playbackTimeSeconds);
    const hasTimedCue = Object.entries(timed).some(([k, v]) => k !== "sil" && (v ?? 0) > 0.01);
    if (hasTimedCue) return timed;
    // RMS fallback animates jaw opening but is not phoneme recognition.
    return this.audioLevel > 0.025
      ? { aa: clamp01((this.audioLevel - 0.025) * 3.2), sil: 0 }
      : { sil: 1 };
  }
  reset() { this.manualWeights = null; this.audioLevel = 0; this.timeline.clear(); }
}

export class ExpressionController {
  private expression: FacialExpression = "neutral";
  private intensity = 0;
  set(expression: FacialExpression, intensity = 1) {
    this.expression = expression;
    this.intensity = clamp01(intensity);
  }
  update(deltaSeconds: number, target?: FacialRigTarget) {
    target?.setExpression?.(this.expression, this.intensity);
  }
  snapshot() { return { expression: this.expression, intensity: this.intensity }; }
}

export class EyeAnimationController {
  private elapsed = 0;
  private nextBlink = 2.7;
  private blink = 0;
  private gazeX = 0;
  private gazeY = 0;
  private targetX = 0;
  private targetY = 0;
  private squint = 0;

  setGaze(x: number, y: number) { this.targetX = Math.max(-1, Math.min(1, x)); this.targetY = Math.max(-1, Math.min(1, y)); }
  setSquint(value: number) { this.squint = clamp01(value); }
  update(deltaSeconds: number, target?: FacialRigTarget): EyePose {
    const dt = Math.max(0, deltaSeconds);
    this.elapsed += dt;
    if (this.elapsed >= this.nextBlink) {
      this.blink = 1;
      this.nextBlink = this.elapsed + 2.2 + ((Math.sin(this.elapsed * 7.13) + 1) * 0.5) * 2.8;
    }
    this.blink = Math.max(0, this.blink - dt * 8);
    const a = 1 - Math.exp(-dt * 5);
    this.gazeX += (this.targetX - this.gazeX) * a;
    this.gazeY += (this.targetY - this.gazeY) * a;
    const pose = { blink: clamp01(this.blink), gazeX: this.gazeX, gazeY: this.gazeY, squint: this.squint };
    target?.setEyePose?.(pose);
    return pose;
  }
}

export class FacialRig {
  readonly visemes = new VisemeController();
  readonly lipSync = new LipSyncEngine();
  readonly expressions = new ExpressionController();
  readonly eyes = new EyeAnimationController();
  private target?: FacialRigTarget;

  constructor(target?: FacialRigTarget) { this.target = target; }
  attach(target?: FacialRigTarget) { this.target = target; }
  update(deltaSeconds: number, playbackTimeSeconds: number) {
    const weights = this.lipSync.update(playbackTimeSeconds);
    this.visemes.blend(weights);
    this.target?.setVisemes?.(this.visemes.update(deltaSeconds));
    this.expressions.update(deltaSeconds, this.target);
    const eyePose = this.eyes.update(deltaSeconds, this.target);
    return { visemes: this.visemes.snapshot(), expression: this.expressions.snapshot(), eyes: eyePose };
  }
  reset() {
    this.visemes.reset();
    this.lipSync.reset();
    this.expressions.set("neutral", 0);
    this.eyes.setGaze(0, 0);
    this.eyes.setSquint(0);
  }
}
