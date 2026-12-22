// A small line chart: redraws to fit its box, and reads out values under the pointer.
export function lineChart(
  host,
  { x, y, series, limits = [], xText = String, yText = String, points = false, left = 52 },
) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', host.closest('figure').querySelector('b').textContent);
  host.append(svg);
  let X, Y, w, h;
  const draw = () => {
    w = host.clientWidth;
    h = host.clientHeight;
    const right = 14,
      topY = 16,
      bottom = 30;
    X = (v) => left + ((v - x.min) / (x.max - x.min)) * (w - left - right);
    Y = (v) => h - bottom - ((v - y.min) / (y.max - y.min)) * (h - bottom - topY);
    const xt = w < 480 && x.narrow ? x.narrow : x.ticks;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.innerHTML =
      y.ticks
        .map(
          (t) =>
            `<line class="grid" x1="${left}" x2="${w - right}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${left - 10}" y="${Y(t) + 5}" text-anchor="end">${yText(t)}</text>`,
        )
        .join('') +
      xt.map((t) => `<text x="${X(t)}" y="${h - 6}" text-anchor="middle">${xText(t)}</text>`).join('') +
      limits
        .map(
          (l) =>
            `<line class="limit" x1="${left}" x2="${w - right}" y1="${Y(l.at)}" y2="${Y(l.at)}"/><text class="halo" x="${l.start ? left + 8 : w - right}" y="${Y(l.at) - 8}" text-anchor="${l.start ? 'start' : 'end'}">${l.name}</text>`,
        )
        .join('') +
      series
        .map(
          (s) =>
            `<path stroke="${s.colour}" stroke-opacity="${s.soft ? 0.5 : 1}" d="${s.data.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('')}"/>` +
            (points
              ? s.data
                  .map(
                    (p) =>
                      `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="${s.mark === p[0] ? 8 : 4.5}" fill="${s.colour}"/>`,
                  )
                  .join('')
              : ''),
        )
        .join('') +
      series
        .flatMap((s) => s.labels || [])
        .map(
          (l) =>
            `<text class="halo" font-weight="600" font-size="15" x="${X(l.x) + (l.dx || 0)}" y="${Y(l.y) + (l.dy || 0)}" text-anchor="${l.end ? 'end' : 'start'}">${l.text}</text>`,
        )
        .join('') +
      '<g class="read"></g>';
  };
  const near = (s, v) => s.data.reduce((a, p) => (Math.abs(p[0] - v) < Math.abs(a[0] - v) ? p : a));
  const read = (e) => {
    const v =
      x.min + ((e.clientX - svg.getBoundingClientRect().left - left) / (w - left - 14)) * (x.max - x.min);
    if (v < x.min || v > x.max) return clear();
    const hits = series
      .map((s) => [s, near(s, v)])
      .filter(([s, p]) => v <= s.data.at(-1)[0] + (x.max - x.min) * 0.01 && v >= s.data[0][0] - 1 && p);
    if (!hits.length) return clear();
    const px = X(hits[0][1][0]),
      flip = px > w * 0.6;
    svg.querySelector('.read').innerHTML =
      `<line class="hair" x1="${px}" x2="${px}" y1="10" y2="${h - 30}"/>` +
      hits
        .map(
          ([s, p]) =>
            `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="6" fill="${s.colour}" stroke="var(--ground)" stroke-width="2"/>`,
        )
        .join('') +
      `<text class="halo" font-weight="700" font-size="15" x="${px + (flip ? -12 : 12)}" y="22" text-anchor="${flip ? 'end' : 'start'}">${hits[0][0].readX(hits[0][1][0])}: ${hits.map(([s, p]) => s.read(p[1])).join(', ')}</text>`;
  };
  const clear = () => {
    const g = svg.querySelector('.read');
    if (g) g.innerHTML = '';
  };
  svg.addEventListener('pointermove', read);
  svg.addEventListener('pointerdown', read);
  svg.addEventListener('pointerleave', clear);
  new ResizeObserver(draw).observe(host);
}
