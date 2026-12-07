import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { MathUtils, Vector2 } from 'three';

export const particlePointerShader = `
  uniform vec2 pointerViewport;
  attribute vec2 attractionOffset;

  void moveAttractedParticle(inout vec4 clipPosition) {
    clipPosition.xy += attractionOffset / pointerViewport * clipPosition.w;
  }
`;

export type AttractionSource = { active: boolean; position: Vector2; radius: number; reach: number };

export function sizeAttraction(source: AttractionSource, shortSide: number, touch = false) {
  source.radius = touch ? MathUtils.clamp(shortSide * .15, 48, 79) : MathUtils.clamp(shortSide * .096, 54, 106);
  source.reach = MathUtils.clamp(shortSide * .32, 130, 240);
}

export type ParticlePointer = ReturnType<typeof useParticlePointer>;

export function useParticlePointer(enabled = true, meteor?: AttractionSource) {
  const surface = useThree(state => state.events.connected ?? state.gl.domElement);
  const pointer = useMemo(() => ({
    active: false,
    touch: false,
    lastMove: 0,
    cooldown: 0,
    releaseId: 0,
    target: new Vector2(),
    position: new Vector2(),
    radius: 65,
    reach: 150,
    meteor,
    viewport: { value: new Vector2(1, 1) },
  }), [meteor]);

  useEffect(() => {
    if (!enabled || !(surface instanceof HTMLElement)) return;
    const fingers = new Set<number>();
    let multiTouch = false;

    const releaseField = () => {
      if (pointer.active) pointer.releaseId++;
      pointer.active = false;
    };
    const track = (event: PointerEvent) => {
      const rect = surface.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width * 2 - 1;
      const y = 1 - (event.clientY - rect.top) / rect.height * 2;
      if (!rect.width || !rect.height || Math.abs(x) > 1 || Math.abs(y) > 1) {
        releaseField();
        return;
      }

      if (pointer.active) {
        const elapsed = MathUtils.clamp((event.timeStamp - pointer.lastMove) / 1000, .012, .08);
        const distance = Math.hypot((x - pointer.target.x) * rect.width * .5, (y - pointer.target.y) * rect.height * .5);
        const limit = MathUtils.clamp(Math.min(rect.width, rect.height) * 1.75, 780, 1450);
        if (distance > 14 && distance / elapsed > limit) {
          pointer.releaseId++;
          pointer.cooldown = .14;
        }
      }
      pointer.target.set(x, y);
      pointer.lastMove = event.timeStamp;
      pointer.active = true;
      pointer.touch = event.pointerType === 'touch';
    };
    const down = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') {
        releaseField();
        return;
      }
      fingers.add(event.pointerId);
      if (fingers.size > 1) {
        multiTouch = true;
        releaseField();
      } else if (!multiTouch) {
        track(event);
      }
    };
    const move = (event: PointerEvent) => {
      const touch = event.pointerType === 'touch';
      if (touch ? !multiTouch && fingers.has(event.pointerId) : fingers.size === 0 && event.buttons === 0) track(event);
    };
    const release = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') {
        if (fingers.size === 0 && event.type === 'pointerup') track(event);
        return;
      }
      if (!fingers.delete(event.pointerId)) return;
      releaseField();
      if (!fingers.size) multiTouch = false;
    };
    const leave = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') releaseField();
    };
    const reset = () => {
      fingers.clear();
      multiTouch = false;
      releaseField();
    };

    surface.addEventListener('pointerdown', down);
    surface.addEventListener('pointermove', move);
    surface.addEventListener('pointerup', release);
    surface.addEventListener('pointercancel', release);
    surface.addEventListener('lostpointercapture', release);
    surface.addEventListener('pointerleave', leave);
    window.addEventListener('blur', reset);
    return () => {
      surface.removeEventListener('pointerdown', down);
      surface.removeEventListener('pointermove', move);
      surface.removeEventListener('pointerup', release);
      surface.removeEventListener('pointercancel', release);
      surface.removeEventListener('lostpointercapture', release);
      surface.removeEventListener('pointerleave', leave);
      window.removeEventListener('blur', reset);
      reset();
    };
  }, [enabled, pointer, surface]);

  useFrame(({ size }, delta) => {
    const half = pointer.viewport.value.set(Math.max(1, size.width * .5), Math.max(1, size.height * .5));
    const shortSide = 2 * Math.min(half.x, half.y);
    sizeAttraction(pointer, shortSide, pointer.touch);
    pointer.position.copy(pointer.target).multiply(half);
    pointer.cooldown = Math.max(0, pointer.cooldown - delta);
  }, -2);

  return pointer;
}
