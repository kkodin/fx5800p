// 電卓の画面の配置：ディスプレイ・上のボタン・テンキー・タブの画面を、好きな位置と大きさに置く
//   ・縦／横は OS の画面の向きの固定に関係なく選べる（端末の向きと違うときは、画面ごと 90° 回して表示）
//   ・縦と横で、別々に配置を覚える。名前を付けて何種類も保存できる
//   ・文字の大きさは 5 段階
//   状態はアプリの保存データ（S.layout）に入る。app.js から FxLayout.init で呼ぶ
(function (root) {
  'use strict';
  const FS = [0.8, 0.9, 1, 1.15, 1.3];
  const LCD_FONT_PT_PRESETS = [10, 12, 14, 17, 21];
  const CURSOR_SCALE = [0.85, 1, 1.25];
  const APPEARANCE = ['font', 'lcd', 'lcdFont', 'lcdFontPt', 'cursorSide', 'cursorSize'];
  const BLOCKS = ['lcd', 'upper', 'nkeys', 'tabs'];
  const KEY_MIN = { upper: { w: 300, h: 204 }, nkeys: { w: 252, h: 144 } };
  const SNAP_PX = 10;
  const NAMES = { lcd: 'ディスプレイ', upper: '上のボタン', nkeys: 'テンキー', tabs: 'タブの画面' };
  const DEF = {
    // 縦：標準の並び（今までの見た目）。自由配置に切り替えたときの初めの置き方も持つ
    portrait: { mode: 'standard', blocks: { lcd: { x: 0, y: 0, w: 100, h: 28 }, upper: { x: 0, y: 28, w: 100, h: 33 }, nkeys: { x: 0, y: 61, w: 100, h: 39 }, tabs: { x: 0, y: 0, w: 100, h: 28, show: false } } },
    // 横：左にディスプレイとタブ、右にボタン
    landscape: { mode: 'free', blocks: { lcd: { x: 0, y: 0, w: 44, h: 50 }, tabs: { x: 0, y: 50, w: 44, h: 50, show: true }, upper: { x: 44, y: 0, w: 56, h: 47 }, nkeys: { x: 44, y: 47, w: 56, h: 53 } } }
  };
  const clone = o => JSON.parse(JSON.stringify(o));
  let opt = null, st = null, info = { orient: 'portrait', free: false, rotated: false, W: 0, H: 0 };
  let editing = null;
  let menuOpen = false;
  // 電卓のメニューを開いた・閉じた（app.js が呼ぶ）
  function setMenu(open) {
    if (open === menuOpen) return;
    menuOpen = open;
    if (info.free) apply();
    else if (!open) opt.onApply(info);
  }

  function defaults() { return { orient: 'auto', font: 3, lcd: 'wide', lcdFont: 3, lcdFontPt: 14, cursorSize: 2, cursorSide: 'right', portrait: clone(DEF.portrait), landscape: clone(DEF.landscape), presets: [] }; }
  function fix(s) {
    const rawPt = s && s.lcdFontPt;
    const d = defaults();
    s = Object.assign(d, s || {});
    for (const o of ['portrait', 'landscape']) {
      s[o] = Object.assign(clone(DEF[o]), s[o] || {});
      s[o].blocks = Object.assign(clone(DEF[o].blocks), s[o].blocks || {});
    }
    if (!(s.font >= 1 && s.font <= 5)) s.font = 3;
    // ディスプレイ：wide＝見やすい表示（行・桁を増やす）、real＝実機と同じ 16 桁×4 行
    if (!['wide', 'real'].includes(s.lcd)) s.lcd = 'wide';
    if (!(s.lcdFont >= 1 && s.lcdFont <= 5)) s.lcdFont = 3;
    if (rawPt == null || Number.isNaN(Number(rawPt))) {
      s.lcdFontPt = LCD_FONT_PT_PRESETS[s.lcdFont - 1] || 14;
    }
    s.lcdFontPt = Math.max(8, Math.min(48, Math.round(Number(s.lcdFontPt))));
    if (![1, 2, 3].includes(s.cursorSize)) s.cursorSize = 2;
    if (!['left', 'right'].includes(s.cursorSide)) s.cursorSide = 'right';
    if (!['auto', 'portrait', 'landscape'].includes(s.orient)) s.orient = 'auto';
    if (!Array.isArray(s.presets)) s.presets = [];
    return s;
  }
  function save() { opt.save(st); }
  const presetNameKey = name => name.normalize('NFKC').trim().toLowerCase();
  const validPreset = p => p && typeof p.name === 'string' && ['portrait', 'landscape'].includes(p.orient) && p.layout;
  function disambiguatePresetNames() {
    const presets = st.presets.filter(validPreset);
    const reserved = new Set(presets.map(p => presetNameKey(p.name)));
    const seen = new Set();
    let renamed = false;
    for (const p of presets) {
      const key = presetNameKey(p.name);
      if (seen.has(key)) {
        const side = p.orient === 'landscape' ? '横' : '縦';
        const base = p.name.trim();
        let n = 1, name = base + '（' + side + '）';
        while (reserved.has(presetNameKey(name))) name = base + '（' + side + ' ' + ++n + '）';
        p.name = name;
        reserved.add(presetNameKey(name));
        renamed = true;
      }
      seen.add(key);
    }
    return renamed;
  }

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const halfPercent = value => Math.round(value * 2) / 2;
  const EDGE_EPSILON = 1e-7;
  function overlapsOn(a, b, position, size) {
    return a[position] + a[size] > b[position] + EDGE_EPSILON &&
      b[position] + b[size] > a[position] + EDGE_EPSILON;
  }
  function minSize(block) {
    const keys = KEY_MIN[block];
    return keys ? { w: Math.min(100, keys.w / info.W * 100), h: Math.min(100, keys.h / info.H * 100) } : { w: 12, h: 8 };
  }
  function displayedBlock(block, saved) {
    if (!KEY_MIN[block]) return saved;
    const min = minSize(block);
    const w = clamp(saved.w, min.w, 100), h = clamp(saved.h, min.h, 100);
    return { ...saved, w, h, x: clamp(saved.x, 0, 100 - w), y: clamp(saved.y, 0, 100 - h) };
  }
  function snapSize(rect, neighbors, min, axis) {
    const horizontal = axis === 'w';
    const origin = horizontal ? 'x' : 'y', across = horizontal ? 'y' : 'x', span = horizontal ? 'h' : 'w';
    const scale = horizontal ? info.W : info.H;
    const edge = rect[origin] + rect[axis];
    let distance = SNAP_PX, size = rect[axis];
    for (const other of neighbors) {
      if (!overlapsOn(rect, other, across, span)) continue;
      const gap = Math.abs(edge - other[origin]) * scale / 100;
      const candidate = other[origin] - rect[origin];
      if (gap > distance || candidate < min[axis]) continue;
      distance = gap;
      size = candidate;
    }
    return size;
  }

  // ひとつの軸ずつ、現在位置から行き先までに触れる最初の縁で止める。
  // すでに重なっている窓は障害とせず、外へ引き離せるようにする。
  function stopAtBlock(rect, neighbors, axis, target) {
    const start = rect[axis];
    if (Math.abs(target - start) <= EDGE_EPSILON) return start;
    const horizontal = axis === 'x';
    const across = horizontal ? 'y' : 'x';
    const alongSize = horizontal ? 'w' : 'h';
    const acrossSize = horizontal ? 'h' : 'w';
    const forward = target > start;
    for (const other of neighbors) {
      if (!overlapsOn(rect, other, across, acrossSize)) continue;
      if (forward) {
        const edge = other[axis] - rect[alongSize];
        if (edge >= start - EDGE_EPSILON) target = Math.min(target, edge);
      } else {
        const edge = other[axis] + other[alongSize];
        if (edge <= start + EDGE_EPSILON) target = Math.max(target, edge);
      }
    }
    return target;
  }

  // ---- 画面に当てはめる ----
  function apply() {
    const calc = opt.calc, vw = window.innerWidth, vh = window.innerHeight;
    const natural = vw > vh ? 'landscape' : 'portrait';
    const o = st.orient === 'auto' ? natural : st.orient;
    const rotated = o !== natural;
    const W = rotated ? vh : vw, H = rotated ? vw : vh;
    const L = st[o], free = L.mode === 'free' || !!editing;
    info = { orient: o, free, rotated, W, H };
    document.documentElement.style.setProperty('--fs', String(FS[st.font - 1]));
    document.documentElement.classList.toggle('lo-free', free);
    calc.classList.toggle('free', free);
    calc.classList.toggle('rotated', rotated);
    calc.classList.toggle('lo-landscape', o === 'landscape');
    calc.classList.toggle('cursor-left', st.cursorSide === 'left');
    calc.style.setProperty('--pad-scale', CURSOR_SCALE[st.cursorSize - 1]);
    if (free || rotated) {
      const width = free ? W : Math.min(W, 480);
      calc.style.width = width + 'px'; calc.style.height = H + 'px';
      calc.style.transform = rotated ? 'translate(' + vw + 'px,' + ((W - width) / 2) + 'px) rotate(90deg)' : '';
    } else { calc.style.width = calc.style.height = calc.style.transform = ''; }
    // メニューを開いている間（自由配置）は、ディスプレイを「上のボタン」の場所まで広げる（テンキーは残す）
    const menuBig = free && menuOpen && !editing;
    const u = displayedBlock('upper', L.blocks.upper), l0 = L.blocks.lcd;
    const big = menuBig ? { x: Math.min(l0.x, u.x), y: Math.min(l0.y, u.y), w: Math.max(l0.x + l0.w, u.x + u.w) - Math.min(l0.x, u.x), h: Math.max(l0.y + l0.h, u.y + u.h) - Math.min(l0.y, u.y) } : null;
    for (const b of BLOCKS) {
      const el = calc.querySelector('[data-blk="' + b + '"]');
      let p = displayedBlock(b, L.blocks[b]);
      if (!el) continue;
      if (free) {
        el.hidden = (b === 'tabs' && !p.show) || (menuBig && b === 'upper');
        if (menuBig && b === 'lcd') p = big;
        el.style.zIndex = menuBig && b === 'lcd' ? 6 : '';
        el.style.left = p.x + '%'; el.style.top = p.y + '%'; el.style.width = p.w + '%'; el.style.height = p.h + '%';
      } else {
        el.hidden = b === 'tabs';
        el.style.left = el.style.top = el.style.width = el.style.height = '';
      }
    }
    if (opt.onApply) opt.onApply(info);
  }

  // ---- 配置を変える（ブロックを動かす・大きさを変える） ----
  function toLocal(dx, dy) { return info.rotated ? { dx: dy, dy: -dx } : { dx, dy }; }
  function bindLcdResize() {
    const handle = opt.calc.querySelector('#lcdResize');
    if (!handle) return;
    let drag = null;
    const resize = (layout, value) => {
      const max = Number(handle.getAttribute('aria-valuemax'));
      const next = Math.round(Math.min(max, Math.max(0, value)));
      if (next === (layout.lcdExtra || 0)) return;
      layout.lcdExtra = next;
      opt.onApply(info);
    };
    handle.addEventListener('pointerdown', e => {
      if (drag || e.button !== 0 || info.free || menuOpen) return;
      e.preventDefault();
      handle.focus({ preventScroll: true });
      try { handle.setPointerCapture(e.pointerId); } catch { /* つまみの上ではそのまま動かせる */ }
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, layout: st[info.orient],
        rotated: info.rotated, start: Number(handle.getAttribute('aria-valuenow')) };
    });
    handle.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id || info.free || menuOpen ||
          drag.layout !== st[info.orient] || drag.rotated !== info.rotated) return;
      resize(drag.layout, drag.start + toLocal(e.clientX - drag.x, e.clientY - drag.y).dy);
    });
    const finish = e => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      save();
    };
    handle.addEventListener('pointerup', finish);
    handle.addEventListener('pointercancel', finish);
    handle.addEventListener('lostpointercapture', finish);
    handle.addEventListener('keydown', e => {
      const current = Number(handle.getAttribute('aria-valuenow'));
      const rotated = info.rotated;
      const targets = { [rotated ? 'ArrowLeft' : 'ArrowDown']: current + 24,
        [rotated ? 'ArrowRight' : 'ArrowUp']: current - 24,
        Home: 0, End: Number(handle.getAttribute('aria-valuemax')) };
      if (!Object.hasOwn(targets, e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      resize(st[info.orient], targets[e.key]);
      save();
    });
  }
  function startEdit() {
    if (editing) return;
    const L = st[info.orient];
    editing = { before: clone(L) };
    L.mode = 'free';
    apply();
    const calc = opt.calc;
    calc.classList.add('lo-edit');
    for (const b of BLOCKS) {
      const el = calc.querySelector('[data-blk="' + b + '"]');
      if (!el) continue;
      const ov = document.createElement('div'); ov.className = 'lo-ov'; ov.innerHTML = '<b>' + NAMES[b] + '</b>';
      const rs = document.createElement('div'); rs.className = 'lo-rs'; rs.title = '大きさを変える';
      ov.append(rs); el.append(ov);
      dragOn(ov, b, 'move'); dragOn(rs, b, 'size');
    }
    const bar = document.createElement('div'); bar.className = 'lo-bar'; bar.id = 'loBar';
    const tabsShown = () => st[info.orient].blocks.tabs.show;
    bar.innerHTML = '<span>' + (info.orient === 'landscape' ? '横' : '縦') + 'の配置：ブロックをつかんで動かす・右下で大きさ</span>'
      + '<button type="button" data-lo="tabs">' + (tabsShown() ? 'タブの画面を隠す' : 'タブの画面を出す') + '</button>'
      + '<button type="button" data-lo="reset">初めの配置</button>'
      + '<button type="button" data-lo="cancel">やめる</button>'
      + '<button type="button" data-lo="done" class="primary">完了</button>';
    // 帯も電卓の画面の中に置き、回したときに一緒に回るようにする
    opt.calc.append(bar);
    bar.addEventListener('click', e => {
      const a = e.target.closest('[data-lo]'); if (!a) return;
      const k = a.dataset.lo, L2 = st[info.orient];
      if (k === 'tabs') { L2.blocks.tabs.show = !L2.blocks.tabs.show; a.textContent = L2.blocks.tabs.show ? 'タブの画面を隠す' : 'タブの画面を出す'; apply(); }
      else if (k === 'reset') { L2.blocks = clone(DEF[info.orient].blocks); if (info.orient === 'portrait') L2.blocks.tabs.show = false; apply(); }
      else if (k === 'cancel') { st[info.orient] = editing.before; endEdit(false); }
      else if (k === 'done') endEdit(true);
    });
  }
  function endEdit(keep) {
    const calc = opt.calc;
    calc.classList.remove('lo-edit');
    calc.querySelectorAll('.lo-ov').forEach(x => x.remove());
    const bar = document.getElementById('loBar'); if (bar) bar.remove();
    editing = null;
    save(); apply();
    if (opt.toast) opt.toast(keep ? '配置を覚えました（' + (info.orient === 'landscape' ? '横' : '縦') + '）' : '配置の変更をやめました');
  }
  function dragOn(el, b, kind) {
    let d = null;
    el.addEventListener('pointerdown', e => {
      if (e.button !== 0 || (kind === 'move' && e.target.classList.contains('lo-rs'))) return;
      e.preventDefault(); e.stopPropagation();
      try { el.setPointerCapture(e.pointerId); } catch { /* 捕まえられなくても動かせる */ }
      const blocks = st[info.orient].blocks;
      d = { id: e.pointerId, x: e.clientX, y: e.clientY, orient: info.orient, W: info.W, H: info.H,
        p: { ...displayedBlock(b, blocks[b]) } };
      const blk = opt.calc.querySelector('[data-blk="' + b + '"]'); opt.calc.querySelectorAll('.blk').forEach(x => { x.style.zIndex = ''; }); blk.style.zIndex = 5;
    });
    el.addEventListener('pointermove', e => {
      if (!d || e.pointerId !== d.id || d.orient !== info.orient || d.W !== info.W || d.H !== info.H) return;
      const m = toLocal(e.clientX - d.x, e.clientY - d.y);
      const px = m.dx / info.W * 100, py = m.dy / info.H * 100, blocks = st[info.orient].blocks;
      const neighbors = BLOCKS.filter(id => id !== b && (id !== 'tabs' || blocks.tabs.show))
        .map(id => displayedBlock(id, blocks[id]));
      const rect = { ...d.p };
      if (kind === 'move') {
        const current = displayedBlock(b, blocks[b]);
        const x = clamp(halfPercent(d.p.x + px), 0, 100 - rect.w);
        const y = clamp(halfPercent(d.p.y + py), 0, 100 - rect.h);
        rect.x = current.x;
        rect.y = current.y;
        rect.x = stopAtBlock(rect, neighbors, 'x', x);
        rect.y = stopAtBlock(rect, neighbors, 'y', y);
      } else {
        const min = minSize(b);
        rect.w = clamp(halfPercent(rect.w + px), min.w, 100 - rect.x);
        rect.h = clamp(halfPercent(rect.h + py), min.h, 100 - rect.y);
        const w = snapSize(rect, neighbors, min, 'w');
        rect.h = snapSize(rect, neighbors, min, 'h');
        rect.w = w;
      }
      Object.assign(blocks[b], rect);
      apply();
    });
    const up = e => { if (d && e.pointerId === d.id) d = null; };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }

  // ---- 設定の画面（SETUP → 配置） ----
  function openSettings() {
    const D = root.FxDialog, h = D.h;
    let dlg = null;
    const refresh = [];
    const update = () => { save(); apply(); refresh.forEach(fn => fn()); };
    function seg(items, current, on) {
      const buttons = items.map(([v, t]) =>
        h('button', { type: 'button', text: t, onclick: () => { on(v); update(); } }));
      for (const [i, [value]] of items.entries()) {
        const refreshButton = () => {
          const active = value === current();
          buttons[i].classList.toggle('on', active);
          buttons[i].setAttribute('aria-pressed', String(active));
        };
        refresh.push(refreshButton);
        refreshButton();
      }
      return h('div', { class: 'lo-seg' }, buttons);
    }
    const presetBox = h('div', { class: 'lo-presets' });
    const nameIn = h('input', { placeholder: '例：iPad 横・現場用', maxlength: 30 });
    function drawPresets() {
      presetBox.innerHTML = '';
      if (!st.presets.length) { presetBox.append(h('p', { class: 'lo-note', text: 'まだ保存した配置はありません。' })); return; }
      st.presets.forEach((p, i) => {
        if (!validPreset(p)) return;
        presetBox.append(h('div', { class: 'lo-preset' }, [
          h('div', { class: 'nm', html: '' }, [p.name, h('small', { text: (p.orient === 'landscape' ? '横' : '縦') + '・文字 ' + p.font + '・' + new Date(p.time).toLocaleDateString('ja-JP') })]),
          h('button', { type: 'button', text: '呼び出す', onclick: () => {
            st[p.orient] = clone(p.layout);
            if (info.orient !== p.orient) st.orient = p.orient;
            for (const key of APPEARANCE) if (p[key] != null) st[key] = p[key];
            st = fix(st);
            update();
            opt.toast?.('「' + p.name + '」を呼び出しました');
          } }),
          h('button', { type: 'button', text: '削除', onclick: async () => { if (await D.confirm('配置を消す', '「' + p.name + '」を消します。', '消す', 'danger')) { st.presets.splice(i, 1); save(); drawPresets(); } } })
        ]));
      });
    }
    drawPresets();
    const o = () => info.orient === 'landscape' ? '横' : '縦';
    const modeNote = h('p', { class: 'lo-note' });
    const reset = h('button', { type: 'button', onclick: () => { st[info.orient] = clone(DEF[info.orient]); update(); } });
    const refreshMode = () => {
      modeNote.textContent = 'いまの向き：' + o() + '（' + (st[info.orient].mode === 'free' ? '自由配置' : '標準の並び') + '）';
      reset.textContent = '初めの配置に戻す（' + o() + '）';
    };
    refresh.push(refreshMode);
    refreshMode();
    dlg = D.open({
      title: '配置と大きさ', width: 520,
      body: h('div', { class: 'lo-form' }, [
        h('div', {}, [h('h4', { text: '画面の向き（OS の向きの固定に関係なく選べる）' }),
          seg([['auto', '自動'], ['portrait', '縦'], ['landscape', '横']], () => st.orient, v => { st.orient = v; }),
          h('p', { class: 'lo-note', text: '「縦」「横」に決めると、端末の向きと違うときは画面ごと回して表示します。縦と横で、それぞれの配置を覚えます。' })]),
        h('div', {}, [h('h4', { text: '文字の大きさ（ボタン・タブ・一覧）' }),
          seg([[1, '1 小'], [2, '2'], [3, '3 標準'], [4, '4'], [5, '5 大']], () => st.font, v => { st.font = v; }),
          h('p', { class: 'lo-note', text: 'ボタン・タブの画面・一覧の文字に効きます。' })]),
        h('div', {}, [h('h4', { text: 'ディスプレイの表示' }),
          seg([['wide', '見やすい表示（行と桁を増やす）'], ['real', '実機と同じ（16 桁×4 行）']], () => st.lcd, v => { st.lcd = v; }),
          h('p', { class: 'lo-note', text: '見やすい表示では、ディスプレイの高さと幅に合わせて行と桁が増えます。プログラムの入力・答え・日本語の変数名も残します。実機の表示を確かめるときは「実機と同じ」を選ぶと 16 桁×4 行になります。' }),
          h('h4', { text: 'ディスプレイの文字（ポイント数）' }),
          (() => {
            const setPt = v => {
              const n = Math.max(8, Math.min(48, Math.round(Number(v) || 14)));
              st.lcdFontPt = n;
              update();
            };
            const ptIn = h('input', {
              type: 'number', min: '8', max: '48', step: '1', class: 'lo-pt-in',
              'aria-label': 'ディスプレイの文字のポイント数',
              onchange: e => setPt(e.target.value)
            });
            refresh.push(() => { ptIn.value = String(st.lcdFontPt); });
            ptIn.value = String(st.lcdFontPt);
            return h('div', {}, [
              h('div', { class: 'lo-seg lo-pt-row' }, [
                h('button', { type: 'button', text: '−', onclick: () => setPt(st.lcdFontPt - 1) }),
                ptIn,
                h('span', { class: 'lo-pt-unit', text: 'pt' }),
                h('button', { type: 'button', text: '＋', onclick: () => setPt(st.lcdFontPt + 1) })
              ]),
              seg([[12, '12pt'], [14, '14pt 標準'], [18, '18pt'], [24, '24pt'], [30, '30pt'], [36, '36pt']], () => st.lcdFontPt, setPt)
            ]);
          })(),
          h('p', { class: 'lo-note', text: '8〜48 pt で指定できます。大きくするほど見やすくなります（見やすい表示・曲線測量に反映）。' })]),
        h('div', {}, [h('h4', { text: '並び方' }), modeNote,
          seg([['standard', '標準の並び'], ['free', '自由配置']], () => st[info.orient].mode, v => { st[info.orient].mode = v; }),
          h('p', { class: 'lo-note', text: '標準の並びでは、ディスプレイ下端のつまみを上下に動かすと、キーの縦の大きさも合わせて変わります。' }),
          h('p', { class: 'lo-note', text: '自由配置で窓を動かすと、隣の窓に当たる位置で止まります。サイズ変更では近くの縁に吸い付きます。キーの窓は文字が重ならない大きさまで縮められます。' }),
          h('div', { class: 'lo-seg', style: 'margin-top:8px' }, [h('button', { type: 'button', class: 'on', text: '▦ 配置を変える（動かす・大きさ）', onclick: () => { dlg.close(); startEdit(); } })])]),
        h('div', {}, [h('h4', { text: 'カーソルキーの位置' }),
          seg([['left', '左'], ['right', '右']], () => st.cursorSide, v => { st.cursorSide = v; }),
          h('h4', { text: 'カーソルキーの大きさ' }),
          seg([[1, '小'], [2, '標準'], [3, '大']], () => st.cursorSize, v => { st.cursorSize = v; })]),
        h('div', {}, [h('h4', { text: '名前を付けて保存' }),
          h('div', { class: 'lo-new' }, [nameIn, h('button', { type: 'button', text: '保存', onclick: async () => {
            const n = nameIn.value.trim(); if (!n) { nameIn.focus(); return; }
            const key = presetNameKey(n);
            const i = st.presets.findIndex(p => validPreset(p) && presetNameKey(p.name) === key);
            const item = { name: n, orient: info.orient, layout: clone(st[info.orient]), time: Date.now() };
            for (const field of APPEARANCE) item[field] = st[field];
            if (i >= 0 && !(await D.confirm('配置を上書き', '「' + st.presets[i].name + '」を現在の設定で上書きしますか？', '上書き'))) return;
            if (i >= 0) st.presets[i] = item; else st.presets.push(item);
            save(); drawPresets(); nameIn.value = ''; opt.toast && opt.toast('「' + n + '」を保存しました');
          } })]),
          presetBox]),
        h('div', { class: 'lo-seg' }, [reset])
      ]),
      buttons: [{ label: '閉じる', kind: 'primary' }]
    });
  }

  // ディスプレイ左下の常設ハンドル：自由配置では縦横を可変（他ブロックもボタンが使える最小サイズまで追従）、標準配置では高さを可変
  function bindLcdCornerHandle() {
    const bezel = opt.calc.querySelector('.blk-lcd .bezel');
    if (!bezel) return;
    let handle = opt.calc.querySelector('#lcdCornerHandle');
    if (!handle) {
      handle = document.createElement('button');
      handle.id = 'lcdCornerHandle';
      handle.type = 'button';
      handle.className = 'lcd-corner-handle';
      handle.setAttribute('aria-label', 'ディスプレイの大きさを変える');
      handle.title = 'ドラッグしてディスプレイの大きさを変更';
      handle.innerHTML = '<span aria-hidden="true">⤡</span>';
      bezel.append(handle);
    }
    let drag = null;
    const minW = b => KEY_MIN[b] ? Math.min(85, KEY_MIN[b].w / Math.max(1, info.W) * 100) : 14;
    const minH = b => KEY_MIN[b] ? Math.min(85, KEY_MIN[b].h / Math.max(1, info.H) * 100) : 14;
    handle.addEventListener('pointerdown', e => {
      if (drag || e.button !== 0 || menuOpen || editing) return;
      e.preventDefault();
      e.stopPropagation();
      try { handle.setPointerCapture(e.pointerId); } catch {}
      const L = st[info.orient];
      if (!info.free) {
        const bar = opt.calc.querySelector('#lcdResize');
        drag = {
          id: e.pointerId, free: false, x: e.clientX, y: e.clientY, layout: L, rotated: info.rotated,
          startExtra: Number(bar && bar.getAttribute('aria-valuenow')) || Number(L.lcdExtra) || 0,
          maxExtra: Number(bar && bar.getAttribute('aria-valuemax')) || 0
        };
        return;
      }
      const start = clone(L.blocks);
      const vis = BLOCKS.filter(b => b !== 'lcd' && (b !== 'tabs' || start.tabs.show));
      const rightNb = vis.filter(b => start[b].x >= start.lcd.x + start.lcd.w - 2.5 && overlapsOn(start.lcd, start[b], 'y', 'h'));
      const leftNb = vis.filter(b => start[b].x + start[b].w <= start.lcd.x + 2.5 && overlapsOn(start.lcd, start[b], 'y', 'h'));
      const belowNb = vis.filter(b => start[b].y >= start.lcd.y + start.lcd.h - 2.5 && overlapsOn(start.lcd, start[b], 'x', 'w'));
      drag = { id: e.pointerId, free: true, x: e.clientX, y: e.clientY, layout: L, start, rightNb, leftNb, belowNb };
    });
    handle.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const loc = toLocal(e.clientX - drag.x, e.clientY - drag.y);
      if (!drag.free) {
        const next = Math.round(clamp(drag.startExtra + loc.dy, 0, drag.maxExtra));
        if (next !== (drag.layout.lcdExtra || 0)) {
          drag.layout.lcdExtra = next;
          opt.onApply(info);
        }
        return;
      }
      const L = drag.layout, s = drag.start;
      const dxPct = loc.dx / Math.max(1, info.W) * 100;
      const dyPct = loc.dy / Math.max(1, info.H) * 100;
      const MIN_LCD_W = 24, MIN_LCD_H = 18;
      // まず開始位置へ戻してから安全に再計算
      for (const b of BLOCKS) L.blocks[b] = Object.assign({}, s[b]);
      // 横幅の変更（左端固定の配置なら右へ広げる、右寄りなら左へ広げる）
      if (s.lcd.x <= 1.5) {
        let maxDw = 100 - (s.lcd.x + s.lcd.w);
        for (const b of drag.rightNb) maxDw = Math.min(maxDw, Math.max(0, s[b].w - minW(b)));
        const dw = clamp(dxPct, MIN_LCD_W - s.lcd.w, maxDw);
        L.blocks.lcd.w = halfPercent(s.lcd.w + dw);
        for (const b of drag.rightNb) {
          L.blocks[b].x = halfPercent(s[b].x + dw);
          L.blocks[b].w = halfPercent(s[b].w - dw);
        }
      } else {
        let maxDl = s.lcd.x;
        for (const b of drag.leftNb) maxDl = Math.min(maxDl, Math.max(0, s[b].w - minW(b)));
        const dl = clamp(-dxPct, MIN_LCD_W - s.lcd.w, maxDl);
        L.blocks.lcd.x = halfPercent(s.lcd.x - dl);
        L.blocks.lcd.w = halfPercent(s.lcd.w + dl);
        for (const b of drag.leftNb) L.blocks[b].w = halfPercent(s[b].w - dl);
      }
      // 縦幅の変更（下のブロックもボタンが使える最小高さまで追従）
      let maxDh = 100 - (s.lcd.y + s.lcd.h);
      for (const b of drag.belowNb) maxDh = Math.min(maxDh, Math.max(0, s[b].h - minH(b)));
      const dh = clamp(dyPct, MIN_LCD_H - s.lcd.h, maxDh);
      L.blocks.lcd.h = halfPercent(s.lcd.h + dh);
      for (const b of drag.belowNb) {
        L.blocks[b].y = halfPercent(s[b].y + dh);
        L.blocks[b].h = halfPercent(s[b].h - dh);
      }
      apply();
    });
    const finish = e => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      save();
    };
    handle.addEventListener('pointerup', finish);
    handle.addEventListener('pointercancel', finish);
    handle.addEventListener('lostpointercapture', finish);
  }
  function init(o) {
    opt = o; st = fix(o.load());
    if (disambiguatePresetNames()) save();
    bindLcdResize();
    bindLcdCornerHandle();
    apply();
    let t; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(apply, 80); });
    if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', () => setTimeout(apply, 120));
  }
  function tabsOpen() {
    return !!(info.free && st && st[info.orient] && st[info.orient].blocks.tabs.show);
  }
  // 関数窓（tabs）を閉じたら空いた分だけディスプレイを自動で広げ、開き直したら元へ戻す
  function toggleTabs(show) {
    if (!st || !info.free) return false;
    const L = st[info.orient];
    const tb = L.blocks.tabs, lcd = L.blocks.lcd;
    const next = show === undefined ? !tb.show : !!show;
    if (next === !!tb.show) return next;
    tb.show = next;
    const others = BLOCKS.filter(b => b !== 'lcd' && b !== 'tabs');
    if (!next) {
      L.lcdBeforeTabs = { x: lcd.x, y: lcd.y, w: lcd.w, h: lcd.h };
      if (Math.abs((lcd.y + lcd.h) - tb.y) <= 2.5 && overlapsOn(lcd, tb, 'x', 'w')) {
        let bottom = tb.y + tb.h;
        for (const b of others) {
          const ob = L.blocks[b];
          if (overlapsOn(lcd, ob, 'x', 'w') && ob.y >= lcd.y + lcd.h - 1) bottom = Math.min(bottom, ob.y);
        }
        if (bottom > lcd.y + lcd.h) lcd.h = halfPercent(Math.min(100 - lcd.y, bottom - lcd.y));
      } else if (Math.abs((lcd.x + lcd.w) - tb.x) <= 2.5 && overlapsOn(lcd, tb, 'y', 'h')) {
        let right = tb.x + tb.w;
        for (const b of others) {
          const ob = L.blocks[b];
          if (overlapsOn(lcd, ob, 'y', 'h') && ob.x >= lcd.x + lcd.w - 1) right = Math.min(right, ob.x);
        }
        if (right > lcd.x + lcd.w) lcd.w = halfPercent(Math.min(100 - lcd.x, right - lcd.x));
      } else if (Math.abs((tb.x + tb.w) - lcd.x) <= 2.5 && overlapsOn(lcd, tb, 'y', 'h')) {
        let left = tb.x;
        for (const b of others) {
          const ob = L.blocks[b];
          if (overlapsOn(lcd, ob, 'y', 'h') && ob.x + ob.w <= lcd.x + 1) left = Math.max(left, ob.x + ob.w);
        }
        if (left < lcd.x) { lcd.w = halfPercent(lcd.w + (lcd.x - left)); lcd.x = halfPercent(left); }
      } else if (Math.abs((tb.y + tb.h) - lcd.y) <= 2.5 && overlapsOn(lcd, tb, 'x', 'w')) {
        let top = tb.y;
        for (const b of others) {
          const ob = L.blocks[b];
          if (overlapsOn(lcd, ob, 'x', 'w') && ob.y + ob.h <= lcd.y + 1) top = Math.max(top, ob.y + ob.h);
        }
        if (top < lcd.y) { lcd.h = halfPercent(lcd.h + (lcd.y - top)); lcd.y = halfPercent(top); }
      }
    } else if (L.lcdBeforeTabs) {
      const prev = L.lcdBeforeTabs;
      lcd.x = prev.x; lcd.y = prev.y; lcd.w = prev.w; lcd.h = prev.h;
      delete L.lcdBeforeTabs;
    } else if (overlapsOn(lcd, tb, 'x', 'w') && overlapsOn(lcd, tb, 'y', 'h')) {
      if (tb.y > lcd.y) lcd.h = halfPercent(Math.max(18, tb.y - lcd.y));
      else if (tb.x > lcd.x) lcd.w = halfPercent(Math.max(24, tb.x - lcd.x));
    }
    save();
    apply();
    return tb.show;
  }
  root.FxLayout = { init, apply, openSettings, startEdit, setMenu, toggleTabs, tabsOpen, get info() { return info; }, get state() { return st; }, FS };
})(typeof globalThis !== 'undefined' ? globalThis : window);
