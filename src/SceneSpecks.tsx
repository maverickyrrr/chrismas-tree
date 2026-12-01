import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, Color, Vector3, type Points } from 'three';
import { createParticleAttraction } from './particleAttraction';
import { particlePointerShader, type ParticlePointer } from './particlePointer';
import { createPointRasterUniforms, pointCoverageFragment, pointCoverageVertex, updatePointRasterUniforms } from './pointCoverage';
import { writeScatterPoint } from './scatterProjection';
import type { OpeningTime } from './openingMotion';

const vertex = `
  uniform float time;
  uniform float distant;
  uniform float openingTime;
  attribute float seed;
  varying float strength;
  ${pointCoverageVertex}
  ${particlePointerShader}

  void main() {
    float phase = time * .38 + seed * 6.283185;
    vec3 drift = vec3(sin(phase), cos(phase * .86), sin(phase * .73 + .7)) * .22;
    vec4 view = modelViewMatrix * vec4(position + drift, 1.);
    float depth = -view.z;
    float sizeAtDistance = mix(45., 190. + 195. * seed, distant) / max(8., depth);
    float pixels = sizeAtDistance * pointPixelRatio;
    float diameter = clamp(pixels, 2., 8.);
    strength = (.40 + .18 * seed) * min(1., pow(pixels / diameter, 2.)) * smoothstep(4., 12., depth)
      * smoothstep(5.0, 6.7, openingTime);
    gl_Position = projectionMatrix * view;
    moveAttractedParticle(gl_Position);
    setPointCoverage(gl_Position, diameter);
  }
`;

const fragment = `
  uniform vec3 tint;
  varying float strength;
  ${pointCoverageFragment}

  void main() {
    float radius = distance(pointCoord(), vec2(.5));
    float opacity = strength * exp(-8. * radius * radius) * (1. - smoothstep(.24, .53, radius));
    gl_FragColor = vec4(tint, opacity);
  }
`;

export function SceneSpecks({ pointer, openingTime, distant = false }: {
  pointer: ParticlePointer;
  openingTime: OpeningTime;
  distant?: boolean;
}) {
  const count = distant ? 600 : 160;
  const points = useRef<Points>(null);
  const attraction = useMemo(() => createParticleAttraction(count, 8.3), [count]);
  const projected = useMemo(() => new Vector3(), []);
  const { positions, seeds } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      if (distant) writeScatterPoint(positions, i * 3, 290, 240);
      else {
        positions[i * 3] = (Math.random() - .5) * 46;
        positions[i * 3 + 1] = (Math.random() - .5) * 46;
        positions[i * 3 + 2] = (Math.random() - .5) * 46;
      }
      seeds[i] = Math.random();
    }
    return { positions, seeds };
  }, [count, distant]);
  const uniforms = useMemo(() => ({
    ...createPointRasterUniforms(),
    pointerViewport: pointer.viewport,
    time: { value: 0 },
    openingTime,
    distant: { value: Number(distant) },
    tint: { value: new Color(distant ? '#e9ebed' : '#eceff1') },
  }), [pointer, distant, openingTime]);

  useFrame(({ clock, camera }, delta) => {
    const time = clock.elapsedTime;
    uniforms.time.value = time;
    if (!points.current) return;
    attraction.update(points.current, camera, pointer, delta, (index, projector) => {
      const phase = time * .38 + seeds[index] * Math.PI * 2;
      projected.fromArray(positions, index * 3);
      projected.x += Math.sin(phase) * .22;
      projected.y += Math.cos(phase * .86) * .22;
      projected.z += Math.sin(phase * .73 + .7) * .22;
      return projector.projectFormed(projected);
    });
  });
  return <points ref={points} frustumCulled={false} onBeforeRender={renderer => updatePointRasterUniforms(renderer, uniforms)}>
    <bufferGeometry>
      <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      <bufferAttribute attach="attributes-seed" args={[seeds, 1]} />
      <primitive object={attraction.offsets} attach="attributes-attractionOffset" />
    </bufferGeometry>
    <shaderMaterial uniforms={uniforms} vertexShader={vertex} fragmentShader={fragment}
      transparent depthWrite={false} blending={AdditiveBlending} />
  </points>;
}
