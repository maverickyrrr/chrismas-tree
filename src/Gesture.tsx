import {useEffect,useRef} from 'react';
import type {GestureRecognizer} from '@mediapipe/tasks-vision';
import RecognitionWorker from './gesture.worker?worker';
import type {readHand} from './gestureEngine';

type Props={
  onShape:(shape:'FORMED'|'CHAOS')=>void;
  onMove:(speed:number)=>void;
  onStatus:(text:string)=>void;
  onError:()=>void;
};
export function Gesture({onShape,onMove,onStatus,onError}:Props){
  const videoRef=useRef<HTMLVideoElement>(null);
  useEffect(()=>{
    const video=videoRef.current!, controller=new AbortController();
    let stopped=false, frame=0, timer=0, lastFrame=-1, lastVideo=-1, busy=false;
    let stream:MediaStream|undefined, worker:Worker|undefined, model:GestureRecognizer|undefined;
    let interpret:typeof readHand;
    function close(){
      stopped=true;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      controller.abort();
      worker?.terminate();
      stream?.getTracks().forEach(track=>track.stop());
      video.srcObject=null;
      model?.close();model=undefined;
      onMove(0);
    }
    function fail(text:string){
      if(stopped)return;
      close();onStatus(text);onError();
    }
    function progress(text:string){
      if(stopped)return;
      onStatus(text);
      clearTimeout(timer);
      timer=window.setTimeout(()=>fail('手势加载超时，可点「开启手势」重试'),45000);
    }
    function hand(result:ReturnType<typeof readHand>){
      if(result.shape==='Open_Palm')onShape('CHAOS');
      if(result.shape==='Closed_Fist')onShape('FORMED');
      onMove(result.speed);
    }
    function ready(){
      if(stopped)return;
      clearTimeout(timer);onStatus('张掌散开 · 握拳聚合 · 移手旋转');
      frame=requestAnimationFrame(predict);
    }
    async function compatibleEngine(){
      if(stopped)return;
      cancelAnimationFrame(frame);worker?.terminate();worker=undefined;busy=false;
      try{
        progress('正在启动兼容模式…');
        const api=await import('./gestureEngine');
        if(stopped)return;
        interpret=api.readHand;
        const engine=await api.loadEngine(controller.signal,progress);
        if(stopped){engine.close();return;}
        model=engine;ready();
      }catch{fail('手势启动失败，可重试或继续触控');}
    }
    async function predict(time:number){
      if(stopped)return;
      if(!busy && video.readyState>=2 && time-lastFrame>110 && video.currentTime!==lastVideo){
        lastFrame=time;lastVideo=video.currentTime;
        const current=worker;
        try{
          if(current){
            busy=true;
            const bitmap=await createImageBitmap(video);
            if(stopped || current!==worker){bitmap.close();return;}
            current.postMessage({bitmap,time},[bitmap]);
          }else if(model){hand(interpret(model,video,time));}
        }catch{
          if(current && current===worker)void compatibleEngine();
          else if(!stopped)fail('手势识别中断，可重试或继续触控');
          return;
        }
      }
      if(!stopped)frame=requestAnimationFrame(predict);
    }
    async function start(){
      onStatus('请允许摄像头访问');
      stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'user',width:{ideal:480},height:{ideal:360}}});
      if(stopped){stream.getTracks().forEach(t=>t.stop());return;}
      video.srcObject=stream;progress('正在打开前置摄像头…');
      await video.play();
      if(stopped)return;
      if(typeof Worker==='undefined' || typeof OffscreenCanvas==='undefined' || typeof createImageBitmap==='undefined'){
        await compatibleEngine();return;
      }
      progress('正在准备手势识别…');
      try{worker=new RecognitionWorker();}catch{await compatibleEngine();return;}
      const current=worker;
      current.onmessage=({data})=>{
        if(stopped || current!==worker)return;
        switch(data.type){
          case 'progress':progress(data.text);break;
          case 'ready':ready();break;
          case 'hand':busy=false;hand(data);break;
          case 'fallback':void compatibleEngine();break;
          case 'failure':fail('手势资源下载失败，可重试或继续触控');break;
        }
      };
      current.onerror=()=>{if(current===worker)void compatibleEngine();};
      current.postMessage('start');
    }
    start().catch(()=>fail('手势暂不可用，仍可拖动和点按。'));
    return close;
  },[onShape,onMove,onStatus,onError]);
  return <video ref={videoRef} className="camera" muted playsInline />;
}