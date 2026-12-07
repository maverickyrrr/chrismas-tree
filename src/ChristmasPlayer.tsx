import { useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { musicAudioPath, sharedPosition, type SharedTrack } from '../shared/music';
import { MusicAdmin } from './MusicAdmin';
import { useMusicStation } from './useMusicStation';
import './BackgroundMusic.css';

type Track = {
  id: string; title: string; byline: string; src: string;
  credit?: { name: string; isrc: string; changes: string };
};
const builtIn: Track[] = [
  { id: 'bells', title: '铃儿响叮当', byline: '钢琴与钟琴 · Kevin MacLeod', src: import.meta.env.BASE_URL + 'audio/jingle-bells.mp3',
    credit: { name: 'Jingle Bells', isrc: 'USUAN1100187', changes: '调速、调音量并转码' } },
  { id: 'bells-calm', title: '铃儿响叮当', byline: '钢片琴与小提琴 · Kevin MacLeod', src: import.meta.env.BASE_URL + 'audio/jingle-bells-calm.mp3',
    credit: { name: 'Jingle Bells (Calm)', isrc: 'USUAN1100188', changes: '调音量并转码' } },
];

function publicTrack(track: SharedTrack): Track {
  return { id: track.id, title: track.title, byline: track.artist, src: musicAudioPath + track.id };
}

function timeLabel(seconds: number) {
  const whole = Math.floor(seconds);
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

export function ChristmasPlayer({ audio }: { audio: RefObject<HTMLAudioElement> }) {
  const playRequest = useRef(0);
  const wantsPlayback = useRef(true);
  const [track, setTrack] = useState(builtIn[0]);
  const [follow, setFollow] = useState(true);
  const [showCredit, setShowCredit] = useState(false);
  const [adminRequested] = useState(() => location.hash === '#music-admin');
  const { station, refresh } = useMusicStation();
  const published = station?.data.tracks;
  const active = published?.[0];
  const syncing = follow && active?.id === track.id;
  const [state, setState] = useState<'paused' | 'starting' | 'playing'>('starting');
  const [needsGesture, setNeedsGesture] = useState(false);
  const [error, setError] = useState(false);
  const [clock, setClock] = useState({ time: 0, duration: 0 });
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [repeat, setRepeat] = useState(true);

  const play = useCallback(() => {
    const node = audio.current;
    if (!node) return;
    const request = ++playRequest.current;
    wantsPlayback.current = true;
    setNeedsGesture(false);
    setError(false);
    setState('starting');
    if (node.error) node.load();
    void node.play().catch((reason: unknown) => {
      if (request !== playRequest.current || (reason instanceof DOMException && reason.name === 'AbortError')) return;
      setState('paused');
      if (reason instanceof DOMException && reason.name === 'NotAllowedError') setNeedsGesture(true);
      else setError(true);
    });
  }, [audio]);

  useEffect(() => { play(); }, [play]);

  useEffect(() => {
    if (!needsGesture) return;
    function resume(event: MouseEvent | KeyboardEvent) {
      if (!event.isTrusted || (event instanceof KeyboardEvent && (event.repeat || !['Enter', ' '].includes(event.key)))) return;
      if (event.target instanceof Element && event.target.closest('.music-panel')) return;
      if (audio.current?.paused) play();
    }
    document.addEventListener('click', resume);
    document.addEventListener('keydown', resume);
    return () => {
      document.removeEventListener('click', resume);
      document.removeEventListener('keydown', resume);
    };
  }, [audio, needsGesture, play]);

  const loadTrack = useCallback((next: Track) => {
    const node = audio.current;
    if (!node) return;
    setTrack(next);
    setClock({ time: 0, duration: 0 });
    setError(false);
    setShowCredit(false);
    // Switch the source inside the click so mobile browsers keep the user activation.
    node.src = next.src;
    if (wantsPlayback.current) play();
  }, [audio, play]);

  useEffect(() => {
    if (follow && active && active.id !== track.id) loadTrack(publicTrack(active));
  }, [active, follow, loadTrack, track.id]);

  const align = useCallback((node: HTMLAudioElement) => {
    if (!syncing || !active || !station || !Number.isFinite(node.duration) || !node.duration || node.seeking) return;
    const target = sharedPosition(Date.now() + station.offset, active.startedAt, node.duration);
    const drift = Math.abs(node.currentTime - target);
    if (Math.min(drift, node.duration - drift) > .65) node.currentTime = target;
  }, [active, station, syncing]);

  useEffect(() => {
    if (!syncing) return;
    const resync = () => {
      const node = audio.current;
      if (node && !node.paused && !document.hidden) align(node);
    };
    resync();
    const timer = window.setInterval(resync, 2300);
    document.addEventListener('visibilitychange', resync);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', resync);
    };
  }, [align, audio, syncing]);

  function selectTrack(step: number) {
    const tracks = [...builtIn, ...(published ?? []).map(publicTrack)];
    const current = tracks.findIndex(entry => entry.id === track.id);
    const next = (Math.max(0, current) + step + tracks.length) % tracks.length;
    setFollow(false);
    loadTrack(tracks[next]);
  }

  function togglePlayback() {
    const node = audio.current;
    if (!node) return;
    if (node.paused) {
      align(node);
      play();
      return;
    }
    wantsPlayback.current = false;
    playRequest.current++;
    setNeedsGesture(false);
    setState('paused');
    node.pause();
  }

  function updateClock(node: HTMLAudioElement) {
    setClock({ time: node.currentTime, duration: Number.isFinite(node.duration) ? node.duration : 0 });
  }

  function toggleMute() {
    if (!audio.current) return;
    if (volume === 0) {
      audio.current.volume = .7;
      setVolume(.7);
    }
    audio.current.muted = !(muted || volume === 0);
    setMuted(audio.current.muted);
  }

  const progress = clock.duration ? Math.min(100, 100 * clock.time / clock.duration) : 0;
  const silent = muted || volume === 0;
  const isPlaying = state !== 'paused';
  return <details className="background-music" data-playing={state === 'playing'} open={adminRequested || undefined}>
    <summary><span aria-hidden="true">♫</span> 音乐</summary>
    <div className="music-panel" role="group" aria-label="圣诞音乐播放器">
      <div className="music-track">
        {track.credit ? <button type="button" className="music-cover" title="音乐署名" aria-label="音乐署名"
          aria-expanded={showCredit} onClick={() => setShowCredit(value => !value)}>♫</button>
          : <span className="music-cover" aria-hidden="true">♫</span>}
        <p><strong>{track.title}</strong>{track.byline && <span>{track.byline}</span>}</p>
        {active && (syncing ? <span className="music-live">同步中</span>
          : <button type="button" className="music-live music-live-button" onClick={() => setFollow(true)}>加入同步</button>)}
      </div>
      {showCredit && track.credit && <p className="music-attribution">
        <a href={`https://incompetech.com/music/royalty-free/index.html?isrc=${track.credit.isrc}`} target="_blank" rel="noreferrer">{track.credit.name} · Kevin MacLeod</a>
        <span> · </span><a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a> · {track.credit.changes}
      </p>}
      <div className="music-timeline">
        <input type="range" className="music-slider" aria-label="播放进度" value={Math.min(clock.time, clock.duration)}
          min={0} max={clock.duration || 1} step={.1} disabled={!clock.duration}
          style={{ '--slider-fill': `${progress}%` } as CSSProperties}
          onChange={event => {
            if (!audio.current) return;
            setFollow(false);
            audio.current.currentTime = Number(event.target.value);
            updateClock(audio.current);
          }} />
        <span className="music-time">{timeLabel(clock.time)} / {timeLabel(clock.duration)}</span>
      </div>
      <div className="music-controls">
        <div className="music-transport">
          <button type="button" onClick={() => selectTrack(-1)} aria-label="上一曲" title="上一曲"><i className="music-icon previous" aria-hidden="true" /></button>
          <button type="button" className="music-play" onClick={togglePlayback} aria-label={isPlaying ? '暂停' : '播放'} title={isPlaying ? '暂停' : '播放'}>
            <i className={`music-icon ${isPlaying ? 'pause' : 'play'}`} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => selectTrack(1)} aria-label="下一曲" title="下一曲"><i className="music-icon next" aria-hidden="true" /></button>
        </div>
        <div className="music-options">
          <button type="button" className="music-repeat" aria-pressed={syncing || repeat} aria-label="单曲循环"
            title={syncing || repeat ? '切换为列表循环' : '切换为单曲循环'} onClick={() => {
              setFollow(false);
              setRepeat(!(syncing || repeat));
            }}><span aria-hidden="true">↻</span></button>
          <button type="button" onClick={toggleMute} aria-label={silent ? '恢复声音' : '静音'} title={silent ? '恢复声音' : '静音'}>
            <i className={`music-icon speaker${silent ? ' silent' : ''}`} aria-hidden="true" />
          </button>
          <input type="range" className="music-slider music-volume" min={0} max={1} step={.01}
            aria-label="音量" value={silent ? 0 : volume}
            style={{ '--slider-fill': `${silent ? 0 : volume * 100}%` } as CSSProperties}
            onChange={event => {
              if (!audio.current) return;
              const level = Number(event.target.value);
              audio.current.volume = level;
              audio.current.muted = false;
              setVolume(level);
              setMuted(false);
            }} />
        </div>
      </div>
      {(needsGesture || error) && <p className="music-status" role="status">{error ? '音乐暂时无法播放，请重试。' : '点播放即可开启音乐。'}</p>}
      <MusicAdmin data={station?.data} requested={adminRequested} onPublished={() => {
        setFollow(true);
        void refresh();
      }} />
    </div>
    <audio ref={audio} src={builtIn[0].src} preload="metadata" loop={syncing || repeat}
      onPlaying={event => { setState('playing'); align(event.currentTarget); }} onPause={() => setState('paused')}
      onLoadedMetadata={event => { align(event.currentTarget); updateClock(event.currentTarget); }}
      onTimeUpdate={event => updateClock(event.currentTarget)}
      onEnded={() => selectTrack(1)} onError={() => { setState('paused'); setError(true); }} />
  </details>;
}
