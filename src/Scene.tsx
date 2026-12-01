import { HangingOrnaments } from './HangingOrnaments';
import { makeHangingLayout } from './ornamentLayout';
import { GlowLights } from './GlowLights';
import { TopStar } from './TopStar';
import { SceneSpecks } from './SceneSpecks';
import { particlePointerShader, useParticlePointer, type ParticlePointer } from './particlePointer';
import { createParticleAttraction } from './particleAttraction';
import { particleSpreadForSize, scatterProjection, writeScatterPoint } from './scatterProjection';
import { createParticleSpread, createSpring, springTo } from './sceneMotion';
import { createPointRasterUniforms, pointCoverageFragment, pointCoverageVertex, updatePointRasterUniforms } from './pointCoverage';
import { openingDuration, openingGrowth, openingReveal, openingRibbon, type OpeningTime } from './openingMotion';
import { useLayoutEffect, useMemo, useRef, Suspense, type RefObject } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import {
  OrbitControls,

  PerspectiveCamera,
  useTexture
} from '@react-three/drei';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import { MathUtils } from 'three';
const mobile = window.matchMedia('(max-width: 740px)').matches;
const hangingLayout = makeHangingLayout(mobile);
const bodyPhotoPaths = Array.from({length: 6}, (_, i) => '/cards/winter-' + i + '.jpg');

// --- 视觉配置 ---
const CONFIG = {
  colors: {
    emerald: '#df9f43', // 纯正祖母绿
    gold: '#f8cc83',
    red: '#D32F2F',
    green: '#2E7D32',
    white: '#FFFFFF',   // 纯白色
    warmLight: '#FFD54F',
    lights: ['#fff4ca', '#eabc68', '#ffb988', '#d36149'], // 彩灯
    // 拍立得边框颜色池 (复古柔和色系)
    borders: ['#fff1d0', '#fff8e6'],
  },
  counts: {
    foliage: mobile ? 9500 : 17500,
    lights: mobile ? 320 : 560       // 彩灯数量
  },
  tree: { height: 22, radius: 9 }, // 树体尺寸
  photos: {
    // top 属性不再需要，因为已经移入 body
    body: bodyPhotoPaths
  }
};

// --- Shader Material (Foliage) ---
const foliageVertex = `
  uniform float uTime; uniform vec4 uSpread; attribute vec3 aTargetPos; attribute float aRandom;
  uniform float uExtraOpacity;
  uniform int uReducedCount;
  varying float vSpark; varying float vStrength; varying float vOpeningGlow;
  ${scatterProjection}
  ${particlePointerShader}
  ${pointCoverageVertex}
  ${openingReveal}
  ${openingRibbon}

  vec4 openingDustView(vec4 formed, float depth, out float opacity, out float glow) {
    float seed = fract(position.z * .163 + aRandom * 3.73);
    float arrive = openingArrival(depth) + mix(-.07, .06, seed);
    float start = arrive - mix(.79, 1.23, seed);
    float gather = openingEase(clamp((uOpeningTime - start) / (arrive - start), 0., 1.));
    float awaken = smoothstep(start - .38, start + .16, uOpeningTime);
    opacity = awaken * mix(.44, 1., gather);
    glow = .23 * (1. - gather);
    if (gather >= 1.) return formed;

    vec3 breeze = vec3(sin(.9 * uOpeningTime + position.y), cos(.72 * uOpeningTime + position.z), 0.) * .65;
    vec4 background = scatterViewPosition(position * vec3(.94, .83, 1.) + breeze, 25.);
    background.xyz *= max(1., (-formed.z + 7. + 7. * seed) / -background.z);
    background.xy = mix(background.xy, formed.xy * (background.z / formed.z), .18);
    return particleFlight(formed, background, 1. - gather, .19 * sin(seed * 6.283185));
  }

  void main() {
    vSpark = aRandom;
    vec3 noise = vec3(sin(uTime * 1.5 + position.x), cos(uTime + position.y), sin(uTime * 1.5 + position.z)) * 0.15;
    float pointSize = pow(aRandom, 5.);
    float spread = spreadForSize(uSpread, sqrt(pointSize));
    vec4 formed = modelViewMatrix * vec4(aTargetPos + noise, 1.0);
    float curve = (fract(aRandom * 17.73) - .5) * .2;
    bool opening = uOpeningTime < openingDone;
    bool ribbon = gl_VertexID % 7 == 0;
    float reveal = 1.;
    vOpeningGlow = 0.;
    vec4 mvPosition;
    if (opening && !ribbon) {
      mvPosition = openingDustView(formed, (11. - aTargetPos.y) / 22., reveal, vOpeningGlow);
    } else {
      mvPosition = particleFlight(formed, scatterViewPosition(position, 25.0), spread, curve);
    }
    gl_Position = projectionMatrix * mvPosition;
    moveAttractedParticle(gl_Position);
    float pixels = pointPixelRatio * (38.0 + 160.0 * pointSize) / max(1., -mvPosition.z);
    if (opening && ribbon) {
      float side = gl_VertexID % 14 == 0 ? -1. : 1.;
      gl_Position = openingRibbonPosition(aTargetPos, noise, gl_Position, fract(aRandom * 87.93),
        side, reveal, vOpeningGlow);
      float size = fract(aRandom * 143.17);
      pixels = mix(pixels, pointPixelRatio * (2.1 + 8. * pow(size, 6.)), vOpeningGlow);
    }
    float diameter = max(2., pixels);
    vStrength = reveal * min(1., pow(pixels / diameter, 2.)) * (gl_VertexID < uReducedCount ? 1. : uExtraOpacity);
    setPointCoverage(gl_Position, diameter);
  }
`;
const foliageFragment = `
  uniform vec3 uColor; varying float vSpark; varying float vStrength; varying float vOpeningGlow;
  ${pointCoverageFragment}
  void main() {
    float r = distance(pointCoord(), vec2(0.5)); if (r > 0.54 || vStrength <= 0.) discard;
    vec3 finalColor = mix(vec3(0.045,0.19,0.13), uColor, pow(vSpark,3.5)) * (0.65 + 0.6*vSpark);
    vec3 light = mix(vec3(.86,.38,.075), vec3(1.4,1.12,.62), exp(-34. * r * r));
    float soft = 1.0 - smoothstep(.12,.54,r);
    gl_FragColor = vec4(mix(finalColor, light, vOpeningGlow), soft * vStrength * .88);
  }
`;

// --- Helper: Tree Shape ---
const getTreePosition = () => {
  const h = CONFIG.tree.height; const rBase = CONFIG.tree.radius;
  const y = (Math.random() * h) - (h / 2); const normalizedY = (y + (h/2)) / h;
  const currentRadius = rBase * (1 - normalizedY); const theta = Math.random() * Math.PI * 2;
  const tier = 0.80 + 0.20 * Math.cos(normalizedY * 35.0 + theta * 1.6);
  const r = (0.6 + Math.random()*0.4) * currentRadius * tier;
  return [r * Math.cos(theta), y, r * Math.sin(theta)];
};

// --- Component: Foliage ---
const reducedFoliageCount = Math.floor(CONFIG.counts.foliage * .65);

const Foliage = ({ state, pointer, extraOpacity, openingTime }: {
  state: 'CHAOS' | 'FORMED';
  pointer: ParticlePointer;
  extraOpacity: { value: number };
  openingTime: OpeningTime;
}) => {
  const points = useRef<THREE.Points>(null);
  const attraction = useMemo(() => createParticleAttraction(CONFIG.counts.foliage, 9.1), []);
  const formed = useMemo(() => new THREE.Vector3(), []);
  const scattered = useMemo(() => new THREE.Vector3(), []);
  const motion = useMemo(() => createParticleSpread([11, 8.6, 6.8, 5.4]), []);
  const uniforms = useMemo(() => ({
    ...createPointRasterUniforms(),
    pointerViewport: pointer.viewport,
    uTime: { value: 0 },
    uOpeningTime: openingTime,
    uColor: { value: new THREE.Color(CONFIG.colors.emerald) },
    uSpread: { value: motion.value },
    uExtraOpacity: extraOpacity,
    uReducedCount: { value: reducedFoliageCount },
  }), [motion, pointer, extraOpacity, openingTime]);
  const { positions, targetPositions, randoms } = useMemo(() => {
    const count = CONFIG.counts.foliage;
    const positions = new Float32Array(count * 3); const targetPositions = new Float32Array(count * 3); const randoms = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      writeScatterPoint(positions, i * 3, 25);
      let [tx, ty, tz] = getTreePosition();
      const ribbon = i % 7 === 0;
      if (ribbon) {
        // Spread every prefix across the spiral so adaptive draw limits keep its full height.
        const pair = Math.floor(i / 14);
        const t = (pair * .61803398875 + Math.random() * 14 / count) % 1;
        ty = t * 22 - 11;
        const angle = t*33 + Math.random()*.13;
        const radius = (1-t)*9*(1+Math.random()*.04);
        tx = Math.cos(angle)*radius; tz = Math.sin(angle)*radius;
      }
      targetPositions[i*3] = tx; targetPositions[i*3+1] = ty; targetPositions[i*3+2] = tz;
      randoms[i] = ribbon ? 0.9+Math.random()*0.1 : Math.random();
    }
    return { positions, targetPositions, randoms };
  }, []);
  useFrame(({ clock, camera }, delta) => {
    motion.update(state === 'CHAOS' ? 1 : 0, delta);
    const time = clock.elapsedTime;
    uniforms.uTime.value = time;
    if (!points.current) return;
    attraction.update(points.current, camera, pointer, delta, (index, projector) => {
      const offset = index * 3;
      const seed = randoms[index];
      const angle = seed * 17.73;
      const spread = particleSpreadForSize(motion.value, seed ** 2.5);
      formed.fromArray(targetPositions, offset);
      scattered.fromArray(positions, offset);
      formed.x += Math.sin(time * 1.5 + scattered.x) * .15;
      formed.y += Math.cos(time + scattered.y) * .15;
      formed.z += Math.sin(time * 1.5 + scattered.z) * .15;
      return projector.project(formed, scattered, 25, spread, (angle - Math.floor(angle) - .5) * .2);
    });
  });
  return (
    <points ref={points} frustumCulled={false} onBeforeRender={renderer => updatePointRasterUniforms(renderer, uniforms)}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aTargetPos" args={[targetPositions, 3]} />
        <bufferAttribute attach="attributes-aRandom" args={[randoms, 1]} />
        <primitive object={attraction.offsets} attach="attributes-attractionOffset" />
      </bufferGeometry>
      <shaderMaterial uniforms={uniforms} vertexShader={foliageVertex} fragmentShader={foliageFragment}
        transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  );
};

// --- Component: Photo Ornaments (Double-Sided Polaroid) ---
const PhotoOrnaments = ({ state, openingTime }: { state: 'CHAOS' | 'FORMED'; openingTime: OpeningTime }) => {
  const textures = useTexture(CONFIG.photos.body);
  const count = hangingLayout.photo.length;
  const groupRef = useRef<THREE.Group>(null);

  const borderGeometry = useMemo(() => new THREE.PlaneGeometry(1.2, 1.5), []);
  const photoGeometry = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  const poses = useMemo(() => ({
    wobble: new THREE.Euler(),
    resting: new THREE.Quaternion(),
    tumbling: new THREE.Quaternion(),
  }), []);

  const data = useMemo(() => {
    const resting = new THREE.Object3D();
    const outward = new THREE.Vector3();
    return new Array(count).fill(0).map((_, i) => {
      const chaosPos = new THREE.Vector3((Math.random()-0.5)*70, (Math.random()-0.5)*70, (Math.random()-0.5)*70);
      const targetPos = hangingLayout.photo[i].position;
      const isBig = i % 4 === 0;
      const baseScale = isBig ? 1.15 : 0.8 + Math.random() * 0.25;
      const borderColor = CONFIG.colors.borders[Math.floor(Math.random() * CONFIG.colors.borders.length)];
      resting.position.copy(targetPos);
      resting.lookAt(outward.set(targetPos.x * 2, targetPos.y + 0.5, targetPos.z * 2));

      const rotationSpeed = {
        x: (Math.random() - 0.5) * 1.0,
        y: (Math.random() - 0.5) * 1.0,
        z: (Math.random() - 0.5) * 1.0
      };
      return {
        chaosPos, targetPos, scale: baseScale,
        textureIndex: i % textures.length,
        borderColor,
        motion: createSpring(),
        formedRotation: resting.quaternion.clone(),
        rotationSpeed,
        wobbleOffset: Math.random() * 10,
        wobbleSpeed: 0.5 + Math.random() * 0.5
      };
    });
  }, [textures, count]);

  useFrame((stateObj, delta) => {
    if (!groupRef.current) return;
    const target = state === 'CHAOS' ? 1 : 0;
    const time = stateObj.clock.elapsedTime;

    groupRef.current.children.forEach((group, i) => {
      const photo = data[i];
      const growth = openingGrowth(openingTime.value, .14 + (i % 7) * .037, .83);
      group.visible = growth > 0;
      if (!group.visible) return;
      group.scale.setScalar(photo.scale * growth);
      const spread = springTo(photo.motion, target, 2.7 / photo.scale, delta);
      const travel = MathUtils.clamp(spread, 0, 1);
      group.position.lerpVectors(photo.targetPos, photo.chaosPos, spread);
      group.position.y += 4.5 * travel * (1 - travel);

      const turn = travel * delta;
      poses.tumbling.setFromEuler(poses.wobble.set(
        turn * photo.rotationSpeed.x,
        turn * photo.rotationSpeed.y,
        turn * photo.rotationSpeed.z,
      ));
      group.quaternion.multiply(poses.tumbling);
      const wobbleX = Math.sin(time * photo.wobbleSpeed + photo.wobbleOffset) * 0.05;
      const wobbleZ = Math.cos(time * photo.wobbleSpeed * 0.8 + photo.wobbleOffset) * 0.05;
      poses.tumbling.setFromEuler(poses.wobble.set(wobbleX, 0, wobbleZ));
      poses.resting.copy(photo.formedRotation).multiply(poses.tumbling);
      group.quaternion.slerp(poses.resting, 1 - Math.exp(-5 * (1 - travel) * delta));
    });
  });

  return (
    <group ref={groupRef}>
      {data.map((obj, i) => (
        <group key={i} visible={openingTime.value >= openingDuration} scale={obj.scale} quaternion={obj.formedRotation}>
          {/* 正面 */}
          <group position={[0, 0, 0.015]}>
            <mesh geometry={photoGeometry}>
              <meshStandardMaterial
                map={textures[obj.textureIndex]}
                roughness={0.5} metalness={0}
                emissive={CONFIG.colors.white} emissiveMap={textures[obj.textureIndex]} emissiveIntensity={1.0}
                side={THREE.FrontSide}
              />
            </mesh>
            <mesh geometry={borderGeometry} position={[0, -0.15, -0.01]}>
              <meshStandardMaterial color={obj.borderColor} roughness={0.9} metalness={0} side={THREE.FrontSide} />
            </mesh>
          </group>
          {/* 背面 */}
          <group position={[0, 0, -0.015]} rotation={[0, Math.PI, 0]}>
            <mesh geometry={photoGeometry}>
              <meshStandardMaterial
                map={textures[obj.textureIndex]}
                roughness={0.5} metalness={0}
                emissive={CONFIG.colors.white} emissiveMap={textures[obj.textureIndex]} emissiveIntensity={1.0}
                side={THREE.FrontSide}
              />
            </mesh>
            <mesh geometry={borderGeometry} position={[0, -0.15, -0.01]}>
              <meshStandardMaterial color={obj.borderColor} roughness={0.9} metalness={0} side={THREE.FrontSide} />
            </mesh>
          </group>
        </group>
      ))}
    </group>
  );
};

// --- Main Scene Experience ---
export const Experience = ({ sceneState, rotationSpeed, formedFrame, opening, onOpeningEnd }: {
  sceneState: 'CHAOS' | 'FORMED';
  rotationSpeed: number;
  formedFrame: RefObject<HTMLDivElement>;
  opening: boolean;
  onOpeningEnd: () => void;
}) => {
  const controlsRef = useRef<any>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera>(null);
  const framingDistance = useRef(40);
  const pointer = useParticlePointer(!opening);
  const openingTime = useRef<OpeningTime>({ value: opening ? 0 : openingDuration }).current;
  const extraOpacity = useMemo(() => ({ value: 1 }), []);
  const [width, height] = useThree(s => [s.size.width, s.size.height]);

  useLayoutEffect(() => {
    const frame = formedFrame.current;
    const camera = cameraRef.current;
    if (!frame || !camera || !width || !height || !frame.offsetWidth || !frame.offsetHeight) return;

    // Keep the tree's destination fixed inside the full canvas in both states.
    const distance = Math.max(40, 28 * frame.offsetHeight / frame.offsetWidth);
    camera.position.multiplyScalar(distance / framingDistance.current);
    framingDistance.current = distance;
    camera.setViewOffset(frame.offsetWidth, frame.offsetHeight, -frame.offsetLeft, -frame.offsetTop, width, height);
  }, [formedFrame, width, height]);

  useFrame((_, delta) => {
    if (openingTime.value >= openingDuration) return;
    openingTime.value = opening ? Math.min(openingDuration, openingTime.value + Math.min(delta, .1)) : openingDuration;
    if (opening && openingTime.value === openingDuration) onOpeningEnd();
  }, -3);

  useFrame((_,delta) => {
    if (rotationSpeed && controlsRef.current) {
      controlsRef.current.setAzimuthalAngle(controlsRef.current.getAzimuthalAngle() + rotationSpeed * Math.min(delta, 0.05) * 30);
      controlsRef.current.update();
    }
  });

  return (
    <>
      <PerspectiveCamera ref={cameraRef} makeDefault manual position={[0, 2, 40]} fov={44} />
      <OrbitControls ref={controlsRef} enabled={!opening} enablePan={false} enableZoom={true} minDistance={21}
        maxDistance={Math.max(82, 42 * height / Math.max(1, width))}
        touches={{ ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE }}
        autoRotate={!opening && rotationSpeed === 0 && sceneState === 'FORMED'} autoRotateSpeed={0.3} maxPolarAngle={Math.PI / 1.7} />

      
      <SceneSpecks pointer={pointer} openingTime={openingTime} distant />
      <directionalLight position={[3,9,7]} intensity={2.1} color="#ffdeb3" />

      <ambientLight intensity={1.3} color="#fff1d2" />
      <pointLight position={[30, 30, 30]} intensity={100} color={CONFIG.colors.warmLight} />
      <pointLight position={[-30, 10, -30]} intensity={50} color={CONFIG.colors.gold} />
      <pointLight position={[0, -20, 10]} intensity={30} color="#ffffff" />

      <group position={[0, -1, 0]}>
        <Foliage state={sceneState} pointer={pointer} extraOpacity={extraOpacity} openingTime={openingTime} />
        <Suspense fallback={null}>
          <PhotoOrnaments state={sceneState} openingTime={openingTime} />
        </Suspense>
        <Suspense fallback={null}>
          <GlowLights state={sceneState} count={CONFIG.counts.lights} pointer={pointer} openingTime={openingTime} />
        </Suspense>
        {(['candy','star','bell'] as const).map(kind => (
          <HangingOrnaments key={kind} kind={kind} spots={hangingLayout[kind]} scattered={sceneState === 'CHAOS'}
            pointer={pointer} openingTime={openingTime} />
        ))}
        <TopStar formed={sceneState === 'FORMED'} height={CONFIG.tree.height / 2 + 1.8} openingTime={openingTime} />
        <SceneSpecks pointer={pointer} openingTime={openingTime} />
      </group>

      {!opening && <AdaptiveQuality extraOpacity={extraOpacity} />}
      {!mobile && <EffectComposer multisampling={0}>
        <Bloom luminanceThreshold={0.8} luminanceSmoothing={0.22} intensity={0.5} radius={0.5} mipmapBlur />
        <Vignette eskil={false} offset={0.1} darkness={0.2} />
      </EffectComposer>}
    </>
  );
};


function AdaptiveQuality({ extraOpacity }: { extraOpacity: { value: number } }) {
  const setDpr = useThree(s => s.setDpr);
  const sample = useRef({ time: 0, frames: 0, fade: 0, phase: 'measure' as 'measure' | 'fade' | 'done' });
  useFrame((s, dt) => {
    const current = sample.current;
    if (current.phase === 'done' || s.clock.elapsedTime < 3 || dt > 1) return;
    if (current.phase === 'fade') {
      current.fade = Math.min(1, current.fade + dt / .8);
      extraOpacity.value = 1 - MathUtils.smoothstep(current.fade, 0, 1);
      if (current.fade === 1) {
        setDpr(0.8);
        current.phase = 'done';
        s.scene.traverse(object => {
          if (object instanceof THREE.Points && object.geometry.getAttribute('aTargetPos')) {
            object.geometry.setDrawRange(0, reducedFoliageCount);
          }
        });
      }
      return;
    }
    current.time += dt;
    current.frames++;
    if (current.time > 2) {
      if (current.frames / current.time < 29) current.phase = 'fade';
      current.frames = current.time = 0;
    }
  });
  return null;
}
