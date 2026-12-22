import { clamp, mix } from './util.js';
// ---------- story: start year, end year, seconds (added up below), shots [view, seconds, days shown per second], short name, title, text
export const CH = [
  [
    0,
    0.05,
    0,
    [
      ['system', 6, 4],
      ['earth', 7, 2.5],
    ],
    'To scale',
    'The solar system, at its real size',
    'Every distance is true. From here even the Sun is a speck and the planets are too small to see, so dots mark them.',
  ],
  [
    0.05,
    1.5,
    0,
    [['mercury', 11, 2]],
    'Landing',
    'A thousand-tonne seed lands on Mercury',
    'It copies itself every ten days or so. By day 310 its panels and factories cover the whole planet.',
  ],
  [
    1.5,
    5,
    0,
    [
      ['mercury', 6, 2],
      ['system', 9, 9],
    ],
    'Swarm',
    'Mercury becomes a swarm around the Sun',
    'Launchers throw the planet into orbit in pieces. By year 5 it is gone, and its metal is gathering sunlight.',
  ],
  [
    5,
    8,
    0,
    [
      ['shade', 10, 2],
      ['venus', 6, 2],
    ],
    'Shade',
    'Venus goes dark',
    'A disc twice as wide as Venus is built a million kilometres sunward of it, more than twice as far as our Moon is from Earth.',
  ],
  [
    8,
    53,
    0,
    [['venus', 14, 2]],
    'Cooling',
    'Floating radiators pull the heat out',
    'They grow to cover a third of the sky and finish the cooling by year 95. With the shade alone, it would take until about year 700.',
  ],
  [
    53,
    84,
    0,
    [['venus', 12, 2]],
    'CO₂ rain',
    'It rains carbon dioxide',
    'Below 31 °C the crushing air turns liquid and fills the lowlands. Launchers start throwing it off the planet.',
  ],
  [
    84,
    95,
    0,
    [
      ['venus', 5, 2],
      ['system', 13, 22, 1],
      ['mars', 6, 2],
    ],
    'Freeze',
    'Venus freezes, and Mars gets its first air',
    'Spare nitrogen leaves Venus when the planets line up, and coasts for seven months to reach Mars.',
  ],
  [
    95,
    115,
    0,
    [
      ['outer', 8, 24],
      ['venus', 13, 2],
    ],
    'Venus wakes',
    'Ice from Saturn’s moon becomes the first seas',
    'The ice falls inward for almost six years. The shade opens in year 105, and by year 115 the air is breathable.',
  ],
  [
    115,
    139,
    0,
    [['mars', 12, 2]],
    'Mars air',
    'Mars fills with air',
    'Each shipment adds pressure and warmth. The polar caps melt into the low basins, and in year 139 the masks come off.',
  ],
  [
    139,
    180,
    0,
    [
      ['mars', 7, 2],
      ['venus', 9, 2],
    ],
    'Oceans',
    'Both worlds fill their seas',
    'Ice keeps coming for forty years. Seas end up covering half of Venus and 15% of Mars.',
  ],
  [
    180,
    215,
    0,
    [
      ['earth', 7, 2],
      ['mars', 6, 2],
      ['venus', 7, 2],
      ['system', 9, 8],
    ],
    'Three worlds',
    'Earth is no longer the only one',
    'Three worlds with open skies circle one Sun, lit by the remains of a fourth.',
  ],
];
for (const c of CH) c[2] = c[3].reduce((a, h) => a + h[1], 0);
let acc = 0;
// every camera shot in order
export const SH = [];
for (const c of CH) {
  c.s = acc;
  let q = acc;
  for (const [v, n, r_, win] of c[3]) {
    SH.push({ s: q, n, v, r: r_, win });
    q += n;
  }
  acc = q;
}
export const DUR = acc;
export const shotAt = (s) => (SH.find((h) => s < h.s + h.n) || SH.at(-1)).v;
export const yearAt = (s) => {
  const c = CH.find((c) => s < c.s + c[2]) || CH.at(-1);
  return mix(c[0], c[1], clamp((s - c.s) / c[2]));
};
export const secAt = (y) => {
  const c = CH.find((c) => y < c[1]) || CH.at(-1);
  return c.s + c[2] * clamp((y - c[0]) / (c[1] - c[0]));
};
