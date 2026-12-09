# orbitkit

A 3D gravity sandbox in the browser. Build solar systems, throw planets around, and watch them orbit, slingshot and collide.

**Live:** https://orbitkit.ugabugabrain.com

## What it does

- **Real N-body gravity.** Every body pulls on every other body. Units are AU, solar masses and days, and the Solar System preset uses real J2000 orbital elements.
- **Build your own systems.** Place bodies with an automatic circular orbit, or drag to launch them along a live predicted path that marks where it would hit something.
- **Collisions merge.** Mass and momentum are conserved. Grow a planet past 0.08 M☉ and it ignites into a star; past 20 M☉ a star collapses into a black hole.
- **Readable at any scale.** Bodies are drawn larger than life (adjustable down to true scale), trails are drawn relative to the body you follow, and an inspector shows each body's orbit: period, eccentricity, inclination, and whether it's bound or escaping.
- **Save and share.** Autosave, named saves, JSON import/export, and share links that carry the whole system in the URL fragment, so nothing is uploaded anywhere.

## Controls

| Key | Action |
| --- | --- |
| Space | Play / pause |
| `.` | Step one frame (while paused) |
| `[` `]` | Slower / faster |
| `1` `2` `3` | Select / Place / Launch tool |
| Tab | Cycle body type |
| A | Toggle auto-orbit |
| R | Flip orbit direction |
| Shift + move | Lift a body off the build plane |
| F | Follow the selected body |
| Esc | Cancel tool / stop following / deselect |
| Del | Delete the selected body |
| T / L / H | Cycle trails / toggle labels / hide UI |
| K / Shift+K | Quicksave / quickload |
| ? | All shortcuts |

Mouse: click to select, double-click to follow, drag to rotate, right-drag to pan, scroll to zoom. In Place and Launch modes the left button belongs to the tool, and right-drag rotates the camera.

## How it works

- **Physics** (`src/sim`) is plain TypeScript over flat typed arrays, with no React or three.js involved:
  - Kick-drift-kick leapfrog integrator.
  - Adaptive step size from the tightest pair's dynamical time.
  - Softening scaled by body radius.
  - A per-frame budget: when there's too much work, the simulation slows down rather than the frame rate.
- **Rendering** (`src/render`) uses React Three Fiber:
  - All bodies drawn as one instanced mesh.
  - A floating origin at the followed body, which keeps float32 precision fine at every zoom level.
  - Every trail in a single draw call.
- **Prediction** integrates a massless test particle through a "ghost" of the system's future. The ghost is built a slice per frame, so starting a drag never stalls the page.
- **State:** the simulation lives outside React. Zustand holds only UI state.

## Development

Requires Node 22+ and [pnpm](https://pnpm.io).

```sh
pnpm install
pnpm dev         # http://localhost:5173
pnpm test        # physics, prediction and save-format tests
pnpm typecheck
pnpm lint
```

### Deploying

The site is a static build served by a Cloudflare Worker with static assets (`wrangler.jsonc`).

```sh
pnpm deploy
```

## License

[MIT](LICENSE)
