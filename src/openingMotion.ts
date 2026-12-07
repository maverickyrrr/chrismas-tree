import { MathUtils } from 'three';

export const openingDuration = 7.7;
export const openingTiming = { launch: .18, stagger: 1.38, feet: 1.16, exit: 2.62, apex: 3.80 };
export type OpeningTime = { value: number };

export function openingGrowth(time: number, delay = 0, duration = .8) {
  return MathUtils.smootherstep(time, 6.45 + delay, 6.45 + delay + duration);
}

// Seconds along a particle's route. Higher particles have a head start.
export const openingReveal = `
  uniform float uOpeningTime;
  const float openingDone = ${openingDuration.toFixed(2)};
  const float openingLaunch = ${openingTiming.launch.toFixed(2)};
  const float openingStagger = ${openingTiming.stagger.toFixed(2)};
  const float openingFeet = ${openingTiming.feet.toFixed(2)};
  const float openingExit = ${openingTiming.exit.toFixed(2)};
  const float openingTurn = 3.15;
  const float openingApex = ${openingTiming.apex.toFixed(2)};

  float openingArrival(float depth) {
    return openingLaunch + openingApex + (openingStagger + 1.) * depth;
  }

  float openingRevealAt(float depth, float delay) {
    float arrival = openingArrival(depth);
    return smoothstep(arrival + delay, arrival + delay + .68, uOpeningTime);
  }
`;

export const openingRibbon = `
  float openingEase(float t) {
    return t*t*t*(t*(6.*t - 15.) + 10.);
  }

  vec2 openingHermite(vec2 start, vec2 end, vec2 inTangent, vec2 outTangent, float t) {
    return mix(start, end, t*t*(3. - 2.*t)) + t*(1.-t)*((1.-t)*inTangent - t*outTangent);
  }

  vec4 openingClip(vec2 ndc, vec4 reference) {
    return vec4(ndc * reference.w, reference.zw);
  }

  vec2 openingBandOffset(vec2 tangent, float aspect, float offset) {
    vec2 normal = normalize(vec2(tangent.y, -tangent.x / aspect));
    return normal * vec2(aspect, 1.) * offset;
  }

  vec4 openingProject(vec3 position) {
    return projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }

  vec3 openingSpiral(float along, float angleOffset, float spread) {
    const float coil = .24;
    float turn = along < 0. ? coil * atan(along / coil) : along;
    float angle = (1. - turn) * 33. + angleOffset;
    float flare = openingEase(clamp((along - .025) / .12, 0., 1.));
    float radius = mix(.055, along, flare) + .033 * openingEase(clamp(-along * 2., 0., 1.));
    return vec3(cos(angle) * radius * spread, 11. - 22. * along, sin(angle) * radius * spread);
  }

  vec4 openingRibbonPosition(vec3 target, vec3 noise, vec4 rest, float seed, float side,
    out float opacity, out float glow, out float spiralSpark) {
    float depth = clamp((11. - target.y) / 22., 0., 1.);
    float age = uOpeningTime - openingLaunch - depth * openingStagger;
    vec4 apex = openingProject(vec3(0., 11., 0.));
    float aspect = pointResolution.y / pointResolution.x;
    float phase = seed * 6.283185;
    float grain = 2. * seed - 1.;
    grain *= side * (.46 + .54 * abs(grain));
    const float joinWidth = .030;
    vec2 current;

    glow = 1. - smoothstep(openingApex - .08, openingApex + depth + .27, age);
    spiralSpark = smoothstep(openingTurn + .24, openingApex + .08, age)
      * (1. - smoothstep(openingApex + depth + .17, openingApex + depth + .48, age));
    opacity = smoothstep(0., .24, age) * (1. - glow * (.075 + .075 * sin(age * 7.2 + phase)));
    if (age < openingFeet) {
      float s = clamp(age / openingFeet, 0., 1.);
      float remaining = 1. - s;
      float x = remaining * remaining * (1.08 * remaining + 2.16 * s);
      float y = -.88 - .045 * s + .345 * s * s;
      float ripple = sin(11. * s - uOpeningTime * 2.8) * .02 * remaining * remaining;
      float width = mix(.115, joinWidth, smoothstep(.23, .96, s));
      vec2 tangent = vec2(-side * 1.08 * remaining * (1. + 3. * s), -.045 + .69 * s);
      current = vec2(side * x, y + ripple) + openingBandOffset(tangent, aspect, grain * width);
      return openingClip(current, apex);
    }
    if (age < openingExit) {
      float s = (age - openingFeet) / (openingExit - openingFeet);
      float exitProgress = clamp((s - .86) / .14, 0., 1.);
      float exitFade = 1. - smoothstep(0., 1., exitProgress);
      float detail = smoothstep(0., .075, s) * exitFade;
      float y = -.58 + s * (.812 + s * (2.296 - 1.348 * s));
      // Start turning at the join with zero lateral speed and a wide first loop.
      float lead = min(s / .07, 1.);
      float turn = (s - .035 * lead * (2. - lead)) / .965;
      float bend = turn * 9.;
      float angle = turn * 25.13274 + .22 * sin(bend);
      float braid = -sin(angle);
      float baseRadius = mix(.086, .029, s);
      float radius = baseRadius * exitFade;
      float radiusSlope = -.057 * exitFade - baseRadius * 6. * exitProgress * (1. - exitProgress) / .14;
      float angleSlope = (25.13274 + 1.98 * cos(bend)) * lead / .965;
      vec2 tangent = vec2(side * aspect * (radiusSlope * braid - radius * cos(angle) * angleSlope),
        .812 + s * (4.592 - 4.044 * s));
      float axis = .009 * sin(s * 10. + uOpeningTime * .83);
      float x = side * (radius * braid + axis * detail);
      float width = mix(joinWidth, .009, smoothstep(0., .92, s)) * exitFade;
      current = vec2(aspect * x, y) + openingBandOffset(tangent, aspect, grain * width);
      return openingClip(current, apex);
    }

    const float screenExit = 1.18;
    vec2 aboveCenter = vec2(0., screenExit);
    const float turnDuration = openingTurn - openingExit;
    const float dropDuration = openingApex - openingTurn;
    // The drop follows the projected tree axis at any viewport aspect ratio.
    vec4 axis = projectionMatrix * modelViewMatrix * vec4(0., 1., 0., 0.);
    float rise = (screenExit * apex.w - apex.y) / (axis.y - screenExit * axis.w);
    vec4 upperAxis = apex + rise * axis;
    vec2 aboveTree = upperAxis.xy / upperAxis.w;
    float dropSpeed = -1.3 * rise / dropDuration;
    vec2 down = (axis.xy - aboveTree * axis.w) * dropSpeed / upperAxis.w;
    if (age < openingTurn) {
      current = openingHermite(aboveCenter, aboveTree, vec2(0., .93) * turnDuration,
        down * turnDuration, (age - openingExit) / turnDuration);
      return openingClip(current, apex);
    }

    float angleOffset = atan(target.z, target.x) - (1. - depth) * 33.;
    float spread = length(target.xz) / max(depth, .00001);
    float traveled = age - openingApex;
    if (traveled < 0.) {
      float progress = (age - openingTurn) / dropDuration;
      vec3 ribbon = openingSpiral(traveled, angleOffset, spread);
      ribbon.xz *= smoothstep(0., .30, progress);
      ribbon.y = 11. + openingHermite(vec2(rise, 0.), vec2(0.), vec2(dropSpeed * dropDuration, 0.),
        vec2(-22. * dropDuration, 0.), progress).x;
      return openingProject(ribbon);
    }

    // The last few particles close the small neck as they settle at the very tip.
    float shoulder = min(.075, depth * .54);
    if (traveled >= depth + shoulder) return rest;
    float easing = max(0., traveled - (depth - shoulder));
    float along = traveled - easing * easing / max(.00001, 4. * shoulder);
    vec3 ribbon = openingSpiral(along, angleOffset, spread);
    ribbon.xz = mix(ribbon.xz, target.xz, smoothstep(depth - shoulder, depth + shoulder, traveled));
    return openingProject(ribbon + noise * smoothstep(0., depth + shoulder, traveled));
  }
`;
