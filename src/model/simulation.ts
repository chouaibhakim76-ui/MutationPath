import { MEMORY_SLOTS, type Params } from './params';
import { createRng, type Rng } from './rng';

/**
 * One virus lineage segment. A new Virus is created at every transmission and
 * every antigenic mutation, pointing at its parent. Only parent links are
 * kept, so lineages that leave no sampled or living descendants are garbage
 * collected and the retained objects are exactly the genealogy of interest.
 */
export interface Virus {
  readonly parent: Virus | null;
  /** Day this lineage segment began. */
  readonly day: number;
  /** Index into the phenotype table. */
  readonly phenotype: number;
  /** Substitutions on this segment, each encoded as site * 4 + shift (1..3). */
  readonly muts: readonly number[];
  /** Substitutions from the founding virus to the end of this segment. */
  readonly cumMuts: number;
  /** Number of ancestors. */
  readonly depth: number;
  /** True if this lineage entered the population as an import. */
  readonly imported: boolean;
}

export interface Sample {
  readonly virus: Virus;
  readonly day: number;
  /** Substitutions between the virus segment's start and the sampling day. */
  readonly muts: readonly number[];
  readonly imported: boolean;
}

export interface SeriesPoint {
  day: number;
  infected: number;
  newInfections: number;
  /** Fraction of hosts with no immune memory at all. */
  naive: number;
}

export interface LineagePoint {
  day: number;
  /** Years back to the common ancestor of a sample of current infections. */
  tmrcaYears: number;
  /** Mean pairwise substitutions per site among current infections. */
  diversity: number;
  /** Mean antigenic distance of current infections from the founding virus. */
  antigenicDistance: number;
}

export interface Simulation {
  readonly params: Params;
  readonly seed: number;
  readonly day: number;
  readonly endDay: number;
  readonly done: boolean;
  /** True when the virus died out and no imports can restart it. */
  readonly extinct: boolean;
  readonly infected: number;
  readonly series: readonly SeriesPoint[];
  readonly lineage: readonly LineagePoint[];
  readonly samples: readonly Sample[];
  readonly root: Virus;
  readonly rootGenome: string;
  phenotypeOf(v: Virus): [number, number];
  /** Advance up to `days` days. */
  step(days: number): void;
  runToEnd(): void;
}

const LINEAGE_EVERY = 14;
const LINEAGE_SAMPLE = 24;
const MAX_SAMPLES = 800;

export function mrca(a: Virus, b: Virus): Virus {
  let x: Virus = a;
  let y: Virus = b;
  while (x.depth > y.depth) x = x.parent!;
  while (y.depth > x.depth) y = y.parent!;
  while (x !== y) {
    x = x.parent!;
    y = y.parent!;
  }
  return x;
}

export function createSimulation(params: Params, seed: number): Simulation {
  const p = params;
  const rng: Rng = createRng(seed);
  const N = Math.max(100, Math.round(p.population));
  const endDay = Math.round(p.years * 365);
  const nu = 1 / p.infectiousDays;
  const beta = p.r0 * nu;
  // Hosts infected today start transmitting tomorrow, so with a per-day recovery
  // probability of 1/D the mean number of transmitting days is exactly D.
  const pRecover = Math.min(1, nu);
  const riskPerUnit = 1 / Math.max(1e-9, p.escapeDistance);
  const minRisk = 1 - p.homologousImmunity;
  const subsPerSiteDay = p.substitutionRate / 365;
  const L = Math.max(1, Math.round(p.genomeLength));

  // Phenotype table (antigenic coordinates), grown on demand.
  let px = new Float64Array(1024);
  let py = new Float64Array(1024);
  let nPhen = 0;
  const addPhenotype = (x: number, y: number) => {
    if (nPhen === px.length) {
      const nx = new Float64Array(px.length * 2);
      const ny = new Float64Array(py.length * 2);
      nx.set(px);
      ny.set(py);
      px = nx;
      py = ny;
    }
    px[nPhen] = x;
    py[nPhen] = y;
    return nPhen++;
  };

  const rootPhen = addPhenotype(0, 0);
  const root: Virus = { parent: null, day: 0, phenotype: rootPhen, muts: [], cumMuts: 0, depth: 0, imported: false };

  const bases = 'ACGT';
  let rootGenome = '';
  for (let i = 0; i < L; i++) rootGenome += bases[rng.int(4)];

  // Hosts: immune memory is a ring of phenotype ids (-1 = empty slot).
  // Allocated on the first step (see setUpHosts), so creating a simulation is
  // cheap and a page can hold several that have not started yet.
  let memory = new Int32Array(0);
  let memHead = new Uint8Array(0);
  let memCount = new Uint8Array(0);
  let infection: (Virus | null)[] = [];
  const infectedIdx: number[] = [];
  let posInList = new Int32Array(0);
  // Day until which a recently recovered host is protected against all strains.
  let protectedUntil = new Float32Array(0);
  let naiveCount = N;
  let hostsReady = false;

  const remember = (h: number, phen: number) => {
    const off = h * MEMORY_SLOTS;
    const head = memHead[h];
    // Reuse a slot freed by waning if there is one; otherwise replace the oldest memory.
    let slot = head;
    for (let k = 0; k < MEMORY_SLOTS; k++) {
      const s = (head + k) % MEMORY_SLOTS;
      if (memory[off + s] === -1) {
        slot = s;
        break;
      }
    }
    if (slot === head) memHead[h] = (head + 1) % MEMORY_SLOTS;
    if (memory[off + slot] === -1) {
      if (memCount[h] === 0) naiveCount--;
      memCount[h]++;
    }
    memory[off + slot] = phen;
  };

  const forgetAll = (h: number) => {
    if (memCount[h] > 0) naiveCount++;
    memory.fill(-1, h * MEMORY_SLOTS, (h + 1) * MEMORY_SLOTS);
    memHead[h] = 0;
    memCount[h] = 0;
  };

  const forgetOne = (h: number) => {
    if (memCount[h] === 0) return;
    const slot = rng.int(MEMORY_SLOTS);
    const k = h * MEMORY_SLOTS + slot;
    if (memory[k] === -1) return;
    memory[k] = -1;
    memCount[h]--;
    if (memCount[h] === 0) naiveCount++;
  };

  const risk = (h: number, phen: number): number => {
    if (protectedUntil[h] > day) return 0;
    if (memCount[h] === 0) return 1;
    const vx = px[phen];
    const vy = py[phen];
    let best = Infinity;
    const off = h * MEMORY_SLOTS;
    for (let s = 0; s < MEMORY_SLOTS; s++) {
      const m = memory[off + s];
      if (m < 0) continue;
      const dx = px[m] - vx;
      const dy = py[m] - vy;
      const d = dx * dx + dy * dy;
      if (d < best) best = d;
    }
    const r = Math.sqrt(best) * riskPerUnit;
    return Math.min(1, Math.max(minRisk, r));
  };

  const drawMuts = (days: number): number[] => {
    const k = rng.poisson(L * subsPerSiteDay * Math.max(0, days));
    const out: number[] = [];
    for (let i = 0; i < k; i++) out.push(rng.int(L) * 4 + 1 + rng.int(3));
    return out;
  };

  const child = (parent: Virus, day: number, phenotype: number, imported = parent.imported): Virus => {
    const muts = drawMuts(day - parent.day);
    return { parent, day, phenotype, muts, cumMuts: parent.cumMuts + muts.length, depth: parent.depth + 1, imported };
  };

  const infect = (h: number, v: Virus) => {
    infection[h] = v;
    posInList[h] = infectedIdx.length;
    infectedIdx.push(h);
  };

  const clearInfection = (h: number) => {
    const i = posInList[h];
    const last = infectedIdx[infectedIdx.length - 1];
    infectedIdx[i] = last;
    posInList[last] = i;
    infectedIdx.pop();
    posInList[h] = -1;
    infection[h] = null;
  };

  // Initial conditions. Runs once, before day 0; nothing draws random numbers
  // between creation and here, so results do not depend on when it runs.
  const setUpHosts = () => {
    hostsReady = true;
    memory = new Int32Array(N * MEMORY_SLOTS).fill(-1);
    memHead = new Uint8Array(N);
    memCount = new Uint8Array(N);
    infection = new Array(N).fill(null);
    posInList = new Int32Array(N).fill(-1);
    protectedUntil = new Float32Array(N);
    if (p.initialImmune > 0) {
      const old = addPhenotype(-p.initialImmuneDistance, 0);
      for (let h = 0; h < N; h++) if (rng.next() < p.initialImmune) remember(h, old);
    }
    for (let i = 0; i < Math.min(N, p.initialInfected); i++) {
      let h = rng.int(N);
      while (infection[h]) h = rng.int(N);
      infect(h, root);
    }
  };

  const series: SeriesPoint[] = [];
  const lineage: LineagePoint[] = [];
  const samples: Sample[] = [];
  let day = 0;
  let extinct = false;
  // Spread the sample budget over the whole run rather than running out early.
  const sampleRate = Math.min(p.samplesPerYear, MAX_SAMPLES / Math.max(p.years, 1e-9)) / 365;

  const recordLineage = () => {
    const n = infectedIdx.length;
    if (n === 0) return;
    const k = Math.min(LINEAGE_SAMPLE, n);
    const vs: Virus[] = [];
    for (let i = 0; i < k; i++) vs.push(infection[infectedIdx[rng.int(n)]]!);
    let common = vs[0];
    let pairSum = 0;
    let pairs = 0;
    let ag = 0;
    for (let i = 0; i < k; i++) {
      common = mrca(common, vs[i]);
      ag += Math.hypot(px[vs[i].phenotype], py[vs[i].phenotype]);
      for (let j = i + 1; j < k; j++) {
        const m = mrca(vs[i], vs[j]);
        pairSum += vs[i].cumMuts + vs[j].cumMuts - 2 * m.cumMuts;
        pairs++;
      }
    }
    lineage.push({
      day,
      tmrcaYears: (day - common.day) / 365,
      diversity: pairs ? pairSum / pairs / L : 0,
      antigenicDistance: ag / k,
    });
  };

  const stepDay = () => {
    if (!hostsReady) setUpHosts();
    const I0 = infectedIdx.length;
    let newInf = 0;

    // Transmission: frequency-dependent contacts with seasonal forcing.
    if (I0 > 0) {
      const season = 1 + p.seasonality * Math.cos((2 * Math.PI * day) / 365);
      const contacts = rng.poisson(beta * season * I0);
      for (let c = 0; c < contacts; c++) {
        const src = infection[infectedIdx[rng.int(I0)]]!;
        const h = rng.int(N);
        if (infection[h]) continue;
        if (rng.next() < risk(h, src.phenotype)) {
          infect(h, child(src, day, src.phenotype));
          newInf++;
        }
      }
    }

    // Recovery adds the strain to the host's immune memory.
    for (let i = infectedIdx.length - 1; i >= 0; i--) {
      const h = infectedIdx[i];
      if (infection[h]!.day === day && day > 0) continue; // infected today
      if (rng.next() < pRecover) {
        remember(h, infection[h]!.phenotype);
        if (p.crossProtectionDays > 0) protectedUntil[h] = day - p.crossProtectionDays * Math.log(1 - rng.next());
        clearInfection(h);
      }
    }

    // Antigenic mutation: a gamma-sized step in a random direction.
    const nMut = infectedIdx.length ? rng.poisson(p.antigenicMutationRate * infectedIdx.length) : 0;
    for (let m = 0; m < nMut; m++) {
      const h = infectedIdx[rng.int(infectedIdx.length)];
      const v = infection[h]!;
      const r = rng.gamma(p.antigenicStep, p.antigenicStep);
      const theta = rng.next() * 2 * Math.PI;
      const phen = addPhenotype(px[v.phenotype] + r * Math.cos(theta), py[v.phenotype] + r * Math.sin(theta));
      infection[h] = child(v, day, phen);
    }

    // Waning: hosts forget one past infection at a time.
    if (p.waningDays > 0) {
      const n = rng.poisson((N * MEMORY_SLOTS) / p.waningDays);
      for (let i = 0; i < n; i++) forgetOne(rng.int(N));
    }

    // Births replace deaths one for one; newborns are fully naive.
    const turnover = rng.poisson(N / (p.lifespanYears * 365));
    for (let i = 0; i < turnover; i++) {
      const h = rng.int(N);
      if (infection[h]) clearInfection(h);
      forgetAll(h);
      protectedUntil[h] = 0;
    }

    // Imports: infections seeded from a reservoir that shares the founder.
    const nImp = rng.poisson(p.importsPerYear / 365);
    for (let i = 0; i < nImp; i++) {
      const h = rng.int(N);
      if (infection[h]) continue;
      if (rng.next() < risk(h, root.phenotype)) {
        infect(h, child(root, day, root.phenotype, true));
        newInf++;
      }
    }

    // Sequencing: sample random current infections.
    const n = infectedIdx.length;
    if (n > 0 && samples.length < MAX_SAMPLES) {
      const k = rng.poisson(sampleRate);
      for (let i = 0; i < k; i++) {
        const v = infection[infectedIdx[rng.int(n)]]!;
        samples.push({ virus: v, day, muts: drawMuts(day - v.day), imported: v.imported });
      }
    }

    series.push({ day, infected: infectedIdx.length, newInfections: newInf, naive: naiveCount / N });
    if (day % LINEAGE_EVERY === 0) recordLineage();

    day++;
    if (infectedIdx.length === 0 && p.importsPerYear <= 0) extinct = true;
    if (day >= endDay || extinct) release();
  };

  // A finished run keeps its history and genealogy but not the host arrays
  // (tens of MB at a million hosts).
  let finalInfected = -1;
  const release = () => {
    finalInfected = infectedIdx.length;
    memory = new Int32Array(0);
    memHead = new Uint8Array(0);
    memCount = new Uint8Array(0);
    protectedUntil = new Float32Array(0);
    posInList = new Int32Array(0);
    infection = [];
    infectedIdx.length = 0;
  };

  const sim: Simulation = {
    params: p,
    seed,
    endDay,
    root,
    rootGenome,
    series,
    lineage,
    samples,
    get day() {
      return day;
    },
    get done() {
      return day >= endDay || extinct;
    },
    get extinct() {
      return extinct;
    },
    get infected() {
      if (!hostsReady) return Math.min(N, Math.max(0, Math.round(p.initialInfected)));
      return finalInfected >= 0 ? finalInfected : infectedIdx.length;
    },
    phenotypeOf: (v) => [px[v.phenotype], py[v.phenotype]],
    step(days) {
      for (let i = 0; i < days && !sim.done; i++) stepDay();
    },
    runToEnd() {
      while (!sim.done) stepDay();
    },
  };
  return sim;
}
