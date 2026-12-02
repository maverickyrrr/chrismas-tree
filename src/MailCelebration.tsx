import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

// Three rising comet trails meet at the star. The second particle group unfolds
// from that same point in curved, falling trails, like a willow firework.
export const mailShowSeconds = 5.9;
const vertex = `
  uniform float uTime;
  uniform float uPixels;
  uniform float uCalm;
  attribute vec4 aSeed;
  varying vec3 vColor;
  varying float vLight;
  const float tau = 6.2831853;
  void main() {
    float t = uTime;
    float trail = position.x;
    float branch = position.y;
    float size = aSeed.z;
    vec3 p;
    if (position.z < .5) {
      float climb = t / 2.10 - trail * .57;
      float h = smoothstep(0., 1., climb);
      float radius = (1. - h) * 10.6 + .28;
      float angle = branch * tau / 3. + h * mix(11.2,2.5,uCalm) + .16 * sin(trail * 6. + branch);
      radius += aSeed.x * (.07 + trail * .55);
      p = vec3(cos(angle)*radius, -11.7 + 24.4*h + aSeed.y*(.1+trail*.6), sin(angle)*radius);
      vLight = (1.-smoothstep(.2,1.,trail)) * smoothstep(-.035,.07,climb) * (1.-smoothstep(.97,1.15,climb));
      vColor = mix(vec3(1.65,.67,.16), vec3(1.9,1.65,.93), 1.-trail);
      if (branch > 1.5) vColor = mix(vec3(.47,.98,.83), vec3(1.2,1.55,1.04), 1.-trail);
    } else {
      float shell = mod(branch,3.);
      float angle = floor(branch/3.) * 2.399963 + shell*.65;
      float age = t - 2.03 - shell*.58 - aSeed.w*.14 - trail*.42;
      float travel = max(0., age);
      float tilt = mix(-.32,1.0,fract(floor(branch/3.)*.414214));
      vec3 direction = vec3(cos(angle)*sqrt(1.-tilt*tilt),tilt,sin(angle)*sqrt(1.-tilt*tilt));
      float spread = (1.-exp(-1.85*travel)) * (5.3 + shell*2.2 + 2.6*aSeed.w);
      p = vec3(0.,12.7,0.) + direction*spread;
      p.y -= (1.15+shell*.21)*travel*travel;
      p.x += .36*travel*travel;
      if (shell > 1.5) {
        p.y -= 1.5*travel*travel;
        p.xz += vec2(sin(travel*2.8+angle),cos(travel*2.8+angle))*.32*travel;
      }
      p += vec3(aSeed.x, aSeed.y, aSeed.x*aSeed.y)*trail*.38;
      float shimmer = mix(1., .65+.35*sin(branch+travel*8.),smoothstep(.9,1.7,travel)*(1.-uCalm));
      vLight = smoothstep(-.04,.12,age)*(1.-smoothstep(1.05,2.35,travel))*(1.-trail*.85)*shimmer;
      vColor = shell < .5 ? vec3(1.9,1.03,.32) : shell < 1.5 ? mix(vec3(.22,1.12,.87),vec3(1.48,.43,.63),step(.48,aSeed.w)) : mix(vec3(1.68,.94,.39),vec3(1.95,1.74,1.14),aSeed.w);
      p = mix(p,vec3(0.,12.7,0.)+(p-vec3(0.,12.7,0.))*.52,uCalm);
      vLight *= 1. - .48*uCalm;
    }
    vec4 eye = modelViewMatrix * vec4(p,1.);
    gl_Position = projectionMatrix * eye;
    gl_PointSize = clamp(uPixels * (1.5+4.6*size*size)*(1.-trail*.42)*39./max(8.,-eye.z),1.,16.);
  }`;
const fragment = `
  varying vec3 vColor;
  varying float vLight;
  void main() {
    float r = length(gl_PointCoord-.5)*2.;
    if (r>1. || vLight<=.005) discard;
    gl_FragColor=vec4(vColor, (exp(-4.*r*r)-.018)*vLight);
  }`;

export function MailCelebration({ time, small }: { time: {value:number}; small: boolean }) {
  const flare = useRef<THREE.Mesh>(null);
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const { positions, seeds } = useMemo(() => {
    const helix = small ? 1400 : 2700, rays = small ? 162 : 294, tail = small ? 17 : 23;
    const count = helix + rays * tail;
    const positions = new Float32Array(count * 3), seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const burst = i >= helix;
      const branch = burst ? Math.floor((i-helix)/tail) : i%3;
      positions.set([burst ? ((i-helix)%tail)/(tail-1) : Math.random(), branch, Number(burst)], 3*i);
      seeds.set([Math.random()*2-1, Math.random()*2-1, Math.random(), (branch * .61803399 + .37) % 1], 4*i);
    }
    return { positions, seeds };
  }, [small]);
  const uniforms = useMemo(() => ({ uTime: time, uPixels: { value: 1 }, uCalm:{value:Number(calm)} }), [time,calm]);
  useFrame(({gl,camera}) => { uniforms.uPixels.value = gl.getPixelRatio(); flare.current?.quaternion.copy(camera.quaternion); });
  return <><points frustumCulled={false} renderOrder={3}>
    <bufferGeometry>
      <bufferAttribute attach="attributes-position" args={[positions,3]} />
      <bufferAttribute attach="attributes-aSeed" args={[seeds,4]} />
    </bufferGeometry>
    <shaderMaterial uniforms={uniforms} vertexShader={vertex} fragmentShader={fragment}
      transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
  </points>
  <mesh ref={flare} position={[0,12.7,0]} renderOrder={4}>
    <planeGeometry args={[19,19]} />
    <shaderMaterial uniforms={uniforms} vertexShader={`varying vec2 vUv;
      void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`}
      fragmentShader={`uniform float uTime; uniform float uCalm; varying vec2 vUv;
        void main() {
          vec2 p=(vUv-.5)*2.;
          float r=length(p);
          float t=uTime-1.82;
          float rise=smoothstep(0.,.48,t)*(1.-smoothstep(.65,3.95,t));
          float rays=exp(-abs(p.x)*80.)*exp(-abs(p.y)*4.5)+exp(-abs(p.y)*100.)*exp(-abs(p.x)*3.5);
          float ring=0.;
          for(int i=0;i<3;i++){
            float age=t-.17-float(i)*.58;
            float radius=.12+max(0.,age)*.75;
            ring+=exp(-abs(r-radius)*77.)*smoothstep(0.,.15,age)*(1.-smoothstep(.35,1.12,age));
          }
          float light=rise*(.65*rays+.55*exp(-r*r*19.))+.24*ring;
          gl_FragColor=vec4(mix(vec3(1.3,.53,.14),vec3(1.7,1.45,.82),exp(-r*7.)),light*(1.-.7*uCalm)*(1.-smoothstep(.82,1.,r)));
        }`} transparent depthWrite={false} depthTest={false} blending={THREE.AdditiveBlending} toneMapped={false} />
  </mesh></>;
}
