import { describe, expect, it } from 'vitest';
import { createSimulation } from './simulation';
import { PRESETS, type Params } from './params';

const small = (over: Partial<Params> = {}): Params => ({
  ...PRESETS.drift.params,
  population: 20_000,
  years: 2,
  ...over,
});

describe('createSimulation', () => {
  it('is reproducible: the same seed gives the same history', () => {
    const a = createSimulation(small(), 42);
    const b = createSimulation(small(), 42);
    a.runToEnd();
    b.runToEnd();
    expect(a.series).toEqual(b.series);
    expect(a.samples.map((s) => s.day)).toEqual(b.samples.map((s) => s.day));
  });

  it('without antigenic mutation the virus never moves in antigenic space', () => {
    const sim = createSimulation(small({ antigenicMutationRate: 0, years: 1 }), 3);
    sim.runToEnd();
    expect(sim.samples.length).toBeGreaterThan(0);
    for (const s of sim.samples) expect(sim.phenotypeOf(s.virus)).toEqual([0, 0]);
    expect(sim.lineage.every((l) => l.antigenicDistance === 0)).toBe(true);
  });

  it('with antigenic mutation the circulating virus drifts away from the founder', () => {
    const sim = createSimulation(PRESETS.drift.params, 3);
    sim.step(3 * 365);
    expect(sim.lineage[sim.lineage.length - 1].antigenicDistance).toBeGreaterThan(2);
  });

  it('substitutions accumulate at the configured clock rate', () => {
    // Endemic setup (no lasting immunity) so sampling continues for both years.
    const p = small({ population: 20_000, r0: 1.5, homologousImmunity: 0, crossProtectionDays: 0, initialImmune: 0, initialInfected: 200, years: 2, substitutionRate: 5e-3, genomeLength: 1000, samplesPerYear: 60 });
    const sim = createSimulation(p, 11);
    sim.runToEnd();
    const late = sim.samples.filter((s) => s.day > 100);
    expect(late.length).toBeGreaterThan(20);
    // Root-to-tip substitutions per day, averaged over samples.
    const perDay =
      late.reduce((a, s) => a + (s.virus.cumMuts + s.muts.length) / s.day, 0) / late.length;
    const expected = (p.substitutionRate * p.genomeLength) / 365;
    expect(perDay).toBeGreaterThan(expected * 0.8);
    expect(perDay).toBeLessThan(expected * 1.2);
  });

  it('complete lifelong immunity means nobody is infected twice', () => {
    const p = small({
      population: 20_000,
      r0: 3,
      antigenicMutationRate: 0,
      homologousImmunity: 1,
      initialImmune: 0,
      lifespanYears: 1e9,
      importsPerYear: 0,
      years: 1,
    });
    const sim = createSimulation(p, 5);
    sim.runToEnd();
    const total = sim.series.reduce((a, s) => a + s.newInfections, 0) + p.initialInfected;
    expect(total).toBeGreaterThan(p.population * 0.5);
    expect(total).toBeLessThanOrEqual(p.population);
  });

  it('different seeds give different histories', () => {
    const a = createSimulation(small(), 1);
    const b = createSimulation(small(), 2);
    a.runToEnd();
    b.runToEnd();
    expect(a.series.map((p) => p.infected)).not.toEqual(b.series.map((p) => p.infected));
  });
});

describe('finished runs', () => {
  it('still report how many hosts were infected on the last day', () => {
    const sim = createSimulation({ ...PRESETS.drift.params, population: 50_000, years: 0.2 }, 9);
    sim.step(30);
    const before = sim.infected;
    sim.runToEnd();
    expect(sim.done).toBe(true);
    expect(sim.infected).toBe(sim.series[sim.series.length - 1].infected);
    expect(before).toBeGreaterThan(0);
  });
});

describe('immune memory', () => {
  it('forgets a past infection after waningDays on average', () => {
    // Everyone starts with one memory and nobody dies. A single infection that
    // never recovers and almost never transmits keeps the run from ending.
    const p = small({ population: 20_000, initialImmune: 1, initialImmuneDistance: 0, homologousImmunity: 1, r0: 1e-6, infectiousDays: 1e9, initialInfected: 1, lifespanYears: 1e9, waningDays: 100, years: 1 });
    const sim = createSimulation(p, 2);
    sim.step(101);
    // Exponential forgetting: P(forgotten by day 100) = 1 - e^-1 ≈ 0.632.
    expect(sim.series[100].naive).toBeGreaterThan(0.6);
    expect(sim.series[100].naive).toBeLessThan(0.66);
  });
});

describe('sampling', () => {
  it('spreads the sample budget over the whole run instead of stopping early', () => {
    // Endemic without lasting immunity, so the virus circulates for all 25 years.
    const p = small({ population: 5_000, r0: 1.5, homologousImmunity: 0, crossProtectionDays: 0, initialImmune: 0, initialInfected: 200, samplesPerYear: 60, years: 25 });
    const sim = createSimulation(p, 4);
    sim.runToEnd();
    expect(sim.extinct).toBe(false);
    expect(sim.samples.length).toBeLessThanOrEqual(800);
    expect(sim.samples[sim.samples.length - 1].day).toBeGreaterThan(24 * 365);
  });
});

describe('infectious period', () => {
  it('a host transmits for infectiousDays days on average', () => {
    // With no immunity at all and a tiny population of contacts, count days each infection stays in the list:
    // mean prevalence / mean incidence = mean infectious period (Little's law) in the steady state.
    const p = small({ population: 20_000, r0: 2, infectiousDays: 5, homologousImmunity: 0, crossProtectionDays: 0, initialImmune: 0, initialInfected: 2000, lifespanYears: 1e9, years: 1 });
    const sim = createSimulation(p, 6);
    sim.runToEnd();
    const late = sim.series.slice(120);
    const prevalence = late.reduce((a, s) => a + s.infected, 0) / late.length;
    const incidence = late.reduce((a, s) => a + s.newInfections, 0) / late.length;
    expect(prevalence / incidence).toBeGreaterThan(4.8);
    expect(prevalence / incidence).toBeLessThan(5.2);
  });
});
