# Operation Battle Island

An original browser 3D battle royale prototype: you against 24 AI bots on a procedural island.
Drop from the sky barge, loot, fight, build and outlast the storm. All art, audio and names are original.

    npm install
    npm run dev        # open the printed localhost URL in a desktop browser
    npm test           # build + automated browser test (simulated gamepad)

## Controls
| Action | Keyboard + mouse | Controller (Xbox / PlayStation) |
|---|---|---|
| Move / look | WASD / mouse | Left stick / right stick |
| Sprint | Shift | L3 (stick click) |
| Jump · open glider · drop from barge | Space | A / ✕ |
| Crouch / slide (while sprinting) | Ctrl or C | B / ○ (or R3) |
| Aim / fire | Right / left mouse | LT / RT (L2 / R2) |
| Reload · interact | R · E | X / □ (interacts when near loot, else reloads) |
| Previous / next slot | Z / T, mouse wheel, 1–6 | LB / RB (L1 / R1) |
| Build mode | Q | Y / △ |
| Wall · floor · ramp · roof | F · V · B · N (or F1–F4) | D-pad ↑ ← → ↓ |
| Place piece · rotate · material | Fire · Z · T | RT · LB · RB |
| Edit piece (cycle with fire, reset with T/RB) | G | View / Create |
| Heal · drop item | H · X | D-pad ↑ · D-pad ↓ |
| Pause | Esc / P | Menu / Options |

See PROJECT_ROADMAP.md for architecture and DEVLOG.md for status and known limitations.

## Deploy to Cloudflare Pages
The game is a static site (HTML, JS, CSS) with no server, so it runs on Cloudflare Pages as is.

**Dashboard (Git integration):** Workers & Pages → Create → Pages → Connect to Git → pick this repository, then:
- Production branch: the branch you want to publish
- Framework preset: Vite
- Build command: `npm run build`
- Build output directory: `dist`
- Root directory: `battle-island`

**Command line:** `npm run build && npx wrangler pages deploy dist` (from this folder; uses `wrangler.toml`).

Served from its own https domain, the page allows pointer lock and the Gamepad API, so mouse capture
and controllers work there (unlike inside the claude.ai viewer).
