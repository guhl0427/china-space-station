# 天宫在轨档案深化 Spec

## Why

项目核心三维建模、轨道光照、太阳翼对日、对接演示与导览叙事已经完整，`typecheck / lint / test / build` 当前全部通过。但深度复盘发现一批“已埋好接口却未闭环”“缺少入口”“存在每帧浪费”“文档与实现漂移”的问题：

| 类别     | 复盘发现                                                                                                                                                       | 涉及位置                                                                                                                                                                                                | 影响                                   |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| 半成品   | 底部遥测条 `#index__ticker` 的 DOM 与 `Hud.setOrbit` 更新逻辑都已存在，但 CSS 中 `.index__ticker { display: none }` 且没有任何断点恢复，整套底部遥测永远不可见 | `index.html`、[main.css](file:///d:/guhl/vibe-design/trae/china-space-station/src/styles/main.css#L1491-L1501)、[Hud.ts](file:///d:/guhl/vibe-design/trae/china-space-station/src/ui/Hud.ts#L289-L317)  | 已完成的功能被静默隐藏                 |
| 观测缺口 | `OrbitSimulation` 已计算 `period` 与 `beta`，但 HUD 只展示高度、速度、星下点、光照，轨道周期与太阳 β 角没有露出                                                | [OrbitSimulation.ts](file:///d:/guhl/vibe-design/trae/china-space-station/src/orbit/OrbitSimulation.ts#L41-L58)、[Hud.ts](file:///d:/guhl/vibe-design/trae/china-space-station/src/ui/Hud.ts#L289-L317) | 用户无法判断当前轨道阶段与地影风险     |
| 时间控制 | `warpSteps = [1, 60, 600]`，只能加速，不能暂停；暂停时轨道、云层、机械臂、太阳翼应一起冻结                                                                     | [StationExperience.ts](file:///d:/guhl/vibe-design/trae/china-space-station/src/app/StationExperience.ts#L172-L175)                                                                                     | 无法停在某个光照/相位观察细节          |
| 分享缺失 | 没有 URL 状态，无法把“天和核心舱 + 60 倍时间 + 关闭标注”这一视图发给别人，刷新后回到默认全景                                                                   | 全局                                                                                                                                                                                                    | 科普内容不可分享、不可复现             |
| 工具缺失 | 没有截图、全屏、复制链接入口；键盘只支持 canvas 聚焦后的方向键/加减/0，没有全局快捷键                                                                          | [StationExperience.ts](file:///d:/guhl/vibe-design/trae/china-space-station/src/app/StationExperience.ts#L538-L584)                                                                                     | 展馆/教学场景操作成本高                |
| 性能     | `Hud.updateLabels` 每个热点每帧执行 `this.worldPosition.clone().sub(...)` 产生临时向量；每帧无条件 `classList.add` 与样式写入                                  | [Hud.ts](file:///d:/guhl/vibe-design/trae/china-space-station/src/ui/Hud.ts#L514-L672)                                                                                                                  | 7 个热点 × 60 fps 的持续分配与样式抖动 |
| 死代码   | `applyShadow`、`createLatticeBeam`、`createDockingAdapter`、`Hud.failLoading`、`OrbitSimulation.sunlit`、`SpaceEnvironment.scaleDisclosure` 无调用点           | `station/parts.ts`、`station/HullModule.ts`、`ui/Hud.ts`、`orbit/OrbitSimulation.ts`、`scene/Environment.ts`                                                                                            | 增加维护成本与文档噪音                 |
| 文档漂移 | Code Wiki 仍称“不显式释放几何体/材质/贴图”，但 `Station / Environment / PostPipeline / Hud` 已实现 `dispose()`；未使用导出清单也与删除后的代码不一致           | `docs/code-wiki/01-architecture.md`、`05-dependencies.md`、`03-api-core.md`、`04-api-scene.md`                                                                                                          | 后续开发者被误导                       |
| 测试面窄 | 只有 `OrbitSimulation.test.ts` 与 `dimensions.test.ts` 共 11 个断言，没有覆盖对接时序、画质档位、URL 状态                                                      | `src/**/*.test.ts`                                                                                                                                                                                      | 新功能缺少回归保护                     |

## What Changes

- **恢复并扩展底部遥测条**：宽屏显示 ALT / VEL / INC / PER / β / UTC；同时把轨道周期与太阳 β 角补进轨道示意小图的读出区，窄屏也能看到。
- **增加时间暂停**：时间按钮循环 `×1 → ×60 → ×600 → 暂停`，暂停时冻结轨道相位、机械臂巡检、云层漂移与太阳翼跟踪。
- **增加可分享视图深链接**：URL hash 记录 `舱段 / 时间倍速 / 标注开关 / 自动环绕开关`，加载时恢复；提供“复制链接”工具。
- **增加视图工具**：尺度说明面板内提供“复制链接 / 保存三维画面 / 全屏查看”三个入口，并给出操作结果提示。
- **增加全局键盘快捷键**：`1–7` 聚焦舱段、`O` 环绕、`L` 标注、`W` 时间、`T` 导览、`D` 对接、`R` 重置、`S` 截图、`C` 复制链接、`F` 全屏、`Space` 暂停/继续、`Esc` 关闭浮层。
- **优化 HUD 标注渲染**：消除每帧向量分配，新增可见性与位置变化判断，只在必要时写 DOM。
- **清理死代码**：删除上述 6 个无调用点的导出/字段，并同步类型与文档。
- **补测试与文档**：为对接时序、URL 状态、画质档位、整圈轨道推进补单元测试；更新 README 与 Code Wiki。

## Impact

- Affected specs: 轨道遥测、时间控制、视图分享、键盘交互、HUD 性能、代码质量、开发文档。
- Affected code:
  - `index.html`、`src/styles/main.css`
  - `src/app/StationExperience.ts`
  - `src/ui/Hud.ts`
  - `src/orbit/OrbitSimulation.ts`
  - `src/scene/Environment.ts`、`src/scene/RenderQuality.ts`
  - `src/station/parts.ts`、`src/station/HullModule.ts`
  - 新增：`src/app/docking.ts`、`src/app/viewState.ts` 及对应测试
  - `README.md`、`docs/code-wiki/*`
- 不引入新运行时依赖，不新增外部模型或音频资源。

## 不在本次范围

- 音频旁白 / 音效、国际化、PWA 离线、地面轨迹世界地图、舱段剖视或爆炸视图、真实测控数据接入、外部模型资源。
- 上述内容留作后续独立 spec，避免本次范围失控。

## ADDED Requirements

### Requirement: 轨道周期与太阳 β 角可见

系统 SHALL 在 HUD 中展示当前轨道周期（分钟）与太阳 β 角（度），并在仿真推进时持续更新。

#### Scenario: 宽屏底部遥测条

- **WHEN** 视口宽度大于 1180 px 且场景已加载
- **THEN** 底部索引栏显示 `ALT / VEL / INC / PER / β / UTC`，其中 `PER` 与 `β` 随 `OrbitTelemetry` 更新

#### Scenario: 窄屏轨道小图

- **WHEN** 视口宽度不足以显示底部遥测条
- **THEN** 右上角轨道示意小图的读出区仍显示 `周期` 与 `太阳 β` 两行数值

#### Scenario: 数值更新节流

- **WHEN** 仿真以 ×600 运行
- **THEN** 文字读数仍按既有 400 ms 节流刷新，不产生每帧 DOM 写入

### Requirement: 轨道时间暂停

系统 SHALL 允许用户暂停/继续轨道时间演化，暂停时所有与仿真时间相关的视觉状态冻结。

#### Scenario: 循环到暂停

- **WHEN** 用户连续点击“时间”按钮直到进入暂停态
- **THEN** 按钮显示“时间 暂停”，轨道相位、星下点、地影状态、机械臂巡检、云层漂移与太阳翼对日角停止变化

#### Scenario: 恢复

- **WHEN** 用户在暂停态再次点击“时间”按钮
- **THEN** 时间恢复到 ×1 继续演化，按钮显示“时间 ×1”

#### Scenario: 快捷键暂停

- **WHEN** 用户在没有对接/导览任务时按下 `Space`
- **THEN** 时间在暂停与上一个非零倍速之间切换

### Requirement: 可分享视图深链接

系统 SHALL 将当前视图状态编码到 URL hash，并在页面加载时恢复。

#### Scenario: 恢复到舱段

- **WHEN** 用户打开 `#m=tianhe&w=60&l=0&r=0`
- **THEN** 页面跳过入场推镜，直接聚焦天和核心舱并打开档案卡，时间设为 ×60、标注关闭、自动环绕关闭

#### Scenario: 同步到地址栏

- **WHEN** 用户点击舱段标注、切换标注/环绕/时间
- **THEN** 地址栏 hash 通过 `history.replaceState` 更新，不新增历史记录

#### Scenario: 非法参数

- **WHEN** hash 中的舱段 id 不存在或倍速不在允许集合内
- **THEN** 系统忽略非法字段并使用默认值，不抛错、不白屏

### Requirement: 视图工具

系统 SHALL 在“尺度与数据”面板中提供复制链接、保存三维画面、全屏查看三个工具，并对结果给出非阻塞提示。

#### Scenario: 复制链接

- **WHEN** 用户点击“复制链接”
- **THEN** 当前完整 URL 写入剪贴板，并显示“链接已复制”提示；剪贴板不可用时提示手动复制

#### Scenario: 保存画面

- **WHEN** 用户点击“保存三维画面”
- **THEN** 浏览器下载当前 WebGL 画面为 PNG，文件名包含 `tiangong` 与时间戳

#### Scenario: 全屏

- **WHEN** 用户点击“全屏查看”
- **THEN** 页面进入全屏；再次点击退出全屏；浏览器不支持时给出提示而不报错

### Requirement: 全局键盘快捷键

系统 SHALL 在页面级别提供键盘快捷键，并避免干扰输入框、带修饰键的浏览器快捷键与按钮原生行为。

#### Scenario: 聚焦舱段

- **WHEN** 用户按下 `1`–`7`
- **THEN** 聚焦对应序号的舱段并打开档案卡

#### Scenario: 快捷操作

- **WHEN** 用户按下 `O / L / W / T / D / R / S / C / F`
- **THEN** 分别执行自动环绕、标注、时间、导览、对接、重置、截图、复制链接、全屏

#### Scenario: 不抢占输入

- **WHEN** 焦点位于 `input / textarea / select / contenteditable`，或用户按下 `Ctrl / Meta / Alt` 组合键
- **THEN** 系统不处理快捷键

### Requirement: HUD 标注渲染优化

系统 SHALL 在不改变标注布局结果的前提下，消除 `Hud.updateLabels` 的每帧临时向量分配，并避免对未变化的元素重复写样式。

#### Scenario: 静止观察

- **WHEN** 相机与模型相对位置不变
- **THEN** 标注层不重复写入未变化的 `left / top / points / cx / cy`

#### Scenario: 连续旋转

- **WHEN** 用户持续拖拽旋转
- **THEN** 标注仍逐帧跟随，位置变化超过阈值时才写 DOM

### Requirement: 测试与文档同步

系统 SHALL 为新增纯逻辑补充单元测试，并更新与实现不一致的文档。

#### Scenario: 测试通过

- **WHEN** 执行 `npm test`
- **THEN** 原有 11 个断言与新增断言全部通过

#### Scenario: 文档一致

- **WHEN** 开发者阅读 `docs/code-wiki/01-architecture.md` 与 `05-dependencies.md`
- **THEN** 资源释放说明与未使用导出清单与当前代码一致

## MODIFIED Requirements

### Requirement: 时间倍速控制

时间按钮 SHALL 在原 `×1 / ×60 / ×600` 基础上增加“暂停”状态，默认仍为 `×1`；暂停态在按钮上显示为“时间 暂停”，并参与 URL 状态同步。

### Requirement: 底部舱段索引遥测

底部索引栏 SHALL 在大屏断点（`min-width: 1181px`）显示 `#index__ticker`，替代原先被永久隐藏的行为；窄屏继续隐藏，避免与索引项争夺空间。

## REMOVED Requirements

### Requirement: 未使用导出与字段

**Reason**: 这些导出/字段没有调用点，保留只会增加阅读成本，并与 Code Wiki 的“未使用清单”产生重复维护。

**Migration**: 删除 `station/parts.ts` 的 `applyShadow` 与 `createLatticeBeam`、`station/HullModule.ts` 的 `createDockingAdapter`、`ui/Hud.ts` 的 `failLoading`、`orbit/OrbitSimulation.ts` 的 `sunlit` getter、`scene/Environment.ts` 的 `scaleDisclosure`。若未来需要复用，从 Git 历史恢复即可。
