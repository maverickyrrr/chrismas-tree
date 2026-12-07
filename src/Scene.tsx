import { MailCelebration } from './MailCelebration';
import { PostcardOrnament } from './PostcardOrnaments';
import type { Postcard } from '../shared/postcards';
import { HangingOrnaments } from './HangingOrnaments';
import { makeHangingLayout } from './ornamentLayout';
import { GlowLights } from './GlowLights';
import { TopStar } from './TopStar';
import { SceneSpecks } from './SceneSpecks';
import { createOpeningSnowMotion } from './openingSnowMotion';
import { particlePointerShader, useParticlePointer, type ParticlePointer } from './particlePointer';
import { createParticleAttraction } from './particleAttraction';
import { useMeteorField, type MeteorPreview } from './meteorMotion';
import type { MeteorSchedule } from './useMeteorSky';
import { particleSpreadForSize, scatterProjection, writeScatterPoint } from './scatterProjection';
import { createParticleSpread, createSpring, springTo } from './sceneMotion';
import { createPointRasterUniforms, pointCoverageFragment, pointCoverageVertex, updatePointRasterUniforms } from './pointCoverage';
import { openingDuration, openingReveal, openingRibbon, openingTiming, type OpeningTime } from './openingMotion';
import { useEffect, useLayoutEffect, useMemo, useRef, Suspense, type ElementRef, type MutableRefObject, type RefObject } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera } from '@react-three/drei';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import { MathUtils } from 'three';
const mobile = window.matchMedia('(max-width: 740px)').matches;
const hangingLayout = makeHangingLayout(mobile);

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
  },
  counts: {
    foliage: mobile ? 7440 : 13500,
    snow: mobile ? 400 : 680,
    ribbon: mobile ? 1060 : 2040,
    lights: mobile ? 320 : 560       // 彩灯数量
  },
  tree: { height: 22, radius: 9, centerY: -1 }, // 树体尺寸
};

// --- Shader Material (Foliage) ---
const foliageVertex = `
  uniform float uTime; uniform vec4 uSpread; attribute vec3 aTargetPos; attribute float aRandom;
  uniform float uExtraOpacity; uniform float uMailTime;
  uniform int uReducedCount; uniform int uSnowCount; uniform int uRibbonCount;
  attribute vec3 aSnowPosition; attribute vec3 aSnowMotion;
  varying float vSpark; varying float vStrength; varying float vOpeningGlow; varying float vSpiralSpark;
  varying vec3 vSnow; varying vec2 vSnowFlow;
  ${scatterProjection}
  ${particlePointerShader}
  ${pointCoverageVertex}
  ${openingReveal}
  ${openingRibbon}

  void gatherSnow(inout vec4 clip, inout float pixels, float depth, inout float reveal) {
    float seed = clamp((aRandom - .50) / .38, 0., 1.);
    float start = aSnowPosition.z;
    float elapsed = max(0., uOpeningTime - start);
    float progress = clamp(elapsed / max(.01, openingArrival(depth) - start), 0., 1.);
    if (progress >= 1.) return;

    float gather = openingEase(progress);
    float aspect = pointResolution.x / pointResolution.y;
    vec2 toNdc = vec2(1. / aspect, 1.);
    // Continue the flake's incoming velocity, then ease onto its permanent point in the tree.
    vec2 origin = aSnowPosition.xy + aSnowMotion.xy * (.34 * (1. - exp(-elapsed / .34)));
    vec2 destination = (clip.xy / clip.w) / toNdc;
    vec2 travel = destination - origin;
    float arc = 16. * progress * progress * (1. - progress) * (1. - progress);
    vec2 curve = vec2(-travel.y, travel.x) * (.15 * (seed - .5)) + vec2(0., .08);
    clip.xy = (mix(origin, destination, gather) + curve * arc) * toNdc * clip.w;

    float nearFlake = step(.977, fract(seed * 71.311 + .37));
    float wind = smoothstep(.10, .73, aSnowMotion.z);
    vec2 velocity = mix(aSnowMotion.xy, travel, smoothstep(.12, .72, progress));
    float trail = step(.86, seed) * smoothstep(.28, 1.05, length(velocity)) * max(wind, .75 * arc);
    float wakeAt = .63 * fract(seed * 149.79 + .21);
    float wake = smoothstep(wakeAt, wakeAt + .23 + .16 * seed, uOpeningTime);
    float shimmer = .91 + .09 * sin(uOpeningTime * (2.1 + seed) + seed * 32.);
    reveal = mix(wake * (.39 + .46 * seed) * shimmer, 1., gather);
    vSnow = vec3(1. - gather, min(1., .34 * nearFlake + .90 * wind + gather), trail);
    vSnowFlow = normalize(velocity + vec2(0., .00001));
    float snowPixels = 2.2 + 3.0 * seed * seed + 6.5 * nearFlake + 10. * trail;
    pixels = mix(pixels, pointPixelRatio * snowPixels, vSnow.x);
  }

  void main() {
    vSpark = aRandom;
    vec3 noise = vec3(sin(uTime * 1.5 + position.x), cos(uTime + position.y), sin(uTime * 1.5 + position.z)) * 0.15;
    float pointSize = pow(aRandom, 5.);
    float spread = spreadForSize(uSpread, sqrt(pointSize));
    vec4 formed = modelViewMatrix * vec4(aTargetPos + noise, 1.0);
    float curve = (fract(aRandom * 17.73) - .5) * .2;
    bool opening = uOpeningTime < openingDone;
    int ribbonIndex = gl_VertexID - uSnowCount;
    bool snow = ribbonIndex < 0;
    bool ribbon = !snow && ribbonIndex < uRibbonCount;
    float reveal = 1.;
    vOpeningGlow = 0.;
    vSpiralSpark = 0.;
    vSnow = vec3(0.);
    vSnowFlow = vec2(0., 1.);
    vec4 mvPosition = spread == 0. ? formed : particleFlight(formed, scatterViewPosition(position, 25.0), spread, curve);
    gl_Position = projectionMatrix * mvPosition;
    moveAttractedParticle(gl_Position);
    float pixels = pointPixelRatio * (38.0 + 160.0 * pointSize) / max(1., -mvPosition.z);
    if (opening && snow) {
      gatherSnow(gl_Position, pixels, (11. - aTargetPos.y) / 22., reveal);
    } else if (opening && ribbon) {
      float side = ribbonIndex % 2 == 0 ? -1. : 1.;
      gl_Position = openingRibbonPosition(aTargetPos, noise, gl_Position, fract(aRandom * 87.93),
        side, reveal, vOpeningGlow, vSpiralSpark);
      float size = fract(aRandom * 143.17);
      float twinkle = .74 + .26 * sin(uOpeningTime * 8. + size * 93.);
      vSpiralSpark *= .19 + .62 * twinkle * pow(size, 4.);
      pixels = mix(pixels, pointPixelRatio * (2.1 + 8. * pow(size, 6.)), vOpeningGlow);
    } else if (opening) {
      reveal = openingRevealAt((11. - aTargetPos.y) / 22., -.15 + .10 * aRandom);
    }
    if (uMailTime >= 0.) {
      float height = clamp((aTargetPos.y + 11.) / 22., 0., 1.);
      float wave = exp(-52. * pow(abs(height - (uMailTime / 2.1)), 2.));
      float cascade = exp(-36. * pow(abs(height - (1. - (uMailTime - 2.02) * .83)), 2.));
      float light = clamp(wave + .65 * cascade, 0., 1.) * (.25 + .75 * vSpark);
      vOpeningGlow = max(vOpeningGlow, light);
      pixels *= 1. + light * .85;
    }
    float diameter = max(2., pixels);
    vStrength = reveal * min(1., pow(pixels / diameter, 2.)) * (gl_VertexID < uReducedCount ? 1. : uExtraOpacity);
    setPointCoverage(gl_Position, diameter);
  }
`;
const foliageFragment = `
  uniform vec3 uColor; varying float vSpark; varying float vStrength; varying float vOpeningGlow; varying float vSpiralSpark;
  varying vec3 vSnow; varying vec2 vSnowFlow;
  ${pointCoverageFragment}
  void main() {
    vec2 point = (pointCoord() - .5) * vec2(2., -2.);
    float r = length(point) * .5; if (r > .54 || vStrength <= 0.) discard;
    vec3 finalColor = mix(vec3(0.045,0.19,0.13), uColor, pow(vSpark,3.5)) * (0.65 + 0.6*vSpark);
    vec3 light = mix(vec3(.86,.38,.075), vec3(1.4,1.12,.62), exp(-34. * r * r));
    float soft = 1.0 - smoothstep(.12,.54,r);
    vec3 starlight = vec3(1., .80, .43) * vSpiralSpark * exp(-33. * r * r);
    vec3 color = mix(finalColor, light, vOpeningGlow) + starlight;
    float shape = soft * .88;
    if (vSnow.x > 0.) {
      float r2 = dot(point, point);
      float snow = exp(-3.9 * r2) * (1. - smoothstep(.39, 1., r2));
      float gold = .80 * exp(-35. * r2) + .20 * exp(-5.5 * r2);
      float along = dot(point, vSnowFlow);
      float across = dot(point, vec2(vSnowFlow.y, -vSnowFlow.x));
      float tail = vSnow.z * .46 * exp(-95. * across * across)
        * smoothstep(-.94, -.08, along) * (1. - smoothstep(-.12, .06, along));
      color = mix(color, mix(vec3(.72, .82, .89), vec3(1., .73, .35), vSnow.y), vSnow.x);
      shape = mix(shape, mix(snow, gold, vSnow.y) + tail, vSnow.x);
    }
    gl_FragColor = vec4(color, shape * vStrength);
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

const Foliage = ({ state, pointer, extraOpacity, openingTime, mailTime, scatterFramingDistance }: {
  state: 'CHAOS' | 'FORMED';
  pointer: ParticlePointer;
  extraOpacity: { value: number };
  openingTime: OpeningTime;
  mailTime: { value: number };
  scatterFramingDistance: { value: number };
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
    uMailTime: mailTime,
    scatterFramingDistance,
    uColor: { value: new THREE.Color(CONFIG.colors.emerald) },
    uSpread: { value: motion.value },
    uExtraOpacity: extraOpacity,
    uReducedCount: { value: reducedFoliageCount },
    uSnowCount: { value: CONFIG.counts.snow },
    uRibbonCount: { value: CONFIG.counts.ribbon },
  }), [motion, pointer, extraOpacity, openingTime, mailTime, scatterFramingDistance]);
  const { positions, targetPositions, randoms, snowfall, snowPosition, snowWeather } = useMemo(() => {
    const count = CONFIG.counts.foliage;
    const positions = new Float32Array(count * 3); const targetPositions = new Float32Array(count * 3); const randoms = new Float32Array(count);
    const gatherTimes = new Float32Array(CONFIG.counts.snow);
    const snowSeeds = new Float32Array(CONFIG.counts.snow);
    let ribbonHeight = 0;
    let ribbonSeed = 0;
    for (let i = 0; i < count; i++) {
      writeScatterPoint(positions, i * 3, 25);
      let [tx, ty, tz] = getTreePosition();
      const ribbonIndex = i - CONFIG.counts.snow;
      const ribbon = ribbonIndex >= 0 && ribbonIndex < CONFIG.counts.ribbon;
      if (ribbon) {
        // Both sides start with the same timing and width, then settle into the 3D tree.
        if (ribbonIndex % 2 === 0) {
          const pair = ribbonIndex / 2;
          ribbonHeight = (pair * .61803398875 + Math.random() * 2 / CONFIG.counts.ribbon) % 1;
          ribbonSeed = .90 + Math.random() * .10;
        }
        const t = ribbonHeight;
        ty = t * 22 - 11;
        const angle = t * 33 + Math.random() * .13;
        const radius = (1 - t) * 9 * (1 + Math.random() * .04);
        tx = Math.cos(angle) * radius;
        tz = Math.sin(angle) * radius;
      }
      if (i < CONFIG.counts.snow) {
        const seed = Math.random();
        snowSeeds[i] = seed;
        const depth = (11 - ty) / 22;
        const arrive = openingTiming.launch + openingTiming.apex + (openingTiming.stagger + 1) * depth;
        gatherTimes[i] = arrive - (1.03 + .35 * seed);
        randoms[i] = .50 + .38 * seed;
      } else {
        randoms[i] = ribbon ? ribbonSeed : Math.random();
      }
      targetPositions.set([tx, ty, tz], i * 3);
    }
    const snowfall = createOpeningSnowMotion(gatherTimes, snowSeeds);
    return {
      positions, targetPositions, randoms, snowfall,
      snowPosition: new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage),
      snowWeather: new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage),
    };
  }, []);
  useFrame(({ clock, camera, size }, delta) => {
    motion.update(state === 'CHAOS' ? 1 : 0, delta);
    const time = clock.elapsedTime;
    uniforms.uTime.value = time;
    if (!points.current) return;
    const geometry = points.current.geometry;
    const showTime = openingTime.value;
    const preparingTree = showTime < openingTiming.launch + openingTiming.apex - .22;
    const qualityLimit = extraOpacity.value === 0 ? reducedFoliageCount : CONFIG.counts.foliage;
    const drawnCount = preparingTree ? CONFIG.counts.snow + CONFIG.counts.ribbon : qualityLimit;
    if (geometry.drawRange.count !== drawnCount) geometry.setDrawRange(0, drawnCount);
    if (showTime < openingDuration && size.width > 0 && size.height > 0 && snowfall.update(showTime, size.width / size.height)) {
      snowPosition.array.set(snowfall.positions);
      snowWeather.array.set(snowfall.motion);
      snowPosition.addUpdateRange(0, snowfall.positions.length);
      snowWeather.addUpdateRange(0, snowfall.motion.length);
      snowPosition.needsUpdate = snowWeather.needsUpdate = true;
    }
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
      return projector.project(formed, scattered, 25, scatterFramingDistance.value, spread, (angle - Math.floor(angle) - .5) * .2);
    });
  });
  return (
    <points ref={points} frustumCulled={false} onBeforeRender={renderer => updatePointRasterUniforms(renderer, uniforms)}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aTargetPos" args={[targetPositions, 3]} />
        <bufferAttribute attach="attributes-aRandom" args={[randoms, 1]} />
        <primitive object={snowPosition} attach="attributes-aSnowPosition" />
        <primitive object={snowWeather} attach="attributes-aSnowMotion" />
        <primitive object={attraction.offsets} attach="attributes-attractionOffset" />
      </bufferGeometry>
      <shaderMaterial uniforms={uniforms} vertexShader={foliageVertex} fragmentShader={foliageFragment}
        transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  );
};

// --- Main Scene Experience ---
export const Experience = ({ sceneState, rotationSpeed, formedFrame, opening, onOpeningEnd, celebration, centerTree, cards, onRead, modalOpen, treeStar, sky, meteorPreview, meteorVisual }: {
  sceneState: 'CHAOS' | 'FORMED';
  rotationSpeed: number;
  formedFrame: RefObject<HTMLDivElement>;
  opening: boolean;
  onOpeningEnd: () => void;
  celebration: number | null;
  centerTree: boolean;
  cards: Postcard[];
  onRead: (card: Postcard, origin: {x:number; y:number}) => void;
  treeStar: MutableRefObject<{x:number; y:number}>;
  modalOpen: boolean;
  sky: MeteorSchedule;
  meteorPreview: MeteorPreview | null;
  meteorVisual: RefObject<HTMLDivElement>;
}) => {
  const controlsRef = useRef<ElementRef<typeof OrbitControls>>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera>(null);
  const framing = useRef({ distance: 40, offsetX: 0, centering: 0 }).current;
  const scatterFramingDistance = useMemo(() => ({ value: 40 }), []);
  const wheelZoom = useMemo(() => ({
    motion: createSpring(), target: null as number | null, offset: new THREE.Vector3(),
  }), []);
  const interactive = !opening && !modalOpen && celebration === null;
  const meteorField = useMeteorField(sky, meteorPreview, interactive, meteorVisual, sceneState === 'FORMED' ? CONFIG.tree : undefined);
  const pointer = useParticlePointer(interactive, meteorField);
  const mailTime = useMemo(() => ({ value: -1 }), []);
  const projectedStar = useMemo(() => new THREE.Vector3(), []);
  const openingTime = useRef<OpeningTime>({ value: opening ? 0 : openingDuration }).current;
  const extraOpacity = useMemo(() => ({ value: 1 }), []);
  const [width, height] = useThree(s => [s.size.width, s.size.height]);
  const surface = useThree(s => s.events.connected ?? s.gl.domElement);

  useEffect(() => {
    if (!interactive || !(surface instanceof HTMLElement)) return;
    const zoom = (event: WheelEvent) => {
      const controls = controlsRef.current;
      if (!controls?.enabled || !event.deltaY) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? surface.clientHeight : 1;
      const step = MathUtils.clamp(event.deltaY * unit * .0007, -.32, .32);
      if (wheelZoom.target === null) {
        wheelZoom.motion.position = controls.getDistance();
        wheelZoom.motion.velocity = 0;
      }
      wheelZoom.target = MathUtils.clamp((wheelZoom.target ?? wheelZoom.motion.position) * Math.exp(step),
        controls.minDistance, controls.maxDistance);
    };
    const cancelOnDolly = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || event.button === 1) wheelZoom.target = null;
    };
    // Capture wheel input before OrbitControls can apply its immediate dolly.
    surface.addEventListener('wheel', zoom, { capture: true, passive: false });
    surface.addEventListener('pointerdown', cancelOnDolly);
    return () => {
      surface.removeEventListener('wheel', zoom, true);
      surface.removeEventListener('pointerdown', cancelOnDolly);
      wheelZoom.target = null;
    };
  }, [interactive, surface, wheelZoom]);

  useLayoutEffect(() => {
    const frame = formedFrame.current;
    const camera = cameraRef.current;
    if (!frame || !camera || !width || !height || !frame.offsetWidth || !frame.offsetHeight) return;

    // Use the same framing size when sliding between the home and writing positions.
    const distance = Math.max(40, 28 * frame.offsetHeight / frame.offsetWidth);
    const ratio = distance / framing.distance;
    camera.position.multiplyScalar(ratio);
    if (wheelZoom.target !== null) {
      wheelZoom.target *= ratio;
      wheelZoom.motion.position *= ratio;
      wheelZoom.motion.velocity *= ratio;
    }
    framing.distance = distance;
    scatterFramingDistance.value = distance;
    framing.offsetX = -frame.offsetLeft;
    const offsetX = MathUtils.lerp(framing.offsetX, (frame.offsetWidth - width) / 2, framing.centering);
    camera.setViewOffset(frame.offsetWidth, frame.offsetHeight, offsetX, -frame.offsetTop, width, height);
  }, [formedFrame, framing, width, height, scatterFramingDistance, wheelZoom]);

  useFrame((_, delta) => {
    mailTime.value = celebration === null ? -1 : (performance.now() - celebration) / 1000;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (interactive && camera && controls && wheelZoom.target !== null) {
      const target = MathUtils.clamp(wheelZoom.target, controls.minDistance, controls.maxDistance);
      const next = springTo(wheelZoom.motion, target, 14, Math.min(delta, .08));
      const distance = MathUtils.clamp(next, controls.minDistance, controls.maxDistance);
      if (distance !== next) {
        wheelZoom.motion.position = distance;
        wheelZoom.motion.velocity = 0;
      }
      if (distance === target && wheelZoom.motion.velocity === 0) wheelZoom.target = null;
      wheelZoom.offset.subVectors(camera.position, controls.target).setLength(distance);
      camera.position.copy(controls.target).add(wheelZoom.offset);
    }
    if (camera?.view?.enabled) {
      const target = centerTree ? 1 : 0;
      framing.centering = Math.abs(framing.centering - target) < .002
        ? target : MathUtils.damp(framing.centering, target, 5, delta);
      const offsetX = MathUtils.lerp(framing.offsetX, (camera.view.fullWidth - width) / 2, framing.centering);
      if (camera.view.offsetX !== offsetX) {
        camera.view.offsetX = offsetX;
        camera.updateProjectionMatrix();
      }
    }
    if (camera && celebration !== null) {
      const blend = 1 - Math.exp(-3 * delta);
      camera.position.setLength(MathUtils.lerp(camera.position.length(),framing.distance * 1.07,blend));
      camera.position.y = MathUtils.lerp(camera.position.y, 2, blend);
      controlsRef.current?.update();
      camera.updateMatrixWorld();
      projectedStar.set(0,11.8,0).project(camera);
      treeStar.current.x = (projectedStar.x+1)*width/2;
      treeStar.current.y = (1-projectedStar.y)*height/2;
    }
    if (openingTime.value >= openingDuration) return;
    openingTime.value = opening ? Math.min(openingDuration, openingTime.value + Math.min(delta, .1)) : openingDuration;
    if (opening && openingTime.value === openingDuration) onOpeningEnd();
  }, -3);

  useFrame((_,delta) => {
    if (interactive && rotationSpeed && controlsRef.current) {
      controlsRef.current.setAzimuthalAngle(controlsRef.current.getAzimuthalAngle() + rotationSpeed * Math.min(delta, 0.05) * 30);
      controlsRef.current.update();
    }
  });

  return (
    <>
      <PerspectiveCamera ref={cameraRef} makeDefault manual position={[0, 2, 40]} fov={44} />
      <OrbitControls ref={controlsRef} enabled={interactive} enablePan={false} enableZoom={true} minDistance={21}
        maxDistance={Math.max(82, 42 * height / Math.max(1, width))}
        touches={{ ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE }}
        autoRotate={interactive && rotationSpeed === 0 && sceneState === 'FORMED'} autoRotateSpeed={0.3} maxPolarAngle={Math.PI / 1.7} />

      
      <SceneSpecks pointer={pointer} openingTime={openingTime} distant />
      <directionalLight position={[3,9,7]} intensity={2.1} color="#ffdeb3" />

      <ambientLight intensity={1.3} color="#fff1d2" />
      <pointLight position={[30, 30, 30]} intensity={100} color={CONFIG.colors.warmLight} />
      <pointLight position={[-30, 10, -30]} intensity={50} color={CONFIG.colors.gold} />
      <pointLight position={[0, -20, 10]} intensity={30} color="#ffffff" />

      <group position={[0, CONFIG.tree.centerY, 0]}>
        <Foliage state={sceneState} pointer={pointer} extraOpacity={extraOpacity} openingTime={openingTime} mailTime={mailTime}
          scatterFramingDistance={scatterFramingDistance} />
        {celebration !== null && <MailCelebration time={mailTime} small={mobile} />}
        <Suspense fallback={null}>
          {cards.map((card, slot) => <PostcardOrnament key={card.id} card={card} slot={slot}
            scattered={sceneState === 'CHAOS'} openingTime={openingTime} pointer={pointer} onRead={onRead} />)}
        </Suspense>
        <Suspense fallback={null}>
          <GlowLights state={sceneState} count={CONFIG.counts.lights} pointer={pointer} openingTime={openingTime}
            scatterFramingDistance={scatterFramingDistance} extraOpacity={extraOpacity}
            reducedCount={mobile ? Math.floor(CONFIG.counts.lights * .68) : CONFIG.counts.lights} />
        </Suspense>
        {(['candy','star','bell'] as const).map(kind => (
          <HangingOrnaments key={kind} kind={kind} spots={hangingLayout[kind]} scattered={sceneState === 'CHAOS'}
            pointer={pointer} openingTime={openingTime} />
        ))}
        <TopStar formed={sceneState === 'FORMED'} height={CONFIG.tree.height / 2 + 1.8} openingTime={openingTime} />
        <SceneSpecks pointer={pointer} openingTime={openingTime} />
      </group>

      {(mobile || !opening) && <AdaptiveQuality extraOpacity={extraOpacity} />}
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
    if (current.phase === 'done' || s.clock.elapsedTime < (mobile ? 1.2 : 3) || dt > 1) return;
    if (current.phase === 'fade') {
      current.fade = Math.min(1, current.fade + dt / .8);
      extraOpacity.value = 1 - MathUtils.smoothstep(current.fade, 0, 1);
      if (current.fade === 1) {
        if (!mobile) setDpr(0.8);
        current.phase = 'done';
      }
      return;
    }
    current.time += dt;
    current.frames++;
    if (current.time > (mobile ? 1.5 : 2)) {
      if (current.frames / current.time < 29) current.phase = 'fade';
      current.frames = current.time = 0;
    }
  });
  return null;
}
