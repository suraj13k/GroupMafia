export type NoirSoundCue = 'nightfall' | 'dawn' | 'gavel' | 'card' | 'vote' | 'victory_town' | 'victory_mafia';

class AudioNarrator {
  private ctx: AudioContext | null = null;
  private sfxEnabled = true;
  private voiceEnabled = true;
  private lastSpokenText = '';

  public setPreferences(voiceEnabled: boolean, sfxEnabled: boolean): void {
    this.voiceEnabled = voiceEnabled;
    this.sfxEnabled = sfxEnabled;
    if (!voiceEnabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public playCue(cue: NoirSoundCue): void {
    if (!this.sfxEnabled || typeof window === 'undefined') return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const playTone = (
      freq: number,
      duration: number,
      type: OscillatorType,
      gainVal: number,
      delay = 0,
      endFreq?: number
    ) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + delay);
      if (endFreq) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, now + delay + duration);
      }
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(gainVal, now + delay + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + duration + 0.04);
    };

    switch (cue) {
      case 'nightfall':
        // Deep upright-bass noir descent
        playTone(130.81, 0.55, 'triangle', 0.16, 0, 92.5);
        playTone(98.0, 0.85, 'sine', 0.14, 0.25, 73.42);
        break;
      case 'dawn':
        // Warm speakeasy brass triad chime
        playTone(293.66, 0.55, 'triangle', 0.09, 0);
        playTone(369.99, 0.65, 'triangle', 0.08, 0.14);
        playTone(440.0, 0.9, 'sine', 0.1, 0.28);
        break;
      case 'gavel':
        // Crisp wooden double knock
        playTone(185, 0.12, 'triangle', 0.2, 0, 62);
        playTone(170, 0.16, 'triangle', 0.22, 0.18, 54);
        break;
      case 'card':
        playTone(520, 0.08, 'sine', 0.06, 0, 390);
        break;
      case 'vote':
        playTone(330, 0.12, 'triangle', 0.08, 0, 392);
        break;
      case 'victory_town':
        playTone(261.63, 0.45, 'triangle', 0.1, 0);
        playTone(329.63, 0.5, 'triangle', 0.1, 0.15);
        playTone(392.0, 0.55, 'triangle', 0.11, 0.3);
        playTone(523.25, 1.1, 'sine', 0.12, 0.45);
        break;
      case 'victory_mafia':
        playTone(220.0, 0.45, 'sawtooth', 0.06, 0);
        playTone(207.65, 0.5, 'triangle', 0.09, 0.2);
        playTone(164.81, 1.15, 'triangle', 0.14, 0.42, 130.81);
        break;
    }
  }

  public speak(text: string): void {
    this.lastSpokenText = text;
    if (!this.voiceEnabled || !text.trim() || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 0.94;
      utterance.pitch = 0.92;
      utterance.volume = 1;

      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find((v) => /en[-_]US|en[-_]GB/i.test(v.lang) && /Daniel|Samantha|Google US English|Alex|Arthur/i.test(v.name)) ||
        voices.find((v) => /^en/i.test(v.lang));
      if (preferred) {
        utterance.voice = preferred;
      }
      window.speechSynthesis.speak(utterance);
    } catch {
      // Speech synthesis gracefully degrades if blocked by browser autoplay policy
    }
  }

  public repeatLast(): void {
    if (this.lastSpokenText) {
      const prev = this.voiceEnabled;
      this.voiceEnabled = true;
      this.speak(this.lastSpokenText);
      this.voiceEnabled = prev;
    }
  }

  public stopSpeaking(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }
}

export const audioNarrator = new AudioNarrator();
