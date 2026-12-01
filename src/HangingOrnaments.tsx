import {useMemo, useRef} from 'react';
import {useFrame} from '@react-three/fiber';
import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {HangingSpot, OrnamentKind} from './ornamentLayout';
import type { ParticlePointer } from './particlePointer';
import { attractionFalloff, createAttractionMotion, followAttraction, returnAttraction } from './attractionMotion';
import { createSpring, springTo } from './sceneMotion';
import { openingGrowth, type OpeningTime } from './openingMotion';

const gold = '#eab859', ivory = '#fff0cf', cherry = '#b72239';
type Paint = (u:number,v:number,triangle:number)=>string;

// Bake shape and enamel colors into one geometry per model.
function painted(source:T.BufferGeometry, paint:string|Paint) {
  const geo = source.index ? source.toNonIndexed() : source;
  const pos = geo.getAttribute('position'), uv = geo.getAttribute('uv');
  const colors = new Float32Array(pos.count*3), color = new T.Color();
  for(let i=0;i<pos.count;i+=3){
    const u=uv ? (uv.getX(i)+uv.getX(i+1)+uv.getX(i+2))/3 : 0;
    const v=uv ? (uv.getY(i)+uv.getY(i+1)+uv.getY(i+2))/3 : 0;
    color.set(typeof paint==='string'?paint:paint(u,v,i/3));
    for(let j=0;j<3;j++) color.toArray(colors,3*(i+j));
  }
  geo.setAttribute('color',new T.BufferAttribute(colors,3));
  geo.deleteAttribute('uv');
  geo.clearGroups();
  return geo;
}
function cord(x:number,y:number,length:number){
  const ring = new T.TorusGeometry(.092,.021,6,18).translate(x,y,0);
  const thread = new T.CylinderGeometry(.012,.012,length,5).translate(x,y+.08+length/2,0);
  return [painted(ring,gold),painted(thread,'#e9c989')];
}
function candy(){
  const curve = new T.CurvePath<T.Vector3>();
  const v=(x:number,y:number)=>new T.Vector3(x,y,0);
  curve.add(new T.LineCurve3(v(-.27,-.77),v(-.27,.34)));
  curve.add(new T.CubicBezierCurve3(v(-.27,.34),v(-.27,.85),v(.39,.85),v(.39,.34)));
  curve.add(new T.LineCurve3(v(.39,.34),v(.39,.17)));
  const tube=new T.TubeGeometry(curve,112,.125,14,false);
  const stripes=painted(tube,(u,v)=>{
    const turn=(u*6.5+v)%1;
    return turn<.37?cherry:turn<.46?'#ed8284':ivory;
  });
  return [stripes,...[[-.27,-.77],[.39,.17]].map(([x,y])=>
    painted(new T.SphereGeometry(.124,12,8).translate(x,y,0),ivory)),...cord(.07,.79,.27)];
}
function star(){
  const positions:number[]=[];
  const rim=Array.from({length:10},(_,i)=>{
    const a=Math.PI/2+i*Math.PI/5, r=i%2?.32:.75;
    return [r*Math.cos(a),r*Math.sin(a),0];
  });
  for(let i=0;i<10;i++){
    const next=rim[(i+1)%10];
    positions.push(0,0,.26,...rim[i],...next,0,0,-.26,...next,...rim[i]);
  }
  const gem=new T.BufferGeometry();
  gem.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  gem.computeVertexNormals();
  return [painted(gem,(_u,_v,face)=>Math.floor(face/2)%2?'#e5a43f':'#ffdd96'),...cord(0,.79,.21)];
}
function ribbon(side:number){
  const s=new T.Shape();
  s.moveTo(0,0); s.bezierCurveTo(.13,.08,.27,.27,.39,.19);
  s.bezierCurveTo(.47,.10,.43,-.12,.32,-.15);
  s.bezierCurveTo(.19,-.16,.06,-.035,0,0);
  const g=new T.ExtrudeGeometry(s,{depth:.05,bevelEnabled:true,bevelThickness:.018,bevelSize:.019,bevelSegments:1,curveSegments:8});
  if(side<0) g.rotateY(Math.PI);
  return painted(g.translate(0,.46,.18),cherry);
}
function bell(){
  const profile=[[.04,.47],[.16,.46],[.26,.39],[.31,.28],[.33,.13],[.37,-.04],
    [.43,-.18],[.55,-.29],[.55,-.36],[.49,-.38],[.43,-.31],[.35,-.22],[.24,-.1],[.08,.02]];
  const body=new T.LatheGeometry(profile.reverse().map(([r,h])=>new T.Vector2(r,h)),36);
  const lip=new T.TorusGeometry(.525,.033,8,36).rotateX(Math.PI/2).translate(0,-.33,0);
  const tongue=new T.SphereGeometry(.13,14,10).translate(0,-.42,0);
  const stem=new T.CylinderGeometry(.033,.033,.36,8).translate(0,-.19,0);
  const knot=new T.SphereGeometry(.1,12,8).scale(1,.85,.7).translate(0,.47,.21);
  const shell=painted(body,(_u,v)=>v<.31?'#674325':v<.52?'#ffdb8a':'#d69b43');
  return [shell,painted(lip,gold),painted(stem,gold),painted(tongue,'#f3cb72'),
    ribbon(-1),ribbon(1),painted(knot,cherry),...cord(0,.59,.28)];
}
const models={candy,star,bell};

export function HangingOrnaments({ kind, spots, scattered, pointer, openingTime }: {
  kind: OrnamentKind;
  spots: HangingSpot[];
  scattered: boolean;
  pointer: ParticlePointer;
  openingTime: OpeningTime;
}) {
  const mesh=useRef<T.InstancedMesh>(null);
  const geometry=useMemo(()=>mergeGeometries(models[kind]()),[kind]);
  const dummy=useMemo(()=>new T.Object3D(),[]);
  const springs = useMemo(() => spots.map(() => createSpring()), [spots]);
  const pull = useMemo(() => ({
    offsets: spots.map(() => createAttractionMotion()),
    toScreen: new T.Matrix4(),
    fromScreen: new T.Matrix4(),
    projected: new T.Vector3(),
  }), [spots]);
  const releaseId = useRef(pointer.releaseId);
  const modelScale = kind === 'bell' ? 1.18 : 1;
  useFrame(({clock, camera},dt)=>{
    const instances = mesh.current;
    if (!instances) return;
    instances.visible = openingGrowth(openingTime.value, .12) > 0;
    if (!instances.visible) return;
    const target = scattered ? 1 : 0;
    const time = clock.elapsedTime;
    const attracting = pointer.active && pointer.cooldown === 0 && releaseId.current === pointer.releaseId;
    releaseId.current = pointer.releaseId;
    const moving = attracting || pull.offsets.some(({ x, y, returning }) =>
      returning !== null || x.position !== 0 || y.position !== 0 || x.velocity !== 0 || y.velocity !== 0);
    const half = pointer.viewport.value;
    const pullRadius = pointer.radius * 1.18;
    const limit = (pointer.touch ? 13 : 18) / modelScale;
    const frequency = 11 / modelScale;
    const decay = Math.exp(-frequency * dt);
    if (moving) {
      camera.updateWorldMatrix(true, false);
      instances.updateWorldMatrix(true, false);
      pull.toScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(instances.matrixWorld);
      pull.fromScreen.copy(pull.toScreen).invert();
    }
    spots.forEach(({position,angle,size,phase},i)=>{
      const scale = size * modelScale;
      const mix = springTo(springs[i], target, 3.05 / scale, dt);
      const travel = T.MathUtils.clamp(mix, 0, 1);
      const radius=15+5*Math.cos(phase);
      dummy.position.set(
        T.MathUtils.lerp(position.x,radius*Math.sin(angle+.7),mix),
        T.MathUtils.lerp(position.y,position.y*1.55+2*Math.sin(phase),mix) + 3.5 * travel * (1 - travel),
        T.MathUtils.lerp(position.z,radius*Math.cos(angle+.7),mix));
      if (moving) {
        const projected = pull.projected.copy(dummy.position).applyMatrix4(pull.toScreen);
        const visible = projected.z > -1 && projected.z < 1;
        let targetX = 0;
        let targetY = 0;
        let strength = 0;
        if (attracting && visible) {
          const x = pointer.position.x - projected.x * half.x;
          const y = pointer.position.y - projected.y * half.y;
          const distance = Math.hypot(x, y);
          strength = attractionFalloff(distance, pullRadius);
          const movement = strength * Math.min(.5, limit / Math.max(1, distance));
          targetX = x * movement;
          targetY = y * movement;
        }
        const offset = pull.offsets[i];
        if (strength > 0) followAttraction(offset, targetX, targetY, frequency, decay, dt);
        else returnAttraction(offset, dt, i % 2 ? 1 : -1, limit * .24, .28);
        const x = offset.x.position;
        const y = offset.y.position;
        if (visible && (x || y)) {
          // Shift the model in the projected plane while keeping its depth.
          projected.x += x / half.x;
          projected.y += y / half.y;
          dummy.position.copy(projected).applyMatrix4(pull.fromScreen);
        }
      }
      dummy.rotation.set(-.09 + mix*.3*Math.cos(time+phase),angle+.12*Math.sin(time*.65+phase)+mix*Math.sin(time*.8+phase),
        (kind==='candy'?-.22:0)+.095*Math.sin(time*1.3+phase)+mix*.35*Math.cos(time+phase));
      const growth = openingGrowth(openingTime.value, .12 + (1 + Math.sin(phase)) * .115);
      dummy.scale.setScalar(scale * growth);
      dummy.updateMatrix();
      instances.setMatrixAt(i,dummy.matrix);
    });
    instances.instanceMatrix.needsUpdate=true;
  });
  return <instancedMesh ref={mesh} args={[geometry,undefined,spots.length]} frustumCulled={false}
    visible={openingGrowth(openingTime.value, .12) > 0}>
    <meshStandardMaterial vertexColors metalness={kind==='candy'?.08:.42} roughness={kind==='candy'?.26:.34}/>
  </instancedMesh>;
}
