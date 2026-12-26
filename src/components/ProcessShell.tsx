import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { CATEGORY_LABELS, type ComputeResult, type ProcessModule, type Values } from "../core/types";
import { defaultValues, isVisible } from "../core/values";
import { loadJSON, loadModuleState, saveJSON, type ModuleState } from "../core/persist";
import { buildShareHash, buildShareUrl, type SharedView } from "../core/shareUrl";
import { extentPoints } from "../core/solidView";
import { ruleOf } from "../core/practice";
import {
  getMaterial,
  METAL_GROUPS,
  type Material,
  type MaterialPropKey,
} from "../materials/materials";
import { menuLabel, operationField } from "../processes/menuLabels";
import { NAV_LABELS } from "../processes/registry";
import { setScope, tr } from "../i18n";
import { CopyLinkButton } from "./CopyLinkButton";
import { ErrorBoundary, Failed } from "./ErrorBoundary";
import { Icon } from "./Icon";
import { InputPanel } from "./InputPanel";
import { LineChart } from "./LineChart";
import { MaterialPicker } from "./MaterialPicker";
import { SideToggle, useCollapsed } from "./SideToggle";
import { PlaybackBar } from "./PlaybackBar";
import PracticePanel from "./PracticePanel";
import { ResultsPanel, StepsPanel } from "./ResultsPanel";
import { usePlayback } from "./usePlayback";

type DetailTab = "charts" | "steps" | "practice" | "about";
type ViewMode = SharedView;

/** Moments drawn ahead of time in modules with slow calculations. */
const WARM = [0.03, 0.07, 0.11, 0.16, 0.26, 0.36, 0.6];

const LazySolidView = lazy(() => import("./three/SolidView"));
const LazyFilmView = lazy(() => import("./three/FilmView"));
const LazyAbout = lazy(() => import("./AboutOperation"));

function safeCompute(
  mod: ProcessModule,
  v: Values,
  m: Material,
): ComputeResult {
  try {
    return mod.compute(v, m);
  } catch (e) {
    return {
      ok: false,
      outputs: [],
      steps: [],
      warnings: [
        {
          level: "error",
          message: `${tr("Calculation failed:")} ${(e as Error).message}`,
        },
      ],
    };
  }
}

/** For what only goes with the results (charts, clock): when it fails, everything else is shown without it. */
function orNothing<T>(f: () => T): T | undefined {
  try {
    return f();
  } catch (e) {
    console.error(e);
    return undefined;
  }
}

/** The 3D scene of the module, worked out here so that an error in it stays inside the drawing. */
function Solid({
  mod,
  values,
  material,
  progress,
  strain,
  cutaway,
  ...rest
}: {
  mod: ProcessModule;
  values: Values;
  material: Material;
  progress: number;
  strain: boolean;
  cutaway: boolean;
  labels: boolean;
  onToggleStrain: () => void;
  onToggleCutaway: () => void;
}) {
  const solid = mod.solid!;
  const scene = useMemo(() => solid(values, material, progress, { strain, cutaway }), [solid, values, material, progress, strain, cutaway]);
  // everything the animation reaches, so that the camera can stand still while the part grows
  const extent = useMemo(
    () => extentPoints([0, 0.5, 1].map((p) => solid(values, material, p, { strain: false, cutaway: false }))),
    [solid, values, material],
  );
  const sceneKey = useMemo(() => {
    const selects = mod.inputs
      .filter((f) => f.kind === "select")
      .map((f) => `${f.key}=${values[f.key]}`)
      .join("&");
    return `${mod.id}:${selects}`;
  }, [mod, values]);
  return (
    <Suspense fallback={<div className="view-empty">{tr("Loading 3D viewport…")}</div>}>
      <LazySolidView sceneKey={sceneKey} scene={scene} extent={extent} material={material} progress={progress} strain={strain} cutaway={cutaway} {...rest} />
    </Suspense>
  );
}

export function ProcessShell({
  mod,
  op,
  initialShared,
}: {
  mod: ProcessModule;
  /** Operation chosen in the side menu. */
  op?: string;
  initialShared?: { state: ModuleState; view?: ViewMode };
}) {
  setScope(mod.id);
  const defaultMaterial = mod.defaultMaterial ?? "al1100o";
  const [initial] = useState(() =>
    initialShared?.state ?? loadModuleState(mod.id, mod.inputs, defaultMaterial),
  );
  const [inputs, setInputs] = useState<Values>(initial.values);
  const opField = operationField(mod);
  const values = useMemo<Values>(() => (op === undefined ? inputs : { ...inputs, [opField.key]: op }), [inputs, op, opField.key]);
  const [materialId, setMaterialId] = useState(initial.materialId);
  const [overrides, setOverrides] = useState<Partial<Material>>(
    initial.overrides,
  );
  const [viewMode, setViewModeState] = useState<ViewMode>(() => {
    if (initialShared?.view === "film" && mod.film) return "film";
    if (initialShared?.view === "3d" && mod.solid) return "3d";
    const saved = loadJSON<string>("viewMode");
    if (saved === "film") return mod.film ? "film" : mod.solid ? "3d" : "2d";
    return saved === "3d" && mod.solid ? "3d" : "2d";
  });
  // text on the drawings (names, dimensions, arrow values) can be switched off in both views
  const [labels, setLabelsState] = useState(() => loadJSON<boolean>("labels") !== false);
  const toggleLabels = () => {
    setLabelsState(!labels);
    saveJSON("labels", !labels);
  };
  const [cutaway3d, setCutaway3d] = useState(true);
  const [strain3d, setStrain3d] = useState(false);

  const setViewMode = (mode: ViewMode) => {
    setViewModeState(mode);
    saveJSON("viewMode", mode);
  };

  // the open detail tab is remembered across modules and restarts
  const [tab, setTabState] = useState<DetailTab>(() => {
    const t = loadJSON<string>("detailTab");
    return t === "charts" || t === "about" || t === "practice" ? t : "steps";
  });
  const setTab = (t: DetailTab) => {
    setTabState(t);
    saveJSON("detailTab", t);
  };
  const pb = usePlayback(8);
  const [inputsAway, toggleInputs] = useCollapsed("inputs");
  const [resultsAway, toggleResults] = useCollapsed("results");

  // Remember the inputs of every module across tab switches and app restarts.
  useEffect(() => {
    saveJSON(`module:${mod.id}`, { values, materialId, overrides });
  }, [mod.id, values, materialId, overrides]);

  const allowedGroups = mod.allowedMaterialGroups ?? METAL_GROUPS;
  const activeMaterialId = allowedGroups.includes(getMaterial(materialId).group)
    ? materialId
    : defaultMaterial;
  const material = useMemo(
    () => ({ ...getMaterial(activeMaterialId), ...overrides }),
    [activeMaterialId, overrides],
  );
  const matProps: MaterialPropKey[] =
    typeof mod.materialProps === "function"
      ? mod.materialProps(values)
      : mod.materialProps;
  const result = useMemo(
    () => safeCompute(mod, values, material),
    [mod, values, material],
  );
  const charts = useMemo(
    () => (result.ok && orNothing(() => mod.charts?.(values, material, result))) || [],
    [mod, values, material, result],
  );
  const duration = result.ok ? orNothing(() => mod.duration?.(values, material)) : undefined;
  const time = duration !== undefined ? orNothing(() => mod.timeAt?.(values, material, pb.progress)) : undefined;
  // while the picture stands still, work out what the animation will need, a little at a time
  useEffect(() => {
    if (!mod.warm || !result.ok || pb.playing) return;
    const warm = mod.warm;
    let i = 0;
    let id = 0;
    const step = () => {
      warm(values, material, WARM[i++]);
      if (i < WARM.length) id = window.setTimeout(step, 30);
    };
    id = window.setTimeout(step, 250);
    return () => window.clearTimeout(id);
  }, [mod, values, material, result, pb.playing]);

  const has3d = Boolean(mod.solid) && (mod.hasSolid?.(values) ?? true);
  const filmId = mod.film?.(values);
  // variants without a film fall back to their 3D view
  const effectiveView: ViewMode = viewMode === "film" && filmId ? "film" : has3d && viewMode !== "2d" ? "3d" : "2d";

  const View = mod.View;

  // galleries have nothing to enter: no input column
  const fields = mod.inputs.filter((f) => f !== opField);
  const hasInputs = matProps.length > 0 || fields.some((f) => isVisible(f, values));

  // exercises only where there is a formula; a tab that is missing here leaves the solution open
  const canPractice = ruleOf(mod, String(values[opField.key])) !== false;
  const shownTab: DetailTab = (tab === "charts" && charts.length === 0) || (tab === "practice" && !canPractice) ? "steps" : tab;

  const currentModuleState = (): ModuleState => ({
    values,
    materialId: activeMaterialId,
    overrides,
  });

  return (
    <div className={hasInputs ? "shell" : "shell no-inputs"}>
      {hasInputs && (
        <section className={inputsAway ? "panel inputs collapsed" : "panel inputs"} aria-labelledby="inputs-h">
          <div className="side-head">
            <h2 id="inputs-h">{tr("Inputs")}</h2>
            <SideToggle name="Inputs" side="left" collapsed={inputsAway} controls="inputs-body" onToggle={toggleInputs} />
          </div>
          <form id="inputs-body" className="side-body" onSubmit={(e) => e.preventDefault()} noValidate>
            {matProps.length > 0 && (
              <MaterialPicker
                modId={mod.id}
                materialId={activeMaterialId}
                material={material}
                props={matProps}
                allowedGroups={allowedGroups}
                onSelect={(id) => {
                  setMaterialId(id);
                  setOverrides({});
                }}
                onOverride={(k, v) => setOverrides((o) => ({ ...o, [k]: v }))}
              />
            )}
            <InputPanel
              modId={mod.id}
              fields={fields}
              values={values}
              onChange={(k, v) => setInputs((old) => ({ ...old, [k]: v }))}
            />
            <button
              type="button"
              className="btn subtle"
              onClick={() => {
                setInputs({ ...defaultValues(mod.inputs), [opField.key]: values[opField.key] });
                setMaterialId(defaultMaterial);
                setOverrides({});
              }}
            >
              {tr("Reset to defaults")}
            </button>
          </form>
        </section>
      )}

      <section className="panel stage" aria-labelledby="stage-h">
        <div className="stage-head">
          <h2 id="stage-h">
            <span className="stage-module">{[...new Set([CATEGORY_LABELS[mod.category], NAV_LABELS[mod.id] ?? mod.name].map((s) => tr(s)))].join(" · ")}</span>
            {tr(menuLabel(mod, String(values[opField.key])), "menu")}
          </h2>
          <div className="stage-actions">
            {(has3d || filmId) && (
              <div className="seg-switch" role="group" aria-label={tr("View mode")}>
                <button
                  type="button"
                  className={effectiveView === "2d" ? "seg-btn active" : "seg-btn"}
                  aria-pressed={effectiveView === "2d"}
                  onClick={() => setViewMode("2d")}
                >
                  {tr("2D Section")}
                </button>
                {has3d && (
                  <button
                    type="button"
                    className={effectiveView === "3d" ? "seg-btn active" : "seg-btn"}
                    aria-pressed={effectiveView === "3d"}
                    onClick={() => setViewMode("3d")}
                  >
                    <Icon name="cube" />
                    {tr("3D View")}
                  </button>
                )}
                {filmId && (
                  <button
                    type="button"
                    className={effectiveView === "film" ? "seg-btn active" : "seg-btn"}
                    aria-pressed={effectiveView === "film"}
                    onClick={() => {
                      pb.pause();
                      setViewMode("film");
                    }}
                  >
                    <Icon name="film" />
                    {tr("Film")}
                  </button>
                )}
              </div>
            )}
            <button
              type="button"
              className="btn-tool labels-btn"
              aria-pressed={labels}
              title={tr(labels ? "Hide the text on the drawing" : "Show the text on the drawing")}
              onClick={toggleLabels}
            >
              <Icon name={labels ? "eye" : "eyeOff"} />
              <span>{tr("Labels")}</span>
            </button>
            <CopyLinkButton
              getUrl={() => buildShareUrl(mod, currentModuleState(), effectiveView)}
              onSyncHash={() => {
                if (typeof window !== "undefined") {
                  const hash = buildShareHash(mod, currentModuleState(), effectiveView);
                  window.history.replaceState(null, "", hash);
                }
              }}
            />
          </div>
        </div>
        <div className={labels ? "view" : "view labels-off"}>
          <ErrorBoundary
            resetKeys={[values, material, pb.progress, effectiveView, strain3d, cutaway3d]}
            onError={pb.pause}
            fallback={(error, retry) => (
              <Failed error={error} title={tr("The drawing failed at this point.")} text={tr("The inputs and the results are not affected. Move the slider or change an input to go on.")}>
                <button type="button" className="btn" onClick={retry}>
                  {tr("Try again")}
                </button>
              </Failed>
            )}
          >
            {effectiveView === "film" && filmId ? (
              <Suspense fallback={<div className="view-empty">{tr("Loading the film…")}</div>}>
                <LazyFilmView key={filmId} filmId={filmId} labels={labels} />
              </Suspense>
            ) : !result.ok && result.warnings.some((w) => w.level === 'error') ? (
              // say why there is nothing to draw, right where the drawing would be
              <div className="view-empty" role="status">
                {result.warnings
                  .filter((w) => w.level === 'error')
                  .map((w, i) => (
                    <p key={i}>{tr(w.message)}</p>
                  ))}
              </div>
            ) : effectiveView === "3d" && result.ok ? (
              <Solid
                mod={mod}
                values={values}
                material={material}
                progress={pb.progress}
                cutaway={cutaway3d}
                onToggleCutaway={() => setCutaway3d((c) => !c)}
                strain={strain3d}
                onToggleStrain={() => setStrain3d((s) => !s)}
                labels={labels}
              />
            ) : (
              <View values={values} material={material} progress={pb.progress} result={result} />
            )}
          </ErrorBoundary>
        </div>
        {effectiveView !== "film" && (
          <PlaybackBar
            progress={pb.progress}
            playing={pb.playing}
            speed={pb.speed}
            duration={duration}
            time={time}
            onPlay={pb.play}
            onPause={pb.pause}
            onRestart={pb.restart}
            onSeek={pb.seek}
            onSpeed={pb.setSpeed}
          />
        )}
      </section>

      <section
        className="panel details"
        aria-label={tr("Charts, solution and notes")}
      >
        <div className="tabs" role="tablist" aria-label={tr("Details")}>
          {charts.length > 0 && (
            <button
              type="button"
              role="tab"
              aria-selected={shownTab === "charts"}
              onClick={() => setTab("charts")}
            >
              {tr("Charts")}
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={shownTab === "steps"}
            onClick={() => setTab("steps")}
          >
            {tr("Step-by-step solution")}
          </button>
          {canPractice && (
            <button
              type="button"
              role="tab"
              aria-selected={shownTab === "practice"}
              onClick={() => setTab("practice")}
            >
              {tr("Practice")}
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={shownTab === "about"}
            onClick={() => setTab("about")}
          >
            {tr("About this process")}
          </button>
        </div>
        <div role="tabpanel">
          <ErrorBoundary
            resetKeys={[values, material, shownTab]}
            fallback={(error, retry) => (
              <Failed error={error} title={tr("This part could not be shown.")} text={tr("The drawing and the results are not affected. Change an input or try again.")}>
                <button type="button" className="btn" onClick={retry}>
                  {tr("Try again")}
                </button>
              </Failed>
            )}
          >
            {shownTab === "about" ? (
              <Suspense fallback={null}>
                <LazyAbout mod={mod} op={String(values[opField.key])} calculates={fields.length > 0} />
              </Suspense>
            ) : shownTab === "practice" ? (
              <PracticePanel mod={mod} op={String(values[opField.key])} />
            ) : shownTab === "charts" ? (
              <div className="charts">
                {charts.map((c) => (
                  <LineChart key={c.id} spec={c} progress={pb.progress} />
                ))}
              </div>
            ) : (
              <StepsPanel result={result} />
            )}
          </ErrorBoundary>
        </div>
      </section>

      <section className={resultsAway ? "panel results collapsed" : "panel results"} aria-labelledby="results-h">
        <div className="side-head">
          <h2 id="results-h">{tr("Results")}</h2>
          <SideToggle name="Results" side="right" collapsed={resultsAway} controls="results-body" onToggle={toggleResults} />
        </div>
        <div id="results-body" className="side-body">
          <ResultsPanel result={result} />
        </div>
      </section>
    </div>
  );
}
