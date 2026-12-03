<div align="center">

# MutationPath

**Why does a flu family tree look like a ladder?**<br>
An interactive model of how immunity shapes virus evolution, and the family trees it leaves behind.

[**Open the live site**](https://mutation-path.vercel.app/) · [Mirror on Netlify](https://mutationpath.netlify.app/)

[![CI](https://github.com/chouaibhakim76-ui/MutationPath/actions/workflows/ci.yml/badge.svg)](https://github.com/chouaibhakim76-ui/MutationPath/actions/workflows/ci.yml)
![License: MIT](https://img.shields.io/badge/license-MIT-blue)

<img src="docs/screenshots/hero.png" alt="MutationPath hero: a live, ladder-shaped family tree of a flu-like virus over twelve years, with the surviving lineage in orange" width="900">

</div>

---

MutationPath simulates a virus spreading through **one million people**, day by day, in your browser. Each infection remembers which infection caused it, and about forty infections a year are "sequenced". Tracing those samples back to their common ancestors gives a family tree, and the shape of that tree is caused by immunity.

Nothing on the page is drawn by hand. Every tree, curve and number comes out of the running model, and every run can be replayed exactly from its seed.

## What the model shows

### 1. Escape from immunity leaves a single trunk

With antigenic drift on, a new variant now and then lands far enough from what people remember to spread again. It replaces its predecessors, so all later viruses descend from it. Repeat that every year or two and you get the ladder seen in real influenza A/H3N2: one long trunk (orange) and short side branches that die off.

<img src="docs/screenshots/antigenic-map-tmrca.png" alt="Left: antigenic map where sampled viruses move steadily away from the founding strain. Right: time to the most recent common ancestor rises one year per year and then collapses at each selective sweep." width="900">

*Left: the virus walks steadily away from its founding strain in antigenic space. Right: the time back to the common ancestor of all current infections rises by a year per year, then collapses each time a new variant takes over. That sawtooth is the signature of repeated selective sweeps.*

### 2. Without antigenic change, the virus burns out

Same population, same starting immunity, same random seed. The only difference is the antigenic mutation rate.

<img src="docs/screenshots/drift-vs-no-drift.png" alt="Weekly infections: with drift, epidemics recur every year for twelve years; with drift switched off, there is one epidemic and the virus dies out within a year." width="900">

### 3. Mutations keep time

Each virus carries a 987-letter sequence, about the length of influenza's HA1 region, mutating at 5.7 × 10⁻³ substitutions per site per year (Fitch et al. 1997). Plotting each sample's distance from the founder against its date should give a straight line whose slope is that rate.

<img src="docs/screenshots/clock.png" alt="Root-to-tip regression: substitutions from the founding virus rise linearly with sampling year. Rate put in 5.70e-3, rate recovered 6.30e-3, R squared 0.98." width="900">

The estimate is close but not exact. Samples share ancestors, so their errors are correlated, which is why real analyses go on to fit the full tree. The page says so rather than hiding it.

### 4. Lasting immunity looks completely different

Measles leaves lifelong immunity and never escapes it, so it depends on newborns. In a population of one million it keeps burning out and being reintroduced from outside. The tree becomes a set of separate introductions (blue), not a trunk.

<img src="docs/screenshots/measles-imports.png" alt="Measles-like scenario: the tree is made of separate clusters descending from imported cases, each matching one outbreak in the incidence curve below." width="900">

## The lab

Change any parameter, run it, and download the results: the tree (**Newick**), the sequences (**FASTA**), the daily time series (**CSV**) and the exact settings (**JSON**) to reproduce the run.

<img src="docs/screenshots/lab-dark.png" alt="The lab in dark mode: grouped parameter sliders on the left, live statistics, the family tree and weekly incidence on the right." width="900">

<details>
<summary>It also works on a phone</summary>
<br>
<img src="docs/screenshots/mobile.png" alt="MutationPath on a 390-pixel-wide phone screen" width="300">
</details>

## How it works

| Piece | Implementation |
|---|---|
| Hosts | One well-mixed population (default 1 million), stepped daily. Births replace deaths with people who have no immunity. |
| Transmission | Each infected host makes a Poisson number of contacts per day (optionally seasonal). A contact infects with a probability set by the target's immune memory. |
| Immunity | Viruses sit in a 2-D antigenic space. Infection risk rises with distance to the nearest strain a host remembers, after Bedford, Rambaut & Pascual (2012). Hosts remember their 6 most recent infections, and recovery gives short-lived protection against every strain (Ferguson, Galvani & Bush 2003). |
| Evolution | Antigenic mutations are gamma-sized steps in a random direction. Neutral substitutions follow a strict molecular clock. |
| Family tree | Every transmission stores a link to its parent and nothing else. Lineages that leave no sampled or living descendants are garbage-collected, so the tree of the samples is exact. |
| Playback | The model runs one day per call inside a 12 ms frame budget, and charts redraw at most 10 times a second and only when near the screen. The page stays responsive even on a 4× slower CPU. |

### Scenarios

| Scenario | Resembles | What you should see |
|---|---|---|
| Antigenic drift | seasonal influenza A/H3N2 | Yearly epidemics, one trunk, time to common ancestor resetting to about 1 to 3 years |
| Drift switched off | the same virus with no antigenic change | One epidemic, then extinction within about a year |
| Lasting immunity | measles | Fade-outs and reintroductions; the tree is separate import clusters |

## How much to trust it

**What is checked.** 20 automated tests cover reproducibility, the molecular clock rate, immunity, waning, sampling, the infectious period, tree structure and exports. CI runs them on every push. An independent code review found 5 bugs, all fixed with a test each. Every rate and citation was checked against the paper's abstract or Crossref.

**What it is not.** A teaching model, not a forecasting tool:

- One population of up to two million, not a connected world. Real influenza persists by circulating globally, so about 1 flu-like run in 8 fades out early here.
- The flu-like parameters were **tuned** to give a single trunk, not fitted to surveillance data. Attack rates (about 35 to 45% a year) are higher than real seasonal flu.
- Antigenic change and sequence change are independent. Two infections passed on by the same host get independent mutations for that host's infection, which slightly overstates diversity.
- No age structure, vaccination, spatial spread or within-host evolution.

## Run it locally

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # vitest
npm run build    # type-check and production build
```

```
src/model/      simulation, tree building, exports and their tests (no UI code)
src/ui/         charts, the lab, and the store that plays runs frame by frame
src/App.tsx     the explainer article
```

Built with React 19, TypeScript and Vite. Charts are hand-written SVG with no charting library.

## Sources

1. Grenfell BT et al. (2004) Unifying the epidemiological and evolutionary dynamics of pathogens. *Science* 303:327-332. [doi:10.1126/science.1090727](https://doi.org/10.1126/science.1090727)
2. Volz EM, Koelle K, Bedford T (2013) Viral phylodynamics. *PLoS Comput Biol* 9:e1002947. [doi:10.1371/journal.pcbi.1002947](https://doi.org/10.1371/journal.pcbi.1002947)
3. Bedford T, Rambaut A, Pascual M (2012) Canalization of the evolutionary trajectory of the human influenza virus. *BMC Biol* 10:38. [doi:10.1186/1741-7007-10-38](https://doi.org/10.1186/1741-7007-10-38) · model code: [trvrb/antigen](https://github.com/trvrb/antigen)
4. Ferguson NM, Galvani AP, Bush RM (2003) Ecological and immunological determinants of influenza evolution. *Nature* 422:428-433. [doi:10.1038/nature01509](https://doi.org/10.1038/nature01509)
5. Smith DJ et al. (2004) Mapping the antigenic and genetic evolution of influenza virus. *Science* 305:371-376. [doi:10.1126/science.1097211](https://doi.org/10.1126/science.1097211)
6. Fitch WM, Bush RM, Bender CA, Cox NJ (1997) Long term trends in the evolution of H(3) HA1 human influenza type A. *PNAS* 94:7712-7718. [doi:10.1073/pnas.94.15.7712](https://doi.org/10.1073/pnas.94.15.7712)
7. Xu S et al. (2014) Evolutionary genetics of genotype H1 measles viruses in China from 1993 to 2012. *J Gen Virol* 95:1892-1899. [doi:10.1099/vir.0.066746-0](https://doi.org/10.1099/vir.0.066746-0)

## Licence

[MIT](LICENSE)
