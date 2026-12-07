import { useMemo, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { MathUtils, Vector2, Vector3 } from 'three';
import { sizeAttraction, type AttractionSource } from './particlePointer';
import { meteorIntervalMs, type MeteorAppearance } from '../shared/meteors';
import { createMeteorWake } from './meteorWake';
import type { MeteorSchedule } from './useMeteorSky';

const flightSeconds = 4.3;
const angleVariation = MathUtils.degToRad(7);

export type MeteorPreview = { meteor: MeteorAppearance };

function meteorPath(width: number, height: number, side: number, aimX: number, aimY: number, slant: number) {
  const startY = height * -.065;
  const travelY = height * 1.14;
  const fallToTree = aimY - startY;
  const roomToEnter = side === 1 ? aimX - width * .06 : width * .94 - aimX;
  const centerAngle = Math.max(MathUtils.degToRad(side === 1 ? 56 : 65), Math.atan2(height, width));
  // Keep the departure on screen horizontally while the line passes through the tree.
  const minAngle = Math.max(centerAngle - angleVariation, Math.atan2(fallToTree, roomToEnter));
  const maxAngle = Math.min(Math.PI / 2, Math.max(centerAngle + angleVariation, MathUtils.lerp(minAngle, Math.PI / 2, .28)));
  const slope = 1 / Math.tan(MathUtils.lerp(minAngle, maxAngle, slant));
  return { startX: aimX - side * fallToTree * slope, startY, travelX: side * travelY * slope, travelY };
}

export function useMeteorField(
  sky: MeteorSchedule,
  preview: MeteorPreview | null,
  enabled: boolean,
  visual: RefObject<HTMLDivElement>,
  tree?: { height: number; centerY: number },
) {
  const field = useMemo<AttractionSource>(() => ({ active: false, position: new Vector2(), radius: 54, reach: 130 }), []);
  const flight = useMemo(() => ({
    active: null as { meteor: MeteorAppearance; startedAt: number; cycle: number; wake: ReturnType<typeof createMeteorWake> } | null,
    lastPreview: null as MeteorPreview | null,
    lastSlot: -1, previewCycle: 0, width: 0, height: 0,
    path: { startX: 0, startY: 0, travelX: 0, travelY: 0 },
    projectedTree: new Vector3(),
  }), []);

  useFrame(({ camera, size: { width, height } }) => {
    const node = visual.current;
    if (!enabled || !node || !width || !height) {
      field.active = false;
      if (node && !node.hidden) node.hidden = true;
      return;
    }

    const now = performance.now() / 1000;
    const skyNow = Date.now() + sky.offset;
    const slot = Math.floor(skyNow / meteorIntervalMs);
    if (flight.active && now - flight.active.startedAt >= flightSeconds) flight.active = null;
    let starting = false;
    if (!flight.active) {
      const requested = preview && preview !== flight.lastPreview ? preview : null;
      const slotAge = (skyNow - slot * meteorIntervalMs) / 1000;
      const scheduled = slot !== flight.lastSlot && slotAge < flightSeconds ? sky.flights.find(item => item.slot === slot) : undefined;
      const meteor = requested?.meteor ?? scheduled?.meteor;
      if (meteor) {
        const canvas = node.querySelector('canvas');
        const label = node.querySelector('.meteor-name');
        if (label) label.textContent = meteor.name;
        if (requested) flight.lastPreview = requested;
        flight.lastSlot = slot;
        flight.active = {
          meteor, startedAt: requested ? now : now - slotAge,
          cycle: requested ? flight.previewCycle++ : slot,
          wake: canvas ? createMeteorWake(canvas, meteor) : null,
        };
        starting = true;
      }
    }
    if (!flight.active) {
      field.active = false;
      if (!node.hidden) node.hidden = true;
      return;
    }

    const { meteor, cycle, wake, startedAt } = flight.active;
    const pathChanged = starting || width !== flight.width || height !== flight.height;
    if (pathChanged) {
      flight.width = width;
      flight.height = height;
      const side = meteor.direction === 'left' || (meteor.direction === 'alternate' && cycle % 2 === 1) ? -1 : 1;
      // Keep a meteor's variation stable for this slot across viewers.
      const spread = (meteor.seed / 4294967296 + cycle * .61803398875) % 1;
      const slant = ((Math.imul(meteor.seed, 2654435761) >>> 0) / 4294967296 + cycle * .41421356237) % 1;
      const target = flight.projectedTree.set(0, .10 - spread * .20, 0);
      if (tree) {
        camera.updateWorldMatrix(true, false);
        target.set(0, tree.centerY + tree.height * MathUtils.lerp(.14, -.17, spread), 0).project(camera);
      }
      const aimX = MathUtils.clamp((1 + target.x) * .5, .13, .87) * width;
      const aimY = MathUtils.clamp((1 - target.y) * .5, .26, .74) * height;
      flight.path = meteorPath(width, height, side, aimX, aimY, slant);
      const { travelX, travelY } = flight.path;
      wake?.resize(MathUtils.clamp(Math.hypot(travelX, travelY) * .245, 86, width < 740 ? 178 : 285), Math.atan2(travelY, travelX));
    }

    const elapsed = now - startedAt;
    const progress = elapsed / flightSeconds;
    const { startX, startY, travelX, travelY } = flight.path;
    const x = startX + travelX * progress;
    const y = startY + travelY * progress;
    const opacity = MathUtils.smoothstep(progress, 0, .13) * (1 - MathUtils.smoothstep(progress, .83, 1));
    field.position.set(x - width * .5, height * .5 - y);
    sizeAttraction(field, Math.min(width, height));
    field.active = opacity > .015;

    node.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    node.style.opacity = String(opacity);
    wake?.render(elapsed, width < 740);
    if (node.hidden) node.hidden = false;
  }, -1);

  return field;
}
