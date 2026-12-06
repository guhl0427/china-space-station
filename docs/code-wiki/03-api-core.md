# 03 · 关键类与函数（核心层）

本文覆盖 `src/main.ts`、`src/app/StationExperience.ts`、`src/orbit/OrbitSimulation.ts`、`src/ui/Hud.ts`。场景与站体建模 API 见 [04-api-scene.md](./04-api-scene.md)。

---

## 1. `src/main.ts`

模块级副作用入口，无导出。

| 函数        | 签名                       | 说明                                                                                    |
| ----------- | -------------------------- | --------------------------------------------------------------------------------------- |
| `showError` | `(error: unknown) => void` | 打印错误、给 `#loader` 加 `is-done`、显示 `#error` 面板（WebGL2 不支持/初始化异常兜底） |

流程：

```ts
const canvas = document.querySelector<HTMLCanvasElement>('#scene');
if (!canvas) throw new Error('三维画布未找到');

const experience = new StationExperience(canvas);
window.addEventListener('pagehide', () => experience.dispose());
experience
  .initialize()
  .then(() => experience.start())
  .catch(showError);
```

---

## 2. `class StationExperience`

`src/app/StationExperience.ts`。构造参数 `canvas: HTMLCanvasElement`。

### 2.1 常量与数据

| 名称                                  | 值/类型                        | 说明                                                                      |
| ------------------------------------- | ------------------------------ | ------------------------------------------------------------------------- |
| `OVERVIEW_POSITION`                   | `(80, 41, 72)`                 | 全景机位基准                                                              |
| `OVERVIEW_TARGET`                     | `(-2, -7, 0)`                  | 全景注视点（略低于几何中心）                                              |
| `TARGET_MIN` / `TARGET_MAX`           | `(-34,-30,-30)` / `(20,30,30)` | 注视点钳制范围                                                            |
| `DOCKING_DURATION` / `DOCKING_STAGES` | `28` / `DockingStage[]`        | 对接总时长与 8 个阶段，定义在 `app/docking.ts`（`name`、`desc`、`until`） |
| `TOUR_STEPS`                          | `TourStep[]`                   | 8 个导览镜头（`focusId?`、`title`、`text`、`hold`）                       |
| `WARP_STEPS`                          | `readonly number[]`            | `[0, 1, 60, 600]`，由 `app/viewState.ts` 导出；默认下标 1 指向 ×1         |
| `easeInOutCubic`                      | `(v) => number`                | 标准缓入缓出，定义在 `app/docking.ts`                                     |
| `easeOutQuint`                        | `(v) => number`                | 入场推镜用强缓出                                                          |
| `nextFrame`                           | `() => Promise<void>`          | 等一次 `requestAnimationFrame`                                            |

### 2.2 内部类型

```ts
interface CameraTween {
  active: boolean;
  elapsed: number;
  duration: number;
  fromPosition: THREE.Vector3;
  toPosition: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  easing: (value: number) => number;
  onComplete: (() => void) | undefined;
}

interface DockingState {
  vehicle: 'shenzhou' | 'tianzhou';
  elapsed: number;
  enterOffset: THREE.Vector3; // 任务开始时的机位偏移（相机 - 注视点）
  blend: number; // 切入跟拍机位进度 0→1
  paused: boolean;
  speed: number; // 1 / 2 / 0.5
}
```

### 2.3 公开方法

| 方法          | 签名                | 说明                                                                                                                                                  |
| ------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `constructor` | `(canvas)`          | 建立渲染器/相机/控制器/HUD/监听；注册 `manager.onProgress/onError/onLoad`；初始化进度 0.04；`reducedMotion` 时关闭自动环绕；调用一次 `handleResize()` |
| `initialize`  | `(): Promise<void>` | 分阶段构建材质→站体→环境→后期→预编译→预热首帧；每阶段后检查 `disposed` 提前退出                                                                       |
| `start`       | `(): void`          | 连接 `THREE.Timer`、设置 12 s 加载兜底、启动 RAF                                                                                                      |
| `dispose`     | `(): void`          | 取消 RAF/定时器、移除全部监听，依次释放 `controls` / `timer` / `hud` / `post` / `environment` / `station` / `renderer`                                |

### 2.4 私有方法

| 方法                     | 签名                                                        | 关键行为                                                                         |
| ------------------------ | ----------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `reportProgress`         | `(value: number) => void`                                   | 单调递增，写 HUD 进度                                                            |
| `handleResize`           | `() => void`                                                | 更新渲染器/相机 fov/aspect/后期尺寸；若 fov 档位变化且已入场且无补间，重置到全景 |
| `viewportFov`            | `() => number`                                              | 宽高比 `<0.65 → 54`，`<0.9 → 46`，否则 `39`                                      |
| `viewportScale`          | `() => number`                                              | `<0.65 → 1.5`，`<0.9 → 1.2`；高度 `<620` 再 ×1.08                                |
| `overviewPosition`       | `() => Vector3`                                             | 以 `OVERVIEW_TARGET` 为中心按 `viewportScale` 外推                               |
| `introPosition`          | `() => Vector3`                                             | 全景位再外推 1.5 倍（入场起点）                                                  |
| `handleInteraction`      | `() => void`                                                | 刷新 `lastInteraction`（`pointerdown` / `wheel`）                                |
| `handleUserInterrupt`    | `() => void`                                                | 刷新交互时间；暂停导览；取消补间并交还控制器                                     |
| `animate`                | `(timestamp: number) => void`                               | 主循环，见架构文档第 4 节                                                        |
| `playIntro`              | `(): void`                                                  | 3.4 s `easeOutQuint` 推镜；减少动态时直接落位                                    |
| `focusOverview`          | `(duration: number) => void`                                | 补间回全景，完成后 `restoreControls()`                                           |
| `restoreControls`        | `(): void`                                                  | 重新启用控制器；导览期间不恢复自动环绕                                           |
| `focusHotspot`           | `(id: string, avoidCard = true, distanceScale = 1) => void` | 舱段聚焦 + 纸卡避让（见下）                                                      |
| `cycleWarp`              | `(): void`                                                  | 循环 `[0, 1, 60, 600]`（×1 → ×60 → ×600 → 暂停）                                 |
| `setWarp`                | `(value: number) => void`                                   | 唯一切换入口：定位档位、记录 `lastWarp`、刷新按钮并同步 hash                     |
| `setAutoRotate`          | `(enabled: boolean) => void`                                | 唯一切换入口：按钮与快捷键共用，更新 HUD、控制器与 hash                          |
| `applyViewState`         | `(state: ViewState) => void`                                | 首帧应用深链接：先落全景，再恢复标注/环绕/舱段，最后设倍速                       |
| `syncViewState`          | `(): void`                                                  | 用 `history.replaceState` 把当前舱段/倍速/标注/环绕写回 hash                     |
| `copyViewLink`           | `(): Promise<void>`                                         | 同步 hash 后复制完整 URL；Clipboard API 失败时回退 `execCommand`                 |
| `captureScreenshot`      | `(): void`                                                  | 先 `post.render(0)`，再把 canvas 转 PNG 下载为 `tiangong-<时间戳>.png`           |
| `toggleFullscreen`       | `(): void`                                                  | 进入/退出全屏；API 缺失或失败时提示而不抛错                                      |
| `handleFullscreenChange` | `(): void`                                                  | `fullscreenchange` 监听，回写 HUD 按钮状态                                       |
| `handleGlobalKeydown`    | `(event: KeyboardEvent) => void`                            | 页面级快捷键：`1–7`、`O/L/W/T/D/R/S/C/F`、`Space`、`Esc`，过滤输入框与修饰键     |
| `startDocking`           | `(): void`                                                  | 交替选择飞船、初始化任务面板、记录 `enterOffset`、关闭 `zoomToCursor`            |
| `updateDocking`          | `(rawDelta: number) => void`                                | 推进任务时间、计算分离距离、刷新面板；`t ≥ 28` 收尾                              |
| `toggleMissionPause`     | `(): void`                                                  | 暂停/继续（暂停时镜头仍跟拍）                                                    |
| `cycleMissionSpeed`      | `(): void`                                                  | 循环 `[1, 2, 0.5]`                                                               |
| `toggleTour`             | `(): void`                                                  | 启动或暂停/继续导览；对接中忽略                                                  |
| `startTour`              | `(): void`                                                  | 初始化导览状态、隐藏纸卡、进入导览 UI 模式、跳到第 1 镜                          |
| `stepTour`               | `(direction: number) => void`                               | 循环切换上一镜/下一镜                                                            |
| `gotoTourStep`           | `(index: number) => void`                                   | 刷新文案与进度，按 `focusId` 调度镜头                                            |
| `updateTour`             | `(delta: number) => void`                                   | 转场期间不计时；停留超时切下一镜                                                 |
| `exitTour`               | `(): void`                                                  | 退出导览并回全景                                                                 |
| `updateIdleRestore`      | `(): void`                                                  | 120 s 无交互 → 关闭纸卡 + 回全景                                                 |
| `updateDirector`         | `(delta: number) => void`                                   | 对接跟拍：注视点钉在船体中心，前 1.4 s 过渡到侧后方机位                          |
| `startTween`             | `(position, target, duration, easing, onComplete?) => void` | 记录起止值，禁用控制器；减少动态时把时长压到 0.01 s                              |
| `updateTween`            | `(delta: number) => void`                                   | 插值位置与注视点，结束后回调                                                     |

### 2.5 `focusHotspot` 的纸卡避让算法

```ts
const cardWidth = avoidCard
  ? (document.querySelector('#module-card')?.getBoundingClientRect().width ?? 0)
  : 0;
if (cardWidth > 0) {
  const halfScreen = distance * tan(fov / 2) * aspect; // 半屏世界宽度
  const edge = Math.min(24, innerWidth * 0.04);
  const freeCenter = (min(cardWidth + edge * 2, innerWidth) + innerWidth - edge) / 2;
  const shift = max(0, (freeCenter / innerWidth - 0.5) * 2 * halfScreen);

  // 必须用“转场后的最终视线”求屏幕右向量，否则方向会算反
  const forward = target.clone().sub(position).normalize();
  const right = new THREE.Vector3().crossVectors(forward, camera.up).normalize();
  position.sub(right.multiplyScalar(shift));
  target.sub(right.multiplyScalar(shift));
}
```

### 2.6 相机分支优先级

```ts
if (this.docking) {
  this.updateDirector(delta);
} else if (this.tween.active) {
  this.updateTween(frameDelta);
  this.camera.lookAt(this.controls.target);
} else {
  this.controls.update(delta);
  // 注视点吸附，防止旋转中心被甩到模型外
  TARGET_SHIFT.copy(this.controls.target).clamp(TARGET_MIN, TARGET_MAX);
  TARGET_SHIFT.sub(this.controls.target);
  if (TARGET_SHIFT.lengthSq() > 0) {
    this.controls.target.add(TARGET_SHIFT);
    this.camera.position.add(TARGET_SHIFT);
  }
}
```

### 2.7 `HudCallbacks` 注入映射

| 回调                      | 行为                                          |
| ------------------------- | --------------------------------------------- |
| `onAutoRotate(enabled)`   | 记录用户意图；无补间时立即生效                |
| `onResetView()`           | 对接中忽略，否则 `focusOverview(1.7)`         |
| `onFocus(id)`             | 退出导览、刷新交互时间、`focusHotspot(id)`    |
| `onCycleWarp()`           | `cycleWarp()`                                 |
| `onStartDocking()`        | `startDocking()`                              |
| `onTourToggle()`          | `toggleTour()`                                |
| `onTourPrev/Next()`       | `stepTour(∓1)`                                |
| `onTourExit()`            | `exitTour()`                                  |
| `onMissionToggle()`       | `toggleMissionPause()`                        |
| `onMissionSpeed()`        | `cycleMissionSpeed()`                         |
| `onMissionCancel()`       | `cancelDocking()`：飞船回位、关闭面板、回全景 |
| `onSelectionChange(id?)`  | 舱段选中/关闭后同步 URL（可选回调）           |
| `onLabelsChange(visible)` | 标注显隐后同步 URL（可选回调）                |
| `onCopyLink()`            | `copyViewLink()`                              |
| `onSaveImage()`           | `captureScreenshot()`                         |
| `onToggleFullscreen()`    | `toggleFullscreen()`                          |

---

## 3. `class OrbitSimulation`

`src/orbit/OrbitSimulation.ts`。无构造参数，创建时即以 `Date.now()` 为历元。

### 3.1 公开成员

| 成员          | 类型                           | 说明                                                      |
| ------------- | ------------------------------ | --------------------------------------------------------- |
| `sunScene`    | `Vector3`（只读引用）          | 站体局部坐标下的太阳方向（单位向量）                      |
| `sunEci`      | `Vector3`                      | 太阳的 ECI 方向                                           |
| `telemetry`   | `OrbitTelemetry`（getter）     | 供 HUD 的读数快照                                         |
| `sunRadiance` | `number`（getter）             | 日照系数 0–1，供环境与 HUD                                |
| `advance`     | `(deltaSeconds, warp) => void` | 推进仿真时间并重新解算；`warp = 0` 时步长为 0，相当于暂停 |

> `sunlit` getter 已删除：HUD 直接用 `telemetry.sunlight > 0.5` 判断日照/地影。`telemetry.period` 与 `telemetry.beta` 已接入 HUD 的轨道小图与宽屏底部遥测条。

### 3.2 `OrbitTelemetry`

```ts
interface OrbitTelemetry {
  altitude: number; // km
  velocity: number; // km/s（活力公式）
  period: number; // min
  latitude: number; // 度，北正
  longitude: number; // 度，东正
  sunlight: number; // 0..1，1 全日照
  phase: number; // 0..1，真近点角归一化
  beta: number; // 太阳与轨道面夹角（度）
}
```

### 3.3 内部方法

| 方法                    | 说明                                                                                                 |
| ----------------------- | ---------------------------------------------------------------------------------------------------- |
| `chooseElements()`      | 反解 `raan0` / `meanAnomaly0` / `heading`，让初始太阳方位贴近 `DESIGNED_SUN` 且起点有光              |
| `buildOrbitAxes(raan)`  | 由升交点赤经与倾角构造 `nodeAxis`（升交点方向）与 `transverseAxis`（轨道面内 90° 方向）              |
| `buildLocalBasis()`     | 由初始相位求 `position/velocity/up/forward/side`                                                     |
| `propagate(elapsed)`    | 近圆近似：`E = M0 + n·t`，`ν = E + 2e·sinE`，`r = a(1 − e·cosE)`，`Ω = Ω0 + Ω̇·t`                     |
| `updateSunDirection()`  | 太阳星历 → 绕天顶按 `heading` 固定偏航 → 投影到 `(forward, up, side)` 得到 `sunScene`；同时求 `beta` |
| `updateEclipse(radius)` | 天底角与地球视半径 `asin(Re/r)` 比较，`smoothstep` 求半影过渡                                        |
| `updateSubPoint()`      | 由位置与 GMST 求星下点经纬度                                                                         |

### 3.4 模块函数

| 函数             | 签名                                                       | 说明                                            |
| ---------------- | ---------------------------------------------------------- | ----------------------------------------------- |
| `sunDirectionAt` | `(timeMs: number, target: THREE.Vector3) => THREE.Vector3` | 低精度太阳星历（约 0.01°），写入并返回 `target` |

### 3.5 数值约定

- 轨道周期约 92.6 min（389.2 km 近圆），`warp = 60` 时约 92.6 s 走完一圈；
- J2 节点进动率由 `raanRate = −1.5·n·J2·(Re/a)²·cos(i)` 得出，41.5° 倾角下约 −6°/天；
- 地影判定带半影：`earthAngularRadius ± (0.15°, 0.45°)`。

---

## 4. `class Hud`

`src/ui/Hud.ts`。构造参数 `callbacks: HudCallbacks`。

### 4.1 元素契约

构造函数用 `requireElement<T>(selector)` 逐个查询，缺失直接抛 `Missing HUD element: ...`。完整清单见 [05-dependencies.md](./05-dependencies.md#4-dom-契约)。

### 4.2 事件绑定

| 绑定                                                     | 处理                                                                    |
| -------------------------------------------------------- | ----------------------------------------------------------------------- |
| `.controls` 委托 `click`                                 | `data-action` = `orbit` / `labels` / `warp` / `dock` / `tour` / `reset` |
| `#tour` 委托 `click`                                     | `data-tour` = `prev` / `next` / `toggle` / `exit`                       |
| `#module-close`                                          | `clearSelection()`                                                      |
| `#mission-toggle` / `#mission-speed` / `#mission-cancel` | `onMissionToggle` / `onMissionSpeed` / `onMissionCancel`                |
| `#share-link` / `#save-image` / `#toggle-fullscreen`     | `onCopyLink` / `onSaveImage` / `onToggleFullscreen`                     |
| `[data-dossier-open]`                                    | 打开 `#dossier`                                                         |
| `#dossier-close` / `Escape`                              | 关闭 `#dossier`                                                         |
| 首次 `pointerdown`                                       | 收起触摸提示                                                            |
| `setInterval` 60 s / 1 s                                 | 更新在轨天数 / UTC 时钟                                                 |

### 4.3 公开方法

| 方法                 | 签名                                                    | 说明                                                                        |
| -------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------- |
| `bindStation`        | `(station: Station) => void`                            | 生成 7 组标注（`.label` + `polyline` + `circle`）与索引项；注册 resize 重测 |
| `setAutoRotate`      | `(enabled: boolean) => void`                            | 同步“自动环绕”按钮激活态                                                    |
| `setWarp`            | `(warp: number) => void`                                | 按钮文案 `时间 ×N`；`warp = 0` 显示“时间 暂停”，同样保持激活态              |
| `setLabelsVisible`   | `(visible: boolean) => void`                            | 统一按钮、引线层、`inert` 与 `aria-pressed`，并触发 `onLabelsChange`        |
| `openHotspot`        | `(id: string) => boolean`                               | 按 id 打开舱段档案卡并聚焦；深链接与数字快捷键复用，找不到返回 `false`      |
| `showToast`          | `(message: string, duration = 2400) => void`            | 在 `#toast` 显示非阻塞提示，重复调用重置计时                                |
| `setFullscreen`      | `(active: boolean) => void`                             | 切换“全屏查看 / 退出全屏”文案与 `aria-pressed`                              |
| `activeModuleId`     | `string \| undefined`（getter）                         | 当前选中舱段，供 URL 同步                                                   |
| `labelsShown`        | `boolean`（getter）                                     | 标注当前是否可见，供 URL 同步与快捷键取反                                   |
| `setOrbit`           | `(telemetry: OrbitTelemetry) => void`                   | 小图逐帧移动；高度/速度/周期/β 等文字读数 400 ms 节流                       |
| `beginMission`       | `(vehicle: string, stages: MissionStageInfo[]) => void` | 打开任务面板、生成时间轴刻度、隐藏标注                                      |
| `updateMission`      | `(stageIndex, stage, desc, distance, progress) => void` | 更新阶段名/距离/进度条/刻度状态                                             |
| `setMissionPaused`   | `(paused: boolean) => void`                             | 切换按钮文案与暂停样式                                                      |
| `setMissionSpeed`    | `(speed: number) => void`                               | 显示 `×1` / `×2` / `×0.5`                                                   |
| `endMission`         | `(): void`                                              | 收起面板、恢复标注模式                                                      |
| `setTourMode`        | `(active: boolean) => void`                             | 切换 `app-is-touring`、导览面板、隐藏标注/纸卡                              |
| `beginTourStep`      | `(index, total, title, text) => void`                   | 刷新计数器、标题、字幕、进度                                                |
| `setTourProgress`    | `(progress: number) => void`                            | 进度条宽度                                                                  |
| `setTourPlaying`     | `(playing: boolean) => void`                            | 暂停/继续按钮与样式                                                         |
| `dismissCard`        | `(): void`                                              | 关闭档案卡（`clearSelection` 的别名）                                       |
| `setLoadingProgress` | `(progress: number) => void`                            | 进度条 + 百分比 + 四段状态文案                                              |
| `finishLoading`      | `(): void`                                              | 100%、`is-done`、`app-is-ready`，触摸设备延迟显示操作提示                   |
| `updateLabels`       | `(camera: THREE.PerspectiveCamera) => void`             | 标注投影与引线布局（见下）                                                  |

### 4.4 `updateLabels` 布局算法

1. 对接/导览模式下直接返回（标注隐藏）。
2. 计算安全区：`edge = clamp(w*0.035, 16, 26)`、`columnWidth = clamp(w*0.17, 84, 132)`、左右内边界、`bottomLimit = h - 116`；左列顶部避开 `.masthead`，右列顶部避开 `.telemetry`。
3. 对每个热点：`station.root.localToWorld(anchor)` → `project(camera)`；做**朝向与视锥双重判定**（`dot > 0`、`z ∈ (-1,1)`、`|x|,|y| < 1.05`），不入画则隐藏。
4. 选中舱段时，仅保留 `activeId` 对应标注，其余隐藏。
5. 按锚点 X 分左右两列；同列按锚点 Y 排序。
6. 间距自适应：`gap = clamp((可用高度 − n×最高标注) / (n−1), 4, 22)`；顺序排布后再整体上推，保证不越过底部索引栏。
7. 写 `left/top`；引线为三点折线：`锚点 → (列内边界±7, y) → (列内边界, y)`；锚点圆同步坐标。

> 性能：投影使用复用的 `forward/projected/worldPosition/toCamera`，不再每个热点 `clone()`；写 DOM 前与 `labelLayout` 缓存比较 `left/top/points/锚点`，只有数值变化才写入，静止观察时不产生样式抖动。

### 4.5 模式标志

| 字段                | 作用                                                                   |
| ------------------- | ---------------------------------------------------------------------- |
| `labelsVisible`     | 用户手动显隐标注                                                       |
| `activeId`          | 当前选中舱段，驱动“只留一条引线”                                       |
| `dockingMode`       | 对接中：`updateLabels` 直接返回                                        |
| `tourMode`          | 导览中：`updateLabels` 直接返回                                        |
| `missionStageIndex` | 避免每帧重复写描述文本                                                 |
| `lastOrbitReadout`  | 遥测文字节流时间戳                                                     |
| `labelLayout`       | 每个标注上次写入的 `left/top/points/anchor`，用于跳过未变化的 DOM 写入 |

### 4.6 时间基准

- 在轨天数：`floor((Date.now() − 2021-04-29T03:23:00Z) / 86400000)`；
- UTC 时钟：`getUTCHours/Minutes/Seconds` 补零。
