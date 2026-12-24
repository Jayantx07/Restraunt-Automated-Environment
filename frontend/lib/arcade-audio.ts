"use client";

const MUTE_STORAGE_KEY = "smart_dining_arcade_muted_v1";

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (sharedAudioCtx) {
    if (sharedAudioCtx.state === "suspended") {
      void sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  }
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  try {
    sharedAudioCtx = new Ctor();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function loadArcadeMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function saveArcadeMuted(muted: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? "true" : "false");
  } catch {
    // Ignore storage errors
  }
}

function playTone(params: {
  freq: number;
  endFreq?: number;
  duration: number;
  gain: number;
  type?: OscillatorType;
  delay?: number;
}) {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const startAt = ctx.currentTime + (params.delay ?? 0);
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc.type = params.type ?? "sine";
    osc.frequency.setValueAtTime(params.freq, startAt);
    if (params.endFreq && params.endFreq !== params.freq) {
      osc.frequency.exponentialRampToValueAtTime(
        params.endFreq,
        startAt + params.duration,
      );
    }

    gainNode.gain.setValueAtTime(0.0001, startAt);
    gainNode.gain.exponentialRampToValueAtTime(params.gain, startAt + 0.012);
    gainNode.gain.exponentialRampToValueAtTime(
      0.0001,
      startAt + params.duration,
    );

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);

    osc.start(startAt);
    osc.stop(startAt + params.duration + 0.02);
  } catch {
    // Ignore Web Audio errors on restricted devices
  }
}

export const arcadeAudio = {
  tap(muted: boolean) {
    if (muted) return;
    playTone({ freq: 520, endFreq: 620, duration: 0.055, gain: 0.04, type: "sine" });
  },
  place(muted: boolean, isBolt = false) {
    if (muted) return;
    playTone({
      freq: isBolt ? 440 : 392,
      endFreq: isBolt ? 660 : 494,
      duration: 0.09,
      gain: 0.07,
      type: "triangle",
    });
  },
  expire(muted: boolean) {
    if (muted) return;
    playTone({
      freq: 330,
      endFreq: 196,
      duration: 0.12,
      gain: 0.045,
      type: "sine",
      delay: 0.03,
    });
  },
  win(muted: boolean, isBoss = false) {
    if (muted) return;
    const notes = isBoss ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      playTone({
        freq,
        duration: idx === notes.length - 1 ? 0.24 : 0.12,
        gain: 0.075,
        type: "triangle",
        delay: idx * 0.085,
      });
    });
  },
  lose(muted: boolean) {
    if (muted) return;
    playTone({ freq: 349.23, duration: 0.14, gain: 0.055, type: "sine", delay: 0 });
    playTone({ freq: 261.63, duration: 0.22, gain: 0.055, type: "sine", delay: 0.13 });
  },
  capture(muted: boolean) {
    if (muted) return;
    playTone({ freq: 320, endFreq: 180, duration: 0.09, gain: 0.065, type: "triangle" });
  },
  check(muted: boolean) {
    if (muted) return;
    playTone({ freq: 587.33, duration: 0.09, gain: 0.065, type: "sawtooth", delay: 0 });
    playTone({ freq: 783.99, duration: 0.13, gain: 0.065, type: "triangle", delay: 0.07 });
  },
  reveal(muted: boolean) {
    if (muted) return;
    playTone({ freq: 392, endFreq: 587.33, duration: 0.16, gain: 0.055, type: "sine" });
  },
  guessCorrect(muted: boolean) {
    if (muted) return;
    playTone({ freq: 587.33, duration: 0.08, gain: 0.065, type: "triangle", delay: 0 });
    playTone({ freq: 880, duration: 0.16, gain: 0.07, type: "triangle", delay: 0.07 });
  },
  mergePop(muted: boolean, tierIndex: number) {
    if (muted) return;
    const base = 290 + Math.min(tierIndex, 8) * 65;
    playTone({
      freq: base,
      endFreq: base * 1.45,
      duration: 0.11,
      gain: 0.07,
      type: "triangle",
    });
  },
  dropDisc(muted: boolean) {
    if (muted) return;
    playTone({
      freq: 310,
      endFreq: 165,
      duration: 0.085,
      gain: 0.065,
      type: "triangle",
    });
  },
  stackHit(muted: boolean, combo: number) {
    if (muted) return;
    if (combo > 0) {
      const step = Math.min(combo - 1, 14);
      const freq = 440 * Math.pow(1.06, step);
      playTone({
        freq,
        endFreq: freq * 1.12,
        duration: 0.13,
        gain: 0.075,
        type: "triangle",
      });
      return;
    }
    playTone({
      freq: 330,
      endFreq: 280,
      duration: 0.065,
      gain: 0.045,
      type: "sine",
    });
  },
  bossWave(muted: boolean) {
    if (muted) return;
    [440, 554.37, 659.25].forEach((freq, idx) => {
      playTone({
        freq,
        duration: 0.12,
        gain: 0.065,
        type: "triangle",
        delay: idx * 0.07,
      });
    });
  },
  chickenJump(muted: boolean) {
    if (muted) return;
    playTone({
      freq: 330,
      endFreq: 560,
      duration: 0.095,
      gain: 0.065,
      type: "triangle",
    });
  },
  chickenSpring(muted: boolean) {
    if (muted) return;
    playTone({
      freq: 380,
      endFreq: 920,
      duration: 0.18,
      gain: 0.075,
      type: "triangle",
    });
  },
  chickenCollect(muted: boolean) {
    if (muted) return;
    playTone({
      freq: 740,
      endFreq: 1046.5,
      duration: 0.1,
      gain: 0.06,
      type: "sine",
    });
  },
  colorSlide(muted: boolean) {
    if (muted) return;
    playTone({
      freq: 260,
      endFreq: 420,
      duration: 0.07,
      gain: 0.045,
      type: "sine",
    });
  },
  colorWallThud(muted: boolean) {
    if (muted) return;
    playTone({
      freq: 185,
      endFreq: 115,
      duration: 0.06,
      gain: 0.055,
      type: "triangle",
    });
  },
};
