import type { Sample, Virus } from './simulation';

export interface TreeNode {
  parent: number; // -1 for the root
  children: number[];
  day: number;
  /** Substitutions on the branch leading to this node. */
  branchMuts: number;
  /** Substitutions from the founding virus to this node. */
  cumMuts: number;
  virus: Virus;
  /** Index into the samples array for tips, -1 for internal nodes. */
  sample: number;
  /** On a lineage ancestral to the most recent samples. */
  trunk: boolean;
  imported: boolean;
}

export interface SampleTree {
  nodes: TreeNode[];
  root: number;
  /** Node index of each sample, in sample order. */
  tips: number[];
  samples: readonly Sample[];
}

/**
 * The genealogy of a set of samples: the virus lineages that connect them,
 * reduced to branching points and tips, rooted at their most recent common
 * ancestor.
 */
export function buildSampleTree(
  samples: readonly Sample[],
  opts: { trunkFromDay?: number } = {},
): SampleTree {
  // 1. Every virus on a sampled lineage, with its child count in the genealogy.
  const childCount = new Map<Virus, number>();
  const visited = new Set<Virus>();
  const bump = (v: Virus) => childCount.set(v, (childCount.get(v) ?? 0) + 1);
  let founder: Virus | null = null;
  for (const s of samples) {
    bump(s.virus); // the tip hangs off its virus
    // Count each parent→child edge once, the first time the child is reached.
    for (let v: Virus = s.virus; !visited.has(v); v = v.parent) {
      visited.add(v);
      if (!v.parent) {
        founder = v;
        break;
      }
      bump(v.parent);
    }
  }

  // 2. Keep viruses that branch (2+ children) plus the founder; tips are separate nodes.
  const nodes: TreeNode[] = [];
  const nodeOf = new Map<Virus, number>();
  const keep = (v: Virus) => !v.parent || (childCount.get(v) ?? 0) >= 2;
  const nodeFor = (v: Virus): number => {
    let i = nodeOf.get(v);
    if (i !== undefined) return i;
    // Walk up to the nearest kept ancestor, summing substitutions on the way.
    let muts = v.muts.length;
    let a = v.parent;
    while (a && !keep(a)) {
      muts += a.muts.length;
      a = a.parent;
    }
    const parent = a ? nodeFor(a) : -1;
    i = nodes.length;
    nodes.push({
      parent,
      children: [],
      day: v.day,
      branchMuts: a ? muts : 0,
      cumMuts: v.cumMuts,
      virus: v,
      sample: -1,
      trunk: false,
      imported: v.imported,
    });
    if (parent >= 0) nodes[parent].children.push(i);
    nodeOf.set(v, i);
    return i;
  };

  const tips: number[] = [];
  samples.forEach((s, k) => {
    // Tips hang off the nearest kept ancestor of (or the virus itself).
    let muts = s.muts.length;
    let a: Virus | null = s.virus;
    while (a && !keep(a)) {
      muts += a.muts.length;
      a = a.parent;
    }
    const parent = a ? nodeFor(a) : -1;
    const i = nodes.length;
    nodes.push({
      parent,
      children: [],
      day: s.day,
      branchMuts: muts,
      cumMuts: s.virus.cumMuts + s.muts.length,
      virus: s.virus,
      sample: k,
      trunk: false,
      imported: s.imported,
    });
    if (parent >= 0) nodes[parent].children.push(i);
    tips.push(i);
  });

  // 3. Root at the MRCA: descend from the founder while it has a single child.
  let root = founder ? (nodeOf.get(founder) ?? -1) : -1;
  if (root < 0) root = tips[0] ?? -1;
  while (root >= 0 && nodes[root].sample < 0 && nodes[root].children.length === 1) {
    root = nodes[root].children[0];
  }
  if (root >= 0) nodes[root].parent = -1;

  // 4. Trunk: everything ancestral to tips sampled on or after trunkFromDay.
  const from = opts.trunkFromDay;
  if (from !== undefined) {
    for (const t of tips) {
      if (nodes[t].day < from) continue;
      for (let i = t; i >= 0 && !nodes[i].trunk; i = nodes[i].parent) {
        nodes[i].trunk = true;
        if (i === root) break;
      }
    }
  }
  return { nodes, root, tips, samples };
}

const years = (days: number) => (days / 365).toFixed(6);

/** Newick with branch lengths in years. Unreachable nodes above the root are skipped. */
export function toNewick(tree: SampleTree, label: (sampleIndex: number) => string): string {
  const write = (i: number): string => {
    const n = tree.nodes[i];
    const len = i === tree.root ? '' : `:${years(n.day - tree.nodes[n.parent].day)}`;
    if (n.sample >= 0) return `${label(n.sample)}${len}`;
    return `(${n.children.map(write).join(',')})${len}`;
  };
  return tree.root < 0 ? ';' : `${write(tree.root)};`;
}

const BASES = 'ACGT';

/** Reconstruct a sample's sequence by replaying its substitutions on the founder genome. */
export function sampleSequence(rootGenome: string, sample: Sample): string {
  const chain: (readonly number[])[] = [sample.muts];
  for (let v: Virus | null = sample.virus; v; v = v.parent) chain.push(v.muts);
  const seq = Array.from(rootGenome, (c) => BASES.indexOf(c));
  for (let k = chain.length - 1; k >= 0; k--) {
    for (const m of chain[k]) {
      const site = m >> 2;
      seq[site] = (seq[site] + (m & 3)) % 4;
    }
  }
  return seq.map((b) => BASES[b]).join('');
}

export interface RootToTip {
  points: { year: number; muts: number }[];
  /** Least-squares substitutions per year (whole sequence). */
  slopePerYear: number;
  intercept: number;
  r2: number;
}

/** Root-to-tip regression: substitutions from the founder against sampling time. */
export function rootToTip(tree: SampleTree): RootToTip {
  const points = tree.tips.map((i) => ({ year: tree.nodes[i].day / 365, muts: tree.nodes[i].cumMuts }));
  const n = points.length;
  if (n < 2) return { points, slopePerYear: 0, intercept: 0, r2: 0 };
  const mx = points.reduce((a, p) => a + p.year, 0) / n;
  const my = points.reduce((a, p) => a + p.muts, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const p of points) {
    sxy += (p.year - mx) * (p.muts - my);
    sxx += (p.year - mx) ** 2;
    syy += (p.muts - my) ** 2;
  }
  const slope = sxx ? sxy / sxx : 0;
  return { points, slopePerYear: slope, intercept: my - slope * mx, r2: sxx && syy ? (sxy * sxy) / (sxx * syy) : 0 };
}

/**
 * Vertical positions for a rectangular tree drawing: tips get 0..n-1 in an
 * order where smaller clades come first (ladderized), internal nodes sit at
 * the mean of their children.
 */
export function ladderize(tree: SampleTree): number[] {
  const y = new Array<number>(tree.nodes.length).fill(0);
  if (tree.root < 0) return y;
  const size = new Array<number>(tree.nodes.length).fill(0);
  const order: number[] = [];
  // Iterative post-order to avoid deep recursion on long chains.
  const stack: [number, boolean][] = [[tree.root, false]];
  while (stack.length) {
    const [i, done] = stack.pop()!;
    const n = tree.nodes[i];
    if (done) {
      size[i] = n.sample >= 0 ? 1 : n.children.reduce((a, c) => a + size[c], 0);
      order.push(i);
    } else {
      stack.push([i, true]);
      for (const c of n.children) stack.push([c, false]);
    }
  }
  let next = 0;
  // Pre-order placement with children sorted by clade size (stable).
  const visit: number[] = [tree.root];
  while (visit.length) {
    const i = visit.pop()!;
    const n = tree.nodes[i];
    if (n.sample >= 0) {
      y[i] = next++;
      continue;
    }
    const kids = [...n.children].sort((p, q) => size[p] - size[q]);
    for (let k = kids.length - 1; k >= 0; k--) visit.push(kids[k]);
  }
  for (const i of order) {
    const n = tree.nodes[i];
    if (n.sample < 0 && n.children.length) y[i] = n.children.reduce((a, c) => a + y[c], 0) / n.children.length;
  }
  return y;
}
