import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Simulation } from '../model/simulation';
import { buildSampleTree, ladderize, rootToTip } from '../model/tree';

/* ---------- shared bits ---------- */

const M = { top: 12, right: 16, bottom: 30, left: 46 };

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(600);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/**
 * Many dots as one SVG path. Hundreds of separate <circle> elements made every
 * redraw slow; a single path per colour is one DOM node to update.
 */
function dotsPath(points: [number, number][], r: number): string {
  let d = '';
  for (const [x, y] of points) d += `M${(x - r).toFixed(1)},${y.toFixed(1)}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`;
  return d;
}

const linear = (d0: number, d1: number, r0: number, r1: number) => (v: number) =>
  d1 === d0 ? r0 : r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);

function niceTicks(max: number, count = 4, min = 0): number[] {
  if (!(max > min)) return [min];
  const raw = (max - min) / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  // Always end on a tick at or above the maximum so no data sits above the top gridline.
  for (let t = Math.ceil(min / step) * step; ; t += step) {
    out.push(+t.toFixed(10));
    if (t >= max - 1e-9) break;
  }
  return out;
}

export const fmt = {
  int: (v: number) => Math.round(v).toLocaleString('en-GB'),
  dec1: (v: number) => v.toFixed(1),
  dec2: (v: number) => v.toFixed(2),
};

function Tooltip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  const left = x > width - 190 ? x - 186 : x + 12;
  return (
    <div className="tooltip" style={{ left, top: Math.max(0, y - 10) }} role="status">
      {children}
    </div>
  );
}

function XAxis({ scale, ticks, y, label }: { scale: (v: number) => number; ticks: number[]; y: number; label?: string }) {
  // The unit sits left of the first tick, under the y labels, so it never crowds the ticks.
  return (
    <g className="axis">
      {label && (
        <text x={M.left - 8} y={y + 18} textAnchor="end" className="axis-title">
          {label}
        </text>
      )}
      {ticks.map((t) => (
        <text key={t} x={scale(t)} y={y + 18} textAnchor="middle">
          {t}
        </text>
      ))}
    </g>
  );
}

/* ---------- time series ---------- */

export interface Series {
  id: string;
  label: string;
  color: string;
  points: { x: number; y: number }[];
}

export function TimeSeries({
  series,
  xMax,
  yMax,
  yLabel,
  format = fmt.dec1,
  height = 170,
  xLabel = 'years',
}: {
  series: Series[];
  xMax: number;
  yMax?: number;
  yLabel: string;
  format?: (v: number) => string;
  height?: number;
  xLabel?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<{ px: number; x: number } | null>(null);
  const dataMax = Math.max(0, ...series.flatMap((s) => s.points.map((p) => p.y)));
  const empty = series.every((s) => s.points.length === 0);
  const top = yMax ?? (dataMax > 0 ? dataMax : 1);
  const yTicks = niceTicks(top, 3);
  const yDomain = Math.max(top, yTicks[yTicks.length - 1] ?? top);
  const x = linear(0, xMax, M.left, width - M.right);
  const y = linear(0, yDomain, height - M.bottom, M.top);

  const nearest = (pts: Series['points'], xv: number) => {
    let lo = 0;
    let hi = pts.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (pts[mid].x < xv) lo = mid;
      else hi = mid;
    }
    if (!pts.length) return null;
    return Math.abs(pts[lo].x - xv) < Math.abs(pts[hi].x - xv) ? pts[lo] : pts[hi];
  };

  return (
    <div className="chart" ref={ref}>
      {series.length > 1 && (
        <ul className="legend">
          {series.map((s) => (
            <li key={s.id}>
              <span className="swatch" style={{ background: s.color }} />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <svg
        width={width}
        height={height}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = e.clientX - r.left;
          if (px < M.left || px > width - M.right) return setHover(null);
          setHover({ px, x: ((px - M.left) / (width - M.left - M.right)) * xMax });
        }}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label={`${yLabel} over ${xMax.toFixed(0)} ${xLabel}`}
      >
        <g className="grid">
          {yTicks.map((t) => (
            <line key={t} x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} />
          ))}
        </g>
        <g className="axis">
          {yTicks.map((t) => (
            <text key={t} x={M.left - 8} y={y(t) + 4} textAnchor="end">
              {format(t)}
            </text>
          ))}
        </g>
        <XAxis scale={x} ticks={niceTicks(xMax, Math.min(6, Math.ceil(xMax)))} y={height - M.bottom} label={xLabel} />
        {series.map((s) => (
          <path
            key={s.id}
            d={s.points.map((p, i) => `${i ? 'L' : 'M'}${x(p.x).toFixed(1)},${y(p.y).toFixed(1)}`).join('')}
            fill="none"
            stroke={s.color}
            strokeWidth={2}
            strokeLinejoin="round"
          />
        ))}
        {hover && <line className="crosshair" x1={hover.px} x2={hover.px} y1={M.top} y2={height - M.bottom} />}
        {empty && (
          <text className="empty" x={(M.left + width - M.right) / 2} y={(M.top + height - M.bottom) / 2} textAnchor="middle">
            Waiting for the simulation to start
          </text>
        )}
      </svg>
      {hover && (
        <Tooltip x={hover.px} y={M.top} width={width}>
          <div className="tt-head">Year {hover.x.toFixed(1)}</div>
          {series.map((s) => {
            const p = nearest(s.points, hover.x);
            return (
              <div key={s.id} className="tt-row">
                <span className="swatch" style={{ background: s.color }} />
                <span>{series.length > 1 ? s.label : yLabel}</span>
                <b>{p && Math.abs(p.x - hover.x) < 0.25 ? format(p.y) : '-'}</b>
              </div>
            );
          })}
        </Tooltip>
      )}
      <p className="chart-label">{yLabel}</p>
    </div>
  );
}

/** Weekly new infections per 1,000 hosts. */
export function incidence(sim: Simulation): Series['points'] {
  const out: Series['points'] = [];
  const s = sim.series;
  const per = 1000 / sim.params.population;
  for (let i = 0; i + 7 <= s.length; i += 7) {
    let n = 0;
    for (let k = i; k < i + 7; k++) n += s[k].newInfections;
    out.push({ x: (i + 3.5) / 365, y: n * per });
  }
  return out;
}

/* ---------- phylogeny ---------- */

export function TreePlot({ sim, height = 340, trunk = true }: { sim: Simulation; height?: number; trunk?: boolean }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<{ x: number; y: number; tip: number } | null>(null);
  const nSamples = sim.samples.length;
  const layout = useMemo(() => {
    const last = nSamples ? sim.samples[nSamples - 1].day : 0;
    const tree = buildSampleTree(sim.samples, trunk ? { trunkFromDay: last - 365 } : {});
    return { tree, ys: ladderize(tree) };
    // samples only ever grow, so their count is a complete cache key
  }, [sim, nSamples, trunk]);
  const { tree, ys } = layout;
  const xMax = sim.endDay / 365;
  const x = linear(0, xMax, M.left, width - M.right);
  const maxY = Math.max(1, tree.tips.length - 1);
  const y = linear(0, maxY, M.top + 4, height - M.bottom - 4);

  const paths = useMemo(() => {
    const side: string[] = [];
    const main: string[] = [];
    if (tree.root < 0) return { side: '', main: '', tips: [] as { i: number; cx: number; cy: number }[] };
    const tips: { i: number; cx: number; cy: number }[] = [];
    const stack = [tree.root];
    while (stack.length) {
      const i = stack.pop()!;
      const n = tree.nodes[i];
      const px = x(n.day / 365);
      const py = y(ys[i]);
      if (i !== tree.root) {
        const parent = tree.nodes[n.parent];
        (n.trunk ? main : side).push(`M${x(parent.day / 365).toFixed(1)},${py.toFixed(1)}H${px.toFixed(1)}`);
      }
      if (n.children.length) {
        const cy = n.children.map((c) => y(ys[c]));
        (n.trunk ? main : side).push(`M${px.toFixed(1)},${Math.min(...cy).toFixed(1)}V${Math.max(...cy).toFixed(1)}`);
        for (const c of n.children) stack.push(c);
      } else tips.push({ i, cx: px, cy: py });
    }
    return { side: side.join(''), main: main.join(''), tips };
    // x/y are derived from width/height/xMax/maxY
  }, [tree, ys, width, height, xMax, maxY]);

  const hovered = hover ? tree.nodes[hover.tip] : null;
  const sample = hovered ? sim.samples[hovered.sample] : null;
  return (
    <div className="chart" ref={ref}>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={`Family tree of ${tree.tips.length} sampled infections`}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const mx = e.clientX - r.left;
          const my = e.clientY - r.top;
          let best = -1;
          let bd = 100;
          for (const t of paths.tips) {
            const d = (t.cx - mx) ** 2 + (t.cy - my) ** 2;
            if (d < bd) {
              bd = d;
              best = t.i;
            }
          }
          setHover(best >= 0 ? { x: mx, y: my, tip: best } : null);
        }}
        onPointerLeave={() => setHover(null)}
      >
        <XAxis scale={x} ticks={niceTicks(xMax, 6)} y={height - M.bottom} label="years" />
        {tree.tips.length === 0 && (
          <text className="empty" x={width / 2} y={height / 2} textAnchor="middle">
            The tree grows as infections are sampled
          </text>
        )}
        <path d={paths.side} className="branch" />
        <path d={paths.main} className="branch trunk" />
        {(['tip', 'tip trunk', 'tip import'] as const).map((cls) => (
          <path
            key={cls}
            className={cls}
            d={dotsPath(
              paths.tips
                .filter((t) => (tree.nodes[t.i].imported ? 'tip import' : tree.nodes[t.i].trunk ? 'tip trunk' : 'tip') === cls)
                .map((t) => [t.cx, t.cy]),
              2.5,
            )}
          />
        ))}
        {hover && paths.tips.some((t) => t.i === hover.tip) && (
          <circle
            cx={paths.tips.find((t) => t.i === hover.tip)!.cx}
            cy={paths.tips.find((t) => t.i === hover.tip)!.cy}
            r={4.5}
            className={tree.nodes[hover.tip].imported ? 'tip import' : tree.nodes[hover.tip].trunk ? 'tip trunk' : 'tip'}
          />
        )}
      </svg>
      {hover && hovered && sample && (
        <Tooltip x={hover.x} y={hover.y} width={width}>
          <div className="tt-head">Sample s{hovered.sample + 1}</div>
          <div className="tt-row">
            <span>Sampled</span>
            <b>year {(sample.day / 365).toFixed(2)}</b>
          </div>
          <div className="tt-row">
            <span>Substitutions from founder</span>
            <b>{hovered.cumMuts}</b>
          </div>
          <div className="tt-row">
            <span>Antigenic position</span>
            <b>{sim.phenotypeOf(sample.virus).map((v) => v.toFixed(1)).join(', ')}</b>
          </div>
          {sample.imported && <div className="tt-note">Imported from outside the population</div>}
        </Tooltip>
      )}
    </div>
  );
}

/* ---------- antigenic map ---------- */

const SEQ_STEPS = 7;

export function AntigenicMap({ sim, height = 300 }: { sim: Simulation; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<{ x: number; y: number; k: number } | null>(null);
  const pts = sim.samples.map((s) => {
    const [ax, ay] = sim.phenotypeOf(s.virus);
    return { ax, ay, year: s.day / 365 };
  });
  const xs = pts.map((p) => p.ax).concat(0);
  const ys = pts.map((p) => p.ay).concat(0);
  // Equal aspect: one antigenic unit is the same length on both axes.
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const plotW = width - M.left - M.right;
  const plotH = height - M.top - M.bottom;
  const span = Math.max(4, Math.max(...xs) - Math.min(...xs), ((Math.max(...ys) - Math.min(...ys)) * plotW) / plotH) * 1.1;
  const unit = plotW / span;
  const X = (v: number) => M.left + plotW / 2 + (v - cx) * unit;
  const Y = (v: number) => M.top + plotH / 2 - (v - cy) * unit;
  const years = sim.endDay / 365;
  const bin = (year: number) => Math.min(SEQ_STEPS - 1, Math.floor((year / years) * SEQ_STEPS));
  const gridStep = span > 40 ? 10 : span > 16 ? 5 : 2;
  const gx: number[] = [];
  for (let g = Math.ceil((cx - span / 2) / gridStep) * gridStep; g <= cx + span / 2; g += gridStep) gx.push(g);

  return (
    <div className="chart" ref={ref}>
      <div className="legend ramp" aria-hidden="true">
        <span>year 0</span>
        {Array.from({ length: SEQ_STEPS }, (_, i) => (
          <span key={i} className="ramp-step" style={{ background: `var(--seq-${i})` }} />
        ))}
        <span>year {years.toFixed(0)}</span>
      </div>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label="Antigenic positions of sampled viruses, coloured by sampling year"
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const mx = e.clientX - r.left;
          const my = e.clientY - r.top;
          let best = -1;
          let bd = 100;
          pts.forEach((p, k) => {
            const d = (X(p.ax) - mx) ** 2 + (Y(p.ay) - my) ** 2;
            if (d < bd) {
              bd = d;
              best = k;
            }
          });
          setHover(best >= 0 ? { x: mx, y: my, k: best } : null);
        }}
        onPointerLeave={() => setHover(null)}
      >
        <g className="grid">
          {gx.map((g) => (
            <line key={g} x1={X(g)} x2={X(g)} y1={M.top} y2={height - M.bottom} />
          ))}
        </g>
        <text className="axis" x={width - M.right} y={height - 8} textAnchor="end">
          grid every {gridStep} antigenic units
        </text>
        <circle cx={X(0)} cy={Y(0)} r={5} className="origin" />
        {Array.from({ length: SEQ_STEPS }, (_, b) => (
          <path
            key={b}
            className="dot"
            style={{ fill: `var(--seq-${b})` }}
            d={dotsPath(
              pts.filter((p) => bin(p.year) === b).map((p) => [X(p.ax), Y(p.ay)]),
              3.2,
            )}
          />
        ))}
        {hover && pts[hover.k] && (
          <circle cx={X(pts[hover.k].ax)} cy={Y(pts[hover.k].ay)} r={5} className="dot" style={{ fill: `var(--seq-${bin(pts[hover.k].year)})` }} />
        )}
      </svg>
      {hover && (
        <Tooltip x={hover.x} y={hover.y} width={width}>
          <div className="tt-head">Sample s{hover.k + 1}</div>
          <div className="tt-row">
            <span>Sampled</span>
            <b>year {pts[hover.k].year.toFixed(2)}</b>
          </div>
          <div className="tt-row">
            <span>Distance from founder</span>
            <b>{Math.hypot(pts[hover.k].ax, pts[hover.k].ay).toFixed(1)} units</b>
          </div>
        </Tooltip>
      )}
    </div>
  );
}

/* ---------- root-to-tip clock ---------- */

export function ClockPlot({ sim, height = 260 }: { sim: Simulation; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const nSamples = sim.samples.length;
  const tree = useMemo(() => buildSampleTree(sim.samples), [sim, nSamples]);
  const fit = rootToTip(tree);
  const xMax = sim.endDay / 365;
  const yTop = Math.max(4, ...fit.points.map((p) => p.muts));
  const yTicks = niceTicks(yTop, 3);
  const x = linear(0, xMax, M.left, width - M.right);
  const y = linear(0, yTicks[yTicks.length - 1] ?? yTop, height - M.bottom, M.top);
  const L = sim.params.genomeLength;
  const estimate = fit.slopePerYear / L;
  return (
    <div className="chart" ref={ref}>
      <svg width={width} height={height} role="img" aria-label="Substitutions from the founder against sampling time">
        <g className="grid">
          {yTicks.map((t) => (
            <line key={t} x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} />
          ))}
        </g>
        <g className="axis">
          {yTicks.map((t) => (
            <text key={t} x={M.left - 8} y={y(t) + 4} textAnchor="end">
              {t}
            </text>
          ))}
        </g>
        <XAxis scale={x} ticks={niceTicks(xMax, 6)} y={height - M.bottom} label="years" />
        {(['dot accent', 'dot import'] as const).map((cls) => (
          <path
            key={cls}
            className={cls}
            d={dotsPath(
              fit.points.filter((_, k) => (sim.samples[k]?.imported ? 'dot import' : 'dot accent') === cls).map((p) => [x(p.year), y(p.muts)]),
              3,
            )}
          />
        ))}
        {fit.points.length > 2 && (
          <line
            className="fit"
            x1={x(0)}
            y1={y(fit.intercept)}
            x2={x(xMax)}
            y2={y(fit.intercept + fit.slopePerYear * xMax)}
          />
        )}
      </svg>
      <p className="chart-label">Substitutions from the founding virus, one dot per sample</p>
      <dl className="readout">
        <div>
          <dt>Rate put into the model</dt>
          <dd>{(sim.params.substitutionRate * 1000).toFixed(2)} × 10⁻³</dd>
        </div>
        <div>
          <dt>Rate recovered from the samples</dt>
          <dd>{fit.points.length > 2 ? `${(estimate * 1000).toFixed(2)} × 10⁻³` : 'waiting for samples'}</dd>
        </div>
        <div>
          <dt>Fit (R²)</dt>
          <dd>{fit.points.length > 2 ? fit.r2.toFixed(2) : '-'}</dd>
        </div>
      </dl>
    </div>
  );
}
