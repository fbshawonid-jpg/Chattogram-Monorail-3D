/**
 * Procedural Web Audio synthesizer for Chattogram Monorail 3D.
 * Zero external audio files — generates electric inverter hum, air brakes,
 * horn, melodic door chimes, smart card beep, and optional rain ambience.
 */
export class TransitAudioEngine {
  private ctx: AudioContext | null = null;
  private motorOsc: OscillatorNode | null = null;
  private motorOsc2: OscillatorNode | null = null;
  private motorGain: GainNode | null = null;
  private motorFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private brakeGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private announcementsMuted = false;
  private unlocked = false;
  private jointPhase = 0;
  private announceSeq = 0;
  private announceTimers: number[] = [];
  private activeVoiceAudio: HTMLAudioElement | null = null;
  private bnAvailableClips: Set<string> | null = null;
  private bnManifestLoading: Promise<void> | null = null;

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);

      // Electric traction inverter hum (dual detuned oscillators)
      this.motorFilter = this.ctx.createBiquadFilter();
      this.motorFilter.type = 'bandpass';
      this.motorFilter.frequency.value = 180;
      this.motorFilter.Q.value = 1.6;

      this.motorGain = this.ctx.createGain();
      this.motorGain.gain.value = 0;

      this.motorOsc = this.ctx.createOscillator();
      this.motorOsc.type = 'sawtooth';
      this.motorOsc.frequency.value = 65;

      this.motorOsc2 = this.ctx.createOscillator();
      this.motorOsc2.type = 'triangle';
      this.motorOsc2.frequency.value = 130;

      this.motorOsc.connect(this.motorFilter);
      this.motorOsc2.connect(this.motorFilter);
      this.motorFilter.connect(this.motorGain);
      this.motorGain.connect(this.masterGain);

      this.motorOsc.start();
      this.motorOsc2.start();

      // Continuous filtered white noise buffer for rain & air brakes
      const bufSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = noiseBuf;
      rainSrc.loop = true;
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'highpass';
      rainFilter.frequency.value = 1400;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      rainSrc.connect(rainFilter);
      rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.masterGain);
      rainSrc.start();

      const brakeSrc = this.ctx.createBufferSource();
      brakeSrc.buffer = noiseBuf;
      brakeSrc.loop = true;
      const brakeFilter = this.ctx.createBiquadFilter();
      brakeFilter.type = 'bandpass';
      brakeFilter.frequency.value = 2200;
      brakeFilter.Q.value = 0.8;
      this.brakeGain = this.ctx.createGain();
      this.brakeGain.gain.value = 0;
      brakeSrc.connect(brakeFilter);
      brakeFilter.connect(this.brakeGain);
      this.brakeGain.connect(this.masterGain);
      brakeSrc.start();

      // Continuous aerodynamic wind rush scaling with speed^2
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 320;
      this.windFilter.Q.value = 0.45;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      windSrc.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.masterGain);
      windSrc.start();

      this.unlocked = true;
    } catch {
      // Gracefully silent if Web Audio blocked
    }
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.42, this.ctx.currentTime, 0.04);
    }
    if (mute && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setAnnouncementsMuted(mute: boolean): void {
    this.announcementsMuted = mute;
    if (mute) {
      this.cancelAnnouncement();
    }
  }

  public isAnnouncementsMuted(): boolean {
    return this.announcementsMuted;
  }

  private cancelAnnouncement(): void {
    this.announceSeq++;
    for (const id of this.announceTimers) {
      window.clearTimeout(id);
    }
    this.announceTimers = [];
    if (this.activeVoiceAudio) {
      try {
        this.activeVoiceAudio.pause();
        this.activeVoiceAudio.src = '';
      } catch {
        // noop
      }
      this.activeVoiceAudio = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // noop
      }
    }
  }

  private ensureBanglaManifestLoaded(): Promise<void> {
    if (this.bnAvailableClips !== null) return Promise.resolve();
    if (this.bnManifestLoading) return this.bnManifestLoading;
    this.bnManifestLoading = (async () => {
      try {
        const res = await fetch('/assets/voice/bn/manifest.json', { cache: 'no-cache' });
        if (!res.ok) {
          this.bnAvailableClips = new Set();
          return;
        }
        const data = (await res.json()) as { available?: unknown };
        const list = Array.isArray(data.available)
          ? data.available.filter((f): f is string => typeof f === 'string')
          : [];
        this.bnAvailableClips = new Set(list);
      } catch {
        this.bnAvailableClips = new Set();
      }
    })();
    return this.bnManifestLoading;
  }

  /**
   * Resolves any Bangla announcement string into an ordered queue of pre-recorded MP3
   * filenames located under public/assets/voice/bn/.
   */
  public static resolveBanglaClips(banglaText: string): string[] {
    const stations: [string, string][] = [
      ['শাহ আমানত বিমানবন্দর', 'airport'],
      ['বশিরুজ্জামান চত্বর', 'bashiruzzaman'],
      ['ফিরিঙ্গি বাজার', 'firingibazar'],
      ['লালখান বাজার', 'lalkhan'],
      ['দেওয়ানহাট', 'dewanhat'],
      ['টাইগার পাস', 'tigerpass'],
      ['বহদ্দারহাট', 'bahaddarhat'],
      ['চকবাজার', 'chawkbazar'],
      ['সিটি গেট', 'citygate'],
      ['এ.কে. খান', 'akkhan'],
      ['নিমতলী', 'nimtoli'],
      ['সদরঘাট', 'sadarghat'],
      ['অক্সিজেন', 'oxygen'],
      ['মুরাদপুর', 'muradpur'],
      ['পাঁচলাইশ', 'panchlaish'],
      ['আন্দরকিল্লা', 'anderkilla'],
      ['কোতোয়ালী', 'kotwali'],
    ];
    const findStationId = (seg: string): string | null => {
      for (const [bn, id] of stations) {
        if (seg.includes(bn)) return id;
      }
      return null;
    };

    const parts = banglaText
      .split('·')
      .map((s) => s.trim())
      .filter(Boolean);
    const clips: string[] = [];

    for (const part of parts) {
      if (part.includes('স্বাগতম')) {
        clips.push('welcome_doors_closing.mp3');
      } else if (part.includes('পরবর্তী স্টেশন')) {
        const id = findStationId(part);
        if (id) clips.push(`next_${id}.mp3`);
      } else if (part.includes('আপনার গন্তব্য')) {
        const id = findStationId(part);
        if (id) clips.push(`dest_approaching_${id}.mp3`);
      } else if (part.includes('পৌঁছে গেছি')) {
        const id = findStationId(part);
        if (id) clips.push(`dest_arrived_${id}.mp3`);
        if (part.includes('সাবধানে নামুন')) clips.push('exit_safely.mp3');
      } else if (part.includes('এখন') && part.includes('পৌঁছেছে')) {
        const id = findStationId(part);
        if (id) clips.push(`arrived_${id}.mp3`);
        if (part.includes('১০ সেকেন্ড')) clips.push('doors_open_10s.mp3');
      } else if (part.includes('এই স্টেশন')) {
        const id = findStationId(part);
        if (id) clips.push(`arrived_${id}.mp3`);
      }
    }
    return clips;
  }

  public playStationChime(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [659.25, 880.0]; // Pleasant E5 -> A5 transit chime
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.22;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  public updateContinuous(params: {
    speedKmh: number;
    throttle: number;
    brake: number;
    emergencyBrake: boolean;
    isRaining: boolean;
    paused: boolean;
    dt?: number;
  }): void {
    if (
      !this.ctx ||
      !this.motorOsc ||
      !this.motorOsc2 ||
      !this.motorGain ||
      !this.motorFilter ||
      !this.rainGain ||
      !this.brakeGain
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    if (params.paused || this.muted) {
      this.motorGain.gain.setTargetAtTime(0, now, 0.08);
      this.rainGain.gain.setTargetAtTime(0, now, 0.08);
      this.brakeGain.gain.setTargetAtTime(0, now, 0.05);
      this.windGain?.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    const sRatio = Math.min(params.speedKmh / 95, 1);
    const baseFreq = 65 + sRatio * 345;
    this.motorOsc.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.motorOsc2.frequency.setTargetAtTime(baseFreq * 2.01, now, 0.06);
    this.motorFilter.frequency.setTargetAtTime(160 + sRatio * 1450, now, 0.06);

    const targetMotorVol =
      params.speedKmh > 0.5 ? 0.05 + sRatio * 0.13 + params.throttle * 0.06 : params.throttle * 0.04;
    this.motorGain.gain.setTargetAtTime(targetMotorVol, now, 0.08);

    // Aerodynamic wind rush proportional to v^2
    if (this.windGain && this.windFilter) {
      const windVol = Math.max(0, (sRatio - 0.12) * (sRatio - 0.12)) * 0.24;
      this.windGain.gain.setTargetAtTime(windVol, now, 0.1);
      this.windFilter.frequency.setTargetAtTime(260 + sRatio * 980, now, 0.1);
    }

    // Rhythmic concrete expansion-joint clack every 4 meters at speed
    const dt = params.dt ?? 0.016;
    const speedMps = params.speedKmh / 3.6;
    if (speedMps > 2.5 && this.masterGain) {
      this.jointPhase += speedMps * dt;
      if (this.jointPhase >= 4.0) {
        this.jointPhase %= 4.0;
        const thumpOsc = this.ctx.createOscillator();
        const thumpGain = this.ctx.createGain();
        thumpOsc.type = 'triangle';
        thumpOsc.frequency.setValueAtTime(92 + sRatio * 38, now);
        thumpOsc.frequency.exponentialRampToValueAtTime(38, now + 0.055);
        thumpGain.gain.setValueAtTime(0.03 + sRatio * 0.07, now);
        thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
        thumpOsc.connect(thumpGain);
        thumpGain.connect(this.masterGain);
        thumpOsc.start(now);
        thumpOsc.stop(now + 0.065);
      }
    }

    const targetBrake =
      params.speedKmh > 3 && (params.brake > 0.45 || params.emergencyBrake)
        ? params.emergencyBrake
          ? 0.22
          : params.brake * 0.09
        : 0;
    this.brakeGain.gain.setTargetAtTime(targetBrake, now, 0.06);

    this.rainGain.gain.setTargetAtTime(params.isRaining ? 0.14 : 0, now, 0.25);
  }

  public playHorn(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const freqs = [311.13, 392.0]; // Dual-tone transit horn (Eb4 + G4)
    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filt = this.ctx.createBiquadFilter();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      filt.type = 'lowpass';
      filt.frequency.value = 1100;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.2, now + 0.05);
      gain.gain.setValueAtTime(0.18, now + 0.45);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
      osc.connect(filt);
      filt.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.75);
    }
  }

  public playDoorChime(opening: boolean): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = opening ? [523.25, 659.25, 783.99] : [783.99, 659.25, 523.25];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.16;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.22, t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  public playSmartCardBeep(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1240, now);
    osc.frequency.setValueAtTime(1560, now + 0.07);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.24, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playErrorBuzz(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(190, now);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public announceStation(englishText: string, banglaText: string, enabled: boolean): void {
    if (!enabled || this.muted || this.announcementsMuted) {
      return;
    }
    this.cancelAnnouncement();
    const mySeq = this.announceSeq;
    this.playStationChime();
    void this.ensureBanglaManifestLoaded();

    const speakBanglaFallback = () => {
      if (this.announceSeq !== mySeq || this.muted || this.announcementsMuted) return;
      if (!banglaText || banglaText.trim().length === 0) return;
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      try {
        const synth = window.speechSynthesis;
        const voices = typeof synth.getVoices === 'function' ? synth.getVoices() : [];
        const bnVoice = voices.find((v) => /^bn(-|_|$)/i.test(v.lang));
        if (!bnVoice) {
          // Gracefully skip speaking Bangla if no bn-BD/bn-IN voice is installed (chime + banner remain visible)
          return;
        }
        const bnUtter = new SpeechSynthesisUtterance(banglaText);
        bnUtter.lang = bnVoice.lang;
        bnUtter.voice = bnVoice;
        bnUtter.rate = 0.92;
        bnUtter.pitch = 1.0;
        bnUtter.volume = 0.8;
        synth.speak(bnUtter);
      } catch {
        // Ignore speech synthesis errors on unsupported browsers
      }
    };

    const playBanglaClips = (clips: string[], idx: number) => {
      if (this.announceSeq !== mySeq || this.muted || this.announcementsMuted) return;
      if (idx >= clips.length) return;
      const audio = new Audio(`/assets/voice/bn/${clips[idx]}`);
      audio.volume = 0.88;
      this.activeVoiceAudio = audio;
      audio.onended = () => {
        if (this.activeVoiceAudio === audio) this.activeVoiceAudio = null;
        const gapId = window.setTimeout(() => playBanglaClips(clips, idx + 1), 160);
        this.announceTimers.push(gapId);
      };
      audio.onerror = () => {
        if (this.activeVoiceAudio === audio) this.activeVoiceAudio = null;
        speakBanglaFallback();
      };
      audio.play().catch(() => {
        if (this.activeVoiceAudio === audio) this.activeVoiceAudio = null;
        speakBanglaFallback();
      });
    };

    const speakBangla = () => {
      if (this.announceSeq !== mySeq || this.muted || this.announcementsMuted) return;
      if (!banglaText || banglaText.trim().length === 0) return;
      const clips = TransitAudioEngine.resolveBanglaClips(banglaText);
      const available = this.bnAvailableClips;
      if (clips.length > 0 && available && clips.every((c) => available.has(c))) {
        playBanglaClips(clips, 0);
        return;
      }
      speakBanglaFallback();
    };

    if (typeof window === 'undefined') return;
    if (!('speechSynthesis' in window)) {
      const bnTimer = (window as Window).setTimeout(speakBangla, 420);
      this.announceTimers.push(bnTimer);
      return;
    }

    const timerId = window.setTimeout(() => {
      if (this.announceSeq !== mySeq || this.muted || this.announcementsMuted) return;
      try {
        const synth = window.speechSynthesis;
        const voices = typeof synth.getVoices === 'function' ? synth.getVoices() : [];
        const enVoice = voices.find((v) => /^en-(US|GB)/i.test(v.lang)) ?? voices.find((v) => /^en(-|_|$)/i.test(v.lang));
        const enUtter = new SpeechSynthesisUtterance(englishText);
        enUtter.lang = enVoice?.lang ?? 'en-US';
        if (enVoice) enUtter.voice = enVoice;
        enUtter.rate = 0.96;
        enUtter.pitch = 1.02;
        enUtter.volume = 0.76;
        enUtter.onend = () => {
          const pauseId = window.setTimeout(speakBangla, 350);
          this.announceTimers.push(pauseId);
        };
        enUtter.onerror = () => {
          const pauseId = window.setTimeout(speakBangla, 250);
          this.announceTimers.push(pauseId);
        };
        synth.speak(enUtter);
      } catch {
        speakBangla();
      }
    }, 380);
    this.announceTimers.push(timerId);
  }

  public dispose(): void {
    this.cancelAnnouncement();
    try {
      if (this.ctx) {
        void this.ctx.close();
        this.ctx = null;
      }
      this.unlocked = false;
    } catch {
      // noop
    }
  }
}
