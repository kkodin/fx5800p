// FMLA（内蔵公式）。実機 fx-5800P の内蔵公式 128 種を全収録。
// 入力: [変数名, 説明, 'ang'?(角度)]  出力: [変数名, 説明, 計算関数, 'ang'?(角度)]
// expr: 自作公式として別名保存（Save formula）するときの式テキスト
(function (root) {
  'use strict';
  const PI = Math.PI;
  const g0 = 9.80665, eps0 = 8.854187817e-12, mu0 = 1.2566370614e-6, Gc = 6.673e-11, Rc = 8.314472;
  const fact = n => { n = Math.round(n); if (n < 0 || n > 170) throw Error('階乗の範囲外'); let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };
  const nCr = (n, r) => { n = Math.round(n); r = Math.round(r); if (r < 0 || r > n) return 0; let a = 1; for (let i = 1; i <= Math.min(r, n - r); i++) a = a * (n - i + 1) / i; return a; };
  const azim = (x1, y1, x2, y2) => { let t = Math.atan2(y2 - y1, x2 - x1); if (t < 0) t += 2 * PI; return t; };

  const F = [
    // 1. 2直線の交角
    { name: '2-Line Int', jp: '2直線の交角', in: [['m1', '傾き1'], ['m2', '傾き2']], out: [['θ', '交角', (v, h) => h.deg(Math.atan(Math.abs((v.m2 - v.m1) / (1 + v.m1 * v.m2)))), 'ang']], expr: '"2-Line Int":T=tan⁻¹(Abs((B-A)÷(1+A×B)))' },
    // 2. 加速度
    { name: 'Acceleration', jp: '加速度', in: [['v0', '初速度'], ['v', '速度'], ['t', '時間']], out: [['a', '加速度', v => (v.v - v.v0) / v.t]], expr: '"Acceleration":A=(V-U)÷T' },
    // 3. 進んだ距離
    { name: 'Advance Dist', jp: '進んだ距離', in: [['v0', '初速度'], ['a', '加速度'], ['t', '時間']], out: [['x', '距離', v => v.v0 * v.t + 0.5 * v.a * v.t * v.t]], expr: '"Advance Dist":X=V×T+0.5×A×T²' },
    // 4. 三角形の解法（三辺既知）
    { name: 'Area&IntAngl', jp: '三角形の解法（三辺既知）', in: [['a', '辺a'], ['b', '辺b'], ['c', '辺c']], out: [
      ['A', '角A', (v, h) => h.deg(Math.acos((v.b * v.b + v.c * v.c - v.a * v.a) / (2 * v.b * v.c))), 'ang'],
      ['B', '角B', (v, h) => h.deg(Math.acos((v.a * v.a + v.c * v.c - v.b * v.b) / (2 * v.a * v.c))), 'ang'],
      ['C', '角C', (v, h) => h.deg(Math.acos((v.a * v.a + v.b * v.b - v.c * v.c) / (2 * v.a * v.b))), 'ang'],
      ['S', '面積', v => { const s = (v.a + v.b + v.c) / 2; return Math.sqrt(s * (s - v.a) * (s - v.b) * (s - v.c)); }]], expr: '"Area&IntAngl":S=√(((A+B+C)÷2)×((A+B+C)÷2-A)×((A+B+C)÷2-B)×((A+B+C)÷2-C))' },
    // 5. 等差数列の和
    { name: 'ArithProgSum', jp: '等差数列の和', in: [['a', '初項'], ['d', '公差'], ['n', '項数']], out: [['S', '和', v => v.n * (2 * v.a + (v.n - 1) * v.d) / 2]], expr: '"ArithProgSum":S=N×(2×A+(N-1)×D)÷2' },
    // 6. 気体分子の平均速度
    { name: 'AvgGasMolSpd', jp: '気体分子の平均速度', in: [['T', '絶対温度 K'], ['M', 'モル質量 kg/mol']], out: [['v', '平均速度 m/s', v => Math.sqrt(8 * Rc * v.T / (PI * v.M))]], expr: '"AvgGasMolSpd":V=√(8×8.314472×T÷(π×M))' },
    // 7. 座標軸の移動・回転
    { name: 'AxisMov&Rota', jp: '座標軸の移動、回転', in: [['x', 'X'], ['y', 'Y'], ['x0', '移動X0'], ['y0', '移動Y0'], ['θ', '回転角', 'ang']], out: [
      ['X\'', '変換後X', (v, h) => (v.x - v.x0) * Math.cos(h.rad(v.θ)) + (v.y - v.y0) * Math.sin(h.rad(v.θ))],
      ['Y\'', '変換後Y', (v, h) => -(v.x - v.x0) * Math.sin(h.rad(v.θ)) + (v.y - v.y0) * Math.cos(h.rad(v.θ))]], expr: '"AxisMov&Rota":P=(X-A)×cos(T)+(Y-B)×sin(T):Q=-(X-A)×sin(T)+(Y-B)×cos(T)' },
    // 8-10. ベルヌーイの定理 (1)(2)(3)
    { name: 'Bernoulli 1', jp: 'ベルヌーイの定理（1）全水頭', in: [['p', '圧力 Pa'], ['ρ', '密度 kg/m³'], ['v', '流速 m/s'], ['z', '高さ m']], out: [['H', '全水頭 m', v => v.p / (v.ρ * g0) + v.v * v.v / (2 * g0) + v.z]], expr: '"Bernoulli 1":H=P÷(D×9.80665)+V²÷(2×9.80665)+Z' },
    { name: 'Bernoulli 2', jp: 'ベルヌーイの定理（2）圧力', in: [['H', '全水頭 m'], ['ρ', '密度 kg/m³'], ['v', '流速 m/s'], ['z', '高さ m']], out: [['p', '圧力 Pa', v => v.ρ * g0 * (v.H - v.z - v.v * v.v / (2 * g0))]], expr: '"Bernoulli 2":P=D×9.80665×(H-Z-V²÷(2×9.80665))' },
    { name: 'Bernoulli 3', jp: 'ベルヌーイの定理（3）流速', in: [['H', '全水頭 m'], ['p', '圧力 Pa'], ['ρ', '密度 kg/m³'], ['z', '高さ m']], out: [['v', '流速 m/s', v => Math.sqrt(2 * g0 * (v.H - v.z - v.p / (v.ρ * g0)))]], expr: '"Bernoulli 3":V=√(2×9.80665×(H-Z-P÷(D×9.80665)))' },
    // 11. 2項分布の確率関数
    { name: 'Binomial PD', jp: '2項分布の確率関数', in: [['n', '試行回数'], ['x', '成功回数'], ['p', '成功確率']], out: [['P', '確率', v => nCr(v.n, v.x) * (v.p ** v.x) * ((1 - v.p) ** (v.n - v.x))]], expr: '"Binomial PD":Q=(NℂX)×P^(X)×(1-P)^(N-X)' },
    // 12. 中間点の座標
    { name: 'C-PointCoord', jp: '中間点の座標', in: [['Xa', '点A X'], ['Ya', '点A Y'], ['Xb', '点B X'], ['Yb', '点B Y']], out: [['Xc', '中点X', v => (v.Xa + v.Xb) / 2], ['Yc', '中点Y', v => (v.Ya + v.Yb) / 2]], expr: '"C-PointCoord":X=(A+C)÷2:Y=(B+D)÷2' },
    // 13-14. カルノーサイクルの効率 (1)(2)
    { name: 'CarnotCycEf1', jp: 'カルノーサイクルの効率（1）温度', in: [['T1', '高温熱源 K'], ['T2', '低温熱源 K']], out: [['η', '効率', v => 1 - v.T2 / v.T1]], expr: '"CarnotCycEf1":E=1-B÷A' },
    { name: 'CarnotCycEf2', jp: 'カルノーサイクルの効率（2）熱量', in: [['Q1', '吸収熱量'], ['Q2', '放出熱量']], out: [['η', '効率', v => 1 - v.Q2 / v.Q1]], expr: '"CarnotCycEf2":E=1-B÷A' },
    // 15-16. 向心力（遠心力）(1)(2)
    { name: 'CentriForce1', jp: '向心力（遠心力）（1）速度', in: [['m', '質量'], ['v', '速度'], ['r', '半径']], out: [['F', '力', v => v.m * v.v * v.v / v.r]], expr: '"CentriForce1":F=M×V²÷R' },
    { name: 'CentriForce2', jp: '向心力（遠心力）（2）角速度', in: [['m', '質量'], ['r', '半径'], ['ω', '角速度 rad/s']], out: [['F', '力', v => v.m * v.r * v.ω * v.ω]], expr: '"CentriForce2":F=M×R×W²' },
    // 17. 弦を伝わる波の速さ
    { name: 'ChordWarVel', jp: '弦を伝わる波の速さ', in: [['S', '張力 N'], ['ρ', '線密度 kg/m']], out: [['v', '速さ m/s', v => Math.sqrt(v.S / v.ρ)]], expr: '"ChordWarVel":V=√(S÷D)' },
    // 18-21. 円錐・円柱
    { name: 'CircCone Lat', jp: '円錐の側面積', in: [['r', '半径'], ['h', '高さ']], out: [['S', '側面積', v => PI * v.r * Math.hypot(v.r, v.h)]], expr: '"CircCone Lat":S=π×R×√(R²+H²)' },
    { name: 'CircCone Vol', jp: '円錐の体積', in: [['r', '半径'], ['h', '高さ']], out: [['V', '体積', v => PI * v.r * v.r * v.h / 3]], expr: '"CircCone Vol":V=π×R²×H÷3' },
    { name: 'CircCylinLat', jp: '円柱の側面積', in: [['r', '半径'], ['h', '高さ']], out: [['S', '側面積', v => 2 * PI * v.r * v.h]], expr: '"CircCylinLat":S=2×π×R×H' },
    { name: 'CircCylinVol', jp: '円柱の体積', in: [['r', '半径'], ['h', '高さ']], out: [['V', '体積', v => PI * v.r * v.r * v.h]], expr: '"CircCylinVol":V=π×R²×H' },
    // 22-24. 円運動の周期 (1)(2)(3)
    { name: 'CircMotCyc 1', jp: '円運動の周期（1）角速度', in: [['ω', '角速度 rad/s']], out: [['T', '周期 s', v => 2 * PI / v.ω]], expr: '"CircMotCyc 1":T=2×π÷W' },
    { name: 'CircMotCyc 2', jp: '円運動の周期（2）半径・速度', in: [['r', '半径'], ['v', '速さ']], out: [['T', '周期 s', v => 2 * PI * v.r / v.v]], expr: '"CircMotCyc 2":T=2×π×R÷V' },
    { name: 'CircMotCyc 3', jp: '円運動の周期（3）周波数', in: [['f', '周波数 Hz']], out: [['T', '周期 s', v => 1 / v.f]], expr: '"CircMotCyc 3":T=1÷F' },
    // 25. 円の面積
    { name: 'Circle Area', jp: '円の面積', in: [['r', '半径']], out: [['S', '面積', v => PI * v.r * v.r]], expr: '"Circle Area":S=π×R²' },
    // 26. 導体の抵抗
    { name: 'ConductResis', jp: '導体の抵抗', in: [['ρ', '抵抗率 Ω・m'], ['l', '長さ m'], ['A', '断面積 m²']], out: [['R', '抵抗 Ω', v => v.ρ * v.l / v.A]], expr: '"ConductResis":R=D×L÷A' },
    // 27-28. 連続の式 (1)(2)
    { name: 'Cont Equa 1', jp: '連続の式（1）流量', in: [['A', '断面積 m²'], ['v', '流速 m/s']], out: [['Q', '流量 m³/s', v => v.A * v.v]], expr: '"Cont Equa 1":Q=A×V' },
    { name: 'Cont Equa 2', jp: '連続の式（2）流速2', in: [['A1', '断面積1'], ['v1', '流速1'], ['A2', '断面積2']], out: [['v2', '流速2', v => v.A1 * v.v1 / v.A2]], expr: '"Cont Equa 2":U=A×V÷B' },
    // 29-30. Y-Δ 変換
    { name: 'Conv Y →Δ', jp: 'Y→Δ 変換', in: [['Ra', 'Ra'], ['Rb', 'Rb'], ['Rc', 'Rc']], out: [
      ['R1', 'R1(bc)', v => (v.Ra * v.Rb + v.Rb * v.Rc + v.Rc * v.Ra) / v.Ra],
      ['R2', 'R2(ca)', v => (v.Ra * v.Rb + v.Rb * v.Rc + v.Rc * v.Ra) / v.Rb],
      ['R3', 'R3(ab)', v => (v.Ra * v.Rb + v.Rb * v.Rc + v.Rc * v.Ra) / v.Rc]], expr: '"Conv Y-D":X=(A×B+B×C+C×A)÷A' },
    { name: 'Conv Δ →Y', jp: 'Δ→Y 変換', in: [['R1', 'R1'], ['R2', 'R2'], ['R3', 'R3']], out: [
      ['Ra', 'Ra', v => v.R2 * v.R3 / (v.R1 + v.R2 + v.R3)],
      ['Rb', 'Rb', v => v.R3 * v.R1 / (v.R1 + v.R2 + v.R3)],
      ['Rc', 'Rc', v => v.R1 * v.R2 / (v.R1 + v.R2 + v.R3)]], expr: '"Conv D-Y":X=B×C÷(A+B+C)' },
    // 31. 方向角と距離による座標計算
    { name: 'Coord Calc', jp: '方向角と距離による座標計算', in: [['Xa', '既知点X'], ['Ya', '既知点Y'], ['θ', '方向角', 'ang'], ['L', '距離']], out: [['Xb', '求点X', (v, h) => v.Xa + v.L * Math.cos(h.rad(v.θ))], ['Yb', '求点Y', (v, h) => v.Ya + v.L * Math.sin(h.rad(v.θ))]], expr: '"Coord Calc":X=A+L×cos(T):Y=B+L×sin(T)' },
    // 32. 余弦定理
    { name: 'CosinTheorem', jp: '余弦定理', in: [['b', '辺b'], ['c', '辺c'], ['A', '夾角A', 'ang']], out: [['a', '辺a', (v, h) => Math.sqrt(v.b * v.b + v.c * v.c - 2 * v.b * v.c * Math.cos(h.rad(v.A)))]], expr: '"CosinTheorem":A=√(B²+C²-2×B×C×cos(T))' },
    // 33. クーロンの法則
    { name: "Coulomb'sLaw", jp: 'クーロンの法則', in: [['q1', '電荷1 C'], ['q2', '電荷2 C'], ['r', '距離 m']], out: [['F', '力 N', v => v.q1 * v.q2 / (4 * PI * eps0 * v.r * v.r)]], expr: '"CoulombLaw":F=A×B÷(4×π×8.854187817ᴇ-12×R²)' },
    // 34. 3乗の和
    { name: 'Cubes Sum', jp: '3乗の和', in: [['n', 'n']], out: [['S', '和', v => (v.n * (v.n + 1) / 2) ** 2]], expr: '"Cubes Sum":S=(N×(N+1)÷2)²' },
    // 35. 電流利得
    { name: 'Current Gain', jp: '電流利得', in: [['I1', '入力電流'], ['I2', '出力電流']], out: [['G', '利得 dB', v => 20 * Math.log10(v.I2 / v.I1)]], expr: '"Current Gain":G=20×log(B÷A)' },
    // 36. 偏差値
    { name: 'Deviation', jp: '偏差値', in: [['x', '得点'], ['m', '平均'], ['σ', '標準偏差']], out: [['T', '偏差値', v => 50 + 10 * (v.x - v.m) / v.σ]], expr: '"Deviation":T=50+10×(X-M)÷S' },
    // 37. 逆計算
    { name: 'Dist&DirecAn', jp: '逆計算（2点の距離と方向角）', in: [['Xa', '点A X'], ['Ya', '点A Y'], ['Xb', '点B X'], ['Yb', '点B Y']], out: [
      ['L', '距離', v => Math.hypot(v.Xb - v.Xa, v.Yb - v.Ya)],
      ['θ', '方向角', (v, h) => h.deg(azim(v.Xa, v.Ya, v.Xb, v.Yb)), 'ang']], expr: '"Dist&DirecAn":L=√((C-A)²+(D-B)²)' },
    // 38. ドップラー効果
    { name: 'Doppler', jp: 'ドップラー効果', in: [['f0', '音源周波数'], ['V', '音速'], ['vo', '観測者速度'], ['vs', '音源速度']], out: [['f', '観測周波数', v => v.f0 * (v.V - v.vo) / (v.V - v.vs)]], expr: '"Doppler":F=A×(V-B)÷(V-C)' },
    // 39. 落下距離
    { name: 'DropDistance', jp: '落下距離', in: [['t', '時間 s']], out: [['h', '距離 m', v => g0 * v.t * v.t / 2]], expr: '"DropDistance":H=9.80665×T²÷2' },
    // 40. 弾性エネルギー
    { name: 'Elastic Enr', jp: '弾性エネルギー', in: [['k', 'ばね定数 N/m'], ['x', '伸び m']], out: [['U', 'エネルギー J', v => 0.5 * v.k * v.x * v.x]], expr: '"Elastic Enr":U=0.5×K×X²' },
    // 41-43. 静電容量に蓄えられるエネルギー (1)(2)(3)
    { name: 'ElecCap ES 1', jp: '静電容量のエネルギー（1）Q・V', in: [['Q', '電荷 C'], ['V', '電圧 V']], out: [['W', 'エネルギー J', v => 0.5 * v.Q * v.V]], expr: '"ElecCap ES 1":W=0.5×Q×V' },
    { name: 'ElecCap ES 2', jp: '静電容量のエネルギー（2）C・V', in: [['C', '静電容量 F'], ['V', '電圧 V']], out: [['W', 'エネルギー J', v => 0.5 * v.C * v.V * v.V]], expr: '"ElecCap ES 2":W=0.5×C×V²' },
    { name: 'ElecCap ES 3', jp: '静電容量のエネルギー（3）Q・C', in: [['Q', '電荷 C'], ['C', '静電容量 F']], out: [['W', 'エネルギー J', v => 0.5 * v.Q * v.Q / v.C]], expr: '"ElecCap ES 3":W=0.5×Q²÷C' },
    // 44-45. 静電界エネルギー密度 (1)(2)
    { name: 'ElecFldEDS 1', jp: '静電界エネルギー密度（1）ε・E', in: [['ε', '誘電率'], ['E', '電界強さ']], out: [['w', '密度 J/m³', v => 0.5 * v.ε * v.E * v.E]], expr: '"ElecFldEDS 1":W=0.5×A×E²' },
    { name: 'ElecFldEDS 2', jp: '静電界エネルギー密度（2）D・E', in: [['D', '電束密度'], ['E', '電界強さ']], out: [['w', '密度 J/m³', v => 0.5 * v.D * v.E]], expr: '"ElecFldEDS 2":W=0.5×D×E' },
    // 46. 電界の強さ
    { name: 'ElecFldStren', jp: '電界の強さ', in: [['Q', '電荷 C'], ['r', '距離 m']], out: [['E', '電界 V/m', v => v.Q / (4 * PI * eps0 * v.r * v.r)]], expr: '"ElecFldStren":E=Q÷(4×π×8.854187817ᴇ-12×R²)' },
    // 47. 電気振動の周波数
    { name: 'ElecOsciFreq', jp: '電気振動の周波数', in: [['L', 'インダクタンス H'], ['C', '静電容量 F']], out: [['f', '周波数 Hz', v => 1 / (2 * PI * Math.sqrt(v.L * v.C))]], expr: '"ElecOsciFreq":F=1÷(2×π×√(L×C))' },
    // 48. 楕円の面積
    { name: 'Ellipse Area', jp: '楕円の面積', in: [['a', '長半径'], ['b', '短半径']], out: [['S', '面積', v => PI * v.a * v.b]], expr: '"Ellipse Area":S=π×A×B' },
    // 49. エンタルピー
    { name: 'Enthalpy', jp: 'エンタルピー', in: [['U', '内部エネルギー'], ['P', '圧力'], ['V', '体積']], out: [['H', 'エンタルピー', v => v.U + v.P * v.V]], expr: '"Enthalpy":H=U+P×V' },
    // 50. 指数分布の確率関数
    { name: 'Exponent PD', jp: '指数分布の確率関数', in: [['λ', 'パラメータλ'], ['x', 'x (≥0)']], out: [['f', '確率密度', v => v.x < 0 ? 0 : v.λ * Math.exp(-v.λ * v.x)]], expr: '"Exponent PD":F=A×e^(-A×X)' },
    // 51. 幾何分布の確率関数
    { name: 'Geom PD', jp: '幾何分布の確率関数', in: [['p', '成功確率'], ['x', '試行回数(≥1)']], out: [['P', '確率', v => v.p * ((1 - v.p) ** (v.x - 1))]], expr: '"Geom PD":Q=P×(1-P)^(X-1)' },
    // 52. 等比数列の和
    { name: 'GeomProg Sum', jp: '等比数列の和', in: [['a', '初項'], ['r', '公比'], ['n', '項数']], out: [['S', '和', v => v.r === 1 ? v.a * v.n : v.a * (1 - v.r ** v.n) / (1 - v.r)]], expr: '"GeomProg Sum":S=A×(1-R^(N))÷(1-R)' },
    // 53. 熱量
    { name: 'HeatQuantity', jp: '熱量', in: [['m', '質量'], ['c', '比熱'], ['ΔT', '温度変化']], out: [['Q', '熱量', v => v.m * v.c * v.ΔT]], expr: '"HeatQuantity":Q=M×C×T' },
    // 54. ヘロンの公式
    { name: 'HeronFormula', jp: 'ヘロンの公式', in: [['a', '辺a'], ['b', '辺b'], ['c', '辺c']], out: [['S', '面積', v => { const s = (v.a + v.b + v.c) / 2, q = s * (s - v.a) * (s - v.b) * (s - v.c); if (q < 0) throw Error('三角形になりません'); return Math.sqrt(q); }]], expr: '"HeronFormula":S=√(((A+B+C)÷2)×((A+B+C)÷2-A)×((A+B+C)÷2-B)×((A+B+C)÷2-C))' },
    // 55. 超幾何分布の確率関数
    { name: 'HyperGeom PD', jp: '超幾何分布の確率関数', in: [['N', '母集団N'], ['M', '当たり数M'], ['n', '抽出数n'], ['x', '当たり回数x']], out: [['P', '確率', v => nCr(v.M, v.x) * nCr(v.N - v.M, v.n - v.x) / nCr(v.N, v.n)]], expr: '"HyperGeom PD":P=(MℂX)×((N-M)ℂ(K-X))÷(NℂK)' },
    // 56. 誘導起電力
    { name: 'I E Force', jp: '誘導起電力', in: [['N', '巻数'], ['ΔΦ', '磁束変化 Wb'], ['Δt', '時間変化 s']], out: [['V', '起電力 V', v => -v.N * v.ΔΦ / v.Δt]], expr: '"I E Force":V=-N×A÷T' },
    // 57-60. 理想気体の状態方程式 (1)-(4)
    { name: 'IdlGasStaEq1', jp: '理想気体の状態方程式（1）圧力P', in: [['n', '物質量 mol'], ['T', '温度 K'], ['V', '体積 m³']], out: [['P', '圧力 Pa', v => v.n * Rc * v.T / v.V]], expr: '"IdlGasStaEq1":P=N×8.314472×T÷V' },
    { name: 'IdlGasStaEq2', jp: '理想気体の状態方程式（2）体積V', in: [['n', '物質量 mol'], ['T', '温度 K'], ['P', '圧力 Pa']], out: [['V', '体積 m³', v => v.n * Rc * v.T / v.P]], expr: '"IdlGasStaEq2":V=N×8.314472×T÷P' },
    { name: 'IdlGasStaEq3', jp: '理想気体の状態方程式（3）温度T', in: [['P', '圧力 Pa'], ['V', '体積 m³'], ['n', '物質量 mol']], out: [['T', '温度 K', v => v.P * v.V / (v.n * Rc)]], expr: '"IdlGasStaEq3":T=P×V÷(N×8.314472)' },
    { name: 'IdlGasStaEq4', jp: '理想気体の状態方程式（4）物質量n', in: [['P', '圧力 Pa'], ['V', '体積 m³'], ['T', '温度 K']], out: [['n', '物質量 mol', v => v.P * v.V / (Rc * v.T)]], expr: '"IdlGasStaEq4":N=P×V÷(8.314472×T)' },
    // 61. 臨界角
    { name: 'IncCritAngle', jp: '臨界角', in: [['n1', '媒質1屈折率'], ['n2', '媒質2屈折率']], out: [['θc', '臨界角', (v, h) => h.deg(Math.asin(v.n2 / v.n1)), 'ang']], expr: '"IncCritAngle":T=sin⁻¹(B÷A)' },
    // 62. インダクタンスの電磁エネルギー
    { name: 'InducMagnEnr', jp: 'インダクタンスの電磁エネルギー', in: [['L', 'インダクタンス H'], ['I', '電流 A']], out: [['W', 'エネルギー J', v => 0.5 * v.L * v.I * v.I]], expr: '"InducMagnEnr":W=0.5×L×I²' },
    // 63. 交点座標1（四点既知）
    { name: 'IntsecCoord1', jp: '交点座標1（四点既知）', in: [['X1', '点1 X'], ['Y1', '点1 Y'], ['X2', '点2 X'], ['Y2', '点2 Y'], ['X3', '点3 X'], ['Y3', '点3 Y'], ['X4', '点4 X'], ['Y4', '点4 Y']], out: [
      ['Xp', '交点X', v => { const d = (v.X1 - v.X2) * (v.Y3 - v.Y4) - (v.Y1 - v.Y2) * (v.X3 - v.X4); if (Math.abs(d) < 1e-12) throw Error('平行です'); return ((v.X1 * v.Y2 - v.Y1 * v.X2) * (v.X3 - v.X4) - (v.X1 - v.X2) * (v.X3 * v.Y4 - v.Y3 * v.X4)) / d; }],
      ['Yp', '交点Y', v => { const d = (v.X1 - v.X2) * (v.Y3 - v.Y4) - (v.Y1 - v.Y2) * (v.X3 - v.X4); if (Math.abs(d) < 1e-12) throw Error('平行です'); return ((v.X1 * v.Y2 - v.Y1 * v.X2) * (v.Y3 - v.Y4) - (v.Y1 - v.Y2) * (v.X3 * v.Y4 - v.Y3 * v.X4)) / d; }]] },
    // 64. 交点座標2（三点一方向既知）
    { name: 'IntsecCoord2', jp: '交点座標2（三点一方向既知）', in: [['X1', '点1 X'], ['Y1', '点1 Y'], ['X2', '点2 X'], ['Y2', '点2 Y'], ['X3', '点3 X'], ['Y3', '点3 Y'], ['θ', '点3方向角', 'ang']], out: [
      ['Xp', '交点X', (v, h) => { const dx1 = v.X2 - v.X1, dy1 = v.Y2 - v.Y1, dx2 = Math.cos(h.rad(v.θ)), dy2 = Math.sin(h.rad(v.θ)); const d = dx1 * dy2 - dy1 * dx2; if (Math.abs(d) < 1e-12) throw Error('平行です'); const t = ((v.X3 - v.X1) * dy2 - (v.Y3 - v.Y1) * dx2) / d; return v.X1 + t * dx1; }],
      ['Yp', '交点Y', (v, h) => { const dx1 = v.X2 - v.X1, dy1 = v.Y2 - v.Y1, dx2 = Math.cos(h.rad(v.θ)), dy2 = Math.sin(h.rad(v.θ)); const d = dx1 * dy2 - dy1 * dx2; if (Math.abs(d) < 1e-12) throw Error('平行です'); const t = ((v.X3 - v.X1) * dy2 - (v.Y3 - v.Y1) * dx2) / d; return v.Y1 + t * dy1; }]] },
    // 65-66. ジュールの法則 (1)(2)
    { name: 'Joule Law 1', jp: 'ジュールの法則（1）I・R・t', in: [['I', '電流 A'], ['R', '抵抗 Ω'], ['t', '時間 s']], out: [['Q', '熱量 J', v => v.I * v.I * v.R * v.t]], expr: '"Joule Law 1":Q=I²×R×T' },
    { name: 'Joule Law 2', jp: 'ジュールの法則（2）V・I・t', in: [['V', '電圧 V'], ['I', '電流 A'], ['t', '時間 s']], out: [['Q', '熱量 J', v => v.V * v.I * v.t]], expr: '"Joule Law 2":Q=V×I×T' },
    // 67. 運動エネルギー
    { name: 'Kinetic Enr', jp: '運動エネルギー', in: [['m', '質量 kg'], ['v', '速度 m/s']], out: [['K', 'エネルギー J', v => 0.5 * v.m * v.v * v.v]], expr: '"Kinetic Enr":K=0.5×M×V²' },
    // 68-71. 交流回路インピーダンス
    { name: 'LC S-Cir CR', jp: 'LC直列回路の合成リアクタンス', in: [['f', '周波数 Hz'], ['L', 'L (H)'], ['C', 'C (F)']], out: [['X', 'リアクタンス Ω', v => 2 * PI * v.f * v.L - 1 / (2 * PI * v.f * v.C)]], expr: '"LC S-Cir CR":X=2×π×F×L-1÷(2×π×F×C)' },
    { name: 'LR S-CirImp', jp: 'LR直列回路のインピーダンス', in: [['R', 'R (Ω)'], ['f', '周波数 Hz'], ['L', 'L (H)']], out: [['Z', 'インピーダンス Ω', v => Math.hypot(v.R, 2 * PI * v.f * v.L)]], expr: '"LR S-CirImp":Z=√(R²+(2×π×F×L)²)' },
    { name: 'LRC P-CirImp', jp: 'LRC並列回路のインピーダンス', in: [['R', 'R (Ω)'], ['f', '周波数 Hz'], ['L', 'L (H)'], ['C', 'C (F)']], out: [['Z', 'インピーダンス Ω', v => 1 / Math.hypot(1 / v.R, 2 * PI * v.f * v.C - 1 / (2 * PI * v.f * v.L))]], expr: '"LRC P-CirImp":Z=1÷√((1÷R)²+(2×π×F×C-1÷(2×π×F×L))²)' },
    { name: 'LRC S-CirImp', jp: 'LRC直列回路のインピーダンス', in: [['R', 'R (Ω)'], ['f', '周波数 Hz'], ['L', 'L (H)'], ['C', 'C (F)']], out: [['Z', 'インピーダンス Ω', v => Math.hypot(v.R, 2 * PI * v.f * v.L - 1 / (2 * PI * v.f * v.C))]], expr: '"LRC S-CirImp":Z=√(R²+(2×π×F×L-1÷(2×π×F×C))²)' },
    // 72. 磁極に及ぼす力
    { name: 'MagPolFrcExr', jp: '磁極に及ぼす力', in: [['m1', '磁荷1 Wb'], ['m2', '磁荷2 Wb'], ['r', '距離 m']], out: [['F', '力 N', v => v.m1 * v.m2 / (4 * PI * mu0 * v.r * v.r)]], expr: '"MagPolFrcExr":F=A×B÷(4×π×1.2566370614ᴇ-6×R²)' },
    // 73. 磁界中での電子の運動エネルギー
    { name: 'Magn Fld EKE', jp: '磁界中の電子の運動エネルギー', in: [['e', '電荷 C'], ['B', '磁束密度 T'], ['r', '半径 m'], ['m', '質量 kg']], out: [['K', 'エネルギー J', v => (v.e * v.B * v.r) ** 2 / (2 * v.m)]], expr: '"Magn Fld EKE":K=(E×B×R)²÷(2×M)' },
    // 74. 電磁力
    { name: 'Magn Force', jp: '電磁力', in: [['I', '電流 A'], ['B', '磁束密度 T'], ['l', '長さ m'], ['θ', '角度', 'ang']], out: [['F', '力 N', (v, h) => v.I * v.B * v.l * Math.sin(h.rad(v.θ))]], expr: '"Magn Force":F=I×B×L×sin(T)' },
    // 75. 最小損失整合
    { name: 'MinLossMatch', jp: '最小損失整合', in: [['R1', '大抵抗 R1'], ['R2', '小抵抗 R2']], out: [
      ['Rs', '直列抵抗 Rs', v => Math.sqrt(v.R1 * (v.R1 - v.R2))],
      ['Rp', '並列抵抗 Rp', v => v.R2 * Math.sqrt(v.R1 / (v.R1 - v.R2))]] },
    // 76-79. 歯車モジュール (1)-(4)
    { name: 'Module 1', jp: 'モジュール（1）ピッチ円径÷歯数', in: [['d', 'ピッチ円直径'], ['z', '歯数']], out: [['m', 'モジュール', v => v.d / v.z]], expr: '"Module 1":M=D÷Z' },
    { name: 'Module 2', jp: 'モジュール（2）円ピッチ÷π', in: [['p', '円ピッチ']], out: [['m', 'モジュール', v => v.p / PI]], expr: '"Module 2":M=P÷π' },
    { name: 'Module 3', jp: 'モジュール（3）ピッチ円径', in: [['m', 'モジュール'], ['z', '歯数']], out: [['d', 'ピッチ円直径', v => v.m * v.z]], expr: '"Module 3":D=M×Z' },
    { name: 'Module 4', jp: 'モジュール（4）中心距離', in: [['m', 'モジュール'], ['z1', '歯数1'], ['z2', '歯数2']], out: [['a', '中心距離', v => v.m * (v.z1 + v.z2) / 2]], expr: '"Module 4":A=M×(B+C)÷2' },
    // 80. 正規分布の確率密度関数
    { name: 'Normal Dist', jp: '正規分布の確率密度関数', in: [['x', 'x'], ['μ', '平均μ'], ['σ', '標準偏差σ']], out: [['f', '密度', v => Math.exp(-0.5 * ((v.x - v.μ) / v.σ) ** 2) / (v.σ * Math.sqrt(2 * PI))]], expr: '"Normal Dist":F=e^(-0.5×((X-M)÷S)²)÷(S×√(2×π))' },
    // 81. 並列共振回路
    { name: 'P-Reson Cir', jp: '並列共振回路（共振周波数）', in: [['L', 'L (H)'], ['C', 'C (F)']], out: [['f0', '共振周波数 Hz', v => 1 / (2 * PI * Math.sqrt(v.L * v.C))]], expr: '"P-Reson Cir":F=1÷(2×π×√(L×C))' },
    // 82. 平行四辺形の面積
    { name: 'ParalleArea', jp: '平行四辺形の面積', in: [['a', '辺a'], ['b', '辺b'], ['θ', '夾角', 'ang']], out: [['S', '面積', (v, h) => v.a * v.b * Math.sin(h.rad(v.θ))]], expr: '"ParalleArea":S=A×B×sin(T)' },
    // 83. 平行板間の静電容量
    { name: 'PlateElecCap', jp: '平行板間の静電容量', in: [['εr', '比誘電率'], ['S', '面積 m²'], ['d', '間隔 m']], out: [['C', '静電容量 F', v => eps0 * v.εr * v.S / v.d]], expr: '"PlateElecCap":C=8.854187817ᴇ-12×E×S÷D' },
    // 84. 点と直線の距離
    { name: 'Point-Line', jp: '点と直線の距離（ax+by+c=0）', in: [['a', 'a'], ['b', 'b'], ['c', 'c'], ['x0', '点X'], ['y0', '点Y']], out: [['d', '距離', v => Math.abs(v.a * v.x0 + v.b * v.y0 + v.c) / Math.hypot(v.a, v.b)]], expr: '"Point-Line":D=Abs(A×X+B×Y+C)÷√(A²+B²)' },
    // 85. 2点間の距離
    { name: 'Point-Point', jp: '2点間の距離', in: [['x1', 'X1'], ['y1', 'Y1'], ['x2', 'X2'], ['y2', 'Y2']], out: [['d', '距離', v => Math.hypot(v.x2 - v.x1, v.y2 - v.y1)]], expr: '"Point-Point":D=√((C-A)²+(D-B)²)' },
    // 86. ポアソン分布の確率関数
    { name: 'Poisson PD', jp: 'ポアソン分布の確率関数', in: [['λ', '平均λ'], ['x', '回数x']], out: [['P', '確率', v => (v.λ ** v.x) * Math.exp(-v.λ) / fact(v.x)]], expr: '"Poisson PD":P=A^(X)×e^(-A)÷X!' },
    // 87. 位置エネルギー
    { name: 'PotentialEnr', jp: '位置エネルギー', in: [['m', '質量 kg'], ['h', '高さ m']], out: [['U', 'エネルギー J', v => v.m * g0 * v.h]], expr: '"PotentialEnr":U=M×9.80665×H' },
    // 88. 力率
    { name: 'Power Factor', jp: '力率', in: [['P', '有効電力 W'], ['S', '皮相電力 VA']], out: [['cosφ', '力率', v => v.P / v.S]], expr: '"Power Factor":C=P÷S' },
    // 89. 電力利得
    { name: 'Power Gain', jp: '電力利得', in: [['P1', '入力電力'], ['P2', '出力電力']], out: [['G', '利得 dB', v => 10 * Math.log10(v.P2 / v.P1)]], expr: '"Power Gain":G=10×log(B÷A)' },
    // 90. 角錐の体積
    { name: 'Pyramid Vol', jp: '角錐の体積', in: [['S', '底面積'], ['h', '高さ']], out: [['V', '体積', v => v.S * v.h / 3]], expr: '"Pyramid Vol":V=S×H÷3' },
    // 91. ピタゴラスの定理
    { name: 'Pythagorean', jp: 'ピタゴラスの定理', in: [['a', '辺a'], ['b', '辺b']], out: [['c', '斜辺c', v => Math.hypot(v.a, v.b)]], expr: '"Pythagorean":C=√(A²+B²)' },
    // 92. 座標面積計算（四角形）
    { name: 'Quad Area', jp: '座標面積計算（四角形）', in: [['x1', 'X1'], ['y1', 'Y1'], ['x2', 'X2'], ['y2', 'Y2'], ['x3', 'X3'], ['y3', 'Y3'], ['x4', 'X4'], ['y4', 'Y4']], out: [['S', '面積', v => Math.abs((v.x1 * v.y2 - v.y1 * v.x2) + (v.x2 * v.y3 - v.y2 * v.x3) + (v.x3 * v.y4 - v.y3 * v.x4) + (v.x4 * v.y1 - v.y4 * v.x1)) / 2]] },
    // 93. RC直列回路でのRの端子電圧の変化
    { name: 'R T-VoltChng', jp: 'RC直列回路R端子電圧変化', in: [['E', '電源電圧 V'], ['R', 'R (Ω)'], ['C', 'C (F)'], ['t', '時間 s']], out: [['Vr', '端子電圧 V', v => v.E * Math.exp(-v.t / (v.R * v.C))]], expr: '"R T-VoltChng":V=E×e^(-T÷(R×C))' },
    // 94. RC直列回路のインピーダンス
    { name: 'RC S-CirImp', jp: 'RC直列回路のインピーダンス', in: [['R', 'R (Ω)'], ['f', '周波数 Hz'], ['C', 'C (F)']], out: [['Z', 'インピーダンス Ω', v => Math.hypot(v.R, 1 / (2 * PI * v.f * v.C))]], expr: '"RC S-CirImp":Z=√(R²+(1÷(2×π×F×C))²)' },
    // 95. カラ笠トラバース（放射トラバース）
    { name: 'RadiTraverse', jp: 'カラ笠トラバース（放射座標）', in: [['Xo', '機械点X'], ['Yo', '機械点Y'], ['Xb', '後視点X'], ['Yb', '後視点Y'], ['α', '夾角', 'ang'], ['L', '距離']], out: [
      ['Xp', '測点X', (v, h) => { const t = azim(v.Xo, v.Yo, v.Xb, v.Yb) + h.rad(v.α); return v.Xo + v.L * Math.cos(t); }],
      ['Yp', '測点Y', (v, h) => { const t = azim(v.Xo, v.Yo, v.Xb, v.Yb) + h.rad(v.α); return v.Yo + v.L * Math.sin(t); }]] },
    // 96. 相対屈折率
    { name: 'RefracRelInd', jp: '相対屈折率', in: [['θ1', '入射角', 'ang'], ['θ2', '屈折角', 'ang']], out: [['n12', '相対屈折率', (v, h) => Math.sin(h.rad(v.θ1)) / Math.sin(h.rad(v.θ2))]], expr: '"RefracRelInd":N=sin(A)÷sin(B)' },
    // 97. 重複組合せの数
    { name: 'Repeat Combi', jp: '重複組合せの数', in: [['n', 'n'], ['r', 'r']], out: [['H', 'nHr', v => nCr(v.n + v.r - 1, v.r)]], expr: '"Repeat Combi":H=(N+R-1)ℂR' },
    // 98. 重複順列の数
    { name: 'RepeatPermut', jp: '重複順列の数', in: [['n', 'n'], ['r', 'r']], out: [['Π', 'n^r', v => v.n ** v.r]], expr: '"RepeatPermut":P=N^(R)' },
    // 99. レイノルズ数
    { name: 'Reynolds Num', jp: 'レイノルズ数', in: [['v', '流速 m/s'], ['L', '代表長さ m'], ['ν', '動粘度 m²/s']], out: [['Re', 'レイノルズ数', v => v.v * v.L / v.ν]], expr: '"Reynolds Num":R=V×L÷N' },
    // 100. 回転運動体のエネルギー
    { name: 'RotatBodyEnr', jp: '回転運動体のエネルギー', in: [['I', '慣性モーメント'], ['ω', '角速度 rad/s']], out: [['K', 'エネルギー J', v => 0.5 * v.I * v.ω * v.ω]], expr: '"RotatBodyEnr":K=0.5×I×W²' },
    // 101. 直列共振回路
    { name: 'S-Reson Cir', jp: '直列共振回路（共振周波数）', in: [['L', 'L (H)'], ['C', 'C (F)']], out: [['f0', '共振周波数 Hz', v => 1 / (2 * PI * Math.sqrt(v.L * v.C))]], expr: '"S-Reson Cir":F=1÷(2×π×√(L×C))' },
    // 102. 欠円の面積と弧
    { name: 'Scir&ArcArea', jp: '弦と半径から欠円の面積と弧', in: [['r', '半径'], ['c', '弦長']], out: [
      ['S', '欠円の面積', v => { const t = 2 * Math.asin(v.c / 2 / v.r); return v.r * v.r * (t - Math.sin(t)) / 2; }],
      ['l', '弧長', v => 2 * v.r * Math.asin(v.c / 2 / v.r)]], expr: '"Scir&ArcArea":L=2×R×sin⁻¹(C÷(2×R))' },
    // 103. 扇形の面積
    { name: 'Sector Area', jp: '扇形の面積', in: [['r', '半径'], ['θ', '中心角', 'ang']], out: [['S', '面積', (v, h) => v.r * v.r * h.rad(v.θ) / 2], ['l', '弧長', (v, h) => v.r * h.rad(v.θ)]], expr: '"Sector Area":S=π×R²×T÷360' },
    // 104-105. せん断応力 (1)(2)
    { name: 'ShearStress1', jp: 'せん断応力（1）力÷断面積', in: [['F', 'せん断力'], ['A', '断面積']], out: [['τ', 'せん断応力', v => v.F / v.A]], expr: '"ShearStress1":T=F÷A' },
    { name: 'ShearStress2', jp: 'せん断応力（2）横弾性係数×ひずみ', in: [['G', '横弾性係数'], ['γ', 'せん断ひずみ']], out: [['τ', 'せん断応力', v => v.G * v.γ]], expr: '"ShearStress2":T=G×R' },
    // 106-107. 単振り子 (1)(2)
    { name: 'Simp Pend 1', jp: '単振り子（1）ひもの長さ', in: [['T', '周期 s']], out: [['l', '長さ m', v => g0 * (v.T / (2 * PI)) ** 2]], expr: '"Simp Pend 1":L=9.80665×(T÷(2×π))²' },
    { name: 'Simp Pend 2', jp: '単振り子（2）振動数', in: [['l', '長さ m']], out: [['f', '振動数 Hz', v => Math.sqrt(g0 / v.l) / (2 * PI)]], expr: '"Simp Pend 2":F=√(9.80665÷L)÷(2×π)' },
    // 108-109. 単振動 (1)(2)
    { name: 'SimpHarmMot1', jp: '単振動（1）変位', in: [['A', '振幅'], ['ω', '角振動数 rad/s'], ['t', '時間 s']], out: [['x', '変位', v => v.A * Math.sin(v.ω * v.t)]], expr: '"SimpHarmMot1":X=A×sin(W×T)' },
    { name: 'SimpHarmMot2', jp: '単振動（2）速度', in: [['A', '振幅'], ['ω', '角振動数 rad/s'], ['t', '時間 s']], out: [['v', '速度', v => v.A * v.ω * Math.cos(v.ω * v.t)]], expr: '"SimpHarmMot2":V=A×W×cos(W×T)' },
    // 110. 単振り子の周期
    { name: 'SimpPendCyc', jp: '単振り子の周期', in: [['l', '長さ m']], out: [['T', '周期 s', v => 2 * PI * Math.sqrt(v.l / g0)]], expr: '"SimpPendCyc":T=2×π×√(L÷9.80665)' },
    // 111-113. 正弦定理 (1)(2)(3)
    { name: 'SineTheorem1', jp: '正弦定理（1）辺を求める', in: [['b', '辺b'], ['B', '角B', 'ang'], ['A', '角A', 'ang']], out: [['a', '辺a', (v, h) => v.b * Math.sin(h.rad(v.A)) / Math.sin(h.rad(v.B))]], expr: '"SineTheorem1":X=B×sin(A)÷sin(C)' },
    { name: 'SineTheorem2', jp: '正弦定理（2）角を求める', in: [['a', '辺a'], ['b', '辺b'], ['B', '角B', 'ang']], out: [['A', '角A', (v, h) => h.deg(Math.asin(v.a * Math.sin(h.rad(v.B)) / v.b)), 'ang']], expr: '"SineTheorem2":T=sin⁻¹(A×sin(C)÷B)' },
    { name: 'SineTheorem3', jp: '正弦定理（3）外接円半径', in: [['a', '辺a'], ['A', '角A', 'ang']], out: [['R', '外接円半径', (v, h) => v.a / (2 * Math.sin(h.rad(v.A)))]], expr: '"SineTheorem3":R=A÷(2×sin(T))' },
    // 114. 単曲線
    { name: 'Single Curve', jp: '単曲線', in: [['R', '半径'], ['I', '交角', 'ang']], out: [
      ['TL', '接線長', (v, h) => v.R * Math.tan(h.rad(v.I) / 2)],
      ['CL', '曲線長', (v, h) => v.R * h.rad(v.I)],
      ['SL', '外線長', (v, h) => v.R * (1 / Math.cos(h.rad(v.I) / 2) - 1)],
      ['M', '中央縦距', (v, h) => v.R * (1 - Math.cos(h.rad(v.I) / 2))],
      ['C', '弦長', (v, h) => 2 * v.R * Math.sin(h.rad(v.I) / 2)]], expr: '"Single Curve":T=R×tan(I÷2):C=2×R×sin(I÷2)' },
    // 115. 音の強さ
    { name: 'Sound Intens', jp: '音の強さ（デシベル）', in: [['I', '音の強さ W/m²']], out: [['L', 'レベル dB', v => 10 * Math.log10(v.I / 1e-12)]], expr: '"Sound Intens":L=10×log(I÷1ᴇ-12)' },
    // 116-117. 球の表面積・体積
    { name: 'SphereS-Area', jp: '球の表面積', in: [['r', '半径']], out: [['S', '表面積', v => 4 * PI * v.r * v.r]], expr: '"SphereS-Area":S=4×π×R²' },
    { name: 'SphereVolume', jp: '球の体積', in: [['r', '半径']], out: [['V', '体積', v => 4 / 3 * PI * v.r ** 3]], expr: '"SphereVolume":V=4÷3×π×R³' },
    // 118. ばね振り子の周期
    { name: 'SprngPendCyc', jp: 'ばね振り子の周期', in: [['m', '質量 kg'], ['k', 'ばね定数 N/m']], out: [['T', '周期 s', v => 2 * PI * Math.sqrt(v.m / v.k)]], expr: '"SprngPendCyc":T=2×π×√(M÷K)' },
    // 119. 平方の和
    { name: 'Squares Sum', jp: '平方の和', in: [['n', 'n']], out: [['S', '和', v => v.n * (v.n + 1) * (2 * v.n + 1) / 6]], expr: '"Squares Sum":S=N×(N+1)×(2×N+1)÷6' },
    // 120. スタジア計算
    { name: 'Stadia Calc', jp: '（測量）スタジア計算', in: [['K', '乗数'], ['l', '挟長'], ['α', '高度角', 'ang']], out: [['D', '水平距離', (v, h) => v.K * v.l * Math.cos(h.rad(v.α)) ** 2], ['H', '高低差', (v, h) => v.K * v.l * Math.sin(h.rad(v.α)) * Math.cos(h.rad(v.α))]], expr: '"Stadia Calc":D=K×L×cos(A)²:H=K×L×sin(A)×cos(A)' },
    // 121. 台形の面積
    { name: 'T-Zoid Area', jp: '台形の面積', in: [['a', '上底'], ['b', '下底'], ['h', '高さ']], out: [['S', '面積', v => (v.a + v.b) * v.h / 2]], expr: '"T-Zoid Area":S=(A+B)×H÷2' },
    // 122. 引張・圧縮応力
    { name: 'Tension&Comp', jp: '引張、圧縮応力', in: [['P', '荷重'], ['A', '断面積']], out: [['σ', '応力', v => v.P / v.A]], expr: '"Tension&Comp":S=P÷A' },
    // 123-124. 三角形の面積 (1)(2)
    { name: 'Triangle 1', jp: '三角形の面積（2辺と夾角）', in: [['a', '辺a'], ['b', '辺b'], ['C', '夾角C', 'ang']], out: [['S', '面積', (v, h) => v.a * v.b * Math.sin(h.rad(v.C)) / 2]], expr: '"Triangle 1":S=A×B×sin(C)÷2' },
    { name: 'Triangle 2', jp: '座標面積計算（三角形）', in: [['x1', 'X1'], ['y1', 'Y1'], ['x2', 'X2'], ['y2', 'Y2'], ['x3', 'X3'], ['y3', 'Y3']], out: [['S', '面積', v => Math.abs((v.x2 - v.x1) * (v.y3 - v.y1) - (v.x3 - v.x1) * (v.y2 - v.y1)) / 2]] },
    // 125. 一様分布の確率関数
    { name: 'Uniform PD', jp: '一様分布の確率関数', in: [['a', '最小値a'], ['b', '最大値b'], ['x', 'x']], out: [['f', '密度', v => (v.x < v.a || v.x > v.b) ? 0 : 1 / (v.b - v.a)]], expr: '"Uniform PD":F=1÷(B-A)' },
    // 126. 万有引力の法則
    { name: 'UnivGravitat', jp: '万有引力の法則', in: [['m1', '質量1 kg'], ['m2', '質量2 kg'], ['r', '距離 m']], out: [['F', '引力 N', v => Gc * v.m1 * v.m2 / (v.r * v.r)]], expr: '"UnivGravitat":F=6.673ᴇ-11×A×B÷R²' },
    // 127. 垂線と距離の計算（三点既知）
    { name: 'V-Line&Dist', jp: '垂線と距離（三点既知）', in: [['Xa', '点A X'], ['Ya', '点A Y'], ['Xb', '点B X'], ['Yb', '点B Y'], ['Xp', '点P X'], ['Yp', '点P Y']], out: [
      ['L', 'Aから垂線の足まで', v => { const dx = v.Xb - v.Xa, dy = v.Yb - v.Ya, d = Math.hypot(dx, dy); return ((v.Xp - v.Xa) * dx + (v.Yp - v.Ya) * dy) / d; }],
      ['H', '垂線の長さ（右+）', v => { const dx = v.Xb - v.Xa, dy = v.Yb - v.Ya, d = Math.hypot(dx, dy); return ((v.Yp - v.Ya) * dx - (v.Xp - v.Xa) * dy) / d; }]] },
    // 128. 電圧利得
    { name: 'Voltage Gain', jp: '電圧利得', in: [['V1', '入力電圧'], ['V2', '出力電圧']], out: [['G', '利得 dB', v => 20 * Math.log10(v.V2 / v.V1)]], expr: '"Voltage Gain":G=20×log(B÷A)' }
  ];
  root.FxFormulas = F.sort((a, b) => a.name.localeCompare(b.name, 'en'));
})(typeof globalThis !== 'undefined' ? globalThis : window);
