class SoundEffects {
  private ctx: AudioContext | null = null;
  public muted = false;

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(freq: number, duration: number, type: OscillatorType = 'sine', gain = 0.08, delay = 0) {
    const ctx = this.getContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const t = ctx.currentTime + delay;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + duration);
  }

  dice() {
    this.tone(240, 0.05, 'triangle', 0.09, 0);
    this.tone(320, 0.05, 'triangle', 0.08, 0.06);
    this.tone(280, 0.06, 'triangle', 0.09, 0.12);
    this.tone(390, 0.07, 'triangle', 0.08, 0.18);
  }

  cash() {
    this.tone(880, 0.09, 'sine', 0.07, 0);
    this.tone(1320, 0.16, 'sine', 0.08, 0.08);
  }

  pay() {
    this.tone(420, 0.08, 'triangle', 0.06, 0);
    this.tone(300, 0.14, 'triangle', 0.06, 0.07);
  }

  card() {
    this.tone(440, 0.07, 'triangle', 0.06, 0);
    this.tone(660, 0.12, 'triangle', 0.06, 0.06);
  }

  jail() {
    this.tone(180, 0.18, 'sawtooth', 0.06, 0);
    this.tone(130, 0.28, 'sawtooth', 0.06, 0.14);
  }

  step() {
    this.tone(520, 0.045, 'triangle', 0.035, 0);
  }
}

export const sfx = new SoundEffects();
