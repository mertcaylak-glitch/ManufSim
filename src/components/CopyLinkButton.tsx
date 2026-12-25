import { useEffect, useRef, useState } from 'react';
import { tr } from '../i18n';
import { Icon } from './Icon';

function legacyCopy(text: string): boolean {
  const prev = document.activeElement as HTMLElement | null;
  const field = Object.assign(document.createElement('textarea'), { value: text });
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0;pointer-events:none';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    prev?.focus?.({ preventScroll: true });
  }
}

let lastAnnounced = '';

/**
 * Accessible copy-link button following Modern Web Guidance:
 * - External `role="status"` live region hidden via opacity (never `display:none`)
 * - Async Clipboard API with synchronous `execCommand('copy')` fallback for `app://manufsim/`
 * - Never disabled during feedback so keyboard focus stays intact
 */
export function CopyLinkButton({ getUrl, onSyncHash }: { getUrl: () => string; onSyncHash?: () => void }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [tip, setTip] = useState('');
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const handleCopy = async () => {
    onSyncHash?.();
    const text = getUrl();
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      } else {
        ok = legacyCopy(text);
      }
    } catch {
      ok = legacyCopy(text);
    }

    clearTimeout(timerRef.current);
    setState(ok ? 'copied' : 'failed');
    let msg = tr(ok ? 'Copied' : 'Copy failed');
    if (msg === lastAnnounced) msg += '\u00A0';
    lastAnnounced = msg;
    setTip(msg);
    timerRef.current = setTimeout(() => {
      setState('idle');
      setTip('');
    }, 2000);
  };

  return (
    <span className="copy-wrap">
      <button
        type="button"
        className="btn-tool copy-btn"
        data-copied={state === 'copied' ? '' : undefined}
        data-failed={state === 'failed' ? '' : undefined}
        onClick={handleCopy}
      >
        <Icon name={state === 'copied' ? 'check' : 'link'} />
        <span>{tr('Copy link')}</span>
      </button>
      <span className="copy-tip" role="status">
        {tip}
      </span>
    </span>
  );
}
