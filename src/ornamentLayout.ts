import { Vector3 } from 'three';

export type OrnamentKind = 'candy' | 'star' | 'bell';
export type HangingSpot = {position: Vector3; angle: number; size: number; phase: number};
const kinds: OrnamentKind[] = ['candy','star','bell'];

export function makeHangingLayout(small: boolean) {
  const layout: Record<OrnamentKind | 'photo', HangingSpot[]> = {candy:[],star:[],bell:[],photo:[]};
  const rows = small ? [10,9,7,5,3,1] : [13,11,9,8,6,3];
  const total = rows.reduce((a,b)=>a+b,0);
  const photos = small ? 11 : 17;
  let index = 0, ornament = 0;
  rows.forEach((length,row)=>{
    const rowSpots: HangingSpot[] = [];
    for(let col=0;col<length;col++,index++){
      const angle = row*2.4 + col*2*Math.PI/length + .63;
      const height = .085 + row*.143 + .023*Math.sin(angle*2+row);
      const radius = 9*(1-height)+.32;
      const spot = {position:new Vector3(radius*Math.sin(angle),22*height-11,radius*Math.cos(angle)),
        angle, size:1.23-height*.32, phase:index*2.39996};
      const photo = Math.floor((index+1)*photos/total) !== Math.floor(index*photos/total);
      (photo ? layout.photo : rowSpots).push(spot);
    }
    const offset = row % rowSpots.length || 0;
    for(let j=0;j<rowSpots.length;j++) {
      layout[kinds[ornament++%3]].push(rowSpots[(j+offset)%rowSpots.length]);
    }
  });
  return layout;
}