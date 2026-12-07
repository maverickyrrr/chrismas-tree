import { useEffect, useRef, type RefObject } from 'react';
import './MusicSpectrum.css';

const colors = [[250, 204, 112], [182, 237, 170], [253, 152, 142], [255, 175, 219]];
const bands = 28;

function glowSprites() {
  return Array.from({ length: 16 }, (_, index) => {
    const f = index * (colors.length - 1) / 15;
    const lower = colors[Math.floor(f)];
    const upper = colors[Math.min(colors.length - 1, Math.ceil(f))];
    const rgb = lower.map((value, channel) => Math.round(value + (upper[channel] - value) * (f % 1))).join(',');
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = 32;
    const ctx = sprite.getContext('2d');
    if (!ctx) return sprite;
    const glow = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    glow.addColorStop(0, 'rgba(255,251,236,1)');
    glow.addColorStop(.18, `rgba(${rgb},.98)`);
    glow.addColorStop(.42, `rgba(${rgb},.45)`);
    glow.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 32, 32);
    return sprite;
  });
}

export function MusicSpectrum({ audio, visible }: { audio: RefObject<HTMLAudioElement>; visible: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const graph = useRef<{ context: AudioContext; analyser: AnalyserNode; attached: boolean }>();
  const showing = useRef(visible);
  showing.current = visible;

  useEffect(() => {
    const node = audio.current;
    const surface = canvas.current;
    const ctx = surface?.getContext('2d');
    if (!node || !surface || !ctx || !window.AudioContext) return;

    const sprites = glowSprites();
    const particles = Array.from({ length: 204 }, (_, i) => ({
      x: (i + Math.random()) / 204, spread: Math.random() * 2 - 1,
      phase: Math.random() * Math.PI * 2, size: .8 + Math.random() ** 2 * 2.3, flicker: .65 + Math.random() * 1.7,
    }));
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const spectrum = new Uint8Array(512);
    const levels = new Float32Array(bands);
    let frame = 0;
    let lastTick = 0;
    let width = 0, height = 0;

    function resize() {
      if (!surface || !ctx) return;
      width = surface.clientWidth;
      height = surface.clientHeight;
      const ratio = Math.min(devicePixelRatio || 1, 1.5);
      surface.width = Math.max(1, Math.round(width * ratio));
      surface.height = Math.max(1, Math.round(height * ratio));
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    function draw(now: number) {
      frame = 0;
      const engine = graph.current;
      if (!node || !surface || !ctx || !engine?.attached || node.paused || node.ended || document.hidden) {
        surface?.setAttribute('data-active', 'false');
        return;
      }
      frame = requestAnimationFrame(draw);
      if (!showing.current || node.muted || node.volume === 0 || engine.context.state !== 'running') {
        surface.dataset.active = 'false';
        return;
      }
      if (now - lastTick < (reduced.matches ? 40 : 31)) return;
      const seconds = now / 1000;
      lastTick = now;
      engine.analyser.getByteFrequencyData(spectrum);
      const hzPerBin = engine.context.sampleRate / engine.analyser.fftSize;
      for (let band = 0; band < bands; band++) {
        const first = Math.max(1, Math.floor(63 * 139 ** (band / bands) / hzPerBin));
        const last = Math.min(spectrum.length, Math.max(first + 1, Math.ceil(63 * 139 ** ((band + 1) / bands) / hzPerBin)));
        let energy = 0;
        for (let bin = first; bin < last; bin++) energy += spectrum[bin];
        const target = (energy / (last - first) / 255) ** .92;
        levels[band] += (target - levels[band]) * (target > levels[band] ? .48 : .17);
      }

      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'lighter';
      const step = width < 380 || reduced.matches ? 2 : 1;
      const motion = reduced.matches ? .42 : 1;
      for (let i = 0; i < particles.length; i += step) {
        const point = particles[i];
        const band = point.x * (bands - 1);
        const low = Math.floor(band);
        const energy = levels[low] + (levels[Math.min(bands - 1, low + 1)] - levels[low]) * (band % 1);
        const wave = Math.sin(seconds * point.flicker + point.phase);
        const x = (point.x * .97 + .015) * width + wave * energy * 2;
        const y = height * (.50 + point.spread * (.08 + energy * .37 * motion)) +
          Math.sin(point.x * 15 - seconds * 1.85 + point.phase * .23) * energy * height * .09 * motion;
        const radius = point.size + .45 + energy * (2.1 + point.size * 1.5);
        const edge = Math.min(1, point.x * 9, (1 - point.x) * 9);
        ctx.globalAlpha = edge * (.29 + .71 * energy) * (.82 + .18 * wave);
        ctx.drawImage(sprites[Math.min(15, Math.floor(point.x * 16))], x - radius, y - radius, radius * 2, radius * 2);
      }
      surface.dataset.active = 'true';
    }

    function begin() {
      if (!frame && node && !node.paused && !document.hidden) frame = requestAnimationFrame(draw);
    }

    function unlock() {
      if (!node) return;
      try {
        if (!graph.current) {
          const context = new AudioContext();
          const analyser = context.createAnalyser();
          analyser.fftSize = 1024;
          analyser.minDecibels = -91;
          analyser.maxDecibels = -36;
          analyser.smoothingTimeConstant = .52;
          graph.current = { context, analyser, attached: false };
        }
        const engine = graph.current;
        const attach = () => {
          if (!node.isConnected || engine.context.state !== 'running') return;
          if (!engine.attached) {
            engine.context.createMediaElementSource(node).connect(engine.analyser);
            engine.analyser.connect(engine.context.destination);
            engine.attached = true;
          }
          begin();
        };
        if (engine.context.state === 'running') attach();
        else void engine.context.resume().then(attach).catch(() => {});
      } catch { /* The media element still plays when analysis is unavailable. */ }
    }

    const observer = new ResizeObserver(resize);
    observer.observe(surface);
    resize();
    node.addEventListener('playing', unlock);
    document.addEventListener('click', unlock, true);
    document.addEventListener('keydown', unlock, true);
    document.addEventListener('visibilitychange', begin);
    if (!node.paused) unlock();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      node.removeEventListener('playing', unlock);
      document.removeEventListener('click', unlock, true);
      document.removeEventListener('keydown', unlock, true);
      document.removeEventListener('visibilitychange', begin);
    };
  }, [audio]);

  return <canvas className="music-spectrum" ref={canvas} aria-hidden="true" data-active="false" />;
}
