// Grade de 44 células do polígono Arquipélago–Parcel do PARNAM Abrolhos.
// x = milhas náuticas ao sul de 17°43'S (0 a 26); y = milhas a leste de 38°45'W (0 a 11).
// Lado sul (D–C) = 11,5 minutos de longitude ≈ 11 mn, por isso K = 11,5/11.
const GRID = (() => {
  const K = 11.5 / 11;
  const MID = 5.5;
  const h = (x) => Math.min(x, 11);

  const toLatLon = (x, y) => ({
    lat: -(17 + (43 + x) / 60),
    lon: -(38 + (45 - y * K) / 60),
  });
  const toXY = (lat, lon) => ({
    x: (Math.abs(lat) - 17) * 60 - 43,
    y: (45 - (Math.abs(lon) - 38) * 60) / K,
  });

  const cells = [];
  const add = (name, pts) => {
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % pts.length];
      a += x1 * y2 - x2 * y1;
    }
    cells.push({ name, sector: name[0], pts, area: Math.abs(a) / 2 });
  };

  add("B1-2", [[0, 0], [2, 0], [2, 2]]);
  for (let i = 3; i <= 26; i++) {
    const a = i - 1, b = i;
    const xs = [a, ...(a < MID && MID < b ? [MID] : []), b];
    add(`B${i}`, [[a, 0], [b, 0], ...xs.map((x) => [x, Math.min(h(x), MID)]).reverse()]);
  }
  add("A6-8", [[5.5, 5.5], [8, 5.5], [8, 8]]);
  for (let i = 9; i <= 26; i++) {
    const a = i - 1, b = i;
    const xs = [a, ...(a < 11 && 11 < b ? [11] : []), b];
    add(`A${i}`, [...xs.map((x) => [x, MID]), ...xs.map((x) => [x, h(x)]).reverse()]);
  }

  const cellAt = (lat, lon) => {
    const { x, y } = toXY(lat, lon);
    if (x < 0 || x > 26 || y < 0 || y > h(x)) return null;
    const faixa = Math.min(26, Math.floor(x) + 1);
    const sector = y > MID ? "A" : "B";
    let name = `${sector}${faixa}`;
    if (name === "B1" || name === "B2") name = "B1-2";
    if (["A6", "A7", "A8"].includes(name)) name = "A6-8";
    return name;
  };

  const islands = [
    { name: "Santa Bárbara", lat: -17.962072, lon: -38.700834 },
    { name: "Guarita", lat: -17.960795, lon: -38.694317 },
    { name: "Redonda", lat: -17.965658, lon: -38.709153 },
    { name: "Siriba", lat: -17.970565, lon: -38.709148 },
    { name: "Sueste", lat: -17.980899, lon: -38.698347 },
  ];

  return { cells, cellAt, toLatLon, toXY, islands, MID };
})();

if (typeof module !== "undefined") module.exports = GRID;
