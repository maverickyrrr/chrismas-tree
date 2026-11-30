import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';

// Adapted from three.js r169, webgl_buffergeometry_custom_attributes_particles.
// A single point cloud shares the spark texture, with independent sizes and phases.
const vertex = `
  attribute vec3 scattered;
  attribute vec3 tint;
  attribute vec3 variation;
  uniform float time, spread, pixelScale;
  varying vec3 lampColor;
  varying float shimmer;
  void main() {
    float phase = variation.x;
    float wave = sin(time * 1.7 - position.y * .65 + .24 * sin(phase));
    shimmer = .77 + .15 * sin(time * 2.2 + phase) + .4 * pow(.5 + .5 * wave, 6.);
    vec3 drift = vec3(sin(time*.48+phase), cos(time*.38+phase), sin(time*.31-phase));
    vec3 pos = mix(position, scattered + drift*.8, spread);
    float arc = sin(spread * 3.14159);
    pos.xz += arc * vec2(-position.z,position.x)*.65;
    vec4 viewPos = modelViewMatrix * vec4(pos,1.);
    gl_Position = projectionMatrix * viewPos;
    gl_PointSize = clamp(pixelScale * variation.y * (1.+.22*arc) / max(1.,-viewPos.z), 3., 130.);
    lampColor = tint;
    shimmer *= mix(1.,1.4,spread) * variation.z;
  }`;
const fragment = `
  uniform sampler2D spark;
  varying vec3 lampColor;
  varying float shimmer;
  void main() {
    vec2 p = gl_PointCoord * 2. - 1.;
    float radius = length(p);
    float envelope = 1. - smoothstep(.70,1.,radius);
    vec4 texel = texture2D(spark, gl_PointCoord);
    float rays = texel.r * texel.a;
    float core = exp(-155. * dot(p,p));
    float halo = .54 * exp(-4.3 * radius) * envelope;
    vec3 radiance = lampColor * (halo + .73*rays) + vec3(1.,.91,.72)*core;
    vec3 light = radiance * shimmer;
    gl_FragColor = vec4(light, clamp(max(light.r, max(light.g, light.b)), 0., 1.));
  }`;

function makeLights(count: number) {
  const formed = new Float32Array(count*3);
  const scattered = new Float32Array(count*3);
  const variation = new Float32Array(count*3);
  const tint = new Float32Array(count*3);
  const palette = [0xffb456,0xffdb97,0xffedbc,0xff9271,0x96f5d4].map(hex => new THREE.Color(hex));
  for (let i=0; i<count; i++) {
    const top = i === 0;
    const t = 1 - Math.sqrt(Math.random());
    const belt = i % 3 !== 0;
    const theta = belt ? t*33 + (Math.random()-.5)*.11 : Math.random()*2*Math.PI;
    const radius = (1-t)*9+.14;
    formed.set(top ? [0,12.8,.55] : [Math.cos(theta)*radius,t*22-11,Math.sin(theta)*radius],i*3);
    const angle = Math.random()*2*Math.PI;
    const elevation = Math.random()*2-1;
    const distance = 8+Math.random()*14;
    const ring = distance*Math.sqrt(1-elevation*elevation);
    scattered.set([ring*Math.cos(angle),distance*elevation,ring*Math.sin(angle)],i*3);
    const size = top ? 5.8 : belt ? .9+Math.random()*1.25 : 1.4+Math.random()*1.9;
    variation.set([Math.random()*2*Math.PI,size,top ? 1.25 : .72+Math.random()*.45],i*3);
    const color = top ? palette[2] : palette[i % (belt ? 3 : 5)];
    color.toArray(tint,i*3);
  }
  return {formed,scattered,tint,variation};
}

export function GlowLights({state,count}:{state:'FORMED'|'CHAOS',count:number}) {
  const spark = useTexture('/particles/spark1.png');
  const buffers = useMemo(()=>makeLights(count),[count]);
  const uniforms = useMemo(()=>({spark:{value:spark},time:{value:0},spread:{value:0},pixelScale:{value:1}}),[spark]);
  const elapsed = useRef(0);
  useFrame(({gl,camera,size},dt)=>{
    elapsed.current += Math.min(dt,.1);
    uniforms.time.value = elapsed.current;
    uniforms.spread.value = THREE.MathUtils.damp(uniforms.spread.value,state==='CHAOS'?1:0,2.8,dt);
    uniforms.pixelScale.value = size.height * gl.getPixelRatio() * camera.projectionMatrix.elements[5] * .5;
  });
  return <points frustumCulled={false} renderOrder={3}>
    <bufferGeometry>
      <bufferAttribute attach="attributes-position" args={[buffers.formed,3]} />
      <bufferAttribute attach="attributes-scattered" args={[buffers.scattered,3]} />
      <bufferAttribute attach="attributes-tint" args={[buffers.tint,3]} />
      <bufferAttribute attach="attributes-variation" args={[buffers.variation,3]} />
    </bufferGeometry>
    <shaderMaterial uniforms={uniforms} vertexShader={vertex} fragmentShader={fragment}
      transparent premultipliedAlpha blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false}/>
  </points>;
}

