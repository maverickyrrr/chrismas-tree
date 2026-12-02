import { MathUtils, Matrix4, Vector2, type Camera, type Object3D, type Vector3, type Vector4 } from 'three';

export function writeScatterPoint(positions: Float32Array, offset: number, outerRadius: number, innerRadius = 0) {
  const azimuth = Math.random() * 2 * Math.PI;
  const vertical = 2 * Math.random() - 1;
  const innerVolume = innerRadius ** 3;
  const radius = Math.cbrt(innerVolume + Math.random() * (outerRadius ** 3 - innerVolume));
  const horizontal = radius * Math.sqrt(1 - vertical * vertical);
  positions[offset] = horizontal * Math.cos(azimuth);
  positions[offset + 1] = radius * vertical;
  positions[offset + 2] = horizontal * Math.sin(azimuth);
}

export function particleSpreadForSize(phases: Vector4, size: number) {
  const lane = MathUtils.clamp(size, 0, 1) * 3;
  return MathUtils.lerp(phases.x, phases.y, Math.min(lane, 1))
    + (phases.z - phases.y) * MathUtils.clamp(lane - 1, 0, 1)
    + (phases.w - phases.z) * MathUtils.clamp(lane - 2, 0, 1);
}

// Match the vertex shader when locating a particle under the pointer.
export function createParticleProjector() {
  const modelView = new Matrix4();
  const half = new Vector2();
  const point = new Vector2();
  let projection = new Matrix4().elements;
  const projectView = (x: number, y: number, depth: number) => {
    if (depth <= 0.15) return false;
    point.set((projection[0] * x / depth - projection[8]) * half.x,
      (projection[5] * y / depth - projection[9]) * half.y);
    return true;
  };
  const projectFormed = (position: Vector3) => {
    position.applyMatrix4(modelView);
    return projectView(position.x, position.y, -position.z);
  };
  return {
    point,
    projectFormed,
    prepare(object: Object3D, camera: Camera, viewport: Vector2) {
      camera.updateWorldMatrix(true, false);
      object.updateWorldMatrix(true, false);
      modelView.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
      projection = camera.projectionMatrix.elements;
      half.copy(viewport);
    },
    project(formed: Vector3, scattered: Vector3, radius: number, framingDistance: number, spread: number, curve: number) {
      if (spread === 0) return projectFormed(formed);
      scattered.applyMatrix4(modelView);
      const matrix = modelView.elements;
      const centerDepth = -matrix[14];
      const depthOffset = (scattered.z - matrix[14]) * .7;
      const scatterDepth = Math.max(centerDepth * .48, centerDepth - depthOffset);
      const referenceDepth = Math.max(framingDistance * .48, framingDistance - depthOffset);
      const scale = 1.65 * referenceDepth / radius;
      const scatterX = ((scattered.x - matrix[12]) * scale + projection[8] * scatterDepth) / projection[0];
      const scatterY = ((scattered.y - matrix[13]) * scale + projection[9] * scatterDepth) / projection[5];
      if (spread === 1) return projectView(scatterX, scatterY, scatterDepth);
      formed.applyMatrix4(modelView);
      const travel = MathUtils.clamp(spread, 0, 1);
      const bend = 4 * travel * (1 - travel) * curve;
      const depth = MathUtils.lerp(-formed.z, scatterDepth, spread);
      const x = MathUtils.lerp(formed.x, scatterX, spread) - (scatterY - formed.y) * bend;
      const y = MathUtils.lerp(formed.y, scatterY, spread) + (scatterX - formed.x) * bend;
      return projectView(x, y, depth);
    },
  };
}

// Size the cloud to fill the canvas at the resting camera distance, then let perspective handle zoom.
export const scatterProjection = `
  uniform float scatterFramingDistance;

  vec4 scatterViewPosition(vec3 position, float radius) {
    vec3 offset = mat3(modelViewMatrix) * position;
    float centerDepth = -modelViewMatrix[3].z;
    float depthOffset = offset.z * .7;
    float depth = max(centerDepth * .48, centerDepth - depthOffset);
    float referenceDepth = max(scatterFramingDistance * .48, scatterFramingDistance - depthOffset);
    vec2 screen = offset.xy * (1.65 * referenceDepth / radius) + projectionMatrix[2].xy * depth;
    vec2 projectionScale = vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
    return vec4(screen / projectionScale, -depth, 1.);
  }

  float spreadForSize(vec4 phases, float size) {
    float lane = clamp(size, 0., 1.) * 3.;
    return mix(phases.x, phases.y, min(lane, 1.))
      + (phases.z - phases.y) * clamp(lane - 1., 0., 1.)
      + (phases.w - phases.z) * clamp(lane - 2., 0., 1.);
  }

  vec4 particleFlight(vec4 formed, vec4 scattered, float spread, float curve) {
    vec4 point = mix(formed, scattered, spread);
    float travel = clamp(spread, 0., 1.);
    vec2 displacement = scattered.xy - formed.xy;
    point.xy += vec2(-displacement.y, displacement.x) * (4. * travel * (1. - travel) * curve);
    return point;
  }
`;

