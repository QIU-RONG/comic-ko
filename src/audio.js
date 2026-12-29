export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
    this.windBuffer = null;
    this.windSrc = null;
    this.windFilter = null;
    this.windGain = null;
    this.windLfo = null;
    this.ambienceMode = 'quiet';
    this.muted = false;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.bgmActive = false;
    this.currentTrack = 'rooftop';
    this._playingTrack = null;
    this.bgmPreference = 'auto';
    this.dangerMode = false;
    this.bgmVolume = 0.7;
    this.sfxVolume = 1.0;
    this._nextNoteTime = 0;
    this._scheduleAheadSec = 0.1;
    this._lookaheadMs = 25;
    this.masterGain = null;
    this.compressor = null;
    this.bgmGain = null;
    this.bgmDuckGain = null;
    this.sfxGain = null;
    this.impactBus = null;
    this.impactEq = null;
    this.impactShaper = null;
    this.impactGain = null;
    this._duckUntil = 0;
    this._duckDepth = 1.0;
  }

  _makeSaturationCurve(drive = 2.4) {
    const n = 1024;
    const curve = new Float32Array(n);
    const norm = Math.tanh(drive);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / (n - 1) - 1;
      curve[i] = Math.tanh(x * drive) / norm;
    }
    return curve;
  }

  unlock() {
    if (!this.ctx) {
      const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!AC) return;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.68;
      if (typeof this.ctx.createDynamicsCompressor === 'function') {
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -2;
        this.compressor.knee.value = 6;
        this.compressor.ratio.value = 8;
        this.compressor.attack.value = 0.006;
        this.compressor.release.value = 0.09;
        this.masterGain.connect(this.compressor);
        this.compressor.connect(this.ctx.destination);
      } else {
        this.masterGain.connect(this.ctx.destination);
      }
      this.bgmDuckGain = this.ctx.createGain();
      this.bgmDuckGain.gain.value = 1.0;
      this.bgmDuckGain.connect(this.masterGain);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = this._effectiveBgmGain();
      this.bgmGain.connect(this.bgmDuckGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this._effectiveSfxGain();
      this.sfxGain.connect(this.masterGain);

      // 独立街机打击总线：中高频存在感 EQ + 暖饱和 WaveShaper，大幅提升人耳感知响度与穿透力
      this.impactBus = this.ctx.createGain();
      this.impactBus.gain.value = 1.0;
      let impactTail = this.impactBus;
      if (typeof this.ctx.createBiquadFilter === 'function') {
        this.impactEq = this.ctx.createBiquadFilter();
        this.impactEq.type = 'peaking';
        this.impactEq.frequency.value = 1850;
        this.impactEq.Q.value = 0.75;
        this.impactEq.gain.value = 6.5;
        impactTail.connect(this.impactEq);
        impactTail = this.impactEq;
      }
      if (typeof this.ctx.createWaveShaper === 'function') {
        this.impactShaper = this.ctx.createWaveShaper();
        this.impactShaper.curve = this._makeSaturationCurve(2.0);
        this.impactShaper.oversample = '2x';
        impactTail.connect(this.impactShaper);
        impactTail = this.impactShaper;
      }
      this.impactGain = this.ctx.createGain();
      this.impactGain.gain.value = 0.72;
      impactTail.connect(this.impactGain);
      this.impactGain.connect(this.sfxGain);

      this.noiseBuffer = this._createNoiseBuffer();
      this.windBuffer = this._createWindBuffer();
      this._ensureWindAmbience();
    }
    if (this.ctx.state !== 'running') {
      this.ctx.resume().catch(() => {});
    }
    this._applyAmbienceMode();
  }

  _effectiveBgmGain() {
    return Math.max(0, Math.min(1.3, this.bgmVolume * 1.05));
  }

  _effectiveSfxGain() {
    return Math.max(0, Math.min(1.8, this.sfxVolume * 1.15));
  }

  setBgmVolume(vol) {
    const n = Number(vol);
    this.bgmVolume = Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.7;
    if (this.bgmGain && this.ctx) {
      this.bgmGain.gain.setTargetAtTime(this._effectiveBgmGain(), this.ctx.currentTime, 0.02);
    }
  }

  setSfxVolume(vol) {
    const n = Number(vol);
    this.sfxVolume = Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 1.0;
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this._effectiveSfxGain(), this.ctx.currentTime, 0.02);
    }
  }

  _duckBgm(depth = 0.32, holdSec = 0.30, releaseSec = 0.25) {
    if (!this.ctx || !this.bgmDuckGain) return;
    const now = this.ctx.currentTime;
    const targetDepth = Math.max(0.05, depth);
    // 避免较轻的打击微闪避打断正在进行的重度闪避（如超杀闪光 / KO）
    if (now < this._duckUntil && targetDepth > this._duckDepth + 0.05) return;
    const g = this.bgmDuckGain.gain;
    const endTime = now + 0.012 + holdSec + releaseSec;
    this._duckUntil = now + 0.012 + holdSec;
    this._duckDepth = targetDepth;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(targetDepth, now + 0.012);
    g.setValueAtTime(targetDepth, now + 0.012 + holdSec);
    g.linearRampToValueAtTime(1.0, endTime);
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.68, this.ctx.currentTime, 0.02);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  _createWindBuffer() {
    const length = Math.floor(this.ctx.sampleRate * 2.4);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99 * b0 + white * 0.04;
      b1 = 0.92 * b1 + white * 0.08;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1) * 1.8));
    }
    return buffer;
  }

  _ensureWindAmbience() {
    if (!this.ctx || !this.windBuffer || this.windSrc) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.windBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 390;
    filter.Q.value = 0.85;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.0001;

    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.17;
    lfoGain.gain.value = 95;
    lfo.connect(lfoGain).connect(filter.frequency);

    src.connect(filter).connect(gain).connect(this.sfxGain || this.masterGain);
    src.start();
    lfo.start();

    this.windSrc = src;
    this.windFilter = filter;
    this.windGain = gain;
    this.windLfo = lfo;
  }

  setAmbienceLevel(mode = 'quiet') {
    if (this.ambienceMode === mode) return;
    this.ambienceMode = mode;
    this._applyAmbienceMode();
  }

  _applyAmbienceMode() {
    if (!this.ctx || !this.windGain || !this.windFilter) return;
    const now = this.ctx.currentTime;
    let targetGain = 0.038;
    let targetFreq = 380;
    if (this.ambienceMode === 'off') {
      targetGain = 0.0001;
    } else if (this.ambienceMode === 'combat') {
      targetGain = 0.0095;
      targetFreq = 340;
    } else if (this.ambienceMode === 'decider') {
      targetGain = 0.015;
      targetFreq = 460;
    }
    this.windGain.gain.setTargetAtTime(targetGain, now, 0.25);
    this.windFilter.frequency.setTargetAtTime(targetFreq, now, 0.35);
  }

  _createNoiseBuffer() {
    const length = this.ctx.sampleRate * 0.6;
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  _noise(duration, filterType, freq, q, gainVal, startDelay = 0, holdSec = 0, targetBus = null) {
    if (!this.ctx || this.muted || !this.noiseBuffer) return;
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    const t = this.ctx.currentTime + startDelay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t);
    filter.Q.value = q;

    const g = this.ctx.createGain();
    const peak = Math.max(0.002, gainVal);
    const hold = Math.max(0, Math.min(duration * 0.45, holdSec));
    g.gain.setValueAtTime(peak, t);
    if (hold > 0) {
      g.gain.setValueAtTime(peak, t + hold);
    }
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);

    src.connect(filter).connect(g).connect(targetBus || this.sfxGain || this.masterGain);
    src.start(t);
    src.stop(t + duration + 0.01);
  }

  _tone(type, f1, f2, duration, gainVal, startDelay = 0, holdSec = 0, targetBus = null) {
    if (!this.ctx || this.muted) return;
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    const t = this.ctx.currentTime + startDelay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f1, t);
    if (f2 !== f1) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + duration);
    }
    const g = this.ctx.createGain();
    const peak = Math.max(0.002, gainVal);
    const hold = Math.max(0, Math.min(duration * 0.45, holdSec));
    g.gain.setValueAtTime(peak, t);
    if (hold > 0) {
      g.gain.setValueAtTime(peak, t + hold);
    }
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(g).connect(targetBus || this.sfxGain || this.masterGain);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  /** 街机级五层命中音效（走独立饱和+存在感 EQ 打击总线）：脆裂抽打 + 冲击下扫 + 拳肉中低频 + 次低频震动 + 元素材质 */
  playHit(level = 'light', element = 'fire') {
    if (!this.ctx || this.muted) return;
    const bus = this.impactBus || this.sfxGain || this.masterGain;
    const isHeavy = level === 'heavy' || level === 'counter' || level === 'super' || level === 'ko';
    const power = level === 'ko' ? 1.40 : level === 'super' ? 1.24 : level === 'counter' ? 1.14 : level === 'heavy' ? 1.00 : 0.62;

    // 所有命中均触发对应深度的 BGM 侧链让位，确保连段中每一拳都能清晰切开配乐
    if (level === 'ko') {
      this._duckBgm(0.20, 0.38, 0.32);
    } else if (level === 'super') {
      this._duckBgm(0.32, 0.12, 0.24);
    } else if (level === 'counter') {
      this._duckBgm(0.40, 0.09, 0.20);
    } else if (isHeavy) {
      this._duckBgm(0.48, 0.07, 0.18);
    } else {
      this._duckBgm(0.74, 0.03, 0.10);
    }

    // 1. 高穿透力“抽打 / 劈啪”瞬态（宽高通噪声，能量直击 1k–5kHz 人耳敏感区）
    this._noise(isHeavy ? 0.155 : 0.095, 'highpass', isHeavy ? 820 : 1250, 0.7, 0.72 * power, 0, isHeavy ? 0.028 : 0.016, bus);

    // 2. 街机硬核冲击下扫（模拟拳脚撞击瞬间的“啪/嚓”脆头）
    this._tone('sawtooth', isHeavy ? 1680 : 2100, isHeavy ? 155 : 240, isHeavy ? 0.078 : 0.048, 0.44 * power, 0, isHeavy ? 0.012 : 0.008, bus);

    // 3. 拳肉胸腔实打中低频（220–260Hz 起扫，笔记本扬声器与普通耳机均能响亮还原“砰！”）
    this._tone('triangle', isHeavy ? 230 : 275, isHeavy ? 56 : 82, isHeavy ? 0.22 : 0.125, 0.78 * power, 0, isHeavy ? 0.032 : 0.016, bus);
    this._tone('square', isHeavy ? 320 : 390, isHeavy ? 96 : 140, isHeavy ? 0.11 : 0.068, 0.34 * power, 0, isHeavy ? 0.018 : 0.010, bus);

    // 4. 重击次低频下潜（适度衬底，避免压死中高频）
    if (isHeavy) {
      this._tone('sine', 96, 36, 0.26, 0.48 * power, 0, 0.03, bus);
    }

    // 5. 元素材质层
    if (element === 'fire') {
      this._noise(isHeavy ? 0.26 : 0.13, 'bandpass', isHeavy ? 1150 : 1450, 0.8, 0.50 * power, 0.012, isHeavy ? 0.03 : 0.014, bus);
    } else if (element === 'wind') {
      this._noise(0.16, 'highpass', 2400, 0.9, 0.48 * power, 0, 0.018, bus);
      this._tone('sawtooth', 920, 1780, 0.095, 0.24 * power, 0, 0.012, bus);
    } else if (element === 'earth') {
      this._tone('triangle', 145, 38, 0.32, 0.66 * power, 0, 0.036, bus);
      this._noise(0.24, 'lowpass', 780, 0.75, 0.58 * power, 0, 0.028, bus);
    } else if (element === 'shadow') {
      this._tone('sawtooth', 520, 125, 0.17, 0.34 * power, 0, 0.018, bus);
      this._tone('square', 740, 190, 0.14, 0.26 * power, 0.016, 0.014, bus);
    }

    if (level === 'counter') {
      this._tone('square', 880, 1320, 0.095, 0.36, 0, 0.018, bus);
      this._tone('square', 1320, 1760, 0.125, 0.32, 0.042, 0.020, bus);
    }
    if (level === 'ko') {
      this._noise(0.52, 'lowpass', 1100, 0.65, 0.72, 0.02, 0.06, bus);
      this._tone('sawtooth', 210, 42, 0.58, 0.56, 0, 0.05, bus);
    }
  }

  playBlock() {
    const bus = this.impactBus || this.sfxGain || this.masterGain;
    this._duckBgm(0.76, 0.025, 0.09);
    // 清脆硬朗的“咔铛！”护腕/金属硬架声，与打中肉体的“砰啪！”明显区分
    this._noise(0.085, 'highpass', 1650, 0.9, 0.62, 0, 0.014, bus);
    this._tone('square', 720, 310, 0.085, 0.42, 0, 0.014, bus);
    this._tone('triangle', 1240, 560, 0.075, 0.36, 0, 0.010, bus);
  }

  playGuardBreak() {
    const bus = this.impactBus || this.sfxGain || this.masterGain;
    this._duckBgm(0.38, 0.15, 0.24);
    this._noise(0.36, 'highpass', 1400, 0.8, 0.82, 0, 0.04, bus);
    this._tone('sawtooth', 680, 92, 0.38, 0.64, 0, 0.03, bus);
    this._tone('square', 1120, 260, 0.26, 0.42, 0.025, 0.022, bus);
  }

  playWhiff(heavy = false) {
    this._noise(heavy ? 0.135 : 0.08, 'bandpass', heavy ? 1050 : 1950, 1.5, heavy ? 0.38 : 0.24, 0, heavy ? 0.014 : 0.008);
  }

  playThrow() {
    const bus = this.impactBus || this.sfxGain || this.masterGain;
    this._duckBgm(0.55, 0.06, 0.16);
    this._tone('triangle', 260, 540, 0.13, 0.52, 0, 0.018, bus);
    this._noise(0.22, 'bandpass', 950, 0.85, 0.64, 0.05, 0.025, bus);
  }

  playThrowTech() {
    const bus = this.impactBus || this.sfxGain || this.masterGain;
    this._duckBgm(0.52, 0.06, 0.16);
    this._noise(0.11, 'highpass', 2100, 1.2, 0.68, 0, 0.018, bus);
    this._tone('square', 1020, 1620, 0.095, 0.42, 0, 0.014, bus);
    this._tone('triangle', 640, 340, 0.14, 0.42, 0.028, 0.014, bus);
  }

  playGuardCancel() {
    const bus = this.impactBus || this.sfxGain || this.masterGain;
    this._duckBgm(0.42, 0.12, 0.22);
    this._noise(0.22, 'highpass', 1100, 0.9, 0.72, 0, 0.026, bus);
    this._tone('sawtooth', 240, 62, 0.30, 0.70, 0, 0.03, bus);
    this._tone('square', 840, 1380, 0.12, 0.38, 0.018, 0.018, bus);
  }

  playPunish() {
    const bus = this.impactBus || this.sfxGain || this.masterGain;
    this._noise(0.14, 'highpass', 1900, 1.1, 0.66, 0, 0.02, bus);
    this._tone('square', 880, 1320, 0.11, 0.40, 0, 0.016, bus);
    this._tone('square', 1320, 1760, 0.14, 0.36, 0.042, 0.018, bus);
  }

  playFootstep(heavy = false) {
    this._tone('sine', heavy ? 86 : 120, heavy ? 32 : 48, heavy ? 0.11 : 0.065, heavy ? 0.36 : 0.18);
    this._noise(heavy ? 0.07 : 0.04, 'lowpass', heavy ? 420 : 720, 1.0, heavy ? 0.24 : 0.11);
  }

  playJump(heavy = false) {
    this._tone('sine', heavy ? 92 : 132, heavy ? 170 : 240, heavy ? 0.095 : 0.07, heavy ? 0.26 : 0.16);
    this._noise(heavy ? 0.08 : 0.055, 'bandpass', heavy ? 620 : 980, 1.3, heavy ? 0.16 : 0.11);
  }

  playDashScrape() {
    this._noise(0.075, 'bandpass', 2100, 2.4, 0.18);
  }

  playRecovery() {
    this._noise(0.09, 'bandpass', 1350, 1.8, 0.22);
    this._tone('triangle', 340, 620, 0.09, 0.16);
  }

  playRoll() {
    this._noise(0.14, 'bandpass', 650, 1.8, 0.22);
  }

  playProjectile(element = 'fire') {
    if (element === 'wind') {
      this._noise(0.17, 'bandpass', 2400, 2.4, 0.36, 0, 0.012);
      this._tone('triangle', 980, 420, 0.16, 0.28);
    } else if (element === 'earth') {
      this._tone('sine', 95, 32, 0.26, 0.58, 0, 0.02);
      this._noise(0.22, 'lowpass', 520, 0.9, 0.48, 0, 0.018);
    } else if (element === 'shadow') {
      this._tone('sawtooth', 320, 680, 0.14, 0.28);
      this._tone('square', 210, 120, 0.18, 0.24);
    } else {
      this._noise(0.21, 'lowpass', 1450, 1.1, 0.40, 0, 0.016);
      this._tone('sawtooth', 260, 120, 0.18, 0.26);
    }
  }

  playSuperFlash() {
    this._duckBgm(0.32, 0.30, 0.25);
    this._tone('sawtooth', 220, 880, 0.18, 0.36);
    this._tone('square', 440, 1760, 0.24, 0.24, 0.06);
    this._noise(0.32, 'bandpass', 1400, 0.9, 0.48, 0, 0.025);
    this._tone('sine', 90, 35, 0.38, 0.62, 0, 0.03);
  }

  playBadge() {
    this._tone('square', 587, 880, 0.08, 0.14);
    this._tone('square', 880, 1174, 0.12, 0.12, 0.06);
  }

  playUi(type = 'click') {
    if (type === 'confirm') {
      this._tone('square', 523, 784, 0.08, 0.13);
      this._tone('square', 784, 1046, 0.11, 0.12, 0.055);
    } else if (type === 'back') {
      this._tone('triangle', 420, 240, 0.08, 0.12);
    } else {
      this._tone('triangle', 660, 820, 0.045, 0.10);
    }
  }

  playAnnounce(type = 'fight') {
    if (type === 'round') {
      this._tone('sawtooth', 196, 196, 0.14, 0.22);
      this._tone('sawtooth', 262, 262, 0.22, 0.24, 0.14);
    } else if (type === 'fight') {
      this._tone('square', 392, 523, 0.12, 0.26);
      this._tone('sawtooth', 523, 784, 0.22, 0.28, 0.08);
      this._noise(0.16, 'bandpass', 1600, 1.0, 0.28);
    } else if (type === 'ko') {
      this._duckBgm(0.28, 0.34, 0.28);
      this._tone('sawtooth', 330, 82, 0.48, 0.42);
      this._tone('sine', 110, 32, 0.55, 0.65);
      this._noise(0.42, 'lowpass', 900, 0.7, 0.5);
    }
  }

  setDanger(flag) {
    this.setDangerMode(Boolean(flag));
  }

  setDangerMode(flag) {
    if (this.dangerMode !== flag) {
      this.dangerMode = flag;
    }
  }

  setBgmPreference(pref = 'auto') {
    const valid = pref === 'auto' || Boolean(BGM_TRACKS[pref]);
    const next = valid ? pref : 'auto';
    if (this.bgmPreference === next) return;
    const prevEffective = this.getActiveTrackId();
    this.bgmPreference = next;
    const nextEffective = this.getActiveTrackId();
    if (this.bgmActive && prevEffective !== nextEffective) {
      this.bgmStep = 0;
      this._restartBgmInterval();
    }
  }

  getActiveTrackId() {
    if (this.bgmPreference && this.bgmPreference !== 'auto' && BGM_TRACKS[this.bgmPreference]) {
      return this.bgmPreference;
    }
    return BGM_TRACKS[this.currentTrack] ? this.currentTrack : 'rooftop';
  }

  setBgmTrack(trackId = 'rooftop') {
    const next = BGM_TRACKS[trackId] ? trackId : 'rooftop';
    const prevEffective = this.getActiveTrackId();
    this.currentTrack = next;
    const nextEffective = this.getActiveTrackId();
    if (this.bgmActive && prevEffective !== nextEffective) {
      this.bgmStep = 0;
      this._restartBgmInterval();
    }
  }

  startBgm(trackId = null) {
    this.unlock();
    if (trackId && BGM_TRACKS[trackId]) {
      this.currentTrack = trackId;
    }
    const targetTrack = this.getActiveTrackId();
    if (this.bgmActive && this._playingTrack === targetTrack) return;
    this.bgmActive = true;
    this.bgmStep = 0;
    this._restartBgmInterval();
  }

  _midiHz(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  _synthVoice(type, freq, duration, gainVal, opts = {}) {
    const targetBus = opts.bus || this.bgmGain;
    if (!this.ctx || this.muted || !targetBus || freq <= 0) return;
    const t = Number.isFinite(opts.atTime) ? opts.atTime : this.ctx.currentTime + (opts.delay || 0);
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (opts.detune) osc.detune.setValueAtTime(opts.detune, t);
    if (opts.freqEnd && opts.freqEnd !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd), t + duration);
    }

    const filter = this.ctx.createBiquadFilter();
    filter.type = opts.filterType || 'lowpass';
    const fStart = opts.filterFreq || 2600;
    const fEnd = opts.filterEnd || Math.max(220, fStart * 0.45);
    filter.frequency.setValueAtTime(fStart, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, fEnd), t + duration);
    filter.Q.value = opts.q || 1.2;

    const g = this.ctx.createGain();
    const atk = Math.min(duration * 0.4, opts.attack || 0.008);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainVal, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    osc.connect(filter).connect(g).connect(targetBus);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  _chord(notes, duration, gainVal, opts = {}) {
    if (!notes || !notes.length) return;
    const per = gainVal / Math.sqrt(notes.length);
    for (let i = 0; i < notes.length; i++) {
      this._synthVoice(opts.type || 'triangle', this._midiHz(notes[i]) * (opts.pitchMul || 1), duration, per, opts);
    }
  }

  _bgmNoise(duration, filterType, freq, q, gainVal, delay = 0, opts = {}) {
    const targetBus = opts.bus || this.bgmGain;
    if (!this.ctx || this.muted || !this.noiseBuffer || !targetBus) return;
    const t = Number.isFinite(opts.atTime) ? opts.atTime : this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t);
    filter.Q.value = q;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    src.connect(filter).connect(g).connect(targetBus);
    src.start(t);
    src.stop(t + duration + 0.015);
  }

  playVictoryFanfare() {
    this.unlock();
    if (!this.ctx || this.muted) return;
    this._duckBgm(0.28, 0.45, 0.30);
    const bus = this.sfxGain || this.masterGain;
    const notes = [
      { m: 60, d: 0.14, t: 0.0 },
      { m: 64, d: 0.14, t: 0.12 },
      { m: 67, d: 0.18, t: 0.24 },
      { m: 72, d: 0.62, t: 0.40 },
    ];
    for (const n of notes) {
      const hz = this._midiHz(n.m);
      this._synthVoice('sawtooth', hz, n.d, 0.16, { delay: n.t, filterFreq: 3200, filterEnd: 950, q: 1.5, bus });
      this._synthVoice('triangle', hz * 0.5, n.d, 0.12, { delay: n.t, filterFreq: 1600, filterEnd: 600, bus });
    }
    this._chord([60, 64, 67, 72], 0.72, 0.16, { delay: 0.40, type: 'sawtooth', filterFreq: 2400, filterEnd: 620, bus });
    this._bgmNoise(0.36, 'highpass', 5200, 0.8, 0.08, 0.40, { bus });
  }

  _scheduleBgmStep(stepIndex, atTime, trackId, track, dangerBoost, pitchMul) {
    const step = stepIndex % 64;
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const loopIdx = Math.floor(stepIndex / 64) % 2;
    const isEvenLoop = loopIdx === 1;
    const isFillZone = isEvenLoop && bar === 3 && s >= 12;

    // 1. 鼓组（偶数遍第 4 小节末尾追加过门）
    const intenseTrack = trackId === 'rooftop' || trackId === 'boss';
    const fillKick = isFillZone && intenseTrack && (s === 12 || s === 14);
    const fillSnare = isFillZone && (intenseTrack ? (s >= 12) : (s === 13 || s === 15));
    if (track.kick[s] || (dangerBoost && track.dangerKick?.[s]) || fillKick) {
      this._synthVoice('sine', track.kickFreq || 138, 0.12, track.kickGain || 0.24, {
        atTime,
        freqEnd: 36,
        filterFreq: 520,
        filterEnd: 140,
        attack: 0.002,
      });
    }
    if (track.snare[s] || fillSnare) {
      const fillVel = fillSnare && !track.snare[s] ? (intenseTrack ? 0.75 + (s - 12) * 0.08 : 0.7) : 1.0;
      this._bgmNoise(track.snareDur || 0.09, 'bandpass', (track.snareFreq || 1800) + (fillSnare ? (s - 12) * 140 : 0), 0.9, (track.snareGain || 0.14) * fillVel, 0, { atTime });
      this._synthVoice('triangle', fillSnare ? 170 + (s - 12) * 28 : 190, 0.06, 0.09 * fillVel, { atTime, freqEnd: 95, filterFreq: 900, attack: 0.002 });
    }
    if (track.hat[s] && !isFillZone) {
      const openHat = track.hat[s] === 2;
      this._bgmNoise(openHat ? 0.11 : 0.032, 'highpass', openHat ? 5800 : 7200, 0.9, openHat ? 0.06 : 0.042, 0, { atTime });
    }

    // 2. 贝斯轨（按小节变奏）
    const bassNote = track.bass[bar]?.[s] || 0;
    if (bassNote > 0) {
      this._synthVoice(track.bassWave || 'sawtooth', this._midiHz(bassNote) * pitchMul, track.bassDur || 0.14, track.bassGain || 0.11, {
        atTime,
        filterFreq: track.bassFilter || 1150,
        filterEnd: 220,
        q: 2.2,
      });
    }

    // 3. 和弦 Pad / 铜管点缀（每小节重拍或切分拍）
    const chordHit = track.chords?.[bar]?.[s];
    if (chordHit) {
      this._chord(chordHit, track.chordDur || 0.36, track.chordGain || 0.075, {
        atTime,
        type: track.chordWave || 'triangle',
        filterFreq: track.chordFilter || 1650,
        filterEnd: 460,
        pitchMul,
        attack: 0.014,
      });
    }

    // 4. 主旋律 / 琶音轨（奇偶遍呼吸感：热血曲目偶遍副歌抬高八度，轻快曲目偶遍第 2 小节留白）
    let leadNote = track.lead[bar]?.[s] || 0;
    let leadGainMul = 1.0;
    if (leadNote > 0 && isEvenLoop) {
      if (intenseTrack && (bar === 2 || bar === 3)) {
        leadNote += 12;
        leadGainMul = 0.86;
      } else if (!intenseTrack && bar === 1 && s >= 8) {
        leadNote = 0;
      }
    }
    if (leadNote > 0) {
      this._synthVoice(track.leadWave || 'square', this._midiHz(leadNote) * pitchMul, track.leadDur || 0.13, (track.leadGain || 0.065) * leadGainMul, {
        atTime,
        filterFreq: track.leadFilter || 2600,
        filterEnd: 720,
        q: 1.6,
        detune: track.leadDetune || 0,
      });
    }
  }

  _schedulerTick() {
    if (!this.bgmActive || !this.ctx || this.ctx.state !== 'running') return;
    const trackId = this.getActiveTrackId();
    this._playingTrack = trackId;
    const track = BGM_TRACKS[trackId] || BGM_TRACKS.rooftop;
    const dangerBoost = this.dangerMode && track.dangerReactive;
    const bpm = dangerBoost ? Math.round(track.bpm * track.dangerTempoMul) : track.bpm;
    const pitchMul = dangerBoost ? 1.05946 : 1.0;
    const stepSec = 60 / bpm / 4;

    const now = this.ctx.currentTime;
    // 切后台或长时间卡顿切回时重对齐时间游标，避免一次性堆叠补发炸耳
    if (this._nextNoteTime < now - 0.15) {
      this._nextNoteTime = now + 0.02;
    }
    while (this._nextNoteTime < now + this._scheduleAheadSec) {
      if (!this.muted && this.bgmVolume > 0) {
        this._scheduleBgmStep(this.bgmStep, this._nextNoteTime, trackId, track, dangerBoost, pitchMul);
      }
      this._nextNoteTime += stepSec;
      this.bgmStep++;
    }
  }

  _restartBgmInterval() {
    if (this.bgmTimer) clearInterval(this.bgmTimer);
    this._playingTrack = this.getActiveTrackId();
    this._nextNoteTime = this.ctx ? this.ctx.currentTime + 0.02 : 0;
    this._schedulerTick();
    this.bgmTimer = setInterval(() => this._schedulerTick(), this._lookaheadMs);
  }

  stopBgm() {
    this.bgmActive = false;
    this._playingTrack = null;
    this._nextNoteTime = 0;
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}

export const BGM_TRACK_LABELS = Object.freeze({
  auto: '自动',
  rooftop: '天台',
  boss: '决战',
  select: '街头',
  training: '训练',
});

// 4 套风格迥异的 64 步（4 小节 A/B 段落）街机原生合成曲目
export const BGM_TRACKS = Object.freeze({
  // 1. 天台夕阳对战（136 BPM 热血港漫街机摇滚 / Synth-Rock, A Minor）
  rooftop: {
    bpm: 136,
    dangerReactive: true,
    dangerTempoMul: 1.12,
    kick:       [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0],
    dangerKick: [0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0],
    snare:      [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    hat:        [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 2, 0],
    bassWave: 'sawtooth',
    bassFilter: 1250,
    bassGain: 0.11,
    bassDur: 0.13,
    bass: [
      [45, 0, 45, 48, 45, 0, 52, 0, 45, 0, 45, 48, 50, 0, 48, 0],
      [41, 0, 41, 45, 41, 0, 48, 0, 43, 0, 43, 47, 50, 0, 47, 0],
      [45, 0, 45, 52, 45, 0, 50, 48, 41, 0, 41, 45, 48, 0, 45, 0],
      [43, 0, 43, 47, 50, 0, 47, 0, 40, 0, 40, 44, 47, 0, 52, 0],
    ],
    chordWave: 'sawtooth',
    chordFilter: 1750,
    chordGain: 0.068,
    chordDur: 0.28,
    chords: [
      { 0: [57, 60, 64], 10: [57, 60, 64] },
      { 0: [53, 57, 60], 8: [55, 59, 62] },
      { 0: [57, 60, 64], 8: [53, 57, 60] },
      { 0: [55, 59, 62], 8: [52, 56, 59] },
    ],
    leadWave: 'square',
    leadFilter: 2800,
    leadGain: 0.062,
    leadDur: 0.14,
    lead: [
      [69, 0, 72, 0, 76, 0, 74, 72, 69, 0, 0, 72, 74, 0, 72, 0],
      [65, 0, 69, 0, 72, 0, 69, 0, 67, 0, 71, 0, 74, 0, 71, 0],
      [76, 0, 76, 79, 81, 0, 79, 76, 72, 0, 74, 0, 76, 0, 72, 0],
      [74, 0, 76, 74, 71, 0, 67, 0, 76, 0, 74, 72, 71, 0, 68, 0],
    ],
  },

  // 2. 决胜局 / 街机最终觉醒 Boss 战（148 BPM 高速暗黑电音 Darksynth, E Phrygian）
  boss: {
    bpm: 148,
    dangerReactive: true,
    dangerTempoMul: 1.07,
    kick:       [1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0],
    dangerKick: [0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1],
    snare:      [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hat:        [1, 1, 1, 1, 1, 1, 2, 1, 1, 1, 1, 1, 1, 1, 2, 1],
    kickFreq: 152,
    kickGain: 0.26,
    snareFreq: 2100,
    bassWave: 'sawtooth',
    bassFilter: 1550,
    bassGain: 0.12,
    bassDur: 0.11,
    bass: [
      [40, 40, 52, 40, 40, 41, 40, 40, 40, 40, 52, 40, 43, 0, 41, 0],
      [41, 41, 53, 41, 41, 43, 41, 41, 38, 38, 50, 38, 41, 0, 40, 0],
      [40, 40, 52, 40, 45, 0, 43, 0, 41, 41, 53, 41, 43, 0, 41, 0],
      [38, 38, 50, 38, 41, 0, 40, 0, 39, 39, 51, 39, 47, 0, 46, 0],
    ],
    chordWave: 'sawtooth',
    chordFilter: 1950,
    chordGain: 0.072,
    chordDur: 0.24,
    chords: [
      { 0: [52, 55, 59], 6: [53, 57, 60] },
      { 0: [53, 57, 60], 8: [50, 53, 57] },
      { 0: [52, 55, 59], 8: [53, 57, 60] },
      { 0: [50, 53, 57], 8: [51, 55, 59] },
    ],
    leadWave: 'sawtooth',
    leadFilter: 3200,
    leadGain: 0.06,
    leadDur: 0.11,
    leadDetune: 7,
    lead: [
      [76, 71, 67, 71, 77, 71, 67, 71, 76, 71, 79, 76, 77, 0, 76, 0],
      [77, 72, 69, 72, 79, 72, 69, 72, 74, 69, 65, 69, 77, 0, 76, 0],
      [83, 0, 79, 76, 81, 0, 79, 77, 76, 0, 77, 79, 81, 0, 77, 0],
      [79, 76, 74, 71, 76, 74, 71, 67, 75, 0, 79, 0, 83, 0, 79, 0],
    ],
  },

  // 3. 街头选人（108 BPM 90s 港漫街头 Funk / Hip-Hop Breakbeat, D Dorian）
  select: {
    bpm: 108,
    dangerReactive: false,
    dangerTempoMul: 1.0,
    kick:  [1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    hat:   [1, 0, 1, 1, 1, 0, 2, 0, 1, 0, 1, 0, 1, 1, 1, 0],
    kickFreq: 125,
    kickGain: 0.25,
    snareFreq: 1600,
    snareGain: 0.15,
    bassWave: 'triangle',
    bassFilter: 980,
    bassGain: 0.15,
    bassDur: 0.18,
    bass: [
      [38, 0, 0, 41, 0, 0, 43, 0, 45, 0, 38, 0, 0, 43, 45, 0],
      [43, 0, 0, 45, 0, 0, 48, 0, 45, 0, 43, 0, 41, 0, 38, 0],
      [38, 0, 50, 0, 0, 48, 45, 0, 43, 0, 41, 0, 0, 43, 45, 0],
      [48, 0, 0, 45, 0, 43, 41, 0, 43, 0, 45, 0, 48, 0, 45, 0],
    ],
    chordWave: 'triangle',
    chordFilter: 1500,
    chordGain: 0.085,
    chordDur: 0.42,
    chords: [
      { 0: [50, 53, 57, 60], 10: [50, 53, 57, 60] },
      { 0: [55, 59, 62, 65], 8: [53, 57, 60, 64] },
      { 0: [50, 53, 57, 60], 6: [52, 55, 59, 62] },
      { 0: [48, 52, 55, 59], 8: [55, 59, 62, 65] },
    ],
    leadWave: 'triangle',
    leadFilter: 2100,
    leadGain: 0.068,
    leadDur: 0.18,
    lead: [
      [0, 0, 69, 0, 0, 0, 72, 0, 74, 0, 0, 72, 69, 0, 0, 0],
      [0, 0, 67, 0, 69, 0, 72, 0, 0, 0, 69, 67, 65, 0, 0, 0],
      [74, 0, 72, 69, 0, 0, 72, 0, 74, 0, 77, 0, 74, 0, 72, 0],
      [72, 0, 69, 0, 67, 0, 69, 0, 72, 0, 74, 0, 69, 0, 0, 0],
    ],
  },

  // 4. 训练场 / 连段试炼（96 BPM 松弛耐听 Lo-Fi City-Pop 律动, F Major7）
  training: {
    bpm: 96,
    dangerReactive: false,
    dangerTempoMul: 1.0,
    kick:  [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hat:   [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1],
    kickFreq: 108,
    kickGain: 0.19,
    snareFreq: 1350,
    snareGain: 0.095,
    snareDur: 0.075,
    bassWave: 'sine',
    bassFilter: 680,
    bassGain: 0.16,
    bassDur: 0.26,
    bass: [
      [41, 0, 0, 0, 0, 0, 45, 0, 48, 0, 0, 0, 45, 0, 0, 0],
      [38, 0, 0, 0, 0, 0, 41, 0, 45, 0, 0, 0, 43, 0, 0, 0],
      [43, 0, 0, 0, 0, 0, 46, 0, 50, 0, 0, 0, 48, 0, 0, 0],
      [48, 0, 0, 0, 0, 0, 43, 0, 45, 0, 0, 0, 43, 0, 0, 0],
    ],
    chordWave: 'triangle',
    chordFilter: 1180,
    chordGain: 0.08,
    chordDur: 0.65,
    chords: [
      { 0: [53, 57, 60, 64] },
      { 0: [50, 53, 57, 60] },
      { 0: [55, 58, 62, 65] },
      { 0: [48, 52, 55, 62] },
    ],
    leadWave: 'sine',
    leadFilter: 1900,
    leadGain: 0.055,
    leadDur: 0.24,
    lead: [
      [0, 0, 72, 0, 0, 0, 76, 0, 0, 0, 74, 0, 72, 0, 0, 0],
      [0, 0, 69, 0, 0, 0, 72, 0, 0, 0, 74, 0, 69, 0, 0, 0],
      [0, 0, 74, 0, 0, 0, 77, 0, 0, 0, 76, 0, 74, 0, 72, 0],
      [0, 0, 72, 0, 0, 0, 69, 0, 67, 0, 0, 0, 0, 0, 0, 0],
    ],
  },
});
