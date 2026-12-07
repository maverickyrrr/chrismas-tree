import { useCallback, useEffect, useRef, useState, Component, type ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import { Experience } from './Scene';
import { Gesture } from './Gesture';
import { PostOffice, type MailView } from './PostOffice';
import { usePostcards } from './usePostcards';
import { mailShowSeconds } from './MailCelebration';
import type { Postcard } from '../shared/postcards';
import './App.css';
import { MeteorWorkshop } from './MeteorWorkshop';
import type { MeteorPreview } from './meteorMotion';
import { useMeteorSky } from './useMeteorSky';
import { ChristmasPlayer } from './ChristmasPlayer';
import { MusicSpectrum } from './MusicSpectrum';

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
  const musicAudio = useRef<HTMLAudioElement>(null);
  const [camera,setCamera]=useState(false);
  const [speed,setSpeed]=useState(0);
  const [status,setStatus]=useState('');
  const [link,setLink]=useState('');
  const feed = usePostcards();
  const [mailView, setMailView] = useState<MailView | null>(null);
  const [selected, setSelected] = useState<Postcard | null>(null);
  const [celebration, setCelebration] = useState<number | null>(null);
  const [sceneFailed, setSceneFailed] = useState(false);
  const [meteorPreview, setMeteorPreview] = useState<MeteorPreview | null>(null);
  const meteorVisual = useRef<HTMLDivElement>(null);
  const sky = useMeteorSky(!opening && !sceneFailed);
  const treeStar = useRef({x: innerWidth*.64, y: innerHeight*.28});
  const [mailOrigin, setMailOrigin] = useState(treeStar.current);
  const writeButton = useRef<HTMLButtonElement>(null);
  const wallButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<'write' | 'wall'>('write');
  const gesturePaused = useRef(false);
  useEffect(() => { gesturePaused.current = mailView !== null || celebration !== null; }, [mailView, celebration]);
  const gestureShape = useCallback((next: 'CHAOS' | 'FORMED') => { if (!gesturePaused.current) setShape(next); }, []);
  const failed=useCallback(()=>setCamera(false),[]);
  const finishOpening = useCallback(() => setOpening(false), []);
  const sceneFailure = useCallback(() => { setSceneFailed(true); setOpening(false); }, []);
  function openWriter() {
    if (celebration !== null) return;
    returnFocus.current = 'write';
    setShape('FORMED');
    setMailView(null);
    setCelebration(performance.now());
  }
  function openWriterFromWall() {
    setShape('FORMED');
    setMailView('write');
  }
  useEffect(() => {
    if (celebration === null) return;
    const timer = window.setTimeout(() => {
      setMailOrigin({...treeStar.current}); setMailView('write'); setCelebration(null);
    }, mailShowSeconds * 1000);
    return () => clearTimeout(timer);
  }, [celebration]);
  function openWall() {
    if (!mailView) {
      returnFocus.current = 'wall';
      const bounds = wallButton.current?.getBoundingClientRect();
      if (bounds) setMailOrigin({x: bounds.left+bounds.width/2, y: bounds.top+bounds.height/2});
    }
    setMailView('wall'); feed.refresh();
  }
  function readCard(card: Postcard) {
    setSelected(card); setMailView('read');
  }
  function closeMail() {
    setMailView(null);
    requestAnimationFrame(() => (returnFocus.current === 'wall' ? wallButton : writeButton).current?.focus({ preventScroll: true }));
  }
  const treeCards = feed.cards.slice(0, 24);
  if (selected && !treeCards.some(card => card.id === selected.id)) treeCards[treeCards.length < 24 ? treeCards.length : 23] = selected;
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
  const showMeteorWorkshop = !opening && !sceneFailed;
  const stageState = opening ? 'is-opening' : celebration !== null ? 'is-celebrating' : shape === 'CHAOS' ? 'is-scattered' : '';
  return <main className={stageState + (showMeteorWorkshop ? ' has-meteor-workshop' : '')}>
    <header>
      <span className="wordmark"><i>✴</i> NOËL</span>
      <div className="noel-header-actions">
        <ChristmasPlayer audio={musicAudio} />
        <button className="share" onClick={share}><span aria-hidden="true">↗</span> 分享圣诞树</button>
      </div>
    </header>
    <MusicSpectrum audio={musicAudio} visible={!opening && celebration === null} />
    <section className="intro"><h1><span>Golden</span><em>Noël</em></h1><h2>金色圣诞夜</h2></section>
    <div className="formed-frame" ref={formedFrame} aria-hidden="true" />
    {opening && <button className="skip-opening" onClick={finishOpening}>跳过开屏动画</button>}
    {celebration !== null && <div className={'letter-show' + (sceneFailed ? ' show-fallback' : '')} role="status" aria-label="星光沿树梢绽开，随后将打开明信片" />}
    <div className="stage" aria-label="可吸引星点、旋转和缩放的三维圣诞树"
      onClick={opening ? finishOpening : undefined}>
      <SceneBoundary onFailure={sceneFailure}><Canvas dpr={[1,1.5]} gl={{alpha:true,antialias:true,powerPreference:'high-performance'}}>
        <Experience sceneState={shape} rotationSpeed={speed} formedFrame={formedFrame}
          opening={opening} onOpeningEnd={finishOpening} celebration={celebration}
          centerTree={celebration !== null || mailView === 'write'}
          treeStar={treeStar} cards={treeCards} sky={sky} meteorPreview={meteorPreview} meteorVisual={meteorVisual} onRead={(card, origin) => {
            if (!opening && celebration === null && !mailView) { setMailOrigin(origin); readCard(card); }
          }} modalOpen={mailView !== null} />
      </Canvas></SceneBoundary>
    </div>
    {!sceneFailed && <div className="meteor-visual" ref={meteorVisual} aria-hidden="true" hidden>
      <canvas className="meteor-wake" />
      <span className="meteor-name" />
    </div>}
    <section className="controls" aria-label="圣诞树操作">
      <p className="hint">
        <span className="hint-mouse">移过吸引星点 <b>·</b> 拖动旋转 <b>·</b> 滚轮缩放</span>
        <span className="hint-touch">单指扫过吸引星点 <b>·</b> 双指旋转和缩放</span>
      </p>
      <div className="actions"><button className="primary" onClick={()=>setShape(v=>v==='FORMED'?'CHAOS':'FORMED')}><span aria-hidden="true">✧</span>{shape==='FORMED'?'散开星光':'聚合成树'}</button>
      <button className="secondary" aria-pressed={camera} onClick={()=>{setStatus('');setCamera(v=>!v);}}>{camera?'关闭手势':'开启手势'}</button></div>
      <div className="mail-actions">
        <button className="write-letter" ref={writeButton} onClick={openWriter}>
          <span aria-hidden="true">✉</span> 写留言</button>
        <button className="tree-wall" ref={wallButton} onClick={openWall}>留言墙</button>
      </div>
      <div className="status" role="status">{status}</div>{link && <input readOnly aria-label="分享链接" value={link} onFocus={e=>e.target.select()} />}
    </section>
    {showMeteorWorkshop && <div hidden={celebration !== null}>
      <MeteorWorkshop onPreview={meteor => setMeteorPreview({ meteor })} />
    </div>}
    {camera && <Gesture onShape={gestureShape} onMove={setSpeed} onStatus={setStatus} onError={failed}/>}
    <PostOffice view={mailView} selected={selected} origin={mailOrigin} onClose={closeMail} onWrite={openWriterFromWall}
      onWall={openWall} onRead={readCard} feed={feed} />
  </main>
}
