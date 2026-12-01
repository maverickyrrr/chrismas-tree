import { useCallback, useEffect, useRef, useState, Component, type ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import { Experience } from './Scene';
import { Gesture } from './Gesture';
import './App.css';

class SceneBoundary extends Component<{children:ReactNode; onFailure: () => void},{failed:boolean}> {
  state = {failed:false};
  static getDerivedStateFromError() {return {failed:true};}
  componentDidCatch() { this.props.onFailure(); }
  render() {return this.state.failed ? <p className="failure">3D 场景需要 WebGL，请开启浏览器图形加速后刷新。</p> : this.props.children;}
}
export default function TreeApp() {
  const [shape,setShape]=useState<'CHAOS'|'FORMED'>('FORMED');
  const [opening, setOpening] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const formedFrame = useRef<HTMLDivElement>(null);
  const [camera,setCamera]=useState(false);
  const [speed,setSpeed]=useState(0);
  const [status,setStatus]=useState('');
  const [link,setLink]=useState('');
  const failed=useCallback(()=>setCamera(false),[]);
  const finishOpening = useCallback(() => setOpening(false), []);
  useEffect(() => {
    if (!opening) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const preferLess = (event: MediaQueryListEvent) => {
      if (event.matches) finishOpening();
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finishOpening();
    };
    motion.addEventListener('change', preferLess);
    window.addEventListener('keydown', keydown);
    return () => {
      motion.removeEventListener('change', preferLess);
      window.removeEventListener('keydown', keydown);
    };
  }, [opening, finishOpening]);
  async function share() {
    let url=location.origin+'/';
    if (['localhost','127.0.0.1'].includes(location.hostname)) {
      try {url=(await (await fetch('/published.json')).json()).url;} catch {setStatus('本机预览中，公网发布后即可分享。');return;}
    }
    try {
      if (navigator.share) await navigator.share({title:'金色圣诞夜',url});
      else {await navigator.clipboard.writeText(url);setStatus('分享链接已复制');}
    } catch (err) {
      if ((err as Error).name!=='AbortError') {setLink(url);setStatus('请复制下方链接');}
    }
  }
  return <main className={opening ? 'is-opening' : shape === 'CHAOS' ? 'is-scattered' : undefined}>
    <header><span className="wordmark"><i>✴</i> NOËL</span><button className="share" onClick={share}><span aria-hidden="true">↗</span> 分享圣诞树</button></header>
    <section className="intro"><h1><span>Golden</span><em>Noël</em></h1><h2>金色圣诞夜</h2></section>
    <div className="formed-frame" ref={formedFrame} aria-hidden="true" />
    {opening && <button className="skip-opening" onClick={finishOpening}>跳过开屏动画</button>}
    <div className="stage" aria-label="可吸引星点、旋转和缩放的三维圣诞树"
      onClick={opening ? finishOpening : undefined}>
      <SceneBoundary onFailure={finishOpening}><Canvas dpr={[1,1.5]} gl={{alpha:true,antialias:true,powerPreference:'high-performance'}}>
        <Experience sceneState={shape} rotationSpeed={speed} formedFrame={formedFrame}
          opening={opening} onOpeningEnd={finishOpening} />
      </Canvas></SceneBoundary>
    </div>
    <section className="controls" aria-label="圣诞树操作">
      <p className="hint">
        <span className="hint-mouse">移过吸引星点 <b>·</b> 拖动旋转 <b>·</b> 滚轮缩放</span>
        <span className="hint-touch">单指扫过吸引星点 <b>·</b> 双指旋转和缩放</span>
      </p>
      <div className="actions"><button className="primary" onClick={()=>setShape(v=>v==='FORMED'?'CHAOS':'FORMED')}><span aria-hidden="true">✧</span>{shape==='FORMED'?'散开星光':'聚合成树'}</button>
      <button className="secondary" aria-pressed={camera} onClick={()=>{setStatus('');setCamera(v=>!v);}}>{camera?'关闭手势':'开启手势'}</button></div>
      <div className="status" role="status">{status}</div>{link && <input readOnly aria-label="分享链接" value={link} onFocus={e=>e.target.select()} />}
    </section>
    {camera && <Gesture onShape={setShape} onMove={setSpeed} onStatus={setStatus} onError={failed}/>}
  </main>
}
