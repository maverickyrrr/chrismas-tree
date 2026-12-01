import { BufferAttribute, DynamicDrawUsage, MathUtils, type Camera, type Points } from 'three';
import { attractionFalloff, createAttractionMotion, followAttraction, returnAttraction, type AttractionMotion } from './attractionMotion';
import { createParticleProjector } from './scatterProjection';
import type { ParticlePointer } from './particlePointer';

type Projector = ReturnType<typeof createParticleProjector>;
type ProjectParticle = (index: number, projector: Projector) => boolean;

export function createParticleAttraction(count: number, frequency: number) {
  const offsets = new BufferAttribute(new Float32Array(count * 2), 2).setUsage(DynamicDrawUsage);
  const projector = createParticleProjector();
  const particles = new Map<number, { motion: AttractionMotion; nearX: number; nearY: number }>();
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
      const radius = pointer.radius * 1.4;
      const start = points.geometry.drawRange.start;
      const end = Math.min(count, start + points.geometry.drawRange.count);
      if (accepts) projector.prepare(points, camera, pointer.viewport.value);
      let firstChanged = count;
      let lastChanged = -1;
      const followDecay = Math.exp(-frequency * delta);

      for (const [index, particle] of particles) {
        const motion = particle.motion;
        let home = false;
        let strength = 0;
        let targetX = 0;
        let targetY = 0;
        if (!motion.returning && accepts && index >= start && index < end && project(index, projector)) {
          const gapX = cursor.x - projector.point.x;
          const gapY = cursor.y - projector.point.y;
          targetX = gapX + particle.nearX;
          targetY = gapY + particle.nearY;
          const distance = Math.hypot(gapX - motion.x.position, gapY - motion.y.position);
          const reach = Math.hypot(targetX, targetY);
          strength = attractionFalloff(distance, radius)
            * (1 - MathUtils.smootherstep(reach, pointer.reach * .70, pointer.reach * 1.28));
        }
        if (strength > 0) {
          followAttraction(motion, targetX * strength, targetY * strength, frequency, followDecay, delta);
        } else {
          home = returnAttraction(motion, delta, index % 2 ? 1 : -1, pointer.radius * .48);
        }
        const previousX = offsets.getX(index);
        const previousY = offsets.getY(index);
        const nextX = motion.x.position;
        const nextY = motion.y.position;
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
      const radiusSquared = radius * radius;
      // Scan every point in the projected column, spreading the work across frames.
      for (let index = nextIndex; index < batchEnd; index++) {
        if (particles.has(index) || !project(index, projector)) continue;
        const x = projector.point.x - cursor.x;
        const y = projector.point.y - cursor.y;
        const distance = x * x + y * y;
        if (distance < radiusSquared) {
          const spacing = MathUtils.lerp(.28, .62, distance / radiusSquared);
          const turn = ((index % 11) - 5) * .012;
          particles.set(index, {
            motion: createAttractionMotion(), nearX: x * spacing - y * turn, nearY: y * spacing + x * turn,
          });
        }
      }
      nextIndex = batchEnd;
      if (nextIndex >= end) searchDelay = .07;
    },
  };
}
