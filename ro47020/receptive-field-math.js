/* Receptive field of a 1-D stack of convolutions: layer sizes, path counts (effective receptive field), theory. No DOM. */
(function (root) {
  const M = {};
  M.N0 = 64;                                                   // input length

  /* cfg = {L, k, stride: 'none' | 'first' | 'all', dil: 'none' | 'cycle'} -> per layer s, d (index 1..L) */
  M.layers = function (cfg) {
    const out = [];
    for (let l = 1; l <= cfg.L; l++) {
      const s = cfg.stride === 'all' || (cfg.stride === 'first' && l === 1) ? 2 : 1;
      const d = cfg.dil === 'cycle' ? [1, 2, 4, 8][(l - 1) % 4] : 1;
      out.push({ s, d });
    }
    return out;
  };
  /* r_l = r_{l-1} + (k - 1) d_l prod_{i<l} s_i, jump J_l = prod_{i<=l} s_i */
  M.theory = function (cfg) {
    let r = 1, J = 1, v = 0;
    const per = [{ r, J }];
    M.layers(cfg).forEach(({ s, d }) => {
      r += (cfg.k - 1) * d * J;
      v += (J * d) * (J * d) * (cfg.k * cfg.k - 1) / 12;       // variance of one uniformly chosen tap offset, in input cells
      J *= s; per.push({ r, J });
    });
    return { r, J, sigma: Math.sqrt(v), per };
  };
  M.sizes = function (cfg) { const n = [M.N0]; M.layers(cfg).forEach(({ s }) => n.push(Math.ceil(n[n.length - 1] / s))); return n; };
  /* number of paths from unit sel of the top layer to every unit of every layer; zero padding outside the input */
  M.paths = function (cfg, sel) {
    const Ls = M.layers(cfg), n = M.sizes(cfg), c = (cfg.k - 1) / 2;
    const cnt = n.map((m) => new Float64Array(m));
    cnt[cfg.L][sel] = 1;
    for (let l = cfg.L; l >= 1; l--) {
      const { s, d } = Ls[l - 1];
      for (let i = 0; i < n[l]; i++) {
        if (!cnt[l][i]) continue;
        for (let j = 0; j < cfg.k; j++) { const t = i * s + d * (j - c); if (t >= 0 && t < n[l - 1]) cnt[l - 1][t] += cnt[l][i]; }
      }
    }
    return cnt;
  };
  M.center = (cfg, l, i) => i * M.theory(Object.assign({}, cfg, { L: l })).J;   // input position of unit i in layer l

  if (typeof module !== 'undefined' && module.exports) module.exports = M; else root.RFMath = M;
})(typeof window !== 'undefined' ? window : globalThis);
