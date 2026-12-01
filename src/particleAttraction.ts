import { BufferAttribute, DynamicDrawUsage, MathUtils, type Camera, type Points } from 'three';
import { createSpring } from './sceneMotion';
import { createParticleProjector } from './scatterProjection';
import type { ParticlePointer } from './particlePointer';

type Spring = ReturnType<typeof createSpring>;
type Projector = ReturnType<typeof createParticleProjector>;
type ProjectParticle = (index: number, projector: Projector) => boolean;

function glide(spring: Spring, target: number, frequency: number, decay: number, delta: number) {
  const displacement = spring.position - target;
  const slope = spring.velocity + frequency * displacement;
  spring.position = target + (displacement + slope * delta) * decay;
  spring.velocity = (spring.velocity - frequency * slope * delta) * decay;
}

export function createParticleAttraction(count: number, frequency: number) {
  const offsets = new BufferAttribute(new Float32Array(count * 2), 2).setUsage(DynamicDrawUsage);
  const projector = createParticleProjector();
  const particles = new Map<number, { x: Spring; y: Spring; nearX: number; nearY: number; following: boolean }>();
  let searchDelay = 0;
  let nextIndex = 0;
  let releaseId = -1;

  return {
    offsets,
    update(points: Points, camera: Camera, pointer: ParticlePointer, delta: number, project: ProjectParticle) {
      const released = releaseId !== pointer.releaseId;
      releaseId = pointer.releaseId;
      const accepts = pointer.active && pointer.cooldown === 0 && !released;
      searchDelay = Math.max(0, searchDelay - delta);
      if (!accepts) {
        nextIndex = 0;
        searchDelay = 0;
        if (!particles.size) return;
      }

      const cursor = pointer.position;
      const start = points.geometry.drawRange.start;
      const end = Math.min(count, start + points.geometry.drawRange.count);
      if (accepts) projector.prepare(points, camera, pointer.viewport.value);
      let firstChanged = count;
      let lastChanged = -1;
      const followDecay = Math.exp(-frequency * delta);
      const releaseSpeed = 6.8;
      const releaseDecay = Math.exp(-releaseSpeed * delta);

      for (const [index, particle] of particles) {
        let x = 0;
        let y = 0;
        if (particle.following) {
          const visible = accepts && index >= start && index < end && project(index, projector);
          if (visible) {
            x = cursor.x + particle.nearX - projector.point.x;
            y = cursor.y + particle.nearY - projector.point.y;
          }
          if (!visible || Math.hypot(x, y) > pointer.reach) {
            x = y = 0;
            particle.following = false;
            particle.x.velocity = particle.y.velocity = 0;
          }
        }

        const speed = particle.following ? frequency : releaseSpeed;
        const decay = particle.following ? followDecay : releaseDecay;
        const previousX = offsets.getX(index);
        const previousY = offsets.getY(index);
        glide(particle.x, x, speed, decay, delta);
        glide(particle.y, y, speed, decay, delta);
        const home = !particle.following && Math.hypot(particle.x.position, particle.y.position) < .05;
        const nextX = home ? 0 : particle.x.position;
        const nextY = home ? 0 : particle.y.position;
        if (home || Math.abs(nextX - previousX) > .008 || Math.abs(nextY - previousY) > .008) {
          offsets.setXY(index, nextX, nextY);
          firstChanged = Math.min(firstChanged, index);
          lastChanged = Math.max(lastChanged, index);
        }
        if (home) particles.delete(index);
      }
      if (lastChanged >= 0) {
        offsets.addUpdateRange(firstChanged * 2, (lastChanged - firstChanged + 1) * 2);
        offsets.needsUpdate = true;
      }

      if (!accepts || searchDelay > 0) return;
      if (nextIndex < start || nextIndex >= end) nextIndex = start;
      const batchEnd = Math.min(end, nextIndex + 4400);
      const radiusSquared = pointer.radius * pointer.radius;
      // Scan every point in the projected column, spreading the work across frames.
      for (let index = nextIndex; index < batchEnd; index++) {
        if (particles.has(index) || !project(index, projector)) continue;
        const x = projector.point.x - cursor.x;
        const y = projector.point.y - cursor.y;
        const distance = x * x + y * y;
        if (distance <= radiusSquared) {
          const spacing = MathUtils.lerp(.28, .62, distance / radiusSquared);
          const turn = ((index % 11) - 5) * .012;
          particles.set(index, {
            x: createSpring(), y: createSpring(), nearX: x * spacing - y * turn, nearY: y * spacing + x * turn, following: true,
          });
        }
      }
      nextIndex = batchEnd;
      if (nextIndex >= end) searchDelay = .07;
    },
  };
}
