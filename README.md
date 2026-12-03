# MutationPath

An interactive explainer and lab for **phylodynamics**: how immunity and transmission shape a virus's family tree.

It runs an individual-based epidemic model with antigenic drift in the browser, samples "sequenced" infections, and draws the genealogy that connects them. With drift on, you get the ladder-shaped tree of seasonal influenza: one trunk, short side branches. Switch drift off and the same virus burns out. Give hosts lifelong immunity and the tree becomes a set of separate imported introductions, as with measles.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # model, tree and export tests (vitest)
npm run build    # type-check and production build
```

## What the model does

| Piece | Implementation |
|---|---|
| Hosts | One well-mixed population (default 1 million), stepped daily. Births replace deaths with naive hosts. |
| Transmission | Each infected host makes Poisson(β) contacts per day, optionally seasonally forced. A contact infects with probability set by the target's immune memory. |
| Immunity | Viruses sit in a 2-D antigenic space. Risk rises linearly with distance to the nearest remembered strain (Bedford, Rambaut & Pascual 2012). Hosts remember their 6 most recent infections. Recovery also gives short-lived protection against all strains (Ferguson, Galvani & Bush 2003). |
| Evolution | Antigenic mutations: gamma-sized steps in a random direction. Neutral substitutions: strict molecular clock on a simulated sequence. |
| Genealogy | Every transmission records its parent. Only parent links are kept, so lineages without sampled or living descendants are garbage-collected and the genealogy of the samples is exact. |
| Outputs | Time-scaled tree (Newick), sequences (FASTA), daily time series (CSV), settings + seed (JSON). Runs are reproducible from `(params, seed)`. |

Default clock rates come from published estimates: 5.7 × 10⁻³ substitutions/site/year for H3N2 HA1 (Fitch et al. 1997) and 1.65 × 10⁻³ for measles N-450 (Xu et al. 2014).

### Scenarios

| Scenario | Resembles | What you should see |
|---|---|---|
| Antigenic drift | seasonal influenza A/H3N2 | Recurrent epidemics, a single trunk, TMRCA that keeps resetting to about 1-3 years |
| Drift switched off | same virus, no antigenic mutation | One epidemic, then extinction within about a year |
| Lasting immunity | measles | Fade-outs and re-introductions; the tree is a set of separate import clusters |

### Limits (read before citing anything)

- One population of up to 2 million, not a connected world. Flu-like runs sometimes fade out because real influenza persists by circulating globally. 7 of 8 seeds lasted the full 12 years in testing.
- The flu-like parameters were **tuned** to produce a single trunk, not fitted to surveillance data. Attack rates (about 35-45% per year) are higher than real seasonal flu.
- Antigenic and sequence evolution are independent. No age structure, vaccination, spatial spread or within-host evolution.

## Code map

```
src/model/      simulation engine, tree building, exports, and their tests (no UI imports)
src/ui/         charts, the lab, and the store that drives runs frame by frame
src/App.tsx     the explainer article
```

## Sources

1. Grenfell BT et al. (2004) Unifying the epidemiological and evolutionary dynamics of pathogens. *Science* 303:327-332. doi:10.1126/science.1090727
2. Volz EM, Koelle K, Bedford T (2013) Viral phylodynamics. *PLoS Comput Biol* 9:e1002947. doi:10.1371/journal.pcbi.1002947
3. Bedford T, Rambaut A, Pascual M (2012) Canalization of the evolutionary trajectory of the human influenza virus. *BMC Biol* 10:38. doi:10.1186/1741-7007-10-38 (model code: github.com/trvrb/antigen)
4. Ferguson NM, Galvani AP, Bush RM (2003) Ecological and immunological determinants of influenza evolution. *Nature* 422:428-433. doi:10.1038/nature01509
5. Smith DJ et al. (2004) Mapping the antigenic and genetic evolution of influenza virus. *Science* 305:371-376. doi:10.1126/science.1097211
6. Fitch WM, Bush RM, Bender CA, Cox NJ (1997) Long term trends in the evolution of H(3) HA1 human influenza type A. *PNAS* 94:7712-7718. doi:10.1073/pnas.94.15.7712
7. Xu S et al. (2014) Evolutionary genetics of genotype H1 measles viruses in China from 1993 to 2012. *J Gen Virol* 95:1892-1899. doi:10.1099/vir.0.066746-0

## Licence

MIT
