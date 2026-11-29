// プログラムの日本語の名前・使い方・変数の名前（アプリだけが読む ' の行にして、プログラムの頭に付ける）
//   電卓（実機）へ送るときは ' の行は消える（cclwrite.js）ので、バイト数は変わらない
//   FxProgInfo.attach('NINI', 本文) → ' の行を付けた文
//   FxProgInfo.addToKnown(programs) → 手持ちのプログラムに、本文で確認できた説明を補う
(function (root) {
  'use strict';
  const INFO = {
    // ---- アプリが作る実機用プログラム ----
    TYOKUSEN: {
      name: '直線の右・左のずれ',
      summary: 'KAIHOU で出した点が、直線から右か左に何 m ずれているか',
      usage: ['IP-X・IP-Y：今いる直線の起点（IP）の座標を入れる', 'X・Y：KAIHOU で出た点がそのまま出るので EXE', 'IA：その直線の方向角を °′″ キーで入れる', 'MIGI（右）か HIDARI（左）と、ずれ（m）が出る'],
      vars: { T: '直線の起点（IP）の X', S: '直線の起点（IP）の Y', X: '測った点の X（KAIHOU の答え）', Y: '測った点の Y（KAIHOU の答え）', M: '直線の方向角', N: '直線からのずれ（m・右が＋）', I: 'IP から測った点までの距離（Pol が入れる）', J: 'IP から測った点への方向角（Pol が入れる）' },
      help: ['直した版：点が IP より西（Y が小さい）にあっても正しく出る。KAIHOU の角度 H を書き換えない']
    },
    NINI: {
      name: '任意点設置と測設',
      summary: '既知点を 2 点以上見て器械点を求め、測点ごとに合わせる角度と距離（と高さ）を出す',
      usage: ['Z 1/0：高さも出すなら 1、平面だけなら 0', '高さありなら HI（器械高）、HT（ターゲット高）', 'N：見る既知点の数（2 点以上）', '既知点ごとに KX・KY（座標）、HA（水平角、°′″ キー）、HD（水平距離）。高さありなら KZ（既知点の標高）、VD（高低差）', 'SCALE（1 に近いほどよい）、RMS(MM)（観測のばらつき）、OX・OY（器械点）、OZ（器械点の地盤高）が出る', 'PX・PY に測点の座標を入れるたびに HA・HD が出る。高さありなら PZ（計画高）を入れると、合わせる VD が出る', 'AC で終わり。SUB の HADI を一緒に送っておく'],
      vars: { O: '高さを使う（1）／使わない（0）', R: '器械高', T: 'ターゲット高', N: '既知点の数', K: '何点目の既知点か（くり返しの番号）', P: '既知点の X（入れたあと 1 点目からの差にする）', Q: '既知点の Y（入れたあと 1 点目からの差にする）', H: '既知点の水平角（高さありでは高低差 VD にも使う）', L: '既知点までの水平距離', Z: '既知点の標高／測点の計画高', A: '計算用の合計（器械から見た X の和）', B: '計算用の合計（器械から見た Y の和）', C: '計算用の合計（既知点 X の和）', D: '計算用の合計（既知点 Y の和）', E: '計算用の合計（内積）', F: '計算用の合計（外積）', G: '計算用の合計（距離の 2 乗）', M: '計算用の合計（座標の 2 乗）', U: '器械点の X', V: '器械点の Y', W: '器械の 0 方向の方向角', S: '器械点の地盤高（途中は標高の合計）', X: '測点の X', Y: '測点の Y', I: 'Pol・Rec が入れる値', J: 'Pol・Rec が入れる値' },
      help: ['最小二乗（縮尺 1）で器械点を求める。1 点目の既知点を原点にずらして桁落ちを防ぐ', 'A〜Z を全部使うので、KAIHOU などの値は書き換わる']
    },
    HADI: {
      name: '測点への角度と距離（SUB）',
      summary: '器械点から測点へ向けるための水平角と水平距離を出す（NINI などから呼ぶ）',
      usage: ['自分では動かさない。NINI などのプログラムが Prog "HADI" で呼ぶ', 'U・V（器械点）、W（器械の 0 方向）、X・Y（測点）を使って、HA・HD を出す'],
      vars: { U: '器械点の X', V: '器械点の Y', W: '器械の 0 方向の方向角', X: '測点の X', Y: '測点の Y', K: '合わせる水平角', I: '水平距離（Pol が入れる）', J: '方向角（Pol が入れる）' },
      help: []
    },
    OBXY: {
      name: '観測から座標（SUB）',
      summary: '器械点から測った水平角と水平距離から、その点の座標を出す',
      usage: ['自分では動かさない。KANSOKU などのプログラムが Prog "OBXY" で呼ぶ'],
      vars: { U: '器械点の X', V: '器械点の Y', W: '器械の 0 方向の方向角', H: '水平角', L: '水平距離', X: '測った点の X', Y: '測った点の Y', I: 'Rec が入れる値', J: 'Rec が入れる値' },
      help: []
    },
    KANSOKU: {
      name: '観測した点の座標',
      summary: 'NINI で器械点を決めたあと、測った点の座標を出す',
      usage: ['先に NINI で器械点を決めておく', 'HA（水平角）と HD（水平距離）を入れるたびに X・Y が出る', 'AC で終わり。SUB の OBXY を一緒に送っておく'],
      vars: { H: '水平角', L: '水平距離', X: '測った点の X', Y: '測った点の Y', U: '器械点の X（NINI が入れる）', V: '器械点の Y（NINI が入れる）', W: '器械の 0 方向（NINI が入れる）' },
      help: []
    },
    SENTEI: {
      name: '線形を入れる',
      summary: '曲線の数・BP〜IP・半径・交角・向き・IP 間・最後の直線を入れて、線形を覚える（最初に 1 回）',
      usage: ['BP-X・BP-Y：BP（路線の始まり）の座標', 'HOUKOU：BP→IP1 の方向角（°′″ キー）', 'N：曲線の数', 'BP-IP：BP から IP1 までの距離', '曲線ごとに R（半径）、IA（交角、°′″ キー）、MUKI（右曲線＝1、左曲線＝−1）', 'その曲線のあとの直線の方向角 HOUKOU が出る', 'IP-IP：次の IP までの距離（最後の曲線では IP-EP＝最後の直線の距離）', '最後に EP KYORI（BP から EP までの距離）が出る'],
      vars: { X: 'BP の X（途中は各直線の始点）', Y: 'BP の Y（途中は各直線の始点）', W: '直線の方向角', N: '曲線の数', L: '距離（BP〜IP・IP 間・最後の直線）', R: '曲線の半径', O: '交角（右＋・左−）', T: '向き（1／−1）、そのあと接線長 TL', M: '何本目の曲線か', Z: 'BP からの距離（たし算していく）', E: 'IP の X', F: 'IP の Y', P: 'BC の X', Q: 'BC の Y', U: '向き（1／−1）', S: 'Z[ ] の番号', 'Z[1]': '曲線の数' },
      help: ['線形は Z[1]〜Z[11N+6] に覚える', 'KAIHOU の A〜D・G・H・K は使わない', 'Z[ ] の命令コードが未確定なので、実機には手で打ち込む']
    },
    SENKEI: {
      name: '線形と照合（右・左のずれ）',
      summary: '測った点が、第何直線・第何曲線の、BP から何 m の所で、右か左に何 mm ずれているか',
      usage: ['先に SENTEI で線形を入れておく', '-FX-・-FY-：KAIHOU で出た点がそのまま出るので EXE', 'TYOKUSEN（第何直線）か KYOKUSEN（第何曲線）が出る', 'KYORI：BP からの距離', 'MIGI（右）か HIDARI（左）と、ずれ（mm）', 'どの区間の範囲にも入らないときは SOTO(HANI-GAI)'],
      vars: { X: '測った点の X（KAIHOU の答え）', Y: '測った点の Y（KAIHOU の答え）', N: '曲線の数（Z[1] から）', M: '調べている区間の番号', S: 'Z[ ] の番号', Q: 'いちばん近い区間の目安', O: 'ずれ（m・右が＋）', L: 'BP からの距離', P: '区間（＋＝第何直線、−＝第何曲線）', T: '区間の中の位置', R: 'この区間でのずれ', W: '範囲の中か外か', U: '曲線の向き（1／−1）', E: '計算用', F: '計算用' },
      help: ['KAIHOU の A〜D・G・H・K は使わないので、KAIHOU → SENKEI → KAIHOU と続けて使える', '区間の選び方は曲線総合プログラムと同じ（範囲内の曲線 → 範囲内の直線 → 範囲外）']
    },
    // ---- 利用者の手持ちのプログラム（電卓から吸い出したもの） ----
    KAIHOU: {
      name: '開放トラバース・放射',
      summary: '後視点・機械点から、距離と角度で測った点の座標（-FX-・-FY-）を出す',
      usage: ['SUB1 が BX・BY（後視点）、OX・OY（機械点）を聞く。前回のままなら EXE だけ', 'KYORI（水平距離）と KAKUDO（後視点を 0 にした水平角）を入れる', '-FX-・-FY- に測った点の座標が出る', 'K：0＝開放トラバース（後視点←機械点、機械点←測った点に進める）、1＝放射（同じ機械点で続ける）', 'もう一度 EXE で次の点へ'],
      vars: { A: '後視点の X', B: '後視点の Y', C: '機械点の X', D: '機械点の Y', G: '水平距離', H: '水平角（後視点を 0）', J: '後視点の方向角（SUB1 の Pol が入れる）', I: 'Pol・Rec が入れる値', K: '0＝開放トラバース、1＝放射', X: '測った点の X', Y: '測った点の Y' },
      help: ['SUB1・SUB2 を一緒に使う', 'このあと TYOKUSEN（直線）や KYOKUSEN（曲線）でずれを出せる']
    },
    SUB1: {
      name: '後視点と機械点を入れる（KAIHOU の SUB）',
      summary: '後視点と機械点の座標を聞いて、機械点から後視点への方向角を出す',
      usage: ['KAIHOU が呼ぶ。BX・BY（後視点）、OX・OY（機械点）。前回のままなら EXE だけ'],
      vars: { A: '後視点の X', B: '後視点の Y', C: '機械点の X', D: '機械点の Y', I: '機械点から後視点までの距離（Pol が入れる）', J: '機械点から後視点への方向角（Pol が入れる）' },
      help: []
    },
    SUB2: {
      name: '機械点を進める（KAIHOU の SUB）',
      summary: '開放トラバースで、後視点←今の機械点、機械点←測った点に入れ替える',
      usage: ['KAIHOU で K＝0 のときに呼ばれる'],
      vars: { A: '後視点の X（←機械点の X）', B: '後視点の Y（←機械点の Y）', C: '機械点の X（←測った点の X）', D: '機械点の Y（←測った点の Y）', X: '測った点の X', Y: '測った点の Y' },
      help: []
    },
    KYOKUSEN: {
      name: '曲線の右・左のずれ',
      summary: 'KAIHOU で出した点が、曲線（中心と半径）から右か左に何 m ずれているか',
      usage: ['TYUUSIN-X-・TYUUSIN-Y-：曲線の中心の座標', '-FX-・-FY-：KAIHOU で出た点がそのまま出るので EXE', '-R-：半径（右曲線は＋、左曲線は−）', 'MIGI（右）か HIDARI（左）と、ずれ（m）が出る'],
      vars: { V: '曲線の中心の X', W: '曲線の中心の Y', X: '測った点の X（KAIHOU の答え）', Y: '測った点の Y（KAIHOU の答え）', R: '半径（右曲線＋・左曲線−）', I: '中心から測った点までの距離（Pol が入れる）', N: 'ずれ（m・右が＋）' },
      help: ['点が曲線の範囲（BC〜EC）の外でも計算する']
    },
    // ---- 座標測量 連動サブプログラム一式（実機 .ccl 完全対応） ----
    ZAHYO: {
      name: '座標測量メニュー（統合入口）',
      summary: '放射・逆計算・測設・開放トラバース・交点・垂線幅杭・座標面積を番号で呼び出す',
      menu: ['1=HOUSYA', '2=GYAKU', '3=SOKUSET', '4=TRV', '5=KOUSAT', '6=SUISEN', '7=MENSEK'],
      usage: ['1:HOUSYA（放射計算）', '2:GYAKU（逆計算：距離・方向角・勾配）', '3:SOKUSET（測設：器械点・後視点から測点へ）', '4:TRV（開放トラバース・放射）', '5:KOUSAT（2直線の交点計算）', '6:SUISEN（垂線・離れ・幅杭座標）', '7:MENSEK（座標面積・周長）'],
      vars: { O: '実行する測量メニュー番号（1〜7）' },
      help: ['共通の変数規約（U,V=器械点・A,B=後視点・W=0方向角・X,Y=求点）で各プログラムが連動する', '実機へ送るときは先頭が \' のコメント行は自動で除かれる（エラーにならない）']
    },
    HOKO: {
      name: '方向角と距離（SUB）',
      summary: '始点 U,V から終点 P,Q への方向角 W（0〜360°）と水平距離 I を求める共通 SUB',
      usage: ['自分では動かさない。HOUSYA・GYAKU・SOKUSET・TRV・SUISEN から Prog "HOKO" で呼ぶ'],
      vars: { U: '始点の X', V: '始点の Y', P: '終点の X', Q: '終点の Y', W: '方向角（0〜360°）', I: '水平距離（Pol が入れる）', J: '方向角（Pol 作業用）' },
      help: ['Pol(P-U,Q-V) の角度 J が負のときは +360 して 0〜360° の方向角 W に整える']
    },
    HOUSYA: {
      name: '放射計算（方向角・後視点）',
      summary: '器械点から方向角または後視点基準の水平角と距離で、新点座標 X・Y を連続計算',
      usage: ['OX・OY：器械点（基準点）の座標（前回と同じなら EXE）', 'HOKO=0 BS=1：方向角を直接入れるなら 0、後視点 BX・BY から出すなら 1', 'BS=1 のときは BX・BY を入れると HOKO が基準方向角を計算', 'HA（水平角）・HD（水平距離）を入れるたびに OBXY で X・Y が出る'],
      vars: { U: '器械点（基準点）の X', V: '器械点（基準点）の Y', O: '基準の選び方（0=方向角／1=後視点）', A: '後視点の X', B: '後視点の Y', W: '基準方向角（0〜360°）', H: '水平角（後視点を 0）', L: '水平距離', X: '求点の X', Y: '求点の Y' },
      help: ['SUB の HOKO・OBXY と連動する', '求めた X・Y はそのまま残るので、続けて SUISEN や SOKUSET へ引き継げる']
    },
    GYAKU: {
      name: '逆計算（方向角・距離・勾配）',
      summary: '2 点の座標から方向角（度分秒）と水平距離を求め、必要なら高低差・斜距離・勾配も算出',
      usage: ['X1・Y1：始点の座標、X2・Y2：終点の座標を入れる', 'HOKO（方向角）と HD（水平距離）が出る', 'Z 1/0：高低差と勾配も出すなら 1、不要なら 0', 'Z=1 のときは Z1・Z2 を入れると DZ（高低差）・SD（斜距離）・KOUBAI%（勾配%）が出る'],
      vars: { U: '始点の X', V: '始点の Y', P: '終点の X', Q: '終点の Y', W: '始点→終点の方向角', I: '水平距離', O: '高低差・勾配を計算（1=する／0=しない）', R: '始点の標高 Z1', S: '終点の標高 Z2', T: '高低差（Z2−Z1）' },
      help: ['SUB の HOKO と連動する', '計算後も U,V（始点）と W（方向角）が残るので、そのまま放射や測設へ連動できる']
    },
    SOKUSET: {
      name: '測設計算（器械点・後視点）',
      summary: '器械点と後視点から 0 方向を決め、測点座標ごとに合わせる水平角 HA と距離 HD を出す',
      usage: ['OX・OY：器械点の座標、BX・BY：後視点の座標（前回と同じなら EXE）', 'HOKO で 0 方向角 W を自動計算', 'PX・PY に測点座標を入れるたびに HADI が HA（水平角）・HD（水平距離）を出す'],
      vars: { U: '器械点の X', V: '器械点の Y', A: '後視点の X', B: '後視点の Y', W: '器械の 0 方向角（HOKO が計算）', X: '測点の X', Y: '測点の Y', K: '合わせる水平角', I: '水平距離' },
      help: ['SUB の HOKO・HADI と連動する', '直前に KOUSAT や SUISEN で求めた X・Y が初期値に出るので、そのまま EXE で測設できる']
    },
    TRV: {
      name: '開放トラバース・放射',
      summary: '後視点と器械点から測点座標 FX・FY を出し、0 で機械を進めて連続トラバース測量',
      usage: ['BX・BY：後視点、OX・OY：器械点の座標（前回と同じなら EXE）', 'HA（水平角）・HD（水平距離）を入れると OBXY で FX・FY が出る', 'KAIHOU=0 HOUSYA=1：0 で後視点←器械点・器械点←求点に進め、1 で同じ器械点のまま続ける'],
      vars: { A: '後視点の X', B: '後視点の Y', U: '器械点の X', V: '器械点の Y', W: '後視方向角（HOKO が計算）', H: '水平角（後視点を 0）', L: '水平距離', X: '求点の X', Y: '求点の Y', O: '0=開放（機械を進める）／1=放射（そのまま）' },
      help: ['SUB の HOKO・OBXY と連動する', '進んだあとの U,V,A,B,W,X,Y がすべて更新されるので、他の座標プログラムへそのまま引き継げる']
    },
    KOUSAT: {
      name: '交点計算（4点／2点2方向）',
      summary: '2 直線の交点座標 KX・KY を求め、そのまま器械点から測設（HADI）へ連動できる',
      usage: ['4PT=1 2PT+ANG=2：4点の座標で決めるなら 1、2点と2つの方向角なら 2', '直線1の X1・Y1 と（X2・Y2 または方向角 HOKO1）を入れる', '直線2の X3・Y3 と（X4・Y4 または方向角 HOKO2）を入れる', '交点 KX・KY が出る（平行なら HEIKOU）', 'SOKUSET 1/0：1 を選ぶと現在の器械点 U,V,W から交点への HA・HD を HADI で出す'],
      vars: { O: '入力方式（1=4点既知／2=2点と2方向角）', E: '直線1の点1 X', F: '直線1の点1 Y', G: '直線1の点2 X', H: '直線1の点2 Y', M: '直線1の方向角', P: '直線2の点3 X', Q: '直線2の点3 Y', R: '直線2の点4 X', S: '直線2の点4 Y', N: '直線2の方向角', D: '平行判定（sin(N−M)）', T: '点1から交点までの距離', X: '交点の X', Y: '交点の Y' },
      help: ['器械点の変数 U,V,W を書き換えないので、交点を求めた直後にそのまま HADI で測設できる']
    },
    SUISEN: {
      name: '垂線・離れ・幅杭計算',
      summary: '基準線に対する測点の追加距離・左右離れ・垂線の足、または距離と離れから幅杭座標を算出',
      usage: ['X1・Y1：基準線の始点、X2・Y2：終点を入れる（HOKO で方向角 W を算出）', 'SUISEN=1 HABA=2：測点の離れと垂線の足なら 1、幅杭（オフセット座標）なら 2', '1 のとき：PX・PY を入れると DIST（追加距離）・MIGI/HIDARI（離れ）・AX/AY（垂線の足）が出る', '2 のとき：DIST（始点からの距離）・OFF（右＋・左−の離れ）を入れると幅杭の X・Y が出る'],
      vars: { U: '基準線の始点 X', V: '基準線の始点 Y', P: '基準線の終点 X', Q: '基準線の終点 Y', W: '基準線の方向角（HOKO が計算）', O: 'モード（1=垂線・離れ／2=幅杭座標）', X: '測点／算出点の X', Y: '測点／算出点の Y', D: '始点からの追加距離', N: '基準線からの左右離れ（右＋・左−）', E: '線上の仮座標 X', F: '線上の仮座標 Y' },
      help: ['SUB の HOKO と連動する', '算出した垂線の足・幅杭座標は X,Y に残る']
    },
    MENSEK: {
      name: '座標面積・周長（任意多角形）',
      summary: '3 点以上の座標を順に入力し、倍面積法で多角形の面積（㎡）と周長（m）を求める',
      usage: ['TEN-SU：頂点の数（3 以上）を入れる', 'X1・Y1 から順に多角形の頂点座標を時計回りまたは反時計回りに入れる', '最後に AREA(M2)（面積 ㎡）と SHUCHO(M)（周長 m）が出る'],
      vars: { N: '頂点の数（3以上）', E: '1点目の X', F: '1点目の Y', P: '次の点の X', Q: '次の点の Y', A: '直前の点の X', B: '直前の点の Y', K: '何点目か', S: '倍面積の合計', L: '周長の合計' },
      help: ['配列変数 Z[ ] を使わないので、実機 fx-5800P へ .ccl でそのまま転送できる']
    }
  };
  // 座標測量 連動サブプログラム一式（本文のみ。surveyPack() で日本語 ' コメントを自動付与）
  const SURVEY_BODIES = [
    ['ZAHYO', 'Deg:Fix 3\n"1:HOUSYA 2:GYAKU"\n"3:SOKUSET 4:TRV"\n"5:KOUSAT 6:SUISEN"\n"7:MENSEK"?→O\nIf O=1:Then Prog "HOUSYA":IfEnd\nIf O=2:Then Prog "GYAKU":IfEnd\nIf O=3:Then Prog "SOKUSET":IfEnd\nIf O=4:Then Prog "TRV":IfEnd\nIf O=5:Then Prog "KOUSAT":IfEnd\nIf O=6:Then Prog "SUISEN":IfEnd\nIf O=7:Then Prog "MENSEK":IfEnd'],
    ['HOKO', 'Pol(P-U,Q-V)\nJ→W\nIf W<0:Then W+360→W:IfEnd'],
    ['OBXY', 'Rec(L,W+H):U+I→X:V+J→Y'],
    ['HADI', 'Pol(X-U,Y-V)\nJ-W→K\nIf K<0:Then K+360→K:IfEnd\nIf K≥360:Then K-360→K:IfEnd\n"HA":K▸DMS◢\n"HD":I◢'],
    ['HOUSYA', 'Deg:Fix 3\n"OX"?U:"OY"?V\n"HOKO=0 BS=1"?→O\nIf O=1:Then "BX"?A:"BY"?B:A→P:B→Q:Prog "HOKO"\nElse "HOKO"?W:IfEnd\nLbl 1\nIf O=1:Then "HA"?H:Else 0→H:IfEnd\n"HD"?L\nProg "OBXY"\n"X":X◢\n"Y":Y◢\nIf O=0:Then "HOKO"?W:IfEnd\nGoto 1'],
    ['GYAKU', 'Deg:Fix 3\n"X1"?U:"Y1"?V\n"X2"?P:"Y2"?Q\nProg "HOKO"\n"HOKO":W▸DMS◢\n"HD":I◢\n"Z 1/0"?→O\nIf O=1:Then "Z1"?R:"Z2"?S:S-R→T:"DZ":T◢"SD":√(I²+T²)◢If I≠0:Then "KOUBAI%":T÷I×100◢IfEnd:IfEnd'],
    ['SOKUSET', 'Deg:Fix 3\n"OX"?U:"OY"?V\n"BX"?A:"BY"?B\nA→P:B→Q:Prog "HOKO"\nLbl 1\n"PX"?X:"PY"?Y\nProg "HADI"\nGoto 1'],
    ['TRV', 'Deg:Fix 3\n"BX"?A:"BY"?B\n"OX"?U:"OY"?V\nLbl 1\nA→P:B→Q:Prog "HOKO"\n"HA"?H:"HD"?L\nProg "OBXY"\n"FX":X◢\n"FY":Y◢\n"KAIHOU=0 HOUSYA=1"?→O\nIf O=0:Then U→A:V→B:X→U:Y→V:IfEnd\nGoto 1'],
    ['KOUSAT', 'Deg:Fix 3\n"4PT=1 2PT+ANG=2"?→O\n"X1"?E:"Y1"?F\nIf O=1:Then "X2"?G:"Y2"?H:Pol(G-E,H-F):J→M:Else "HOKO1"?M:IfEnd\n"X3"?P:"Y3"?Q\nIf O=1:Then "X4"?R:"Y4"?S:Pol(R-P,S-Q):J→N:Else "HOKO2"?N:IfEnd\nsin(N-M)→D\nIf Abs(D)<1ᴇ-9:Then "HEIKOU":Stop:IfEnd\n((P-E)×sin(N)-(Q-F)×cos(N))÷D→T\nE+T×cos(M)→X:F+T×sin(M)→Y\n"KX":X◢\n"KY":Y◢\n"SOKUSET 1/0"?→O\nIf O=1:Then Prog "HADI":IfEnd'],
    ['SUISEN', 'Deg:Fix 3\n"X1"?U:"Y1"?V\n"X2"?P:"Y2"?Q\nProg "HOKO"\n"SUISEN=1 HABA=2"?→O\nLbl 1\nIf O=1:Then "PX"?X:"PY"?Y:Pol(X-U,Y-V):I×cos(J-W)→D:I×sin(J-W)→N:"DIST":D◢If N<0:Then "HIDARI":Abs(N)◢Else "MIGI":N◢IfEnd:Rec(D,W):U+I→X:V+J→Y:"AX":X◢"AY":Y◢\nElse "DIST"?D:"OFF R+ L-"?N:Rec(D,W):U+I→E:V+J→F:Rec(N,W+90):E+I→X:F+J→Y:"X":X◢"Y":Y◢IfEnd\nGoto 1'],
    ['MENSEK', 'Deg:Fix 3\n"TEN-SU"?→N\nIf N<3:Then "3TEN IJOU":Stop:IfEnd\n0→S:0→L\n"X1"?→E:"Y1"?→F\nE→A:F→B\nFor 2→K To N\n"PX"?→P:"PY"?→Q\nS+(A×Q-B×P)→S\nPol(P-A,Q-B):L+I→L\nP→A:Q→B\nNext\nS+(A×F-B×E)→S\nPol(E-A,F-B):L+I→L\n"AREA(M2)":Abs(S)÷2◢\n"SHUCHO(M)":L◢']
  ];
  function surveyPack() {
    return SURVEY_BODIES.map(([name, body]) => ({ name, mode: 'COMP', source: attach(name, body) }));
  }
  // 手持ちのプログラムの元の中身（電卓から吸い出したもの）。中身が同じときだけ説明を付ける
  const KNOWN = {
    KAIHOU: 'Fix 3:Prog "SUB1":\n"KYORI"?G:"KAKUDO"?H\nRec(G,H+J)+C→X\n"-FX-":X◢J+D→Y\n"-FY-":Y◢"KAIHOU⇒0"\n"HOUSYA⇒1"\n?→K:K=0⇒Prog "SUB2"\nNorm 2',
    SUB1: '"BX"?A:"BY"?B\n"OX"?C:"OY"?D\nPol(A-C,B-D)',
    SUB2: 'C→A:D→B:X→C:Y→D',
    KYOKUSEN: '"TYUUSIN-X-"?V:"TYUUSIN-Y-"?W:"-FX-"?X:"-FY-"?Y\nPol(X-V,Y-W)\n"-R-"?R\nIf R>0:Then Abs(R)-I→N:Else I-Abs(R)→N:IfEnd\nIf N<0:Then "HIDARI":Abs(N):Else "MIGI":N:IfEnd'
  };

  // 手持ちの版で見つかった入力・出力と、その日本語表記。計算本文は登録しない。
  const GUIDES = {
    HERON: { name: '三角形の面積・高さ（ヘロンの公式）', summary: '底辺と残り2辺の長さから三角形の面積と底辺に対する高さを求める',
      signs: ['MENSEKI', 'TAKASA'], prompts: { 'TEIHEN-A': '底辺 A の長さ', 'HEN-A': '辺 A の長さ', 'HEN-B': '辺 B の長さ', 'HEN-C': '辺 C の長さ' } },
    KYOUKAKU: { name: '二辺とその間の角から三角形を求める', summary: '二辺の長さとその間の角から、余弦定理で残りの辺を求める',
      signs: ['HEN-A', 'HEN-B', 'KAKU-A'], prompts: { 'HEN-A': '辺 A の長さ', 'HEN-B': '辺 B の長さ', 'KAKU-A': '二辺の間の角度' } },
    KAKUDO: { name: '三辺から三角形の角を求める', summary: '三辺の長さから余弦定理で三つの角度を求める',
      signs: ['KAKU-A', 'KAKU-B', 'KAKU-C'], prompts: { 'HEN-A': '辺 A の長さ', 'HEN-B': '辺 B の長さ', 'HEN-C': '辺 C の長さ' } },
    TYOKUSEN: { name: INFO.TYOKUSEN.name, summary: INFO.TYOKUSEN.summary,
      signs: ['IP-X', 'IP-Y', 'MIGI'], prompts: { 'IP-X': '直線の起点（IP）の X', 'IP-Y': '直線の起点（IP）の Y', X: '測った点の X', Y: '測った点の Y', IA: '直線の方向角' } },
    KAIHOU: { name: INFO.KAIHOU.name, summary: INFO.KAIHOU.summary, signs: ['FX', 'FY', 'Rec('],
      prompts: { KYORI: '水平距離', KAKUDO: '水平角', L: '水平距離', Θ: '水平角' } },
    KYOKUSEN: { name: INFO.KYOKUSEN.name, summary: INFO.KYOKUSEN.summary, signs: ['TYUUSIN', 'MIGI', 'HIDARI'],
      prompts: { 'TYUUSIN-X': '曲線の中心の X', 'TYUUSIN-Y': '曲線の中心の Y', FX: '測った点の X', FY: '測った点の Y', R: '曲線の半径' } }
  };
  const ALIASES = { TYOKUSENN: 'TYOKUSEN', THOKUSEN: 'TYOKUSEN', ST: 'TYOKUSEN', TRV: 'KAIHOU' };
  function canonicalName(name) {
    const key = String(name || '').trim().toUpperCase();
    return ALIASES[key] || key;
  }

  const isNote = l => /^\s*'/.test(l);
  function lines(name) {
    const d = INFO[name]; if (!d) return [];
    const out = ["'名前 " + d.name, "'説明 " + d.summary];
    if (d.menu && d.menu.length) out.push("'メニュー " + d.menu.join(', '));
    for (const u of d.usage) out.push("'使い方 " + u);
    const vk = Object.keys(d.vars);
    for (const k of vk) out.push("'変数 " + k + '=' + d.vars[k]);
    for (const h of d.help) out.push("'解説 " + h);
    return out;
  }
  // 本文の頭に ' の行を付ける（すでにある ' の行は付け直す）
  function attach(name, src) {
    const body = String(src || '').replace(/\r\n?/g, '\n').split('\n').filter(l => !isNote(l)).join('\n');
    const ls = lines(name);
    return ls.length ? ls.join('\n') + '\n' + body : body;
  }
  // 比べるために、空白・改行・: を消す
  const norm = s => String(s || '').split('\n').filter(l => !isNote(l)).join('').replace(/[\s:：]/g, '');
  // 「実機用プログラム」フォルダの説明の .txt（■ 名前… 【解説】… 【プログラム（実機に打ち込む文）】 本文）
  const GUIDE_MARK = '【プログラム（実機に打ち込む文）】';
  // 説明の .txt なら本文だけを返す。違えば null
  function fromGuide(text) {
    const s = String(text || '').replace(/\r\n?/g, '\n');
    const i = s.indexOf(GUIDE_MARK);
    if (i < 0) return null;
    return s.slice(i + GUIDE_MARK.length).replace(/^\s*\n/, '').replace(/\s+$/, '');
  }
  // プログラムではない読み物（はじめに読む.txt）
  const isReadme = (name, text) => /^はじめに読む/.test(String(name || '')) || /^\s*実機（fx-5800P）用のプログラム一式/.test(String(text || ''));
  // 比べる元：手持ちの元（KNOWN）と、アプリが作る実機用の一式（sokusetsu.js・senkei.js が読み込まれているとき）
  function refs() {
    const r = Object.assign({}, KNOWN);
    for (const [name, body] of SURVEY_BODIES) r[name] = body;
    try { for (const p of (root.FxSokusetsu ? root.FxSokusetsu.calcPrograms() : [])) r[p.name] = p.source; } catch (e) { /* 一式が作れなくても手持ちの分は使う */ }
    try { for (const p of (root.FxSenkei ? root.FxSenkei.calcCurvePrograms() : [])) r[p.name] = p.source; } catch (e) { /* 同上 */ }
    return r;
  }
  function guideFor(name, src, references) {
    const canonical = canonicalName(name);
    if (INFO[canonical] && references[canonical] && norm(src) === norm(references[canonical])) return INFO[canonical];
    const guide = GUIDES[canonical];
    if (!guide) return null;
    const body = String(src || '').split('\n').filter(line => !isNote(line)).join('\n');
    const upper = body.toUpperCase();
    if (!guide.signs.every(mark => upper.includes(mark.toUpperCase()))) return null;
    const vars = {};
    const input = /(?:"([^"\r\n]*)"\s*)?\?\s*(?:→\s*)?([A-Zθ])(?=\s*(?:[:◢\n]|$))/g;
    for (const [, label, variable] of body.matchAll(input)) {
      const prompt = (label || variable).normalize('NFKC').toUpperCase().trim().replace(/^-+|-+$/g, '');
      const caption = guide.prompts[prompt];
      if (caption) vars[variable] = caption;
    }
    return { name: guide.name, summary: guide.summary, vars, usage: [], help: [] };
  }
  // 取り込んだ本文・手入力の説明はそのままにし、確認できる説明だけ補う。
  function tidy(name, text, R) {
    let src = String(text || '').replace(/\r\n?/g, '\n');
    const g = fromGuide(src);
    if (g !== null) src = g;
    const d = guideFor(name, src, R || refs()), basic = root.FxBasic;
    if (!d || !basic) return src;
    const md = basic.meta(src), added = [];
    if (!md.title) added.push("'名前 " + d.name);
    if (!md.summary) added.push("'説明 " + d.summary);
    if (d.menu && d.menu.length && !(md.menu && md.menu.length)) added.push("'メニュー " + d.menu.join(', '));
    if (!md.usage.length) for (const text of d.usage) added.push("'使い方 " + text);
    for (const [key, value] of Object.entries(d.vars)) if (!md.vars[key]) added.push("'変数 " + key + '=' + value);
    if (!md.help) for (const text of d.help) added.push("'解説 " + text);
    return added.length ? added.join('\n') + '\n' + src : src;
  }
  // 電卓アプリのプログラムに説明を付ける（説明の .txt をそのまま取り込んだものは本文だけに直す）
  // 戻り値：{ done: [名前], fixed: [名前], skipped: [{ name, why }] }
  function addToKnown(programs) {
    const done = [], fixed = [], skipped = [];
    const R = refs();
    for (const p of programs) {
      const before = p.source, g = fromGuide(before), src = tidy(p.name, before, R);
      const key = canonicalName(p.name), known = guideFor(p.name, g === null ? before : g, R);
      if (!known && g === null) {
        if (INFO[key] || GUIDES[key]) skipped.push({ name: p.name, why: '対応する本文を確認できませんでした' });
        continue;
      }
      if (g !== null) fixed.push(p.name);
      if (src !== (g === null ? before : g)) done.push(p.name);
      p.source = src;
    }
    return { done, fixed, skipped };
  }
  // addToKnown の結果を、利用者向けの 1 文に
  function report(r) {
    const t = [];
    if (r.fixed.length) t.push(r.fixed.join('・') + ' は説明の文ごと取り込まれていたので、プログラムの文だけに直しました。');
    if (r.done.length) t.push(r.done.join('・') + ' の日本語説明を追加しました。');
    if (!t.length) t.push('説明を付けたプログラムはありません。');
    if (r.skipped.length) t.push('付けなかった：' + r.skipped.map(x => x.name).join('・') + '（中身が元と違う）');
    return t.join('　');
  }
  root.FxProgInfo = { INFO, KNOWN, SURVEY_BODIES, surveyPack, attach, addToKnown, lines, fromGuide, isReadme, tidy, report };
})(typeof globalThis !== 'undefined' ? globalThis : window);
