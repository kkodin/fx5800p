// fx-5800P 拡張数学エンジン（複素数計算・行列計算 Mat A〜F）
(function (root) {
  'use strict';

  // ---- 複素数演算（a+bi / r∠θ） -----------------------------------------
  const C = (re, im = 0) => ({ re: Number(re) || 0, im: Number(im) || 0 });
  const cAdd = (a, b) => C(a.re + b.re, a.im + b.im);
  const cSub = (a, b) => C(a.re - b.re, a.im - b.im);
  const cMul = (a, b) => C(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
  const cDiv = (a, b) => {
    const d = b.re * b.re + b.im * b.im;
    if (d === 0) throw new Error('Math ERROR：0で割り算');
    return C((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d);
  };
  const cAbs = a => Math.hypot(a.re, a.im);
  const cArgRad = a => Math.atan2(a.im, a.re);
  const cConj = a => C(a.re, -a.im);
  const cExp = a => { const e = Math.exp(a.re); return C(e * Math.cos(a.im), e * Math.sin(a.im)); };
  const cLn = a => { const r = cAbs(a); if (r === 0) throw new Error('Math ERROR：ln(0)'); return C(Math.log(r), cArgRad(a)); };
  const cSqrt = a => {
    const r = cAbs(a), t = cArgRad(a) / 2;
    return C(Math.sqrt(r) * Math.cos(t), Math.sqrt(r) * Math.sin(t));
  };
  const cPow = (a, b) => {
    if (a.re === 0 && a.im === 0) {
      if (b.re > 0 && b.im === 0) return C(0, 0);
      throw new Error('Math ERROR：0のべき乗');
    }
    if (b.im === 0 && Number.isInteger(b.re) && Math.abs(b.re) <= 20) {
      let res = C(1, 0), base = a, n = Math.abs(b.re);
      while (n > 0) { if (n & 1) res = cMul(res, base); base = cMul(base, base); n >>= 1; }
      return b.re < 0 ? cDiv(C(1, 0), res) : res;
    }
    return cExp(cMul(b, cLn(a)));
  };
  const cSin = a => C(Math.sin(a.re) * Math.cosh(a.im), Math.cos(a.re) * Math.sinh(a.im));
  const cCos = a => C(Math.cos(a.re) * Math.cosh(a.im), -Math.sin(a.re) * Math.sinh(a.im));
  const cTan = a => cDiv(cSin(a), cCos(a));

  function hasComplexSyntax(src) {
    const s = String(src || '');
    return /(?:^|[^A-Za-z])i(?![a-z])|∠|Arg\(|Conjg\(|ReP\(|ImP\(|▸r∠θ|▸a\+bi/.test(s);
  }

  function formatComplex(z, ctx, forceMode) {
    const E = root.FxEngine;
    const mode = forceMode || ctx.cplxMode || 'rect'; // 'rect' (a+bi) | 'polar' (r∠θ)
    const fmt = v => E.formatNumber(Math.abs(v) < 1e-12 ? 0 : v, ctx.disp, ctx.engOn);
    const re = Math.abs(z.re) < 1e-12 ? 0 : z.re;
    const im = Math.abs(z.im) < 1e-12 ? 0 : z.im;
    if (mode === 'polar') {
      const r = cAbs(C(re, im));
      let ang = cArgRad(C(re, im));
      if (ctx.angle === 'Deg') ang = ang * 180 / Math.PI;
      else if (ctx.angle === 'Gra') ang = ang * 200 / Math.PI;
      return fmt(r) + '∠' + fmt(ang);
    }
    if (im === 0) return fmt(re);
    const iAbs = Math.abs(im);
    const iPart = (Math.abs(iAbs - 1) < 1e-12 ? '' : fmt(iAbs)) + 'i';
    if (re === 0) return (im < 0 ? '-' : '') + iPart;
    return fmt(re) + (im < 0 ? '-' : '+') + iPart;
  }

  function evalComplex(src, ctx) {
    const E = root.FxEngine;
    let s = E.normalize(src);
    let forceMode = null;
    if (s.endsWith('▸r∠θ')) { forceMode = 'polar'; s = s.slice(0, -4).trim(); }
    else if (s.endsWith('▸a+bi')) { forceMode = 'rect'; s = s.slice(0, -5).trim(); }
    const toRad = x => ctx.angle === 'Rad' ? x : ctx.angle === 'Gra' ? x * Math.PI / 200 : x * Math.PI / 180;
    const fromRad = x => ctx.angle === 'Rad' ? x : ctx.angle === 'Gra' ? x * 200 / Math.PI : x * 180 / Math.PI;

    const FUNCS = ['Arg(', 'Conjg(', 'ReP(', 'ImP(', 'Abs(', 'sin(', 'cos(', 'tan(', 'ln(', 'log(', '√(', 'e^('];
    const toks = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === ' ' || c === '\t') { i++; continue; }
      const rest = s.slice(i);
      let m;
      if ((m = rest.match(/^(\d+\.?\d*|\.\d+)(ᴇ[+-]?\d+)?/))) {
        toks.push({ t: 'num', v: C(Number(m[0].replace('ᴇ', 'e')), 0) }); i += m[0].length; continue;
      }
      if (rest.startsWith('Ans')) {
        const a = ctx.vars.AnsCplx || C(ctx.vars.Ans || 0, 0);
        toks.push({ t: 'num', v: a }); i += 3; continue;
      }
      const fn = FUNCS.find(f => rest.startsWith(f));
      if (fn) { toks.push({ t: 'fn', v: fn }); i += fn.length; continue; }
      if (c === 'i' && !/[a-z]/.test(rest[1] || '')) { toks.push({ t: 'num', v: C(0, 1) }); i++; continue; }
      if (c === 'π') { toks.push({ t: 'num', v: C(Math.PI, 0) }); i++; continue; }
      if (c === 'e') { toks.push({ t: 'num', v: C(Math.E, 0) }); i++; continue; }
      if (E.LETTERS.includes(c)) { toks.push({ t: 'num', v: C(ctx.vars[c] || 0, 0) }); i++; continue; }
      if (rest.startsWith('⁻¹')) { toks.push({ t: 'post', v: 'inv' }); i += 2; continue; }
      if ('²³'.includes(c)) { toks.push({ t: 'post', v: c }); i++; continue; }
      if ('+-×÷^()∠'.includes(c)) { toks.push({ t: 'op', v: c }); i++; continue; }
      throw new E.CalcError('Syntax ERROR', '複素数式で使えない文字「' + c + '」', i);
    }
    let p = 0;
    const peek = () => toks[p], take = () => toks[p++];
    const isOp = v => toks[p] && toks[p].t === 'op' && toks[p].v === v;
    function closeP() { if (isOp(')')) take(); else if (p < toks.length) throw new E.CalcError('Syntax ERROR', ') が必要'); }
    function prim() {
      const t = take();
      if (!t) throw new E.CalcError('Syntax ERROR', '式が途中で終わっています');
      if (t.t === 'num') return t.v;
      if (t.t === 'op' && t.v === '(') { const v = add(); closeP(); return v; }
      if (t.t === 'fn') {
        const a = add(); closeP();
        switch (t.v) {
          case 'Arg(': return C(fromRad(cArgRad(a)), 0);
          case 'Conjg(': return cConj(a);
          case 'ReP(': return C(a.re, 0);
          case 'ImP(': return C(a.im, 0);
          case 'Abs(': return C(cAbs(a), 0);
          case '√(': return cSqrt(a);
          case 'ln(': return cLn(a);
          case 'log(': return cDiv(cLn(a), C(Math.LN10, 0));
          case 'e^(': return cExp(a);
          case 'sin(': return cSin(C(toRad(a.re), a.im));
          case 'cos(': return cCos(C(toRad(a.re), a.im));
          case 'tan(': return cTan(C(toRad(a.re), a.im));
        }
      }
      throw new E.CalcError('Syntax ERROR', '複素数式の構文エラー');
    }
    function post() {
      let v = prim();
      while (peek() && peek().t === 'post') {
        const o = take().v;
        if (o === '²') v = cMul(v, v);
        else if (o === '³') v = cMul(cMul(v, v), v);
        else if (o === 'inv') v = cDiv(C(1, 0), v);
      }
      return v;
    }
    function pow() {
      let v = post();
      while (isOp('^')) { take(); v = cPow(v, unary()); }
      return v;
    }
    function unary() {
      if (isOp('-')) { take(); const v = unary(); return C(-v.re, -v.im); }
      if (isOp('+')) { take(); return unary(); }
      return pow();
    }
    function polar() {
      let v = unary();
      if (isOp('∠')) {
        take();
        const ang = unary();
        if (Math.abs(v.im) > 1e-12 || Math.abs(ang.im) > 1e-12) throw new E.CalcError('Syntax ERROR', '極形式 r∠θ は実数で指定');
        const rad = toRad(ang.re);
        v = C(v.re * Math.cos(rad), v.re * Math.sin(rad));
      }
      return v;
    }
    const startsVal = () => { const t = peek(); return t && (t.t === 'num' || t.t === 'fn' || (t.t === 'op' && t.v === '(')); };
    function mul() {
      let v = polar();
      for (;;) {
        if (isOp('×') || isOp('÷')) {
          const o = take().v, r = polar();
          v = o === '×' ? cMul(v, r) : cDiv(v, r);
        } else if (startsVal()) {
          v = cMul(v, polar());
        } else break;
      }
      return v;
    }
    function add() {
      let v = mul();
      while (isOp('+') || isOp('-')) {
        const o = take().v, r = mul();
        v = o === '+' ? cAdd(v, r) : cSub(v, r);
      }
      return v;
    }
    const z = add();
    if (p < toks.length) throw new E.CalcError('Syntax ERROR', '記号の並び');
    return {
      complex: z,
      value: Math.abs(z.im) < 1e-12 ? z.re : cAbs(z),
      text: formatComplex(z, ctx, forceMode),
      forceMode
    };
  }

  // ---- 行列演算（Mat A〜F、最大 10×10） -----------------------------------
  const MAT_NAMES = ['A', 'B', 'C', 'D', 'E', 'F'];
  const matDims = m => [m.length, m[0] ? m[0].length : 0];
  function matCreate(rows, cols, fill = 0) {
    rows = Math.max(1, Math.min(10, Math.round(rows)));
    cols = Math.max(1, Math.min(10, Math.round(cols)));
    return Array.from({ length: rows }, () => Array(cols).fill(fill));
  }
  function matIdentity(n) {
    const m = matCreate(n, n, 0);
    for (let i = 0; i < m.length; i++) m[i][i] = 1;
    return m;
  }
  function matAdd(a, b, sign = 1) {
    const [ra, ca] = matDims(a), [rb, cb] = matDims(b);
    if (ra !== rb || ca !== cb) throw new Error('Dimension ERROR：行列のサイズが一致しません');
    return a.map((row, i) => row.map((v, j) => v + sign * b[i][j]));
  }
  function matScale(a, s) { return a.map(row => row.map(v => v * s)); }
  function matMul(a, b) {
    const [ra, ca] = matDims(a), [rb, cb] = matDims(b);
    if (ca !== rb) throw new Error('Dimension ERROR：列数と行数が一致しません');
    const out = matCreate(ra, cb, 0);
    for (let i = 0; i < ra; i++) for (let j = 0; j < cb; j++) {
      let s = 0;
      for (let k = 0; k < ca; k++) s += a[i][k] * b[k][j];
      out[i][j] = s;
    }
    return out;
  }
  function matTrn(a) {
    const [r, c] = matDims(a);
    return Array.from({ length: c }, (_, i) => Array.from({ length: r }, (_, j) => a[j][i]));
  }
  function matDet(a) {
    const [r, c] = matDims(a);
    if (r !== c) throw new Error('Dimension ERROR：正方行列のみ行列式を求められます');
    const m = a.map(row => row.slice());
    let det = 1;
    for (let col = 0; col < r; col++) {
      let piv = col;
      for (let i = col + 1; i < r; i++) if (Math.abs(m[i][col]) > Math.abs(m[piv][col])) piv = i;
      if (Math.abs(m[piv][col]) < 1e-15) return 0;
      if (piv !== col) { [m[col], m[piv]] = [m[piv], m[col]]; det = -det; }
      det *= m[col][col];
      for (let i = col + 1; i < r; i++) {
        const f = m[i][col] / m[col][col];
        for (let j = col; j < r; j++) m[i][j] -= f * m[col][j];
      }
    }
    return Math.abs(det) < 1e-12 ? 0 : det;
  }
  function matInv(a) {
    const [r, c] = matDims(a);
    if (r !== c) throw new Error('Dimension ERROR：正方行列のみ逆行列を求められます');
    const aug = a.map((row, i) => row.concat(Array.from({ length: r }, (_, j) => (i === j ? 1 : 0))));
    for (let col = 0; col < r; col++) {
      let piv = col;
      for (let i = col + 1; i < r; i++) if (Math.abs(aug[i][col]) > Math.abs(aug[piv][col])) piv = i;
      if (Math.abs(aug[piv][col]) < 1e-15) throw new Error('Math ERROR：逆行列が存在しません（Det=0）');
      [aug[col], aug[piv]] = [aug[piv], aug[col]];
      const div = aug[col][col];
      for (let j = 0; j < 2 * r; j++) aug[col][j] /= div;
      for (let i = 0; i < r; i++) {
        if (i === col) continue;
        const f = aug[i][col];
        for (let j = 0; j < 2 * r; j++) aug[i][j] -= f * aug[col][j];
      }
    }
    return aug.map(row => row.slice(r));
  }

  function openMatrix(env) {
    const D = root.FxDialog, h = D.h;
    const mats = env.getMatrices();
    let curName = 'A';
    const editorHost = h('div');
    const outBox = h('div', { class: 'mode-out' });
    const nameBtns = {};
    const opSel = h('select', { class: 'dlg-btn', style: 'min-height:36px' }, [
      ['add', 'Mat A + Mat B'], ['sub', 'Mat A − Mat B'], ['mul', 'Mat A × Mat B'],
      ['det', 'Det(選択行列)'], ['trn', 'Trn(選択行列)'], ['inv', '選択行列⁻¹（逆行列）'],
      ['sq', '選択行列²'], ['id', '単位行列 Identity(n) を作成']
    ].map(([v, lb]) => h('option', { value: v, text: lb })));
    const aSel = h('select', { class: 'dlg-btn', style: 'min-height:36px' }, MAT_NAMES.map(n => h('option', { value: n, text: 'Mat ' + n })));
    const bSel = h('select', { class: 'dlg-btn', style: 'min-height:36px' }, MAT_NAMES.map(n => h('option', { value: n, text: 'Mat ' + n })));
    bSel.value = 'B';

    const renderMatTable = m => {
      const trs = m.map(row => '<tr>' + row.map(v => '<td>' + env.fmt(Math.abs(v) < 1e-12 ? 0 : v) + '</td>').join('') + '</tr>').join('');
      return '<div class="mode-tbl-wrap"><table class="mode-tbl"><tbody>' + trs + '</tbody></table></div>';
    };
    const renderEditor = () => {
      if (!mats[curName]) mats[curName] = matCreate(2, 2, 0);
      const m = mats[curName];
      const [rows, cols] = matDims(m);
      editorHost.innerHTML = '';
      const rIn = h('input', { type: 'number', min: 1, max: 10, value: rows, style: 'width:58px' });
      const cIn = h('input', { type: 'number', min: 1, max: 10, value: cols, style: 'width:58px' });
      const resizeBtn = h('button', { type: 'button', class: 'dlg-btn', text: 'サイズ変更', onclick: () => {
        const nr = Math.max(1, Math.min(10, Number(rIn.value) || 2));
        const nc = Math.max(1, Math.min(10, Number(cIn.value) || 2));
        const nm = matCreate(nr, nc, 0);
        for (let i = 0; i < Math.min(rows, nr); i++) for (let j = 0; j < Math.min(cols, nc); j++) nm[i][j] = m[i][j];
        mats[curName] = nm; env.save(); renderEditor();
      } });
      const dimRow = h('div', { style: 'display:flex;gap:6px;align-items:center;margin-bottom:6px;font-size:13px' }, [
        h('span', { text: 'Mat ' + curName + '：行' }), rIn, h('span', { text: '× 列' }), cIn, resizeBtn
      ]);
      const grid = h('div', { class: 'mode-grid', style: 'grid-template-columns:repeat(' + cols + ',1fr)' });
      for (let i = 0; i < rows; i++) {
        for (let j = 0; j < cols; j++) {
          const inp = h('input', { type: 'text', inputmode: 'decimal', value: String(m[i][j]), 'aria-label': (i + 1) + '行' + (j + 1) + '列' });
          inp.addEventListener('change', () => { m[i][j] = Number(inp.value) || 0; env.save(); });
          grid.append(h('label', { class: 'mode-cell' }, [h('span', { text: (i + 1) + ',' + (j + 1) }), inp]));
        }
      }
      editorHost.append(dimRow, grid);
    };
    const runOp = () => {
      try {
        const op = opSel.value;
        const ma = mats[aSel.value] || matCreate(2, 2, 0);
        const mb = mats[bSel.value] || matCreate(2, 2, 0);
        const cur = mats[curName] || matCreate(2, 2, 0);
        if (op === 'det') {
          const d = matDet(cur);
          env.setAns(d);
          outBox.innerHTML = '<div class="mode-kv"><b>Det(Mat ' + curName + ')</b><span>' + env.fmt(d) + '</span></div>';
          return;
        }
        if (op === 'id') {
          const n = matDims(cur)[0];
          mats[curName] = matIdentity(n); env.save(); renderEditor();
          outBox.innerHTML = '<div class="mode-note">Mat ' + curName + ' を ' + n + '×' + n + ' 単位行列にしました</div>';
          return;
        }
        let res;
        if (op === 'add') res = matAdd(ma, mb, 1);
        else if (op === 'sub') res = matAdd(ma, mb, -1);
        else if (op === 'mul') res = matMul(ma, mb);
        else if (op === 'trn') res = matTrn(cur);
        else if (op === 'inv') res = matInv(cur);
        else if (op === 'sq') res = matMul(cur, cur);
        mats.Ans = res; env.save();
        outBox.innerHTML = '<div class="mode-note">計算結果（Mat Ans）</div>' + renderMatTable(res);
      } catch (e) {
        outBox.innerHTML = '<div class="mode-err">' + e.message + '</div>';
      }
    };
    const seg = h('div', { class: 'lo-seg' }, MAT_NAMES.map(n => {
      const btn = h('button', { type: 'button', class: curName === n ? 'on' : '', text: 'Mat ' + n, onclick: () => {
        curName = n;
        Object.entries(nameBtns).forEach(([k, el]) => el.classList.toggle('on', k === n));
        renderEditor();
      } });
      nameBtns[n] = btn; return btn;
    }));
    renderEditor();
    D.open({
      title: 'MATRIX（行列計算 Mat A〜F）', width: 560,
      body: h('div', { class: 'lo-form' }, [
        seg,
        editorHost,
        h('div', { style: 'display:flex;flex-wrap:wrap;gap:6px;align-items:center' }, [opSel, aSel, bSel]),
        outBox
      ]),
      buttons: [{ label: '閉じる' }, { label: '実行', kind: 'primary', onClick: () => { runOp(); return false; } }]
    });
  }

  const api = { hasComplexSyntax, evalComplex, formatComplex, matCreate, matIdentity, matAdd, matScale, matMul, matTrn, matDet, matInv, openMatrix };
  root.FxMathX = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
