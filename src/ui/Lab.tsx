import { useState } from 'react';
import { ArrowCounterClockwiseIcon, DownloadSimpleIcon, PauseIcon, PlayIcon, ShuffleIcon } from '@phosphor-icons/react';
import { PRESETS, type Params, type PresetId } from '../model/params';
import { exportCsv, exportFasta, exportNewick, exportRunJson } from '../model/export';
import { AntigenicMap, ClockPlot, TimeSeries, TreePlot, fmt, incidence } from './charts';
import { SimStore, useStore } from './store';

interface Control {
  key: keyof Params;
  label: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
  help: string;
}

const GROUPS: { title: string; controls: Control[] }[] = [
  {
    title: 'Transmission',
    controls: [
      { key: 'r0', label: 'R₀', min: 1, max: 20, step: 0.1, help: 'Secondary infections from one case in a fully naive population.' },
      { key: 'infectiousDays', label: 'Infectious period', min: 2, max: 14, step: 0.5, unit: 'days', help: 'Mean time a host stays infectious.' },
      { key: 'seasonality', label: 'Seasonality', min: 0, max: 0.4, step: 0.01, help: 'Amplitude of the yearly swing in transmission.' },
    ],
  },
  {
    title: 'Immunity',
    controls: [
      { key: 'escapeDistance', label: 'Escape distance', min: 2, max: 20, step: 0.5, unit: 'units', help: 'Antigenic distance at which old immunity no longer protects at all.' },
      { key: 'homologousImmunity', label: 'Protection against the same strain', min: 0, max: 1, step: 0.01, help: '1 means a repeat infection with the identical strain is impossible.' },
      { key: 'crossProtectionDays', label: 'Short-term protection against all strains', min: 0, max: 400, step: 10, unit: 'days', help: 'Mean length of the general protection that follows any infection.' },
      { key: 'waningDays', label: 'Memory loss', min: 0, max: 3650, step: 30, unit: 'days', help: 'Mean days to forget one past infection. 0 means never.' },
    ],
  },
  {
    title: 'Antigenic evolution',
    controls: [
      { key: 'antigenicMutationRate', label: 'Antigenic mutations', min: 0, max: 0.01, step: 0.0005, unit: 'per infection per day', help: '0 switches antigenic change off.' },
      { key: 'antigenicStep', label: 'Mutation size', min: 0.1, max: 2, step: 0.05, unit: 'units', help: 'Mean size of one antigenic jump.' },
    ],
  },
  {
    title: 'Population',
    controls: [
      { key: 'population', label: 'Hosts', min: 50_000, max: 2_000_000, step: 50_000, help: 'Larger populations persist longer but run slower.' },
      { key: 'lifespanYears', label: 'Host lifespan', min: 5, max: 80, step: 1, unit: 'years', help: 'Sets how fast naive newborns arrive.' },
      { key: 'importsPerYear', label: 'Imported cases', min: 0, max: 50, step: 1, unit: 'per year', help: 'Infections arriving from outside, descended from the founder.' },
      { key: 'years', label: 'Simulated time', min: 2, max: 25, step: 1, unit: 'years', help: '' },
    ],
  },
  {
    title: 'Sequencing',
    controls: [
      { key: 'samplesPerYear', label: 'Samples', min: 5, max: 60, step: 1, unit: 'per year', help: 'Random current infections sequenced while the virus circulates. At most 800 per run.' },
      { key: 'genomeLength', label: 'Sequence length', min: 300, max: 3000, step: 1, unit: 'nt', help: '' },
      { key: 'substitutionRate', label: 'Substitution rate', min: 0.0005, max: 0.01, step: 0.0001, unit: 'per site per year', help: 'Neutral molecular clock.' },
    ],
  },
];

const show = (v: number) => (Math.abs(v) >= 1000 ? fmt.int(v) : Number.isInteger(v) ? String(v) : String(+v.toPrecision(3)));

function download(name: string, text: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Lab() {
  const [preset, setPreset] = useState<PresetId>('drift');
  const [draft, setDraft] = useState<Params>(PRESETS.drift.params);
  const [seed, setSeed] = useState(1);
  const [store] = useState(() => new SimStore(PRESETS.drift.params, 1));
  const sim = useStore(store);

  const dirty = JSON.stringify(draft) !== JSON.stringify(store.params) || seed !== store.seed;
  const run = (params = draft, s = seed) => {
    store.reset(params, s);
    store.play();
  };
  const choosePreset = (id: PresetId) => {
    setPreset(id);
    setDraft(PRESETS[id].params);
    run(PRESETS[id].params, seed);
  };

  const total = sim.series.reduce((a, s) => a + s.newInfections, 0);
  const lastLineage = sim.lineage[sim.lineage.length - 1];
  const status = sim.extinct
    ? `Died out in year ${(sim.day / 365).toFixed(1)}`
    : sim.done
      ? 'Finished'
      : store.playing
        ? 'Running'
        : sim.day === 0
          ? 'Ready'
          : 'Paused';
  const base = `mutationpath-${store.params === PRESETS[preset].params ? preset : 'custom'}-seed${store.seed}`;

  return (
    <div className="lab">
      <aside className="lab-controls" aria-label="Model parameters">
        <div className="segmented" role="radiogroup" aria-label="Scenario">
          {Object.values(PRESETS).map((p) => (
            <button key={p.id} role="radio" aria-checked={preset === p.id} className={preset === p.id ? 'on' : ''} onClick={() => choosePreset(p.id)}>
              {p.name}
            </button>
          ))}
        </div>
        <p className="preset-note">
          Resembles {PRESETS[preset].resembles}. {PRESETS[preset].summary}
        </p>

        <div className="seed-row">
          <label htmlFor="seed">Seed</label>
          <input id="seed" type="number" min={1} value={seed} onChange={(e) => setSeed(Math.max(1, Math.floor(+e.target.value || 1)))} />
          <button className="btn ghost" onClick={() => setSeed(1 + Math.floor(Math.random() * 99999))}>
            <ShuffleIcon size={16} weight="bold" /> New seed
          </button>
        </div>

        {GROUPS.map((g) => (
          <fieldset key={g.title}>
            <legend>{g.title}</legend>
            {g.controls.map((c) => (
              <div className="control" key={c.key}>
                <label htmlFor={`c-${c.key}`}>
                  <span>{c.label}</span>
                  <output>
                    {show(draft[c.key])}
                    {c.unit ? ` ${c.unit}` : ''}
                  </output>
                </label>
                <input
                  id={`c-${c.key}`}
                  type="range"
                  min={c.min}
                  max={c.max}
                  step={c.step}
                  value={draft[c.key]}
                  onChange={(e) => setDraft({ ...draft, [c.key]: +e.target.value })}
                  aria-describedby={c.help ? `h-${c.key}` : undefined}
                />
                {c.help && (
                  <small id={`h-${c.key}`} className="help">
                    {c.help}
                  </small>
                )}
              </div>
            ))}
          </fieldset>
        ))}
      </aside>

      <div className="lab-main">
        <div className="lab-bar">
          <button className="btn primary" onClick={() => (dirty || sim.done ? run() : store.playing ? store.pause() : store.play())}>
            {store.playing && !dirty ? <PauseIcon size={16} weight="fill" /> : <PlayIcon size={16} weight="fill" />}
            {dirty ? 'Run with changes' : store.playing ? 'Pause' : sim.done ? 'Run again' : 'Run'}
          </button>
          <button className="btn ghost" onClick={() => store.reset()} aria-label="Reset to day 0">
            <ArrowCounterClockwiseIcon size={16} weight="bold" /> Reset
          </button>
          <span className="status" aria-live="polite">
            {status}
          </span>
        </div>

        <dl className="stats">
          <div>
            <dt>Year</dt>
            <dd>{(sim.day / 365).toFixed(1)}</dd>
          </div>
          <div>
            <dt>Infected now</dt>
            <dd>{fmt.int(sim.infected)}</dd>
          </div>
          <div>
            <dt>Infections per host per year</dt>
            <dd>{sim.day ? (total / store.params.population / (sim.day / 365)).toFixed(2) : '-'}</dd>
          </div>
          <div>
            <dt>Time to common ancestor</dt>
            <dd>{lastLineage ? `${lastLineage.tmrcaYears.toFixed(1)} yr` : '-'}</dd>
          </div>
          <div>
            <dt>Antigenic drift, units/yr</dt>
            <dd>{lastLineage && sim.day > 365 ? (lastLineage.antigenicDistance / (lastLineage.day / 365)).toFixed(2) : '-'}</dd>
          </div>
          <div>
            <dt>Samples</dt>
            <dd>{sim.samples.length}</dd>
          </div>
        </dl>

        <section className="panel" aria-label="Family tree and incidence">
          <h3>Family tree of sampled infections</h3>
          <TreePlot sim={sim} height={320} />
          <TimeSeries series={[{ id: 'inc', label: 'Weekly infections', color: 'var(--accent)', points: incidence(sim) }]} xMax={sim.endDay / 365} yLabel="Weekly new infections per 1,000 hosts" height={140} />
        </section>

        <div className="lab-grid">
          <section className="panel">
            <h3>Antigenic map</h3>
            <AntigenicMap sim={sim} height={260} />
          </section>
          <section className="panel">
            <h3>Time to common ancestor</h3>
            <TimeSeries
              series={[{ id: 'tmrca', label: 'TMRCA', color: 'var(--accent)', points: sim.lineage.map((l) => ({ x: l.day / 365, y: l.tmrcaYears })) }]}
              xMax={sim.endDay / 365}
              yLabel="Years back to the common ancestor of current infections"
              height={240}
            />
          </section>
        </div>

        <section className="panel">
          <h3>Molecular clock</h3>
          <ClockPlot sim={sim} height={220} />
        </section>

        <div className="exports">
          <span>Download this run</span>
          <button className="btn ghost" disabled={!sim.samples.length} onClick={() => download(`${base}.nwk`, exportNewick(sim))}>
            <DownloadSimpleIcon size={16} weight="bold" /> Tree (Newick)
          </button>
          <button className="btn ghost" disabled={!sim.samples.length} onClick={() => download(`${base}.fasta`, exportFasta(sim))}>
            <DownloadSimpleIcon size={16} weight="bold" /> Sequences (FASTA)
          </button>
          <button className="btn ghost" disabled={!sim.series.length} onClick={() => download(`${base}.csv`, exportCsv(sim), 'text/csv')}>
            <DownloadSimpleIcon size={16} weight="bold" /> Time series (CSV)
          </button>
          <button className="btn ghost" onClick={() => download(`${base}.json`, exportRunJson(sim), 'application/json')}>
            <DownloadSimpleIcon size={16} weight="bold" /> Settings (JSON)
          </button>
        </div>
      </div>
    </div>
  );
}
