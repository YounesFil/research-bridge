// Fields are told apart by their name. The dot beside a name is a plain
// bullet: twelve-plus fields cannot each have a colour that stays distinct
// (see lib/palette.js), and a hashed colour says nothing the label does not.
export function fieldColor() {
  return "var(--ink-faint)";
}

export function formatNumber(n) {
  if (n === null || n === undefined) return "-";
  return new Intl.NumberFormat("en-US").format(n);
}

// Three field names are too long for a list or a label. The full name stays in titles.
const SHORT_FIELDS = {
  "Biochemistry, Genetics and Molecular Biology": "Biochemistry & Genetics",
  "Economics, Econometrics and Finance": "Economics & Finance",
  "Business, Management and Accounting": "Business & Management",
};

export const shortField = (name) => SHORT_FIELDS[name] || name;
