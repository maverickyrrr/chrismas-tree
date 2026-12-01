import { MathUtils } from 'three';
import { createSpring } from './sceneMotion';

type Spring = ReturnType<typeof createSpring>;

type ReturnPath = {
  elapsed: number;
  startX: number;
  startY: number;
  slopeX: number;
  slopeY: number;
  damping: number;
  turnRate: number;
};

export function createAttractionMotion() {
  return { x: createSpring(), y: createSpring(), returning: null as ReturnPath | null };
}

export type AttractionMotion = ReturnType<typeof createAttractionMotion>;

export function attractionFalloff(distance: number, radius: number) {
  return 1 - MathUtils.smootherstep(distance, radius * .16, radius);
}

function glide(spring: Spring, target: number, frequency: number, decay: number, delta: number) {
  const displacement = spring.position - target;
  const slope = spring.velocity + frequency * displacement;
  spring.position = target + (displacement + slope * delta) * decay;
  spring.velocity = (spring.velocity - frequency * slope * delta) * decay;
}

export function followAttraction(motion: AttractionMotion, x: number, y: number, frequency: number, decay: number, delta: number) {
  motion.returning = null;
  glide(motion.x, x, frequency, decay, delta);
  glide(motion.y, y, frequency, decay, delta);
}

export function returnAttraction(motion: AttractionMotion, delta: number, direction: number, driftLimit: number, arcScale = 1) {
  const { x, y } = motion;
  if (!motion.returning) {
    const speed = Math.hypot(x.velocity, y.velocity);
    const distance = Math.hypot(x.position, y.position);
    if (speed < .08 && distance < .04) {
      x.position = x.velocity = y.position = y.velocity = 0;
      return true;
    }

    const extent = MathUtils.smoothstep(distance + speed * .12, 12, 108);
    const damping = Math.max(MathUtils.lerp(6.5, 4.65, extent) + 2 * (1 - arcScale), speed / (Math.E * driftLimit));
    const tangent = x.position * y.velocity - y.position * x.velocity;
    const winding = Math.abs(tangent) > .18 * distance * speed ? Math.sign(tangent) : direction;
    const turnRate = winding * arcScale * MathUtils.lerp(1.35, 4.2, extent);
    motion.returning = {
      elapsed: 0,
      startX: x.position,
      startY: y.position,
      // Transform the current velocity into the rotating, damped frame.
      slopeX: x.velocity + damping * x.position + turnRate * y.position,
      slopeY: y.velocity + damping * y.position - turnRate * x.position,
      damping,
      turnRate,
    };
  }

  const path = motion.returning;
  path.elapsed += delta;
  const time = path.elapsed;
  const decay = Math.exp(-path.damping * time);
  const angle = path.turnRate * time;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const basisX = path.startX + path.slopeX * time;
  const basisY = path.startY + path.slopeY * time;
  const velocityX = path.slopeX - path.damping * basisX - path.turnRate * basisY;
  const velocityY = path.slopeY - path.damping * basisY + path.turnRate * basisX;

  // Position and velocity share one curve from release to rest.
  x.position = decay * (basisX * cosine - basisY * sine);
  y.position = decay * (basisX * sine + basisY * cosine);
  x.velocity = decay * (velocityX * cosine - velocityY * sine);
  y.velocity = decay * (velocityX * sine + velocityY * cosine);
  if (Math.hypot(x.position, y.position) < .04 && Math.hypot(x.velocity, y.velocity) < .28) {
    x.position = x.velocity = y.position = y.velocity = 0;
    motion.returning = null;
    return true;
  }
  return false;
}
