import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Params } from '../model/params';
import { createSimulation, type Simulation } from '../model/simulation';

/** Milliseconds of simulation work per animation frame; keeps scrolling smooth. */
const FRAME_BUDGET_MS = 12;
// One day per call: at an epidemic peak a week of simulation can take ~70 ms,
// which would blow the frame budget in a single uninterruptible chunk.
const DAYS_PER_CHUNK = 1;
/**
 * Charts redraw at most this often while a run plays. Redrawing every frame
 * cost several times more than the simulation itself.
 */
const REDRAW_EVERY_MS = 100;

/**
 * Owns one running simulation. Figures that show the same (params, seed) share
 * a store, so the hero and a later section never run the same model twice.
 */
export class SimStore {
  sim: Simulation;
  playing = false;
  private version = 0;
  private raf = 0;
  private lastEmit = 0;
  private listeners = new Set<() => void>();

  constructor(
    public params: Params,
    public seed: number,
  ) {
    this.sim = createSimulation(params, seed);
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getVersion = () => this.version;

  private emit() {
    this.lastEmit = performance.now();
    this.version++;
    this.listeners.forEach((fn) => fn());
  }

  private loop = () => {
    const t0 = performance.now();
    while (!this.sim.done && performance.now() - t0 < FRAME_BUDGET_MS) this.sim.step(DAYS_PER_CHUNK);
    if (this.sim.done) this.playing = false;
    if (!this.playing || performance.now() - this.lastEmit >= REDRAW_EVERY_MS) this.emit();
    if (this.playing) this.raf = requestAnimationFrame(this.loop);
  };

  play() {
    if (this.playing || this.sim.done) return;
    this.playing = true;
    this.raf = requestAnimationFrame(this.loop);
    this.emit();
  }

  pause() {
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.emit();
  }

  /** Start over, optionally with new parameters or a new seed. */
  reset(params = this.params, seed = this.seed) {
    this.pause();
    this.params = params;
    this.seed = seed;
    this.sim = createSimulation(params, seed);
    this.emit();
  }
}

const shared = new Map<string, SimStore>();

export function sharedStore(params: Params, seed: number): SimStore {
  const key = `${seed}:${JSON.stringify(params)}`;
  let s = shared.get(key);
  if (!s) {
    s = new SimStore(params, seed);
    shared.set(key, s);
  }
  return s;
}

const noSubscribe = () => () => {};
const frozen = () => -1;

/**
 * Re-render as the simulation advances. With `active` false the component
 * stops following the run (no redraws) and catches up when re-activated.
 */
export function useStore(store: SimStore, active = true): Simulation {
  useSyncExternalStore(active ? store.subscribe : noSubscribe, active ? store.getVersion : frozen);
  return store.sim;
}

/**
 * For a figure: start the store(s) the first time the element scrolls into
 * view, and report whether it is near the viewport so off-screen figures can
 * skip redraws.
 */
export function useFigure<T extends Element>(...stores: SimStore[]) {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries[entries.length - 1].isIntersecting;
        setInView(visible);
        if (visible) stores.forEach((s) => s.play());
      },
      { rootMargin: '200px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, stores);
  return { ref, inView };
}
