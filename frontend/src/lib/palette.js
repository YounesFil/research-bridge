// Colours for things drawn on a canvas or by a chart library, which cannot read
// the CSS tokens. Keep these in step with the :root block of index.css.

export const INK = "#221d19";
export const INK_SOFT = "#554d45";
export const INK_FAINT = "#675e54";
export const PAPER = "#ede5d4"; // the page as it renders, texture included
export const CINNABAR = "#a8321f"; // the thing you chose; nothing else
export const FONT = '"Newsreader", "LXGW WenKai TC", Georgia, serif';

// Four hues that tell categories apart. This exact set passes the dataviz
// palette validator on PAPER with every pair checked (lightness band, chroma
// floor, colour-blind separation dE 9.8, normal-vision separation, contrast
// >= 3:1). Adding a fifth that keeps it passing needs a glaring blue or cyan,
// so past four a category gets a second mark shape instead of a new colour.
// Re-run the validator before changing any of them:
//   node validate_palette.js "#2a4f9e,#c9661e,#7d6fd0,#008a72" --mode light --surface "#ede5d4" --pairs all
export const HUES = ["#2a4f9e", "#c9661e", "#7d6fd0", "#008a72"];
export const [AZURITE, OCHRE, VIOLET, MALACHITE] = HUES;

export const MARKS = ["circle", "diamond", "triangle"];

// Up to twelve classes: four hues by three marks. Class k keeps its pair for good.
export const classMark = (k) => {
  const i = (((k ?? 0) % 12) + 12) % 12;
  return { fill: HUES[i % 4], shape: MARKS[Math.floor(i / 4)] };
};
