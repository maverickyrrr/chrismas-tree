import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { particlePointerShader, type ParticlePointer } from './particlePointer';
import { createParticleAttraction } from './particleAttraction';
import { particleSpreadForSize, scatterProjection, writeScatterPoint } from './scatterProjection';
import { createParticleSpread } from './sceneMotion';
import { createPointRasterUniforms, pointCoverageFragment, pointCoverageVertex, updatePointRasterUniforms } from './pointCoverage';
import { openingReveal, type OpeningTime } from './openingMotion';

// Adapted from three.js r169, webgl_buffergeometry_custom_attributes_particles.
// A single point cloud shares the spark texture, with independent sizes and phases.
const vertex = `
  attribute vec3 scattered;
  attribute vec3 tint;
  attribute vec3 variation;
  uniform float time;
  uniform float uExtraOpacity;
  uniform int uReducedCount;
  uniform vec4 phases;
  uniform vec2 pixelScale;
  varying vec3 lampColor;
  varying float shimmer;
  ${scatterProjection}
  ${particlePointerShader}
  ${pointCoverageVertex}
  ${openingReveal}
  void main() {
    float phase = variation.x;
    float wave = sin(time * 1.15 - position.y * .48 + .38 * sin(phase));
    shimmer = .88 + .09 * sin(time * 1.55 + phase) + .07 * wave;
    vec3 drift = vec3(sin(time*.48+phase), cos(time*.38+phase), sin(time*.31-phase));
    float spread = spreadForSize(phases, (variation.y - .9) / 2.4);
    float travel = clamp(spread, 0., 1.);
    float curve = .13 * sin(phase);
    vec4 formed = modelViewMatrix * vec4(position, 1.);
    vec4 viewPos = particleFlight(formed, scatterViewPosition(scattered + drift*.55, 22.), spread, curve);
    gl_Position = projectionMatrix * viewPos;
    moveAttractedParticle(gl_Position);
    float diameter = clamp(pointPixelRatio * mix(pixelScale.x,pixelScale.y,travel) * variation.y / max(1.,-viewPos.z), 3., 130.);
    setPointCoverage(gl_Position, diameter);
    lampColor = tint;
    shimmer *= mix(1.,1.4,travel) * variation.z;
    shimmer *= openingRevealAt((11. - position.y) / 22., .14 + .03 * phase);
    shimmer *= gl_VertexID < uReducedCount ? 1. : uExtraOpacity;
  }`;
const fragment = `
  uniform sampler2D spark;
  varying vec3 lampColor;
  varying float shimmer;
  ${pointCoverageFragment}
  void main() {
    vec2 uv = pointCoord();
    vec2 p = uv * 2. - 1.;
    float radius = length(p);
    if (radius > 1. || shimmer <= 0.) discard;
    float envelope = 1. - smoothstep(.70,1.,radius);
    vec4 texel = texture2D(spark, uv);
    float rays = texel.r * texel.a;
    float core = exp(-155. * dot(p,p));
    float halo = .54 * exp(-4.3 * radius) * envelope;
    vec3 radiance = lampColor * (halo + .73*rays) + vec3(1.,.91,.72)*core;
    vec3 light = radiance * shimmer * envelope;
    float peak = max(light.r, max(light.g, light.b));
    // Soften the brightest cores with one gain for all three color channels.
    float gain = 1. / (1. + .18 * peak);
    gl_FragColor = vec4(light * gain, min(peak * gain, 1.));
  }`;

function makeLights(count: number) {
  const formed = new Float32Array(count*3);
  const scattered = new Float32Array(count*3);
  const variation = new Float32Array(count*3);
  const tint = new Float32Array(count*3);
  const palette = [0xffb456,0xffdb97,0xffedbc,0xff9271,0x96f5d4].map(hex => new THREE.Color(hex));
  for (let i=0; i<count; i++) {
    const t = 1 - Math.sqrt(Math.random());
    const belt = i % 3 !== 0;
    const theta = belt ? t*33 + (Math.random()-.5)*.11 : Math.random()*2*Math.PI;
    const radius = (1-t)*9+.14;
    formed.set([Math.cos(theta)*radius,t*22-11,Math.sin(theta)*radius],i*3);
    writeScatterPoint(scattered, i * 3, 22, 8);
    const size = belt ? .9+Math.random()*1.25 : 1.4+Math.random()*1.9;
    variation.set([Math.random()*2*Math.PI,size,.72+Math.random()*.45],i*3);
    const color = palette[i % (belt ? 3 : 5)];
    color.toArray(tint,i*3);
  }
  return {formed,scattered,tint,variation};
}

export function GlowLights({ state, count, pointer, openingTime, scatterFramingDistance, extraOpacity, reducedCount }: {
  state: 'FORMED' | 'CHAOS';
  count: number;
  pointer: ParticlePointer;
  openingTime: OpeningTime;
  scatterFramingDistance: { value: number };
  extraOpacity: { value: number };
  reducedCount: number;
}) {
  const points = useRef<THREE.Points>(null);
  const attraction = useMemo(() => createParticleAttraction(count, 8.1), [count]);
  const formed = useMemo(() => new THREE.Vector3(), []);
  const scattered = useMemo(() => new THREE.Vector3(), []);
  const spark = useTexture('/particles/spark1.png');
  const buffers = useMemo(()=>makeLights(count),[count]);
  const motion = useMemo(() => createParticleSpread([5.2, 4.5, 3.8, 3.25]), []);
  const uniforms = useMemo(() => ({
    ...createPointRasterUniforms(),
    pointerViewport: pointer.viewport,
    spark: { value: spark },
    time: { value: 0 },
    uExtraOpacity: extraOpacity,
    uReducedCount: { value: reducedCount },
    uOpeningTime: openingTime,
    phases: { value: motion.value },
    pixelScale: { value: new THREE.Vector2(1, 1) },
    scatterFramingDistance,
  }), [spark, motion, pointer, openingTime, scatterFramingDistance, extraOpacity, reducedCount]);
  const elapsed = useRef(0);
  useFrame(({camera,size},dt)=>{
    elapsed.current += Math.min(dt,.1);
    uniforms.time.value = elapsed.current;
    motion.update(state === 'CHAOS' ? 1 : 0, dt);
    const formedScale = size.height * camera.projectionMatrix.elements[5] * .5;
    const frameHeight = camera instanceof THREE.PerspectiveCamera && camera.view?.enabled ? camera.view.fullHeight : size.height;
    uniforms.pixelScale.value.set(formedScale, formedScale * size.height / Math.max(1, frameHeight));
    if (!points.current) return;
    const geometry = points.current.geometry;
    if (extraOpacity.value === 0 && geometry.drawRange.count > reducedCount) {
      geometry.setDrawRange(0, reducedCount);
    }
    const time = elapsed.current;
    attraction.update(points.current, camera, pointer, dt, (index, projector) => {
      const offset = index * 3;
      const phase = buffers.variation[offset];
      const spread = particleSpreadForSize(motion.value, (buffers.variation[offset + 1] - .9) / 2.4);
      formed.fromArray(buffers.formed, offset);
      scattered.fromArray(buffers.scattered, offset);
      scattered.x += Math.sin(time * .48 + phase) * .55;
      scattered.y += Math.cos(time * .38 + phase) * .55;
      scattered.z += Math.sin(time * .31 - phase) * .55;
      return projector.project(formed, scattered, 22, scatterFramingDistance.value, spread, .13 * Math.sin(phase));
    });
  });
  return <points ref={points} frustumCulled={false} renderOrder={3} onBeforeRender={renderer => updatePointRasterUniforms(renderer, uniforms)}>
    <bufferGeometry>
      <bufferAttribute attach="attributes-position" args={[buffers.formed,3]} />
      <bufferAttribute attach="attributes-scattered" args={[buffers.scattered,3]} />
      <bufferAttribute attach="attributes-tint" args={[buffers.tint,3]} />
      <bufferAttribute attach="attributes-variation" args={[buffers.variation,3]} />
      <primitive object={attraction.offsets} attach="attributes-attractionOffset" />
    </bufferGeometry>
    <shaderMaterial uniforms={uniforms} vertexShader={vertex} fragmentShader={fragment}
      transparent premultipliedAlpha blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false}/>
  </points>;
}

