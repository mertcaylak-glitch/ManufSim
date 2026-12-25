import { tr } from '../../i18n';
import { STRAIN_SCALE_MAX, strainBandsCss } from '../../core/colormap';

/** Switch between the material view and the strain field, with the legend of the field. */
export function ContourBar({ show, onToggle, symbol = 'ε', name = 'true strain', current, max = STRAIN_SCALE_MAX }: { show: boolean; onToggle: () => void; symbol?: string; name?: string; current?: string; /** Full scale; use the same value in `strainColor(e, max)`. */ max?: number }) {
  return (
    <div className="colorbar">
      {show ? (
        <>
          <span>
            {tr(`${name} ${symbol}`)}
          </span>
          <div className="colorbar-scale">
            <div className="colorbar-track" style={{ background: strainBandsCss() }} />
            <div className="colorbar-ticks">
              {[0, 1, 2, 3, 4, 5].map((t) => (
                <span key={t}>{Number(((t / 5) * max).toPrecision(3))}</span>
              ))}
            </div>
          </div>
        </>
      ) : (
        <span className="colorbar-note">{tr(current)}</span>
      )}
      <button type="button" className="pill-mini" aria-pressed={show} onClick={onToggle}>
        {tr(`${show ? 'Hide' : 'Show'} ${name} field`)}
      </button>
    </div>
  );
}
