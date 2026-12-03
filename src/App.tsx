import type { ReactNode } from 'react';
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react';
import { PRESETS } from './model/params';
import type { Simulation } from './model/simulation';
import { AntigenicMap, ClockPlot, TimeSeries, TreePlot, incidence } from './ui/charts';
import { Lab } from './ui/Lab';
import { sharedStore, useFigure, useStore, type SimStore } from './ui/store';

/** Seeds picked because the run persists for the full 12 years; other seeds can fade out (see the lab). */
const DRIFT = sharedStore(PRESETS.drift.params, 1);
const NO_ESCAPE = sharedStore(PRESETS.noEscape.params, 1);
const LASTING = sharedStore(PRESETS.lasting.params, 2);
if (import.meta.env.DEV) Object.assign(window, { __mp: { DRIFT, NO_ESCAPE, LASTING } });

function Figure({ store, caption, children }: { store: SimStore; caption: ReactNode; children: (sim: Simulation) => ReactNode }) {
  const { ref, inView } = useFigure<HTMLElement>(store);
  const sim = useStore(store, inView);
  return (
    <figure ref={ref} className="figure">
      {children(sim)}
      <figcaption>
        <span>{caption}</span>
        <button
          className="btn ghost small"
          onClick={() => {
            store.reset();
            store.play();
          }}
          disabled={!sim.done}
        >
          <ArrowCounterClockwiseIcon size={14} weight="bold" /> Replay
        </button>
      </figcaption>
    </figure>
  );
}

function Comparison() {
  const { ref, inView } = useFigure<HTMLElement>(DRIFT, NO_ESCAPE);
  const a = useStore(DRIFT, inView);
  const b = useStore(NO_ESCAPE, inView);
  return (
    <figure ref={ref} className="figure">
      <TimeSeries
        series={[
          { id: 'drift', label: 'With antigenic drift', color: 'var(--accent)', points: incidence(a) },
          { id: 'none', label: 'Drift switched off', color: 'var(--series-1)', points: incidence(b) },
        ]}
        xMax={12}
        yLabel="Weekly new infections per 1,000 hosts"
        height={220}
      />
      <figcaption>
        <span>
          Same population, same starting immunity, same random seed. Only the antigenic mutation rate differs.
          {b.extinct && ` Without drift the virus died out in year ${(b.day / 365).toFixed(1)}.`}
        </span>
      </figcaption>
    </figure>
  );
}

export default function App() {
  return (
    <>
      <a className="skip" href="#lab">
        Skip to the lab
      </a>
      <header className="nav">
        <a className="brand" href="#top">
          MutationPath
        </a>
        <nav aria-label="Sections">
          <a href="#trees">Trees</a>
          <a href="#clock">Clock</a>
          <a href="#escape">Escape</a>
          <a href="#lab">Lab</a>
          <a href="#model">Model</a>
        </nav>
      </header>

      <main id="top">
        <section className="hero">
          <div className="hero-copy">
            <h1>Why a flu family tree looks like a ladder</h1>
            <p className="lede">An interactive model of how immunity shapes virus evolution, and the family trees it leaves behind.</p>
            <div className="cta">
              <a className="btn primary" href="#lab">
                Open the lab
              </a>
              <a className="btn ghost" href="#trees">
                Read the explainer
              </a>
            </div>
          </div>
          <Figure store={DRIFT} caption="Live: twelve years of a flu-like virus in one million simulated people. The orange line is the lineage that survives.">
            {(sim) => <TreePlot sim={sim} height={360} />}
          </Figure>
        </section>

        <article className="prose">
          <section id="trees">
            <h2>Every tip is a sequenced infection</h2>
            <p>
              The model follows each of one million hosts day by day. When an infected host passes the virus on, the new
              infection records which infection it came from. So the simulation always knows the true chain of
              transmission, something real outbreaks never reveal.
            </p>
            <p>
              Surveillance only sees a sample. Here, about forty random infections a year are &ldquo;sequenced&rdquo;. Tracing those
              samples back through the transmission chain until their lineages meet gives the family tree above. Most
              lineages end quickly: the hosts recover and nobody they infected was ever sampled.
            </p>
          </section>

          <Figure store={DRIFT} caption="The same run: incidence on the same time axis as the tree.">
            {(sim) => <TimeSeries series={[{ id: 'inc', label: 'Weekly infections', color: 'var(--accent)', points: incidence(sim) }]} xMax={sim.endDay / 365} yLabel="Weekly new infections per 1,000 hosts" height={160} />}
          </Figure>

          <section id="clock">
            <h2>Mutations keep time</h2>
            <p>
              Alongside its antigenic shape, each virus carries a 987-letter genetic sequence, about the length of the
              influenza HA1 region. Neutral substitutions build up at 5.7 &times; 10⁻³ per site per year, the HA1 rate
              Fitch and colleagues measured for H3N2 in 1997.
            </p>
            <p>
              Plotting each sample&rsquo;s distance from the founding virus against its sampling date should give a straight line
              whose slope is that rate. This root-to-tip regression is a standard first check on real sequence data, and here
              you can compare its answer with the number the model was given. Expect it to be close but not exact: samples share
              ancestors, so their errors are correlated, which is why real analyses go on to fit the full tree.
            </p>
          </section>

          <Figure store={DRIFT} caption="Each dot is one sample. The slope of the line estimates the substitution rate.">
            {(sim) => <ClockPlot sim={sim} />}
          </Figure>

          <section id="escape">
            <h2>Without antigenic change, the virus runs out of hosts</h2>
            <p>
              Recovering from an infection leaves a host immune to that strain and partly immune to similar ones. A virus
              that cannot change soon finds that almost everyone it meets is already protected. Births add naive people,
              but at one per thirty years of life they arrive far too slowly to keep a virus with R₀ of 1.8 going.
            </p>
          </section>

          <Comparison />

          <section>
            <h2>Escape leaves a single trunk</h2>
            <p>
              With drift on, a new antigenic variant occasionally lands far enough from what most people remember to spread
              again. It replaces its predecessors, and soon every circulating virus descends from it. Repeat that every year or
              two and the tree takes the shape seen in real influenza A/H3N2: one long trunk with short side branches that die
              off.
            </p>
            <p>
              Two numbers show it. The time back to the common ancestor of all current infections keeps resetting instead of
              growing, and the antigenic map moves steadily away from the founding strain. The idea that immunity, transmission
              and tree shape belong to one process is the core of phylodynamics (Grenfell and colleagues, 2004).
            </p>
          </section>

          <div className="figure-pair">
            <Figure store={DRIFT} caption="Antigenic positions of sampled viruses, coloured by sampling year. The ring marks the founding strain.">
              {(sim) => <AntigenicMap sim={sim} height={280} />}
            </Figure>
            <Figure store={DRIFT} caption="Years back to the common ancestor of current infections.">
              {(sim) => (
                <TimeSeries
                  series={[{ id: 'tmrca', label: 'TMRCA', color: 'var(--accent)', points: sim.lineage.map((l) => ({ x: l.day / 365, y: l.tmrcaYears })) }]}
                  xMax={sim.endDay / 365}
                  yLabel="Time to common ancestor, years"
                  height={280}
                />
              )}
            </Figure>
          </div>

          <section>
            <h2>Lasting immunity looks different</h2>
            <p>
              Measles leaves lifelong immunity and does not escape it, so it depends on newborns. In this population of one
              million it repeatedly burns out its supply of susceptible people and fades away. Cases imported from elsewhere
              restart it, so the tree is a set of separate introductions instead of one trunk. Genotyping the N-450 region,
              which evolves at about 1.65 &times; 10⁻³ per site per year (Xu and colleagues, 2014), is how surveillance tells
              those introductions apart.
            </p>
          </section>

          <Figure store={LASTING} caption="Blue tips descend from imported cases. Twelve years, one million hosts, six imports a year.">
            {(sim) => (
              <>
                <TreePlot sim={sim} height={300} trunk={false} />
                <TimeSeries series={[{ id: 'inc', label: 'Weekly infections', color: 'var(--series-1)', points: incidence(sim) }]} xMax={sim.endDay / 365} yLabel="Weekly new infections per 1,000 hosts" height={140} />
              </>
            )}
          </Figure>
        </article>

        <section id="lab" className="lab-section">
          <h2>The lab</h2>
          <p className="lab-intro">
            Change any parameter, run it, and download the tree, sequences and time series. Every run is reproducible from its
            seed and settings.
          </p>
          <Lab />
        </section>

        <article id="model" className="prose model">
          <h2>What the model does, and what it leaves out</h2>
          <h3>How it works</h3>
          <ul>
            <li>
              Individual-based SIR in one well-mixed population, stepped one day at a time. Each infected host makes a Poisson
              number of contacts; each contact succeeds with a probability set by the target&rsquo;s immune memory.
            </li>
            <li>
              Viruses sit in a two-dimensional antigenic space. Infection risk rises linearly with the distance to the nearest
              strain a host remembers, reaching full susceptibility at the escape distance. This follows the structure of the
              model by Bedford, Rambaut and Pascual (2012), scaled down to run in a browser.
            </li>
            <li>
              After any infection a host is briefly protected against every strain. Without this, runs split into several
              co-circulating lineages, which is what Ferguson, Galvani and Bush (2003) found for models lacking short-term
              strain-transcending immunity.
            </li>
            <li>
              Hosts remember their six most recent infections. Births replace deaths one for one with naive hosts.
            </li>
            <li>
              Sequences evolve neutrally under a strict clock. Antigenic change and sequence change are independent, which real
              viruses are not. Mutations are added at each transmission, so two infections passed on by the same host get
              independent mutations for the time that host was infected; this slightly overstates diversity.
            </li>
          </ul>
          <h3>Known limits</h3>
          <ul>
            <li>
              One population of up to two million, not a connected world. Real influenza persists by circulating globally, so
              flu-like runs here sometimes fade out. Try a few seeds.
            </li>
            <li>The flu-like parameters were tuned to give a single trunk, not fitted to surveillance data. Attack rates come out higher than real seasonal flu.</li>
            <li>No age structure, vaccination, spatial spread or within-host evolution.</li>
          </ul>
          <h3>Sources</h3>
          <ol className="refs">
            <li>
              Grenfell BT, Pybus OG, Gog JR, Wood JLN, et al. Unifying the epidemiological and evolutionary dynamics of pathogens.{' '}
              <i>Science</i> 303:327-332 (2004). <a href="https://doi.org/10.1126/science.1090727">doi:10.1126/science.1090727</a>
            </li>
            <li>
              Volz EM, Koelle K, Bedford T. Viral phylodynamics. <i>PLoS Comput Biol</i> 9:e1002947 (2013).{' '}
              <a href="https://doi.org/10.1371/journal.pcbi.1002947">doi:10.1371/journal.pcbi.1002947</a>
            </li>
            <li>
              Bedford T, Rambaut A, Pascual M. Canalization of the evolutionary trajectory of the human influenza virus.{' '}
              <i>BMC Biol</i> 10:38 (2012). <a href="https://doi.org/10.1186/1741-7007-10-38">doi:10.1186/1741-7007-10-38</a>. Model code:{' '}
              <a href="https://github.com/trvrb/antigen">github.com/trvrb/antigen</a>
            </li>
            <li>
              Ferguson NM, Galvani AP, Bush RM. Ecological and immunological determinants of influenza evolution. <i>Nature</i>{' '}
              422:428-433 (2003). <a href="https://doi.org/10.1038/nature01509">doi:10.1038/nature01509</a>
            </li>
            <li>
              Smith DJ, Lapedes AS, de Jong JC, et al. Mapping the antigenic and genetic evolution of influenza virus.{' '}
              <i>Science</i> 305:371-376 (2004). <a href="https://doi.org/10.1126/science.1097211">doi:10.1126/science.1097211</a>
            </li>
            <li>
              Fitch WM, Bush RM, Bender CA, Cox NJ. Long term trends in the evolution of H(3) HA1 human influenza type A.{' '}
              <i>PNAS</i> 94:7712-7718 (1997). <a href="https://doi.org/10.1073/pnas.94.15.7712">doi:10.1073/pnas.94.15.7712</a>
            </li>
            <li>
              Xu S, Zhang Y, Rivailler P, et al. Evolutionary genetics of genotype H1 measles viruses in China from 1993 to 2012.{' '}
              <i>J Gen Virol</i> 95:1892-1899 (2014). <a href="https://doi.org/10.1099/vir.0.066746-0">doi:10.1099/vir.0.066746-0</a>
            </li>
          </ol>
        </article>
      </main>

      <footer className="footer">
        <span>MutationPath. MIT licence.</span>
        <span>Model and tests live in src/model.</span>
      </footer>
    </>
  );
}
