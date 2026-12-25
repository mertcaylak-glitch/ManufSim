import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Animation clock: defaults to a static mid-process preview state (progress = 0.45)
 * so every diagram shows active deformation/cutting/flow immediately upon opening.
 * Clicking Play starts from 0 (if at the initial preview or end) and runs 0 → 1.
 */
export function usePlayback(baseSeconds = 5) {
  const [progress, setProgress] = useState(0.45);
  const [hasRun, setHasRun] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const last = useRef<number | null>(null);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = (t: number) => {
      if (last.current !== null) {
        const dt = (t - last.current) / 1000;
        setProgress((p) => Math.min(1, p + (dt * speed) / baseSeconds));
      }
      last.current = t;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      last.current = null;
    };
  }, [playing, speed, baseSeconds]);

  useEffect(() => {
    if (progress >= 1 && playing) setPlaying(false);
  }, [progress, playing]);

  const play = useCallback(() => {
    setProgress((p) => (!hasRun || p >= 1 ? 0 : p));
    setHasRun(true);
    setPlaying(true);
  }, [hasRun]);
  const pause = useCallback(() => setPlaying(false), []);
  const restart = useCallback(() => {
    setHasRun(true);
    setProgress(0);
    setPlaying(true);
  }, []);
  const seek = useCallback((p: number) => {
    setHasRun(true);
    setPlaying(false);
    setProgress(Math.min(1, Math.max(0, p)));
  }, []);

  return { progress, playing, speed, setSpeed, play, pause, restart, seek };
}
