# Remote Work Syndicate logo: usage

The mark is T24-a, chosen by Manzar on 15 Dec 2026: a lowercase **r** in ink with a vermillion **dot** at its upper left, like the bullet in front of a list item. The r is the initial of Remote; the dot is one item on the short list.

## Files

| File | Use |
|---|---|
| `rws-mark.svg` (= `rws-mark-colour.svg`) | Mark alone, ink r + vermillion dot, transparent background |
| `rws-lockup-horizontal.svg` | Default lockup: mark + "Remote Work Syndicate" in Sora 700, for headers |
| `rws-lockup-stacked.svg` | Stacked lockup, for square or narrow spaces |
| `*-mono-ink.svg` | One colour, all ink (single-colour print, stamps) |
| `*-reversed.svg` | Canvas r and wordmark, vermillion dot, on an ink background (background included) |
| `*-reversed-transparent.svg` | Same reversed colours, no background, to place on an existing ink surface |
| `*-canvas.svg` | Colour logo on a canvas #F7F3EA background |
| `favicon.svg`, `favicon.ico` (16/32/48) | Browser tab |
| `apple-touch-icon.png` (180) | iOS home screen |
| `icon-192.png`, `icon-512.png`, `icon-512-maskable.png` | Web app manifest (maskable has the safe zone) |
| `og-image.png` (1200x630) | Social sharing image |
| `anim/` | Animated marks (SVG, plus Astro and React snippets) |

The wordmark is converted to outlines, so no font needs to be installed.

## Colours

| Token | Hex | Use |
|---|---|---|
| Ink | `#1E2340` | The r and the wordmark |
| Vermillion | `#E4572E` | The dot only |
| Canvas | `#F7F3EA` | Background, and the r and wordmark on ink |

Vermillion on canvas is 3.3:1 and on ink 4.2:1. That is fine for a logo shape, but do not use vermillion for small text.

## Clear space

Keep clear space on every side equal to the dot's diameter (about 1/4 of the mark's height). Nothing, including the edge of a header, goes inside it.

In the horizontal lockup the gap between the mark and the wordmark is already built in. Do not change it.

## Minimum sizes

| Asset | Minimum |
|---|---|
| Mark alone, screen | 16 px tall (favicon); 24 px preferred |
| Mark alone, print | 6 mm tall |
| Horizontal lockup, screen | 120 px wide (about 24 px tall) |
| Stacked lockup, screen | 96 px wide |

## Don'ts

- Don't change the dot's colour, size or position, and don't move it beside or below the r.
- Don't recolour the r or the wordmark outside the colours above.
- Don't stretch, skew, rotate, outline or add shadows, glows or gradients.
- Don't retype the wordmark in another font or weight.
- Don't put the colour version on a busy photo or a mid-tone background; use the reversed version on ink.
- Don't animate the logo in the app (search, lists, admin). Motion is for the landing header only, plays once, and is off for reduced motion. The looping loader is only for loading states.
