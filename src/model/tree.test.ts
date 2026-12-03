import { describe, expect, it } from 'vitest';
import type { Sample, Virus } from './simulation';
import { buildSampleTree, ladderize, rootToTip, sampleSequence, toNewick } from './tree';

// Hand-built genealogy (days in brackets, substitutions in braces):
//
// root[0] ── a[100]{2} ── b[200]{1} ── tip1 @ 365 {1}
//                     └── c[300]{3} ── tip2 @ 730 {0}
// root ── d[50]{1} ── tip3 @ 400 {0}
const v = (parent: Virus | null, day: number, nMuts: number, phenotype = 0): Virus => ({
  parent,
  day,
  phenotype,
  muts: Array.from({ length: nMuts }, (_, i) => i * 4 + 1),
  cumMuts: (parent?.cumMuts ?? 0) + nMuts,
  depth: parent ? parent.depth + 1 : 0,
  imported: false,
});
const root = v(null, 0, 0);
const a = v(root, 100, 2);
const b = v(a, 200, 1);
const c = v(a, 300, 3);
const d = v(root, 50, 1);
const s = (virus: Virus, day: number, muts: number[] = []): Sample => ({ virus, day, muts, imported: false });

describe('buildSampleTree', () => {
  it('keeps only branching points and tips, summing substitutions along collapsed chains', () => {
    const tree = buildSampleTree([s(b, 365, [5]), s(c, 730)]);
    // Root of the sample tree is the most recent common ancestor (a), not the founder.
    expect(tree.nodes[tree.root].day).toBe(100);
    expect(tree.tips).toHaveLength(2);
    const [t1, t2] = tree.tips.map((i) => tree.nodes[i]);
    expect(t1.parent).toBe(tree.root);
    expect(t2.parent).toBe(tree.root);
    expect(t1.branchMuts).toBe(1 + 1); // b's mutation + the tip's own
    expect(t2.branchMuts).toBe(3);
    expect(t1.cumMuts).toBe(4);
  });

  it('marks the trunk: branches ancestral to the most recent samples', () => {
    const tree = buildSampleTree([s(b, 365), s(c, 730), s(d, 400)], { trunkFromDay: 700 });
    const tip2 = tree.nodes[tree.tips[1]];
    const tip1 = tree.nodes[tree.tips[0]];
    expect(tip2.trunk).toBe(true);
    expect(tree.nodes[tip2.parent].trunk).toBe(true); // node a
    expect(tip1.trunk).toBe(false);
  });
});

describe('toNewick', () => {
  it('writes a time-scaled tree with branch lengths in years', () => {
    const tree = buildSampleTree([s(b, 365), s(c, 730)]);
    expect(toNewick(tree, (i) => `t${i}`)).toBe('(t0:0.726027,t1:1.726027);');
  });
});

describe('sampleSequence', () => {
  it('applies every substitution from the founder to the sample', () => {
    // Shifts are applied cyclically in ACGT order: A+1 = C, C+2 = T, ...
    const founder: Virus = { ...root };
    const x: Virus = { parent: founder, day: 10, phenotype: 0, muts: [0 * 4 + 1, 2 * 4 + 3], cumMuts: 2, depth: 1, imported: false };
    const y: Virus = { parent: x, day: 20, phenotype: 0, muts: [0 * 4 + 2], cumMuts: 3, depth: 2, imported: false };
    expect(sampleSequence('AAAA', s(y, 30, [3 * 4 + 1]))).toBe('TATC');
  });
});

describe('rootToTip', () => {
  it('recovers the substitution rate from sampled tips', () => {
    const tree = buildSampleTree([s(b, 365), s(c, 730), s(d, 400)]);
    const fit = rootToTip(tree);
    expect(fit.points).toHaveLength(3);
    expect(fit.slopePerYear).toBeGreaterThan(0);
  });
});

describe('ladderize', () => {
  it('orders tips so smaller clades come first and gives every node a y position', () => {
    const tree = buildSampleTree([s(b, 365), s(c, 730), s(d, 400)]);
    const y = ladderize(tree);
    expect(y).toHaveLength(tree.nodes.length);
    const tipYs = tree.tips.map((i) => y[i]).sort((p, q) => p - q);
    expect(tipYs).toEqual([0, 1, 2]);
    // tip3 hangs alone off the root, so it is placed before the two-tip clade.
    expect(y[tree.tips[2]]).toBe(0);
  });
});

describe('buildSampleTree on a real run', () => {
  it('every sample is a tip, every internal node branches, and times increase down the tree', async () => {
    const { createSimulation } = await import('./simulation');
    const { PRESETS } = await import('./params');
    const sim = createSimulation({ ...PRESETS.drift.params, population: 200_000, years: 3 }, 7);
    sim.runToEnd();
    const tree = buildSampleTree(sim.samples);
    expect(tree.tips).toHaveLength(sim.samples.length);
    for (let i = 0; i < tree.nodes.length; i++) {
      const n = tree.nodes[i];
      if (n.sample < 0 && i !== tree.root && n.children.length > 0) expect(n.children.length).toBeGreaterThanOrEqual(2);
      if (i !== tree.root && n.parent >= 0) expect(n.day).toBeGreaterThanOrEqual(tree.nodes[n.parent].day);
    }
    // Branch substitutions along any path sum to the node's root distance.
    for (const t of tree.tips) {
      let sum = 0;
      for (let i = t; i !== tree.root; i = tree.nodes[i].parent) sum += tree.nodes[i].branchMuts;
      expect(sum + tree.nodes[tree.root].cumMuts).toBe(tree.nodes[t].cumMuts);
    }
  });
});
