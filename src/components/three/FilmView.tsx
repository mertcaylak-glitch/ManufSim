import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import * as THREE from 'three';
import { clamp } from '../../core/numeric';
import { FILMS } from '../../film/films';
import { loadAssets, Studio } from '../../film/studio';
import type { FilmActor, FilmLabel } from '../../film/types';
import { tr, useLang } from '../../i18n';
import { menuLabel } from '../../processes/menuLabels';
import { PROCESS_MODULES } from '../../processes/registry';
import { Icon } from '../Icon';

/** Film words have their own meaning: a pattern is what the mold is made from. */
const say = (s: string) => tr(s, 'film');

/** Width : height of the picture. */
const ASPECT = 1.9;
/** Most pixels drawn per frame. */
const MAX_PIXELS = 2.6e6;
const SPEEDS = [0.5, 1, 1.5, 2];
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

/** Where each film was left, to go on there after a look into the simulator. */
const left = new Map<string, number>();

/** Names beside the picture's subject: text at the left or right edge, a thin line to the object. Written without React, 60 times a second. */
class LabelLayer {
  private pool = new Map<string, { box: HTMLSpanElement; line: SVGLineElement; dot: SVGCircleElement }>();
  private readonly svg: SVGSVGElement;
  private readonly v = new THREE.Vector3();
  constructor(private readonly root: HTMLDivElement) {
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    root.replaceChildren(this.svg);
  }
  draw(list: readonly FilmLabel[], camera: THREE.Camera) {
    const [w, h] = [this.root.clientWidth, this.root.clientHeight];
    const seen = new Set<string>();
    for (const side of ['l', 'r'] as const) {
      const rows = list.filter((l) => l.side === side).map((l) => {
        this.v.set(...l.at).project(camera);
        return { l, x: (this.v.x * 0.5 + 0.5) * w, y: (0.5 - this.v.y * 0.5) * h };
      }).sort((a, b) => a.y - b.y);
      const gap = 30;
      let y = 0;
      const ys = rows.map((r) => (y = Math.max(y + gap, clamp(r.y, 22, h - 22))));
      const over = ys.length ? Math.max(0, ys[ys.length - 1] - (h - 18)) : 0;
      rows.forEach((r, i) => {
        const name = say(r.l.text);
        const id = `${side}${name}`;
        seen.add(id);
        let e = this.pool.get(id);
        if (!e) {
          const box = document.createElement('span');
          box.className = `film-label ${side}`;
          box.textContent = name;
          const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
          const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          dot.setAttribute('r', '2.6');
          this.svg.append(line, dot);
          this.root.append(box);
          this.pool.set(id, (e = { box, line, dot }));
        }
        const ty = ys[i] - over;
        e.box.style.top = `${ty}px`;
        const x0 = side === 'l' ? 14 + e.box.offsetWidth + 4 : w - 14 - e.box.offsetWidth - 4;
        const x1 = side === 'l' ? Math.max(r.x, x0) : Math.min(r.x, x0);
        for (const [k, val] of Object.entries({ x1: x0, y1: ty, x2: x1, y2: r.y })) e.line.setAttribute(k, val.toFixed(1));
        e.dot.setAttribute('cx', x1.toFixed(1));
        e.dot.setAttribute('cy', r.y.toFixed(1));
      });
    }
    for (const [id, e] of this.pool) if (!seen.has(id)) {
      e.box.remove();
      e.line.remove();
      e.dot.remove();
      this.pool.delete(id);
    }
  }
}

export default function FilmView({ filmId, labels, onSee }: { filmId: string; labels: boolean; onSee?: (mod: string, op: string) => void }) {
  const film = FILMS[filmId];
  const lang = useLang();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const [ready, setReady] = useState(0); // 0..1 while the film is prepared
  const [failed, setFailed] = useState('');
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(left.has(filmId));
  const [chapter, setChapter] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [wide, setWide] = useState(false);
  const [turned, setTurned] = useState(false);
  // everything the drawing loop reads: no React update per frame
  const s = useRef({ t: left.get(filmId) ?? film.poster, playing: false, speed: 1, labels, dirty: true, az: 0, el: 0, zoom: 1, back: false, drag: null as null | { x: number; y: number } });

  const seenRef = useRef(started);
  seenRef.current = started;

  useEffect(() => {
    Object.assign(s.current, { playing, speed, labels, dirty: true });
  }, [playing, speed, labels, lang]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const layer = new LabelLayer(layerRef.current!);
    const st = s.current;
    let studio: Studio | undefined;
    let actor: FilmActor | undefined;
    let raf = 0;
    let gone = false;
    let scale = 1; // lowered when the computer cannot keep up
    let size = '';
    const fit = () => {
      if (!studio) return;
      const [w, h] = [canvas.clientWidth, canvas.clientHeight];
      if (!w || !h) return;
      const dpr = Math.max(0.6, Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / (w * h))) * scale);
      const now = `${w}x${h}x${dpr.toFixed(3)}`;
      if (now === size) return;
      size = now;
      studio.resize(w, h, dpr);
      st.dirty = true;
    };
    const watch = new ResizeObserver(fit);
    watch.observe(canvas);

    let last = 0;
    let slow = 0;
    let shown = -1;
    const segs = () => barRef.current?.querySelectorAll<HTMLElement>('.film-seg > i');
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? (now - last) / 1000 : 0;
      last = now;
      if (st.playing) {
        st.t = Math.min(film.duration, st.t + Math.min(dt, 0.1) * st.speed);
        if (st.t >= film.duration) { st.playing = false; setPlaying(false); }
        st.dirty = true;
        // about 2 s below 40 frames per second: draw fewer pixels
        slow = dt > 0.025 ? slow + 1 : Math.max(0, slow - 2);
        if (slow > 60 && scale > 0.5) { scale *= 0.82; slow = 0; fit(); }
      }
      if (st.back) {
        const k = Math.exp(-dt * 5);
        st.az *= k; st.el *= k; st.zoom = 1 + (st.zoom - 1) * k;
        st.dirty = true;
        if (Math.abs(st.az) + Math.abs(st.el) + Math.abs(st.zoom - 1) < 0.004) { st.az = st.el = 0; st.zoom = 1; st.back = false; }
      }
      if (!st.dirty || !studio || !actor) return;
      st.dirty = false;
      actor.update(st.t, st);
      studio.render();
      layer.draw(st.labels ? actor.labels(st.t) : [], studio.camera);
      let i = film.chapters.length - 1;
      while (i > 0 && st.t < film.chapters[i].at) i--;
      if (i !== shown) { shown = i; setChapter(i); }
      segs()?.forEach((el, k) => {
        const a = film.chapters[k].at;
        const b = film.chapters[k + 1]?.at ?? film.duration;
        el.style.transform = `scaleX(${clamp((st.t - a) / (b - a), 0, 1)})`;
      });
      barRef.current?.setAttribute('aria-valuenow', st.t.toFixed(0));
      if (clockRef.current) clockRef.current.textContent = `${clock(st.t)} / ${clock(film.duration)}`;
    };

    const prepare = async () => {
      const assets = await loadAssets();
      if (gone) return;
      setReady(0.1);
      studio = new Studio(canvas, assets);
      const a = film.create(studio);
      a.update(film.warm[0]);
      await studio.compile();
      if (gone) return;
      setReady(0.6);
      // draw every set once in a small picture, so that nothing stutters while the film runs
      studio.resize(96, 50, 1);
      for (let i = 0; i < film.warm.length; i++) {
        a.update(film.warm[i]);
        studio.render();
        if (i % 4 === 3) {
          setReady(0.6 + (0.4 * i) / film.warm.length);
          await new Promise((ok) => setTimeout(ok));
          if (gone) return;
        }
      }
      size = '';
      fit();
      actor = a;
      st.dirty = true;
      setReady(1);
      raf = requestAnimationFrame(loop);
    };
    prepare().catch((e: unknown) => { if (!gone) setFailed((e as Error).message || String(e)); });
    return () => {
      gone = true;
      if (seenRef.current && st.t < film.duration) left.set(film.id, st.t);
      else left.delete(film.id);
      cancelAnimationFrame(raf);
      watch.disconnect();
      actor?.dispose();
      studio?.dispose();
    };
  }, [film]);

  const seek = useCallback((t: number) => {
    s.current.t = clamp(t, 0, film.duration);
    s.current.dirty = true;
    setStarted(true);
  }, [film]);
  const toggle = useCallback(() => {
    const st = s.current;
    if (!st.playing && (!started || st.t >= film.duration)) seek(0);
    setStarted(true);
    setPlaying(!st.playing);
  }, [film, seek, started]);
  const recenter = () => { s.current.back = true; setTurned(false); };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && wide) setWide(false);
    else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) toggle();
    else if (e.key === 'ArrowRight') seek(s.current.t + 5);
    else if (e.key === 'ArrowLeft') seek(s.current.t - 5);
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    if (!wide) return;
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') setWide(false); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [wide]);

  const barSeek = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    seek(((e.clientX - r.left) / r.width) * film.duration);
  };

  const now = film.chapters[chapter];
  return (
    <div className={wide ? 'film wide' : 'film'} onKeyDown={onKey}>
      <div className="film-frame" style={{ aspectRatio: ASPECT }}>
        <canvas
          ref={canvasRef}
          aria-label={`${say(film.title)}. ${tr('Drag to look around.')}`}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            Object.assign(s.current, { drag: { x: e.clientX, y: e.clientY }, back: false });
          }}
          onPointerMove={(e) => {
            const st = s.current;
            if (!st.drag) return;
            st.az = clamp(st.az - (e.clientX - st.drag.x) * 0.006, -Math.PI, Math.PI);
            st.el = clamp(st.el + (e.clientY - st.drag.y) * 0.005, -1, 1);
            st.drag = { x: e.clientX, y: e.clientY };
            st.dirty = true;
            if (!turned) setTurned(true);
          }}
          onPointerUp={() => { s.current.drag = null; }}
          onPointerCancel={() => { s.current.drag = null; }}
          onDoubleClick={recenter}
        />
        <div ref={layerRef} className="film-labels" aria-hidden="true" />
        {ready === 1 && !playing && !started && (
          <button type="button" className="film-play" onClick={toggle}>
            <Icon name="play" />
            <span>{tr('Play the film')}<small>{clock(film.duration)} {tr(`min · ${film.chapters.length} chapters`)}</small></span>
          </button>
        )}
        {ready < 1 && !failed && (
          <div className="film-wait" role="status">
            <span>{tr('Preparing the film…')}</span>
            <progress value={ready} max={1} />
          </div>
        )}
        {failed && <div className="film-wait" role="alert">{tr('The film cannot be shown on this computer:')} {failed}</div>}
      </div>
      <div
        ref={barRef}
        className="film-bar"
        role="slider"
        tabIndex={0}
        aria-label={tr('Film position')}
        aria-valuemin={0}
        aria-valuemax={film.duration}
        aria-valuenow={0}
        aria-valuetext={say(now.title)}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); barSeek(e); }}
        onPointerMove={(e) => { if (e.buttons) barSeek(e); }}
      >
        {film.chapters.map((c, i) => (
          <span key={c.at} className="film-seg" title={say(c.title)} style={{ flexGrow: (film.chapters[i + 1]?.at ?? film.duration) - c.at }}><i /></span>
        ))}
      </div>
      <div className="film-caption" aria-live="polite">
        <h3><b>{chapter + 1}</b> {say(now.title)}{now.ref && <small>{say(now.ref)}</small>}</h3>
        <p>{say(now.text)}</p>
        {onSee && (now.see?.length ?? 0) > 0 && (
          <p className="film-see">
            <span>{tr('Try it in the simulator:')}</span>
            {now.see!.map(([mod, op]) => (
              <button key={`${mod}/${op}`} type="button" className="btn" onClick={() => onSee(mod, op)}>
                {tr(menuLabel(PROCESS_MODULES.find((m) => m.id === mod)!, op), 'menu')}
              </button>
            ))}
          </p>
        )}
      </div>
      <div className="film-tools">
        <button type="button" className="btn primary" onClick={toggle} disabled={ready < 1}>
          <Icon name={playing ? 'pause' : 'play'} />
          {tr(playing ? 'Pause' : 'Play')}
        </button>
        <button type="button" className="btn" onClick={() => { seek(0); setPlaying(true); }} disabled={ready < 1}>
          <Icon name="restart" />
          {tr('Restart')}
        </button>
        <span className="time" ref={clockRef} />
        <span className="film-hint">{turned ? <button type="button" className="btn subtle" onClick={recenter}>{tr('Film camera')}</button> : tr('Drag the picture to look around')}</span>
        <label className="visually-hidden" htmlFor="film-speed">{tr('Playback speed')}</label>
        <select id="film-speed" value={speed} onChange={(e) => setSpeed(Number(e.currentTarget.value))}>
          {SPEEDS.map((v) => <option key={v} value={v}>{v}×</option>)}
        </select>
        <button type="button" className="btn" aria-pressed={wide} onClick={() => setWide(!wide)}>
          <Icon name={wide ? 'close' : 'expand'} />
          {tr(wide ? 'Close' : 'Large', 'ui')}
        </button>
      </div>
      <ol className="film-chapters">
        {film.chapters.map((c, i) => (
          <li key={c.at}>
            <button type="button" className={i === chapter ? 'active' : ''} aria-current={i === chapter} onClick={() => seek(c.at + 0.4)}><b>{i + 1}</b> {say(c.title)}</button>
          </li>
        ))}
      </ol>
    </div>
  );
}
