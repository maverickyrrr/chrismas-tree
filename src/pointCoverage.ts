import { Vector2, type WebGLRenderer } from 'three';

export function createPointRasterUniforms() {
  return { pointResolution: { value: new Vector2(1, 1) }, pointPixelRatio: { value: 1 } };
}

export function updatePointRasterUniforms(renderer: WebGLRenderer, uniforms: ReturnType<typeof createPointRasterUniforms>) {
  const resolution = uniforms.pointResolution.value;
  const target = renderer.getRenderTarget();
  if (target) {
    uniforms.pointPixelRatio.value = target.height / Math.max(1, renderer.getSize(resolution).y);
    resolution.set(target.width, target.height);
  } else {
    uniforms.pointPixelRatio.value = renderer.getPixelRatio();
    renderer.getDrawingBufferSize(resolution);
  }
}

export const pointCoverageVertex = `
  uniform vec2 pointResolution;
  uniform float pointPixelRatio;
  varying vec2 pointCenter;
  varying float pointDiameter;

  void setPointCoverage(vec4 clipPosition, float diameter) {
    pointCenter = (.5 + .5 * clipPosition.xy / max(clipPosition.w, .001)) * pointResolution;
    pointDiameter = diameter;
    gl_PointSize = ceil(diameter + 2.);
  }
`;

export const pointCoverageFragment = `
  varying vec2 pointCenter;
  varying float pointDiameter;

  vec2 pointCoord() {
    return .5 + (gl_FragCoord.xy - pointCenter) * vec2(1., -1.) / pointDiameter;
  }
`;
