import { describe, expect, it } from 'vitest';
import { createSimulation } from './simulation';
import { PRESETS } from './params';
import { exportCsv, exportFasta, exportNewick } from './export';

describe('exports', () => {
  const sim = createSimulation({ ...PRESETS.drift.params, population: 100_000, years: 1, samplesPerYear: 30 }, 4);
  sim.runToEnd();

  it('FASTA has one full-length record per sample with matching labels to the Newick tree', () => {
    const fasta = exportFasta(sim);
    const records = fasta.trim().split('>').filter(Boolean);
    expect(records).toHaveLength(sim.samples.length);
    for (const r of records) {
      const [header, ...seq] = r.trim().split('\n');
      expect(seq.join('')).toMatch(new RegExp(`^[ACGT]{${sim.params.genomeLength}}$`));
      expect(exportNewick(sim)).toContain(header);
    }
  });

  it('Newick is balanced and terminated', () => {
    const nwk = exportNewick(sim);
    expect(nwk.endsWith(';')).toBe(true);
    expect((nwk.match(/\(/g) ?? []).length).toBe((nwk.match(/\)/g) ?? []).length);
  });

  it('CSV has a header plus one row per simulated day', () => {
    expect(exportCsv(sim).trim().split('\n')).toHaveLength(sim.series.length + 1);
  });
});
