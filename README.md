# 單腳跳過街

## 🎮 立即遊玩

### 👉 **[https://thortsui.github.io/One-foot-hup/](https://thortsui.github.io/One-foot-hup/)** 👈

用手機瀏覽器打開連結，直向拿著就能玩；電腦也可以。

**加入主畫面**（像 App 一樣開）
- iPhone：用 Safari 打開連結 → 按「分享」→「加入主畫面」。
- Android：用 Chrome 打開連結 → 右上角選單 →「加到主畫面」或「安裝應用程式」。

![人行道](docs/images/02-sidewalk.jpg)

## 怎麼玩
雨剛停的白天，用一隻腳在大馬路旁的人行道上往前跳 150 公尺。地圖全長 400 公尺，每局隨機挑起點，箱子、積水、路人和車子也都不一樣。

| 動作 | 手機 | 電腦 |
|---|---|---|
| 方向（沒推就往前） | 左下搖桿 | WASD 或方向鍵 |
| 跳（按越久跳越遠、越高） | 右下「跳」 | 空白鍵 |

- 站著不動會慢慢往左歪，3 秒就倒；跳一下、落地就回正。蓄力時也會歪。
- 小箱子蓄力夠久可以跳過去，疊高的箱子和其他東西只能繞。
- 亮亮的藍色積水踩到會滑倒，從上面跳過去就沒事。
- 撞到路人會跌倒。過馬路要等綠燈，也要小心偶爾右轉的車。
- **單人**：跌倒就重來，會記住最佳時間和最遠距離。
- **多人**（最多 6 人）：碰到別人，兩個人都倒；跌倒 5 秒後起來。被車撞會飛回馬路前。第一名到達後再等 30 秒，沒到的人看跳了多遠排名。

## 和朋友連線
按「和朋友連線」→ 輸入暱稱 →「開房間」，朋友掃 QR Code 或輸入 6 位數房號。
- 開房的人的手機就是伺服器，請不要切到別的 App；離開 60 秒內回來會繼續，超過房間就結束。
- 連不上時，請連同一個 Wi-Fi，或都改用另一種網路。學校、公司、飯店的 Wi-Fi 常會擋住連線（沒有中繼伺服器，這種情況沒辦法連）。
- 房號靠 PeerJS 公共服務配對，它看得到 IP 和房號，看不到遊戲內容。暱稱只在一起玩的人之間傳。

## 在自己電腦上開
需要 Node.js。在專案資料夾執行：
```
node tools/serve.mjs
```
打開 http://localhost:8347/One-foot-hup/ 。要讓同一個 Wi-Fi 的手機連進來，加上 `--lan`。

## 檔案
| 位置 | 內容 |
|---|---|
| `js/config.js` | 所有可調整的數值 |
| `js/track.js`、`js/rules.js` | 賽道、車流、行人；跳躍、平衡、碰撞、名次（不依賴畫面） |
| `js/session.js`、`js/party.js`、`js/net.js` | 單人、多人同步、連線底層 |
| `js/assets.js`、`js/rig.js`、`js/scene.js` | 模型載入、骨架動作、街景 |
| `js/main.js`、`js/ui.js`、`js/lobby.js`、`js/input.js`、`js/audio.js` | 流程、介面、多人畫面、操作、音效 |
| `vendor/` | Three.js 0.180.0、PeerJS 1.5.5（都是 MIT 授權，授權文字在各資料夾） |
| `assets/`、`docs/模型來源.md` | 模型和來源 |
| `icons/`、`tools/icons.mjs` | 主畫面圖示和產生圖示的腳本 |

## 測試
```
node --test tests/rules.test.mjs     規則、300 個種子的賽道條件
node --test tests/net.test.mjs       多人同步（假網路：延遲、掉封包）
node --test tests/finish.test.mjs    模擬玩家確認走得完（FROM、COUNT 選種子）
node tests/play.mjs all              手機尺寸，用觸控事件玩：失敗、重來、勝利
node tests/multi.mjs fake            三人完整流程，假網路
node tests/multi.mjs real            三人完整流程，真的 PeerJS
node tests/shots.mjs <資料夾>         拍過馬路、車禍、滑倒、撞路人等畫面
```
設定環境變數 `SITE=<網址>` 可以改測線上版。
後四個需要電腦有 Chrome 和全域安裝的 `playwright`。

## 修改紀錄（由 Claude 協助修改）
- **2026-12-29**：第一版。單人和多人都能玩；400 公尺街景、每局隨機起點跳 150 公尺；箱子、積水、路人、紅綠燈和車流；主畫面圖示。在本機用和 GitHub Pages 相同的子路徑確認所有檔案載得到；上線後確認上面的遊玩連結能開，並在線上跑過單人和真的 PeerJS 三人流程（同一台電腦）；真手機還沒測。
