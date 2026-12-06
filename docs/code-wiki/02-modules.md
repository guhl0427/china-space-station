# 02 · 模块职责

## 1. 总表

| 模块       | 文件                            | 一句话职责                                                                     | 对外导出                                                                                                                                                                                   |
| ---------- | ------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 入口       | `src/main.ts`                   | 取画布、创建体验、启动与错误兜底                                               | —（副作用模块）                                                                                                                                                                            |
| 应用编排   | `src/app/StationExperience.ts`  | 渲染器/相机/控制器、加载流程、相机状态机、对接/导览/空闲逻辑、深链接与视图工具 | `StationExperience`                                                                                                                                                                        |
| 对接时序   | `src/app/docking.ts`            | 对接阶段、分离距离、阶段下标与进度（纯函数）                                   | `DOCKING_DURATION`、`DOCKING_STAGES`、`easeInOutCubic`、`dockingSeparationAt`、`dockingStageIndexAt`、`dockingProgressAt`                                                                  |
| 视图状态   | `src/app/viewState.ts`          | URL hash 的解析与序列化（纯函数，不访问 `window`）                             | `WARP_STEPS`、`ViewState`、`parseViewState`、`serializeViewState`                                                                                                                          |
| 画质档位   | `src/scene/RenderQuality.ts`    | 按内存/核心数/指针类型/DPR 选择画质档位                                        | `qualityFor`、`detectQuality`、`QualitySettings`、`QualityTier`                                                                                                                            |
| 轨道       | `src/orbit/OrbitSimulation.ts`  | 近圆开普勒轨道 + J2 进动、太阳星历、地影、星下点                               | `OrbitSimulation`、`OrbitTelemetry`、`sunDirectionAt`                                                                                                                                      |
| 环境       | `src/scene/Environment.ts`      | 地球着色器、大气壳、星空、太阳直射/补光、环境反射、太阳精灵                    | `SpaceEnvironment`                                                                                                                                                                         |
| 后期       | `src/scene/PostPipeline.ts`     | Render → Bloom → Output → 色散/暗角/颗粒                                       | `PostPipeline`                                                                                                                                                                             |
| 材质       | `src/scene/materials.ts`        | 统一材质库与铭牌材质工厂                                                       | `StationMaterials`、`createStationMaterials`、`createNamePlateMaterial`                                                                                                                    |
| 贴图       | `src/scene/textures.ts`         | Canvas 程序化贴图（舱体/金箔/电池/辐射器/旗帜/铭牌/发光/环境）                 | 多个 `create*Texture`、`createHullMaps`、`createGoldFoilMaps`、`yieldToMain`                                                                                                               |
| 站体总装   | `src/station/Station.ts`        | 核心舱 + 双实验舱 + 两飞船装配、热点数据、太阳翼对日                           | `Station`、`Hotspot`、`ModuleInfo`、`Spec`                                                                                                                                                 |
| 舱段蒙皮   | `src/station/HullModule.ts`     | 通用圆柱舱段生成（端框/加强框/设备/舱门/铭牌）                                 | `createHullModule`、`HullModuleOptions`                                                                                                                                                    |
| 零件工厂   | `src/station/parts.ts`          | 几何零件与细节件工厂                                                           | `cylinderX/Z`、`ringX/Z`、`roundedBox`、`strut`、`createDockingPort`、`addHandrails`、`createAntennaDish`、`createThrusterCluster`、`createNavLight`、`createNamePlate`、`createFlagPlate` |
| 大型太阳翼 | `src/station/LargeSolarWing.ts` | 27 m 级单翼 + 双翼组件                                                         | `createLargeWing`、`LargeSolarWingPair`                                                                                                                                                    |
| 飞船太阳翼 | `src/station/SolarWing.ts`      | 两段式小型太阳翼                                                               | `SolarWing`                                                                                                                                                                                |
| 机械臂     | `src/station/RoboticArm.ts`     | 7 自由度机械臂层级与巡检动画                                                   | `RoboticArm`                                                                                                                                                                               |
| 神舟       | `src/station/Shenzhou.ts`       | 神舟载人飞船建模                                                               | `createShenzhou`                                                                                                                                                                           |
| 天舟       | `src/station/Tianzhou.ts`       | 天舟货运飞船建模                                                               | `createTianzhou`                                                                                                                                                                           |
| HUD        | `src/ui/Hud.ts`                 | DOM 驱动层：标注/纸卡/遥测/任务/导览/视图工具与提示/加载                       | `Hud`、`HudCallbacks`、`MissionStageInfo`                                                                                                                                                  |
| 样式       | `src/styles/main.css`           | 设计令牌、全部 HUD 布局、响应式与动效                                          | —（全局样式）                                                                                                                                                                              |
| 页面骨架   | `index.html`                    | HUD 静态 DOM、SEO/描述、加载页、错误页                                         | —                                                                                                                                                                                          |

---

## 2. 应用编排层

### `src/app/StationExperience.ts`

项目的“大脑”。它同时承担六类职责：

1. **渲染基础设施**：`WebGLRenderer`（抗锯齿、`high-performance`、画质档位像素比、sRGB 输出、ACES Filmic 色调映射、曝光 1.04、PCF 阴影、截图所需的 `preserveDrawingBuffer`）、`PerspectiveCamera`、`OrbitControls`。
2. **资源与加载**：`THREE.LoadingManager` 把地球贴图进度映射到 0.08–0.90；`initialize()` 分阶段推进进度并让出主线程。
3. **相机状态机**：`CameraTween`、对接跟拍、导览镜头、空闲回全景、视口自适应。
4. **叙事内容**：`TOUR_STEPS`（8 镜）的文案与时序定义在这里；对接阶段数据见 `app/docking.ts`。
5. **交互桥接**：把 `Hud` 的回调映射为具体行为（聚焦、环绕、倍速、对接、导览、任务暂停/倍速、复制链接、截图、全屏）。
6. **视图状态**：解析/应用 URL 深链接，`history.replaceState` 同步舱段、倍速、标注与环绕；处理页面级快捷键与暂停语义。

> 该文件是唯一同时依赖 `orbit`、`scene`、`station`、`ui` 的模块，修改跨域行为时优先看这里。

### `src/app/docking.ts`

对接演示的纯时序模块，不依赖 DOM、Three.js 或 `StationExperience`：`DOCKING_STAGES` 是 8 个科普阶段，`dockingSeparationAt(t)` 返回 0–120 m 的分离距离，`dockingStageIndexAt(t)` 求当前阶段，`dockingProgressAt(t)` 给整体进度，`easeInOutCubic` 供分段缓动。因为全部是纯函数，可直接在 Node 环境用 Vitest 覆盖边界。

### `src/app/viewState.ts`

URL 深链接的编解码模块，同样不访问 `window` 或 `location`：调用方把 `location.hash` 传进来，`parseViewState(hash, validModuleIds)` 只接受合法舱段 id、`[0, 1, 60, 600]` 倍速与 `0/1` 布尔值，非法字段静默忽略；`serializeViewState(state)` 输出 `#m=...&w=...&l=0&r=0`，默认值（倍速 1、标注开、环绕开）不写入。`WARP_STEPS` 也由这里统一导出。

---

## 3. 轨道领域

### `src/orbit/OrbitSimulation.ts`

- 常量：`EARTH_RADIUS_KM = 6371`、`EARTH_MU = 398600.4418`、`EARTH_J2 = 1.08262668e-3`、`ALTITUDE_KM = 389.2`、`INCLINATION = 41.5°`、`ECCENTRICITY = 0.00008`。
- `sunDirectionAt(timeMs, target)`：低精度太阳星历（平黄经/平近点角/黄赤交角），输出 ECI 单位向量。
- 构造期 `chooseElements()` 反解升交点赤经与初始相位，使**初始太阳方位与原设计布光 `DESIGNED_SUN = (0.34, 0.58, 0.74)` 一致**，并保证起点不在地影里。
- `advance(deltaSeconds, warp)`：推进仿真时间（`warp = 0` 时步长为 0）；`propagate()` 计算位置、速度、高度、相位、太阳方向、地影、星下点。
- 输出：`sunScene`（站体局部坐标下的太阳方向，驱动灯光与太阳翼）、`telemetry`（HUD 读数，含 `period` 与 `beta`）、`sunRadiance`（日照系数）。地球朝向由 `telemetry` 的星下点经纬度驱动，不再单独暴露地面转角。

### 与场景的边界

`OrbitSimulation` 不持有任何 Three.js 场景对象，只输出向量与标量；`Environment`、`Station`、`Hud` 各自消费。这样轨道模型可以独立单测/替换。

---

## 4. 场景领域

### `src/scene/Environment.ts`

一次构建、逐帧更新的环境容器：

| 成员                                                       | 作用                                                                         |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------- |
| 地球 `SphereGeometry(6000, 160, 96)` + `ShaderMaterial`    | 日面/夜面/云层/海面高光/晨昏线/城市灯光/大气边缘                             |
| 大气壳 `SphereGeometry(6000×1.012)`，`BackSide` + 加法混合 | 边缘散射光晕                                                                 |
| 星空两层 `Points`（9000 + 360）                            | 固定种子随机分布，颜色带轻微暖色差异                                         |
| `sunLight`（`DirectionalLight`，4.2）                      | 唯一投影光源，2048 阴影贴图，正交范围 ±48                                    |
| `earthshine` / `rimLight` / `panelFill` / `hemisphere`     | 地球反照、轮廓光、翼面补光、半球环境光                                       |
| `scene.environment`                                        | 由 Canvas 等距圆柱贴图经 `PMREMGenerator` 生成，`environmentIntensity = 0.6` |
| `sunSprite`                                                | 半径 21000 处的加法混合光斑，透明度随日照系数变化                            |

`update(elapsed, sunDirection, sunlight, subpoint)` 是唯一逐帧入口：同步太阳方向、按星下点经纬度调整地球朝向、云层时间、灯光强度（进地影后直射降到 0.06，补光反向增强）。

### `src/scene/PostPipeline.ts`

`EffectComposer` + 半浮点 RT（4× MSAA）：

```text
RenderPass → UnrealBloomPass(0.14, 0.3, 1.22) → OutputPass → ShaderPass(色散 + 暗角 + 颗粒)
```

`render(delta)` 同时累积 `uTime`；`setSize(width, height, pixelRatio)` 同步 composer 与分辨率 uniform。

### `src/scene/materials.ts`

`createStationMaterials(onProgress)` 是异步工厂：先做贴图，再组装 17 个材质 + 2 组贴图引用（`hull`、`gold`、`solar`、`solarBack`、`largeSolar`、`largeSolarBack`、`radiator`、`darkMetal`、`silver`、`whiteStructure`、`redAccent`、`glass`、`flag`、`warning`、三盏灯 `lampRed/Green/White`，以及 `hullMaps` / `goldMaps`）。所有部件共享同一套材质实例，减少 draw call 与显存。

### `src/scene/textures.ts`

纯 Canvas 2D 生成，无外部图片依赖（地球除外）：

| 函数                                      | 输出                             | 尺寸/要点                                           |
| ----------------------------------------- | -------------------------------- | --------------------------------------------------- |
| `createHullMaps()`                        | `{map, roughnessMap, normalMap}` | 2048×1024，隔热板分块、拼接缝、铆钉、流痕、检修标记 |
| `createGoldFoilMaps()`                    | `{map, normalMap, roughnessMap}` | 1024²，620 个不规则多边形褶皱 + 高度图              |
| `createSolarCellTexture()`                | 电池贴图                         | 1024²，20×40 片三结砷化镓电池、栅线、焊带、反光差异 |
| `createSolarNormalMap()`                  | 电池法线                         | 512²，8×46 栅格 → 高度图转法线                      |
| `createLargeSolarCellTexture()`           | 大翼电池贴图                     | 1024²，8×46 片、模组缝、斜向镀膜反光、张紧边框      |
| `createRadiatorTexture()`                 | 辐射器                           | 512×1024，冷却管路与横向集管                        |
| `createFlagTexture()`                     | 五星红旗                         | 600×400                                             |
| `createNamePlateTexture(title, subtitle)` | 舱段铭牌                         | 1024×256，中文标题 + 等宽英文                       |
| `createWarningStripeTexture()`            | 警示斜纹                         | 256×64                                              |
| `createGlowTexture()`                     | 导航灯光晕                       | 256² 径向渐变                                       |
| `createSunSpriteTexture()`                | 太阳光斑                         | 512² 径向渐变                                       |
| `createEnvironmentTexture(sunDir)`        | 环境反射                         | 2048×1024 等距圆柱，含地球反照与太阳光斑            |

`yieldToMain()` 用 `setTimeout(0)` 让出主线程；`mulberry32(seed)` 保证可复现。

---

## 5. 站体领域

### `src/station/Station.ts`

- 模块级私有构建函数：`buildCore(materials)`、`buildLab(materials, side)`，以及细节函数 `createRadiatorPanel`、`addFlag`、`addNodePort`、`createEndHatch`、`addCupola`。
- `Station` 类：持有 `root`、`shenzhou`、`tianzhou`、`hotspots`、`animatedWings`、`arm`。
- `setShipSeparation(vehicle, separation)`：沿 X 轴移动飞船（神舟 `2.58 + s`，天舟 `-14.57 - s`）。
- `update(elapsed, delta, sunDirection)`：机械臂动画 + 每片太阳翼单轴对日（首次吸附，之后限速 `0.12 × min(delta, 0.1)` rad/帧，约 6.9°/s）。
- 7 个 `Hotspot`：`tianhe`、`wentian`、`mengtian`、`shenzhou`、`tianzhou`、`solar`、`arm`，每个含锚点、聚焦距离、观察方向、三层讲解与规格表。

### `src/station/HullModule.ts`

通用圆柱舱段生成器，`createHullModule(options)` 按参数生成：主筒体、两端端框、环向加强框、两道金箔束带、两列扶手、14 个外挂设备盒、4 块金箔补片、2 个检修舱门、线缆导轨、姿态敏感器、可选铭牌与国旗。参数化程度足以覆盖直径 1.4–2.1 m、长度 2.1–9 m 的所有舱段。

### `src/station/parts.ts`

所有零件的“词汇表”。约定：**沿 X 轴**的圆柱/环用于舱体轴向，**沿 Z 轴**用于横向驱动筒，`strut` 用四元数把单位圆柱对到任意两点。所有工厂默认开启 `castShadow` / `receiveShadow`（贴花类除外）。

### `src/station/LargeSolarWing.ts`

- `createLargeWing(length, width, materials, direction)`：局部 `+Y` 为展开方向、`+Z` 为电池面法线。两列电池毯（6 面材质，仅前面 `largeSolar`）、中央承力梁、边缘纵梁、4 道横梁、背面纵筋与横向节条、根部支架与铰链。
- `LargeSolarWingPair(length, width, materials, flipFaces)`：中央轮毂 + 两片对称翼 + 根部桁架 + 斜撑 + 插接座；`flipFaces` 用于梦天侧把翼面法线翻转。

### `src/station/SolarWing.ts`

飞船用两段式太阳翼（`SolarWing(width, length, materials, segments = 2)`）：驱动筒、桅杆、两段电池板（六面材质）、板框、展开铰链、背面加强梁、根部线缆、翼尖导航灯。

### `src/station/RoboticArm.ts`

层级结构：`yaw → shoulder → elbow → wrist → endEffector`，包含基座、金色基环、球形关节、两段臂杆（4.1 m / 3.7 m）、腕部短杆、三指末端执行器与相机。`update(elapsed)` 用不同频率/相位的 `sin` 驱动 5 个关节，形成“巡检作业”式大范围动作。

### `src/station/Shenzhou.ts` / `Tianzhou.ts`

均为“对接面在原点、船体向 +X 延伸”的工厂函数，由 `Station` 负责摆位与旋转（天舟绕 Y 转 π 朝后）。

---

## 6. UI 层

### `src/ui/Hud.ts`

职责边界很清晰：**只操作 DOM，不碰相机与场景**。构造函数通过 `requireElement` 强校验 40+ 个元素，缺失即抛错（把“HTML 与 TS 契约不一致”变成启动期可见故障）。

六大子系统：

1. **标注 + 引线**：`bindStation()` 为每个热点生成 `.label` 按钮、SVG `polyline`、锚点 `circle`；`updateLabels(camera)` 每帧投影并排版。临时向量全部复用，并用 `LabelLayout` 缓存上次写入的 `left/top/points/锚点`，只在位置变化或显隐变化时写 DOM。
2. **纸质档案卡**：`select(hotspot)` 填充编号/中英文名/描述/三层讲解/规格，并切换 `app-is-focused`；`openHotspot(id)` 供深链接与快捷键复用。
3. **轨道遥测**：`setOrbit()` 更新高度/速度/周期/太阳 β/星下点/光照，并移动轨道小图上的站体点。
4. **任务面板**：`beginMission/updateMission/setMissionPaused/setMissionSpeed/endMission`。
5. **导览与加载**：`setTourMode/beginTourStep/setTourProgress/setTourPlaying`、`setLoadingProgress/finishLoading`。
6. **视图工具与状态**：`#share-link` / `#save-image` / `#toggle-fullscreen` 三个按钮把点击转发给 `onCopyLink/onSaveImage/onToggleFullscreen`，`showToast()` 写 `#toast`，`setFullscreen()` 同步全屏按钮文案；`setLabelsVisible()` 同时更新按钮、引线层与 `aria-pressed`，并通过 `onLabelsChange` 通知应用层；`activeModuleId` / `labelsShown` 供 URL 同步读取。

### `src/styles/main.css`

约 2336 行（其中 2018 行为非空）的单一全局样式表，按注释分区：设计令牌 → 氛围层 → 报头 → 遥测 → 标注 → 纸卡 → 对接面板 → 导览 → 尺度说明/视图工具 → 触摸提示 → 控制栏 → 舱段索引 → 加载页 → 异常页 → 入场 → 响应式。

设计令牌（`:root`）：

```css
--void: #050608;
--ink: #0c0d0f;
--bone: #ece4d5;
--bone-dim: rgba(236, 228, 213, 0.62);
--red: #c22a2c;
--red-deep: #9d1f22;
--gold: #b08a52;
--paper: #e9e0cf;
--edge: clamp(20px, 3.2vw, 48px);
--index-h: 108px;
```

响应式断点：`1181px`（恢复底部实时遥测条）、`1180px`（遥测收窄）、`1100px`、`860px`（平板竖屏）、`700px`（手机）、`430px`（极窄屏）；另有 `prefers-reduced-motion` 降级。

---

## 7. 页面骨架

`index.html` 内联了 HUD 的全部静态结构，TS 只负责填值：

- 装饰层：`.atmosphere`、`.grain`、`.spine`；
- 信息层：`.masthead`、`.telemetry`（含轨道小图 SVG）、`#labels` + `#label-lines`；
- 叙事层：`#module-card`、`#mission`、`#tour`、`#dossier`；
- 操作层：`.controls`、`.index`（底部舱段索引 + 滚动遥测条）；
- 状态层：`#loader`、`#error`、`#touch-hint`。

`#dossier` 里的尺度对照数据是静态文案（55 m 全站 / 39.5 m 737-800 / 28 m 篮球场 / 17.9 m 实验舱 / 16.6 m 核心舱 / 1.8 m 成年人），不参与三维计算；同一面板内还有 `.dossier__tools`（复制链接/保存画面/全屏）与 `.dossier__shortcuts` 快捷键说明，`#toast` 负责显示这些工具的执行结果。
