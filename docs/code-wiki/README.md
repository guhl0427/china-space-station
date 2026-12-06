# 中国空间站（天宫）· Code Wiki

> 一个基于 Three.js 的中国空间站（天宫）在轨构型实时三维科普档案：真实尺度建模、真实轨道驱动的光照与地影、太阳翼对日跟踪、交会对接演示、导览式讲解与工程档案风 HUD。

本 Wiki 面向需要阅读、修改或扩展该项目的开发者，覆盖：整体架构、模块职责、关键类与函数、依赖关系、运行与构建方式。

---

## 1. 项目速览

| 项目     | 内容                                                                                        |
| -------- | ------------------------------------------------------------------------------------------- |
| 名称     | `tiangong-space-station`                                                                    |
| 版本     | 1.0.0（`private`）                                                                          |
| 类型     | 纯前端单页三维可视化（无后端）                                                              |
| 渲染     | Three.js `^0.186.1` + WebGL2                                                                |
| 构建     | Vite `^8.3.5`（`base: './'`）                                                               |
| 语言     | TypeScript `~6.0.3`（`strict` + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`） |
| 样式     | 原生 CSS（`src/styles/main.css`），工程档案风设计令牌                                       |
| 入口     | `index.html` → `#scene` 画布 → `src/main.ts`                                                |
| 比例约定 | **1 场景单位 = 1 米**（`docs` 中“尺度与数据”面板亦声明此口径）                              |

---

## 2. 文档导航

| 文档                                       | 内容                                                               |
| ------------------------------------------ | ------------------------------------------------------------------ |
| [01-architecture.md](./01-architecture.md) | 分层架构、初始化时序、逐帧数据流、相机/交互状态机、核心设计约束    |
| [02-modules.md](./02-modules.md)           | 目录结构与逐模块职责、导出清单、调用关系                           |
| [03-api-core.md](./03-api-core.md)         | 入口、`StationExperience`、`OrbitSimulation`、`Hud` 的类与函数说明 |
| [04-api-scene.md](./04-api-scene.md)       | 环境、后期管线、材质/贴图、`Station` 与全部站体建模模块            |
| [05-dependencies.md](./05-dependencies.md) | 第三方依赖、模块依赖矩阵、静态资源、DOM 契约、未使用导出           |
| [06-running.md](./06-running.md)           | 环境要求、开发/构建/预览/校验命令、构建产物、故障排查              |

---

## 3. 源码目录

```text
china-space-station/
├─ index.html                      # 单页骨架：HUD 全部静态 DOM + #scene 画布
├─ package.json                    # 依赖与脚本
├─ vite.config.ts                  # base './'、port 5173、target es2022
├─ tsconfig.json                   # 严格模式编译配置
├─ eslint.config.js                # flat config（js + typescript-eslint + prettier）
├─ .prettierrc.json                # 单引号 / 100 列 / 尾逗号
├─ public/
│  ├─ favicon.svg
│  └─ textures/                    # 地球四张贴图（day / night / clouds / specular）
├─ src/
│  ├─ main.ts                      # 应用入口：创建 StationExperience 并启动
│  ├─ vite-env.d.ts
│  ├─ app/
│  │  └─ StationExperience.ts       # 总编排：渲染器/相机/状态机/对接/导览
│  ├─ orbit/
│  │  └─ OrbitSimulation.ts         # 轨道力学、太阳星历、地影、星下点
│  ├─ scene/
│  │  ├─ Environment.ts             # 地球/大气/星空/灯光/环境反射
│  │  ├─ PostPipeline.ts            # EffectComposer 后期链路
│  │  ├─ materials.ts               # 材质库（StationMaterials）
│  │  └─ textures.ts                # Canvas 程序化贴图生成
│  ├─ station/
│  │  ├─ Station.ts                 # 站体总装 + 热点数据 + 太阳翼跟踪
│  │  ├─ HullModule.ts              # 通用舱段蒙皮生成器
│  │  ├─ parts.ts                   # 几何零件工厂（圆柱/环/桁架/对接机构…）
│  │  ├─ LargeSolarWing.ts          # 27 m 级双翼柔性太阳翼
│  │  ├─ SolarWing.ts               # 飞船用两段式太阳翼
│  │  ├─ RoboticArm.ts              # 七自由度机械臂
│  │  ├─ Shenzhou.ts                # 神舟载人飞船
│  │  └─ Tianzhou.ts                # 天舟货运飞船
│  ├─ styles/
│  │  └─ main.css                   # 全部 UI 样式与响应式断点
│  └─ ui/
│     └─ Hud.ts                     # HUD 控制器：标注/纸卡/任务/导览/加载
└─ dist/                            # vite build 产物（已 gitignore）
```

---

## 4. 一分钟理解数据流

```text
main.ts
  └─ new StationExperience(canvas)
       ├─ 构造：WebGLRenderer / PerspectiveCamera / OrbitControls / Hud / LoadingManager
       ├─ initialize()：材质 → Station → SpaceEnvironment → PostPipeline → 着色器预编译
       └─ start()：requestAnimationFrame(animate)

每帧 animate(timestamp)：
  OrbitSimulation.advance()          → 太阳方向 / 日照系数 / 星下点 / 地球自转累计角
  Station.update()                   → 机械臂姿态 + 太阳翼单轴对日
  SpaceEnvironment.update()          → 地球/大气/太阳灯/补光/太阳精灵
  Hud.setOrbit()                     → 遥测读数（文字 400 ms 节流）
  updateDocking / updateTour / updateIdleRestore
  updateDirector 或 CameraTween 或 OrbitControls
  Hud.updateLabels(camera)           → 舱段标注投影 + SVG 引线布局
  PostPipeline.render()              → Render → Bloom → Output → 色散/暗角/颗粒
```

---

## 5. 主要交互入口

| UI                  | 触发                     | 行为                                      |
| ------------------- | ------------------------ | ----------------------------------------- |
| 自动环绕            | `[data-action="orbit"]`  | 开/关 `OrbitControls.autoRotate`          |
| 结构标注            | `[data-action="labels"]` | 显隐 `#labels` 与 `#label-lines`          |
| 时间 ×1/×60/×600    | `[data-action="warp"]`   | 循环 `warpSteps`，驱动轨道演化速度        |
| 对接演示            | `[data-action="dock"]`   | 神舟/天舟交替演出 28 s 交会对接，镜头跟拍 |
| 导览                | `[data-action="tour"]`   | 8 镜自动巡览（整体→逐舱→翼/臂→飞船→对接） |
| 重置视角            | `[data-action="reset"]`  | 平滑回到全景（对接中不抢镜）              |
| 舱段标注 / 舱段索引 | 动态按钮                 | 选中舱段 → 相机聚焦 + 展开纸质档案卡      |
| 尺度与数据          | `[data-dossier-open]`    | 打开尺度对照与数据口径说明                |

更细的状态机与优先级见 [01-architecture.md](./01-architecture.md#5-相机与交互状态机)。
