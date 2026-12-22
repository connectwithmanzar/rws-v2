# RWS Phase 2 handoff (Origami Play)

What this folder is: everything Grok Build needs to implement prototype C on build/v2 of connectwithmanzar/rws-v2. The prompt is /workspace/rws-phase2/GROK-BUILD-PHASE2.md.

Where each file goes in the repo (the prompt expects these under docs/phase2/ on branch handoff/phase2-design):
| File here | Repo path |
|---|---|
| DESIGN-v2.md | docs/phase2/DESIGN-v2.md, then moved to docs/DESIGN-v2.md by Grok Build |
| tokens.css | docs/phase2/tokens.css, then copied to src/styles/tokens.css |
| character/character.svg | docs/phase2/character/character.svg, then src/components/marketing/character/character.svg |
| character/prototype-app.js | docs/phase2/character/prototype-app.js (reference) |
| prototype-c/* | docs/phase2/prototype-c/ (reference) |
| shots/*.png | docs/phase2/shots/ |
| palettes.py | docs/phase2/palettes.py |
| rive-source/ (scene.rml, rive.yaml) | docs/phase2/rive-source/ (Rive CLI project for the .riv) |
| GROK-BUILD-PHASE2.md | the prompt itself (paste into Grok Build) |
| character.riv (Rive is "later", not included) | docs/phase2/character.riv, then public/character.riv |

Transfer: Manzar uploads rws-phase2-handoff.zip to Grok Build with the prompt (decided 15 Dec 2026). Logo animation A (dot drop) is confirmed.
Fallback: rws-phase2-handoff.zip in this folder, which Manzar can upload to Grok Build directly. The prompt's step 0 then needs one line changed: "assets are in the attached zip".

Scope note (15 Dec 2026): referral programmes are internal only. Nothing here shows them publicly, and the prompt tells Grok Build to remove the public referral pages, links and sitemap entries while keeping all referral data.
Character: launch with the SVG; Rive is later (rive-source/ kept for when a Rive login is available).

Logo (added 15 Dec 2026): Manzar picked T24-a, the "bullet r" (ink #1E2340 r, vermillion #E4572E dot upper left). The final files are in `logo/`: mark, horizontal and stacked lockups (Sora 700, outlined) in colour, mono-ink, reversed-on-ink and canvas versions, favicon.svg, favicon.ico (16/32/48), apple-touch-icon 180, icon-192, icon-512 and icon-512-maskable, og-image 1200x630, and LOGO-USAGE.md. `logo/anim/` has three animation options (A dot drop, recommended; B draw on; C nod) plus a looping loader, as standalone SVGs, with Astro and React snippets in `logo/anim/snippets/` and GIF previews in `logo/anim/previews/`. In the repo these go to `docs/phase2/logo/`. GROK-BUILD-PHASE2.md has a "Logo" section telling Grok Build how to use them.
