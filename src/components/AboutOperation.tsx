import type { ProcessModule } from '../core/types';
import { ABOUT, aboutHeadings } from '../processes/about';
import { operationField } from '../processes/menuLabels';

/** Explains the chosen operation; loaded only when the tab is opened. */
export default function AboutOperation({ mod, op, calculates }: { mod: ProcessModule; op: string; calculates: boolean }) {
  const texts = ABOUT[mod.id]?.[op] ?? [];
  const heads = aboutHeadings(mod.id);
  return (
    <>
      <p className="about-op">{operationField(mod).options.find((o) => o.value === op)?.label}</p>
      <div className="about-parts">
        {texts.map((t, i) => (
          <section key={heads[i]}>
            <h4>{heads[i]}</h4>
            <p>{t}</p>
          </section>
        ))}
      </div>
      {calculates && (
        <section className="about-calc">
          <h4>What is calculated in this group</h4>
          <p className="about">{mod.summary}</p>
        </section>
      )}
    </>
  );
}
