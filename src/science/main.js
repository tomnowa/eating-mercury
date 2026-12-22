import '../site.css';
import './science.css';
import science from '../data/science.json';
import model from '../data/model.json';
import { lineChart } from './charts.js';
import { inject } from '@vercel/analytics';
import { shareButton } from '../share.js';

inject();

const $ = (id) => document.getElementById(id);
const celsius = (k) => k - 273.15;
const minus = (n) => String(Math.round(n)).replace('-', '−');
const year = (y) => `Year ${Math.round(y)}`;

// ---------- timeline
const STAGES = [
  ['Mercury taken apart', 0, 5, 'merc', 2],
  ['Venus shaded', 4, 8, 'venus', 6],
  ['Venus cooled', 8, 53, 'venus', 20],
  ['Carbon dioxide launched away', 53, 95, 'venus', 60],
  ['Seas and air on Venus', 95, 115, 'venus', 103],
  ['Venus’s oceans fill', 115, 180, 'venus', 165],
  ['Mirrors warm Mars', 20, 84, 'mars', 40],
  ['Air shipped to Mars', 84, 139, 'mars', 88],
  ['Mars’s seas fill', 139, 180, 'mars', 145],
];
const END = 190;
const pct = (y) => (y / END) * 100;
$('plan').innerHTML =
  [0, 50, 100, 150]
    .map((y) => `<div class="tick" style="left:${pct(y)}%">${y ? y : 'Year 0'}</div>`)
    .join('') +
  STAGES.map(([name, a, b, c, at]) => {
    const side = a > 90 ? `right:calc(${100 - pct(a)}% + 10px)` : `left:calc(${pct(b)}% + 10px)`;
    return `<a href="/#year-${at}" aria-label="${name}, years ${a} to ${b}. Watch it"><i style="--c:var(--${c});left:${pct(a)}%;width:max(4px,${pct(b - a)}%)"></i><span style="${side}">${name}</span></a>`;
  }).join('');

// ---------- cooling Venus
const toC = (rows) => rows.map(([y, k]) => [y, celsius(k)]);
lineChart($('cooling'), {
  x: { min: 0, max: 730, ticks: [0, 100, 200, 300, 400, 500, 600, 700], narrow: [0, 200, 400, 600] },
  y: { min: -150, max: 480, ticks: [0, 200, 400] },
  yText: (v) => `${v}°`,
  limits: [
    { at: 31, name: 'Carbon dioxide can turn liquid' },
    { at: -56.6, name: 'Carbon dioxide freezes' },
  ],
  series: [
    {
      data: toC(science.cooling.machines),
      colour: 'var(--mark)',
      readX: year,
      read: (v) => `${minus(v)} °C with machines`,
      labels: [{ x: 95, y: -127, dx: 12, dy: 5, text: 'With radiators and launching' }],
    },
    {
      data: toC(science.cooling.shadeOnly),
      colour: 'currentColor',
      soft: true,
      readX: year,
      read: (v) => `${minus(v)} °C with shade only`,
      labels: [{ x: 150, y: 190, dx: 12, dy: -6, text: 'Shade only' }],
    },
  ],
});

// ---------- air on Mars
const [yr, bar] = ['year', 'marsBar'].map((c) => model.columns.indexOf(c));
lineChart($('pressure'), {
  x: { min: 70, max: 160, ticks: [80, 100, 120, 140, 160] },
  y: { min: 0, max: 1.08, ticks: [0, 0.25, 0.5, 0.75, 1] },
  limits: [{ at: 0.063, name: 'No pressure suit needed above this line' }],
  series: [
    {
      data: model.rows.filter((r) => r[yr] >= 70 && r[yr] <= 160).map((r) => [r[yr], r[bar]]),
      colour: 'var(--mark)',
      readX: year,
      read: (v) => (v < 0.1 ? `${Math.round(v * 1000)} mbar` : `${v.toFixed(2)} bar`),
      labels: [{ x: 139, y: 1, dx: -14, dy: 0, end: true, text: 'Year 139: breathable' }],
    },
  ],
});

// ---------- radiators
lineChart($('sweep'), {
  points: true,
  x: { min: 0, max: 102, ticks: [0, 25, 50, 75, 100] },
  y: { min: 0, max: 640, ticks: [0, 200, 400, 600] },
  xText: (v) => `${v}%`,
  series: [
    {
      data: science.sweep,
      mark: 33,
      colour: 'var(--mark)',
      readX: (v) => `${v}% covered`,
      read: (v) => `year ${v}`,
      labels: [
        { x: 0, y: science.sweep[0][1], dx: 14, dy: 5, text: `Year ${science.sweep[0][1]}` },
        { x: 10, y: 170, dx: 10, dy: -10, text: 'Year 170' },
        { x: 33, y: 95, dx: 2, dy: -20, text: 'Year 95, as in the film' },
      ],
    },
  ],
});

// ---------- ranges
$('ranges').innerHTML =
  [
    ['Venus breathable', 'venus', 115],
    ['Mars breathable', 'mars', 139],
  ]
    .map(([name, k, film]) => {
      const [lo, , hi] = science.ranges[k],
        at = (v) => ((v - 80) / 120) * 100;
      return `<div><b>${name}</b><span>Years ${lo} to ${hi}</span><i style="--c:var(--${k});left:${at(lo)}%;width:${at(hi) - at(lo)}%"></i><u style="left:${at(film)}%" title="In the film: year ${film}"></u></div>`;
    })
    .join('') + '<p class="note">The white mark is the date in the film.</p>';

// ---------- sharing
shareButton($('share'), () => ({ title: document.title, url: `${location.origin}/science` }));
