import { MathUtils } from 'three';
import { openingTiming } from './openingMotion';

const segmentsPerRibbon = 9;
const maxWindRadius = .53;

function ribbonCenter(age: number, time: number, side: number, aspect: number, point: number[]) {
  if (age < openingTiming.feet) {
    const s = age / openingTiming.feet;
    point[0] = side * aspect * 1.08 * (1 - s) ** 2 * (1 + s);
    point[1] = -.88 - .045 * s + .345 * s * s + .02 * (1 - s) ** 2 * Math.sin(11 * s - time * 2.8);
    return;
  }

  const s = (age - openingTiming.feet) / (openingTiming.exit - openingTiming.feet);
  const lead = Math.min(s / .07, 1);
  const turn = (s - .035 * lead * (2 - lead)) / .965;
  const radius = MathUtils.lerp(.086, .029, s) * (1 - MathUtils.smoothstep(s, .86, 1));
  point[0] = -side * radius * Math.sin(turn * 8 * Math.PI + .22 * Math.sin(turn * 9));
  point[1] = -.58 + s * (.812 + s * (2.296 - 1.348 * s));
}

export function createOpeningSnowMotion(gatherTimes: Float32Array, seeds: Float32Array) {
  const count = gatherTimes.length;
  const positions = new Float32Array(count * 3);
  const motion = new Float32Array(count * 3);
  const fallSpeeds = new Float32Array(count);
  const driftPhases = new Float32Array(count);
  const pockets = Array.from({ length: 6 }, () => ({
    x: (Math.random() - .5) * 1.64, y: (Math.random() - .5) * 1.6,
  }));
  const segments = Array.from({ length: 2 * segmentsPerRibbon }, () => ({ x: 0, y: 0, dx: 0, dy: 0, inverseLength: 0 }));
  const start = [0, 0];
  const end = [0, 0];
  let time = 0;
  let aspect = 1;

  for (let i = 0; i < count; i++) {
    const index = i * 3;
    positions[index] = Math.random() * 2 - 1;
    positions[index + 1] = Math.random() * 2.08 - 1.04;
    if (Math.random() < .19) {
      positions[index + 1] = 1.05 + Math.random() * .40;
    } else if (Math.random() < .28) {
      const pocket = pockets[Math.floor(Math.random() * pockets.length)];
      positions[index] = pocket.x + .35 * (Math.random() + Math.random() - 1);
      positions[index + 1] = pocket.y + .38 * (Math.random() + Math.random() - 1);
    }
    positions[index + 2] = gatherTimes[i];
    fallSpeeds[i] = .09 + .36 * Math.random() ** 1.4;
    driftPhases[i] = Math.random() * Math.PI * 2;
    motion[index + 1] = -fallSpeeds[i];
  }
  const endTime = Math.max(...gatherTimes);

  function advance(delta: number) {
    time += delta;
    const front = Math.min(openingTiming.exit, time - openingTiming.launch);
    const rear = Math.max(0, time - openingTiming.launch - openingTiming.stagger);
    const segmentTime = (front - rear) / segmentsPerRibbon;
    const active = segmentTime > .00001;
    const windRadius = Math.min(maxWindRadius, .12 + aspect * .58);
    if (active) {
      let index = 0;
      for (const side of [-1, 1]) {
        ribbonCenter(rear, time, side, aspect, start);
        for (let i = 0; i < segmentsPerRibbon; i++) {
          ribbonCenter(rear + (i + 1) * segmentTime, time, side, aspect, end);
          const segment = segments[index++];
          segment.x = start[0];
          segment.y = start[1];
          segment.dx = end[0] - start[0];
          segment.dy = end[1] - start[1];
          segment.inverseLength = 1 / Math.max(.000000001, segment.dx ** 2 + segment.dy ** 2);
          start[0] = end[0];
          start[1] = end[1];
        }
      }
    }

    const ease = 1 - Math.exp(-6 * delta);
    const breeze = .022 * Math.sin(time * 1.13 - .6);
    for (let flake = 0; flake < count; flake++) {
      const i = flake * 3;
      // The shader takes over from this position and velocity as the flake joins the tree.
      if (time > positions[i + 2]) continue;
      const seed = seeds[flake];
      const x = positions[i];
      const y = positions[i + 1];
      const fallSpeed = fallSpeeds[flake];
      const sway = Math.sin(time * (.65 + 1.76 * seed) + driftPhases[flake]);
      let targetX = breeze + (.024 + .064 * seed) * sway;
      let targetY = -fallSpeed * (1 + .12 * sway);
      let force = 0;
      if (active) {
        let nearest = windRadius ** 2;
        let pullX = 0;
        let pullY = 0;
        let flowX = 0;
        let flowY = 0;
        for (const segment of segments) {
          const dx = x - segment.x;
          const dy = y - segment.y;
          const phase = MathUtils.clamp((dx * segment.dx + dy * segment.dy) * segment.inverseLength, 0, 1);
          const toX = phase * segment.dx - dx;
          const toY = phase * segment.dy - dy;
          const squared = toX * toX + toY * toY;
          if (squared >= nearest) continue;
          nearest = squared;
          pullX = toX;
          pullY = toY;
          flowX = segment.dx / segmentTime;
          flowY = segment.dy / segmentTime;
        }
        force = 1 - MathUtils.smoothstep(Math.sqrt(nearest), .025, windRadius);
        const carry = force * (.7 + .30 * seed);
        targetX += carry * (.76 * flowX + 2 * pullX + .16 * sway);
        targetY += carry * (.65 + MathUtils.clamp(.81 * flowY, 0, 1.35) + .85 * pullY);
      }

      motion[i] = MathUtils.lerp(motion[i], targetX, ease);
      motion[i + 1] = MathUtils.lerp(motion[i + 1], targetY, ease);
      motion[i + 2] = MathUtils.lerp(motion[i + 2], force, ease);
      positions[i] += motion[i] * delta;
      positions[i + 1] += motion[i + 1] * delta;
      if (positions[i + 1] < -1.13 || (positions[i + 1] > 1.14 && motion[i + 1] > 0) || Math.abs(positions[i]) > aspect + .22) {
        positions[i] = aspect * (2 * Math.random() - 1);
        positions[i + 1] = 1.07 + .37 * Math.random();
        motion[i] = 0;
        motion[i + 1] = -fallSpeed;
        motion[i + 2] = 0;
      }
    }
  }

  return {
    positions, motion,
    update(targetTime: number, nextAspect: number) {
      const resized = nextAspect !== aspect;
      if (resized) {
        const ratio = nextAspect / aspect;
        for (let i = 0; i < positions.length; i += 3) positions[i] *= ratio;
        aspect = nextAspect;
      }
      const until = Math.min(targetTime, endTime);
      const stepped = until - time > .00001;
      while (until - time > .00001) advance(Math.min(until - time, 1 / 60));
      return resized || stepped;
    },
  };
}
