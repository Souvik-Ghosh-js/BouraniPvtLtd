'use client';
let ctx: AudioContext | null = null;
function tone(freq: number, ms: number, type: OscillatorType = 'sine') {
  try {
    ctx = ctx || new (window.AudioContext || (window as any).webkitAudioContext)();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.value = 0.08;
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + ms / 1000);
  } catch {
    /* audio not available */
  }
}
/** Short high beep for a successful scan */
export const beepOk = () => tone(1320, 90);
/** Low buzz for a rejected scan */
export const beepError = () => tone(220, 260, 'square');
