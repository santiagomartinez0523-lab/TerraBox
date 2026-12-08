import { ToolId } from './types';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private lastBrushTime = 0;
  private lastSteamTime = 0;
  private lastClashTime = 0;
  private lastZombieTime = 0;
  private lastBreathTime = 0;
  private lastTornadoWindTime = 0;
  private lastArrowTime = 0;
  private lastForgeTime = 0;
  private lastMagnetTime = 0;
  private lastLaserTime = 0;
  private lastGooTime = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx && !this.noiseBuffer) {
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * 0.65);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      // Stepped LFSR-like retro 8-bit noise feel
      let hold = 0;
      for (let i = 0; i < length; i++) {
        if ((i & 3) === 0) hold = Math.random() * 2 - 1;
        data[i] = hold;
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (!this.muted) {
      this.playUiClick(520);
    }
    return this.muted;
  }

  // ---- 8-bit Retro UI & Brush SFX ----

  public playUiClick(freq = 440): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.setValueAtTime(freq * 1.25, now + 0.022);

    gain.gain.setValueAtTime(0.028, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.052);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playBrushStroke(tool: ToolId): void {
    const nowMs = performance.now();
    if (nowMs - this.lastBrushTime < 68) return;
    this.lastBrushTime = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const jitter = 0.92 + Math.random() * 0.16;

    if (tool === 'rain') {
      this.playFilteredNoise(ctx, 2400 * jitter, 'bandpass', 0.028, 0.065);
      return;
    }

    if (tool === 'fire') {
      this.playFilteredNoise(ctx, 1050 * jitter, 'bandpass', 0.036, 0.06);
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    switch (tool) {
      case 'deep_water':
      case 'shallow_water': {
        osc.type = 'triangle';
        const base = tool === 'deep_water' ? 270 : 395;
        osc.frequency.setValueAtTime(base * jitter, now);
        osc.frequency.exponentialRampToValueAtTime(base * 1.45 * jitter, now + 0.055);
        gain.gain.setValueAtTime(0.04, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.068);
        break;
      }
      case 'sand': {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(640 * jitter, now);
        osc.frequency.exponentialRampToValueAtTime(360 * jitter, now + 0.04);
        gain.gain.setValueAtTime(0.026, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.048);
        break;
      }
      case 'grass': {
        osc.type = 'square';
        osc.frequency.setValueAtTime(330 * jitter, now);
        osc.frequency.setValueAtTime(440 * jitter, now + 0.025);
        gain.gain.setValueAtTime(0.022, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.052);
        break;
      }
      case 'forest': {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(440 * jitter, now);
        osc.frequency.setValueAtTime(587 * jitter, now + 0.028);
        gain.gain.setValueAtTime(0.036, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
        break;
      }
      case 'mountain': {
        osc.type = 'square';
        osc.frequency.setValueAtTime(140 * jitter, now);
        osc.frequency.exponentialRampToValueAtTime(84 * jitter, now + 0.065);
        gain.gain.setValueAtTime(0.028, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.072);
        break;
      }
      case 'lava':
      case 'volcano': {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(118 * jitter, now);
        osc.frequency.exponentialRampToValueAtTime(62 * jitter, now + 0.09);
        gain.gain.setValueAtTime(0.038, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.098);
        break;
      }
      case 'biome_enchanted': {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(587 * jitter, now);
        osc.frequency.setValueAtTime(880 * jitter, now + 0.028);
        gain.gain.setValueAtTime(0.03, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
        break;
      }
      case 'biome_corrupt': {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(210 * jitter, now);
        osc.frequency.exponentialRampToValueAtTime(115 * jitter, now + 0.068);
        gain.gain.setValueAtTime(0.028, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
        break;
      }
      case 'biome_infernal': {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(145 * jitter, now);
        osc.frequency.exponentialRampToValueAtTime(78 * jitter, now + 0.075);
        gain.gain.setValueAtTime(0.032, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.082);
        break;
      }
      case 'biome_desert': {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520 * jitter, now);
        osc.frequency.exponentialRampToValueAtTime(320 * jitter, now + 0.05);
        gain.gain.setValueAtTime(0.026, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.058);
        break;
      }
      case 'biome_swamp': {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(220 * jitter, now);
        osc.frequency.exponentialRampToValueAtTime(160 * jitter, now + 0.065);
        gain.gain.setValueAtTime(0.034, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
        break;
      }
      default: {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(330 * jitter, now);
        gain.gain.setValueAtTime(0.028, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
      }
    }

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.105);
  }

  // ---- Retro 8-bit Elemental & Disaster SFX ----

  public playSteamHiss(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastSteamTime < 85) return;
    this.lastSteamTime = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Crisp high-pass lava+water sizzle + tiny 8-bit crackle blip
    this.playFilteredNoise(ctx, 3100 + Math.random() * 900, 'highpass', 0.048, 0.16);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1400 + Math.random() * 600, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.06);
    gain.gain.setValueAtTime(0.014, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playLightning(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 8-bit high-voltage snap + deep thunder crack
    this.playFilteredNoise(ctx, 2100, 'highpass', 0.11, 0.11);
    this.playFilteredNoise(ctx, 240, 'lowpass', 0.13, 0.48);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.setValueAtTime(420, now + 0.03);
    osc.frequency.setValueAtTime(680, now + 0.06);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.28);
    gain.gain.setValueAtTime(0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.31);
  }

  public playMeteorLaunch(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(130, now + 0.46);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  public playMeteorImpact(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Heavy retro 8-bit bass explosion
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(135, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.55);
    subGain.gain.setValueAtTime(0.18, now);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.6);

    const crunch = ctx.createOscillator();
    const crunchGain = ctx.createGain();
    crunch.type = 'square';
    crunch.frequency.setValueAtTime(92, now);
    crunch.frequency.exponentialRampToValueAtTime(26, now + 0.34);
    crunchGain.gain.setValueAtTime(0.075, now);
    crunchGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
    crunch.connect(crunchGain);
    crunchGain.connect(ctx.destination);
    crunch.start(now);
    crunch.stop(now + 0.38);

    this.playFilteredNoise(ctx, 440, 'lowpass', 0.15, 0.52);
  }

  public playVolcanoSpawn(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(72, now);
    osc.frequency.exponentialRampToValueAtTime(144, now + 0.16);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.36);
    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.39);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  /** Descending whistling bomb drop for Tsar Bomb */
  public playTsarWhistle(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.62);

    gain.gain.setValueAtTime(0.038, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.64);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.66);
  }

  /** Colossal deep multi-layered 8-bit nuclear explosion */
  public playTsarExplosion(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Massive sub-bass shockwave drop
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(115, now);
    sub.frequency.exponentialRampToValueAtTime(20, now + 1.15);
    subGain.gain.setValueAtTime(0.24, now);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 1.28);

    // Harsh retro square detonation punch
    const punch = ctx.createOscillator();
    const punchGain = ctx.createGain();
    punch.type = 'square';
    punch.frequency.setValueAtTime(140, now);
    punch.frequency.setValueAtTime(78, now + 0.06);
    punch.frequency.exponentialRampToValueAtTime(18, now + 0.72);
    punchGain.gain.setValueAtTime(0.11, now);
    punchGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.76);
    punch.connect(punchGain);
    punchGain.connect(ctx.destination);
    punch.start(now);
    punch.stop(now + 0.78);

    // High flash crack + prolonged deep fallout rumble
    this.playFilteredNoise(ctx, 1800, 'bandpass', 0.12, 0.18);
    this.playFilteredNoise(ctx, 260, 'lowpass', 0.19, 0.64);
    window.setTimeout(() => {
      if (this.muted || !this.ctx) return;
      this.playFilteredNoise(this.ctx, 180, 'lowpass', 0.12, 0.62);
    }, 340);
  }

  /** Swirling retro 8-bit tornado howling wind gust */
  public playTornadoWind(force = false): void {
    const nowMs = performance.now();
    if (!force && nowMs - this.lastTornadoWindTime < 520) return;
    this.lastTornadoWindTime = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(3.2, now);
    const startFreq = 320 + Math.random() * 140;
    filter.frequency.setValueAtTime(startFreq, now);
    filter.frequency.exponentialRampToValueAtTime(startFreq * 2.1, now + 0.24);
    filter.frequency.exponentialRampToValueAtTime(startFreq * 0.8, now + 0.56);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(force ? 0.095 : 0.055, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.6);
  }

  /** Deep seismic 8-bit tectonic rumble and cracking fault line */
  public playEarthquakeRumble(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Pulsing low tectonic sawtooth tremors
    const pulses = [
      { t: 0, f0: 66, f1: 34, d: 0.36, v: 0.14 },
      { t: 0.2, f0: 58, f1: 28, d: 0.42, v: 0.12 },
      { t: 0.45, f0: 52, f1: 24, d: 0.48, v: 0.09 },
    ];
    pulses.forEach(({ t, f0, f1, d, v }) => {
      const start = now + t;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f0, start);
      osc.frequency.exponentialRampToValueAtTime(f1, start + d);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(180, start);

      gain.gain.setValueAtTime(v, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + d);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + d + 0.03);
    });

    // Rock-fracturing noise bursts
    this.playFilteredNoise(ctx, 320, 'lowpass', 0.16, 0.58);
    this.playFilteredNoise(ctx, 980, 'bandpass', 0.075, 0.22);
  }

  // ---- Retro 8-bit Chiptune Fanfares ----

  public playWorldGenerated(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const notes = [329.63, 392.0, 493.88, 659.25];
    notes.forEach((freq, i) => {
      const start = ctx.currentTime + i * 0.06;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.032, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.22);
    });
  }

  public playSpawnUnit(pitch = 480): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.setValueAtTime(pitch * 1.33, now + 0.03);
    gain.gain.setValueAtTime(0.028, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.072);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  /** Joyful 8-bit kingdom founding fanfare (C5 - E5 - G5 - C6) */
  public playKingdomFounded(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const melody = [
      { f: 523.25, t: 0, d: 0.09 },
      { f: 659.25, t: 0.085, d: 0.09 },
      { f: 783.99, t: 0.17, d: 0.11 },
      { f: 1046.5, t: 0.27, d: 0.28 },
    ];
    melody.forEach(({ f, t, d }) => {
      const start = ctx.currentTime + t;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.036, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + d);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + d + 0.02);
    });
  }

  /** Dramatic 8-bit war declaration fanfare */
  public playWarHorn(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const notes = [
      { f: 220, t: 0, d: 0.11 },
      { f: 220, t: 0.12, d: 0.09 },
      { f: 261.63, t: 0.22, d: 0.14 },
      { f: 196, t: 0.37, d: 0.32 },
    ];
    notes.forEach(({ f, t, d }) => {
      const start = ctx.currentTime + t;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.048, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + d);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + d + 0.02);
    });
  }

  public playPeaceChime(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 987.77];
    notes.forEach((freq, i) => {
      const start = ctx.currentTime + i * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.055, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  public playSwordClash(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastClashTime < 85) return;
    this.lastClashTime = nowMs;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playFilteredNoise(ctx, 3200 + Math.random() * 1200, 'bandpass', 0.032, 0.055);
  }

  public playSaveLoadChime(isLoad = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const seq = isLoad ? [392, 523.25, 659.25] : [659.25, 523.25, 783.99];
    seq.forEach((f, i) => {
      const start = ctx.currentTime + i * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.03, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.16);
    });
  }

  public playCameraShutter(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playFilteredNoise(ctx, 2600, 'bandpass', 0.06, 0.05);
    const start = ctx.currentTime + 0.065;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(880, start);
    gain.gain.setValueAtTime(0.03, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.065);
  }

  /** Soft retro 8-bit water splash + rising nautical chime when launching a boat */
  public playBoatLaunch(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Gentle hull-into-water splash
    this.playFilteredNoise(ctx, 1350, 'bandpass', 0.036, 0.14);

    // Warm 3-note triangle nautical chime (G4 - B4 - D5)
    const notes = [
      { f: 392.0, t: 0.03, d: 0.11 },
      { f: 493.88, t: 0.11, d: 0.12 },
      { f: 587.33, t: 0.2, d: 0.22 },
    ];
    notes.forEach(({ f, t, d }) => {
      const start = ctx.currentTime + t;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.042, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + d);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + d + 0.02);
    });
  }

  /** Low eerie 8-bit zombie groan/snarl */
  public playZombieGroan(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastZombieTime < 260) return;
    this.lastZombieTime = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const jitter = 0.88 + Math.random() * 0.24;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(148 * jitter, now);
    osc.frequency.setValueAtTime(118 * jitter, now + 0.06);
    osc.frequency.exponentialRampToValueAtTime(68 * jitter, now + 0.24);

    gain.gain.setValueAtTime(0.036, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  /** Dramatic deep 8-bit dragon roar */
  public playDragonRoar(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Deep resonant sawtooth growl sweep
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.setValueAtTime(155, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.56);

    gain.gain.setValueAtTime(0.082, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.6);

    // Sub-octave rumble + fiery roar noise
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'square';
    sub.frequency.setValueAtTime(98, now);
    sub.frequency.exponentialRampToValueAtTime(38, now + 0.48);
    subGain.gain.setValueAtTime(0.045, now);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.52);

    this.playFilteredNoise(ctx, 560, 'bandpass', 0.085, 0.46);
  }

  /** Fiery 8-bit dragon breath whoosh */
  public playDragonBreath(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastBreathTime < 220) return;
    this.lastBreathTime = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    this.playFilteredNoise(ctx, 980 + Math.random() * 320, 'bandpass', 0.075, 0.34);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.25);
    gain.gain.setValueAtTime(0.032, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.27);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.29);
  }

  /** Retro wildlife spawn blip for sheep/wolf */
  public playAnimalSpawn(kind: 'sheep' | 'wolf'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (kind === 'sheep') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.setValueAtTime(620, now + 0.045);
      osc.frequency.setValueAtTime(500, now + 0.09);
      gain.gain.setValueAtTime(0.036, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    } else {
      osc.type = 'square';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.06);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.16);
      gain.gain.setValueAtTime(0.03, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    }
  }

  /** Crisp 8-bit archer / watchtower bow twang */
  public playBowTwang(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastArrowTime < 140) return;
    this.lastArrowTime = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const pitch = 0.92 + Math.random() * 0.18;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(190 * pitch, now + 0.08);
    gain.gain.setValueAtTime(0.028, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /** Subtle metallic 8-bit dwarf forge hammer ping */
  public playForgeClang(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastForgeTime < 900) return;
    this.lastForgeTime = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1180 + Math.random() * 140, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.09);
    gain.gain.setValueAtTime(0.018, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /** Eerie 8-bit bone rattle arpeggio when a skeleton rises on corrupt soil */
  public playSkeletonRise(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const notes = [311.13, 392.0, 293.66, 220.0];
    notes.forEach((f, i) => {
      const start = ctx.currentTime + i * 0.04;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.024, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.065);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.07);
    });
  }

  /** Deep fiery 8-bit growl when a Demon spawns from Infernal cracks */
  public playDemonSpawn(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.setValueAtTime(125, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(56, now + 0.34);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);

    this.playFilteredNoise(ctx, 780, 'bandpass', 0.045, 0.22);
  }

  /** Soft pulsing magnetic levitation hum for Divine Magnet */
  public playMagnetHum(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastMagnetTime < 140) return;
    this.lastMagnetTime = nowMs;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240 + Math.random() * 40, now);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.11);
    gain.gain.setValueAtTime(0.028, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  /** Quirky purple madness powder crackle */
  public playMadnessSpark(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastBrushTime < 85) return;
    this.lastBrushTime = nowMs;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    const base = 360 + Math.random() * 240;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.setValueAtTime(base * 0.72, now + 0.03);
    osc.frequency.setValueAtTime(base * 1.18, now + 0.06);
    gain.gain.setValueAtTime(0.026, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /** Radiant golden chime for Blessing & Shield spray */
  public playBlessingChime(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastBrushTime < 110) return;
    this.lastBrushTime = nowMs;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [659.25, 987.77];
    notes.forEach((f, idx) => {
      const start = now + idx * 0.03;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f * (0.96 + Math.random() * 0.08), start);
      gain.gain.setValueAtTime(0.034, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.14);
    });
  }

  /** Dramatic metallic chime + cosmic snap for Balanza del Destino */
  public playDestinyScale(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const ring = ctx.createOscillator();
    const ringGain = ctx.createGain();
    ring.type = 'triangle';
    ring.frequency.setValueAtTime(1318.5, now);
    ring.frequency.setValueAtTime(1760, now + 0.08);
    ringGain.gain.setValueAtTime(0.09, now);
    ringGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    ring.connect(ringGain);
    ringGain.connect(ctx.destination);
    ring.start(now);
    ring.stop(now + 0.58);

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(150, now + 0.12);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.72);
    subGain.gain.setValueAtTime(0.16, now + 0.12);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.76);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now + 0.12);
    sub.stop(now + 0.78);

    this.playFilteredNoise(ctx, 2200, 'bandpass', 0.08, 0.24);
  }

  /** Sci-fi 8-bit green UFO laser beam */
  public playUfoLaser(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastLaserTime < 160) return;
    this.lastLaserTime = nowMs;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.18);
    gain.gain.setValueAtTime(0.036, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  /** Colossal Titán de Magma awakening roar */
  public playMagmaTitanRoar(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.62);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.68);
    this.playFilteredNoise(ctx, 420, 'lowpass', 0.12, 0.45);
  }

  /** Heavy molten lava beam rumble while firing Titán de Magma rays */
  public playMagmaTitanLaser(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastLaserTime < 95) return;
    this.lastLaserTime = nowMs;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(195 + Math.random() * 35, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.09);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  /** Mechanical static fizz for Enjambre Nanobot */
  public playNanobotPulse(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastGooTime < 190) return;
    this.lastGooTime = nowMs;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playFilteredNoise(ctx, 1650 + Math.random() * 600, 'bandpass', 0.028, 0.08);
  }

  /** Crisp arcane cast for White Mage light bolt or Necromancer dark orb */
  public playMagicCast(kind: 'light' | 'dark'): void {
    const nowMs = performance.now();
    if (nowMs - this.lastArrowTime < 120) return;
    this.lastArrowTime = nowMs;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === 'light' ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(kind === 'light' ? 780 : 280, now);
    osc.frequency.exponentialRampToValueAtTime(kind === 'light' ? 1180 : 120, now + 0.11);
    gain.gain.setValueAtTime(0.028, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  /** Deep resonant crimson hum for Monolith pulse */
  public playMonolithPulse(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.28);
    osc.frequency.exponentialRampToValueAtTime(82, now + 0.55);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.6);
  }

  /** Joyful golden coin clink when a merchant ship completes a trade */
  public playTradeGold(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const notes = [987.77, 1318.51];
    notes.forEach((f, idx) => {
      const start = ctx.currentTime + idx * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.032, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.18);
    });
  }

  /** Majestic 8-bit fanfare when a Unique World Wonder is completed */
  public playWonderComplete(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const melody = [
      { f: 440, t: 0, d: 0.1 },
      { f: 554.37, t: 0.09, d: 0.1 },
      { f: 659.25, t: 0.18, d: 0.12 },
      { f: 880, t: 0.29, d: 0.36 },
    ];
    melody.forEach(({ f, t, d }) => {
      const start = ctx.currentTime + t;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.038, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + d);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + d + 0.02);
    });
  }

  private playFilteredNoise(
    ctx: AudioContext,
    frequency: number,
    type: BiquadFilterType,
    volume: number,
    duration: number
  ): void {
    if (!this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(frequency, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }
}

export const soundEngine = new SoundEngine();
