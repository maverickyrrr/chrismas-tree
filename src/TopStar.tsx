import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Float } from '@react-three/drei';
import * as THREE from 'three';
import { createSpring, springTo } from './sceneMotion';
import { openingGrowth, type OpeningTime } from './openingMotion';

const outerRadius = 1.3;
const innerRadius = 0.62;
const depth = 0.4;
const bevel = 0.09;
const glowBox = new THREE.Vector3(4.3, 4.3, 2.3);

const glowVertex = `
  varying vec3 entryPosition;
  varying vec3 localEye;
  void main() {
    entryPosition = position;
    localEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;

const glowFragment = `
  uniform vec3 halfBounds;
  uniform vec3 profile;
  uniform vec2 flank;
  uniform vec3 amber;
  uniform vec3 gold;
  varying vec3 entryPosition;
  varying vec3 localEye;

  float starDistance(vec3 point) {
    // The ten outline segments are reflections of the same flank.
    const float sector = 0.62831853;
    float angle = abs(mod(atan(point.x, point.y + .000001) + sector, 2. * sector) - sector);
    vec2 folded = length(point.xy) * vec2(cos(angle), sin(angle));
    vec2 tipToPoint = folded - vec2(profile.x, 0.);
    float along = clamp(dot(tipToPoint, flank) / dot(flank, flank), 0., 1.);
    float edge = length(tipToPoint - flank * along);
    float side = step(0., tipToPoint.x * flank.y - tipToPoint.y * flank.x);
    vec2 prism = vec2(mix(-edge, edge, side), abs(point.z) - profile.y);
    return length(max(prism, 0.)) + min(max(prism.x, prism.y), 0.) - profile.z;
  }

  void main() {
    vec3 ray = normalize(entryPosition - localEye);
    vec3 divisor = mix(vec3(-1.), vec3(1.), step(vec3(0.), ray)) * max(abs(ray), vec3(.0001));
    vec3 exitAt = max((-halfBounds - entryPosition) / divisor, (halfBounds - entryPosition) / divisor);
    float stride = min(min(exitAt.x, exitAt.y), exitAt.z) / 16.;
    float energy = 0.;
    for (int i = 0; i < 16; i++) {
      vec3 point = entryPosition + ray * ((float(i) + .5) * stride);
      float gap = starDistance(point);
      if (gap < 0.) break;
      float falloff = exp(-6.5 * gap) * (1. - smoothstep(.32, .65, gap));
      float core = 1. - .65 * smoothstep(.16, 1.55, length(point * vec3(1., 1., 1.35)));
      energy += falloff * core * stride;
    }
    vec3 color = mix(amber, gold, smoothstep(.015, .26, energy));
    gl_FragColor = vec4(color, 1. - exp(-1.8 * energy));
  }
`;

const shadeEmission: THREE.MeshStandardMaterial['onBeforeCompile'] = shader => {
  shader.vertexShader = 'varying vec3 starSurface;\n' + shader.vertexShader.replace(
    '#include <begin_vertex>',
    '#include <begin_vertex>\nstarSurface = position;',
  );
  shader.fragmentShader = 'varying vec3 starSurface;\n' + shader.fragmentShader.replace(
    '#include <emissivemap_fragment>',
    '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= mix(1.26, .62, smoothstep(.12, 1.33, length(starSurface)));',
  );
};

export function TopStar({ formed, height, openingTime }: {
  formed: boolean;
  height: number;
  openingTime: OpeningTime;
}) {
  const group = useRef<THREE.Group>(null);
  const motion = useRef(createSpring(1));
  const { geometry, uniforms } = useMemo(() => {
    const outline = Array.from({ length: 10 }, (_, i) => {
      const radius = i % 2 === 0 ? outerRadius : innerRadius;
      const angle = Math.PI / 2 + i * Math.PI / 5;
      return new THREE.Vector2(radius * Math.cos(angle), radius * Math.sin(angle));
    });
    const shape = new THREE.Shape(outline).closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3,
    }).translate(0, 0, -depth / 2);
    return {
      geometry,
      uniforms: {
        halfBounds: { value: glowBox.clone().multiplyScalar(.5) },
        profile: { value: new THREE.Vector3(outerRadius, depth / 2, bevel) },
        flank: { value: new THREE.Vector2(
          innerRadius * Math.cos(Math.PI / 5) - outerRadius,
          innerRadius * Math.sin(Math.PI / 5),
        ) },
        amber: { value: new THREE.Color('#eea44a') },
        gold: { value: new THREE.Color('#ffe0a1') },
      },
    };
  }, []);

  useFrame(({ clock }, delta) => {
    if (!group.current) return;
    const scale = openingGrowth(openingTime.value, 0, .91) *
      springTo(motion.current, formed ? 1 : 0, formed ? 2.45 : 3.4, delta);
    group.current.rotation.y = Math.sin(clock.elapsedTime * .5) * .45;
    group.current.scale.setScalar(Math.max(.001, scale));
    group.current.visible = scale > .005;
  });

  return <group ref={group} position={[0, height, 0]} visible={formed && openingGrowth(openingTime.value) > 0}>
    <Float speed={2} rotationIntensity={0.2} floatIntensity={0.2}>
      <mesh geometry={geometry}>
        <meshStandardMaterial attach="material-0" color="#ffd58a" emissive="#ffbc61" emissiveIntensity={0.8}
          roughness={0.28} metalness={0.55} onBeforeCompile={shadeEmission} />
        <meshStandardMaterial attach="material-1" color="#d99336" emissive="#ff9c44" emissiveIntensity={0.5}
          roughness={0.32} metalness={0.58} onBeforeCompile={shadeEmission} />
      </mesh>
      <mesh>
        <boxGeometry args={[glowBox.x, glowBox.y, glowBox.z]} />
        <shaderMaterial uniforms={uniforms} vertexShader={glowVertex} fragmentShader={glowFragment}
          transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
    </Float>
  </group>;
}
