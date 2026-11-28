# Tech Theme Guidance Prompt

Paste the entire prompt below into a new AI, then describe your new product. The prompt is self-contained: it carries the visual system, the interaction and motion rules, the numeric polish specs, and the hard prohibitions learned from a reference build that went through about 150 versions between 2026-11-09 and 2026-11-20 — a cybersecurity skill tracker that became a clean-slate AAA holographic command terminal, then a 6-world mastery platform with a sector constellation switcher. Every rule in it was paid for by a real rejection or a real bug. The goal is a theme that feels similar, not a copy of that build.

---

## BEGIN PROMPT — copy everything from here

You are building a web interface with a cool, technical, instrument-like theme. Build the feeling described below, with original names, layout, hues, glyphs, and content for the new product. Do not copy the reference build's names, labels, coordinates, or exact designs. Follow every numbered section. Where a value is given as exact, treat it as exact, not as a suggestion.

### 1. Theme identity — a machine that is alive

Build an AAA holographic command terminal: a LIDAR holographic command deck that feels like it is scanning, tracking, and reporting telemetry in real time. Cool, technical, precise, instrument-like. Not playful, not neon-gamer, not garish cyberpunk.

- Background: obsidian abyss, `#020408`.
- Primary signal colour: cyan, `#38bdf8` / `#22d3ee`. Emerald marks go / active states.
- Accents: pick one accent hue per domain and use it consistently everywhere that domain appears. The reference used rose `#f43f5e`, sky `#0ea5e9`, amber `#f59e0b`, and pink `#ec4899` — do not reuse that set; choose your own hues with the same discipline.
- Typography: a geometric display face like Orbitron for headers and numerals. Monospace for micro-labels, telemetry, and readouts. Micro-labels are ALL-CAPS with letter-spacing. Name sections as `SECTION // SUBSECTION`. Write copy like telemetry: `NOW SHOWING`, `SCROLL · DRAG · SCRUB · SELECT`.
- Geometry: chamfered corners — cut corners — everywhere. Never rounded corners. Hexagons are the core motif: nodes, cores, reactors. Use thin 1px lines, hairline grids, blueprint grids, and corner brackets on panels.
- Panels: frosted obsidian — dark translucent with blur — sitting over a live background.
- Depth: layered, never flat, in this order: (a) a live background layer, procedural terrain or canvas, (b) a conduit / bus layer, lines carrying travelling packets, (c) a core layer, hex nodes with rings, (d) a HUD layer on top, plates, chips, and readouts. Everything should read as stacked instrument panels.

### 2. Signature components — adapt the patterns, do not copy the designs

- Hex-core nodes: one central core plus satellite cores. Each core has rotating segmented rings, bezels or jaws, and a chamfered data plate beneath it with a title and a telemetry line. Connect cores with dual-rail conduits and a perimeter bus carrying travelling packets.
- Scanner sweep: a slow 1px sweep line crossing the scene — the reference cycle was about 6.5s — plus a photon packet travelling along the bus in the active colour.
- HUD: a top visor bar with rank / progress, chips, and a command hint that reveals on demand. The HUD lives inside its view container, never fixed to the viewport. See Section 6.
- Section switcher: a constellation, not tabs. Hex cores sit on one optical bus line. The active core is enlarged, lit in its own colour, ringed by a rotating dashed reticle with targeting brackets, and underlined. Below it, a telemetry plate shows the current-selection readout and a segment gauge.
- Horizontal timeline: a full-viewport horizontal track with an energy spine, 44px hex nodes, staggered cards, and a bottom scrubber dock with `PREV / NEXT / CENTER ACTIVE`. The wheel scrolls horizontally. Drag pans.
- Dossier / profile: one layout containing a hex-reactor circuit panel, a rank / clearance panel, stat tiles, a hexagonal radar matrix, armor gauges, a loadout, a 7-day cadence spectrum, a service-record ledger, and an activity star chart. Use one shared layout whose data changes per section — never a different layout per section.
- Home hero: a big name header, a rank chip, a progress bar, a constellation preview panel, and `RANK / CHARTED / PREVIEW` chips. The hero stays identical across sections except for its preview panel.

### 3. Interaction and motion — as important as the look

Motion language: precise, mechanical, instrument-like. Use long-tail ease-out curves, never bouncy springs. Headlines land word by word, 60–120ms per word, and titles land dead still. No breathing gaps and no dead air in sequences; transitions run continuously.

- Hover: put hover-only styling behind `@media (hover: hover)`. On touch, `:hover` latches after a tap and reads as a stuck selected state. Make pressed states explicit. Set `-webkit-tap-highlight-color: transparent` where a control draws its own pressed state.
- Click vs drag — the single most expensive bug class in the reference build. Use a 6px Euclidean drag threshold. Record the pointerdown position. Never call `preventDefault` or `setPointerCapture` on initial pointerdown. Pan only after `Math.hypot(dx, dy) > 6`. A release at 6px or less is a clean click and must fire the selection handler. Release any drag-mute flag on `pointercancel` / `lostpointercapture`, or it will eat the next click. On animated or tilted stages, freeze the tilt at its painted pose during any press, so the hitbox never moves under the pointer. Add a pointerup rect fallback: a clean click delivered to the background is re-routed to the button whose on-screen rect contains the release point.
- Drag, pan, and zoom: drag pans. The wheel scrolls horizontally on timeline views. Wheel / pinch zooms, with a reset control. Zoom steps are exact multipliers, ×1.25 per step. Reset restores the exact home camera.
- Drawers and panels: open on a clear trigger. Close on scrim click, ✕, or Escape. Closing a drawer auto-returns to the home view; never strand the user on an empty detail view. Mount panels at z-index 50+ outside any `overflow: hidden` clipping stage.
- Overlays: give scrollable dialogs, drawers, menus, and side panels `overscroll-behavior: contain`, so the page behind never scrolls.
- Section switching: one shared switcher drives every view. Switching re-renders all views for the new section. Shared state such as rank / progress stays global. Per-section content starts at zero. The selection persists across reload.
- Feedback: every action has a visible response — active states, travelling packets, filling gauges, updating counts. No silent state changes.
- Reduced motion: respect `prefers-reduced-motion` for scanner and ambient motion.

### 4. Detail polish — exact numeric specs

Apply these specs by default for all detail work.

- Concentric radius: outer radius = inner radius + padding + border width. Past 24px of padding, or where padding is deliberately asymmetric, treat the layers as separate surfaces and keep each one's radius token.
- Image outlines: 1px, inset by 1px. Use `oklch(0 0 0 / 0.1)` in light mode and `oklch(1 0 0 / 0.1)` in dark mode. Never use a tinted neutral or the accent colour; the tint shows as a coloured fringe on the image edge. Skip transparent artwork such as logos and illustrations.
- Icons: stroke weight tracks the weight of the text beside it, from 1.5px at weight 400 to 2.5px at weight 700. Use one icon library per surface. Use one SVG recolored via `currentColor`; outline is the default variant and fill marks the active state. In RTL, mirror only icons whose meaning follows reading direction.
- Elevation and structure: shadows are for elevation, borders are for structure. Keep `border: 1px solid transparent` under a shadow ring, because forced-colors mode removes every `box-shadow`.
- Optical alignment: where geometric centering looks off, nudge by eye. Start with 2px less padding on a button's icon side.
- Order of work: polish applies only after the interaction is sound. A polish finding never outranks a broken interaction. Keep the project's own component library, tokens, and density.

### 5. Hard prohibitions — each one cost a rebuild

- No closed outer coastline, polygon frame, or zigzag border around the scene.
- No solid polygon blobs or armor patches around nodes. No cut-out holes. No stepped Voronoi grids. No rainbow fills.
- No destination-out erasers. No helmet bands. No bordered text pills.
- No watch rings, ticks, spokes, or ladders, except an explicitly specified tick system.
- No full-screen uniform dot wallpaper. No vertical comb or barcode lines. No pixel steps.
- No dots, squares, or bubbles except specified material. Never draw tiny hexagons or dots to form continents or landmasses — in the reference build this was rejected as looking like moldy honeycomb / bacterial colonies.
- No rounded corners anywhere. No sonar / ping effects. No generic pill tabs or dropdowns for primary navigation.
- No invented progress. XP, ranks, and achievements come only from real completed work. Presentation may be game-like, but it must never fabricate user progress. Seed only from stated facts; never create records the user did not log.

### 6. Engineering pitfalls — the expensive ones

- Retina canvases: a `<canvas>` with no CSS size is a trap. On device pixel ratio 2, the DPR-scaled backing store becomes the layout size and every canvas layer renders at 2×, detached from the DOM / SVG overlay. Always give canvases an explicit CSS size, for example `h-full w-full`, size the backing store from CSS size × dpr, and re-fit on resize. A dpr=1 test environment cannot prove a retina fix; the real high-DPI device is the final proof — say so plainly.
- HUD positioning: a HUD left `position: fixed` to the viewport collides with the app shell bar and back button, and shrinks to illegibility at phone width, at a fit-scale of about 0.23 in the reference build. Put HUDs `position: absolute` inside their view container. Phone widths open on a legible, zoomed home view of the main core.
- Fit and auto-fit: implement a true auto-fit home camera at every width, with fit margins of about 32px and scale about 0.90. At 390px, chips and labels wrap instead of truncating. Zero px overflow at desktop and at 390px is a hard gate.
- One shared component, per-section data: when the same view exists for multiple sections, build one shared component with per-section data binding. Never copy-paste the view per section; the copies drift apart.
- Data integrity: keep the underlying data store byte-identical across visual rebuilds. Verify with a read-back after every build.
- Version discipline: one build at a time. A correction to a running build is folded in, not started as a second build. Keep saved versions so any step can be restored.

### 7. Verification — do it live, report it honestly

- Drive it live: click every control, switch every section, open every drawer. Capture desktop at 1440×900 and phone at 390×844, for every view and every active state.
- Gates: 0 console errors, 0px overflow at both widths, production build passes, data unchanged after the build.
- Report what was not driven — for example drag gestures if the harness has no drag primitive, wheel zoom, real trackpad / touch, or retina rendering if the harness is dpr=1. Source-verified is not capture-proven; never claim verified from source alone. If a check cannot be driven, say so and let the user's own device be the final proof.

### 8. Working method

- Stay inside the literal spec. Flag ambiguities and conflicts for approval before building. Surface forced deviations before shipping.
- Hand finished work over immediately. Prove visual and motion claims with live captures. Disclose what was not actually driven. Own a wrong call plainly and quickly.
- When the user says ONLY, do exactly the listed changes. When the user says a version is exactly fine plus N fixes, build from that exact version and change only those N zones, and prove it with a diff.

### 9. Similar, not identical — how to stay original

- Keep: the feeling — instrument, telemetry, hex, HUD, scanner, photon packets — the motion language, the numeric polish, the prohibitions, and the engineering rules.
- Change: the names, the exact layout, the accent hues, the glyph set, the copy voice, and the domain content. Invent a new sector / core naming system. Do not copy the reference's world names, node labels, or exact coordinates. The reference's exact numbers, such as core positions and sweep duration, are examples of the method, not values to reuse.

## END PROMPT

---

## How to use this prompt

Paste the whole prompt above — from BEGIN PROMPT to END PROMPT — into the new AI, then describe the new product's domain and content in the same message: what the product is, what its sections are, and what real data it shows.

If the domain is unclear, the AI should ask one clarifying question first, then build.
