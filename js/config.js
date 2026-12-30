// 所有可調整的數值集中在這裡。遊戲規則用「步」計時：每秒 60 步，所有裝置算出來的結果才會一樣
export const VER = '1.3.0';
/** 地圖與賽道（公尺）。d＝沿著人行道往前的距離，x＝往右 */
export const MAP = {
  length: 400,          // 整張地圖
  race: 100,            // 從起點往前跳多遠算到終點
  startMin: 0, startMax: 300, // 另外還要剛好會過兩個馬路，見 track.js 的 goodRun
  roads: [[30, 2], [85, 4], [141, 2], [194, 4], [250, 2], [303, 4], [359, 2]], // [馬路起點, 車道數]
  lane: 3.15,           // 一個車道寬
  half: 2.9,            // 人行道可以跳的範圍：-2.9～2.9
  curb: 4.6,            // 右邊路緣（外面是大馬路）
  shop: 4,              // 左邊一間店面寬（騎樓在 x -7.1～-3.1）
  tail: 7,              // 終點後面的空地
};
/** 跳躍、平衡、跌倒 */
export const RULE = {
  hz: 60,
  tip: 138,             // 一開始站著幾步會倒（2.3 秒）
  tipMin: 80,           // 跳很多次之後站著幾步會倒（約 1.3 秒），不會再更短；蓄滿一次力要 65 步
  tire: 50,             // 跳幾次降到最短（跑完一局大約的跳數）
  charge: 60,           // 蓄滿要幾步（1 秒）
  near: .6, far: 2.6,   // 最短、最遠一跳（公尺）
  quick: 22, slow: 38,  // 最短、最遠一跳在空中幾步
  g: 12,                // 重力，決定跳多高：約 0.20～0.60 公尺
  land: 5,              // 落地後至少幾步才能再跳
  down: 300,            // 跌倒幾步後起來（5 秒）
  immune: 90,           // 起來後幾步內不會被撞倒（1.5 秒）
  body: .24, foot: .15, // 身體、腳的半徑
  pair: .5,             // 兩個玩家距離多近算碰到
  ped: .27,             // 行人半徑
  tall: 1.0,            // 超過這個高度的東西用身體半徑算
  last: 1800,           // 第一名到達後倒數幾步（30 秒）
  limit: 60 * 60 * 10,  // 一局最長（10 分鐘），避免所有人都不動時卡住
  count: 210,           // 開始前的倒數（3.5 秒）
};
/** 遛狗的人和柴犬（公尺、步）。玩家靠近 → 狗叫 → 撲向盯住的地方 → 拉回主人身邊 */
export const DOG = {
  see: 2.5,             // 玩家離狗多近會叫
  leash: 2,             // 牽繩長度：主人到狗項圈，撲再遠也不會超過
  heel: .8,             // 平常走在主人前面多遠
  warn: 30,             // 叫了之後幾步才撲出去（0.5 秒）
  lock: 18,             // 叫了之後幾步就盯住目標；之後玩家再移動，牠還是撲向原本那裡，所以聽到叫聲就跳得掉
  rush: 12, hold: 12, back: 28, // 撲過去、咬、退回來各幾步
  rest: 150,            // 對同一個人叫過之後，至少幾步才會再叫（2.5 秒）；要比 tip 久
  neck: .22, nose: .42, // 身體中心到項圈、嘴巴
  bite: .34, high: .45, // 嘴巴離玩家多近算咬到；跳得比這個高就咬不到
};
/** 紅綠燈（秒）。所有路口同步 */
export const LIGHT = { cycle: 26, walk: 14, flash: 4, go: 16, stop: 25 }; // 0～14 行人綠燈（最後 4 秒閃）、16～25 車子走
/** 雜物：寬 w（x 方向）、深 l（d 方向）、高 h 就是模型的實際大小；where：mid 路中間、left 靠騎樓、right 靠車道；
 *  p 出現的比重；at 難度到多少才會出現；turn 轉 90 度放；face 正面朝玩家。名稱就是 assets/models.json 的名稱 */
export const OBS = {
  box_low: { w: .6, l: .45, h: .3, where: 'mid', p: 5, at: 0, box: 1 },       // 小箱子：蓄力夠久可以跳過
  box_open: { w: .71, l: .66, h: .34, where: 'mid', p: 2, at: .05, box: 1 },
  box_tower: { w: .71, l: .6, h: 1.44, where: 'mid', p: 1.6, at: 0, box: 1 }, // 疊高的箱子：只能繞過
  box_stack: { w: 1.5, l: .66, h: 1.15, where: 'mid', p: 1.4, at: .15, box: 1 },
  cone: { w: .42, l: .42, h: .69, where: 'mid', p: 2.2, at: 0 },
  sign_board: { w: .71, l: .58, h: 1.1, where: 'mid', p: 1.1, at: 0, face: 1 },
  warning_light: { w: .61, l: .54, h: 1.05, where: 'mid', p: .6, at: .2, face: 1 },
  hydrant: { w: .47, l: .44, h: .81, where: 'right', p: .7, at: 0 },
  trash_bags: { w: .91, l: .74, h: .61, where: 'mid', p: .9, at: 0 },
  chair: { w: .52, l: .53, h: .87, where: 'mid', p: 1, at: 0, face: 1 },
  planter: { w: 1.29, l: .84, h: .68, where: 'left', p: 1, at: 0, turn: 1 },
  trashcan: { w: .61, l: .62, h: 1.14, where: 'right', p: .7, at: 0 },
  transformer_box: { w: 1.84, l: .84, h: 1.39, where: 'right', p: .4, at: .2, turn: 1 },
  barricade: { w: 1.52, l: .58, h: 1.22, where: 'mid', p: .7, at: .35, face: 1 },
  fence: { w: 2.6, l: .53, h: 1.33, where: 'side', p: .45, at: .5, face: 1 },
  parked_scooter: { w: .69, l: 1.78, h: 1.32, where: 'right', p: 1.1, at: .05 },
  parked_scooter_b: { w: .75, l: 1.76, h: 1.18, where: 'right', p: 1.1, at: .05 },
  parked_bike: { w: .61, l: 1.77, h: 1.06, where: 'left', p: 1, at: .1 },
};
/** 積水旁邊有時會放的「小心地滑」立牌 */
export const WET = { w: .34, l: .39, h: .73 };
/** 車：長 l、寬 w、高 h（模型實際大小）；p 比重；wide＝只在四線道出現。模型名稱是 car_ 加上這裡的名稱 */
export const CARS = {
  sedan: { l: 3.43, w: 1.89, h: 1.51, p: 3 }, taxi: { l: 3.42, w: 1.96, h: 1.86, p: 3 }, suv: { l: 3.42, w: 2.04, h: 1.95, p: 1.6 }, pickup: { l: 3.72, w: 2, h: 1.79, p: .8 },
  truck: { l: 4.37, w: 2.12, h: 2.47, p: 1 }, bluetruck: { l: 4.08, w: 1.89, h: 1.9, p: 1.4 }, scooter: { l: 1.78, w: .69, h: 1.73, p: 4 }, bus: { l: 7.98, w: 2.83, h: 3.12, p: .9, wide: 1 },
};
/** 六位玩家的衣服顏色：外套、名牌、名單、進度點都用同一個 */
export const COLORS = [, '#1f6fe0', '#e5352b', '#1fa64a', '#f5b400', '#8b3fd1', '#f0649e'];
export const MAXNAME = 8;
/** 暱稱：去掉控制字元、看不見的字和方向控制碼，最多 8 個字（表情符號算一個字） */
export function cleanName(s, fallback = '') {
  if (typeof s !== 'string') return fallback;
  const t = s.slice(0, 80).normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}\u115f\u1160\u3164\uffa0]/gu, '').replace(/\p{M}{3,}/gu, '').replace(/\s+/g, ' ').trim();
  return [...t].slice(0, MAXNAME).join('').trim() || fallback;
}
