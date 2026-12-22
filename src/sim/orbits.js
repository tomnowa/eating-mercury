// ---------- solar system, true distances (km). Elements: a (AU), e, inclination, node, perihelion, longitude at day 0, period (days), radius
export const AU = 149597870.7;
export const RD = Math.PI / 180;
export const EL = {
  mercury: [0.3871, 0.2056, 7.0, 48.3, 77.5, 30, 87.97, 2439.7],
  venus: [0.7233, 0.0068, 3.39, 76.7, 131.5, 150, 224.7, 6051.8],
  earth: [1, 0.0167, 0, 0, 102.9, 250, 365.26, 6371],
  mars: [1.5237, 0.0934, 1.85, 49.6, 336.1, 0, 686.98, 3389.5],
  jupiter: [5.2029, 0.0484, 1.3, 100.5, 14.7, 60, 4332.6, 69911],
  saturn: [9.537, 0.0539, 2.49, 113.7, 92.6, 20, 10759, 58232],
};
export const kep = (M, e) => {
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 4; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  return E;
};
export const at = (v, r, [, , inc, node, per], o) => {
  const w = (per - node) * RD + v,
    N = node * RD,
    i = inc * RD,
    X = r * (Math.cos(N) * Math.cos(w) - Math.sin(N) * Math.sin(w) * Math.cos(i)),
    Y = r * (Math.sin(N) * Math.cos(w) + Math.cos(N) * Math.sin(w) * Math.cos(i));
  o[0] = X;
  o[1] = r * Math.sin(w) * Math.sin(i);
  o[2] = -Y;
  return o;
};
export const where = (k, day, o = [0, 0, 0]) => {
  const q = EL[k],
    e = q[1],
    E = kep((((day * 360) / q[6] + q[5] - q[4]) * RD) % (2 * Math.PI), e);
  return at(
    2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2)),
    q[0] * AU * (1 - e * Math.cos(E)),
    q,
    o,
  );
};
export const ang = (p) => Math.atan2(-p[2], p[0]);
export const wrap = (x) => x - 2 * Math.PI * Math.floor(x / (2 * Math.PI));
