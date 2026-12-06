# 01 · 整体架构

## 1. 设计目标与硬约束

项目要在浏览器里同时成立四件事，架构基本都围绕它们展开：

1. **几何真实**：所有舱段、太阳翼、飞船按 1 单位 = 1 米建模，站体总跨度约 55 m，核心舱 16.6 m、实验舱 17.9 m、单翼 27 m；神舟 9.0 m、天舟 10.6 m。
2. **光照真实**：太阳方向来自真实太阳星历，地影由地球视半径判定，太阳翼按太阳方向单轴对日（真实机构为双自由度）。
3. **构图稳定**：站体固定在原点不动，地球固定在下方的“构图位置”并按约 1/1000 缩放，只让时间、光照、星下点、地球朝向演化——避免把 55 m 的站体塞进半径 6000 单位的地球里而丢失构图。
4. **叙事可读**：HUD 不是浮在模型上的玻璃卡片，而是“工程档案”式排版：两侧窄列标注 + 折线引线 + 纸质档案卡 + 底部舱段索引 + 对接任务面板 + 导览。

由此产生的硬性工程约束（修改代码时必须保持）：

- 相机注视点必须钳制在构型包围盒附近（`TARGET_MIN` / `TARGET_MAX`），否则滚轮缩放后“怎么转都看不到空间站”。
- 聚焦舱段时必须把注视点按屏幕右向量平移，让舱段落进纸卡右侧空白区；屏幕右向量由**转场后的最终视线** `forward × up` 求得。
- 非当前选中舱段的标注与 SVG 引线必须同步隐藏，不能留下无主引线。
- 对接演示全程镜头跟随飞船；任务结束一律平滑回全景。
- 太阳翼整圈旋转的扫掠范围必须与机械臂作业区错开（核心舱翼根外移到 `z = ±2.15`，机械臂基座前移到 `x = -1.45`）。

---

## 2. 分层架构

```text
┌────────────────────────────────────────────────────────────────────┐
│ 表现层（DOM / CSS）                                                 │
│  index.html（HUD 静态骨架）  src/styles/main.css（设计令牌/响应式）    │
└───────────────▲────────────────────────────────────────────────────┘
                │ 查询元素、写 class / textContent / SVG points
┌───────────────┴────────────────────────────────────────────────────┐
│ UI 控制层  src/ui/Hud.ts                                            │
│  标注投影与引线布局 · 档案卡 · 轨道遥测 · 任务面板 · 导览 · 视图工具/提示  │
│  · 加载进度                                                          │
└───────────────▲────────────────────────────────────────────────────┘
                │ 回调（HudCallbacks），由 StationExperience 注入
┌───────────────┴────────────────────────────────────────────────────┐
│ 应用编排层  src/app/StationExperience.ts                             │
│  渲染器/相机/OrbitControls · 加载进度 · 相机补间 · 对接/导览/空闲状态机  │
│  · URL 深链接 · 全局快捷键 · 复制链接/截图/全屏                         │
└───▲───────────▲────────────▲──────────────▲────────────────────────┘
    │           │            │              │
┌───┴────┐ ┌────┴─────┐ ┌────┴─────┐ ┌──────┴────────┐
│ 轨道领域 │ │ 站体领域  │ │ 场景领域  │ │ 资源/材质领域  │
│ Orbit   │ │ Station  │ │ Environ- │ │ materials     │
│ Simula- │ │ + 8 个   │ │ ment /   │ │ textures      │
│ tion    │ │ 建模模块  │ │ PostPipe │ │ (Canvas 2D)   │
└─────────┘ └──────────┘ └──────────┘ └───────────────┘
```

依赖方向严格单向：`app → {orbit, scene, station, ui}`；`station → scene`（仅取材质类型与贴图工具）；`ui → station`（仅取 `Hotspot`/`Station` 类型）；不存在 `scene → station` 或 `ui → app` 的反向引用。

---

## 3. 初始化时序

`main.ts` 只做三件事：取画布、构造 `StationExperience`、串起 `initialize() → start()`，失败时显示 `#error`。

`initialize()` 是分阶段让出主线程的异步流程，每个阶段都会推进 HUD 进度条：

| 阶段   | 进度           | 主要动作                                                                               | 让出主线程              |
| ------ | -------------- | -------------------------------------------------------------------------------------- | ----------------------- |
| 构造   | 0.04           | 渲染器、相机、OrbitControls、Hud 就绪                                                  | —                       |
| 开始   | 0.06           | `nextFrame()` 保证加载界面先上屏                                                       | `requestAnimationFrame` |
| 材质   | 0.08 → 0.48    | `createStationMaterials()` 生成 5 组程序化贴图                                         | 内部 `yieldToMain()`    |
| 站体   | 0.55           | `new Station(materials)`，加入场景，`hud.bindStation()`                                | `yieldToMain()`         |
| 深链接 | 0.55（同阶段） | 站体就绪后解析 `location.hash`：校验舱段 id、倍速集合与布尔值，存入 `pendingViewState` | —（纯解析）             |
| 环境   | 0.68           | 地球/大气/星空/灯光/环境反射/太阳精灵                                                  | `yieldToMain()`         |
| 后期   | 0.78           | `new PostPipeline(...)` + `setSize`                                                    | `yieldToMain()`         |
| 预编译 | 0.90           | `renderer.compileAsync(scene, camera)`（失败降级为首帧编译）                           | `nextFrame()`           |
| 预热   | 0.96           | `post.render(0)` 在加载层仍遮挡时完成首帧                                              | —                       |

`start()` 负责：

- `THREE.Timer.connect(document)`（处理页面不可见时的时间跳变）；
- 12 s 加载兜底定时器（`loadFallback`）：即使贴图请求未回调，也强制 `loaded = true`，避免永远停在加载页；
- 启动 `requestAnimationFrame(animate)`。

首帧检测到 `loaded && !introPlayed` 时：`hud.finishLoading()`；若 `pendingViewState` 非空则调用 `applyViewState()` 直接落到目标视图并跳过入场推镜，否则 `playIntro()`（3.4 s 的 `easeOutQuint` 推镜；`prefers-reduced-motion` 下直接落到全景）。

---

## 4. 逐帧数据流

`animate(timestamp)` 的顺序是有意安排的：

| #   | 调用                                                | 说明                                                                                         |
| --- | --------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 1   | `timer.update(timestamp)`                           | `frameDelta` 上限 1 s（切后台回来防跳变），`delta` 上限 0.05 s（动画稳定）                   |
| 2   | `orbit.advance(frameDelta, warp)`                   | 真实时间步 × 倍速；`warp = 0` 时步长为 0，轨道相位、太阳/地影/星下点全部冻结                 |
| 3   | `station.update(elapsed, simDelta, orbit.sunScene)` | 机械臂巡检 + 太阳翼对日；暂停时 `elapsed` 不增长、`simDelta = 0`                             |
| 4   | `environment.update(...)`                           | 地球朝向/云层漂移/太阳灯与补光/太阳精灵；暂停时使用冻结的 `elapsed`                          |
| 5   | `hud.setOrbit(orbit.telemetry)`                     | 轨道小图逐帧平滑；高度/速度/周期/β 等文字读数 400 ms 节流                                    |
| 6   | `updateDocking(delta)`                              | 推进对接时序，`station.setShipSeparation()`                                                  |
| 7   | `updateTour(delta)`                                 | 镜头到位后才累计停留时间，到时切下一镜                                                       |
| 8   | `updateIdleRestore()`                               | 120 s 无交互回全景                                                                           |
| 9   | 相机分支（互斥）                                    | `docking → updateDirector`；否则 `tween → updateTween`；否则 `controls.update + target 钳制` |
| 10  | `hud.updateLabels(camera)`                          | 世界锚点投影 → 两侧列布局 → 写 `left/top` 与 `polyline points`                               |
| 11  | `post.render(delta)`                                | 后期链路（含 `uTime` 累积，驱动颗粒噪声）                                                    |

暂停（`warp = 0`）只冻结与仿真时间相关的部分：`elapsed` 不再累加、`station.update` 收到 0 delta、`orbit.advance` 步长为 0；相机、对接任务、导览、后期颗粒与 HUD 刷新照常运行。这样既能停在某个光照/相位观察细节，也不会让 UI 与镜头失去响应。

所有逐帧复用的向量（`TARGET_SHIFT`、`directorShift`、Hud 的 `forward/projected/worldPosition/toCamera`）都在构造期分配，避免动画循环里产生 GC 抖动。

---

## 5. 相机与交互状态机

### 5.1 状态字段

| 字段                     | 类型                        | 语义                                                                          |
| ------------------------ | --------------------------- | ----------------------------------------------------------------------------- |
| `controls`               | `OrbitControls`             | 常态交互（阻尼、缩放、平移）                                                  |
| `tween`                  | `CameraTween`               | 相机位置/注视点的补间动画                                                     |
| `docking`                | `DockingState \| undefined` | 对接演示运行中                                                                |
| `tour`                   | `{index, playing, elapsed}` | 导览运行中                                                                    |
| `lastInteraction`        | `number`                    | 最近一次交互时间戳，用于空闲回全景                                            |
| `autoRotateEnabled`      | `boolean`                   | 用户意图（转场/导览期间暂时关闭）                                             |
| `warpIndex` / `lastWarp` | `number`                    | 当前倍速下标（`[0,1,60,600]`）与上一个非零倍速，供 `Space` 在暂停与继续间切换 |
| `pendingViewState`       | `ViewState \| undefined`    | 初始化阶段解析出的 URL 深链接，首帧消费一次                                   |
| `applyingViewState`      | `boolean`                   | 正在应用深链接，避免同步 hash 时覆盖刚恢复的状态                              |

### 5.2 状态迁移

```text
                 ┌───────────── 用户拖拽/滚轮（handleUserInterrupt）─────────────┐
                 ▼                                                             │
  [Intro Tween] ──完成──▶ [Idle/Orbit] ──点击舱段──▶ [Tween: 聚焦] ──完成──▶ [Idle]
        ▲                     │  ▲                                            │
        │                     │  └──────── 用户中断 tween ────────────────────┘
        │                     │
        │                     ├──导览按钮/`T`──▶ [Tour] ──退出/点击舱段──▶ [Tween: 全景]
        │                     │
        │                     └──对接按钮/`D`──▶ [Docking] ──t=28s──▶ [Tween: 全景]
        │
        ├──（加载完成首帧 + 深链接）──▶ [Apply ViewState] ──直接聚焦/恢复开关
        │
        └──（加载完成首帧，无深链接）
```

关键规则：

- **tween 期间**禁用 `controls`；`handleUserInterrupt` 会立即取消 tween 并把控制权交还用户（但导览只暂停讲解，不打断镜头）。
- **docking 期间**优先级最高：`onFocus`、`onResetView`、`toggleTour` 都会被忽略；拖拽只改变绕飞船的观察方位，跟拍不中断；`zoomToCursor` 临时关闭，滚轮围绕飞船缩放。
- **tour 期间**：`controls.autoRotate = false`；`app-is-touring` class 会隐藏常规控制栏；标注整体隐藏。
- **idle**：`performance.now() - lastInteraction >= 120_000` 且不在 docking/tour/tween 时，关闭纸卡并回全景。
- **深链接**：初始化时解析 `#m/w/l/r`，首帧若存在合法字段则跳过入场推镜，先落全景，再依次恢复标注、环绕与舱段；倍速最后应用，避免打开舱段触发转场后被覆盖。恢复过程用 `applyingViewState` 屏蔽 hash 回写。
- **状态同步**：舱段选择/关闭、倍速、标注、环绕变化后统一走 `syncViewState()`，用 `history.replaceState` 写回地址栏，不新增历史记录；`station` 尚未创建时跳过。
- **暂停**：`warp = 0` 是独立档位；`Space` 在 0 与 `lastWarp` 之间切换，对接/导览进行中则改为暂停任务或导览。

### 5.3 相机参数

| 参数                            | 值                                      | 作用                                                       |
| ------------------------------- | --------------------------------------- | ---------------------------------------------------------- |
| `fov`                           | 39 / 46 / 54（按宽高比 0.9、0.65 分档） | 窄屏自动加宽视角，保证 55 m 翼展入画                       |
| `near / far`                    | 0.1 / 45000                             | 兼顾近景舱段与 21000 处的太阳精灵                          |
| `overview`                      | 位置 `(80, 41, 72)`，注视 `(-2, -7, 0)` | 注视点略低于几何中心，把模型抬到画面上半部，避开底部索引栏 |
| `TARGET_MIN/MAX`                | `(-34,-30,-30)` / `(20,30,30)`          | 注视点吸附范围（略大于包围盒）                             |
| `minDistance / maxDistance`     | 16 / 210                                | 防止穿模与飞出                                             |
| `minPolarAngle / maxPolarAngle` | 0.12 / π−0.12                           | 避免翻到极点导致万向锁                                     |
| `dampingFactor`                 | 0.055                                   | 拖拽惯性                                                   |
| `zoomToCursor`                  | 常态 `true`，对接中 `false`             | 朝光标缩放，放大时绕光标下的舱段                           |
| `enablePan`                     | `true`                                  | 任何结构都能拖回画面中央                                   |
| `viewportScale`                 | 1 / 1.2 / 1.5（+ 矮视口 ×1.08）         | 全景机位随屏宽外推，保证完整构图                           |

### 5.4 全局快捷键与视图工具

页面级 `keydown` 由 `handleGlobalKeydown` 处理，焦点位于 `input / textarea / select / [contenteditable="true"]` 时直接返回；`Ctrl / Meta / Alt` 组合键与按住重复也忽略；按钮/链接上的 `Space`、`Enter` 保留原生激活行为。

| 按键    | 动作                                            | 复用入口                           |
| ------- | ----------------------------------------------- | ---------------------------------- |
| `1–7`   | 聚焦对应序号舱段并打开档案卡                    | `Hud.openHotspot(id)`              |
| `O`     | 开/关自动环绕                                   | `setAutoRotate()`                  |
| `L`     | 显/隐结构标注                                   | `Hud.setLabelsVisible()`           |
| `W`     | 循环时间 `×1 → ×60 → ×600 → 暂停`               | `cycleWarp()`                      |
| `T`     | 启动/暂停导览                                   | `toggleTour()`                     |
| `D`     | 启动交会对接演示                                | `startDocking()`                   |
| `R`     | 关闭纸卡并回全景                                | `focusOverview(1.7)`               |
| `S`     | 保存当前三维画面为 PNG                          | `captureScreenshot()`              |
| `C`     | 复制含视图状态的完整链接                        | `copyViewLink()`                   |
| `F`     | 进入/退出全屏                                   | `toggleFullscreen()`               |
| `Space` | 暂停/继续时间（对接中暂停任务，导览中暂停讲解） | `setWarp()` / 任务与导览状态机     |
| `Esc`   | 关闭导览或浮层                                  | `exitTour()` / `Hud.dismissCard()` |

视图工具位于 `#dossier` 的 `.dossier__tools` 行：`#share-link` 复制链接、`#save-image` 截图、`#toggle-fullscreen` 全屏。结果统一通过 `Hud.showToast()` 写入 `#toast`，不阻塞操作。截图先 `post.render(0)` 再读取 canvas，渲染器因此开启 `preserveDrawingBuffer: true`；全屏状态由 `fullscreenchange` 事件回写到按钮文案。

---

## 6. 三条叙事线

### 6.1 舱段聚焦

`focusHotspot(id, avoidCard = true, distanceScale = 1)`：

1. 从 `station.hotspots` 取锚点与观察方向（`viewFrom`，缺省用当前相机方向）；
2. 机位 = 锚点 + 方向 × `focusDistance × distanceScale × (aspect < 0.9 ? 1.25 : 1)`，再抬高 1.4；
3. 若需要避让纸卡：读取 `#module-card` 实际宽度，按“剩余可视区中心”计算横向位移，再用 `forward × camera.up` 求屏幕右向量，把机位与注视点同时平移；
4. 1.6 s `easeInOutCubic` 转场。

### 6.2 交会对接

时序的纯逻辑已抽到 `src/app/docking.ts`（`DOCKING_DURATION`、`DOCKING_STAGES`、`dockingSeparationAt`、`dockingStageIndexAt`、`dockingProgressAt`、`easeInOutCubic`），并由 `src/app/docking.test.ts` 覆盖阶段边界与分离距离；`StationExperience` 只负责任务状态、镜头跟拍与 HUD 刷新。

`startDocking()` → `updateDocking()` 用压缩时间（28 s）演出 8 个阶段：

| 时间段    | 分离距离（m）                   | 阶段            |
| --------- | ------------------------------- | --------------- |
| 0–4 s     | `easeInOutCubic(t/4) × 120`     | 分离撤离        |
| 4–6 s     | 120                             | 远距离导引      |
| 6–15 s    | `120 − 90 × ease((t−6)/9)` → 30 | 远距离接近      |
| 15–18 s   | 30                              | 停泊点 · 30 m   |
| 18–25 s   | `30 × (1 − ease((t−18)/7))` → 0 | 最终逼近        |
| 25–26.5 s | 0                               | 接触捕获        |
| 26.5–28 s | 0                               | 锁紧完成        |
| ≥ 28 s    | 0                               | 对接完成 → 结束 |

神舟与天舟按 `dockSequence` 奇偶交替出场。`updateDirector()` 把注视点钉在飞船船体中心：

- 神舟：`centerX = ship.x + 4.0`；天舟：`centerX = ship.x − 4.7`；`target = (centerX, −1.5, 0)`；
- 前 1.4 s 从当前机位偏移插值到侧后方跟拍机位 `(±3.5, 10.5, 29)`；
- 之后每帧把 `camera.position` 与 `controls.target` 同步平移相同位移，用户拖拽只改变绕飞船的方位角。

### 6.3 导览

`TOUR_STEPS` 共 8 镜：整体 T 字构型 → 天和 → 问天 → 梦天 → 太阳翼 → 机械臂 → 停靠飞船 → 下一次对接。每镜 `hold` 为 10–12 s。

- 转场期间不累计停留时间（避免还没到位就切镜）；
- 有 `focusId` 时用 `focusHotspot(id, false, 1.22)`（不展开纸卡、机位稍远，保留舱段轮廓）；
- 无 `focusId` 时回全景；
- 拖拽会暂停播放但保留当前镜头，`上一镜/下一镜/暂停/退出` 由 `#tour` 内的 `[data-tour]` 按钮驱动。

---

## 7. 程序化资源策略

- **零外部模型资源**：所有几何由 `three` 基础几何 + `RoundedBoxGeometry` 现场拼装；所有表面贴图由 Canvas 2D 程序化绘制（`src/scene/textures.ts`）。
- **可复现**：贴图噪声使用固定种子的 `mulberry32`（如舱体 `20210429`、金箔 `1999`、电池 `22100731`），每次刷新纹理一致。
- **不阻塞首屏**：`yieldToMain()` 在重计算之间让出主线程；法线贴图逐 64 行切片让出。
- **唯一外部贴图**：`public/textures/` 下四张地球贴图（日面/夜面/云层/镜面），由 `THREE.TextureLoader` + `LoadingManager` 加载，参与加载进度。

---

## 8. 生命周期与销毁

`main.ts` 监听 `pagehide` 调用 `dispose()`。当前实现会逐层释放资源，而不是只停循环：

- `StationExperience.dispose()`：取消 RAF、清除 12 s 兜底定时器，移除 `resize`、`pointerdown`、`keydown`（交互计时与全局快捷键）、canvas 的 `pointerdown/wheel/keydown`、`webglcontextlost/restored`、`prefers-reduced-motion` change、`controls.start` 与 `fullscreenchange` 监听；随后依次 `controls.dispose()` → `timer.dispose()` → `hud.dispose()` → `post.dispose()` → `environment.dispose()` → `station.dispose()` → `renderer.dispose()`。
- `Station.dispose()`：遍历 `root` 下的 `Mesh`/`Points`，逐个释放几何体；材质跨网格共享，按引用去重后统一 `dispose()`，最后清空 `animatedWings`。
- `SpaceEnvironment.dispose()`：释放地球/大气的几何体与着色器材质、两层星空的几何体与材质、四张地球贴图、IBL 环境贴图以及太阳精灵的贴图与材质。
- `PostPipeline.dispose()`：释放 bloom、output、final 三个 pass 与 `EffectComposer`（含其 render target）。
- `Hud.dispose()`：清除在轨天数 60 s 定时器、UTC 1 s 定时器与 toast 定时器，移除窗口 `keydown` 与 `resize` 监听。

WebGL 上下文丢失时 `handleContextLost` 会先停掉 RAF，恢复后重建 `PostPipeline` 再继续；这条路径同样复用 `PostPipeline.dispose()`。
