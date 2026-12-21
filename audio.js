// 圣诞八音盒/空灵钢琴音频引擎（优先检测本地 bgm.mp3，否则使用 Web Audio API 离线合成）
export class ChristmasAudio {
  constructor() {
    this.ctx = null;
    this.isPlaying = false;
    this.timer = null;
    this.step = 0;
    this.htmlAudio = null;
    this.useCustomMp3 = false;

    // 温柔空灵的《We Wish You a Merry Christmas》+《Silent Night》片段 (频率 Hz, 拍数)
    this.melody = [
      // We Wish You a Merry Christmas (空灵八音盒节奏)
      [293.66, 1], [392.00, 1], [392.00, 0.5], [440.00, 0.5], [392.00, 0.5], [369.99, 0.5],
      [329.63, 1], [329.63, 1], [329.63, 1],
      [440.00, 1], [440.00, 0.5], [493.88, 0.5], [440.00, 0.5], [392.00, 0.5],
      [369.99, 1], [293.66, 1], [293.66, 1],
      [493.88, 1], [493.88, 0.5], [523.25, 0.5], [493.88, 0.5], [440.00, 0.5],
      [392.00, 1], [329.63, 1], [293.66, 0.5], [293.66, 0.5],
      [329.63, 1], [440.00, 1], [369.99, 1], [392.00, 2.5], [0, 0.5],
      // Silent Night (柔和舒缓)
      [392.00, 1.5], [440.00, 0.5], [392.00, 1], [329.63, 3],
      [392.00, 1.5], [440.00, 0.5], [392.00, 1], [329.63, 3],
      [587.33, 2], [587.33, 1], [493.88, 3],
      [523.25, 2], [523.25, 1], [392.00, 3],
      [440.00, 2], [440.00, 1], [523.25, 1.5], [493.88, 0.5], [440.00, 1],
      [392.00, 1.5], [440.00, 0.5], [392.00, 1], [329.63, 3],
      [0, 1]
    ];
  }

  async init() {
    // 尝试探测同目录下是否存在用户自定义的 bgm.mp3
    try {
      const res = await fetch('./bgm.mp3', { method: 'HEAD' });
      if (res.ok) {
        this.htmlAudio = new Audio('./bgm.mp3');
        this.htmlAudio.loop = true;
        this.htmlAudio.volume = 0.65;
        this.useCustomMp3 = true;
        return;
      }
    } catch (_) {
      // 无自定义 mp3，使用内置八音盒合成器
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!this.ctx && AudioCtx) {
      this.ctx = new AudioCtx();
    }
  }

  async play() {
    if (this.isPlaying) return;
    if (!this.ctx && !this.useCustomMp3) {
      await this.init();
    }
    this.isPlaying = true;

    if (this.useCustomMp3 && this.htmlAudio) {
      this.htmlAudio.play().catch(() => {});
      return;
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    this._scheduleNext();
  }

  pause() {
    this.isPlaying = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.useCustomMp3 && this.htmlAudio) {
      this.htmlAudio.pause();
    }
  }

  toggle() {
    if (this.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
    return this.isPlaying;
  }

  _scheduleNext() {
    if (!this.isPlaying || !this.ctx) return;
    const [freq, beats] = this.melody[this.step % this.melody.length];
    this.step++;

    if (freq > 0) {
      this._playBellNote(freq, beats * 0.42);
      // 隔几拍加一个温暖的低音和声垫音
      if (this.step % 3 === 1) {
        this._playWarmPad(freq * 0.5, beats * 0.9);
      }
    }

    this.timer = setTimeout(() => this._scheduleNext(), beats * 420);
  }

  _playBellNote(freq, duration) {
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const overtoneGain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 2, now); // 高八度清脆八音盒音色

    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 4, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(1.2, duration * 2.2));

    overtoneGain.gain.setValueAtTime(0.0001, now);
    overtoneGain.gain.exponentialRampToValueAtTime(0.025, now + 0.01);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);

    osc.connect(gain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + Math.max(1.4, duration * 2.4));
    overtone.stop(now + 0.5);
  }

  _playWarmPad(freq, duration) {
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.035, now + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration + 1.2);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 1.3);
  }
}
