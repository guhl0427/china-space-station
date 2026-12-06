# 天宫空间站五项优先级修复计划

## Summary

本项目（Three.js 天宫空间站科普演示）已具备完整的三舱构型、轨道解算、后处理与 HUD，但存在五类直接影响可信度与可用性的问题：

1. **尺寸口径自相矛盾**：档案卡写“1 单位 = 1 米”，神舟/天舟模型实际长度与卡片不符，核心舱太阳翼模型 12.05 m 与卡片 12.6 m 不符。
2. **交互状态机有硬伤**：对接中改变窗口尺寸会瞬移镜头、对接无法取消、空闲 2 分钟会打断阅读、`dispose` 不完整。
3. **地球尺度与朝向不诚实**：地球半径 6000、站高 980，与 1:1 宣称冲突；星下点、地球朝向、太阳方向是三套互不相干的模型。
4. **性能无分级**：DPR 2 + HalfFloat + 4×MSAA + Bloom 在移动端压力大，无静态合批、无自适应分辨率、无 context lost 处理。
5. **无障碍与测试缺失**：不可见但可聚焦的控件、`aria-live` 每帧刷屏、无键盘 3D 控制、无焦点管理、零自动化测试。

本计划按上述顺序逐项实施，每项通过 `npm run build`（及第 5 项引入的 `npm run test`）后单独提交一次 git commit，不 push。

---

## Current State Analysis

### 尺寸与文案

| 项目         | 公开规格   | 当前模型实际                         | 位置                                                                                                  |
| ------------ | ---------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| 神舟总长     | 9.0 m      | ≈ 8.0 m（发动机到 7.99）             | [Shenzhou.ts](file:///d:/guhl/vibe-design/trae/china-space-station/src/station/Shenzhou.ts)           |
| 神舟最大直径 | 2.8 m      | ≈ 2.6 m（服务舱半径 1.25）           | 同上                                                                                                  |
| 天舟总长     | 10.6 m     | ≈ 9.4 m（发动机到 9.42）             | [Tianzhou.ts](file:///d:/guhl/vibe-design/trae/china-space-station/src/station/Tianzhou.ts)           |
| 天舟最大直径 | 3.35 m     | 3.7 m（货舱半径 1.85）               | 同上                                                                                                  |
| 核心舱太阳翼 | 2 × 12.6 m | `createLargeWing(12.05, 5.4)`        | [Station.ts](file:///d:/guhl/vibe-design/trae/china-space-station/src/station/Station.ts#L421-L442)   |
| 太阳翼驱动   | “双自由度” | `update()` 只改 `rotation.y`（单轴） | [Station.ts](file:///d:/guhl/vibe-design/trae/china-space-station/src/station/Station.ts#L1056-L1087) |

档案卡与导览文案中的“双自由度”出现在 [Station.ts](file:///d:/guhl/vibe-design/trae/china-space-station/src/station/Station.ts) 第 565、1002、1004、1005、1012 行及 [StationExperience.ts](file:///d:/guhl/vibe-design/trae/china-space-station/src/app/StationExperience.ts#L127-L132)。

### 生命周期与状态机

- [StationExperience.ts](file:///d:/guhl/vibe-design/trae/china-space-station/src/app/StationExperience.ts#L417-L437) `handleResize` 在 FOV 变化且非 tween 时无条件把相机重置到全景；对接期间 `updateDirector` 每帧把相机钉在飞船上，两者冲突导致瞬移。
- 对接只有 `#mission-toggle`（暂停）与 `#mission-speed`（倍速），没有取消入口；`startDocking` 期间 `dock`/`tour` 按钮仍可点击，`toggleTour` 内部虽 return，但按钮反馈误导。
- `updateIdleRestore` 只判断 `docking/tour/tween`，不判断纸卡是否打开，2 分钟后 `dismissCard()` 会打断阅读；`lastInteraction` 只由 canvas 的 pointerdown/wheel 与全局 pointerdown 刷新，键盘操作不算交互。
- `dispose()` 仅处理 renderer/controls/timer；`Hud` 的两个 `setInterval`、window keydown/resize 监听、`PostPipeline` 的 render target、`SpaceEnvironment` 的贴图/材质/几何、`Station` 的全部几何材质均未释放。
- [main.ts](file:///d:/guhl/vibe-design/trae/china-space-station/src/main.ts#L20) 的 `pagehide` 无条件 dispose，破坏 bfcache 恢复。

### 地球与坐标

- [Environment.ts](file:///d:/guhl/vibe-design/trae/china-space-station/src/scene/Environment.ts#L4-L5)：`EARTH_RADIUS = 6000`、`EARTH_CENTER = (0, -6980, -300)`，站体离地 980 单位，即地球约 1/1000 缩放。
- 地球朝向硬编码 `earthPivot.rotation.z = -Math.PI/3`、`earthSpinner.rotation.y = 1.396`，`update()` 用 `1.396 + groundRotation` 转动，与 `OrbitSimulation.updateSubPoint()` 的星下点无关。
- [index.html](file:///d:/guhl/vibe-design/trae/china-space-station/index.html#L181) 与 `dossier` 明确写“按 1 场景单位 = 1 米等比绘制”；顶栏写 “LIVE TELEMETRY”。
- `docs/code-wiki/06-running.md` 写“×60 约 1.5 s 一圈轨道”，按 92.6 min 周期实际应为 92.6 s。

### 性能

- [PostPipeline.ts](file:///d:/guhl/vibe-design/trae/china-space-station/src/scene/PostPipeline.ts) 固定 `HalfFloatType + samples: 4 + UnrealBloomPass`，无 `dispose()`。
- `renderer.setPixelRatio(Math.min(devicePixelRatio, 2))`，无 FPS 回退。
- 站体由大量独立 `Mesh` 组成（每个 `cylinderX/ringX/roundedBox/strut` 都是单独 draw call），无合批。
- 无 `webglcontextlost/restored` 处理，上下文丢失后画面永久冻结。
- [Hud.ts](file:///d:/guhl/vibe-design/trae/china-space-station/src/ui/Hud.ts#L447-L602) `updateLabels` 每帧执行 `document.querySelector('.masthead')`、`.telemetry` 与多次 `getBoundingClientRect()`，且标注关闭时仍全量计算。

### 无障碍

- [Hud.ts](file:///d:/guhl/vibe-design/trae/china-space-station/src/ui/Hud.ts#L100-L177) 的 window 监听为匿名函数，无法移除；`setInterval` 无清理。
- `.labels.is-off` 与 `.app-is-focused .label:not(.is-active)` 只改 `opacity/pointer-events`，按钮仍可 Tab 聚焦（[main.css](file:///d:/guhl/vibe-design/trae/china-space-station/src/styles/main.css#L482-L496)）。
- `#module-card` 无 `role=dialog`、无焦点转移/陷阱/Escape、关闭后不恢复焦点。
- `#mission` 整体 `aria-live=polite`，`updateMission` 每帧改距离，读屏会被刷屏；隐藏后按钮仍可聚焦。
- 索引按钮使用 `role=listitem` 覆盖了原生 button 语义。
- 触控目标偏小：`.label` 高约 20 px、`.mission__btn` 约 22 px。

---

## Proposed Changes

### 优先级 1：统一飞船/翼展尺寸口径

**目标**：模型主结构与档案卡、README 完全一致，规格数字只有一个来源。

#### 新增 `src/station/dimensions.ts`

导出唯一尺寸源：

```ts
export const CORE_LENGTH = 16.6;
export const LAB_LENGTH = 17.9;
export const CORE_WING_LENGTH = 12.6;
export const LAB_WING_LENGTH = 27;
export const LAB_WING_SPAN = 55.4;

export const SHENZHOU = {
  LENGTH: 9.0,
  MAX_DIAMETER: 2.8,
  ORBITAL: { start: 0.15, length: 2.6, radius: 1.125 },
  CAPSULE: { start: 2.75, length: 2.5, maxRadius: 1.3 },
  SERVICE: { start: 5.25, length: 3.0, radius: 1.4 },
  AFT_CAP: { start: 8.3, length: 0.35 },
  ENGINE: { start: 8.58, length: 0.42 },
} as const;

export const TIANZHOU = {
  LENGTH: 10.6,
  MAX_DIAMETER: 3.35,
  CARGO: { start: 0.5, length: 5.2, radius: 1.675 },
  SERVICE: { start: 5.7, length: 4.1, radius: 1.675 },
  AFT_CAP: { start: 9.8, length: 0.36 },
  ENGINE: { start: 10.1, length: 0.5 },
} as const;
```

#### `src/station/Shenzhou.ts`

- 轨道舱改为 `cylinderX(1.125, 1.125, 2.6)`，`position.x = 1.45`。
- 返回舱 `createCapsule`：profile 纵向拉伸到 `length = 2.5`（末点 2.42 → 2.5，其余点按 `2.5/2.42` 缩放），`capsule.position.x = 2.75`；热盾 local x 同步按比例移到 `≈2.05`。
- 服务舱改为 `cylinderX(1.4, 1.4, 3.0)`，`position.x = 6.75`。
- 尾帽 `cylinderX(0.95, 1.39, 0.35)`，`position.x = 8.475`；发动机 `position.x = 8.79`（外沿到 9.0）。
- 所有装饰件（环、金带、舷窗、铭牌、旗、天线、设备盒、太阳翼）按所属舱段的 `start/length` 平移；半径相关件按新半径 +0.03 贴合表面。
- 太阳翼 `SolarWing(1.75, 3.9)` 位置 `x = 6.6`、`side * 1.35`。

#### `src/station/Tianzhou.ts`

- 货舱改为 `cylinderX(1.675, 1.675, 5.2)`，`position.x = 3.1`。
- 服务舱改为 `cylinderX(1.675, 1.675, 4.1)`，`position.x = 7.75`。
- 尾帽 `cylinderX(1.2, 1.66, 0.36)`，`position.x = 9.98`；发动机 `position.x = 10.35`（外沿到 10.6）。
- 金带、货舱环、铭牌、旗、天线、抓具、推进器、太阳翼按所属舱段平移；半径相关件贴合 1.675。
- 太阳翼 `SolarWing(2.35, 5.3)` 位置 `x = 7.7`、`side * 1.6` 不变。

#### `src/station/Station.ts`

- 核心舱太阳翼调用改为 `createLargeWing(CORE_WING_LENGTH, 5.4, materials, 1)`；注释与 421 行的“12m 级、28.4m”改为“12.6 m 级、25.2 m 双翼跨度”。
- 规格卡改为引用常量：
  - 核心舱 `太阳翼` → `` `2 × ${CORE_WING_LENGTH} m` ``；
  - 神舟 `飞船长度/最大直径` → `SHENZHOU.LENGTH/MAX_DIAMETER`；
  - 天舟同理；
  - 实验舱 `单翼长度/双翼跨度` → `LAB_WING_LENGTH/LAB_WING_SPAN`。
- “双自由度”文案统一改为“真实机构为双自由度，本模型演示单轴对日”：
  - 第 565 行注释、1002/1004/1005 行的 `why`；
  - 第 1012 行 `驱动方式` → `双自由度（演示单轴）`；
  - [StationExperience.ts](file:///d:/guhl/vibe-design/trae/china-space-station/src/app/StationExperience.ts#L130) 导览文案改为“真实机构采用双自由度驱动；本模型演示单轴对日”。

#### 为什么

模型的“主结构尺寸”是科普可信度的底线。装饰件允许艺术化，但总长、最大直径、翼展必须可被用户用屏幕上的尺度条核对。

---

### 优先级 2：修复对接/缩放/空闲/销毁生命周期

**目标**：窗口尺寸变化不再打断任何镜头状态；对接可随时取消；阅读不会被打断；卸载不泄漏。

#### `src/app/StationExperience.ts`

1. **resize 不再重置镜头**

   ```ts
   const busy =
     this.docking !== undefined ||
     this.tour !== undefined ||
     this.tween.active ||
     this.hud.isOverlayOpen;
   if (fovChanged && this.introPlayed && !busy) {
     /* 原有重置逻辑 */
   }
   ```

   对接中只更新投影矩阵与后处理尺寸，由 `updateDirector` 继续跟拍。

2. **取消对接**
   - 新增 `cancelDocking()`：`station.setShipSeparation(vehicle, 0)`、`this.docking = undefined`、`hud.endMission()`、`controls.zoomToCursor = true`、`focusOverview(1.5)`。
   - `HudCallbacks` 增加 `onMissionCancel`，绑定到新按钮 `#mission-cancel`。
   - `startDocking` 时通过 `hud.setMissionOverlay(true)` 给 `[data-action="dock"]`、`[data-action="tour"]`、`[data-action="reset"]` 设置 `disabled`，结束时恢复。
   - 对接中隐藏/禁用 `#index-list` 与 `#labels` 的交互（`inert`）。

3. **空闲回全景不打断阅读**

   ```ts
   if (!this.loaded || this.docking || this.tour || this.tween.active) return;
   if (this.hud.isOverlayOpen) {
     this.lastInteraction = performance.now();
     return;
   }
   ```

   `isOverlayOpen` = 纸卡打开或 `#dossier` 打开。

4. **交互监听补全**
   - `document.addEventListener('keydown', this.handleInteraction)`（不阻止默认行为）。
   - 现有的全局 `pointerdown` 保留；canvas `wheel` 保留。

5. **销毁补全**

   ```ts
   dispose(): void {
     ...
     document.removeEventListener('keydown', this.handleInteraction);
     this.hud.dispose();
     this.post?.dispose();
     this.environment?.dispose();
     this.station?.dispose();
     this.renderer.dispose();
   }
   ```

6. **context lost 挂起**：见优先级 4。

#### `src/ui/Hud.ts`

- 增加 `get isOverlayOpen(): boolean`（`this.activeId !== undefined || this.dossier.classList.contains('is-open')`）。
- 把构造器里的匿名 `keydown` 改为字段方法并保存引用；`satelliteTimer`、`utcTimer` 保存 id。
- 新增 `dispose()`：`clearInterval` × 2、`window.removeEventListener('keydown'/'resize')`。
- 新增 `#mission-cancel` 的点击绑定与 `setMissionOverlay(active)`：对操作按钮设 `disabled`，对 `#labels`/`#index-list` 设 `inert`。
- `endMission()` 中 `mission.inert = true`。

#### `src/scene/PostPipeline.ts` / `src/scene/Environment.ts` / `src/station/Station.ts`

- `PostPipeline.dispose()`：保存 `renderTarget`、`bloom`、`finalPass`、`outputPass` 引用，依次 `dispose()`，再 `composer.dispose()`。
- `SpaceEnvironment.dispose()`：遍历自己创建的 `earthPivot`、`atmosphere`、星层、太阳 sprite、光照，释放 geometry/material/texture（贴图在构造时记录到数组）。
- `Station.dispose()`：`root.traverse` 释放 `geometry` 与 `material`（材质数组去重），清空 `animatedWings`。

#### `index.html` / `main.ts`

- `#mission-controls` 增加 `<button id="mission-cancel" class="mission__btn" type="button">取消</button>`。
- `main.ts`：
  ```ts
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) experience.dispose();
  });
  ```

#### 为什么

这四项是“能不能用”的问题：转屏、取消、阅读、离开页面，都是普通用户必然触发的路径。

---

### 优先级 3：地球尺度诚实化 + 星下点统一朝向

**目标**：不再暗示地球 1:1；地球朝向由星下点唯一决定；遥测明确标注“仿真”。

#### 决策

**不把地球做成真实比例**。真实 1:1 地球（半径 6 371 000 m）会让 55 m 站体在画面中消失，直接摧毁构图与科普价值。改为：

- 站体保持 1:1；
- 地球约 1/1000 构图缩放；
- 所有对外文案明确披露。

#### `src/scene/Environment.ts`

1. 删除 `earthSpinner` 与硬编码 `rotation.z = -Math.PI/3`、`rotation.y = 1.396`。
2. `update` 签名改为：
   ```ts
   update(elapsed: number, sunDirection: THREE.Vector3, sunlight: number,
          subpoint: { latitude: number; longitude: number }): void
   ```
3. 星下点对齐：
   ```ts
   const lat = THREE.MathUtils.degToRad(subpoint.latitude);
   const lon = THREE.MathUtils.degToRad(subpoint.longitude);
   // three SphereGeometry 等距柱状贴图：lat/lon → 本地单位向量
   const local = new THREE.Vector3(
     Math.cos(lat) * Math.cos(lon),
     Math.sin(lat),
     -Math.cos(lat) * Math.sin(lon),
   );
   const toStation = new THREE.Vector3().copy(EARTH_CENTER).negate().normalize();
   this.earthPivot.quaternion.setFromUnitVectors(local, toStation);
   ```
4. 删除 `groundRotation` 参数与 `earthSpinner` 相关逻辑；云层漂移继续用 `uTime`。
5. 新增 `readonly scaleDisclosure = '地球按约 1/1000 构图缩放，仅站体为 1:1'`（供 HUD/文档引用，避免多份文案）。

#### `src/orbit/OrbitSimulation.ts`

- 删除已无消费者的 `groundRotation` getter 与 `groundAngle` 字段（`advance` 里对应累加一并删除）。

#### `src/app/StationExperience.ts`

```ts
this.environment?.update(this.elapsed, this.orbit.sunScene, this.orbit.sunRadiance, {
  latitude: this.orbit.telemetry.latitude,
  longitude: this.orbit.telemetry.longitude,
});
```

#### `index.html` / HUD 文案

- `.telemetry__en`：`LIVE TELEMETRY` → `SIMULATED TELEMETRY`。
- `.telemetry__head` 第一行改为“在轨状态 · 仿真”，并在 `telemetry__foot` 增加 `<span class="telemetry__disclaimer">非实时测控数据</span>`。
- `dossier__lead` 改为：“站体按 1 场景单位 = 1 米等比搭建；地球为保留构图按约 1/1000 缩放，不参与尺寸比较。”
- `尺寸口径` 第 217 行补一句“神舟、天舟按公开总长与最大直径校准”。

#### `README.md` / `docs/code-wiki/04-api-scene.md` / `06-running.md`

- README 的“双自由度对日驱动”改为“双自由度机构，模型演示单轴对日”。
- `04-api-scene.md` 与 `index.html` 口径统一为“站体 1:1、地球构图缩放”。
- `06-running.md` 改为“×60 约 1.5 分钟一圈、×600 约 9 秒一圈”。

#### 为什么

用户能接受“为了构图缩放地球”，但不能接受“嘴上说 1:1、模型里差 1000 倍”。星下点对齐则让右上角的经纬度读数与画面里的地表位置不再各说各话。

---

### 优先级 4：性能分级 + 静态合批 + context 恢复

**目标**：移动端可运行；桌面端 draw call 明显下降；上下文丢失可恢复。

#### 新增 `src/scene/RenderQuality.ts`

```ts
export type QualityTier = 'high' | 'medium' | 'low';

export interface QualitySettings {
  tier: QualityTier;
  pixelRatio: number; // 已含 DPR 上限
  samples: number; // 0 表示关闭 MSAA
  bloom: boolean;
  shadowMapSize: number;
}

export function detectQuality(): QualitySettings;
```

判定规则（顺序执行，命中即停）：

| 条件                                                                                             | tier   |
| ------------------------------------------------------------------------------------------------ | ------ |
| `navigator.deviceMemory <= 4` 或 `hardwareConcurrency <= 4` 或 `matchMedia('(pointer: coarse)')` | low    |
| `navigator.deviceMemory <= 8` 或 `hardwareConcurrency <= 8`                                      | medium |
| 其它                                                                                             | high   |

参数：

| tier   | pixelRatio      | samples | bloom | shadowMapSize |
| ------ | --------------- | ------- | ----- | ------------- |
| high   | `min(dpr, 2)`   | 4       | true  | 2048          |
| medium | `min(dpr, 1.5)` | 2       | true  | 1024          |
| low    | `min(dpr, 1)`   | 0       | false | 512           |

#### `src/scene/PostPipeline.ts`

- 构造器改为 `(renderer, scene, camera, width, height, settings: Pick<QualitySettings,'samples'|'bloom'>)`。
- `samples === 0` 时不传 `samples`；`bloom === false` 时跳过 `UnrealBloomPass`。
- 保存 `bloom` 引用并实现 `dispose()`。

#### `src/app/StationExperience.ts`

- 构造时 `this.quality = detectQuality()`，用它设置 `renderer.setPixelRatio`、`renderer.shadowMap` 尺寸（传给 Environment）。
- `SpaceEnvironment` 构造器新增 `shadowMapSize` 参数。
- 新增自适应分辨率：
  - 用 1 s 窗口统计 FPS（`frameCount / elapsed`）；
  - 连续 2 个窗口 FPS < 45 时，`renderScale = max(0.6, renderScale - 0.15)` 并调用 `applyViewportSize()`；
  - 最多降 2 档；不向上升，避免抖动。
- `handleResize` 统一走 `applyViewportSize()`（`renderer.setSize` + `post.setSize(width, height, quality.pixelRatio * renderScale)`）。
- context lost/restored：
  ```ts
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    cancelAnimationFrame(this.animationFrame);
    this.hud.showContextLost();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    this.post?.dispose();
    this.post = new PostPipeline(..., this.quality);
    this.applyViewportSize();
    this.hud.hideContextLost();
    this.animationFrame = requestAnimationFrame(this.animate);
  });
  ```

#### 新增 `src/station/batchStatic.ts`

```ts
export function batchStaticMeshes(root: THREE.Object3D, keep: THREE.Object3D[]): number;
```

规则：

- 先 `root.updateMatrixWorld(true)`。
- 跳过：`keep` 中对象及其后代、`material` 为数组、任一材质 `transparent`、`geometry.index === null`、顶点属性签名不一致（`position/normal/uv` 的 itemSize）、`castShadow/receiveShadow` 不同。
- 按 `material.uuid + 属性签名 + castShadow + receiveShadow` 分组，组内 ≥ 2 个 Mesh 才合并。
- 用 `BufferGeometryUtils.mergeGeometries(geometries, false)`；每个 geometry `clone().applyMatrix4(mesh.matrixWorld)` 后转到 `root` 局部。
- 合并后新建 `THREE.Mesh` 加入 `root`，删除原 Mesh 并 `dispose()` 原 geometry。
- 返回合并前后的 Mesh 数量差，供控制台核对。

#### `src/station/Station.ts`

在构造器完成 `shenzhou`/`tianzhou` 添加后、`hotspots` 定义前：

```ts
const keep = [...this.animatedWings.map((w) => w.object), this.arm, this.shenzhou, this.tianzhou];
batchStaticMeshes(this.root, keep);
```

`keep` 必须包含：所有柔性太阳翼（旋转）、机械臂（动画）、两艘飞船（对接平移）。翼面内部的静态梁也在 `keep` 祖先下，自动跳过。

#### `src/ui/Hud.ts`

- 新增 `showContextLost()/hideContextLost()`：复用 `#error` 容器，文案改为“渲染上下文已丢失，正在恢复…”，不显示 WebGL2 建议。
- `updateLabels` 开头增加 `if (!this.labelsVisible) return;`；`.masthead`/`.telemetry` 在 `bindStation` 时缓存。
- 标注按钮的可见性切换同步 `tabIndex`（见优先级 5）。

#### 为什么

合批与分级是移动端的底线；context lost 在 Android 后台切换、GPU 驱动重置时必然发生，不处理就是“白屏且不自愈”。

---

### 优先级 5：无障碍焦点/键盘 + 轨道数学与尺寸单测

**目标**：键盘可完成核心操作；读屏不被刷屏；关键数学有自动化保护。

#### 键盘 3D 控制（`src/app/StationExperience.ts`）

- `canvas` 设置 `tabindex="0"`（写在 `index.html`）。
- canvas `keydown`：
  - `ArrowLeft/ArrowRight`：绕目标水平旋转 ±5°；
  - `ArrowUp/ArrowDown`：俯仰 ±4°（`phi` 限制在 `0.12..π-0.12`）；
  - `+`/`=`/`-`：距离 ×0.9 / ÷0.9（限制 `16..210`）；
  - `0`：`focusOverview(1.2)`。
- 用 `Spherical` 从 `camera.position - controls.target` 计算并回写；对接/补间期间忽略。
- 处理完调用 `event.preventDefault()` 并刷新 `lastInteraction`。

#### 纸卡对话框语义（`index.html` + `src/ui/Hud.ts` + `main.css`）

- `#module-card`：`role="dialog"`、`aria-modal="false"`、`aria-labelledby="card-title"`、`tabindex="-1"`；关闭时 `inert`。
- `select()`：记录 `this.previousFocus = document.activeElement`，设置 `card.inert = false` 后 `#module-close.focus()`。
- `clearSelection()`：`card.inert = true`，`previousFocus?.focus()`（若仍可聚焦）。
- card `keydown`：`Escape` 关闭；`Tab` 在卡内循环（当前只有关闭按钮，直接 `preventDefault`）。
- `.labels.is-off` 时 `labelsLayer.inert = true`；`bindStation` 后设置。
- 聚焦态下非当前标注 `tabIndex = -1`，`clearSelection` 恢复 0；`updateLabels` 隐藏标注时同步 `tabIndex = -1`。

#### 任务面板与索引

- 移除 `#mission` 的 `aria-live`，新增视觉隐藏的 `<p id="mission-live" class="sr-only" aria-live="polite"></p>`；`updateMission` 仅在 `stageIndex` 变化时写入 `stage + desc`。
- `#mission` 关闭时 `inert = true`。
- 索引按钮移除 `role="listitem"`（父容器已有 `role="list"`，button 保留原生语义）。
- canvas 的 `aria-label` 补充键盘提示：“可拖拽旋转、滚轮缩放，聚焦后可用方向键旋转、加减号缩放”。

#### 触控目标与 reduced-motion

- `main.css`：
  - `.label { min-height: 24px; }`
  - `.mission__btn { min-height: 24px; min-width: 32px; }`
  - `.index__item { min-height: 24px; }`
- `StationExperience` 用 `matchMedia('(prefers-reduced-motion: reduce)')` 的 `change` 监听更新 `reducedMotion`，并同步 `hud.setAutoRotate(false)`。

#### `index.html` `noscript`

```html
<noscript>
  <div class="noscript">
    本页需要 JavaScript 与 WebGL 2
    才能显示三维空间站。中国空间站由天和核心舱、问天实验舱、梦天实验舱构成三舱 T 字构型，额定乘组 3
    人，轨道高度约 389 km，倾角 41.5°。
  </div>
</noscript>
```

#### 引入 Vitest

- `package.json`：
  - `devDependencies` 增加 `vitest`（`^3`，与 Vite 8 兼容）；
  - `scripts` 增加 `"test": "vitest run"`。
- 新增 `src/station/dimensions.test.ts`：
  - `SHENZHOU.ENGINE.start + ENGINE.length === LENGTH`；
  - `SHENZHOU.SERVICE.radius * 2 === MAX_DIAMETER`；
  - `TIANZHOU.ENGINE.start + ENGINE.length === LENGTH`；
  - `TIANZHOU.CARGO.radius * 2 === MAX_DIAMETER`；
  - 三段舱体首尾相接（`ORBITAL.start+length === CAPSULE.start` 等）。
- 新增 `src/orbit/OrbitSimulation.test.ts`：
  - 初始 `telemetry.altitude` 在 `389.2 ± 1`；
  - `velocity` 在 `7.5..7.8`；
  - `period` 在 `90..95`；
  - `latitude` 绝对值 `≤ 41.6`；
  - `longitude` 在 `-180..180`；
  - `sunlight` 在 `0..1`；
  - `sunDirectionAt(Date.now(), v)` 返回单位向量；
  - `advance(period*60/2, 1)` 后 `phase` 与初始相差约 0.5（容差 0.02）。

#### 为什么

键盘与焦点是 WCAG 的最低门槛；轨道数学一旦被“优化”坏，页面看起来仍然正常，只有测试能发现。

---

## Assumptions & Decisions

1. **地球不做真实比例**，只做“诚实披露 + 星下点对齐”。真实比例会让构图失效，不符合科普目标。
2. **双自由度不新增动画**，只修正文案为“真实机构双自由度 / 模型演示单轴”。新增 beta 轴动画会扩大状态机与碰撞风险，收益低。
3. **合批只处理静态舱体**，飞船、机械臂、柔性翼保持独立，避免动画与批处理互相污染。
4. **自适应分辨率只降不升**，最多降 2 档（1.0 → 0.85 → 0.7），避免在阈值附近抖动。
5. **context lost 通过重建后处理管线恢复**，不重建整个场景；three.js 会在 restore 后自动重传纹理与着色器。
6. **Vitest 只做纯数学与常量测试**，不引入 jsdom / 浏览器测试，保持依赖最小。
7. **不新增 LICENSE / CI**：不在本次五项优先级范围内，避免范围膨胀。

---

## Verification

每完成一个优先级，依次执行：

```powershell
npm run build
npm run lint
npm run test   # 优先级 5 之后可用
```

浏览器手测（`npm run dev`）：

| 优先级 | 检查项                                                                                                                                 |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| 1      | 打开神舟/天舟档案卡，读数与模型比例条一致；核心舱太阳翼与“2 × 12.6 m”一致；导览“太阳翼”文案无“双自由度驱动”歧义                        |
| 2      | 对接中拖动窗口宽度，镜头持续跟拍不瞬移；点“取消”后飞船回位、任务面板关闭；打开纸卡静置 > 2 分钟不被切回全景；刷新/离开页面无控制台报错 |
| 3      | 地球表面在站体正下方的位置随星下点经纬度变化；`SIMULATED TELEMETRY` 与“非实时”可见；档案卡尺度说明明确区分站体与地球                   |
| 4      | 控制台打印合批前后 Mesh 数（目标下降 ≥ 40%）；移动端模拟下无 Bloom、DPR ≤ 1；`WEBGL_lose_context` 扩展模拟丢失后能恢复                 |
| 5      | 仅用 Tab/方向键/+/-/0 可完成旋转、缩放、重置；Escape 关闭纸卡并回到触发按钮；NVDA/读屏在对接时只播报阶段变化；`npm run test` 全绿      |

每项验证通过后提交：

| 顺序 | Commit message                                                                            |
| ---- | ----------------------------------------------------------------------------------------- |
| 1    | `fix(station): align Shenzhou/Tianzhou dimensions with published specs`                   |
| 2    | `fix(experience): stabilize docking, resize, idle and disposal lifecycle`                 |
| 3    | `fix(environment): tie Earth orientation to orbital subpoint and clarify simulated scale` |
| 4    | `perf: add quality tiers, static batching and WebGL context recovery`                     |
| 5    | `a11y: add keyboard/focus/live-region support and orbit math tests`                       |

只 `git add` 本优先级涉及的文件；不 push。

---

## Risks

- **地球朝向映射**：`SphereGeometry` 的 UV 与经纬度映射若符号写反，星下点会跑到地球背面。验证方式：把 `latitude/longitude` 临时打印到 HUD，与画面中地球正对站体的陆块对照；若反向，翻转 `local.z` 符号。
- **合批破坏阴影/贴花**：透明材质与多材质 `BoxGeometry` 已被排除；若出现标注牌发黑，将 `userData.keepSeparate = true` 加到该 Mesh 并重跑。
- **合批后拾取/热点**：热点使用世界坐标而非 raycast，不受影响；但机械臂若被误合并会静止，`keep` 列表必须包含 `this.arm`。
- **键盘与 OrbitControls 冲突**：canvas 获得焦点后方向键才生效，且处理时 `preventDefault()`，不会触发页面滚动。
- **取消对接的中间态**：取消时立即把 separation 归零，飞船会“跳回”端口；可接受（演示语义），但需在 `hud.endMission()` 前完成，避免面板显示 120 m。
- **测速构建**：Vitest 与 Vite 8 的兼容性需在安装后跑一次 `npm run test` 确认；若冲突，固定 `vitest@^3` 并使用默认 `node` 环境。
