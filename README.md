# PAYDRIK: CITY RUN

A mobile-first open-city driving sandbox built with Three.js. This is an original game prototype inspired by arcade open-world driving games. It does not use Payback 3's code, branding, maps, models, audio, or other proprietary assets.

## Play

The game is a browser app. No build step is required.

### Publish with GitHub Pages

For the first deployment, enable Pages once in the repository settings:

1. Open **Settings → Pages**.
2. Under **Build and deployment → Source**, select **GitHub Actions**.
3. Return to **Actions → Deploy PAYDRIK to GitHub Pages** and rerun the latest workflow.

The `configure-pages` step returns **404** when the repository has no Pages site configured yet. This is a repository setting, not a JavaScript error. The workflow cannot create that first Pages site with the default `GITHUB_TOKEN`.

### Run locally

Run a static server from the project folder:
- Windows: `py -m http.server 8000`
- macOS/Linux: `python3 -m http.server 8000`

Open `http://localhost:8000` in a modern browser.

Three.js is loaded from jsDelivr, so the first launch needs an internet connection.

## Controls

| Action | Keyboard | Touch |
|---|---|---|
| Accelerate | W / ↑ | GAS |
| Brake / reverse | S / ↓ | ТОРМОЗ |
| Steer | A,D / ←,→ | ‹ / › |
| Handbrake | Space | — |
| Horn | H | HORN |
| Repair / reset car | R | Pause menu |
| Pause | Esc / P | Pause button |
| Toggle day/night | T | Top button |
| Toggle rain | Y | Top button |

## Prototype features

- Procedural city blocks, roads, sidewalks, buildings, trees and street lamps.
- Third-person arcade vehicle handling with speed-sensitive steering, rolling resistance, lateral grip and reduced traction on wet roads.
- AI traffic cars moving around the city.
- Pedestrians who notice fast-approaching cars and react to the horn by fleeing.
- Rain streaks, wet asphalt material, puddles, day/night lighting and fog.
- A spring-damper suspension model with independent wheel travel, chassis pitch and body roll.
- Mass-dependent two-vehicle collision impulses, speed-sensitive steering, aerodynamic drag and rain-reduced tyre grip.
- Progressive five-cell crush zones at the front, rear and sides of each car.
- Deforming body panels, bent hood/trunk alignment, damaged headlights and detachable bumpers after severe impacts.
- Mobile touch controls, adaptive resolution and a compact minimap.

## Technical notes

- Three.js 0.175.0 / WebGL.
- No downloaded 3D asset packs; the prototype builds its scene from procedural geometry.
- Vehicle simulation is split into `src/vehicle-physics.js` and `src/damage-system.js`. The implementation is newly written for PAYDRIK and uses high-level ideas studied in Nordspur Max, including speed-sensitive steering, wet grip, spring-damper suspension, mass-dependent impacts and progressive crush zones. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for attribution.
- The renderer automatically lowers pixel ratio on touch devices. Use the graphics button to switch between LOW, HIGH and AUTO.

## Roadmap

1. Improve collision deformation so doors, glass, wheels and suspension arms can fail independently.
2. Add more districts, interiors, garages and missions.
3. Give pedestrians schedules, crossing behaviour, fear memory and traffic awareness.
4. Add higher-quality wet-surface reflections, headlight beams, rain accumulation and puddle ripples.
5. Add vehicle selection, tuning, save data and installable PWA support.

## Credits

Vehicle physics research: **Cryptopiy • https://www.youtube.com/@cryptopiy_**. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

The project source code is released under the MIT License. Third-party dependencies and services remain under their own licenses and terms.
