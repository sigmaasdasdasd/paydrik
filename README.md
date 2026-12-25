# PAYDRIK: CITY RUN

A mobile-first open-city driving sandbox built with Three.js. This is an original game prototype inspired by arcade open-world driving games. It does not use Payback 3's code, branding, maps, models, audio, or other proprietary assets.

## Play

The game is a browser app. No build step is required.

1. Open this repository with GitHub Pages enabled, or download the repository.
2. For local testing, run a small static server from the project folder:
   - Windows: `py -m http.server 8000`
   - macOS/Linux: `python3 -m http.server 8000`
3. Open `http://localhost:8000` in a modern browser.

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
- Vertex-based dents on the car body after collisions.
- Mobile touch controls, adaptive resolution and a compact minimap.

## Technical notes

- Three.js 0.175.0 / WebGL.
- No downloaded 3D asset packs; the prototype builds its scene from procedural geometry.
- The handling and damage systems are original lightweight implementations for this browser prototype. The driving model takes high-level inspiration from the speed-sensitive steering and wet-grip approach visible in the Nordspur Max source, but does not copy or port its proprietary implementation.
- The renderer automatically lowers pixel ratio on touch devices. Use the graphics button to switch between LOW, HIGH and AUTO.

## Roadmap

1. Better vehicle suspension, tire grip, collision response and destructible parts.
2. More varied districts, interiors, garages and missions.
3. More detailed pedestrian schedules, crosswalk behaviour and traffic signals.
4. Improved wet-surface reflections, headlight lighting and rain accumulation.
5. Vehicle selection, tuning, save data and installable PWA support.

## License

The project source code is released under the MIT License. Third-party dependencies and services remain under their own licenses and terms.
