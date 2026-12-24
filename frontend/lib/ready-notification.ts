"use client";

/**
 * Browser Notification API + gentle Web Audio chime for guest phone
 * when the kitchen marks an order Ready.
 */

export function requestGuestNotificationPermission(): void {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  try {
    if (Notification.permission === "default") {
      void Notification.requestPermission().catch(() => {
        // Ignore blocked permission prompts
      });
    }
  } catch {
    // Safari / older browsers
  }
}

export function playOrderReadyChime(): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playNote = (freq: number, start: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
    };

    playNote(587.33, now, 0.22); // D5
    playNote(880, now + 0.14, 0.36); // A5

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 800);
  } catch {
    // Audio playback may be blocked if no user gesture yet
  }
}

export function notifyGuestOrderReady(params: {
  title: string;
  body: string;
}): void {
  playOrderReadyChime();
  if (typeof window === "undefined") return;

  try {
    if ("vibrate" in navigator) {
      navigator.vibrate?.([140, 80, 180]);
    }
  } catch {
    // Ignore unsupported vibration
  }

  if (!("Notification" in window)) return;
  try {
    if (Notification.permission === "granted") {
      new Notification(params.title, {
        body: params.body,
        tag: "smart-dining-order-ready",
      });
    }
  } catch {
    // Some mobile browsers require ServiceWorkerRegistration.showNotification
  }
}
