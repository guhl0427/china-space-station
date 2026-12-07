# 05 · 依赖关系

## 1. 第三方依赖

### 1.1 运行时依赖

| 包      | 版本       | 用途                                           |
| ------- | ---------- | ---------------------------------------------- |
| `three` | `^0.186.1` | 三维渲染、几何、材质、光照、贴图、控制器、后期 |

项目**没有**引入 React/Vue、状态管理、UI 组件库、物理引擎或动画库；所有交互与动画均为原生 DOM + 手写插值。

### 1.2 Three.js addons（从 `three/addons/*` 引入）

| 模块                                | 使用位置            | 用途                     |
| ----------------------------------- | ------------------- | ------------------------ |
| `controls/OrbitControls.js`         | `StationExperience` | 轨道相机控制             |
| `geometries/RoundedBoxGeometry.js`  | `parts.ts`          | 圆角盒（设备、舱门、梁） |
| `postprocessing/EffectComposer.js`  | `PostPipeline`      | 后期合成器               |
| `postprocessing/RenderPass.js`      | `PostPipeline`      | 场景渲染通道             |
| `postprocessing/ShaderPass.js`      | `PostPipeline`      | 自定义最终通道           |
| `postprocessing/UnrealBloomPass.js` | `PostPipeline`      | 泛光                     |
| `postprocessing/OutputPass.js`      | `PostPipeline`      | 色调映射/色彩空间输出    |

> `node_modules/.vite/deps` 中可见 `GTAOPass`、`BokehPass`、`CopyShader` 等预打包缓存，但源码并未引用，属于缓存残留。

### 1.3 开发依赖

| 包                                            | 版本                               | 用途                                       |
| --------------------------------------------- | ---------------------------------- | ------------------------------------------ |
| `vite`                                        | `^8.3.5`                           | 开发服务器与构建                           |
| `typescript`                                  | `~6.0.3`                           | 类型检查（`tsc --noEmit`）                 |
| `@types/three`                                | `^0.186.0`                         | Three.js 类型                              |
| `@types/node`                                 | `^26.6.5`                          | `vite.config.ts` / eslint 配置的 Node 类型 |
| `eslint` + `@eslint/js` + `typescript-eslint` | `^10.13.0` / `^10.0.1` / `^8.72.0` | 静态检查                                   |
| `eslint-config-prettier`                      | `^10.1.8`                          | 关闭与格式化冲突的规则                     |
| `prettier`                                    | `^3.9.10`                          | 代码格式化                                 |
| `globals`                                     | `^17.13.0`                         | ESLint 环境全局变量                        |

---

## 2. 模块依赖矩阵

`●` = 直接 import（含 `import type`）。

| 依赖方 ↓ / 被依赖 →      | three | three/addons | OrbitSim | Environment | PostPipeline | materials | textures | Station | Hud |
| ------------------------ | ----- | ------------ | -------- | ----------- | ------------ | --------- | -------- | ------- | --- |
| `main.ts`                |       |              |          |             |              |           |          |         |     |
| `app/StationExperience`  | ●     | ●            | ●        | ●           | ●            | ●         | ●        | ●       | ●   |
| `app/docking`            |       |              |          |             |              |           |          |         |     |
| `app/viewState`          |       |              |          |             |              |           |          |         |     |
| `orbit/OrbitSimulation`  | ●     |              |          |             |              |           |          |         |     |
| `scene/Environment`      | ●     |              |          |             |              |           | ●        |         |     |
| `scene/PostPipeline`     | ●     | ●            |          |             |              |           |          |         |     |
| `scene/materials`        | ●     |              |          |             |              |           | ●        |         |     |
| `scene/textures`         | ●     |              |          |             |              |           |          |         |     |
| `scene/RenderQuality`    |       |              |          |             |              |           |          |         |     |
| `station/Station`        | ●     |              |          |             |              | ●(type)   |          |         |     |
| `station/HullModule`     | ●     |              |          |             |              | ●         |          |         |     |
| `station/parts`          | ●     | ●            |          |             |              | ●(type)   | ●        |         |     |
| `station/LargeSolarWing` | ●     |              |          |             |              | ●(type)   |          |         |     |
| `station/SolarWing`      | ●     |              |          |             |              | ●(type)   |          |         |     |
| `station/RoboticArm`     | ●     |              |          |             |              | ●(type)   |          |         |     |
| `station/Shenzhou`       | ●     |              |          |             |              | ●         |          |         |     |
| `station/Tianzhou`       | ●     |              |          |             |              | ●         |          |         |     |
| `ui/Hud`                 | ●     |              | ●(type)  |             |              |           |          | ●(type) |     |

### 2.1 站体内部依赖

```text
Station
├─ HullModule ──► parts
├─ parts ──────► textures(createGlowTexture)
├─ LargeSolarWing ──► parts
├─ RoboticArm ─────► parts
├─ Shenzhou ───────► parts, SolarWing
└─ Tianzhou ───────► parts, SolarWing
```

注意：`LargeSolarWing` 与 `SolarWing` 是两套不同实现，不要混用：

- `LargeSolarWing`：站体 27 m 级柔性翼，局部 `+Y` 展开、`+Z` 为电池面法线；
- `SolarWing`：飞船翼，局部 `+Z` 展开、电池面 `+Y`。

### 2.2 类型依赖 vs 运行时依赖

- `Station`、`parts`、`HullModule`、`LargeSolarWing`、`SolarWing`、`RoboticArm` 都从 `materials.ts` 取 `StationMaterials` **类型**；其中 `HullModule`、`Shenzhou`、`Tianzhou` 还在运行时调用 `createNamePlateMaterial`。
- `Hud` 只 `import type` 引入 `OrbitTelemetry`、`Hotspot`、`Station`，因此 UI 层不会把 Three.js 场景代码拖进不必要的执行路径（但 `Hud` 自身仍 `import * as THREE` 用 `MathUtils`/`Vector3`）。
- `app/docking.ts`、`app/viewState.ts` 与 `scene/RenderQuality.ts` 不依赖任何外部包或场景模块：前两者是纯函数，`RenderQuality` 只读取浏览器能力。它们因此可以被 Vitest 直接导入，不需要 WebGL。

---

## 3. 静态资源依赖

| 资源                                  | 引用位置         | 加载方式                                                    | 说明                                        |
| ------------------------------------- | ---------------- | ----------------------------------------------------------- | ------------------------------------------- |
| `public/textures/earth_day_8k.jpg`    | `Environment.ts` | `TextureLoader(manager)`，`SRGBColorSpace`，`anisotropy 16` | 8192×4096 日面，4.6 MB                      |
| `public/textures/earth_day_4k.jpg`    | 同上             | 同上                                                        | 4096×2048 日面，1.5 MB（低档位/小纹理上限） |
| `public/textures/earth_clouds_8k.jpg` | 同上             | `NoColorSpace`（密度数据）+ `RedFormat`，`anisotropy 16`    | 8192×4096 云层密度，11.6 MB                 |
| `public/textures/earth_clouds_4k.jpg` | 同上             | 同上                                                        | 4096×2048 云层密度，3.4 MB                  |
| `public/textures/earth_normal_8k.png` | 同上             | `NoColorSpace`，`anisotropy 16`                             | 8192×4096 地形法线，9.1 MB（高档位）        |
| `public/textures/earth_normal_4k.png` | 同上             | 同上                                                        | 4096×2048 地形法线，2.1 MB                  |
| `public/textures/earth_night_4k.jpg`  | 同上             | `SRGBColorSpace`，`anisotropy 16`                           | 4096×2048 城市灯光，0.6 MB                  |
| `public/textures/earth_night_8k.jpg`  | 同上             | 同上                                                        | 8192×4096 城市灯光，1.1 MB（高档位）        |
| `public/textures/earth_water_4k.png`  | 同上             | `NoColorSpace` + `RedFormat`（陆地掩码），`anisotropy 16`   | 4096×2048 海陆掩码，0.5 MB                  |
| `public/favicon.svg`                  | `index.html`     | `<link rel="icon">`                                         | 站点图标                                    |

贴图来自 Solar System Scope（solarsystemscope.com），CC BY 4.0；城市灯光与海陆掩码由其夜光图、高光图改编，署名见 `index.html` 的「素材来源」。日面与云层在 `textureTier !== 'low'` 且 `renderer.capabilities.maxTextureSize >= 8192` 时用 8K，法线与夜面只在 `textureTier === 'high'` 时用 8K。

路径写作 `./textures/...`，配合 `vite.config.ts` 的 `base: './'`，构建后可直接部署到任意子路径。所有资产在 `dist/` 中保持独立文件（`assetsInlineLimit: 0`）。

其余材质贴图（舱体、金箔、电池、辐射器、旗帜、铭牌、警示纹、光晕、太阳、环境反射）**全部运行时用 Canvas 2D 生成**，不依赖网络请求。

---

## 4. DOM 契约

`Hud` 构造函数通过 `requireElement` 强校验以下元素；`index.html` 改结构时**必须同步**，否则启动即抛错。

### 4.1 必需 ID

| 分组     | 元素                                                                                                                                                                                                                                                            |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 容器     | `#app`                                                                                                                                                                                                                                                          |
| 标注     | `#labels`、`#label-lines`                                                                                                                                                                                                                                       |
| 档案卡   | `#module-card`、`#card-index`、`#card-title`、`#card-en`、`#card-desc`、`#card-specs`、`#card-narrative`、`#module-close`                                                                                                                                       |
| 加载     | `#loader`、`#loader-progress`、`#loader-percent`、`#loader-status`                                                                                                                                                                                              |
| 遥测     | `#mission-days`、`#utc-clock`、`#telemetry-altitude`、`#telemetry-velocity`、`#ticker-altitude`、`#ticker-velocity`、`#ticker-clock`、`#orbit-station-dot`、`#orbit-subpoint`、`#orbit-light`、`#orbit-period`、`#orbit-beta`、`#ticker-period`、`#ticker-beta` |
| 索引     | `#index-list`                                                                                                                                                                                                                                                   |
| 任务     | `#mission`、`#mission-vehicle`、`#mission-stage`、`#mission-distance`、`#mission-progress`、`#mission-timeline`、`#mission-desc`、`#mission-toggle`、`#mission-speed`、`#mission-cancel`、`#mission-live`                                                       |
| 控制栏   | `.controls`（容器）；按钮 `[data-action="orbit" \| "labels" \| "warp" \| "dock" \| "tour" \| "reset"]`（仅 orbit/warp/tour 被强校验）                                                                                                                           |
| 导览     | `#tour`、`#tour-counter`、`#tour-title`、`#tour-text`、`#tour-progress`、`#tour-toggle`、`[data-action="tour"]`                                                                                                                                                 |
| 说明面板 | `#dossier`、`#dossier-close`、所有 `[data-dossier-open]`                                                                                                                                                                                                        |
| 视图工具 | `#share-link`、`#save-image`、`#toggle-fullscreen`                                                                                                                                                                                                              |
| 提示     | `#touch-hint`、`#toast`、`#error-title`、`#error-body`                                                                                                                                                                                                          |

### 4.2 必需选择器（非 ID）

| 选择器                              | 使用方                           | 用途                                |
| ----------------------------------- | -------------------------------- | ----------------------------------- |
| `#scene`                            | `main.ts`                        | WebGL 画布                          |
| `#error`                            | `main.ts`                        | 初始化失败面板                      |
| `.controls__btn` + `dataset.action` | `Hud` 事件委托                   | 控制栏动作                          |
| `[data-tour]`                       | `Hud` 事件委托                   | `prev` / `next` / `toggle` / `exit` |
| `[data-dossier-open]`               | `Hud`                            | 打开尺度说明                        |
| `.masthead`、`.telemetry`           | `Hud.updateLabels`               | 计算标注列的安全顶部                |
| `#module-card`                      | `StationExperience.focusHotspot` | 读取纸卡实际宽度做相机避让          |

### 4.3 CSS class 契约

TS 侧通过 class 切换驱动样式，改 CSS 时需保持这些类名：

| class                              | 写入方                        | 语义                               |
| ---------------------------------- | ----------------------------- | ---------------------------------- |
| `is-done`                          | `Hud` / `main.ts`             | 加载页退场                         |
| `app-is-ready`                     | `Hud.finishLoading`           | 入场：HUD 元素淡入                 |
| `app-is-focused`                   | `Hud.select / clearSelection` | 聚焦舱段：遥测退场等布局变化       |
| `app-is-touring`                   | `Hud.setTourMode`             | 导览中隐藏常规控制栏               |
| `is-open`                          | `Hud`                         | 纸卡/任务/导览/说明面板展开        |
| `is-active`                        | `Hud`                         | 按钮、标注、索引项激活             |
| `is-visible`                       | `Hud.updateLabels`            | 标注入画                           |
| `is-left` / `is-right`             | `Hud.updateLabels`            | 标注所在列（决定引线方向）         |
| `is-off`                           | `Hud`                         | 标注层显隐                         |
| `is-paused`                        | `Hud`                         | 任务/导览暂停态                    |
| `is-eclipse`                       | `Hud.setOrbit`                | 地影状态文字变暗                   |
| `is-done` / `is-current`           | `Hud.updateMission`           | 任务时间轴刻度状态                 |
| `dossier__tools` / `dossier__tool` | `index.html`                  | “尺度与数据”面板的视图工具行与按钮 |
| `dossier__shortcuts`               | `index.html`                  | 快捷键说明区                       |
| `toast` + `is-visible`             | `Hud.showToast`               | 工具结果提示的显隐                 |
| `kbd`                              | `index.html`                  | 快捷键键帽样式                     |

---

## 5. 未使用导出

当前源码已无未使用导出：2026-11 清理了 `station/parts.ts` 的 `applyShadow` 与 `createLatticeBeam`、`station/HullModule.ts` 的 `createDockingAdapter`、`ui/Hud.ts` 的 `failLoading`、`orbit/OrbitSimulation.ts` 的 `sunlit` getter 与 `scene/Environment.ts` 的 `scaleDisclosure`。错误兜底统一由 `main.ts` 的 `showError` 处理，阴影设置改由 `Station` 构造期一次遍历完成；若未来需要复用这些构件，可从 Git 历史恢复。

---

## 6. 耦合风险提示

1. **`StationExperience` 是唯一编排点**：新增全局行为（例如“舱内漫游”）应在这里加状态，而不是在 `Hud` 里直接操作相机。
2. **`Hud` 与 `index.html` 是硬契约**：新增 HUD 字段必须同时改 HTML、`Hud` 的字段声明与 CSS。
3. **`Station.hotspots` 与 HUD/导览共享**：新增舱段时需要同时补 `anchor`、`focusDistance`、`viewFrom` 与 `info`，否则导览与标注会缺项。
4. **太阳翼 `sign` 与 `flipFaces` 成对出现**：只改一处会导致对日方向反 180°。
5. **`#module-card` 宽度参与相机计算**：改纸卡宽度/断点会直接改变聚焦构图，需要在窄屏下回归验证“舱段不被推到纸卡背后”。
