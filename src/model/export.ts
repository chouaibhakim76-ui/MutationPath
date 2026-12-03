import type { Simulation } from './simulation';
import { buildSampleTree, sampleSequence, toNewick } from './tree';

/** Tip label shared by the Newick and FASTA exports: s<index>|<decimal year>. */
export const tipLabel = (sim: Simulation, i: number) => {
  const s = sim.samples[i];
  return `s${i + 1}|${(s.day / 365).toFixed(3)}${s.imported ? '|import' : ''}`;
};

export function exportNewick(sim: Simulation): string {
  return toNewick(buildSampleTree(sim.samples), (i) => tipLabel(sim, i));
}

export function exportFasta(sim: Simulation): string {
  return sim.samples
    .map((s, i) => `>${tipLabel(sim, i)}\n${sampleSequence(sim.rootGenome, s).replace(/(.{70})/g, '$1\n').trimEnd()}`)
    .join('\n')
    .concat('\n');
}

export function exportCsv(sim: Simulation): string {
  const lines = ['day,infected,new_infections,naive_fraction,tmrca_years,diversity_per_site,antigenic_distance'];
  const byDay = new Map(sim.lineage.map((l) => [l.day, l]));
  for (const s of sim.series) {
    const l = byDay.get(s.day);
    lines.push(
      [s.day, s.infected, s.newInfections, s.naive.toFixed(5), l?.tmrcaYears.toFixed(4) ?? '', l?.diversity.toExponential(4) ?? '', l?.antigenicDistance.toFixed(4) ?? ''].join(','),
    );
  }
  return lines.join('\n') + '\n';
}

/** Parameters and seed, enough to replay the run exactly. */
export function exportRunJson(sim: Simulation): string {
  return JSON.stringify({ model: 'mutationpath/1', seed: sim.seed, params: sim.params }, null, 2);
}
