// The goods, each drawn in a box of 200 by 180. `c` is the main colour, `d` the dark one.

const DRAWINGS = {
  satchel: (c, d) =>
    `<path d="M54 74c0-62 92-62 92 0" fill="none" stroke="${d}" stroke-width="9"/><rect x="28" y="66" width="144" height="98" rx="14" fill="${c}"/><path d="M28 80a14 14 0 0 1 14-14h116a14 14 0 0 1 14 14v26c-34 16-110 16-144 0z" fill="${d}" opacity=".28"/><rect x="88" y="100" width="24" height="26" rx="4" fill="${d}"/>`,
  tote: (c, d) =>
    `<path d="M66 70c0-54 68-54 68 0" fill="none" stroke="${d}" stroke-width="8"/><path d="M36 62h128l-10 104H46z" fill="${c}"/><path d="M38 84h124" stroke="${d}" stroke-width="3" stroke-dasharray="6 5"/>`,
  backpack: (c, d) =>
    `<path d="M82 26c0-16 36-16 36 0" fill="none" stroke="${d}" stroke-width="7"/><rect x="46" y="22" width="108" height="146" rx="34" fill="${c}"/><rect x="62" y="96" width="76" height="56" rx="12" fill="${d}" opacity=".34"/><path d="M62 74h76" stroke="${d}" stroke-width="5"/>`,
  pouch: (c, d) =>
    `<rect x="30" y="62" width="140" height="86" rx="14" fill="${c}"/><path d="M42 82h116" stroke="${d}" stroke-width="5"/><path d="M150 82v24" stroke="${d}" stroke-width="5"/>`,
  duffel: (c, d) =>
    `<path d="M70 78c0-42 60-42 60 0" fill="none" stroke="${d}" stroke-width="8"/><rect x="12" y="70" width="176" height="84" rx="38" fill="${c}"/><path d="M62 70v84M138 70v84" stroke="${d}" stroke-width="8"/>`,
  rollTop: (c, d) =>
    `<rect x="50" y="46" width="100" height="120" rx="12" fill="${c}"/><rect x="44" y="22" width="112" height="34" rx="17" fill="${d}"/><path d="M100 56v110" stroke="${d}" stroke-width="6"/><rect x="90" y="96" width="20" height="18" rx="4" fill="${d}"/>`,
  sling: (c, d) =>
    `<path d="M34 150C60 40 130 20 166 34" fill="none" stroke="${d}" stroke-width="8"/><rect x="46" y="86" width="108" height="70" rx="26" fill="${c}"/><path d="M66 106h68" stroke="${d}" stroke-width="5"/>`,
  toolRoll: (c, d) =>
    `<rect x="22" y="60" width="156" height="98" rx="10" fill="${c}"/><path d="M56 60v98M92 60v98M128 60v98" stroke="${d}" stroke-width="3"/><path d="M40 60V32M74 60V24M110 60V36M150 60V28" stroke="${d}" stroke-width="9" stroke-linecap="round"/>`,
  lantern: (c, d) =>
    `<path d="M70 44c0-34 60-34 60 0" fill="none" stroke="${d}" stroke-width="6"/><rect x="58" y="44" width="84" height="16" rx="6" fill="${d}"/><rect x="66" y="60" width="68" height="82" fill="${c}"/><rect x="56" y="142" width="88" height="20" rx="6" fill="${d}"/><path d="M100 84c14 18 10 36 0 36s-14-18 0-36z" fill="#fff"/>`,
  kettle: (c, d) =>
    `<path d="M62 62c0-48 76-48 76 0" fill="none" stroke="${d}" stroke-width="8"/><path d="M50 66h100l14 90H36z" fill="${c}"/><path d="M156 84l30-16v14l-26 26z" fill="${c}"/><circle cx="100" cy="58" r="8" fill="${d}"/>`,
  mug: (c, d) =>
    `<rect x="44" y="50" width="90" height="102" rx="14" fill="${c}"/><path d="M134 74c38-8 38 58 0 50" fill="none" stroke="${c}" stroke-width="12"/><path d="M44 72h90" stroke="${d}" stroke-width="5"/>`,
  hammer: (c, d) =>
    `<rect x="92" y="50" width="16" height="116" rx="7" fill="${c}"/><path d="M50 26h84l18 14-18 16H50z" fill="${d}"/>`,
  saw: (c, d) =>
    `<path d="M20 74h116v44L20 92z" fill="${d}"/><rect x="130" y="62" width="52" height="64" rx="16" fill="${c}"/><rect x="146" y="80" width="20" height="28" rx="8" fill="#fff"/>`,
  axe: (c, d) =>
    `<path d="M96 22h14v146H96z" fill="${c}"/><path d="M110 30c44-12 54 60 0 52z" fill="${d}"/>`,
  tape: (c, d) =>
    `<circle cx="92" cy="100" r="52" fill="${c}"/><circle cx="92" cy="100" r="20" fill="#fff"/><rect x="92" y="138" width="80" height="14" fill="${d}"/>`,
};

export const draw = ({ drawing, colour, dark }) =>
  `<svg viewBox="0 0 200 180" aria-hidden="true">${DRAWINGS[drawing](colour, dark)}</svg>`;
