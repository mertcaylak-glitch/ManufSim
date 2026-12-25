import { useId } from 'react';
import { fmt } from '../core/format';
import { Icon } from './Icon';

interface Props {
  progress: number;
  playing: boolean;
  speed: number;
  duration?: number;
  /** Real time at the current progress (multi-phase modules); defaults to progress × duration. */
  time?: number;
  onPlay: () => void;
  onPause: () => void;
  onRestart: () => void;
  onSeek: (p: number) => void;
  onSpeed: (s: number) => void;
}

const SPEEDS = [0.25, 0.5, 1, 2, 4];

export function PlaybackBar({ progress, playing, speed, duration, time, onPlay, onPause, onRestart, onSeek, onSpeed }: Props) {
  const seekId = useId();
  const speedId = useId();
  return (
    <div className="playback">
      <button type="button" className="btn primary" onClick={playing ? onPause : onPlay}>
        <Icon name={playing ? 'pause' : 'play'} />
        {playing ? 'Pause' : 'Run simulation'}
      </button>
      <button type="button" className="btn" onClick={onRestart}>
        <Icon name="restart" />
        Restart
      </button>
      <label htmlFor={seekId} className="visually-hidden">
        Process progress
      </label>
      <input
        id={seekId}
        type="range"
        min={0}
        max={1000}
        value={Math.round(progress * 1000)}
        onChange={(e) => onSeek(Number(e.currentTarget.value) / 1000)}
        aria-valuetext={`${Math.round(progress * 100)} percent`}
      />
      <span className="time" aria-live="off">
        {duration !== undefined && Number.isFinite(duration)
          ? `t = ${fmt(time ?? progress * duration, 3)} / ${fmt(duration, 3)} s`
          : `${Math.round(progress * 100)} %`}
      </span>
      <label htmlFor={speedId} className="visually-hidden">
        Playback speed
      </label>
      <select id={speedId} value={speed} onChange={(e) => onSpeed(Number(e.currentTarget.value))}>
        {SPEEDS.map((s) => (
          <option key={s} value={s}>
            {s}×
          </option>
        ))}
      </select>
    </div>
  );
}
