import type { MeteorAppearance } from '../shared/meteors';

function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function createMeteorWake(canvas: HTMLCanvasElement, meteor: MeteorAppearance) {
  const context = canvas.getContext('2d');
  if (!context) return null;
  const random = seededRandom(meteor.seed);
  const hue = meteor.tail === 'sparks' ? 25 + random() * 22
    : meteor.tail === 'stardust' ? 185 + random() * 88 : 143 + random() * 47;
  const companionHue = hue + (meteor.tail === 'sparks' ? -17 : meteor.tail === 'stardust' ? 45 : 126);
  const phase = random() * Math.PI * 2;
  const dots = Array.from({ length: 54 }, () => ({
    phase: random(), speed: .62 + random() * .8, spread: (random() - .5) * 2,
    radius: .36 + random() ** 3 * 2.15, warm: random() < .42,
  }));
  const pad = 22;
  const height = 100;
  let length = 120;

  const resize = (nextLength: number, angle: number) => {
    length = nextLength;
    const width = length + pad * 2;
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    canvas.style.right = `${-pad}px`;
    canvas.style.top = `${-height / 2}px`;
    canvas.style.transformOrigin = `${length + pad}px 50%`;
    canvas.style.transform = `rotate(${angle}rad)`;
    context.setTransform(dpr, 0, 0, dpr, dpr * (length + pad), dpr * height / 2);
  };

  const render = (seconds: number, compact: boolean) => {
    const ctx = context;
    ctx.clearRect(-length - pad, -height / 2, length + pad * 2, height);
    ctx.globalCompositeOperation = 'lighter';

    const pathGradient = ctx.createLinearGradient(-length, 0, 0, 0);
    pathGradient.addColorStop(0, `hsla(${companionHue},85%,61%,0)`);
    pathGradient.addColorStop(.42, `hsla(${companionHue},88%,65%,.57)`);
    pathGradient.addColorStop(.8, `hsla(${hue},92%,65%,.78)`);
    pathGradient.addColorStop(1, `hsla(${hue},94%,88%,.93)`);
    ctx.fillStyle = pathGradient;
    ctx.strokeStyle = pathGradient;

    if (meteor.tail === 'aurora') {
      for (let layer = 0; layer < 3; layer++) {
        const spread = 7 + layer * 4;
        const ribbonY = (u: number) =>
          (Math.sin(u * 9 - seconds * 3.1 + phase + layer * .9) * spread + Math.sin(u * 17 + seconds * 2) * 2) * Math.sin(u * Math.PI);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        for (let step = 1; step <= 20; step++) {
          const u = step / 20;
          ctx.lineTo(-u * length, ribbonY(u) - Math.sin(Math.PI * u) * (4 + layer * 1.3));
        }
        for (let step = 20; step >= 0; step--) {
          const u = step / 20;
          ctx.lineTo(-u * length, ribbonY(u) + Math.sin(Math.PI * u) * (5 + layer * 1.4));
        }
        ctx.closePath();
        ctx.globalAlpha = .35 - layer * .07;
        ctx.fill();
        ctx.globalAlpha = .48 - layer * .1;
        ctx.lineWidth = layer === 0 ? 1.35 : .8;
        ctx.stroke();
      }
    } else {
      ctx.beginPath();
      ctx.moveTo(-length, 0);
      ctx.quadraticCurveTo(-length * .53, -1.3, 1, meteor.tail === 'sparks' ? -2.2 : -.9);
      ctx.lineTo(1, meteor.tail === 'sparks' ? 2.2 : .9);
      ctx.quadraticCurveTo(-length * .53, 1.3, -length, 0);
      ctx.globalAlpha = meteor.tail === 'stardust' ? .43 : 1;
      ctx.fill();
    }

    const count = Math.round((meteor.tail === 'aurora' ? 27 : meteor.tail === 'sparks' ? 39 : 54) * (compact ? .66 : 1));
    for (let i = 0; i < count; i++) {
      const dot = dots[i];
      const age = (dot.phase + seconds * dot.speed) % 1;
      const width = meteor.tail === 'sparks' ? 29 : meteor.tail === 'stardust' ? 17 : 15;
      const sway = meteor.tail === 'stardust'
        ? (i % 2 ? -1 : 1) * Math.sin(age * 8.2 + seconds * 2.5 + phase) * 9
        : Math.sin(seconds * 5 + dot.phase * 19) * 3;
      const y = (dot.spread * width + sway) * Math.sin(Math.PI * age);
      const x = -age * length;
      ctx.globalAlpha = Math.sin(age * Math.PI) * (1 - age) ** (meteor.tail === 'stardust' ? .55 : 1) * .95;
      ctx.fillStyle = `hsl(${dot.warm ? companionHue : hue}, 89%, ${dot.radius > 1.3 ? 91 : 76}%)`;
      ctx.beginPath();
      ctx.ellipse(x, y, dot.radius * (meteor.tail === 'sparks' ? 1.9 : 1), dot.radius, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 1;
    const core = ctx.createRadialGradient(0, 0, 0, 0, 0, 17);
    core.addColorStop(0, '#fffcf3');
    core.addColorStop(.18, `hsl(${hue},95%,91%)`);
    core.addColorStop(.41, `hsla(${hue},95%,64%,.66)`);
    core.addColorStop(1, `hsla(${hue},95%,54%,0)`);
    ctx.fillStyle = core;
    ctx.fillRect(-17, -17, 34, 34);
  };

  return { resize, render };
}
