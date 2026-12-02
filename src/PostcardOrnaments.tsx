import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { postcardPicture, type Postcard } from '../shared/postcards';
import type { ParticlePointer } from './particlePointer';
import { attractionFalloff, createAttractionMotion, followAttraction, returnAttraction } from './attractionMotion';
import { createSpring, springTo } from './sceneMotion';
import { openingGrowth, type OpeningTime } from './openingMotion';

interface Props {
  card: Postcard; slot: number; scattered: boolean; pointer: ParticlePointer; openingTime: OpeningTime;
  onRead: (card: Postcard, origin: {x:number; y:number}) => void;
}
const vertex = `varying vec2 vUv;
  void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const fragment = `uniform sampler2D photo; varying vec2 vUv;
  void main(){
    vec3 paper=vec3(.94,.85,.66);
    vec2 uv=(vUv-vec2(.045,.12))/vec2(.91,.82);
    vec3 color=any(lessThan(uv,vec2(0.))) || any(greaterThan(uv,vec2(1.))) ? paper : texture2D(photo,uv).rgb;
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
  }`;

export function PostcardOrnament({ card, slot, scattered, pointer, openingTime, onRead }: Props) {
  const mesh = useRef<THREE.Mesh>(null);
  const url = postcardPicture(card).image;
  const uniforms = useMemo(() => ({ photo: { value: null as THREE.Texture | null } }), []);
  useEffect(() => {
    const image = new Image();
    let texture: THREE.CanvasTexture | undefined;
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width=256; canvas.height=160;
      const context = canvas.getContext('2d');
      if (!context) return;
      context.drawImage(image,0,0,canvas.width,canvas.height);
      texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      uniforms.photo.value = texture;
    };
    image.src = url;
    return () => { image.onload = null; uniforms.photo.value = null; texture?.dispose(); };
  }, [url, uniforms]);
  const state = useMemo(() => ({
    spread: createSpring(), pull: createAttractionMotion(), anchor: new THREE.Vector3(),
    current: new THREE.Vector3(), screen: new THREE.Vector3(), age: 0, release: -1,
  }), []);
  useFrame(({camera, clock}, delta) => {
    const object = mesh.current;
    if (!object) return;
    const a = slot * 2.399963 + .16;
    const h = .12 + ((slot * .381966 + .32) % 1) * .65;
    const r = (1-h)*9+.72;
    const spread = springTo(state.spread, scattered ? 1 : 0, 3.1, delta);
    state.anchor.set(
      Math.sin(a)*r*(1+1.25*spread),
      (h*22-11)*(1+.53*spread)+.09*Math.sin(clock.elapsedTime+slot),
      Math.cos(a)*r*(1+.7*spread),
    );
    if (!state.age) state.current.copy(state.anchor);
    state.age += delta;
    state.current.lerp(state.anchor, 1-Math.exp(-5*delta));
    object.position.copy(state.current);
    const projected = state.screen.copy(state.current);
    object.parent!.localToWorld(projected).project(camera);
    const half = pointer.viewport.value;
    const dx = pointer.position.x-projected.x*half.x, dy = pointer.position.y-projected.y*half.y;
    const distance = Math.hypot(dx,dy);
    const strength = pointer.active && pointer.cooldown === 0 && state.release === pointer.releaseId && projected.z < 1
      ? attractionFalloff(distance,pointer.radius*1.25) : 0;
    state.release = pointer.releaseId;
    if (strength) {
      const movement = strength * Math.min(.55, 22/Math.max(1,distance));
      followAttraction(state.pull,dx*movement,dy*movement,9,Math.exp(-9*delta),delta);
    } else returnAttraction(state.pull,delta,1,7,.3);
    if (state.pull.x.position || state.pull.y.position) {
      projected.x += state.pull.x.position/half.x;
      projected.y += state.pull.y.position/half.y;
      object.position.copy(object.parent!.worldToLocal(projected.unproject(camera)));
    }
    object.quaternion.copy(camera.quaternion);
    object.rotateZ(.1*Math.sin(a+clock.elapsedTime*.85));
    const growth = openingGrowth(openingTime.value,.2) * THREE.MathUtils.smoothstep(state.age,0,.65);
    object.visible = growth > .01;
    object.scale.setScalar(growth*(1+strength*.12));
  });
  return <mesh ref={mesh} onClick={event => {
    if (event.delta > 5 || !mesh.current?.visible) return;
    event.stopPropagation(); onRead(card,{ x:event.clientX, y:event.clientY });
  }}>
    <planeGeometry args={[2.35,1.52]} />
    <shaderMaterial uniforms={uniforms} vertexShader={vertex} fragmentShader={fragment} />
  </mesh>;
}
