import {loadEngine,readHand} from './gestureEngine';

let engine:Awaited<ReturnType<typeof loadEngine>>;
self.onmessage=async(event:MessageEvent<'start'|{bitmap:ImageBitmap;time:number}>)=>{
  if(event.data==='start'){
    let stage='';
    try {
      const canvas=new OffscreenCanvas(16,16);
      if(!canvas.getContext('webgl2')){self.postMessage({type:'fallback'});return;}
      engine=await loadEngine(new AbortController().signal,text=>{
        stage=text;self.postMessage({type:'progress',text});
      },canvas);
      self.postMessage({type:'ready'});
    } catch {
      self.postMessage({type:!stage || stage.startsWith('下载完成')?'fallback':'failure'});
    }
  } else {
    const {bitmap,time}=event.data;
    try {self.postMessage({type:'hand',...readHand(engine,bitmap,time)});}
    catch {self.postMessage({type:'fallback'});}
    finally {bitmap.close();}
  }
};