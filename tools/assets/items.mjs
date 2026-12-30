// 挑選清單：成品名稱 → 來源 id 和整理方式
// 欄位：from＝靜態來源（可多個組合），id＝有骨架的人物；tris＝面數上限；keep/drop＝留下／拿掉哪些分塊
const within = (o, a, b) => a.every((v, c) => o.min[c] >= v) && b.every((v, c) => o.max[c] <= v);
const DEG = Math.PI / 180;
const rotY = d => { const c = Math.cos(d * DEG), s = Math.sin(d * DEG); return [c, 0, s, 0, 1, 0, -s, 0, c]; };

// 襯衫、褲子的頂點顏色改成均勻，換色才乾淨
const flat = (p, v) => ({ ...p, col: p.col.map((c, i) => (i % 4 === 3 ? 1 : v[i % 4])) });
const isShirt = (o, m, i) => m === 'cloth' && ((o.tris > 2000 && o.min[1] > 0.4) || o.tris === 144);
const isPants = (o, m, i) => m === 'cloth' && o.tris > 2000 && o.min[1] < 0.4;

// 號誌燈：依位置和顏色拆成 light_red／light_yellow／light_green，遊戲可分別開關
const pick = (p, L, test) => { const I = L.islands(p), ok = I.info.map(test); return [L.filterTris(p, a => ok[I.id[a]]), L.filterTris(p, a => !ok[I.id[a]])]; };
const pedSignal = (p, L) => {
  if (p.src === 'glow') return [['light_green', p, [0.1, 1, 0.35]]];
  if (p.src === 'gloss') { const [r, rest] = pick(p, L, o => o.min[1] > 2.4 && o.col[0] > 0.05 && o.col[0] > o.col[1] * 2); return [['light_red', flat(r, [0.6, 0.04, 0.03]), [1, 0.08, 0.05]], [null, rest]]; }
  return null;
};
const carSignal = (p, L) => {
  if (p.src === 'glow') return [['light_red', p, [1, 0.08, 0.05]]];
  if (p.src === 'paint') {
    const lamp = o => o.min[2] > 0.15 && o.max[2] < 0.23 && o.size?.[0] !== 0 && o.max[0] - o.min[0] > 0.2 && o.max[0] - o.min[0] < 0.27 && o.max[1] - o.min[1] > 0.2;
    const [g, r1] = pick(p, L, o => lamp(o) && o.max[1] < 2.45), [y, r2] = pick(r1, L, o => lamp(o) && o.min[1] > 2.45 && o.max[1] < 2.8);
    return [['light_green', flat(g, [0.03, 0.4, 0.15]), [0.1, 1, 0.35]], ['light_yellow', flat(y, [0.6, 0.35, 0.03]), [1, 0.6, 0.05]], [null, r2]];
  }
  return null;
};

const up = (id, n) => ({ id, t: [0, 3.5 + 3 * n, 0] });
const house = (arcade, floors, roof, note, extra = []) => ({ kind: 'building', from: [{ id: 'city_block_arcade_' + arcade }, ...floors.map((f, i) => up('city_block_up_' + f, i)), up('city_block_roof_' + roof, floors.length), ...extra], budget: [4600, ...floors.map(() => 1300), 900, 2], cut: 0.36, sink: 0.07, meta: { sink: 0.07 }, note: `${note}。騎樓地板約高 0.05 公尺，下緣沉到地面下 0.07 公尺。寬 4 公尺，左右可以緊貼排成一排；背面沒有面。` });
const ped = (id, note, o = {}) => ({ kind: 'pedestrian', id, tris: 4000, scale: 1.08, note: `行人：${note}`, ...o });
const big = '要繞過：', ok = '可跳過：';

const dog = (coat, note) => ({ kind: 'dog', id: 'al_dog_shiba', tris: 3400, scale: 1.15, coat, note });

export const ITEMS = {
  // ---------- 玩家 ----------
  student_a: {
    kind: 'player', id: 'people_school2_magic_m', tris: 8500, scale: 1.08,
    note: '男高中生，夏季制服（素色短袖襯衫、深藍長褲、黑鞋）。靜止時所有骨頭旋轉都是 0、手自然垂下、站直。',
    tint: { material: 'uniform', default: '#d3e8ee', method: 'mesh.material = mesh.material.clone(); mesh.material.color.set(顏色)', palette: ['#e5352b', '#1f6fe0', '#ffc814', '#1fa64a', '#8b3fd1', '#ffffff'], alsoTintable: ['pants', 'shoes'] },
    // 拿掉魔術道具、紫背心、領結、金釦、口袋繡字，只留素面制服
    drop: (o, mat, i, bone) => /^prop/.test(bone) || mat === 'gold' || (mat === 'cloth' && [39, 37, 38, 28, 29, 30, 23, 24, 25, 26, 27, 44, 45, 46, 48, 43, 47, 40, 41, 42].includes(i)),
    yaw: { head: -9, all: 0 },
    hand: { L: rotY(-65), R: rotY(25) },
    split: (p, L, keepIslands, info) => {
      if (p.src !== 'cloth') return [[p.src === 'leather' ? 'shoes' : 'hair', p]];
      return [['uniform', flat(keepIslands(p, info.shirt), [1, 1, 1])], ['pants', flat(keepIslands(p, info.pants), [0.032, 0.058, 0.11])], ['trim', keepIslands(p, (o, m, i) => !info.shirt(o, m, i) && !info.pants(o, m, i))]];
    },
    info: { shirt: isShirt, pants: isPants }, colors: { uniform: [0.65, 0.81, 0.86, 1] },
  },

  // ---------- 行人 ----------
  ped_office_m: ped('people_school2_intern_m', '穿灰西裝的上班族', { drop: (o, m, i, b) => /^(prop|card)/.test(b) }),
  ped_office_f: ped('people_modern_silver_boss', '穿套裝的銀髮上班族', { drop: (o, m, i, b) => b === 'hand.R' && m === 'skin' && [3, 4, 5, 6, 7, 8, 9].includes(i) }),
  ped_grandpa: ped('people_modern_cane_grandpa', '戴扁帽的阿公', { drop: (o, m, i, b) => b === 'prop' || (m === 'cloth' && b === 'hand.L') }),
  ped_auntie: ped('people_pose_marketaunt', '捲髮、繫腰包的阿姨'),
  ped_uncle: ped('people_pose_shortboss', '穿橘背心的阿伯'),
  ped_shopper: ped('people_modern_grocery_mom', '兩手提購物袋的媽媽', { tris: 5000 }),

  // ---------- 狗 ----------
  dog_orange: dog(null, '橘色柴犬（原色）'),
  dog_black: dog('black', '黑色柴犬：橘毛改成黑色，保留淺色眉點、臉頰、胸口、腳'),

  // ---------- 車 ----------
  car_sedan: { kind: 'car', from: [{ id: 've_sedan' }], tris: 4200, note: '小轎車（藍）' },
  car_taxi: { kind: 'car', from: [{ id: 've_taxi' }], tris: 4200, note: '計程車（黃）' },
  car_suv: { kind: 'car', from: [{ id: 've_suv' }], tris: 4000, note: '休旅車（綠）' },
  car_pickup: { kind: 'car', from: [{ id: 've_pickup' }], tris: 4000, note: '載貨皮卡（紅）' },
  car_truck: { kind: 'car', from: [{ id: 've_boxtruck' }], tris: 4500, note: '廂型貨車' },
  car_bluetruck: { kind: 'car', from: [{ id: 'vehicle_tw_flatbed' }], tris: 4800, note: '台灣常見的藍色小發財車' },
  car_bus: { kind: 'car', from: [{ id: 'vehicle_tw_citybus' }], tris: 5500, note: '低底盤公車（長 8 公尺）' },
  car_scooter: {
    kind: 'car', tris: 6500, note: '有人騎的機車（騎士是固定姿勢，和車合成一體，沒有骨架）',
    from: [{ id: 've_scooter', keep: (o, s, i) => !((s === 'paint' && i < 3) || (s === 'gloss' && i === 0)) }, {
      person: 'people_job_courier', at: [0, 0.80, -0.2], s: 0.95, drop: (o, m, i, b) => m === 'cloth' && b === 'hand.L' && [2, 3, 4, 5].includes(i),
      pose: { 'upperArm.L': [0.25, -0.75, 0.6], 'lowerArm.L': [0.1, -0.1, 1], 'upperArm.R': [-0.25, -0.75, 0.6], 'lowerArm.R': [-0.1, -0.1, 1], 'upperLeg.L': [0.3, -0.25, 1], 'lowerLeg.L': [0.0, -1, 0.1], 'upperLeg.R': [-0.3, -0.25, 1], 'lowerLeg.R': [0.0, -1, 0.1] },
    }],
  },

  // ---------- 路上雜物 ----------
  box_low: { kind: 'obstacle', from: [{ id: 'storage_carton_closed', s: [1.3, 1, 1.3] }], tris: 592, jump: true, note: ok + '單個矮紙箱（高 0.3）' },
  box_open: { kind: 'obstacle', from: [{ id: 'storage_carton_open', s: [1, 0.95, 1] }], tris: 1500, jump: true, note: ok + '打開的矮紙箱（高 0.33）' },
  box_stack: { kind: 'obstacle', from: [{ id: 'storage_carton_stack', s: 1.5 }], tris: 1600, jump: false, note: big + '一大堆紙箱（高 1.1、寬 1.5）' },
  box_tower: { kind: 'obstacle', from: [{ id: 'storage_carton_closed', s: [1.5, 1.45, 1.6] }, { id: 'storage_carton_closed', s: [1.35, 1.3, 1.5], ry: 9, t: [0.02, 0.435, 0] }, { id: 'storage_carton_closed', s: [1.2, 1.15, 1.35], ry: -12, t: [-0.03, 0.825, 0.01] }, { id: 'storage_carton_closed', s: [0.95, 0.9, 1.05], ry: 20, t: [0.03, 1.17, 0] }], tris: 1700, jump: false, note: big + '疊高的紙箱塔（高 1.4、寬 0.7）' },
  cone: { kind: 'obstacle', from: [{ id: 'st_traffic_cone' }], tris: 600, jump: false, note: big + '交通錐' },
  barricade: { kind: 'obstacle', from: [{ id: 'st_barricade' }], tris: 1500, jump: false, note: big + '紅白拒馬' },
  fence: { kind: 'obstacle', from: [{ id: 'st_fence_construction', s: 0.62 }], tris: 2800, jump: false, note: big + '施工圍籬（已縮小，寬 2.6）' },
  warning_light: { kind: 'obstacle', from: [{ id: 'st_warning_light', s: 0.8 }], tris: 1300, jump: false, note: big + '施工警示燈' },
  hydrant: { kind: 'obstacle', from: [{ id: 'st_hydrant' }], tris: 1500, jump: false, note: big + '消防栓' },
  transformer_box: { kind: 'obstacle', from: [{ id: 'st_transformer_box' }], tris: 2600, jump: false, note: big + '綠色變電箱' },
  sign_board: { kind: 'obstacle', from: [{ id: 'st_shop_sign_board' }], tris: 2600, wood: true, jump: false, note: big + '「今日特餐」立牌' },
  wet_floor: { kind: 'obstacle', from: [{ id: 'office_city_wet_floor', keep: (o, src) => src === 'plastic' || src === 'paint' }], tris: 1800, jump: false, note: big + '「小心地滑」立牌，適合放在積水旁邊（原本的水灘已拿掉）' },
  planter: { kind: 'obstacle', from: [{ id: 'st_planter', s: 0.75 }], tris: 2600, jump: false, note: big + '長型花盆' },
  trash_bags: { kind: 'obstacle', from: [{ id: 'people_school2_hygiene_f', keep: (o, s, i) => s === 'skin' && i === 10, s: 1.6, t: [-0.62, -0.37, 0.1] }, { id: 'people_school2_hygiene_f', keep: (o, s, i) => s === 'skin' && i === 10, s: 1.35, ry: 130, t: [0.52, -0.31, 0.35] }, { id: 'people_school2_hygiene_f', keep: (o, s, i) => s === 'skin' && i === 10, s: 1.2, ry: 250, t: [0.2, -0.28, -0.05] }], tris: 1500, jump: false, note: big + '三包垃圾袋' },
  trashcan: { kind: 'obstacle', from: [{ id: 'st_trashcan' }], tris: 2400, jump: false, note: big + '街道垃圾桶' },
  chair: { kind: 'obstacle', from: [{ id: 'night_market_gear_table', keep: o => within(o, [0.1, -0.01, 0.33], [0.75, 1.2, 0.95]) }], tris: 1200, jump: false, note: big + '佔車位的紅色塑膠椅' },
  parked_scooter: { kind: 'obstacle', from: [{ id: 've_scooter' }], tris: 4000, jump: false, note: big + '違停機車（綠）' },
  parked_scooter_b: { kind: 'obstacle', from: [{ id: 'bike_scooter_swap' }], tris: 4000, jump: false, note: big + '違停機車（白）' },
  parked_bike: { kind: 'obstacle', from: [{ id: 've_bicycle' }], tris: 3200, jump: false, note: big + '違停腳踏車' },

  // ---------- 街道物件 ----------
  ped_signal: { kind: 'prop', from: [{ id: 'st_ped_signal' }], tris: 1800, pivot: true, signal: pedSignal, note: '行人號誌。燈面朝 -Z。材質 light_red、light_green 可分別開關（emissiveIntensity 亮 1、暗 0，暗的時候 color 也調暗）。', meta: { offCenter: true, lights: ['light_red', 'light_green'] } },
  traffic_light: { kind: 'prop', from: [{ id: 'state_street_signal_new' }], tris: 2600, pivot: true, signal: carSignal, note: '車用紅綠燈（直立）。材質 light_red、light_yellow、light_green 可分別開關。', meta: { offCenter: true, lights: ['light_red', 'light_yellow', 'light_green'] } },
  street_lamp: { kind: 'prop', from: [{ id: 'state_street_lamp_new' }], tris: 1800, pivot: true, note: '路燈，燈臂伸向 -Z，原點在燈桿底部', meta: { offCenter: true } },
  bus_stop: { kind: 'prop', from: [{ id: 'st_bus_stop' }], tris: 1800, note: '公車站牌' },
  bus_shelter: { kind: 'prop', from: [{ id: 'st_bus_shelter' }], tris: 2600, clearGlass: true, wood: true, note: '候車亭（開口朝 -Z）' },
  bench: { kind: 'prop', from: [{ id: 'state_street_bench_new' }], tris: 2200, wood: true, note: '長椅（椅面朝 -Z）' },
  utility_pole: { kind: 'prop', from: [{ id: 'st_utility_pole' }], tris: 1800, note: '電線桿' },
  recycle_bins: { kind: 'prop', from: [{ id: 'st_recycle_bins' }], tris: 2600, note: '分類回收桶' },

  // ---------- 行道樹 ----------
  tree_round: { kind: 'tree', from: [{ id: 'tree_low_round' }], tris: 544, note: '圓形闊葉樹（面數很低，適合大量重複）' },
  tree_street: { kind: 'tree', from: [{ id: 'city_block_walk_tree', keep: (o, s) => (s === 'wood' || s === 'leaf') && o.max[1] > 2, s: 1.15 }], tris: 1100, note: '多團樹冠的行道樹（面數低，適合大量重複）' },
  tree_flower: { kind: 'tree', from: [{ id: 'tree_goldenrain' }], tris: 5500, err: 0.05, note: '台灣欒樹（開花），面數較高，零星點綴即可' },

  // ---------- 背景建築 ----------
  shop_breakfast: house('breakfast', ['balcony', 'window'], 'tank', '一樓騎樓早餐店的公寓'),
  shop_grocery: house('corner', ['window', 'window', 'balcony'], 'tank', '一樓騎樓雜貨店的公寓（左側也是開放的，適合放路口轉角）', [{ wall: [-2, 2, 0.4, 3.4, -1.95, [0.5, 0.43, 0.33]] }]),
  shop_repair: house('shutter', ['sign', 'window'], 'tank', '一樓騎樓水電行、二樓補習班'),
  apt_door: house('door', ['balcony', 'balcony', 'window'], 'tank', '一樓公寓大門'),
  shop_tiles: house('shophouse', ['shophouse'], 'shophouse', '花磚騎樓老店屋'),
  shop_brick: house('old', ['old'], 'old', '紅磚拱廊老街屋'),
  row_houses: { kind: 'building', from: [{ id: 'road_city_house_row' }], tris: 6000, cut: 0.3, note: '透天厝三連棟（8×8 公尺，含門前空地）；背面沒有面。' },
  office_tower: { kind: 'building', from: [{ id: 'road_city_shop_office' }], tris: 5500, cut: 0.3, note: '街角辦公樓（8×8 公尺，高 13 公尺），適合放在後排；背面沒有面。' },
};
