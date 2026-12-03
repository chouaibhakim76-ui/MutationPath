/**
 * Model parameters. Units are given on each field; the model is an
 * individual-based SIR with antigenic drift in a 2-D antigenic space, after
 * the structure of Bedford, Rambaut & Pascual (2012), scaled down to run in a
 * browser (one well-mixed population instead of three linked ones).
 */
export interface Params {
  /** Number of hosts (constant; deaths are replaced by naive births). */
  population: number;
  /** Basic reproduction number in a fully naive population. */
  r0: number;
  /** Mean infectious period, days. */
  infectiousDays: number;
  /** Mean host lifespan, years. Sets the birth rate of naive hosts. */
  lifespanYears: number;
  /** Seasonal forcing amplitude on transmission, 0 = none. */
  seasonality: number;

  /** Antigenic mutations per infected host per day. 0 turns escape off. */
  antigenicMutationRate: number;
  /** Mean (and s.d.) size of one antigenic mutation, antigenic units. */
  antigenicStep: number;
  /**
   * Antigenic distance at which past immunity stops protecting at all.
   * Risk of infection rises linearly with distance to the nearest strain in
   * a host's immune memory (antigenic units; 1 unit ≈ a 2-fold HI titre drop).
   */
  escapeDistance: number;
  /** Protection against the identical strain, 0..1. */
  homologousImmunity: number;
  /**
   * Mean days of short-lived protection against every strain after recovery
   * (strain-transcending immunity, Ferguson, Galvani & Bush 2003). 0 = none.
   */
  crossProtectionDays: number;
  /** Mean days for a host to forget one past infection. 0 = never. */
  waningDays: number;

  /** Infections arriving from outside the population per year. */
  importsPerYear: number;
  /** Fraction of hosts that start with immunity to an older strain. */
  initialImmune: number;
  /** Antigenic distance of that older strain from the founding virus. */
  initialImmuneDistance: number;
  /** Infected hosts at day 0. */
  initialInfected: number;

  /** Length of the simulated sequence, nucleotides. */
  genomeLength: number;
  /** Neutral substitution rate, substitutions per site per year. */
  substitutionRate: number;
  /** Expected sequenced samples per year while the virus circulates. */
  samplesPerYear: number;
  /** Simulated time, years. */
  years: number;
}

export type PresetId = 'drift' | 'noEscape' | 'lasting';

export interface Preset {
  id: PresetId;
  name: string;
  resembles: string;
  summary: string;
  params: Params;
}

const base: Params = {
  population: 1_000_000,
  r0: 1.8,
  infectiousDays: 5,
  lifespanYears: 30,
  seasonality: 0,
  antigenicMutationRate: 0.002,
  antigenicStep: 0.4,
  escapeDistance: 8,
  homologousImmunity: 0.95,
  crossProtectionDays: 200,
  waningDays: 0,
  importsPerYear: 0,
  initialImmune: 0.6,
  initialImmuneDistance: 4,
  initialInfected: 500,
  // HA1-sized sequence at the H3N2 HA1 rate of Fitch et al. (1997).
  genomeLength: 987,
  substitutionRate: 5.7e-3,
  samplesPerYear: 40,
  years: 12,
};

export const PRESETS: Record<PresetId, Preset> = {
  drift: {
    id: 'drift',
    name: 'Antigenic drift',
    resembles: 'seasonal influenza A/H3N2',
    summary:
      'Each infection leaves immunity that only protects against similar strains, and new antigenic variants keep arising.',
    params: base,
  },
  noEscape: {
    id: 'noEscape',
    name: 'Drift switched off',
    resembles: 'the same virus with no antigenic mutation',
    summary:
      'Identical to the drift scenario except the virus can no longer change antigenically.',
    params: { ...base, antigenicMutationRate: 0 },
  },
  lasting: {
    id: 'lasting',
    name: 'Lasting immunity',
    resembles: 'measles',
    summary:
      'One infection protects for life against every strain. Only births replenish susceptibles; cases also arrive from outside.',
    params: {
      ...base,
      r0: 15,
      infectiousDays: 8,
      lifespanYears: 30,
      seasonality: 0.15,
      antigenicMutationRate: 0,
      homologousImmunity: 1,
      initialImmune: 0.9,
      initialImmuneDistance: 0,
      importsPerYear: 6,
      // N-450 genotyping window at the rate reported by Xu et al. (2014).
      genomeLength: 450,
      substitutionRate: 1.65e-3,
    },
  },
};

export const MEMORY_SLOTS = 6;
