// fx-5800P 拡張計算モード（BASE-N・EQN・TABLE・RECUR・SD・REG）
// 純粋計算コア（テスト可能）＋電卓内UIダイアログ（FxDialog 共通ルール準拠）
(function (root) {
  'use strict';

  // ---- 1. BASE-N（2/8/10/16進数・32bitビット演算） ------------------------
  function toInt32(n, signed) {
    return signed ? (n | 0) : (n >>> 0);
  }
  function formatBase(n, base, signed) {
    const v = toInt32(n, signed);
    if (base === 10) return String(v);
    const u = v >>> 0;
    const s = u.toString(base).toUpperCase();
    return s;
  }
  function parseBaseNum(str, base) {
    const clean = str.trim().toUpperCase();
    const valid = base === 2 ? /^[01]+$/ : base === 8 ? /^[0-7]+$/ : base === 10 ? /^[0-9]+$/ : /^[0-9A-F]+$/;
    if (!valid.test(clean)) throw new Error('Syntax ERROR：' + base + '進数の表記が不正です');
    const v = parseInt(clean, base);
    if (!Number.isFinite(v) || v > 0xFFFFFFFF) throw new Error('Math ERROR：32ビット範囲外です');
    return v >>> 0;
  }
  function baseEval(src, defaultBase, signed) {
    const s = String(src || '').trim().replace(/[−－‐]/g, '-').replace(/＋/g, '+').replace(/[＊*×]/g, '*').replace(/[／\/÷]/g, '/');
    if (!s) throw new Error('Syntax ERROR：式がありません');
    const toks = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      const rest = s.slice(i);
      let m;
      if ((m = rest.match(/^(Not|Neg)\(/i))) { toks.push({ t: 'fn', v: m[1].toLowerCase() }); i += m[0].length; continue; }
      if ((m = rest.match(/^(xnor|xor|and|or)\b/i))) { toks.push({ t: 'op', v: m[1].toLowerCase() }); i += m[0].length; continue; }
      if ((m = rest.match(/^([dhbo])([0-9A-Fa-f]+)/))) {
        const b = { d: 10, h: 16, b: 2, o: 8 }[m[1]];
        toks.push({ t: 'num', v: parseBaseNum(m[2], b) }); i += m[0].length; continue;
      }
      if ((m = rest.match(/^[0-9A-Fa-f]+/))) {
        toks.push({ t: 'num', v: parseBaseNum(m[0], defaultBase) }); i += m[0].length; continue;
      }
      if ('+-*/()'.includes(c)) { toks.push({ t: 'op', v: c }); i++; continue; }
      throw new Error('Syntax ERROR：使えない文字「' + c + '」');
    }
    let p = 0;
    const peek = () => toks[p], take = () => toks[p++];
    const isOp = v => toks[p] && toks[p].t === 'op' && toks[p].v === v;
    function prim() {
      const t = take();
      if (!t) throw new Error('Syntax ERROR');
      if (t.t === 'num') return toInt32(t.v, signed);
      if (t.t === 'op' && t.v === '(') { const v = orOp(); if (isOp(')')) take(); return v; }
      if (t.t === 'fn') {
        const v = orOp(); if (isOp(')')) take();
        return t.v === 'not' ? toInt32(~v, signed) : toInt32(-v, signed);
      }
      throw new Error('Syntax ERROR');
    }
    function unary() {
      if (isOp('-')) { take(); return toInt32(-unary(), signed); }
      if (isOp('+')) { take(); return unary(); }
      return prim();
    }
    function mulDiv() {
      let v = unary();
      while (isOp('*') || isOp('/')) {
        const o = take().v, r = unary();
        if (o === '/' && r === 0) throw new Error('Math ERROR：0で割り算');
        v = o === '*' ? toInt32(Math.imul(v, r), signed) : toInt32(Math.trunc(v / r), signed);
      }
      return v;
    }
    function addSub() {
      let v = mulDiv();
      while (isOp('+') || isOp('-')) {
        const o = take().v, r = mulDiv();
        v = toInt32(o === '+' ? v + r : v - r, signed);
      }
      return v;
    }
    function andOp() {
      let v = addSub();
      while (isOp('and')) { take(); v = toInt32(v & addSub(), signed); }
      return v;
    }
    function orOp() {
      let v = andOp();
      while (isOp('or') || isOp('xor') || isOp('xnor')) {
        const o = take().v, r = andOp();
        v = toInt32(o === 'or' ? (v | r) : o === 'xor' ? (v ^ r) : ~(v ^ r), signed);
      }
      return v;
    }
    const res = orOp();
    if (p < toks.length) throw new Error('Syntax ERROR');
    return {
      value: toInt32(res, signed),
      dec: formatBase(res, 10, signed),
      hex: formatBase(res, 16, signed),
      bin: formatBase(res, 2, signed),
      oct: formatBase(res, 8, signed)
    };
  }

  // ---- 2. EQN（連立1次方程式2/3元・2次・3次方程式） ------------------------
  function fmtNum(v) {
    if (!Number.isFinite(v)) return 'Error';
    const r = Math.abs(v) < 1e-12 ? 0 : Number(v.toPrecision(10));
    return String(r);
  }
  function fmtComplex(re, im) {
    const r = Math.abs(re) < 1e-12 ? 0 : re;
    const i = Math.abs(im) < 1e-12 ? 0 : im;
    if (i === 0) return fmtNum(r);
    const iAbs = Math.abs(i);
    const iStr = (Math.abs(iAbs - 1) < 1e-12 ? '' : fmtNum(iAbs)) + 'i';
    if (r === 0) return (i < 0 ? '-' : '') + iStr;
    return fmtNum(r) + (i < 0 ? '-' : '+') + iStr;
  }
  function solveEqn(type, c) {
    if (type === 'sim2') {
      // [a1,b1,c1, a2,b2,c2]
      const [a1, b1, d1, a2, b2, d2] = c;
      const det = a1 * b2 - a2 * b1;
      if (Math.abs(det) < 1e-15) throw new Error('Math ERROR：解が一意に定まりません');
      const x = (d1 * b2 - d2 * b1) / det;
      const y = (a1 * d2 - a2 * d1) / det;
      return [{ name: 'X', re: x, im: 0, text: fmtNum(x) }, { name: 'Y', re: y, im: 0, text: fmtNum(y) }];
    }
    if (type === 'sim3') {
      // 3x3 ガウス消去（ピボット選択付き）
      const m = [
        [c[0], c[1], c[2], c[3]],
        [c[4], c[5], c[6], c[7]],
        [c[8], c[9], c[10], c[11]]
      ];
      for (let col = 0; col < 3; col++) {
        let piv = col;
        for (let r = col + 1; r < 3; r++) if (Math.abs(m[r][col]) > Math.abs(m[piv][col])) piv = r;
        if (Math.abs(m[piv][col]) < 1e-15) throw new Error('Math ERROR：解が一意に定まりません');
        [m[col], m[piv]] = [m[piv], m[col]];
        const div = m[col][col];
        for (let j = col; j < 4; j++) m[col][j] /= div;
        for (let r = 0; r < 3; r++) {
          if (r === col) continue;
          const f = m[r][col];
          for (let j = col; j < 4; j++) m[r][j] -= f * m[col][j];
        }
      }
      return ['X', 'Y', 'Z'].map((name, idx) => ({ name, re: m[idx][3], im: 0, text: fmtNum(m[idx][3]) }));
    }
    if (type === 'quad') {
      const [a, b, d] = c;
      if (a === 0) throw new Error('Math ERROR：a は 0 以外に');
      const disc = b * b - 4 * a * d;
      if (disc >= 0) {
        const sd = Math.sqrt(disc);
        const x1 = (-b + sd) / (2 * a), x2 = (-b - sd) / (2 * a);
        return [
          { name: 'X1', re: x1, im: 0, text: fmtNum(x1) },
          { name: 'X2', re: x2, im: 0, text: fmtNum(x2) }
        ];
      }
      const re = -b / (2 * a), im = Math.sqrt(-disc) / (2 * a);
      return [
        { name: 'X1', re, im, text: fmtComplex(re, im) },
        { name: 'X2', re, im: -im, text: fmtComplex(re, -im) }
      ];
    }
    if (type === 'cubic') {
      const [a, b, d, e] = c;
      if (a === 0) throw new Error('Math ERROR：a は 0 以外に');
      const p = (3 * a * d - b * b) / (3 * a * a);
      const q = (2 * b * b * b - 9 * a * b * d + 27 * a * a * e) / (27 * a * a * a);
      const shift = -b / (3 * a);
      const disc = (q / 2) ** 2 + (p / 3) ** 3;
      if (disc > 1e-14) {
        const sd = Math.sqrt(disc);
        const u = Math.cbrt(-q / 2 + sd), v = Math.cbrt(-q / 2 - sd);
        const x1 = u + v + shift;
        const re = -(u + v) / 2 + shift;
        const im = (Math.sqrt(3) / 2) * Math.abs(u - v);
        return [
          { name: 'X1', re: x1, im: 0, text: fmtNum(x1) },
          { name: 'X2', re, im, text: fmtComplex(re, im) },
          { name: 'X3', re, im: -im, text: fmtComplex(re, -im) }
        ];
      }
      if (Math.abs(disc) <= 1e-14) {
        const u = Math.cbrt(-q / 2);
        const x1 = 2 * u + shift, x2 = -u + shift;
        return [
          { name: 'X1', re: x1, im: 0, text: fmtNum(x1) },
          { name: 'X2', re: x2, im: 0, text: fmtNum(x2) },
          { name: 'X3', re: x2, im: 0, text: fmtNum(x2) }
        ];
      }
      const r = Math.sqrt(-p / 3);
      const phi = Math.acos(Math.max(-1, Math.min(1, (-q / 2) / (r * r * r))));
      const xs = [0, 1, 2].map(k => 2 * r * Math.cos((phi + 2 * Math.PI * k) / 3) + shift);
      return xs.map((x, idx) => ({ name: 'X' + (idx + 1), re: x, im: 0, text: fmtNum(x) }));
    }
    throw new Error('不明な方程式タイプ');
  }

  // ---- 3. TABLE（関数式 f(X) からの数値表・最大 200 行） -------------------
  function buildTable(expr, start, end, step, ctx) {
    if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(step) || step === 0) {
      throw new Error('Range ERROR：Start/End/Step を確認してください');
    }
    if ((end - start) * step < 0) throw new Error('Range ERROR：Step の符号が範囲と合いません');
    const count = Math.floor((end - start) / step + 1e-12) + 1;
    if (count > 200) throw new Error('Range ERROR：200 行を超えています（' + count + '行）');
    const E = root.FxEngine;
    const rows = [];
    const vars = Object.assign({}, ctx.vars);
    const subCtx = Object.assign({}, ctx, { vars });
    for (let i = 0; i < count; i++) {
      const x = Number((start + i * step).toPrecision(12));
      vars.X = x;
      let y = null, err = null;
      try { y = E.evaluate(expr, subCtx).value; } catch (e) { err = e.kind || 'Error'; }
      rows.push({ x, y, err });
    }
    return rows;
  }

  // ---- 4. RECUR（漸化式・数列テーブル・最大 200 行） -----------------------
  // type: 'a1' (an+1 = f(A, N)), 'a2' (an+2 = f(B, A, N) where B=an+1, A=an), 'an' (an = f(N))
  function buildRecur(type, expr, start, end, a0, a1, ctx) {
    start = Math.round(start); end = Math.round(end);
    if (start < 0 || end < start || end - start + 1 > 200) throw new Error('Range ERROR：範囲は 0 以上・200 行以内です');
    const E = root.FxEngine;
    const vars = Object.assign({}, ctx.vars);
    const subCtx = Object.assign({}, ctx, { vars });
    const rows = [];
    let sum = 0;
    if (type === 'an') {
      for (let n = start; n <= end; n++) {
        vars.N = n;
        const val = E.evaluate(expr, subCtx).value;
        sum += val;
        rows.push({ n, a: val, sum });
      }
      return rows;
    }
    if (type === 'a1') {
      let cur = a0;
      for (let n = start; n <= end; n++) {
        sum += cur;
        rows.push({ n, a: cur, sum });
        if (n < end) {
          vars.A = cur; vars.N = n;
          cur = E.evaluate(expr, subCtx).value;
        }
      }
      return rows;
    }
    // type === 'a2'
    let p0 = a0, p1 = a1;
    for (let n = start; n <= end; n++) {
      const cur = n === start ? p0 : n === start + 1 ? p1 : p1;
      sum += cur;
      rows.push({ n, a: cur, sum });
      if (n >= start + 1 && n < end) {
        vars.A = p0; vars.B = p1; vars.N = n - 1;
        const nxt = E.evaluate(expr, subCtx).value;
        p0 = p1; p1 = nxt;
      }
    }
    return rows;
  }

  // ---- 5. SD（1 変数統計計算・正規分布確率 P/Q/R） -------------------------
  function erf(x) {
    const sgn = x < 0 ? -1 : 1;
    const a = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * a);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
    return sgn * y;
  }
  function normalProb(t) {
    const P = 0.5 * (1 + erf(t / Math.SQRT2));
    const R = 1 - P;
    const Q = Math.abs(P - 0.5);
    return { P, Q, R };
  }
  function calcSD(pairs) {
    // pairs: [{ x, f }]
    let n = 0, sx = 0, sx2 = 0, minX = Infinity, maxX = -Infinity;
    for (const d of pairs) {
      const f = d.f == null ? 1 : d.f;
      if (!Number.isFinite(d.x) || !Number.isFinite(f) || f <= 0) continue;
      n += f; sx += d.x * f; sx2 += d.x * d.x * f;
      if (d.x < minX) minX = d.x;
      if (d.x > maxX) maxX = d.x;
    }
    if (n <= 0) throw new Error('Math ERROR：データがありません');
    const mean = sx / n;
    const varPop = Math.max(0, sx2 / n - mean * mean);
    const sigma = Math.sqrt(varPop);
    const s = n > 1 ? Math.sqrt(Math.max(0, (sx2 - n * mean * mean) / (n - 1))) : NaN;
    return { n, sx, sx2, mean, sigma, s, minX, maxX, normalProb };
  }

  // ---- 6. REG（2 変数統計・6 種回帰計算） ---------------------------------
  // regType: 'lin' | 'log' | 'exp' | 'pwr' | 'inv' | 'quad'
  function calcREG(pairs, regType) {
    // pairs: [{ x, y, f }]
    let n = 0, sx = 0, sx2 = 0, sy = 0, sy2 = 0, sxy = 0;
    const pts = [];
    for (const d of pairs) {
      const f = d.f == null ? 1 : d.f;
      if (!Number.isFinite(d.x) || !Number.isFinite(d.y) || !Number.isFinite(f) || f <= 0) continue;
      let tx = d.x, ty = d.y;
      if (regType === 'log') { if (tx <= 0) throw new Error('Math ERROR：x > 0 が必要'); tx = Math.log(tx); }
      else if (regType === 'exp') { if (ty <= 0) throw new Error('Math ERROR：y > 0 が必要'); ty = Math.log(ty); }
      else if (regType === 'pwr') { if (tx <= 0 || ty <= 0) throw new Error('Math ERROR：x,y > 0 が必要'); tx = Math.log(tx); ty = Math.log(ty); }
      else if (regType === 'inv') { if (tx === 0) throw new Error('Math ERROR：x ≠ 0 が必要'); tx = 1 / tx; }
      n += f; sx += tx * f; sx2 += tx * tx * f; sy += ty * f; sy2 += ty * ty * f; sxy += tx * ty * f;
      pts.push({ x: d.x, y: d.y, tx, ty, f });
    }
    if (n < (regType === 'quad' ? 3 : 2)) throw new Error('Math ERROR：データ数が不足しています');
    const mx = sx / n, my = sy / n;
    const sxx = sx2 - n * mx * mx, syy = sy2 - n * my * my, sxyc = sxy - n * mx * my;
    const sigmaX = Math.sqrt(Math.max(0, sxx / n)), sX = Math.sqrt(Math.max(0, sxx / (n - 1)));
    const sigmaY = Math.sqrt(Math.max(0, syy / n)), sY = Math.sqrt(Math.max(0, syy / (n - 1)));

    if (regType === 'quad') {
      let sx3 = 0, sx4 = 0, sx2y = 0;
      for (const p of pts) {
        sx3 += p.tx ** 3 * p.f; sx4 += p.tx ** 4 * p.f; sx2y += p.tx * p.tx * p.ty * p.f;
      }
      const sol = solveEqn('sim3', [
        n, sx, sx2, sy,
        sx, sx2, sx3, sxy,
        sx2, sx3, sx4, sx2y
      ]);
      const A = sol[0].re, B = sol[1].re, C = sol[2].re;
      return {
        regType, n, mx, my, sigmaX, sX, sigmaY, sY, sx, sy, sx2, sy2, sxy,
        A, B, C, r: NaN,
        predictY: x => A + B * x + C * x * x
      };
    }
    if (Math.abs(sxx) < 1e-15) throw new Error('Math ERROR：X のばらつきが 0 です');
    const bLin = sxyc / sxx;
    const aLin = my - bLin * mx;
    const r = (sxx > 0 && syy > 0) ? sxyc / Math.sqrt(sxx * syy) : NaN;
    let A = aLin, B = bLin;
    if (regType === 'exp' || regType === 'pwr') A = Math.exp(aLin);
    const predictY = x => {
      if (regType === 'lin') return A + B * x;
      if (regType === 'log') return A + B * Math.log(x);
      if (regType === 'exp') return A * Math.exp(B * x);
      if (regType === 'pwr') return A * Math.pow(x, B);
      if (regType === 'inv') return A + B / x;
      return NaN;
    };
    const predictX = y => {
      if (regType === 'lin') return (y - A) / B;
      if (regType === 'log') return Math.exp((y - A) / B);
      if (regType === 'exp') return Math.log(y / A) / B;
      if (regType === 'pwr') return Math.pow(y / A, 1 / B);
      if (regType === 'inv') return B / (y - A);
      return NaN;
    };
    return { regType, n, mx, my, sigmaX, sX, sigmaY, sY, sx, sy, sx2, sy2, sxy, A, B, r, predictY, predictX };
  }

  // ---- UI ダイアログ群（フォーム共通ルール FxDialog 準拠） -----------------
  function openBaseN(env) {
    const D = root.FxDialog, h = D.h;
    const st = env.getState('baseN', { base: 10, signed: true, expr: '' });
    const exprIn = h('input', { class: 'sl-name', type: 'text', value: st.expr || '', placeholder: '例: FF + 1A / 1010 and 1100 / Not(5)', autocomplete: 'off' });
    const outBox = h('div', { class: 'mode-out' });
    const baseBtns = {};
    const signBtn = h('button', { type: 'button', class: 'dlg-btn', text: st.signed ? '符号付き（Signed）' : '符号なし（Unsigned）' });

    const calc = () => {
      st.expr = exprIn.value; env.save();
      if (!st.expr.trim()) { outBox.innerHTML = '<div class="mode-note">式を入れて「計算」を押してください（接頭辞 d/h/b/o、and/or/xor/xnor、Not(、Neg( 対応）</div>'; return; }
      try {
        const r = baseEval(st.expr, st.base, st.signed);
        env.setAns(r.value);
        outBox.innerHTML =
          '<div class="mode-kv"><b>DEC (10進)</b><span>' + r.dec + '</span></div>' +
          '<div class="mode-kv"><b>HEX (16進)</b><span>' + r.hex + '</span></div>' +
          '<div class="mode-kv"><b>OCT (8進)</b><span>' + r.oct + '</span></div>' +
          '<div class="mode-kv"><b>BIN (2進)</b><span>' + r.bin + '</span></div>';
      } catch (e) {
        outBox.innerHTML = '<div class="mode-err">' + e.message + '</div>';
      }
    };
    const seg = h('div', { class: 'lo-seg' }, [[10, 'DEC'], [16, 'HEX'], [2, 'BIN'], [8, 'OCT']].map(([b, lb]) => {
      const btn = h('button', { type: 'button', class: st.base === b ? 'on' : '', text: lb, onclick: () => {
        st.base = b;
        Object.entries(baseBtns).forEach(([k, el]) => el.classList.toggle('on', Number(k) === b));
        calc();
      } });
      baseBtns[b] = btn; return btn;
    }));
    signBtn.onclick = () => { st.signed = !st.signed; signBtn.textContent = st.signed ? '符号付き（Signed）' : '符号なし（Unsigned）'; calc(); };
    const opBar = h('div', { class: 'mode-ops' }, ['and ', 'or ', 'xor ', 'xnor ', 'Not(', 'Neg(', 'h', 'b', 'o', 'd'].map(op =>
      h('button', { type: 'button', class: 'mini', text: op.trim(), onclick: () => { exprIn.value += op; exprIn.focus(); } })
    ));
    exprIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); calc(); } });
    D.open({
      title: 'BASE-N（n進計算）', width: 520,
      body: h('div', { class: 'lo-form' }, [
        h('div', {}, [h('h4', { text: '入力の基数' }), seg]),
        h('div', { style: 'display:flex;gap:8px;align-items:center' }, [signBtn]),
        h('div', {}, [h('h4', { text: '計算式' }), exprIn, opBar]),
        outBox
      ]),
      buttons: [{ label: '閉じる' }, { label: '計算', kind: 'primary', onClick: () => { calc(); return false; } }]
    });
    calc();
  }

  function openEqn(env) {
    const D = root.FxDialog, h = D.h;
    const st = env.getState('eqn', { type: 'quad', vals: {} });
    const specs = {
      sim2: { label: '2元連立1次', desc: 'a₁X + b₁Y = c₁ ／ a₂X + b₂Y = c₂', fields: ['a1', 'b1', 'c1', 'a2', 'b2', 'c2'], cols: 3 },
      sim3: { label: '3元連立1次', desc: 'aₙX + bₙY + cₙZ = dₙ（3式）', fields: ['a1', 'b1', 'c1', 'd1', 'a2', 'b2', 'c2', 'd2', 'a3', 'b3', 'c3', 'd3'], cols: 4 },
      quad: { label: '2次方程式', desc: 'aX² + bX + c = 0', fields: ['a', 'b', 'c'], cols: 3 },
      cubic: { label: '3次方程式', desc: 'aX³ + bX² + cX + d = 0', fields: ['a', 'b', 'c', 'd'], cols: 4 }
    };
    const formHost = h('div');
    const outBox = h('div', { class: 'mode-out' });
    const typeBtns = {};
    let inputs = [];

    const solve = () => {
      const sp = specs[st.type];
      const nums = inputs.map(inp => Number(inp.value || 0));
      st.vals[st.type] = nums; env.save();
      try {
        const res = solveEqn(st.type, nums);
        if (res[0] && res[0].im === 0) env.setAns(res[0].re);
        outBox.innerHTML = res.map(r => '<div class="mode-kv"><b>' + r.name + '</b><span>' + r.text + '</span></div>').join('');
      } catch (e) {
        outBox.innerHTML = '<div class="mode-err">' + e.message + '</div>';
      }
    };
    const renderFields = () => {
      const sp = specs[st.type];
      const saved = st.vals[st.type] || [];
      inputs = [];
      formHost.innerHTML = '';
      formHost.append(h('p', { class: 'mode-note', text: sp.desc }));
      const grid = h('div', { class: 'mode-grid', style: 'grid-template-columns:repeat(' + sp.cols + ',1fr)' });
      sp.fields.forEach((f, idx) => {
        const inp = h('input', { type: 'text', inputmode: 'decimal', value: saved[idx] ?? '', placeholder: f });
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); solve(); } });
        inputs.push(inp);
        grid.append(h('label', { class: 'mode-cell' }, [h('span', { text: f }), inp]));
      });
      formHost.append(grid);
      outBox.innerHTML = '';
    };
    const seg = h('div', { class: 'lo-seg' }, Object.entries(specs).map(([k, sp]) => {
      const btn = h('button', { type: 'button', class: st.type === k ? 'on' : '', text: sp.label, onclick: () => {
        st.type = k;
        Object.entries(typeBtns).forEach(([kk, el]) => el.classList.toggle('on', kk === k));
        renderFields();
      } });
      typeBtns[k] = btn; return btn;
    }));
    renderFields();
    D.open({
      title: 'EQN（方程式計算）', width: 540,
      body: h('div', { class: 'lo-form' }, [seg, formHost, outBox]),
      buttons: [{ label: '閉じる' }, { label: '解く', kind: 'primary', onClick: () => { solve(); return false; } }]
    });
  }

  function openTable(env) {
    const D = root.FxDialog, h = D.h;
    const st = env.getState('table', { expr: 'X²-1', start: 1, end: 5, step: 1 });
    const exprIn = h('input', { class: 'sl-name', type: 'text', value: st.expr, placeholder: '例: X²-1 / sin(X)' });
    const sIn = h('input', { type: 'text', inputmode: 'decimal', value: String(st.start) });
    const eIn = h('input', { type: 'text', inputmode: 'decimal', value: String(st.end) });
    const stIn = h('input', { type: 'text', inputmode: 'decimal', value: String(st.step) });
    const outBox = h('div', { class: 'mode-out' });

    const run = () => {
      st.expr = exprIn.value.trim();
      st.start = Number(sIn.value); st.end = Number(eIn.value); st.step = Number(stIn.value);
      env.save();
      try {
        const rows = buildTable(st.expr, st.start, st.end, st.step, env.ctx());
        const trs = rows.map(r => '<tr><td>' + fmtNum(r.x) + '</td><td>' + (r.err || env.fmt(r.y)) + '</td></tr>').join('');
        outBox.innerHTML = '<div class="mode-tbl-wrap"><table class="mode-tbl"><thead><tr><th>X</th><th>f(X)</th></tr></thead><tbody>' + trs + '</tbody></table></div>';
      } catch (e) {
        outBox.innerHTML = '<div class="mode-err">' + e.message + '</div>';
      }
    };
    const rangeGrid = h('div', { class: 'mode-grid', style: 'grid-template-columns:repeat(3,1fr)' }, [
      h('label', { class: 'mode-cell' }, [h('span', { text: 'Start' }), sIn]),
      h('label', { class: 'mode-cell' }, [h('span', { text: 'End' }), eIn]),
      h('label', { class: 'mode-cell' }, [h('span', { text: 'Step' }), stIn])
    ]);
    D.open({
      title: 'TABLE（数値テーブル）', width: 520,
      body: h('div', { class: 'lo-form' }, [
        h('div', {}, [h('h4', { text: '関数式 f(X)（変数 X を使用）' }), exprIn]),
        rangeGrid, outBox
      ]),
      buttons: [{ label: '閉じる' }, { label: 'テーブル作成', kind: 'primary', onClick: () => { run(); return false; } }]
    });
    run();
  }

  function openRecur(env) {
    const D = root.FxDialog, h = D.h;
    const st = env.getState('recur', { type: 'a1', expr: '2×A+1', start: 1, end: 10, a0: 1, a1: 1 });
    const types = [
      ['a1', 'a(n+1) = f(A, N)'],
      ['a2', 'a(n+2) = f(B, A, N)'],
      ['an', 'a(n) = f(N)']
    ];
    const exprIn = h('input', { class: 'sl-name', type: 'text', value: st.expr, placeholder: 'A=a(n), B=a(n+1), N=n' });
    const sIn = h('input', { type: 'text', inputmode: 'numeric', value: String(st.start) });
    const eIn = h('input', { type: 'text', inputmode: 'numeric', value: String(st.end) });
    const a0In = h('input', { type: 'text', inputmode: 'decimal', value: String(st.a0) });
    const a1In = h('input', { type: 'text', inputmode: 'decimal', value: String(st.a1) });
    const note = h('p', { class: 'mode-note' });
    const outBox = h('div', { class: 'mode-out' });
    const tBtns = {};
    const updateNote = () => {
      note.textContent = st.type === 'a1' ? '式には A（=a(n)）と N（=n）を使えます。初項は a(Start)。'
        : st.type === 'a2' ? '式には B（=a(n+1)）、A（=a(n)）、N（=n）を使えます。初項は a(Start), a(Start+1)。'
        : '式には N（=n）を使えます。';
      a0In.parentElement.hidden = st.type === 'an';
      a1In.parentElement.hidden = st.type !== 'a2';
    };
    const run = () => {
      st.expr = exprIn.value.trim();
      st.start = Number(sIn.value); st.end = Number(eIn.value);
      st.a0 = Number(a0In.value || 0); st.a1 = Number(a1In.value || 0);
      env.save();
      try {
        const rows = buildRecur(st.type, st.expr, st.start, st.end, st.a0, st.a1, env.ctx());
        const trs = rows.map(r => '<tr><td>' + r.n + '</td><td>' + env.fmt(r.a) + '</td><td>' + env.fmt(r.sum) + '</td></tr>').join('');
        outBox.innerHTML = '<div class="mode-tbl-wrap"><table class="mode-tbl"><thead><tr><th>n</th><th>a(n)</th><th>Σa(n)</th></tr></thead><tbody>' + trs + '</tbody></table></div>';
      } catch (e) {
        outBox.innerHTML = '<div class="mode-err">' + e.message + '</div>';
      }
    };
    const seg = h('div', { class: 'lo-seg' }, types.map(([k, lb]) => {
      const btn = h('button', { type: 'button', class: st.type === k ? 'on' : '', text: lb, onclick: () => {
        st.type = k; Object.entries(tBtns).forEach(([kk, el]) => el.classList.toggle('on', kk === k)); updateNote();
      } });
      tBtns[k] = btn; return btn;
    }));
    const grid = h('div', { class: 'mode-grid', style: 'grid-template-columns:repeat(4,1fr)' }, [
      h('label', { class: 'mode-cell' }, [h('span', { text: 'Start' }), sIn]),
      h('label', { class: 'mode-cell' }, [h('span', { text: 'End' }), eIn]),
      h('label', { class: 'mode-cell' }, [h('span', { text: '初項1' }), a0In]),
      h('label', { class: 'mode-cell' }, [h('span', { text: '初項2' }), a1In])
    ]);
    updateNote();
    D.open({
      title: 'RECUR（数列・漸化式）', width: 540,
      body: h('div', { class: 'lo-form' }, [seg, note, exprIn, grid, outBox]),
      buttons: [{ label: '閉じる' }, { label: '作成', kind: 'primary', onClick: () => { run(); return false; } }]
    });
    run();
  }

  function openSD(env) {
    const D = root.FxDialog, h = D.h;
    const st = env.getState('sd', { freqOn: false, raw: '10\n12\n15\n18\n20', tVal: '' });
    const ta = h('textarea', { class: 'result-text', rows: 6, placeholder: '1行に1データ（度数ONなら 値,度数）' });
    ta.value = st.raw || '';
    const freqBtn = h('button', { type: 'button', class: 'dlg-btn', text: '度数 FREQ：' + (st.freqOn ? 'ON' : 'OFF') });
    const tIn = h('input', { type: 'text', inputmode: 'decimal', value: st.tVal || '', placeholder: '任意の値 x（正規分布 P/Q/R 算出）', style: 'width:100%' });
    const outBox = h('div', { class: 'mode-out' });

    const parseRows = () => ta.value.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
      const p = l.split(/[,\t\s]+/);
      return { x: Number(p[0]), f: st.freqOn && p[1] !== undefined ? Number(p[1]) : 1 };
    });
    const run = () => {
      st.raw = ta.value; st.tVal = tIn.value; env.save();
      try {
        const r = calcSD(parseRows());
        env.setAns(r.mean);
        let extra = '';
        if (tIn.value.trim() !== '' && Number.isFinite(Number(tIn.value)) && r.sigma > 0) {
          const tv = (Number(tIn.value) - r.mean) / r.sigma;
          const np = r.normalProb(tv);
          extra = '<div class="mode-kv"><b>標準化 t</b><span>' + fmtNum(tv) + '</span></div>' +
            '<div class="mode-kv"><b>P(t) / Q(t) / R(t)</b><span>' + fmtNum(np.P) + ' / ' + fmtNum(np.Q) + ' / ' + fmtNum(np.R) + '</span></div>';
        }
        outBox.innerHTML =
          '<div class="mode-kv"><b>データ数 n</b><span>' + fmtNum(r.n) + '</span></div>' +
          '<div class="mode-kv"><b>平均 x̄</b><span>' + env.fmt(r.mean) + '</span></div>' +
          '<div class="mode-kv"><b>母標準偏差 σx</b><span>' + env.fmt(r.sigma) + '</span></div>' +
          '<div class="mode-kv"><b>標本標準偏差 sx</b><span>' + (Number.isFinite(r.s) ? env.fmt(r.s) : '―') + '</span></div>' +
          '<div class="mode-kv"><b>Σx / Σx²</b><span>' + env.fmt(r.sx) + ' / ' + env.fmt(r.sx2) + '</span></div>' +
          '<div class="mode-kv"><b>最小 / 最大</b><span>' + env.fmt(r.minX) + ' / ' + env.fmt(r.maxX) + '</span></div>' + extra;
      } catch (e) {
        outBox.innerHTML = '<div class="mode-err">' + e.message + '</div>';
      }
    };
    freqBtn.onclick = () => { st.freqOn = !st.freqOn; freqBtn.textContent = '度数 FREQ：' + (st.freqOn ? 'ON' : 'OFF'); run(); };
    D.open({
      title: 'SD（1変数統計計算）', width: 520,
      body: h('div', { class: 'lo-form' }, [
        h('div', { style: 'display:flex;gap:8px;align-items:center' }, [freqBtn]),
        h('div', {}, [h('h4', { text: '標本データ（1行1件。度数ON時は「値,度数」）' }), ta]),
        h('div', {}, [h('h4', { text: '正規分布確率（任意）' }), tIn]),
        outBox
      ]),
      buttons: [{ label: '閉じる' }, { label: '計算', kind: 'primary', onClick: () => { run(); return false; } }]
    });
    run();
  }

  function openREG(env) {
    const D = root.FxDialog, h = D.h;
    const st = env.getState('reg', { type: 'lin', freqOn: false, raw: '1,2.1\n2,3.9\n3,6.2\n4,8.0', estX: '', estY: '' });
    const types = [
      ['lin', '直線 A+Bx'], ['log', '対数 A+B lnX'], ['exp', '指数 Ae^(BX)'],
      ['pwr', 'べき乗 AX^B'], ['inv', '逆数 A+B/X'], ['quad', '2次 A+BX+CX²']
    ];
    const ta = h('textarea', { class: 'result-text', rows: 6, placeholder: '1行に X,Y（度数ONなら X,Y,度数）' });
    ta.value = st.raw || '';
    const freqBtn = h('button', { type: 'button', class: 'dlg-btn', text: '度数 FREQ：' + (st.freqOn ? 'ON' : 'OFF') });
    const estXIn = h('input', { type: 'text', inputmode: 'decimal', value: st.estX || '', placeholder: 'X → 推定ŷ' });
    const estYIn = h('input', { type: 'text', inputmode: 'decimal', value: st.estY || '', placeholder: 'Y → 推定x̂' });
    const outBox = h('div', { class: 'mode-out' });
    const tBtns = {};

    const parseRows = () => ta.value.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
      const p = l.split(/[,\t\s]+/);
      return { x: Number(p[0]), y: Number(p[1]), f: st.freqOn && p[2] !== undefined ? Number(p[2]) : 1 };
    });
    const run = () => {
      st.raw = ta.value; st.estX = estXIn.value; st.estY = estYIn.value; env.save();
      try {
        const r = calcREG(parseRows(), st.type);
        env.setAns(r.A);
        let html =
          '<div class="mode-kv"><b>n</b><span>' + fmtNum(r.n) + '</span></div>' +
          '<div class="mode-kv"><b>A / B' + (st.type === 'quad' ? ' / C' : '') + '</b><span>' + env.fmt(r.A) + ' / ' + env.fmt(r.B) + (st.type === 'quad' ? ' / ' + env.fmt(r.C) : '') + '</span></div>';
        if (Number.isFinite(r.r)) html += '<div class="mode-kv"><b>相関係数 r</b><span>' + env.fmt(r.r) + '</span></div>';
        html += '<div class="mode-kv"><b>x̄ / ȳ</b><span>' + env.fmt(r.mx) + ' / ' + env.fmt(r.my) + '</span></div>' +
          '<div class="mode-kv"><b>σx / σy</b><span>' + env.fmt(r.sigmaX) + ' / ' + env.fmt(r.sigmaY) + '</span></div>';
        if (estXIn.value.trim() !== '' && Number.isFinite(Number(estXIn.value))) {
          html += '<div class="mode-kv"><b>推定 ŷ（X=' + estXIn.value + '）</b><span>' + env.fmt(r.predictY(Number(estXIn.value))) + '</span></div>';
        }
        if (r.predictX && estYIn.value.trim() !== '' && Number.isFinite(Number(estYIn.value))) {
          html += '<div class="mode-kv"><b>推定 x̂（Y=' + estYIn.value + '）</b><span>' + env.fmt(r.predictX(Number(estYIn.value))) + '</span></div>';
        }
        outBox.innerHTML = html;
      } catch (e) {
        outBox.innerHTML = '<div class="mode-err">' + e.message + '</div>';
      }
    };
    const seg = h('div', { class: 'lo-seg' }, types.map(([k, lb]) => {
      const btn = h('button', { type: 'button', class: st.type === k ? 'on' : '', text: lb, onclick: () => {
        st.type = k; Object.entries(tBtns).forEach(([kk, el]) => el.classList.toggle('on', kk === k)); run();
      } });
      tBtns[k] = btn; return btn;
    }));
    freqBtn.onclick = () => { st.freqOn = !st.freqOn; freqBtn.textContent = '度数 FREQ：' + (st.freqOn ? 'ON' : 'OFF'); run(); };
    const estGrid = h('div', { class: 'mode-grid', style: 'grid-template-columns:repeat(2,1fr)' }, [
      h('label', { class: 'mode-cell' }, [h('span', { text: 'X から ŷ を推定' }), estXIn]),
      h('label', { class: 'mode-cell' }, [h('span', { text: 'Y から x̂ を推定' }), estYIn])
    ]);
    D.open({
      title: 'REG（2変数統計・回帰計算）', width: 540,
      body: h('div', { class: 'lo-form' }, [seg, freqBtn, ta, estGrid, outBox]),
      buttons: [{ label: '閉じる' }, { label: '計算', kind: 'primary', onClick: () => { run(); return false; } }]
    });
    run();
  }

  const api = { baseEval, formatBase, solveEqn, buildTable, buildRecur, calcSD, calcREG, normalProb, openBaseN, openEqn, openTable, openRecur, openSD, openREG };
  root.FxModes = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
