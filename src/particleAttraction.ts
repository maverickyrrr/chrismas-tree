import { BufferAttribute, DynamicDrawUsage, type Camera, type Points } from 'three';
import { createSpring } from './sceneMotion';
import { createParticleProjector } from './scatterProjection';
import type { ParticlePointer } from './particlePointer';

type Spring = ReturnType<typeof createSpring>;
type Projector = ReturnType<typeof createParticleProjector>;
type ProjectParticle = (index: number, projector: Projector) => boolean;

function glide(spring: Spring, target: number, frequency: number, delta: number) {
  const displacement = spring.position - target;
  const slope = spring.velocity + frequency * displacement;
  const decay = Math.exp(-frequency * delta);
  spring.position = target + (displacement + slope * delta) * decay;
  spring.velocity = (spring.velocity - frequency * slope * delta) * decay;
}

export function createParticleAttraction(count: number, capacity: number, frequency: number, searchBudget = 5600) {
  const offsets = new BufferAttribute(new Float32Array(count * 2), 2).setUsage(DynamicDrawUsage);
  const projector = createParticleProjector();
  const particles = new Map<number, { x: Spring; y: Spring; nearX: number; nearY: number; following: boolean }>();
  let searchDelay = 0;
  let releaseId = -1;

  return {
    offsets,
    update(points: Points, camera: Camera, pointer: ParticlePointer, delta: number, project: ProjectParticle) {
      const released = releaseId !== pointer.releaseId;
      releaseId = pointer.releaseId;
      const accepts = pointer.active && pointer.cooldown === 0 && !released;
      searchDelay = Math.max(0, searchDelay - delta);
      if (!accepts && !particles.size) return;

      const cursor = pointer.position;
      const start = points.geometry.drawRange.start;
      const end = Math.min(count, start + points.geometry.drawRange.count);
      projector.prepare(points, camera, pointer.viewport.value);
      let following = 0;
      let changed = false;

      for (const [index, particle] of particles) {
        let x = 0;
        let y = 0;
        if (particle.following) {
          const visible = accepts && index >= start && index < end && project(index, projector);
          if (visible) {
            x = cursor.x + particle.nearX - projector.point.x;
            y = cursor.y + particle.nearY - projector.point.y;
          }
          if (visible && Math.hypot(x, y) <= pointer.reach) {
            following++;
          } else {
            x = y = 0;
            particle.following = false;
            particle.x.velocity = particle.y.velocity = 0;
          }
        }

        const speed = particle.following ? frequency : 6.8;
        glide(particle.x, x, speed, delta);
        glide(particle.y, y, speed, delta);
        const home = !particle.following && Math.hypot(particle.x.position, particle.y.position) < .05;
        offsets.setXY(index, home ? 0 : particle.x.position, home ? 0 : particle.y.position);
        offsets.addUpdateRange(index * 2, 2);
        changed = true;
        if (home) particles.delete(index);
      }
      if (changed) offsets.needsUpdate = true;

      if (!accepts || following >= capacity || searchDelay > 0 || particles.size >= capacity * 3) return;
      searchDelay = .075;
      const candidates: { index: number; x: number; y: number; distance: number }[] = [];
      const visibleCount = end - start;
      const sampleCount = Math.min(visibleCount, searchBudget);
      const radiusSquared = pointer.radius * pointer.radius;
      for (let sample = 0; sample < sampleCount; sample++) {
        const index = start + Math.floor(sample * visibleCount / sampleCount);
        if (particles.has(index) || !project(index, projector)) continue;
        const x = projector.point.x - cursor.x;
        const y = projector.point.y - cursor.y;
        const distance = x * x + y * y;
        if (distance <= radiusSquared) candidates.push({ index, x, y, distance });
      }
      candidates.sort((a, b) => a.distance - b.distance);
      for (const { index, x, y } of candidates.slice(0, capacity - following)) {
        // Keep the captured points loosely spaced around the tip.
        const turn = ((index % 11) - 5) * .017;
        particles.set(index, {
          x: createSpring(), y: createSpring(), nearX: x * .44 - y * turn, nearY: y * .44 + x * turn, following: true,
        });
      }
    },
  };
}
