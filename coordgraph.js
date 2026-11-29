// 測量座標グラフ（液晶内リアルタイム表示・拡大表示。X＝北↑、Y＝東→、実縮尺 1:1）
(function (root) {
  'use strict';

  const SURVEY_PROGS = new Set([
    'HOUSYA', 'GYAKU', 'SOKUSET', 'TRV', 'KOUSAT', 'SUISEN', 'MENSEK',
    'KAIHOU', 'NINI', 'KANSOKU', 'TYOKUSEN', 'KYOKUSEN'
  ]);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = v => Number.isFinite(Number(v)) ? Number(v) : null;
  const f3 = v => Number.isFinite(v) ? Number(v).toFixed(3) : '';
  const f1 = v => Number.isFinite(v) ? (Math.abs(v) >= 100 ? v.toFixed(1) : v.toFixed(2)) : '';
  const normLbl = s => String(s || '').normalize('NFKC').toUpperCase().trim().replace(/^-+|-+$/g, '');

  function isSurveyProg(name) {
    return SURVEY_PROGS.has(String(name || '').toUpperCase());
  }

  // きりのよい目盛り間隔（1・2・5 × 10^k）
  function niceStep(span, targetTicks) {
    if (!Number.isFinite(span) || span <= 0) return 1;
    const raw = span / Math.max(2, targetTicks || 4);
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    for (const m of [1, 2, 5, 10]) if (m * p >= raw) return m * p;
    return 10 * p;
  }

  function fmtTick(v, step) {
    if (Math.abs(v) < 1e-9) return '0';
    const dec = step < 0.01 ? 3 : step < 0.1 ? 2 : step < 1 ? 1 : 0;
    return v.toFixed(dec);
  }

  // 実行中プログラムの座標・測線を自動記録するトラッカー
  function createTracker(progName) {
    const mainProg = String(progName || '').toUpperCase();
    const state = {
      prog: mainProg,
      points: [],     // { id, label, x, y, role: 'station'|'known'|'target'|'accent'|'vertex' }
      lines: [],      // { from, to, style: 'solid'|'dash'|'base'|'poly', label }
      polygons: [],   // [ [{x,y}, ...], ... ]
      note: '',
      latest: null,   // { label, x, y }
      _seq: 0,
      _stId: null,
      _bsId: null,
      _in: {},
      _oxVar: null,
      _oyVar: null,
      _bxVar: null,
      _byVar: null,
      _trvChain: [],
      _polyPts: [],
      _tmpX: null,
      _suisenPx: null,
      _suisenPy: null,
      _lastLabel: ''
    };

    const byId = id => state.points.find(p => p.id === id);
    const distPts = (a, b) => (a && b) ? Math.hypot(b.x - a.x, b.y - a.y) : null;
    function upsert(id, label, x, y, role) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      let p = byId(id);
      if (p) { p.label = label; p.x = x; p.y = y; p.role = role || p.role; }
      else { p = { id, label, x, y, role: role || 'target' }; state.points.push(p); }
      state.latest = { label, x, y };
      return p;
    }
    function addLine(from, to, style, label) {
      if (!from || !to || from === to) return;
      const ex = state.lines.find(l => l.from === from && l.to === to && l.style === style);
      if (ex) { if (label) ex.label = label; return; }
      state.lines.push({ from, to, style: style || 'solid', label: label || '' });
    }
    function lastResultLabel(results) {
      if (!Array.isArray(results) || !results.length) return '';
      for (let i = results.length - 1; i >= 0; i--) {
        const r = results[i];
        if (r && !r.value && r.text) return normLbl(r.text);
      }
      return '';
    }
    function currentStation(vars) {
      const ox = state._oxVar ? num(vars[state._oxVar]) : (num(state._in.OX) !== null ? num(state._in.OX) : num(vars.U));
      const oy = state._oyVar ? num(vars[state._oyVar]) : (num(state._in.OY) !== null ? num(state._in.OY) : num(vars.V));
      return { ox, oy };
    }

    function onInput(ev, val, vars) {
      const pName = String((ev && ev.prog) || mainProg).toUpperCase();
      const lbl = normLbl(ev && ev.label);
      const tgt = ev && ev.target;
      state._lastLabel = lbl;
      const v = num(val);

      // どのプログラムでも OX/OY・BX/BY は実際に入力された値と代入先変数をそのまま使う（U,V 版と C,D 版の両対応）
      if (lbl === 'OX') { state._in.OX = v; if (tgt) state._oxVar = tgt; return; }
      if (lbl === 'OY') {
        state._in.OY = v; if (tgt) state._oyVar = tgt;
        const ox = state._in.OX !== undefined ? state._in.OX : (state._oxVar ? num(vars[state._oxVar]) : num(vars.U));
        if (ox !== null && v !== null) {
          const st = upsert('st0', 'O', ox, v, 'station');
          state._stId = st.id;
          if (state._bsId) addLine(state._stId, state._bsId, 'dash', 'BS');
          if ((pName === 'TRV' || pName === 'KAIHOU') && !state._trvChain.length) state._trvChain.push(st.id);
        }
        return;
      }
      if (lbl === 'BX') { state._in.BX = v; if (tgt) state._bxVar = tgt; return; }
      if (lbl === 'BY') {
        state._in.BY = v; if (tgt) state._byVar = tgt;
        const bx = state._in.BX !== undefined ? state._in.BX : (state._bxVar ? num(vars[state._bxVar]) : num(vars.A));
        if (bx !== null && v !== null) {
          const bs = upsert('bs0', 'BS', bx, v, 'known');
          state._bsId = bs.id;
          if (state._stId) addLine(state._stId, state._bsId, 'dash', 'BS');
        }
        return;
      }

      if (pName === 'HOUSYA' || pName === 'SOKUSET' || pName === 'TRV') {
        if (pName === 'SOKUSET' && lbl === 'PX') {
          state._in.PX = v;
        } else if (pName === 'SOKUSET' && (lbl === 'PY' || tgt === 'Y')) {
          const px = state._in.PX !== undefined ? state._in.PX : num(vars.X);
          const py = v !== null ? v : num(vars.Y);
          if (px !== null && py !== null) {
            const id = 'p' + (++state._seq);
            upsert(id, 'P' + state._seq, px, py, 'target');
            if (state._stId) addLine(state._stId, id, 'solid', '');
          }
        }
      } else if (pName === 'GYAKU') {
        if (lbl === 'X1') state._in.X1 = v;
        else if (lbl === 'Y1') {
          const x1 = state._in.X1 !== undefined ? state._in.X1 : num(vars.U);
          upsert('p1', 'P1', x1, v !== null ? v : num(vars.V), 'station');
        } else if (lbl === 'X2') state._in.X2 = v;
        else if (lbl === 'Y2') {
          const x1 = state._in.X1 !== undefined ? state._in.X1 : num(vars.U);
          const y1 = num(vars.V);
          const x2 = state._in.X2 !== undefined ? state._in.X2 : num(vars.P);
          const y2 = v !== null ? v : num(vars.Q);
          if (!byId('p1')) upsert('p1', 'P1', x1, y1, 'station');
          upsert('p2', 'P2', x2, y2, 'target');
          addLine('p1', 'p2', 'solid', '');
        }
      } else if (pName === 'KOUSAT') {
        if (lbl === 'X1') state._in.X1 = v;
        else if (lbl === 'Y1') upsert('k1', 'P1', state._in.X1 !== undefined ? state._in.X1 : num(vars.E), v !== null ? v : num(vars.F), 'known');
        else if (lbl === 'X2') state._in.X2 = v;
        else if (lbl === 'Y2') {
          upsert('k2', 'P2', state._in.X2 !== undefined ? state._in.X2 : num(vars.G), v !== null ? v : num(vars.H), 'known');
          addLine('k1', 'k2', 'base', 'L1');
        } else if (lbl === 'X3') state._in.X3 = v;
        else if (lbl === 'Y3') upsert('k3', 'P3', state._in.X3 !== undefined ? state._in.X3 : num(vars.P), v !== null ? v : num(vars.Q), 'known');
        else if (lbl === 'X4') state._in.X4 = v;
        else if (lbl === 'Y4') {
          upsert('k4', 'P4', state._in.X4 !== undefined ? state._in.X4 : num(vars.R), v !== null ? v : num(vars.S), 'known');
          addLine('k3', 'k4', 'base', 'L2');
        }
      } else if (pName === 'SUISEN') {
        if (lbl === 'X1') state._in.X1 = v;
        else if (lbl === 'Y1') upsert('b1', 'P1', state._in.X1 !== undefined ? state._in.X1 : num(vars.U), v !== null ? v : num(vars.V), 'station');
        else if (lbl === 'X2') state._in.X2 = v;
        else if (lbl === 'Y2') {
          if (!byId('b1')) upsert('b1', 'P1', num(vars.U), num(vars.V), 'station');
          upsert('b2', 'P2', state._in.X2 !== undefined ? state._in.X2 : num(vars.P), v !== null ? v : num(vars.Q), 'known');
          addLine('b1', 'b2', 'base', '基準線');
        } else if (lbl === 'PX') {
          state._suisenPx = v;
        } else if (lbl === 'PY') {
          state._suisenPy = v;
          if (state._suisenPx !== null && v !== null) {
            const id = 'sp' + (++state._seq);
            upsert(id, 'P' + state._seq, state._suisenPx, v, 'target');
          }
        }
      } else if (pName === 'MENSEK') {
        if (lbl === 'TEN-SU') {
          state.points = []; state.lines = []; state.polygons = []; state._polyPts = []; state._seq = 0; state.note = '';
        } else if (lbl === 'X1') {
          state._in.X1 = v;
        } else if (lbl === 'Y1') {
          const x = state._in.X1 !== undefined ? state._in.X1 : num(vars.E);
          const y = v !== null ? v : num(vars.F);
          if (x !== null && y !== null) {
            state._polyPts = [{ x, y }];
            upsert('v1', '1', x, y, 'vertex');
          }
        } else if (lbl === 'PX') {
          state._in.PX = v;
        } else if (lbl === 'PY') {
          const x = state._in.PX !== undefined ? state._in.PX : num(vars.P);
          const y = v !== null ? v : num(vars.Q);
          if (x !== null && y !== null) {
            const idx = state._polyPts.length + 1;
            state._polyPts.push({ x, y });
            const id = 'v' + idx;
            upsert(id, String(idx), x, y, 'vertex');
            if (idx >= 2) addLine('v' + (idx - 1), id, 'poly', '');
            if (state._polyPts.length >= 3) state.polygons = [state._polyPts.slice()];
          }
        }
      } else if (pName === 'TYOKUSEN') {
        if (lbl === 'IP-Y') upsert('ip', 'IP', num(vars.T), v !== null ? v : num(vars.S), 'station');
        else if (lbl === 'Y') {
          upsert('p1', 'P', num(vars.X), v !== null ? v : num(vars.Y), 'target');
          if (byId('ip')) addLine('ip', 'p1', 'solid', '');
        }
      } else if (pName === 'KYOKUSEN') {
        if (lbl === 'TYUUSIN-Y') upsert('c0', '中心', num(vars.V), v !== null ? v : num(vars.W), 'station');
        else if (lbl === 'FY') {
          upsert('p1', 'P', num(vars.X), v !== null ? v : num(vars.Y), 'target');
          if (byId('c0')) addLine('c0', 'p1', 'dash', 'R');
        }
      } else if (pName === 'NINI') {
        if (lbl === 'KY') {
          const id = 'kn' + (++state._seq);
          upsert(id, 'K' + state._seq, num(vars.P), v !== null ? v : num(vars.Q), 'known');
        } else if (lbl === 'PY') {
          const id = 'tp' + (++state._seq);
          upsert(id, 'P' + state._seq, num(vars.X), v !== null ? v : num(vars.Y), 'target');
          if (byId('st0')) addLine('st0', id, 'solid', '');
        }
      }
    }

    function onPause(ev, vars, results) {
      const pName = String((ev && ev.prog) || mainProg).toUpperCase();
      const lbl = lastResultLabel(results);

      if (pName === 'HOUSYA' && lbl === 'Y') {
        const { ox, oy } = currentStation(vars);
        const x = num(vars.X), y = num(vars.Y);
        if (ox !== null && oy !== null && !byId('st0')) { upsert('st0', 'O', ox, oy, 'station'); state._stId = 'st0'; }
        if (x !== null && y !== null) {
          const id = 'p' + (++state._seq);
          const pt = upsert(id, 'P' + state._seq, x, y, 'target');
          const d = distPts(byId(state._stId), pt);
          if (state._stId) addLine(state._stId, id, 'solid', d !== null ? f1(d) + 'm' : '');
        }
      } else if (pName === 'GYAKU' && lbl === 'HD') {
        const p1 = byId('p1') || upsert('p1', 'P1', num(vars.U), num(vars.V), 'station');
        const p2 = byId('p2') || upsert('p2', 'P2', num(vars.P), num(vars.Q), 'target');
        const d = distPts(p1, p2);
        addLine('p1', 'p2', 'solid', d !== null ? f1(d) + 'm' : '');
        if (d !== null) state.note = 'HD ' + f3(d) + 'm';
      } else if (pName === 'HADI' && lbl === 'HD') {
        const { ox, oy } = currentStation(vars);
        const x = num(vars.X), y = num(vars.Y);
        if (ox !== null && oy !== null) { upsert('st0', 'O', ox, oy, 'station'); state._stId = 'st0'; }
        if (x !== null && y !== null) {
          const existing = state.points.find(p => Math.abs(p.x - x) < 1e-6 && Math.abs(p.y - y) < 1e-6);
          const id = existing ? existing.id : ('p' + (++state._seq));
          const pt = existing || upsert(id, 'P' + state._seq, x, y, 'target');
          const d = distPts(byId(state._stId), pt);
          if (state._stId) addLine(state._stId, id, 'solid', d !== null ? f1(d) + 'm' : '');
        }
      } else if ((pName === 'TRV' || pName === 'KAIHOU') && lbl === 'FY') {
        const { ox, oy } = currentStation(vars);
        const x = num(vars.X), y = num(vars.Y);
        // 現在の器械点が直前の求点と同じならその点から線をつなぐ（開放トラバース連動）
        let fromId = state._stId;
        if (ox !== null && oy !== null) {
          const match = state.points.find(p => Math.abs(p.x - ox) < 1e-6 && Math.abs(p.y - oy) < 1e-6);
          if (match) { match.role = 'station'; fromId = match.id; state._stId = match.id; }
          else { const st = upsert('st' + state._seq, 'O', ox, oy, 'station'); fromId = st.id; state._stId = st.id; }
        }
        if (x !== null && y !== null) {
          const id = 'p' + (++state._seq);
          const pt = upsert(id, 'P' + state._seq, x, y, 'target');
          const d = distPts(byId(fromId), pt);
          if (fromId) addLine(fromId, id, 'solid', d !== null ? f1(d) + 'm' : '');
        }
      } else if (pName === 'KOUSAT' && lbl === 'KY') {
        const kx = num(vars.X), ky = num(vars.Y);
        if (kx !== null && ky !== null) {
          upsert('kx', '交点K', kx, ky, 'accent');
          if (byId('k1')) addLine('k1', 'kx', 'dash', '');
          if (byId('k2')) addLine('k2', 'kx', 'dash', '');
          if (byId('k3')) addLine('k3', 'kx', 'dash', '');
          if (byId('k4')) addLine('k4', 'kx', 'dash', '');
          state.note = '交点 X=' + f3(kx) + ' Y=' + f3(ky);
        }
      } else if (pName === 'SUISEN' && lbl === 'AY') {
        const ax = num(vars.X), ay = num(vars.Y), n = num(vars.N);
        if (ax !== null && ay !== null) {
          const fid = 'ft' + state._seq;
          upsert(fid, '足' + state._seq, ax, ay, 'accent');
          const pid = 'sp' + state._seq;
          const sideLbl = n !== null ? (n < 0 ? '左' : '右') + f1(Math.abs(n)) + 'm' : '';
          if (byId(pid)) addLine(fid, pid, 'dash', sideLbl);
          if (byId('b1')) addLine('b1', fid, 'base', '');
        }
      } else if (pName === 'SUISEN' && lbl === 'Y') {
        const ex = num(vars.E), ey = num(vars.F), hx = num(vars.X), hy = num(vars.Y), n = num(vars.N);
        if (hx !== null && hy !== null) {
          const nSeq = ++state._seq;
          const bid = 'hb' + nSeq, hid = 'hk' + nSeq;
          if (ex !== null && ey !== null) upsert(bid, '基' + nSeq, ex, ey, 'accent');
          upsert(hid, '幅' + nSeq, hx, hy, 'target');
          const sideLbl = n !== null ? (n < 0 ? '左' : '右') + f1(Math.abs(n)) + 'm' : '';
          if (byId(bid)) addLine(bid, hid, 'dash', sideLbl);
        }
      } else if (pName === 'MENSEK' && (lbl === 'AREA(M2)' || lbl === 'SHUCHO(M)')) {
        if (state._polyPts.length >= 3) {
          addLine('v' + state._polyPts.length, 'v1', 'poly', '');
          state.polygons = [state._polyPts.slice()];
        }
        const area = Math.abs(num(vars.S) || 0) / 2, perim = num(vars.L) || 0;
        state.note = '面積 ' + f3(area) + '㎡ / 周長 ' + f3(perim) + 'm';
      } else if (pName === 'KANSOKU' && lbl === 'Y') {
        const { ox, oy } = currentStation(vars);
        const x = num(vars.X), y = num(vars.Y);
        if (!byId('st0') && ox !== null && oy !== null) { upsert('st0', 'O', ox, oy, 'station'); state._stId = 'st0'; }
        if (x !== null && y !== null) {
          const id = 'p' + (++state._seq);
          const pt = upsert(id, 'P' + state._seq, x, y, 'target');
          const d = distPts(byId(state._stId), pt);
          if (state._stId) addLine(state._stId, id, 'solid', d !== null ? f1(d) + 'm' : '');
        }
      } else if (pName === 'NINI' && lbl === 'OY') {
        upsert('st0', 'O', num(vars.U), num(vars.V), 'station');
        state._stId = 'st0';
        for (const p of state.points) if (p.role === 'known') addLine('st0', p.id, 'dash', '');
      }
    }

    function onDone(vars, results) {
      if (mainProg === 'MENSEK' && state._polyPts.length >= 3) {
        addLine('v' + state._polyPts.length, 'v1', 'poly', '');
        state.polygons = [state._polyPts.slice()];
      }
    }

    function snapshot() {
      return {
        prog: state.prog,
        points: state.points.map(p => ({ ...p })),
        lines: state.lines.map(l => ({ ...l })),
        polygons: state.polygons.map(pg => pg.map(pt => ({ ...pt }))),
        note: state.note,
        latest: state.latest ? { ...state.latest } : null
      };
    }

    return { onInput, onPause, onDone, snapshot };
  }

  // 共通のスケール計算（X=北↑、Y=東→、必ず 1:1 実縮尺）
  function computeMetrics(pts, plotW, plotH, zoom) {
    let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    let spanX = maxX - minX, spanY = maxY - minY;
    if (spanX < 1e-6 && spanY < 1e-6) { spanX = 10; spanY = 10; }
    else {
      const m = Math.max(spanX, spanY) * 0.18 || 1;
      spanX = Math.max(spanX, m * 2);
      spanY = Math.max(spanY, m * 2);
    }
    const baseCx = (minX + maxX) / 2, baseCy = (minY + maxY) / 2;
    const baseScale = Math.min(plotW / (spanY * 1.24), plotH / (spanX * 1.24));
    const scale = baseScale * (zoom || 1);
    return { baseCx, baseCy, baseScale, scale };
  }

  // SVG 座標グラフ生成（測量座標：X=北↑、Y=東→、1:1 等縮尺）
  function renderSvg(snap, opt) {
    opt = opt || {};
    const W = Math.max(120, Math.round(opt.width || 320));
    const H = Math.max(120, Math.round(opt.height || 240));
    const padL = 42, padR = 14, padT = 22, padB = 24;
    const plotW = Math.max(40, W - padL - padR), plotH = Math.max(40, H - padT - padB);
    const pts = (snap && snap.points) || [];
    const lines = (snap && snap.lines) || [];
    const polys = (snap && snap.polygons) || [];
    const dark = !!opt.dark;
    const bg = dark ? '#16181c' : '#eef4e4';
    const gridCol = dark ? '#2c313b' : '#cad6b8';
    const axisCol = dark ? '#6e7685' : '#58694d';
    const txtCol = dark ? '#e5e9f0' : '#1b2718';
    const subCol = dark ? '#9aa3b2' : '#4a5c44';

    if (!pts.length) {
      return '<svg class="cg-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="座標グラフ（待機中）">'
        + '<rect width="' + W + '" height="' + H + '" fill="' + bg + '"/>'
        + '<line x1="' + padL + '" y1="' + (H - padB) + '" x2="' + (W - padR) + '" y2="' + (H - padB) + '" stroke="' + axisCol + '" stroke-width="1"/>'
        + '<line x1="' + padL + '" y1="' + padT + '" x2="' + padL + '" y2="' + (H - padB) + '" stroke="' + axisCol + '" stroke-width="1"/>'
        + '<text x="' + (padL + 6) + '" y="' + (padT + 12) + '" fill="' + subCol + '" font-size="11" font-weight="700">N (X↑)</text>'
        + '<text x="' + (W - padR - 4) + '" y="' + (H - padB - 5) + '" text-anchor="end" fill="' + subCol + '" font-size="11" font-weight="700">E (Y→)</text>'
        + '<text x="' + (W / 2) + '" y="' + (H / 2) + '" text-anchor="middle" fill="' + subCol + '" font-size="12">座標を入力すると図が出ます</text>'
        + '</svg>';
    }

    const { baseCx, baseCy, scale } = computeMetrics(pts, plotW, plotH, opt.zoom || 1);
    const panU = opt.panU || 0, panV = opt.panV || 0;
    const cx = baseCx + panV, cy = baseCy + panU;
    const sx = y => padL + plotW / 2 + (y - cy) * scale;
    const sy = x => padT + plotH / 2 - (x - cx) * scale;
    const clipId = 'cgClip_' + W + '_' + H + '_' + (dark ? 'd' : 'l');

    const out = ['<svg class="cg-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="測量座標グラフ">'];
    out.push('<rect width="' + W + '" height="' + H + '" fill="' + bg + '"/>');

    // 1:1 正方形グリッド（X・Y 同じ目盛り間隔 step）
    const visSpanY = plotW / scale, visSpanX = plotH / scale;
    const step = niceStep(Math.min(visSpanX, visSpanY), 4);
    const y0 = Math.floor((cy - visSpanY / 2) / step) * step;
    const y1 = cy + visSpanY / 2;
    const x0 = Math.floor((cx - visSpanX / 2) / step) * step;
    const x1 = cx + visSpanX / 2;

    out.push('<clipPath id="' + clipId + '"><rect x="' + padL + '" y="' + padT + '" width="' + plotW + '" height="' + plotH + '"/></clipPath>');
    for (let y = y0; y <= y1 + step * 0.5; y += step) {
      const px = sx(y);
      if (px < padL - 1 || px > W - padR + 1) continue;
      out.push('<line x1="' + px.toFixed(1) + '" y1="' + padT + '" x2="' + px.toFixed(1) + '" y2="' + (H - padB) + '" stroke="' + gridCol + '" stroke-width="1"/>');
      out.push('<text x="' + px.toFixed(1) + '" y="' + (H - padB + 12) + '" text-anchor="middle" fill="' + subCol + '" font-size="9.5">' + esc(fmtTick(y, step)) + '</text>');
    }
    for (let x = x0; x <= x1 + step * 0.5; x += step) {
      const py = sy(x);
      if (py < padT - 1 || py > H - padB + 1) continue;
      out.push('<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + py.toFixed(1) + '" stroke="' + gridCol + '" stroke-width="1"/>');
      out.push('<text x="' + (padL - 4) + '" y="' + (py + 3).toFixed(1) + '" text-anchor="end" fill="' + subCol + '" font-size="9.5">' + esc(fmtTick(x, step)) + '</text>');
    }
    out.push('<rect x="' + padL + '" y="' + padT + '" width="' + plotW + '" height="' + plotH + '" fill="none" stroke="' + axisCol + '" stroke-width="1"/>');

    out.push('<g clip-path="url(#' + clipId + ')">');
    // 多角形（MENSEK）
    for (const pg of polys) {
      if (pg.length < 3) continue;
      const d = pg.map(pt => sx(pt.y).toFixed(1) + ',' + sy(pt.x).toFixed(1)).join(' ');
      out.push('<polygon points="' + d + '" fill="' + (dark ? '#2ecc7133' : '#1b7a3d28') + '" stroke="' + (dark ? '#6ee7a0' : '#1b6b36') + '" stroke-width="1.8"/>');
    }

    // 線分
    const byId = new Map(pts.map(p => [p.id, p]));
    for (const l of lines) {
      const a = byId.get(l.from), b = byId.get(l.to);
      if (!a || !b) continue;
      const x1p = sx(a.y), y1p = sy(a.x), x2p = sx(b.y), y2p = sy(b.x);
      let stroke = dark ? '#7dd3fc' : '#1b5e20', width = 1.8, dash = '';
      if (l.style === 'dash') { stroke = dark ? '#93c5fd' : '#2563eb'; width = 1.4; dash = ' stroke-dasharray="5 3"'; }
      else if (l.style === 'base') { stroke = dark ? '#60a5fa' : '#1d4ed8'; width = 2.4; }
      else if (l.style === 'poly') { stroke = dark ? '#6ee7a0' : '#166534'; width = 2; }
      out.push('<line x1="' + x1p.toFixed(1) + '" y1="' + y1p.toFixed(1) + '" x2="' + x2p.toFixed(1) + '" y2="' + y2p.toFixed(1) + '" stroke="' + stroke + '" stroke-width="' + width + '"' + dash + '/>');
      if (l.label) {
        const mx = (x1p + x2p) / 2, my = (y1p + y2p) / 2 - 4;
        out.push('<text x="' + mx.toFixed(1) + '" y="' + my.toFixed(1) + '" text-anchor="middle" fill="' + txtCol + '" stroke="' + bg + '" stroke-width="3" paint-order="stroke" font-size="10" font-weight="600">' + esc(l.label) + '</text>');
      }
    }

    // 点マーカーとラベル
    for (const p of pts) {
      const px = sx(p.y), py = sy(p.x);
      if (p.role === 'station') {
        out.push('<polygon points="' + px.toFixed(1) + ',' + (py - 6).toFixed(1) + ' ' + (px - 5.5).toFixed(1) + ',' + (py + 4.5).toFixed(1) + ' ' + (px + 5.5).toFixed(1) + ',' + (py + 4.5).toFixed(1) + '" fill="#d93025" stroke="' + bg + '" stroke-width="1.5"/>');
      } else if (p.role === 'known') {
        out.push('<rect x="' + (px - 4.2).toFixed(1) + '" y="' + (py - 4.2).toFixed(1) + '" width="8.4" height="8.4" fill="#1a73e8" stroke="' + bg + '" stroke-width="1.5"/>');
      } else if (p.role === 'accent') {
        out.push('<polygon points="' + px.toFixed(1) + ',' + (py - 5.5).toFixed(1) + ' ' + (px + 5.5).toFixed(1) + ',' + py.toFixed(1) + ' ' + px.toFixed(1) + ',' + (py + 5.5).toFixed(1) + ' ' + (px - 5.5).toFixed(1) + ',' + py.toFixed(1) + '" fill="#d97706" stroke="' + bg + '" stroke-width="1.5"/>');
      } else {
        out.push('<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="4.3" fill="' + (dark ? '#4ade80' : '#15803d') + '" stroke="' + bg + '" stroke-width="1.5"/>');
      }
      const lx = px > W - padR - 34 ? px - 7 : px + 7;
      const anchor = px > W - padR - 34 ? 'end' : 'start';
      const ly = py < padT + 16 ? py + 13 : py - 5;
      out.push('<text x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" text-anchor="' + anchor + '" fill="' + txtCol + '" stroke="' + bg + '" stroke-width="3" paint-order="stroke" font-size="11" font-weight="700">' + esc(p.label) + '</text>');
    }
    out.push('</g>');

    // 方位標（N / X↑）とスケールバー
    out.push('<text x="' + (padL + 6) + '" y="' + (padT - 5) + '" fill="' + subCol + '" font-size="10" font-weight="700">N (X↑)　E (Y→)</text>');
    const barM = niceStep(80 / scale, 1);
    const barPx = Math.min(plotW * 0.4, Math.max(24, barM * scale));
    const bx = W - padR - barPx - 6, by = padT - 7;
    out.push('<line x1="' + bx.toFixed(1) + '" y1="' + by + '" x2="' + (bx + barPx).toFixed(1) + '" y2="' + by + '" stroke="' + txtCol + '" stroke-width="2"/>');
    out.push('<text x="' + (bx - 4).toFixed(1) + '" y="' + (by + 3) + '" text-anchor="end" fill="' + subCol + '" font-size="9.5">' + esc(fmtTick(barM, barM)) + 'm</text>');

    out.push('</svg>');
    return out.join('');
  }

  const ROLE_JA = {
    station: '器械点',
    known: '基準点',
    target: '求点',
    accent: '交点/足',
    vertex: '頂点'
  };

  // 座標表用の行データを生成（点名・種別・X・Y・距離(m)）
  function toTableRows(snap) {
    const pts = (snap && snap.points) || [];
    const lines = (snap && snap.lines) || [];
    const byId = new Map(pts.map(p => [p.id, p]));
    return pts.map(p => {
      const ln = lines.find(l => l.to === p.id) || lines.find(l => l.from === p.id && l.style === 'dash');
      let dist = '';
      if (ln) {
        const other = byId.get(ln.to === p.id ? ln.from : ln.to);
        if (other) dist = Math.hypot(p.x - other.x, p.y - other.y).toFixed(3);
      }
      return {
        label: p.label || '',
        role: ROLE_JA[p.role] || '測点',
        x: f3(p.x),
        y: f3(p.y),
        dist
      };
    });
  }

  // スプレッドシート（Excel / Google スプレッドシート）貼り付け用 TSV（タブ区切り）
  function toTSV(snap) {
    const rows = toTableRows(snap);
    const lines = ['点名\t種別\tX\tY\t距離(m)'];
    for (const r of rows) lines.push([r.label, r.role, r.x, r.y, r.dist].join('\t'));
    return lines.join('\n');
  }

  // CSV（カンマ区切り）
  function toCSV(snap) {
    const rows = toTableRows(snap);
    const q = v => /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    const lines = ['点名,種別,X,Y,距離(m)'];
    for (const r of rows) lines.push([r.label, r.role, r.x, r.y, r.dist].map(q).join(','));
    return lines.join('\n');
  }

  async function copyText(doc, win, text) {
    try {
      if (win.navigator && win.navigator.clipboard && win.navigator.clipboard.writeText) {
        await win.navigator.clipboard.writeText(text);
        return true;
      }
    } catch { /* フォールバックへ */ }
    try {
      const ta = doc.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      doc.body.append(ta);
      ta.focus(); ta.select();
      const ok = doc.execCommand('copy');
      ta.remove();
      return !!ok;
    } catch { return false; }
  }

  // 拡大ビューア用：拡大・縮小・移動（ドラッグ／ボタン／ホイール／2本指ピンチ）＋座標表・コピー付きマウント
  function mountInteractive(host, snap, opt) {
    opt = opt || {};
    const doc = host.ownerDocument || document;
    const win = doc.defaultView || window;
    let zoom = 1, panU = 0, panV = 0;
    let showTable = !!opt.showTable;
    const wrap = doc.createElement('div');
    wrap.className = 'cg-zoom-wrap';
    wrap.innerHTML = '<div class="cg-zoom-tools">'
      + '<button type="button" class="cg-zbtn" data-z="in" title="拡大">＋ 拡大</button>'
      + '<button type="button" class="cg-zbtn" data-z="out" title="縮小">－ 縮小</button>'
      + '<button type="button" class="cg-zbtn" data-z="fit" title="全体表示に戻す">全体</button>'
      + '<span class="cg-zsep" aria-hidden="true"></span>'
      + '<button type="button" class="cg-zbtn cg-pan" data-pan="left" aria-label="左へ移動" title="左へ移動">◀</button>'
      + '<button type="button" class="cg-zbtn cg-pan" data-pan="up" aria-label="上へ移動" title="上へ移動">▲</button>'
      + '<button type="button" class="cg-zbtn cg-pan" data-pan="down" aria-label="下へ移動" title="下へ移動">▼</button>'
      + '<button type="button" class="cg-zbtn cg-pan" data-pan="right" aria-label="右へ移動" title="右へ移動">▶</button>'
      + '<span class="cg-zsep" aria-hidden="true"></span>'
      + '<button type="button" class="cg-zbtn cg-tbl-toggle" data-tbl="toggle" title="座標一覧表の表示切替">座標表</button>'
      + '<button type="button" class="cg-zbtn cg-copy-btn" data-copy="tsv" title="タブ区切りでコピー（Excel・Googleスプレッドシートへそのまま貼り付け可）">表をコピー</button>'
      + '<span class="cg-zpct">100%</span>'
      + '<span class="cg-zinfo"></span>'
      + '</div>'
      + '<div class="cg-zoom-stage" title="ドラッグで移動・ホイールで拡大縮小"></div>'
      + '<div class="cg-tbl-box" hidden>'
      + '<div class="cg-tbl-head">'
      + '<b>座標一覧</b>'
      + '<div class="cg-tbl-acts">'
      + '<button type="button" class="cg-zbtn cg-copy-btn" data-copy="tsv">スプレッドシート用コピー</button>'
      + '<button type="button" class="cg-zbtn" data-copy="csv">CSVコピー</button>'
      + '</div>'
      + '</div>'
      + '<div class="cg-tbl-scroll"><table class="cg-tbl"><thead><tr><th>点名</th><th>種別</th><th>X</th><th>Y</th><th>距離(m)</th></tr></thead><tbody></tbody></table></div>'
      + '</div>';
    const stage = wrap.querySelector('.cg-zoom-stage');
    const info = wrap.querySelector('.cg-zinfo');
    const pct = wrap.querySelector('.cg-zpct');
    const tblBox = wrap.querySelector('.cg-tbl-box');
    const tblBody = wrap.querySelector('.cg-tbl tbody');
    const tblToggle = wrap.querySelector('[data-tbl="toggle"]');
    let statusTimer = null;
    function flashStatus(msg) {
      info.textContent = msg;
      clearTimeout(statusTimer);
      statusTimer = setTimeout(() => updateInfo(currentSnap), 2600);
    }
    function updateInfo(s) {
      if (s && s.note) info.textContent = s.note;
      else if (s && s.latest) info.textContent = s.latest.label + '：X=' + f3(s.latest.x) + '  Y=' + f3(s.latest.y);
      else info.textContent = 'ドラッグで移動・ホイールで拡縮';
    }
    function renderTable(s) {
      const rows = toTableRows(s);
      if (!rows.length) {
        tblBody.innerHTML = '<tr><td colspan="5" class="cg-tbl-empty">座標データがまだありません</td></tr>';
        return;
      }
      tblBody.innerHTML = rows.map(r =>
        '<tr><td>' + esc(r.label) + '</td><td>' + esc(r.role) + '</td><td class="num">' + esc(r.x) + '</td><td class="num">' + esc(r.y) + '</td><td class="num">' + esc(r.dist) + '</td></tr>'
      ).join('');
    }
    function applyTableVis() {
      tblBox.hidden = !showTable;
      tblToggle.classList.toggle('on', showTable);
      if (showTable) renderTable(currentSnap);
    }
    updateInfo(snap);

    let currentSnap = snap;
    function stageSize() {
      const r = stage.getBoundingClientRect();
      return {
        w: Math.max(240, Math.round(r.width || opt.width || 560)),
        h: Math.max(180, Math.round(r.height || opt.height || 440))
      };
    }
    function currentScale() {
      const pts = (currentSnap && currentSnap.points) || [];
      if (!pts.length) return 10;
      const { w, h } = stageSize();
      return computeMetrics(pts, Math.max(40, w - 56), Math.max(40, h - 46), zoom).scale;
    }
    function draw() {
      const { w, h } = stageSize();
      pct.textContent = Math.round(zoom * 100) + '%';
      stage.innerHTML = renderSvg(currentSnap, { width: w, height: h, zoom, panU, panV, dark: opt.dark !== false });
    }
    wrap.querySelectorAll('[data-z]').forEach(b => b.addEventListener('click', () => {
      const z = b.dataset.z;
      if (z === 'in') zoom = Math.min(20, zoom * 1.4);
      else if (z === 'out') zoom = Math.max(0.25, zoom / 1.4);
      else { zoom = 1; panU = 0; panV = 0; }
      draw();
    }));
    wrap.querySelectorAll('[data-pan]').forEach(b => b.addEventListener('click', () => {
      const { w, h } = stageSize();
      const sc = currentScale();
      const stepU = (w - 56) * 0.22 / sc;
      const stepV = (h - 46) * 0.22 / sc;
      const dir = b.dataset.pan;
      if (dir === 'left') panU -= stepU;
      else if (dir === 'right') panU += stepU;
      else if (dir === 'up') panV += stepV;
      else if (dir === 'down') panV -= stepV;
      draw();
    }));
    tblToggle.addEventListener('click', () => {
      showTable = !showTable;
      applyTableVis();
      (win.requestAnimationFrame || requestAnimationFrame)(draw);
    });
    wrap.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', async () => {
      const rows = toTableRows(currentSnap);
      if (!rows.length) { flashStatus('コピーする座標がありません'); return; }
      const kind = b.dataset.copy;
      const text = kind === 'csv' ? toCSV(currentSnap) : toTSV(currentSnap);
      const ok = await copyText(doc, win, text);
      flashStatus(ok ? (kind === 'csv' ? 'CSVコピー完了（' : '表をコピーしました（') + rows.length + '点）' : 'コピーできませんでした');
    }));

    // 1本指／マウスドラッグで移動、2本指ピンチで拡大・縮小＋移動
    const pointers = new Map();
    let drag = null, pinch = null;
    const dist2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const mid2 = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    stage.addEventListener('pointerdown', e => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { stage.setPointerCapture(e.pointerId); } catch {}
      if (pointers.size === 1) {
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, pu: panU, pv: panV };
        pinch = null;
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { d0: Math.max(10, dist2(a, b)), m0: mid2(a, b), z0: zoom, pu: panU, pv: panV };
        drag = null;
      }
      e.preventDefault();
    });
    stage.addEventListener('pointermove', e => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const pts = (currentSnap && currentSnap.points) || [];
      if (!pts.length) return;
      if (pinch && pointers.size >= 2) {
        const [a, b] = [...pointers.values()];
        const d1 = Math.max(10, dist2(a, b)), m1 = mid2(a, b);
        zoom = Math.min(20, Math.max(0.25, pinch.z0 * (d1 / pinch.d0)));
        const sc = currentScale();
        panU = pinch.pu - (m1.x - pinch.m0.x) / sc;
        panV = pinch.pv + (m1.y - pinch.m0.y) / sc;
        draw();
      } else if (drag && e.pointerId === drag.id) {
        const sc = currentScale();
        panU = drag.pu - (e.clientX - drag.x) / sc;
        panV = drag.pv + (e.clientY - drag.y) / sc;
        draw();
      }
    });
    const end = e => {
      pointers.delete(e.pointerId);
      if (drag && e.pointerId === drag.id) drag = null;
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 1) {
        const [[id, pt]] = [...pointers.entries()];
        drag = { id, x: pt.x, y: pt.y, pu: panU, pv: panV };
      }
    };
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
    stage.addEventListener('wheel', e => {
      e.preventDefault();
      zoom = e.deltaY < 0 ? Math.min(20, zoom * 1.2) : Math.max(0.25, zoom / 1.2);
      draw();
    }, { passive: false });

    host.innerHTML = '';
    host.append(wrap);
    let ro = null;
    const RO = win.ResizeObserver || root.ResizeObserver;
    if (typeof RO !== 'undefined') {
      ro = new RO(() => draw());
      ro.observe(stage);
    }
    applyTableVis();
    draw();
    (win.requestAnimationFrame || requestAnimationFrame)(draw);
    return {
      update(nextSnap) {
        currentSnap = nextSnap;
        updateInfo(nextSnap);
        if (showTable) renderTable(nextSnap);
        draw();
      },
      setShowTable(v) { showTable = !!v; applyTableVis(); (win.requestAnimationFrame || requestAnimationFrame)(draw); },
      getView: () => ({ zoom, panU, panV }),
      redraw: draw,
      destroy() { if (ro) ro.disconnect(); }
    };
  }

  root.FxCoordGraph = { isSurveyProg, createTracker, renderSvg, mountInteractive, toTableRows, toTSV, toCSV };
})(typeof globalThis !== 'undefined' ? globalThis : window);
