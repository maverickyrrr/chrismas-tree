import { BufferAttribute, DynamicDrawUsage, MathUtils, type Camera, type Points } from 'three';
import { attractionFalloff, createAttractionMotion, followAttraction, returnAttraction, type AttractionMotion } from './attractionMotion';
import { createParticleProjector } from './scatterProjection';
import type { AttractionSource, ParticlePointer } from './particlePointer';

type Projector = ReturnType<typeof createParticleProjector>;
type ProjectParticle = (index: number, projector: Projector) => boolean;

export function createParticleAttraction(count: number, frequency: number) {
  const offsets = new BufferAttribute(new Float32Array(count * 2), 2).setUsage(DynamicDrawUsage);
  const projector = createParticleProjector();
  const particles = new Map<number, { source: AttractionSource; motion: AttractionMotion; nearX: number; nearY: number }>();
  let searchDelay = 0;
  let nextIndex = 0;
  let releaseId = -1;

  return {
    offsets,
    update(points: Points, camera: Camera, pointer: ParticlePointer, delta: number, project: ProjectParticle) {
      const released = releaseId !== pointer.releaseId;
      releaseId = pointer.releaseId;
      const mouse = pointer.active && pointer.cooldown === 0 && !released ? pointer : undefined;
      const meteor = pointer.meteor?.active ? pointer.meteor : undefined;
      const accepts = mouse || meteor;
      searchDelay = Math.max(0, searchDelay - delta);
      if (!accepts) {
        nextIndex = 0;
        searchDelay = 0;
        if (!particles.size) return;
      }

      const start = points.geometry.drawRange.start;
      const end = Math.min(count, start + points.geometry.drawRange.count);
      if (accepts) projector.prepare(points, camera, pointer.viewport.value);
      let firstChanged = count;
      let lastChanged = -1;
      const followDecay = Math.exp(-frequency * delta);

      for (const [index, particle] of particles) {
        const { motion, source } = particle;
        let home = false;
        let strength = 0;
        let targetX = 0;
        let targetY = 0;
        if (!motion.returning && (source === mouse || source === meteor) && index >= start && index < end && project(index, projector)) {
          const gapX = source.position.x - projector.point.x;
          const gapY = source.position.y - projector.point.y;
          targetX = gapX + particle.nearX;
          targetY = gapY + particle.nearY;
          const distance = Math.hypot(gapX - motion.x.position, gapY - motion.y.position);
          const reach = Math.hypot(targetX, targetY);
          strength = attractionFalloff(distance, source.radius * 1.4)
            * (1 - MathUtils.smootherstep(reach, source.reach * .70, source.reach * 1.28));
        }
        if (strength > 0) {
          followAttraction(motion, targetX * strength, targetY * strength, frequency, followDecay, delta);
        } else {
          home = returnAttraction(motion, delta, index % 2 ? 1 : -1, source.radius * .48);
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
      const mouseRadiusSq = mouse ? (mouse.radius * 1.4) ** 2 : 1;
      const meteorRadiusSq = meteor ? (meteor.radius * 1.4) ** 2 : 1;
      // Scan every point in the projected column, spreading the work across frames.
      for (let index = nextIndex; index < batchEnd; index++) {
        if (particles.has(index) || !project(index, projector)) continue;
        const { x, y } = projector.point;
        const mouseDistance = mouse ? ((x - mouse.position.x) ** 2 + (y - mouse.position.y) ** 2) / mouseRadiusSq : 1;
        const meteorDistance = meteor ? ((x - meteor.position.x) ** 2 + (y - meteor.position.y) ** 2) / meteorRadiusSq : 1;
        const distance = Math.min(mouseDistance, meteorDistance);
        const source = mouseDistance <= meteorDistance ? mouse : meteor;
        if (distance >= 1 || !source) continue;
        const dx = x - source.position.x;
        const dy = y - source.position.y;
        const spacing = MathUtils.lerp(.28, .62, distance);
        const turn = ((index % 11) - 5) * .012;
        particles.set(index, {
          source, motion: createAttractionMotion(), nearX: dx * spacing - dy * turn, nearY: dy * spacing + dx * turn,
        });
      }
      nextIndex = batchEnd;
      if (nextIndex >= end) searchDelay = .07;
    },
  };
}
