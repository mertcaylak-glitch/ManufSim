import { useId, useState, type ReactNode } from 'react';
import { Icon } from './Icon';

/** Opens and closes its content in height, like an accordion; closed content cannot be reached with the keyboard either. */
export function Reveal({ id, open, children }: { id?: string; open: boolean; children: ReactNode }) {
  return (
    <div id={id} className={open ? 'reveal open' : 'reveal'}>
      <div className="reveal-clip">{children}</div>
    </div>
  );
}

// which sections are open; kept while the app runs, so every start begins with the headings
const sections = new Map<string, boolean>();

/** A heading that opens what belongs to it when pressed. Closed, it shows the current choice (`now`). */
export function Fold({ id, title, now, startOpen = false, children }: { id: string; title: string; now?: string; startOpen?: boolean; children: ReactNode }) {
  const bodyId = useId();
  const [open, setOpen] = useState(() => sections.get(id) ?? startOpen);
  return (
    <div className={open ? 'fold open' : 'fold'}>
      <button
        type="button"
        className="fold-head"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => {
          sections.set(id, !open);
          setOpen(!open);
        }}
      >
        <span className="fold-text">
          {title}
          {now && !open && <span className="fold-now">{now}</span>}
        </span>
        <Icon name="chevron" />
      </button>
      <Reveal id={bodyId} open={open}>
        <div className="fold-body">{children}</div>
      </Reveal>
    </div>
  );
}
