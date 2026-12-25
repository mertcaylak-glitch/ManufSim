import type { ProcessModule } from '../core/types';
import { getLang, tr } from '../i18n';
import { ABOUT, aboutHeadings } from '../processes/about';
import { ABOUT_TR } from '../processes/about/tr';
import { operationField } from '../processes/menuLabels';

/** Explains the chosen operation; loaded only when the tab is opened. */
export default function AboutOperation({ mod, op, calculates }: { mod: ProcessModule; op: string; calculates: boolean }) {
  const texts = (getLang() === 'tr' ? ABOUT_TR : ABOUT)[mod.id]?.[op] ?? [];
  const heads = aboutHeadings(mod.id);
  return (
    <>
      <p className="about-op">{tr(operationField(mod).options.find((o) => o.value === op)?.label)}</p>
      <div className="about-parts">
        {texts.map((t, i) => (
          <section key={heads[i]}>
            <h4>{tr(heads[i])}</h4>
            <p>{t}</p>
          </section>
        ))}
      </div>
      {calculates && (
        <section className="about-calc">
          <h4>{tr('What is calculated in this group')}</h4>
          <p className="about">{tr(mod.summary)}</p>
        </section>
      )}
    </>
  );
}
