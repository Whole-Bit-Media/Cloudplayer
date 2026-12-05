import { AudioFrame, VisualizerContext, VisualizerPlugin } from './types';

/* -------------------------------------------------------------------------- */
/* 2D Plugin 1: Studio Precision Spectrum Analyzer (with Peak Hold)           */
/* -------------------------------------------------------------------------- */

export class PrecisionSpectrumPlugin implements VisualizerPlugin {
  readonly id = '2d-spectrum';
  readonly name = 'Precision Spectrum';
  readonly kind = '2d' as const;
  readonly subtitle = 'Logarithmic 64-band FFT analyzer with ballistic peak hold';

  private canvas: HTMLCanvasElement | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private width = 800;
  private height = 400;
  private dpr = 1;
  private barCount = 64;
  private peaks = new Float32Array(64);
  private smoothed = new Float32Array(64);

  mount(ctx: VisualizerContext): void {
    const canvas = document.createElement('canvas');
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    ctx.container.appendChild(canvas);
    this.canvas = canvas;
    this.ctx2d = canvas.getContext('2d');
    this.barCount = ctx.quality === 'low' ? 40 : ctx.quality === 'med' ? 56 : 72;
    this.peaks = new Float32Array(this.barCount);
    this.smoothed = new Float32Array(this.barCount);
    this.resize(ctx.width, ctx.height, ctx.dpr);
  }

  resize(width: number, height: number, dpr: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.dpr = Math.min(2, dpr);
    if (this.canvas) {
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
    }
  }

  update(frame: AudioFrame): void {
    const c = this.ctx2d;
    if (!c) return;

    const w = this.width;
    const h = this.height;
    c.save();
    c.scale(this.dpr, this.dpr);

    // Deep obsidian studio backdrop
    c.fillStyle = '#0B0C0E';
    c.fillRect(0, 0, w, h);

    // Subtle horizontal dB reference grid
    const padX = Math.max(32, w * 0.06);
    const topY = 48;
    const bottomY = h - 108;
    const plotH = Math.max(80, bottomY - topY);
    const plotW = Math.max(120, w - padX * 2);

    c.strokeStyle = 'rgba(255,255,255,0.05)';
    c.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = topY + (plotH * i) / 4;
      c.beginPath();
      c.moveTo(padX, y);
      c.lineTo(w - padX, y);
      c.stroke();
    }

    // Subtle bass pulse radial ambient floor glow
    const glow = c.createRadialGradient(
      w * 0.5,
      bottomY,
      10,
      w * 0.5,
      bottomY,
      plotW * 0.55
    );
    glow.addColorStop(0, `rgba(224, 142, 69, ${0.06 + frame.sub * 0.14})`);
    glow.addColorStop(1, 'rgba(11, 12, 14, 0)');
    c.fillStyle = glow;
    c.fillRect(0, 0, w, h);

    const gap = 4;
    const barW = Math.max(3, (plotW - gap * (this.barCount - 1)) / this.barCount);

    const barGrad = c.createLinearGradient(0, bottomY, 0, topY);
    barGrad.addColorStop(0, '#4F3524');
    barGrad.addColorStop(0.55, '#E08E45');
    barGrad.addColorStop(1, '#F8D8B2');

    const minBin = 1;
    const maxBin = Math.min(520, frame.freq.length - 1);

    for (let i = 0; i < this.barCount; i++) {
      const t0 = i / this.barCount;
      const t1 = (i + 1) / this.barCount;
      const b0 = Math.floor(minBin * Math.pow(maxBin / minBin, t0));
      const b1 = Math.max(b0 + 1, Math.floor(minBin * Math.pow(maxBin / minBin, t1)));

      let sum = 0;
      for (let b = b0; b < b1 && b < frame.freq.length; b++) {
        sum += frame.freq[b];
      }
      let target = sum / ((b1 - b0) * 255);

      if (!frame.hasSignal) {
        // Gentle idle studio noise floor wave
        target = 0.03 + 0.025 * Math.sin(frame.elapsed * 2 + i * 0.25);
      }

      const prev = this.smoothed[i];
      const val = target > prev ? prev + (target - prev) * 0.45 : prev + (target - prev) * 0.14;
      this.smoothed[i] = val;

      if (val >= this.peaks[i]) {
        this.peaks[i] = val;
      } else {
        this.peaks[i] = Math.max(val, this.peaks[i] - frame.delta * 0.42);
      }

      const x = padX + i * (barW + gap);
      const barH = Math.max(2, val * plotH);
      const y = bottomY - barH;

      c.fillStyle = barGrad;
      c.fillRect(x, y, barW, barH);

      // Peak hold cap
      const peakY = bottomY - this.peaks[i] * plotH - 3;
      c.fillStyle = 'rgba(248, 216, 178, 0.85)';
      c.fillRect(x, peakY, barW, 2);

      // Subtle mirror reflection beneath baseline
      c.fillStyle = 'rgba(224, 142, 69, 0.11)';
      c.fillRect(x, bottomY + 3, barW, Math.min(28, barH * 0.22));
    }

    // Frequency scale labels
    c.fillStyle = 'rgba(156, 163, 175, 0.55)';
    c.font = '11px "JetBrains Mono", monospace';
    c.textAlign = 'center';
    const labels = ['32Hz', '125Hz', '500Hz', '2kHz', '8kHz', '16kHz'];
    labels.forEach((lbl, idx) => {
      const lx = padX + (plotW * idx) / (labels.length - 1);
      c.fillText(lbl, lx, bottomY + 26);
    });

    c.restore();
  }

  dispose(): void {
    if (this.canvas && this.canvas.parentElement) {
      this.canvas.parentElement.removeChild(this.canvas);
    }
    this.canvas = null;
    this.ctx2d = null;
  }
}

/* -------------------------------------------------------------------------- */
/* 2D Plugin 2: Dual-Trace Studio Oscilloscope                                */
/* -------------------------------------------------------------------------- */

export class DualOscilloscopePlugin implements VisualizerPlugin {
  readonly id = '2d-oscilloscope';
  readonly name = 'Dual Oscilloscope';
  readonly kind = '2d' as const;
  readonly subtitle = 'Time-domain waveform monitor with harmonic sub-bass reticle';

  private canvas: HTMLCanvasElement | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private width = 800;
  private height = 400;
  private dpr = 1;

  mount(ctx: VisualizerContext): void {
    const canvas = document.createElement('canvas');
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    ctx.container.appendChild(canvas);
    this.canvas = canvas;
    this.ctx2d = canvas.getContext('2d');
    this.resize(ctx.width, ctx.height, ctx.dpr);
  }

  resize(width: number, height: number, dpr: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.dpr = Math.min(2, dpr);
    if (this.canvas) {
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
    }
  }

  update(frame: AudioFrame): void {
    const c = this.ctx2d;
    if (!c) return;

    const w = this.width;
    const h = this.height;
    const midY = (h - 70) * 0.5;

    c.save();
    c.scale(this.dpr, this.dpr);

    c.fillStyle = '#0B0C0E';
    c.fillRect(0, 0, w, h);

    // Precision oscilloscope graticule
    c.strokeStyle = 'rgba(255,255,255,0.045)';
    c.lineWidth = 1;
    const cols = 12;
    const rows = 6;
    for (let i = 1; i < cols; i++) {
      const x = (w * i) / cols;
      c.beginPath();
      c.moveTo(x, 24);
      c.lineTo(x, h - 94);
      c.stroke();
    }
    for (let j = 1; j < rows; j++) {
      const y = 24 + ((h - 118) * j) / rows;
      c.beginPath();
      c.moveTo(24, y);
      c.lineTo(w - 24, y);
      c.stroke();
    }

    // Center beat-reactive harmonic ring
    const ringRadius = Math.min(w, h) * (0.17 + frame.sub * 0.08 + frame.beat * 0.03);
    c.beginPath();
    c.arc(w * 0.5, midY, ringRadius, 0, Math.PI * 2);
    c.strokeStyle = `rgba(224, 142, 69, ${0.14 + frame.beat * 0.35})`;
    c.lineWidth = 1.5;
    c.stroke();

    // Secondary soft harmonic trace
    const len = frame.wave.length;
    const amp = Math.min(h * 0.3, 180);

    c.beginPath();
    for (let i = 0; i < len; i += 2) {
      const x = (i / (len - 1)) * w;
      const sample = frame.hasSignal
        ? (frame.wave[i] - 128) / 128
        : Math.sin(frame.elapsed * 2.2 + i * 0.025) * 0.08;
      const y = midY + sample * amp * 0.65;
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    c.lineWidth = 1.25;
    c.stroke();

    // Primary copper precision waveform trace
    c.beginPath();
    for (let i = 0; i < len; i++) {
      const x = (i / (len - 1)) * w;
      const sample = frame.hasSignal
        ? (frame.wave[i] - 128) / 128
        : Math.sin(frame.elapsed * 1.6 + i * 0.018) * 0.12;
      const y = midY + sample * amp;
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.strokeStyle = '#E08E45';
    c.lineWidth = 2.2;
    c.stroke();

    c.restore();
  }

  dispose(): void {
    if (this.canvas && this.canvas.parentElement) {
      this.canvas.parentElement.removeChild(this.canvas);
    }
    this.canvas = null;
    this.ctx2d = null;
  }
}
