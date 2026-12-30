import { EngineSoundProfile, StoryMood } from '../types/game';

interface ProfileTuning {
  osc1Type: OscillatorType;
  osc2Type: OscillatorType;
  osc3Type: OscillatorType;
  baseHz: number;
  spanHz: number;
  ratio2: number;
  ratio3: number;
  filterBaseHz: number;
  filterSpanHz: number;
  filterQ: number;
  whineBaseHz: number;
  whineSpanHz: number;
  whineGain: number;
}

const PROFILE_TUNING: Record<EngineSoundProfile, ProfileTuning> = {
  'v6-hybrid': {
    osc1Type: 'sawtooth',
    osc2Type: 'sawtooth',
    osc3Type: 'triangle',
    baseHz: 74,
    spanHz: 215,
    ratio2: 1.5,
    ratio3: 2.0,
    filterBaseHz: 380,
    filterSpanHz: 2100,
    filterQ: 4.2,
    whineBaseHz: 1450,
    whineSpanHz: 2600,
    whineGain: 0.022,
  },
  'v6-high-downforce': {
    osc1Type: 'sawtooth',
    osc2Type: 'square',
    osc3Type: 'triangle',
    baseHz: 66,
    spanHz: 192,
    ratio2: 1.49,
    ratio3: 2.01,
    filterBaseHz: 320,
    filterSpanHz: 1850,
    filterQ: 4.8,
    whineBaseHz: 1200,
    whineSpanHz: 2100,
    whineGain: 0.02,
  },
  'v10-screamer': {
    osc1Type: 'sawtooth',
    osc2Type: 'sawtooth',
    osc3Type: 'sawtooth',
    baseHz: 105,
    spanHz: 310,
    ratio2: 1.5,
    ratio3: 2.5,
    filterBaseHz: 520,
    filterSpanHz: 3200,
    filterQ: 5.5,
    whineBaseHz: 0,
    whineSpanHz: 0,
    whineGain: 0,
  },
  'electric-formula': {
    osc1Type: 'sine',
    osc2Type: 'triangle',
    osc3Type: 'sine',
    baseHz: 210,
    spanHz: 920,
    ratio2: 1.5,
    ratio3: 3.0,
    filterBaseHz: 900,
    filterSpanHz: 4200,
    filterQ: 2.2,
    whineBaseHz: 850,
    whineSpanHz: 2400,
    whineGain: 0.035,
  },
  'twin-exhaust-gt': {
    osc1Type: 'sawtooth',
    osc2Type: 'square',
    osc3Type: 'sawtooth',
    baseHz: 58,
    spanHz: 175,
    ratio2: 1.25,
    ratio3: 2.0,
    filterBaseHz: 280,
    filterSpanHz: 1650,
    filterQ: 5.0,
    whineBaseHz: 980,
    whineSpanHz: 1600,
    whineGain: 0.012,
  },
  'hyper-v12': {
    osc1Type: 'sawtooth',
    osc2Type: 'sawtooth',
    osc3Type: 'sawtooth',
    baseHz: 118,
    spanHz: 345,
    ratio2: 1.5,
    ratio3: 2.0,
    filterBaseHz: 620,
    filterSpanHz: 3800,
    filterQ: 6.2,
    whineBaseHz: 1850,
    whineSpanHz: 3200,
    whineGain: 0.026,
  },
  'aurora-turbine': {
    osc1Type: 'triangle',
    osc2Type: 'sawtooth',
    osc3Type: 'sine',
    baseHz: 132,
    spanHz: 375,
    ratio2: 1.5,
    ratio3: 2.0,
    filterBaseHz: 780,
    filterSpanHz: 4400,
    filterQ: 3.4,
    whineBaseHz: 2150,
    whineSpanHz: 3600,
    whineGain: 0.042,
  },
};

class SoundEngine {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;

  // Player F1 engine nodes
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineOsc3: OscillatorNode | null = null;
  private whineOsc: OscillatorNode | null = null;
  private whineGainNode: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private activeProfile: EngineSoundProfile = 'v6-hybrid';

  // Rival car proximity hum
  private rivalOsc: OscillatorNode | null = null;
  private rivalFilter: BiquadFilterNode | null = null;
  private rivalGain: GainNode | null = null;

  // Tyre squeal, wind rush & kerb rumble nodes
  private squealSource: AudioBufferSourceNode | null = null;
  private squealFilter: BiquadFilterNode | null = null;
  private squealGain: GainNode | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private kerbOsc: OscillatorNode | null = null;
  private kerbGain: GainNode | null = null;

  // Stadium crowd noise nodes
  private crowdSource: AudioBufferSourceNode | null = null;
  private crowdFilter: BiquadFilterNode | null = null;
  private crowdGain: GainNode | null = null;
  private crowdRunning = false;

  private musicInterval: number | null = null;
  private musicStep = 0;
  private storyMusicInterval: number | null = null;
  private storyMusicStep = 0;
  private activeStoryMood: StoryMood | null = null;

  private soundVol = 0.7;
  private musicVol = 0.45;
  private isMuted = false;
  private engineRunning = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.isMuted ? 0 : this.soundVol;
      this.sfxGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.isMuted ? 0 : this.musicVol * 0.25;
      this.musicGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public unlock() {
    this.ensureContext();
  }

  public setVolumes(soundVolume: number, musicVolume: number) {
    this.soundVol = Math.max(0, Math.min(1, soundVolume / 100));
    this.musicVol = Math.max(0, Math.min(1, musicVolume / 100));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.isMuted ? 0 : this.soundVol, this.ctx.currentTime, 0.03);
    }
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(
        this.isMuted ? 0 : this.musicVol * 0.25,
        this.ctx.currentTime,
        0.05
      );
    }
  }

  public playClick() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.soundVol <= 0.01 || this.isMuted) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(540, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.045);

    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playHover() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.soundVol <= 0.01 || this.isMuted) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(780, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.022);

    gain.gain.setValueAtTime(0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.032);
  }

  public playBack() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.soundVol <= 0.01 || this.isMuted) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(165, now + 0.065);

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  public playWhoosh() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.soundVol <= 0.01 || this.isMuted) return;

    const now = ctx.currentTime;
    const duration = 0.14;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(380, now);
    filter.frequency.exponentialRampToValueAtTime(1450, now + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + duration + 0.01);
  }

  public playCountdownBeep(isGo: boolean) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.soundVol <= 0.01 || this.isMuted) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isGo ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(isGo ? 880 : 440, now);

    gain.gain.setValueAtTime(isGo ? 0.22 : 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.38 : 0.14));

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + (isGo ? 0.4 : 0.15));
  }

  public playGearShift(upshift: boolean) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.soundVol <= 0.01 || this.isMuted) return;
    if (this.activeProfile === 'electric-formula') return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(upshift ? 160 : 240, now);
    osc.frequency.exponentialRampToValueAtTime(upshift ? 70 : 110, now + 0.055);

    gain.gain.setValueAtTime(0.085, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playPitWheelGuns() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.soundVol <= 0.01 || this.isMuted) return;

    // 4 rapid pneumatic wheel-gun bursts staggered across the pit stop
    const offsets = [0.25, 0.75, 1.35, 1.9];
    offsets.forEach((delay) => {
      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(920, start);
      osc.frequency.linearRampToValueAtTime(1480, start + 0.11);
      osc.frequency.linearRampToValueAtTime(760, start + 0.22);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);

      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(start);
      osc.stop(start + 0.25);
    });
  }

  public playPitComplete() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.soundVol <= 0.01 || this.isMuted) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.setValueAtTime(990, now + 0.09);

    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playVictoryFanfare(isWinner: boolean) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.soundVol <= 0.01 || this.isMuted) return;

    const notes = isWinner ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
    notes.forEach((freq, idx) => {
      const start = ctx.currentTime + idx * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.42);

      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(start);
      osc.stop(start + 0.45);
    });
  }

  public startMenuMusic() {
    const ctx = this.ensureContext();
    if (!ctx || this.musicInterval !== null) return;

    const notes = [55, 55, 65.41, 55, 73.42, 65.41, 61.74, 55];
    this.musicInterval = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
      if (this.musicVol <= 0.01 || this.isMuted) return;

      const now = this.ctx.currentTime;
      const freq = notes[this.musicStep % notes.length];
      this.musicStep++;

      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(340, now);
      filter.frequency.exponentialRampToValueAtTime(140, now + 0.24);

      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);

      osc.start(now);
      osc.stop(now + 0.3);
    }, 320);
  }

  public stopMenuMusic() {
    if (this.musicInterval !== null) {
      window.clearInterval(this.musicInterval);
      this.musicInterval = null;
    }
  }

  public startStoryMusic(mood: StoryMood) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.activeStoryMood === mood && this.storyMusicInterval !== null) return;
    this.stopMenuMusic();
    this.stopStoryMusic();
    this.activeStoryMood = mood;
    this.storyMusicStep = 0;

    const moodConfig: Record<
      StoryMood,
      { notes: number[]; wave: OscillatorType; tempoMs: number; cutoff: number; amp: number }
    > = {
      warm: { notes: [196, 246.94, 293.66, 329.63, 293.66, 246.94], wave: 'triangle', tempoMs: 440, cutoff: 820, amp: 0.14 },
      tense: { notes: [110, 116.54, 130.81, 110, 146.83, 123.47], wave: 'sawtooth', tempoMs: 360, cutoff: 420, amp: 0.14 },
      quiet: { notes: [261.63, 329.63, 392.0, 493.88], wave: 'sine', tempoMs: 680, cutoff: 640, amp: 0.12 },
      driving: { notes: [130.81, 164.81, 196.0, 261.63, 196.0, 164.81], wave: 'sawtooth', tempoMs: 250, cutoff: 760, amp: 0.15 },
      calm: { notes: [220, 277.18, 329.63, 440, 329.63], wave: 'sine', tempoMs: 560, cutoff: 720, amp: 0.12 },
    };
    const cfg = moodConfig[mood];

    this.storyMusicInterval = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
      if (this.musicVol <= 0.01 || this.isMuted) return;

      const now = this.ctx.currentTime;
      const freq = cfg.notes[this.storyMusicStep % cfg.notes.length];
      this.storyMusicStep++;

      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = cfg.wave;
      osc.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cfg.cutoff, now);

      const dur = Math.min(0.65, (cfg.tempoMs / 1000) * 0.92);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(cfg.amp, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + dur + 0.03);
    }, cfg.tempoMs);
  }

  public stopStoryMusic() {
    if (this.storyMusicInterval !== null) {
      window.clearInterval(this.storyMusicInterval);
      this.storyMusicInterval = null;
    }
    this.activeStoryMood = null;
  }

  public playStorySting(kind: 'crash' | 'rescue' | 'styx-slowmo' | 'photo-finish' | 'podium') {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.soundVol <= 0.01 || this.isMuted) return;

    const now = ctx.currentTime;
    if (kind === 'crash') {
      // Carbon shatter metallic thump + sharp noise burst
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.42);
      g.gain.setValueAtTime(0.28, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.48);
      return;
    }

    if (kind === 'styx-slowmo') {
      // Deep time-dilation bass drop
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.65);
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.74);
      return;
    }

    const chordMap: Record<'rescue' | 'photo-finish' | 'podium', number[]> = {
      rescue: [293.66, 369.99, 440.0, 587.33],
      'photo-finish': [392.0, 493.88, 587.33, 783.99, 1046.5],
      podium: [392.0, 493.88, 587.33, 783.99],
    };
    chordMap[kind].forEach((freq, idx) => {
      const start = now + idx * 0.09;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.16, start + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.55);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(start);
      osc.stop(start + 0.6);
    });
  }

  public startEngine(profile: EngineSoundProfile = 'v6-hybrid') {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.engineRunning) return;

    this.activeProfile = profile;
    const tuning = PROFILE_TUNING[profile];

    this.engineOsc1 = ctx.createOscillator();
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc3 = ctx.createOscillator();
    this.engineFilter = ctx.createBiquadFilter();
    this.engineGain = ctx.createGain();

    this.engineOsc1.type = tuning.osc1Type;
    this.engineOsc2.type = tuning.osc2Type;
    this.engineOsc3.type = tuning.osc3Type;
    this.engineOsc1.frequency.value = tuning.baseHz;
    this.engineOsc2.frequency.value = tuning.baseHz * tuning.ratio2;
    this.engineOsc3.frequency.value = tuning.baseHz * tuning.ratio3;

    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = tuning.filterBaseHz;
    this.engineFilter.Q.value = tuning.filterQ;

    this.engineGain.gain.value = 0.05;

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineOsc3.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.sfxGain);

    this.engineOsc1.start();
    this.engineOsc2.start();
    this.engineOsc3.start();

    if (tuning.whineGain > 0) {
      this.whineOsc = ctx.createOscillator();
      this.whineGainNode = ctx.createGain();
      this.whineOsc.type = 'sine';
      this.whineOsc.frequency.value = tuning.whineBaseHz;
      this.whineGainNode.gain.value = 0.002;
      this.whineOsc.connect(this.whineGainNode);
      this.whineGainNode.connect(this.sfxGain);
      this.whineOsc.start();
    }

    // Rival car nearby pass-by hum
    this.rivalOsc = ctx.createOscillator();
    this.rivalFilter = ctx.createBiquadFilter();
    this.rivalGain = ctx.createGain();
    this.rivalOsc.type = 'sawtooth';
    this.rivalOsc.frequency.value = 140;
    this.rivalFilter.type = 'lowpass';
    this.rivalFilter.frequency.value = 650;
    this.rivalGain.gain.value = 0;
    this.rivalOsc.connect(this.rivalFilter);
    this.rivalFilter.connect(this.rivalGain);
    this.rivalGain.connect(this.sfxGain);
    this.rivalOsc.start();

    // Shared white/pink noise buffer for tyre squeal & aero wind rush
    const fxLen = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, fxLen, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < fxLen; i++) {
      nd[i] = (Math.random() * 2 - 1) * 0.65;
    }

    this.squealSource = ctx.createBufferSource();
    this.squealSource.buffer = noiseBuf;
    this.squealSource.loop = true;
    this.squealFilter = ctx.createBiquadFilter();
    this.squealFilter.type = 'bandpass';
    this.squealFilter.frequency.value = 1480;
    this.squealFilter.Q.value = 6.5;
    this.squealGain = ctx.createGain();
    this.squealGain.gain.value = 0;
    this.squealSource.connect(this.squealFilter);
    this.squealFilter.connect(this.squealGain);
    this.squealGain.connect(this.sfxGain);
    this.squealSource.start();

    this.windSource = ctx.createBufferSource();
    this.windSource.buffer = noiseBuf;
    this.windSource.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 420;
    this.windFilter.Q.value = 0.85;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.windSource.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.sfxGain);
    this.windSource.start();

    this.kerbOsc = ctx.createOscillator();
    this.kerbOsc.type = 'triangle';
    this.kerbOsc.frequency.value = 54;
    this.kerbGain = ctx.createGain();
    this.kerbGain.gain.value = 0;
    this.kerbOsc.connect(this.kerbGain);
    this.kerbGain.connect(this.sfxGain);
    this.kerbOsc.start();

    this.engineRunning = true;
  }

  public updateEngine(rpmRatio: number, throttle: number, isPitting = false) {
    if (
      !this.engineRunning ||
      !this.ctx ||
      !this.engineOsc1 ||
      !this.engineOsc2 ||
      !this.engineOsc3 ||
      !this.engineFilter ||
      !this.engineGain
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const tuning = PROFILE_TUNING[this.activeProfile];
    const clampedRpm = isPitting ? 0.14 : Math.max(0.08, Math.min(1, rpmRatio));
    const baseFreq = tuning.baseHz + clampedRpm * tuning.spanHz;

    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.035);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * tuning.ratio2, now, 0.035);
    this.engineOsc3.frequency.setTargetAtTime(baseFreq * tuning.ratio3, now, 0.035);

    const cutoff =
      tuning.filterBaseHz + clampedRpm * tuning.filterSpanHz + throttle * 420;
    this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.045);

    const targetGain = isPitting
      ? 0.03
      : 0.048 + clampedRpm * 0.075 + throttle * 0.032;
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.04);

    if (this.whineOsc && this.whineGainNode) {
      this.whineOsc.frequency.setTargetAtTime(
        tuning.whineBaseHz + clampedRpm * tuning.whineSpanHz,
        now,
        0.04
      );
      this.whineGainNode.gain.setTargetAtTime(
        isPitting ? 0.002 : tuning.whineGain * (0.25 + clampedRpm * 0.75) * (0.5 + throttle * 0.5),
        now,
        0.05
      );
    }
  }

  public updateNearbyRival(proximityRatio: number, rivalProfile: EngineSoundProfile) {
    if (!this.engineRunning || !this.ctx || !this.rivalOsc || !this.rivalGain) return;
    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1, proximityRatio));
    const tuning = PROFILE_TUNING[rivalProfile];
    this.rivalOsc.type = tuning.osc1Type;
    this.rivalOsc.frequency.setTargetAtTime(tuning.baseHz + tuning.spanHz * (0.55 + clamped * 0.3), now, 0.06);
    this.rivalGain.gain.setTargetAtTime(clamped * 0.045, now, 0.08);
  }

  public playThunder() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.soundVol <= 0.01 || this.isMuted) return;
    const now = ctx.currentTime;
    const dur = 2.2;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.85));
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(110, now);
    filter.frequency.exponentialRampToValueAtTime(38, now + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
  }

  public updateSurfaceAudio(
    speedKmh: number,
    slipStrength: number,
    kerbIntensity: number,
    isWet: boolean,
    rainIntensity = 0,
    windSpeed = 3.5,
    wetness = 0
  ) {
    if (!this.engineRunning || !this.ctx) return;
    const now = this.ctx.currentTime;
    const speedRatio = Math.max(0, Math.min(1, speedKmh / 350));

    if (this.squealFilter && this.squealGain) {
      const clampedSlip = Math.max(0, Math.min(1, slipStrength));
      const wetScale = isWet ? 0.35 : 1.0;
      const waterHiss = wetness * speedRatio * 0.028;
      this.squealFilter.frequency.setTargetAtTime(
        isWet ? 960 + clampedSlip * 420 : 1280 + clampedSlip * 560,
        now,
        0.04
      );
      this.squealGain.gain.setTargetAtTime(clampedSlip * 0.085 * wetScale + waterHiss, now, 0.04);
    }

    if (this.windFilter && this.windGain) {
      const rainWindGain = rainIntensity * 0.042 + Math.min(1, windSpeed / 22) * 0.022;
      this.windFilter.frequency.setTargetAtTime(
        360 + speedRatio * 1250 + rainIntensity * 450,
        now,
        0.06
      );
      this.windGain.gain.setTargetAtTime(
        speedRatio * speedRatio * 0.065 + rainWindGain,
        now,
        0.06
      );
    }

    if (this.engineFilter && rainIntensity > 0.35) {
      this.engineFilter.frequency.setTargetAtTime(
        Math.max(400, this.engineFilter.frequency.value * (1 - rainIntensity * 0.12)),
        now,
        0.12
      );
    }

    if (this.kerbOsc && this.kerbGain) {
      const kAmp = Math.max(0, Math.min(1, kerbIntensity));
      this.kerbOsc.frequency.setTargetAtTime(42 + speedRatio * 34, now, 0.03);
      this.kerbGain.gain.setTargetAtTime(kAmp * 0.14, now, 0.03);
    }
  }

  public stopEngine() {
    if (!this.engineRunning) return;
    try {
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      this.engineOsc3?.stop();
      this.whineOsc?.stop();
      this.rivalOsc?.stop();
      this.squealSource?.stop();
      this.windSource?.stop();
      this.kerbOsc?.stop();
      this.engineOsc1?.disconnect();
      this.engineOsc2?.disconnect();
      this.engineOsc3?.disconnect();
      this.whineOsc?.disconnect();
      this.whineGainNode?.disconnect();
      this.engineFilter?.disconnect();
      this.engineGain?.disconnect();
      this.rivalOsc?.disconnect();
      this.rivalFilter?.disconnect();
      this.rivalGain?.disconnect();
      this.squealSource?.disconnect();
      this.squealFilter?.disconnect();
      this.squealGain?.disconnect();
      this.windSource?.disconnect();
      this.windFilter?.disconnect();
      this.windGain?.disconnect();
      this.kerbOsc?.disconnect();
      this.kerbGain?.disconnect();
    } catch {
      // Ignore already-stopped nodes
    }
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineOsc3 = null;
    this.whineOsc = null;
    this.whineGainNode = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.rivalOsc = null;
    this.rivalFilter = null;
    this.rivalGain = null;
    this.squealSource = null;
    this.squealFilter = null;
    this.squealGain = null;
    this.windSource = null;
    this.windFilter = null;
    this.windGain = null;
    this.kerbOsc = null;
    this.kerbGain = null;
    this.engineRunning = false;
  }

  public startCrowd() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || this.crowdRunning) return;

    // 3-second seamless pink/stadium noise buffer
    const length = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
      b6 = white * 0.115926;
    }

    this.crowdSource = ctx.createBufferSource();
    this.crowdSource.buffer = buffer;
    this.crowdSource.loop = true;

    this.crowdFilter = ctx.createBiquadFilter();
    this.crowdFilter.type = 'bandpass';
    this.crowdFilter.frequency.value = 620;
    this.crowdFilter.Q.value = 0.75;

    this.crowdGain = ctx.createGain();
    this.crowdGain.gain.value = 0.025;

    this.crowdSource.connect(this.crowdFilter);
    this.crowdFilter.connect(this.crowdGain);
    this.crowdGain.connect(this.sfxGain);
    this.crowdSource.start();
    this.crowdRunning = true;
  }

  public updateCrowd(cheerIntensity: number) {
    if (!this.crowdRunning || !this.ctx || !this.crowdFilter || !this.crowdGain) return;
    const now = this.ctx.currentTime;
    const clamped = Math.max(0.15, Math.min(1, cheerIntensity));
    this.crowdFilter.frequency.setTargetAtTime(480 + clamped * 680, now, 0.18);
    this.crowdGain.gain.setTargetAtTime(0.02 + clamped * 0.11, now, 0.18);
  }

  public stopCrowd() {
    if (!this.crowdRunning) return;
    try {
      this.crowdSource?.stop();
      this.crowdSource?.disconnect();
      this.crowdFilter?.disconnect();
      this.crowdGain?.disconnect();
    } catch {
      // Ignore already-stopped nodes
    }
    this.crowdSource = null;
    this.crowdFilter = null;
    this.crowdGain = null;
    this.crowdRunning = false;
  }
}

export const soundEngine = new SoundEngine();
