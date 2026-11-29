// 測量座標グラフ＆永続座標表（液晶内リアルタイム表示・拡大別窓・名前編集・TSVコピー・CSV出力）
//   座標系：X＝北↑、Y＝東→、実縮尺 1:1
//   実機の A〜Z メモリとは独立して 1, 2, 3, ... と座標を残し、グラフはこの表を参照する
(function (root) {
  'use strict';

  const SURVEY_PROGS = new Set([
    'HOUSYA', 'GYAKU', 'SOKUSET', 'TRV', 'KOUSAT', 'SUISEN', 'MENSEK',
    'KAIHOU', 'NINI', 'KANSOKU', 'TYOKUSEN', 'KYOKUSEN'
  ]);
  const ROLE_JA = {
    station: '器械点',
    known: '基準点',
    target: '求点',
    accent: '交点/足',
    vertex: '頂点'
  };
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

  // ---- 永続座標ストア（A〜Z とは別に 1, 2, 3, ... と残す） ----
  function createStore(initial) {
    const data = {
      nextNo: 1,
      prog: '',
      points: [],     // { id, label, x, y, role, prog }
      lines: [],      // { from, to, style, label }
      polygonIds: [], // [ [ptId, ptId, ...], ... ]
      note: '',
      latest: null
    };
    if (initial && typeof initial === 'object') {
      if (Number.isFinite(Number(initial.nextNo)) && Number(initial.nextNo) >= 1) data.nextNo = Math.floor(Number(initial.nextNo));
      if (typeof initial.prog === 'string') data.prog = initial.prog;
      if (Array.isArray(initial.points)) {
        data.points = initial.points
          .filter(p => p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)))
          .map((p, i) => ({
            id: String(p.id || ('pt' + (i + 1))),
            label: String(p.label != null && p.label !== '' ? p.label : (i + 1)),
            x: Number(p.x),
            y: Number(p.y),
            role: p.role || 'target',
            prog: p.prog || ''
          }));
        if (data.nextNo <= data.points.length) data.nextNo = data.points.length + 1;
      }
      if (Array.isArray(initial.lines)) {
        const ids = new Set(data.points.map(p => p.id));
        data.lines = initial.lines.filter(l => l && ids.has(l.from) && ids.has(l.to)).map(l => ({
          from: l.from, to: l.to, style: l.style || 'solid', label: l.label || ''
        }));
      }
      if (Array.isArray(initial.polygonIds)) {
        const ids = new Set(data.points.map(p => p.id));
        data.polygonIds = initial.polygonIds
          .map(arr => Array.isArray(arr) ? arr.filter(id => ids.has(id)) : [])
          .filter(arr => arr.length >= 3);
      }
      if (typeof initial.note === 'string') data.note = initial.note;
      if (data.points.length) {
        const last = data.points[data.points.length - 1];
        data.latest = { id: last.id, label: last.label, x: last.x, y: last.y };
      }
    }

    const byId = id => data.points.find(p => p.id === id);
    const findNear = (x, y) => data.points.find(p => Math.abs(p.x - x) < 1e-6 && Math.abs(p.y - y) < 1e-6);

    function addPoint(x, y, role, opt) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      opt = opt || {};
      const reuse = !opt.forceNew ? findNear(x, y) : null;
      if (reuse) {
        if (role === 'station' || role === 'accent') reuse.role = role;
        data.latest = { id: reuse.id, label: reuse.label, x: reuse.x, y: reuse.y };
        return reuse;
      }
      const no = data.nextNo++;
      const id = 'pt' + no;
      const p = { id, label: String(no), x, y, role: role || 'target', prog: opt.prog || data.prog || '' };
      data.points.push(p);
      data.latest = { id: p.id, label: p.label, x: p.x, y: p.y };
      return p;
    }

    function addLine(from, to, style, label) {
      if (!from || !to || from === to) return;
      const ex = data.lines.find(l => l.from === from && l.to === to && l.style === style);
      if (ex) { if (label) ex.label = label; return; }
      data.lines.push({ from, to, style: style || 'solid', label: label || '' });
    }

    function setPolygon(pointIds, replaceLast) {
      if (!Array.isArray(pointIds) || pointIds.length < 3) return;
      if (replaceLast && data.polygonIds.length) data.polygonIds[data.polygonIds.length - 1] = pointIds.slice();
      else data.polygonIds.push(pointIds.slice());
    }

    function renamePoint(id, newLabel) {
      const p = byId(id);
      if (!p) return false;
      const trimmed = String(newLabel == null ? '' : newLabel).trim();
      if (!trimmed) return false;
      p.label = trimmed;
      if (data.latest && data.latest.id === id) data.latest.label = trimmed;
      return true;
    }

    function removePoint(id) {
      const idx = data.points.findIndex(p => p.id === id);
      if (idx < 0) return false;
      data.points.splice(idx, 1);
      data.lines = data.lines.filter(l => l.from !== id && l.to !== id);
      data.polygonIds = data.polygonIds
        .map(arr => arr.filter(pid => pid !== id))
        .filter(arr => arr.length >= 3);
      if (data.latest && data.latest.id === id) {
        const last = data.points[data.points.length - 1];
        data.latest = last ? { id: last.id, label: last.label, x: last.x, y: last.y } : null;
      }
      return true;
    }

    function clear() {
      data.nextNo = 1;
      data.points = [];
      data.lines = [];
      data.polygonIds = [];
      data.note = '';
      data.latest = null;
    }

    function setMeta(prog, note) {
      if (prog !== undefined) data.prog = prog;
      if (note !== undefined) data.note = note;
    }

    function snapshot() {
      const map = new Map(data.points.map(p => [p.id, p]));
      const polygons = data.polygonIds
        .map(ids => ids.map(id => map.get(id)).filter(Boolean).map(p => ({ x: p.x, y: p.y })))
        .filter(pg => pg.length >= 3);
      return {
        prog: data.prog,
        nextNo: data.nextNo,
        points: data.points.map(p => ({ ...p })),
        lines: data.lines.map(l => ({ ...l })),
        polygonIds: data.polygonIds.map(arr => arr.slice()),
        polygons,
        note: data.note,
        latest: data.latest ? { ...data.latest } : null
      };
    }

    function exportData() {
      return {
        nextNo: data.nextNo,
        prog: data.prog,
        points: data.points.map(p => ({ ...p })),
        lines: data.lines.map(l => ({ ...l })),
        polygonIds: data.polygonIds.map(arr => arr.slice()),
        note: data.note
      };
    }

    return { byId, addPoint, addLine, setPolygon, renamePoint, removePoint, clear, setMeta, snapshot, exportData };
  }

  // 実行中プログラムの座標・測線を自動記録するトラッカー（永続 store へ 1, 2, 3, ... と蓄積）
  function createTracker(progName, sharedStore) {
    const mainProg = String(progName || '').toUpperCase();
    const store = sharedStore || createStore();
    store.setMeta(mainProg);

    const runSt = {
      stId: null,
      bsId: null,
      p1Id: null,
      p2Id: null,
      k1Id: null, k2Id: null, k3Id: null, k4Id: null,
      b1Id: null, b2Id: null,
      ipId: null, c0Id: null,
      suisenPx: null,
      suisenPtId: null,
      polyIds: [],
      polyAdded: false,
      inVal: {},
      oxVar: null, oyVar: null, bxVar: null, byVar: null
    };

    const distPts = (a, b) => (a && b) ? Math.hypot(b.x - a.x, b.y - a.y) : null;
    function lastResultLabel(results) {
      if (!Array.isArray(results) || !results.length) return '';
      for (let i = results.length - 1; i >= 0; i--) {
        const r = results[i];
        if (r && !r.value && r.text) return normLbl(r.text);
      }
      return '';
    }
    function currentStation(vars) {
      const ox = runSt.oxVar ? num(vars[runSt.oxVar]) : (num(runSt.inVal.OX) !== null ? num(runSt.inVal.OX) : num(vars.U));
      const oy = runSt.oyVar ? num(vars[runSt.oyVar]) : (num(runSt.inVal.OY) !== null ? num(runSt.inVal.OY) : num(vars.V));
      return { ox, oy };
    }

    function onInput(ev, val, vars) {
      const pName = String((ev && ev.prog) || mainProg).toUpperCase();
      const lbl = normLbl(ev && ev.label);
      const tgt = ev && ev.target;
      const v = num(val);

      // OX/OY・BX/BY はどの変数構成（U,V 版・C,D 版）でも入力値と変数名をそのまま記録
      if (lbl === 'OX') { runSt.inVal.OX = v; if (tgt) runSt.oxVar = tgt; return; }
      if (lbl === 'OY') {
        runSt.inVal.OY = v; if (tgt) runSt.oyVar = tgt;
        const ox = runSt.inVal.OX !== undefined ? runSt.inVal.OX : (runSt.oxVar ? num(vars[runSt.oxVar]) : num(vars.U));
        if (ox !== null && v !== null) {
          const st = store.addPoint(ox, v, 'station', { prog: pName });
          if (st) {
            runSt.stId = st.id;
            if (runSt.bsId) store.addLine(runSt.stId, runSt.bsId, 'dash', 'BS');
          }
        }
        return;
      }
      if (lbl === 'BX') { runSt.inVal.BX = v; if (tgt) runSt.bxVar = tgt; return; }
      if (lbl === 'BY') {
        runSt.inVal.BY = v; if (tgt) runSt.byVar = tgt;
        const bx = runSt.inVal.BX !== undefined ? runSt.inVal.BX : (runSt.bxVar ? num(vars[runSt.bxVar]) : num(vars.A));
        if (bx !== null && v !== null) {
          const bs = store.addPoint(bx, v, 'known', { prog: pName });
          if (bs) {
            runSt.bsId = bs.id;
            if (runSt.stId) store.addLine(runSt.stId, runSt.bsId, 'dash', 'BS');
          }
        }
        return;
      }

      if (pName === 'SOKUSET') {
        if (lbl === 'PX') runSt.inVal.PX = v;
        else if (lbl === 'PY' || tgt === 'Y') {
          const px = runSt.inVal.PX !== undefined ? runSt.inVal.PX : num(vars.X);
          const py = v !== null ? v : num(vars.Y);
          if (px !== null && py !== null) {
            const pt = store.addPoint(px, py, 'target', { prog: pName });
            if (pt && runSt.stId) store.addLine(runSt.stId, pt.id, 'solid', '');
          }
        }
      } else if (pName === 'GYAKU') {
        if (lbl === 'X1') runSt.inVal.X1 = v;
        else if (lbl === 'Y1') {
          const x1 = runSt.inVal.X1 !== undefined ? runSt.inVal.X1 : num(vars.U);
          const p1 = store.addPoint(x1, v !== null ? v : num(vars.V), 'station', { prog: pName });
          if (p1) runSt.p1Id = p1.id;
        } else if (lbl === 'X2') runSt.inVal.X2 = v;
        else if (lbl === 'Y2') {
          if (!runSt.p1Id) {
            const p1 = store.addPoint(num(vars.U), num(vars.V), 'station', { prog: pName });
            if (p1) runSt.p1Id = p1.id;
          }
          const x2 = runSt.inVal.X2 !== undefined ? runSt.inVal.X2 : num(vars.P);
          const p2 = store.addPoint(x2, v !== null ? v : num(vars.Q), 'target', { prog: pName });
          if (p2) {
            runSt.p2Id = p2.id;
            if (runSt.p1Id) store.addLine(runSt.p1Id, p2.id, 'solid', '');
          }
        }
      } else if (pName === 'KOUSAT') {
        if (lbl === 'X1') runSt.inVal.X1 = v;
        else if (lbl === 'Y1') { const p = store.addPoint(runSt.inVal.X1 !== undefined ? runSt.inVal.X1 : num(vars.E), v !== null ? v : num(vars.F), 'known', { prog: pName }); if (p) runSt.k1Id = p.id; }
        else if (lbl === 'X2') runSt.inVal.X2 = v;
        else if (lbl === 'Y2') {
          const p = store.addPoint(runSt.inVal.X2 !== undefined ? runSt.inVal.X2 : num(vars.G), v !== null ? v : num(vars.H), 'known', { prog: pName });
          if (p) { runSt.k2Id = p.id; if (runSt.k1Id) store.addLine(runSt.k1Id, p.id, 'base', 'L1'); }
        } else if (lbl === 'X3') runSt.inVal.X3 = v;
        else if (lbl === 'Y3') { const p = store.addPoint(runSt.inVal.X3 !== undefined ? runSt.inVal.X3 : num(vars.P), v !== null ? v : num(vars.Q), 'known', { prog: pName }); if (p) runSt.k3Id = p.id; }
        else if (lbl === 'X4') runSt.inVal.X4 = v;
        else if (lbl === 'Y4') {
          const p = store.addPoint(runSt.inVal.X4 !== undefined ? runSt.inVal.X4 : num(vars.R), v !== null ? v : num(vars.S), 'known', { prog: pName });
          if (p) { runSt.k4Id = p.id; if (runSt.k3Id) store.addLine(runSt.k3Id, p.id, 'base', 'L2'); }
        }
      } else if (pName === 'SUISEN') {
        if (lbl === 'X1') runSt.inVal.X1 = v;
        else if (lbl === 'Y1') { const p = store.addPoint(runSt.inVal.X1 !== undefined ? runSt.inVal.X1 : num(vars.U), v !== null ? v : num(vars.V), 'station', { prog: pName }); if (p) runSt.b1Id = p.id; }
        else if (lbl === 'X2') runSt.inVal.X2 = v;
        else if (lbl === 'Y2') {
          if (!runSt.b1Id) { const b1 = store.addPoint(num(vars.U), num(vars.V), 'station', { prog: pName }); if (b1) runSt.b1Id = b1.id; }
          const p = store.addPoint(runSt.inVal.X2 !== undefined ? runSt.inVal.X2 : num(vars.P), v !== null ? v : num(vars.Q), 'known', { prog: pName });
          if (p) { runSt.b2Id = p.id; if (runSt.b1Id) store.addLine(runSt.b1Id, p.id, 'base', '基準線'); }
        } else if (lbl === 'PX') {
          runSt.suisenPx = v;
        } else if (lbl === 'PY') {
          if (runSt.suisenPx !== null && v !== null) {
            const p = store.addPoint(runSt.suisenPx, v, 'target', { prog: pName });
            if (p) runSt.suisenPtId = p.id;
          }
        }
      } else if (pName === 'MENSEK') {
        if (lbl === 'TEN-SU') {
          runSt.polyIds = []; runSt.polyAdded = false;
        } else if (lbl === 'X1') {
          runSt.inVal.X1 = v;
        } else if (lbl === 'Y1') {
          const x = runSt.inVal.X1 !== undefined ? runSt.inVal.X1 : num(vars.E);
          const y = v !== null ? v : num(vars.F);
          const p = store.addPoint(x, y, 'vertex', { prog: pName });
          if (p) runSt.polyIds = [p.id];
        } else if (lbl === 'PX') {
          runSt.inVal.PX = v;
        } else if (lbl === 'PY') {
          const x = runSt.inVal.PX !== undefined ? runSt.inVal.PX : num(vars.P);
          const y = v !== null ? v : num(vars.Q);
          const p = store.addPoint(x, y, 'vertex', { prog: pName });
          if (p) {
            const prevId = runSt.polyIds[runSt.polyIds.length - 1];
            runSt.polyIds.push(p.id);
            if (prevId) store.addLine(prevId, p.id, 'poly', '');
            if (runSt.polyIds.length >= 3) {
              store.setPolygon(runSt.polyIds, runSt.polyAdded);
              runSt.polyAdded = true;
            }
          }
        }
      } else if (pName === 'TYOKUSEN') {
        if (lbl === 'IP-Y') { const p = store.addPoint(num(vars.T), v !== null ? v : num(vars.S), 'station', { prog: pName }); if (p) runSt.ipId = p.id; }
        else if (lbl === 'Y') {
          const p = store.addPoint(num(vars.X), v !== null ? v : num(vars.Y), 'target', { prog: pName });
          if (p && runSt.ipId) store.addLine(runSt.ipId, p.id, 'solid', '');
        }
      } else if (pName === 'KYOKUSEN') {
        if (lbl === 'TYUUSIN-Y') { const p = store.addPoint(num(vars.V), v !== null ? v : num(vars.W), 'station', { prog: pName }); if (p) runSt.c0Id = p.id; }
        else if (lbl === 'FY') {
          const p = store.addPoint(num(vars.X), v !== null ? v : num(vars.Y), 'target', { prog: pName });
          if (p && runSt.c0Id) store.addLine(runSt.c0Id, p.id, 'dash', 'R');
        }
      } else if (pName === 'NINI') {
        if (lbl === 'KY') store.addPoint(num(vars.P), v !== null ? v : num(vars.Q), 'known', { prog: pName });
        else if (lbl === 'PY') {
          const p = store.addPoint(num(vars.X), v !== null ? v : num(vars.Y), 'target', { prog: pName });
          if (p && runSt.stId) store.addLine(runSt.stId, p.id, 'solid', '');
        }
      }
    }

    function onPause(ev, vars, results) {
      const pName = String((ev && ev.prog) || mainProg).toUpperCase();
      const lbl = lastResultLabel(results);

      if (pName === 'HOUSYA' && lbl === 'Y') {
        const { ox, oy } = currentStation(vars);
        const x = num(vars.X), y = num(vars.Y);
        if (ox !== null && oy !== null && !runSt.stId) {
          const st = store.addPoint(ox, oy, 'station', { prog: pName });
          if (st) runSt.stId = st.id;
        }
        if (x !== null && y !== null) {
          const pt = store.addPoint(x, y, 'target', { prog: pName });
          const d = distPts(store.byId(runSt.stId), pt);
          if (runSt.stId && pt) store.addLine(runSt.stId, pt.id, 'solid', d !== null ? f1(d) + 'm' : '');
        }
      } else if (pName === 'GYAKU' && lbl === 'HD') {
        const p1 = (runSt.p1Id && store.byId(runSt.p1Id)) || store.addPoint(num(vars.U), num(vars.V), 'station', { prog: pName });
        const p2 = (runSt.p2Id && store.byId(runSt.p2Id)) || store.addPoint(num(vars.P), num(vars.Q), 'target', { prog: pName });
        if (p1 && p2) {
          runSt.p1Id = p1.id; runSt.p2Id = p2.id;
          const d = distPts(p1, p2);
          store.addLine(p1.id, p2.id, 'solid', d !== null ? f1(d) + 'm' : '');
          if (d !== null) store.setMeta(undefined, 'HD ' + f3(d) + 'm');
        }
      } else if (pName === 'HADI' && lbl === 'HD') {
        const { ox, oy } = currentStation(vars);
        const x = num(vars.X), y = num(vars.Y);
        if (ox !== null && oy !== null) {
          const st = store.addPoint(ox, oy, 'station', { prog: pName });
          if (st) runSt.stId = st.id;
        }
        if (x !== null && y !== null) {
          const pt = store.addPoint(x, y, 'target', { prog: pName });
          const d = distPts(store.byId(runSt.stId), pt);
          if (runSt.stId && pt) store.addLine(runSt.stId, pt.id, 'solid', d !== null ? f1(d) + 'm' : '');
        }
      } else if ((pName === 'TRV' || pName === 'KAIHOU') && lbl === 'FY') {
        const { ox, oy } = currentStation(vars);
        const x = num(vars.X), y = num(vars.Y);
        if (ox !== null && oy !== null) {
          const st = store.addPoint(ox, oy, 'station', { prog: pName });
          if (st) runSt.stId = st.id;
        }
        if (x !== null && y !== null) {
          const pt = store.addPoint(x, y, 'target', { prog: pName });
          const d = distPts(store.byId(runSt.stId), pt);
          if (runSt.stId && pt) store.addLine(runSt.stId, pt.id, 'solid', d !== null ? f1(d) + 'm' : '');
        }
      } else if (pName === 'KOUSAT' && lbl === 'KY') {
        const kx = num(vars.X), ky = num(vars.Y);
        if (kx !== null && ky !== null) {
          const kp = store.addPoint(kx, ky, 'accent', { prog: pName });
          if (kp) {
            if (runSt.k1Id) store.addLine(runSt.k1Id, kp.id, 'dash', '');
            if (runSt.k2Id) store.addLine(runSt.k2Id, kp.id, 'dash', '');
            if (runSt.k3Id) store.addLine(runSt.k3Id, kp.id, 'dash', '');
            if (runSt.k4Id) store.addLine(runSt.k4Id, kp.id, 'dash', '');
            store.setMeta(undefined, '交点 X=' + f3(kx) + ' Y=' + f3(ky));
          }
        }
      } else if (pName === 'SUISEN' && lbl === 'AY') {
        const ax = num(vars.X), ay = num(vars.Y), n = num(vars.N);
        if (ax !== null && ay !== null) {
          const fp = store.addPoint(ax, ay, 'accent', { prog: pName });
          if (fp) {
            const sideLbl = n !== null ? (n < 0 ? '左' : '右') + f1(Math.abs(n)) + 'm' : '';
            if (runSt.suisenPtId) store.addLine(fp.id, runSt.suisenPtId, 'dash', sideLbl);
            if (runSt.b1Id) store.addLine(runSt.b1Id, fp.id, 'base', '');
          }
        }
      } else if (pName === 'SUISEN' && lbl === 'Y') {
        const ex = num(vars.E), ey = num(vars.F), hx = num(vars.X), hy = num(vars.Y), n = num(vars.N);
        if (hx !== null && hy !== null) {
          const bp = (ex !== null && ey !== null) ? store.addPoint(ex, ey, 'accent', { prog: pName }) : null;
          const hp = store.addPoint(hx, hy, 'target', { prog: pName });
          const sideLbl = n !== null ? (n < 0 ? '左' : '右') + f1(Math.abs(n)) + 'm' : '';
          if (bp && hp) store.addLine(bp.id, hp.id, 'dash', sideLbl);
        }
      } else if (pName === 'MENSEK' && (lbl === 'AREA(M2)' || lbl === 'SHUCHO(M)')) {
        if (runSt.polyIds.length >= 3) {
          store.addLine(runSt.polyIds[runSt.polyIds.length - 1], runSt.polyIds[0], 'poly', '');
          store.setPolygon(runSt.polyIds, runSt.polyAdded);
          runSt.polyAdded = true;
        }
        const area = Math.abs(num(vars.S) || 0) / 2, perim = num(vars.L) || 0;
        store.setMeta(undefined, '面積 ' + f3(area) + '㎡ / 周長 ' + f3(perim) + 'm');
      } else if (pName === 'KANSOKU' && lbl === 'Y') {
        const { ox, oy } = currentStation(vars);
        const x = num(vars.X), y = num(vars.Y);
        if (!runSt.stId && ox !== null && oy !== null) {
          const st = store.addPoint(ox, oy, 'station', { prog: pName });
          if (st) runSt.stId = st.id;
        }
        if (x !== null && y !== null) {
          const pt = store.addPoint(x, y, 'target', { prog: pName });
          const d = distPts(store.byId(runSt.stId), pt);
          if (runSt.stId && pt) store.addLine(runSt.stId, pt.id, 'solid', d !== null ? f1(d) + 'm' : '');
        }
      } else if (pName === 'NINI' && lbl === 'OY') {
        const st = store.addPoint(num(vars.U), num(vars.V), 'station', { prog: pName });
        if (st) {
          runSt.stId = st.id;
          for (const p of store.snapshot().points) if (p.role === 'known') store.addLine(st.id, p.id, 'dash', '');
        }
      }
    }

    function onDone() {
      if (mainProg === 'MENSEK' && runSt.polyIds.length >= 3) {
        store.addLine(runSt.polyIds[runSt.polyIds.length - 1], runSt.polyIds[0], 'poly', '');
        store.setPolygon(runSt.polyIds, runSt.polyAdded);
        runSt.polyAdded = true;
      }
    }

    return { onInput, onPause, onDone, snapshot: () => store.snapshot(), store };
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

  // SVG 座標グラフ生成（座標表 snap.points をそのまま参照して描画。測量座標：X=北↑、Y=東→、1:1 等縮尺）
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
        + '<text x="' + (W / 2) + '" y="' + (H / 2) + '" text-anchor="middle" fill="' + subCol + '" font-size="12">座標を入力すると図と表に記録されます</text>'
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
    for (const pg of polys) {
      if (pg.length < 3) continue;
      const d = pg.map(pt => sx(pt.y).toFixed(1) + ',' + sy(pt.x).toFixed(1)).join(' ');
      out.push('<polygon points="' + d + '" fill="' + (dark ? '#2ecc7133' : '#1b7a3d28') + '" stroke="' + (dark ? '#6ee7a0' : '#1b6b36') + '" stroke-width="1.8"/>');
    }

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
      const lx = px > W - padR - 36 ? px - 7 : px + 7;
      const anchor = px > W - padR - 36 ? 'end' : 'start';
      const ly = py < padT + 16 ? py + 13 : py - 5;
      out.push('<text x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" text-anchor="' + anchor + '" fill="' + txtCol + '" stroke="' + bg + '" stroke-width="3" paint-order="stroke" font-size="11" font-weight="700">' + esc(p.label) + '</text>');
    }
    out.push('</g>');

    out.push('<text x="' + (padL + 6) + '" y="' + (padT - 5) + '" fill="' + subCol + '" font-size="10" font-weight="700">N (X↑)　E (Y→)</text>');
    const barM = niceStep(80 / scale, 1);
    const barPx = Math.min(plotW * 0.4, Math.max(24, barM * scale));
    const bx = W - padR - barPx - 6, by = padT - 7;
    out.push('<line x1="' + bx.toFixed(1) + '" y1="' + by + '" x2="' + (bx + barPx).toFixed(1) + '" y2="' + by + '" stroke="' + txtCol + '" stroke-width="2"/>');
    out.push('<text x="' + (bx - 4).toFixed(1) + '" y="' + (by + 3) + '" text-anchor="end" fill="' + subCol + '" font-size="9.5">' + esc(fmtTick(barM, barM)) + 'm</text>');

    out.push('</svg>');
    return out.join('');
  }

  // 座標表用の行データを生成（点名・X・Y・種別・距離(m)）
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
        id: p.id,
        label: p.label || '',
        x: f3(p.x),
        y: f3(p.y),
        role: ROLE_JA[p.role] || '測点',
        dist
      };
    });
  }

  // スプレッドシート貼り付け用 TSV（点名, X, Y, 種別, 距離(m)）
  function toTSV(snap) {
    const rows = toTableRows(snap);
    const lines = ['点名\tX\tY\t種別\t距離(m)'];
    for (const r of rows) lines.push([r.label, r.x, r.y, r.role, r.dist].join('\t'));
    return lines.join('\n');
  }

  // CSV（カンマ区切り）
  function toCSV(snap) {
    const rows = toTableRows(snap);
    const q = v => /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    const lines = ['点名,X,Y,種別,距離(m)'];
    for (const r of rows) lines.push([r.label, r.x, r.y, r.role, r.dist].map(q).join(','));
    return lines.join('\n');
  }

  function csvFilename() {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return 'zahyo_' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '_' + pad(d.getHours()) + pad(d.getMinutes()) + '.csv';
  }

  function downloadCsvFile(doc, win, csvText, name) {
    const blob = new Blob(['\uFEFF' + csvText], { type: 'text/csv;charset=utf-8' });
    const url = (win.URL || URL).createObjectURL(blob);
    const a = doc.createElement('a');
    a.href = url;
    a.download = name || csvFilename();
    doc.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => (win.URL || URL).revokeObjectURL(url), 1000);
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

  // 拡大ビューア用：拡大・縮小・移動＋座標表（点名クリック／ダブルタップ編集・TSVコピー・CSV出力・削除・クリア）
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
      + '<button type="button" class="cg-zbtn cg-csv-btn" data-dl="csv" title="CSVファイルをダウンロード">CSV出力</button>'
      + '<span class="cg-zpct">100%</span>'
      + '<span class="cg-zinfo"></span>'
      + '</div>'
      + '<div class="cg-zoom-stage" title="ドラッグで移動・ホイールで拡大縮小"></div>'
      + '<div class="cg-tbl-box" hidden>'
      + '<div class="cg-tbl-head">'
      + '<b>座標一覧（点名クリック／ダブルタップで変更可）</b>'
      + '<div class="cg-tbl-acts">'
      + '<button type="button" class="cg-zbtn cg-copy-btn" data-copy="tsv">コピー（表計算）</button>'
      + '<button type="button" class="cg-zbtn" data-copy="csv">CSVコピー</button>'
      + '<button type="button" class="cg-zbtn cg-csv-btn" data-dl="csv">CSV出力</button>'
      + (opt.onClear ? '<button type="button" class="cg-zbtn cg-clr-btn" data-clr="all" title="蓄積した座標一覧をすべて消去">クリア</button>' : '')
      + '</div>'
      + '</div>'
      + '<div class="cg-tbl-scroll"><table class="cg-tbl"><thead><tr><th>点名</th><th>X</th><th>Y</th><th>種別</th><th>距離(m)</th>' + (opt.onDelete ? '<th></th>' : '') + '</tr></thead><tbody></tbody></table></div>'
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
    function startEditCell(cell, ptId, curLabel) {
      if (cell.querySelector('input')) return;
      const inp = doc.createElement('input');
      inp.type = 'text';
      inp.className = 'cg-name-in';
      inp.value = curLabel;
      inp.maxLength = 32;
      inp.setAttribute('aria-label', '点の名前');
      let done = false;
      const commit = saveIt => {
        if (done) return;
        done = true;
        const val = inp.value.trim();
        if (saveIt && val && val !== curLabel && opt.onRename) {
          opt.onRename(ptId, val);
          flashStatus('点名を「' + val + '」に変更しました');
        } else {
          renderTable(currentSnap);
        }
      };
      inp.addEventListener('keydown', e => {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter') { e.preventDefault(); commit(true); }
        else if (e.key === 'Escape') { e.preventDefault(); commit(false); }
      });
      inp.addEventListener('blur', () => commit(true));
      cell.innerHTML = '';
      cell.append(inp);
      inp.focus();
      inp.select();
    }
    function renderTable(s) {
      const rows = toTableRows(s);
      const cols = opt.onDelete ? 6 : 5;
      if (!rows.length) {
        tblBody.innerHTML = '<tr><td colspan="' + cols + '" class="cg-tbl-empty">座標データがまだありません</td></tr>';
        return;
      }
      tblBody.innerHTML = rows.map(r =>
        '<tr>'
        + '<td class="cg-name-cell" data-pt-id="' + esc(r.id) + '">'
        + (opt.onRename
          ? '<button type="button" class="cg-name-btn" data-edit-pt="' + esc(r.id) + '" title="クリックまたはダブルタップで点名を変更">' + esc(r.label) + '</button>'
          : esc(r.label))
        + '</td>'
        + '<td class="num">' + esc(r.x) + '</td>'
        + '<td class="num">' + esc(r.y) + '</td>'
        + '<td>' + esc(r.role) + '</td>'
        + '<td class="num">' + esc(r.dist) + '</td>'
        + (opt.onDelete ? '<td class="cg-del-cell"><button type="button" class="cg-del-btn" data-del-pt="' + esc(r.id) + '" aria-label="点 ' + esc(r.label) + ' を削除" title="この行を削除">×</button></td>' : '')
        + '</tr>'
      ).join('');
    }
    tblBody.addEventListener('click', e => {
      const del = e.target.closest('[data-del-pt]');
      if (del && opt.onDelete) {
        opt.onDelete(del.dataset.delPt);
        return;
      }
      const btn = e.target.closest('[data-edit-pt]');
      if (btn && opt.onRename) {
        const cell = btn.closest('.cg-name-cell');
        startEditCell(cell, btn.dataset.editPt, btn.textContent);
      }
    });
    tblBody.addEventListener('dblclick', e => {
      const cell = e.target.closest('.cg-name-cell');
      if (!cell || !opt.onRename) return;
      const btn = cell.querySelector('[data-edit-pt]');
      if (btn) startEditCell(cell, btn.dataset.editPt, btn.textContent);
    });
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
    wrap.querySelectorAll('[data-dl="csv"]').forEach(b => b.addEventListener('click', () => {
      const rows = toTableRows(currentSnap);
      if (!rows.length) { flashStatus('出力する座標がありません'); return; }
      const csv = toCSV(currentSnap);
      const fn = csvFilename();
      if (opt.onDownloadCsv) opt.onDownloadCsv(csv, fn);
      else downloadCsvFile(doc, win, csv, fn);
      flashStatus('CSV出力完了（' + rows.length + '点）');
    }));
    const clrBtn = wrap.querySelector('[data-clr="all"]');
    if (clrBtn && opt.onClear) {
      clrBtn.addEventListener('click', () => opt.onClear());
    }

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

  root.FxCoordGraph = { isSurveyProg, createStore, createTracker, renderSvg, mountInteractive, toTableRows, toTSV, toCSV, csvFilename };
})(typeof globalThis !== 'undefined' ? globalThis : window);
