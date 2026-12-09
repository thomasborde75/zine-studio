/**
 * Zine Studio's typography library, organized into editorial categories
 * matching its underground/DIY identity. Used to group the font picker in
 * the properties panel; the flat list is also the single source of truth
 * fed into Google Fonts loading (index.html) and PDF export font
 * resolution (src/pdf/fonts.ts) — see public/fonts/README.md for the
 * expected embedding filenames.
 */
export interface FontCategory {
  label: string;
  fonts: string[];
}

export const FONT_CATEGORIES: FontCategory[] = [
  {
    label: 'Punk / Underground',
    fonts: ['Bungee', 'UnifrakturCook', 'Permanent Marker'],
  },
  {
    label: 'Fanzine / DIY / Photocopy',
    fonts: ['Special Elite', 'VT323'],
  },
  {
    label: 'Brutalist / Geometric',
    fonts: ['Anton', 'Archivo Black', 'Unbounded', 'Syne'],
  },
  {
    label: 'Experimental / Glitch',
    fonts: ['Rubik Glitch', 'Rubik Wet Paint', 'Monoton'],
  },
  {
    label: 'Monospace / Typewriter',
    fonts: ['IBM Plex Mono', 'Space Mono'],
  },
  {
    label: 'Experimental Serif',
    fonts: ['Instrument Serif', 'Young Serif', 'Fraunces'],
  },
  {
    label: 'Alternative Editorial',
    fonts: ['Inter', 'Bricolage Grotesque'],
  },
];

export const ALL_FONT_FAMILIES: string[] = FONT_CATEGORIES.flatMap((c) => c.fonts);
