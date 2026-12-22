# Three worlds, one Sun

A film of the solar system being rebuilt, drawn at true scale. Mercury is taken apart into a swarm around the Sun, then Venus and Mars become worlds you could walk on.

- `/` is the simulation
- `/science` explains the model, the numbers and the sources

## Run it

```sh
npm install
npm run dev
```

Needs Node 20.19 or newer.

## Deploy to Vercel

Import the repository in Vercel and press Deploy. `vercel.json` holds the settings, and no environment variables are needed. Link previews use your production domain; set `SITE_URL` (for example `https://example.com`) to override it.

## Where things are

| Path                           | What it holds                                                |
| ------------------------------ | ------------------------------------------------------------ |
| `index.html`, `src/sim/`       | The film                                                     |
| `src/sim/story.js`             | Chapters, captions, camera shots and timing                  |
| `src/sim/orbits.js`            | Real orbits for six planets                                  |
| `src/sim/shaders.js`           | How the planets are painted                                  |
| `src/sim/main.js`              | Scene, camera, controls                                      |
| `science.html`, `src/science/` | The science page and its charts                              |
| `src/data/`                    | Model output, read by both pages                             |
| `model/`                       | The Python model, and the script that builds the planet maps |

Link to any year of the film with `/#year-53`.

## Change the model

```sh
pip install -r model/requirements.txt
python model/heat_model.py
```

This rewrites `src/data/`, so the film's readings and the science charts update on the next build. The written numbers in `science.html` and the captions and dates in `story.js` are typed by hand, so check them afterwards.

## Credits

- Mercury's part follows [Mercurial Dyson](https://github.com/RokoMijic/MercurialDyson) by Roko Mijic.
- Venus heights: Magellan, NASA/USGS. Mars heights: MOLA, NASA. Both were resized, and gaps in the Venus data (about 3% of the surface) were filled in smoothly.
- Mars and Mercury colour maps: [Solar System Scope](https://www.solarsystemscope.com/textures/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), recompressed.
- Earth: NASA Blue Marble.
- Typeface: Familjen Grotesk, SIL Open Font License. 3D: three.js, MIT.
