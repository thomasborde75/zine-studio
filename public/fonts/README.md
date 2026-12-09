# Bundled fonts for PDF embedding

Zine Studio's on-screen typography is loaded from Google Fonts for editing.
For **PDF export to embed the real font files** (rather than falling back to
a close built-in PDF standard font), drop the actual `.ttf` files here using
the slugs below. This repo does not ship font binaries by default to keep
the git history small and to let you choose exactly which weights/styles to
redistribute under the OFL.

| Family             | Expected file                       |
|--------------------|--------------------------------------|
| Anton              | `anton-regular.ttf`                  |
| Archivo Black      | `archivo-black-regular.ttf`          |
| Syne               | `syne-regular.ttf`                   |
| Bricolage Grotesque| `bricolage-grotesque-regular.ttf`    |
| Unbounded          | `unbounded-regular.ttf`              |
| IBM Plex Mono      | `ibm-plex-mono-regular.ttf`          |
| Space Mono         | `space-mono-regular.ttf`             |
| Special Elite      | `special-elite-regular.ttf`          |
| Instrument Serif   | `instrument-serif-regular.ttf`       |
| Young Serif        | `young-serif-regular.ttf`            |
| Fraunces           | `fraunces-regular.ttf`               |
| Inter              | `inter-regular.ttf`                  |
| Bungee             | `bungee-regular.ttf`                 |
| UnifrakturCook     | `unifrakturcook-bold.ttf` (Bold is its only static weight) |
| Permanent Marker   | `permanent-marker-regular.ttf`       |
| VT323              | `vt323-regular.ttf`                  |
| Rubik Glitch       | `rubik-glitch-regular.ttf`           |
| Rubik Wet Paint    | `rubik-wet-paint-regular.ttf`        |
| Monoton            | `monoton-regular.ttf`                |

All of the above are distributed under the SIL Open Font License, which
permits bundling/redistribution. Download them from
[Google Fonts](https://fonts.google.com) and place the regular-weight TTF
file here with the exact name listed above — `src/pdf/fonts.ts` picks them
up automatically at export time with no code changes required.
