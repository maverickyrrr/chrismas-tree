import {FilesetResolver, GestureRecognizer} from '@mediapipe/tasks-vision';

export type Progress = (message: string) => void;
async function asset(path:string, label:string, signal:AbortSignal, progress:Progress) {
  const packed=import.meta.env.PROD && typeof DecompressionStream!=='undefined';
  progress('下载'+label+'…');
  let response=await fetch(path+(packed?'.gz':''),{signal});
  if(packed && response.status===404)response=await fetch(path,{signal});
  if(!response.ok || !response.body) throw Error('下载'+label+'失败');
  const reader=response.body.getReader();
  let bytes=0, last=-1;
  const tracked=new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const {value,done}=await reader.read();
        if(done){controller.close();return;}
        bytes+=value.length;
        const tenths=Math.floor(bytes/100000);
        if(tenths!==last){last=tenths;progress('下载'+label+' · '+(tenths/10).toFixed(1)+' MB');}
        controller.enqueue(value);
      } catch(error){controller.error(error);}
    },
    cancel(reason){return reader.cancel(reason);}
  });
  const data=await new Response(tracked).arrayBuffer();
  const signature=new Uint8Array(data,0,Math.min(2,data.byteLength));
  // A CDN may already have expanded the gzip payload before fetch exposes it.
  if(packed && signature[0]===0x1f && signature[1]===0x8b){
    return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  return data;
}

export async function loadEngine(signal:AbortSignal,progress:Progress,canvas?:OffscreenCanvas){
  const files=await FilesetResolver.forVisionTasks(location.origin+'/vision/wasm');
  const wasm=await asset(files.wasmBinaryPath,'识别引擎',signal,progress);
  const data=await asset('/vision/gesture.task','手势模型',signal,progress);
  if(signal.aborted)throw Error('取消加载');
  progress('下载完成，正在启动识别…');
  const wasmUrl=URL.createObjectURL(new Blob([wasm],{type:'application/wasm'}));
  try {
    return await GestureRecognizer.createFromOptions({...files,wasmBinaryPath:wasmUrl},{
      canvas,baseOptions:{modelAssetBuffer:new Uint8Array(data),delegate:'CPU'},runningMode:'VIDEO',numHands:1
    });
  } finally {URL.revokeObjectURL(wasmUrl);}
}

export function readHand(model:GestureRecognizer,frame:HTMLVideoElement|ImageBitmap,time:number){
  const result=model.recognizeForVideo(frame,time);
  const gesture=result.gestures[0]?.[0],wrist=result.landmarks[0]?.[0];
  return {shape:gesture?.score>.65 ? gesture.categoryName : '',speed:wrist&&Math.abs(wrist.x-.5)>.12 ? (.5-wrist.x)*.055 : 0};
}
