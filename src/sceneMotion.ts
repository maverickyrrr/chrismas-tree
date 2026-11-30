import { Vector4 } from 'three';

export function createSpring(position = 0) {
  return { position, velocity: 0 };
}

export function springTo(spring: ReturnType<typeof createSpring>, target: number, frequency: number, delta: number) {
  const offset = spring.position - target;
  if (Math.abs(offset) < 0.0001 && Math.abs(spring.velocity) < 0.0005) {
    spring.position = target;
    spring.velocity = 0;
    return target;
  }

  // Exact underdamped spring step. Reversing the target keeps the current velocity.
  const dampingRatio = 0.83;
  const damping = frequency * dampingRatio;
  const oscillation = frequency * Math.sqrt(1 - dampingRatio * dampingRatio);
  const phase = oscillation * delta;
  const sine = Math.sin(phase);
  const cosine = Math.cos(phase);
  const decay = Math.exp(-damping * delta);
  const slope = (spring.velocity + damping * offset) / oscillation;
  const nextOffset = offset * cosine + slope * sine;
  spring.position = target + decay * nextOffset;
  spring.velocity = decay * (oscillation * (slope * cosine - offset * sine) - damping * nextOffset);
  return spring.position;
}

export function createParticleSpread(frequencies: readonly [number, number, number, number]) {
  const springs = frequencies.map(() => createSpring());
  const value = new Vector4(0, 0, 0, 0);
  return {
    value,
    update(target: number, delta: number) {
      springs.forEach((spring, i) => value.setComponent(i, springTo(spring, target, frequencies[i], delta)));
    },
  };
}
