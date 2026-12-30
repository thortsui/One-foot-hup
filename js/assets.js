// 模型的唯一載入點。缺模型或下載失敗時用同樣大小的方塊代替，遊戲不會壞掉
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

export const models = {};
const COLOR = { obstacle: 0xc99a5b, car: 0x5b8fc9, building: 0xd9c9b0, tree: 0x5fa04a, prop: 0x8a939c, player: 0x3f7fd0, pedestrian: 0xa07fb0 };
const box = (size, kind) => { const g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshLambertMaterial({ color: COLOR[kind] || 0x999999 })); m.position.y = size[1] / 2; g.add(m); return g; };
/** 街景用便宜的材質，手機比較順 */
function cheap(m) { const n = new THREE.MeshLambertMaterial({ name: m.name, color: m.color, map: m.map, vertexColors: m.vertexColors, side: m.side, transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, emissive: m.emissive, emissiveMap: m.emissiveMap, emissiveIntensity: m.emissiveIntensity }); return n; }

export async function loadAll(progress = () => { }) {
  let list = {}; try { list = (await (await fetch('assets/models.json')).json()).models; } catch (e) { console.warn('讀不到模型清單，改用簡單形狀', e); }
  const L = new GLTFLoader(), names = Object.keys(list).filter(n => !SKIP.has(n)), all = names.reduce((s, n) => s + (list[n].bytes || 1), 0); let got = 0, i = 0; const seen = new Map();
  const work = async () => { while (i < names.length) { const n = names[i++], o = list[n]; let scene; try { scene = (await L.loadAsync('assets/' + o.file)).scene; } catch (e) { console.warn('模型載入失敗，改用方塊：' + n, e); scene = box(o.size, o.kind); }
    const skinned = o.kind === 'player' || o.kind === 'pedestrian' || o.kind === 'dog'; scene.traverse(m => { if (!m.isMesh) return; if (!skinned) { let k = seen.get(m.material.uuid); if (!k) seen.set(m.material.uuid, k = cheap(m.material)); m.material = k; } else { m.material.roughness = Math.max(.7, m.material.roughness ?? .8); m.material.metalness = 0; m.material.envMapIntensity = .5; m.frustumCulled = false; } }); scene.updateMatrixWorld(true);
    models[n] = { scene, ...o }; got += o.bytes || 1; progress(got / all); } };
  await Promise.all(Array.from({ length: 6 }, work)); return models;
}
const SKIP = new Set();
export const has = n => !!models[n];
export function person(name) { const m = models[name]; return m ? clone(m.scene) : box([.45, 1.65, .4], 'player'); }

/** 同一個模型一次畫很多個 */
export class Stamp {
  constructor(parent, name, max, { cast = false, receive = false, size = [1, 1, 1] } = {}) {
    const src = models[name] ? models[name].scene : box(size, 'prop'); this.max = max; this.n = 0; this.parts = []; this.name = name;
    src.traverse(m => { if (!m.isMesh) return; const I = new THREE.InstancedMesh(m.geometry, m.material, max); I.instanceMatrix.setUsage(THREE.DynamicDrawUsage); I.castShadow = cast; I.receiveShadow = receive; I.frustumCulled = false; I.count = 0; I.userData.local = m.matrixWorld.clone(); parent.add(I); this.parts.push(I); });
  }
  begin() { this.n = 0; }
  add(x, d, rot = 0, y = 0, sx = 1, sy = sx, sz = sx) { if (this.n >= this.max) return; E.set(0, -rot, 0); Q.setFromEuler(E); M.compose(P.set(x, y, -d), Q, Z.set(sx, sy, sz)); for (const I of this.parts) I.setMatrixAt(this.n, T.multiplyMatrices(M, I.userData.local)); this.n++; }
  end() { for (const I of this.parts) { I.count = this.n; I.visible = this.n > 0; I.instanceMatrix.needsUpdate = true; } }
}
const M = new THREE.Matrix4(), T = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), Z = new THREE.Vector3();
