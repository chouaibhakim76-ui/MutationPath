/**
 * Seeded pseudo-random numbers. Every stochastic step in the model draws from
 * one of these, so a (params, seed) pair always replays the same history.
 */
export interface Rng {
  /** Uniform in [0, 1). */
  next(): number;
  /** Uniform integer in [0, n). */
  int(n: number): number;
  normal(): number;
  poisson(mean: number): number;
  /** Gamma with the given mean and standard deviation. */
  gamma(mean: number, sd: number): number;
}

export function createRng(seed: number): Rng {
  // sfc32 seeded through splitmix32: small, fast, and well distributed.
  let s = seed >>> 0;
  const split = () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return (z ^ (z >>> 16)) >>> 0;
  };
  let a = split();
  let b = split();
  let c = split();
  let d = split();

  const next = () => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();

  let spare: number | null = null;
  const normal = () => {
    if (spare !== null) {
      const v = spare;
      spare = null;
      return v;
    }
    let u = 0;
    let v = 0;
    let r = 0;
    do {
      u = next() * 2 - 1;
      v = next() * 2 - 1;
      r = u * u + v * v;
    } while (r === 0 || r >= 1);
    const f = Math.sqrt((-2 * Math.log(r)) / r);
    spare = v * f;
    return u * f;
  };

  const poisson = (mean: number): number => {
    if (mean <= 0) return 0;
    if (mean < 30) {
      // Knuth: exact, fine for small means.
      const limit = Math.exp(-mean);
      let k = 0;
      let p = next();
      while (p > limit) {
        k++;
        p *= next();
      }
      return k;
    }
    // Normal approximation with continuity correction; error is negligible
    // at the means where it is used (hundreds of contacts per day).
    return Math.max(0, Math.round(mean + Math.sqrt(mean) * normal()));
  };

  const gammaShape = (shape: number): number => {
    // Marsaglia & Tsang (2000).
    if (shape < 1) return gammaShape(shape + 1) * Math.pow(next(), 1 / shape);
    const d3 = shape - 1 / 3;
    const c3 = 1 / Math.sqrt(9 * d3);
    for (;;) {
      let x = 0;
      let v = 0;
      do {
        x = normal();
        v = 1 + c3 * x;
      } while (v <= 0);
      v = v * v * v;
      const u = next();
      if (u < 1 - 0.0331 * x * x * x * x) return d3 * v;
      if (Math.log(u) < 0.5 * x * x + d3 * (1 - v + Math.log(v))) return d3 * v;
    }
  };

  return {
    next,
    int: (n) => Math.floor(next() * n),
    normal,
    poisson,
    gamma: (mean, sd) => {
      if (sd <= 0) return mean;
      const shape = (mean * mean) / (sd * sd);
      return gammaShape(shape) * ((sd * sd) / mean);
    },
  };
}
