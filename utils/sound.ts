// Web Audio API Sound Utility for Site Notifications & Admin Alerts

let globalAudioCtx: AudioContext | null = null;

export function unlockAudioContext() {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    if (!globalAudioCtx) {
      globalAudioCtx = new AudioContextClass();
    }
    if (globalAudioCtx.state === 'suspended') {
      globalAudioCtx.resume();
    }
  } catch (err) {
    console.log("AudioContext unlock attempt:", err);
  }
}

// Global auto-unlock on any user interaction so browser policy never blocks audio notifications
if (typeof window !== 'undefined') {
  const unlockEvents = ['click', 'touchstart', 'keydown', 'pointerdown'];
  const handleUserInteraction = () => {
    unlockAudioContext();
  };
  unlockEvents.forEach(evt => {
    window.addEventListener(evt, handleUserInteraction, { capture: true, passive: true });
  });
}

export function playOrderAlertSound() {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    
    if (!globalAudioCtx) {
      globalAudioCtx = new AudioContextClass();
    }
    if (globalAudioCtx.state === 'suspended') {
      globalAudioCtx.resume();
    }
    
    const ctx = globalAudioCtx;
    const now = ctx.currentTime;

    // Authentic Facebook-style two-tone notification pop chime (F5 -> C6 pop)
    const tones = [
      { freq: 698.46, start: 0, duration: 0.12 },     // F5 (pop)
      { freq: 1046.50, start: 0.07, duration: 0.35 }  // C6 (ding chime)
    ];

    tones.forEach(({ freq, start, duration }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + start);

      gain.gain.setValueAtTime(0.35, now + start);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + start);
      osc.stop(now + start + duration);
    });
  } catch (err) {
    console.log("Audio notification played or muted by browser policy", err);
  }
}

export function playStatusUpdateSound() {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    
    if (!globalAudioCtx) {
      globalAudioCtx = new AudioContextClass();
    }
    if (globalAudioCtx.state === 'suspended') {
      globalAudioCtx.resume();
    }

    const ctx = globalAudioCtx;
    const now = ctx.currentTime;

    const tones = [
      { freq: 698.46, start: 0, duration: 0.12 },     // F5
      { freq: 1046.50, start: 0.07, duration: 0.35 }  // C6
    ];

    tones.forEach(({ freq, start, duration }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + start);

      gain.gain.setValueAtTime(0.35, now + start);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + start);
      osc.stop(now + start + duration);
    });
  } catch (err) {
    console.log("Status sound muted");
  }
}


