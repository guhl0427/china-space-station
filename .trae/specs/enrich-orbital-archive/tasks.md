# Tasks

- [x] Task 1: 补全轨道遥测展示
  - [x] SubTask 1.1: 在 `index.html` 的轨道示意小图读出区新增 `#orbit-period` 与 `#orbit-beta`，在底部 `#index__ticker` 新增 `#ticker-period` 与 `#ticker-beta`
  - [x] SubTask 1.2: 在 `Hud.setOrbit` 中按既有 400 ms 节流同步周期与 β 角，保持一位小数
  - [x] SubTask 1.3: 在 `main.css` 增加 `min-width: 1181px` 断点让 `.index__ticker` 显示；调整宽屏索引栏布局，避免与提示/链接重叠
  - [x] SubTask 1.4: 运行 `npm run typecheck` 与 `npm run build` 验证

- [x] Task 2: 增加时间暂停与仿真冻结
  - [x] SubTask 2.1: 将 `warpSteps` 调整为 `[0, 1, 60, 600]`，默认索引指向 ×1；`Hud.setWarp(0)` 显示“时间 暂停”并保持激活态
  - [x] SubTask 2.2: 在 `StationExperience` 中拆分“渲染时间”与“仿真时间”，暂停时不推进 `OrbitSimulation`、机械臂、云层与太阳翼
  - [x] SubTask 2.3: 新增 `Space` 快捷键在暂停与上一个非零倍速之间切换
  - [x] SubTask 2.4: 运行 `npm run typecheck` 与 `npm test` 验证

- [x] Task 3: 增加视图深链接
  - [x] SubTask 3.1: 新增 `src/app/viewState.ts`，实现 `parseViewState(hash, validModuleIds)` 与 `serializeViewState(state)`，校验舱段 id、倍速集合与布尔值
  - [x] SubTask 3.2: `StationExperience` 在首帧读取 hash：有舱段时跳过入场推镜并直接聚焦，否则保持原入场；应用倍速、标注、环绕
  - [x] SubTask 3.3: 在舱段选择/关闭、倍速、标注、环绕变化时用 `history.replaceState` 同步 hash，不新增历史记录
  - [x] SubTask 3.4: 为 `Hud` 增加公开的 `openHotspot(id)`、`setLabelsVisible(visible)` 方法，供深链接与快捷键复用
  - [x] SubTask 3.5: 运行 `npm run typecheck` 与 `npm test` 验证

- [x] Task 4: 增加视图工具（复制链接 / 截图 / 全屏）
  - [x] SubTask 4.1: 在 `#dossier` 内新增工具行与 `#toast` 提示元素；CSS 保证桌面与窄屏不溢出
  - [x] SubTask 4.2: `Hud` 暴露 `showToast`、工具按钮回调；`StationExperience` 实现复制链接、PNG 下载、全屏切换
  - [x] SubTask 4.3: 截图前先渲染一帧并读取 canvas；为 `WebGLRenderer` 开启 `preserveDrawingBuffer`，确认下载画面非空白
  - [x] SubTask 4.4: 全屏失败与剪贴板失败时给出提示，不抛出未捕获异常
  - [x] SubTask 4.5: 运行 `npm run typecheck`、`npm run lint` 与 `npm run build` 验证

- [x] Task 5: 增加全局键盘快捷键
  - [x] SubTask 5.1: 在 `StationExperience` 注册页面级 `keydown`，忽略输入框、`contenteditable` 与 `Ctrl/Meta/Alt` 组合键
  - [x] SubTask 5.2: 实现 `1–7` 舱段聚焦与 `O/L/W/T/D/R/S/C/F/Space/Esc` 动作，复用现有状态机方法
  - [x] SubTask 5.3: 在 `#dossier` 增加快捷键说明与 `kbd` 样式，保证可发现
  - [x] SubTask 5.4: 检查与 `Hud` 的 Escape 处理、按钮原生 Space 行为不冲突
  - [x] SubTask 5.5: 运行 `npm run typecheck` 与 `npm run lint` 验证

- [x] Task 6: 优化 HUD 标注渲染
  - [x] SubTask 6.1: 用复用的临时向量替代 `Hud.updateLabels` 中每个热点的 `clone().sub(...)`
  - [x] SubTask 6.2: 记录每个标注的可见状态与上次写入位置，仅在可见性变化或坐标变化超过阈值时写 `classList` 与样式
  - [x] SubTask 6.3: 保持左侧列排序、避让底栏、选中舱段隐藏其余引线等既有行为不变
  - [x] SubTask 6.4: 运行 `npm run typecheck`、`npm run lint` 与 `npm run build` 验证

- [x] Task 7: 清理死代码并补齐测试
  - [x] SubTask 7.1: 删除 `applyShadow`、`createLatticeBeam`、`createDockingAdapter`、`failLoading`、`sunlit`、`scaleDisclosure`
  - [x] SubTask 7.2: 新增 `src/app/docking.ts`，抽出 `DOCKING_STAGES`、`dockingSeparationAt`、`dockingStageIndexAt` 与缓动函数，`StationExperience` 改为引用
  - [x] SubTask 7.3: 新增 `src/app/docking.test.ts`，覆盖各阶段边界与分离距离
  - [x] SubTask 7.4: 新增 `src/app/viewState.test.ts`，覆盖合法/非法 hash 与序列化
  - [x] SubTask 7.5: 从 `RenderQuality.ts` 抽出可测试的 `qualityFor`，新增 `RenderQuality.test.ts` 覆盖三档
  - [x] SubTask 7.6: 扩展 `OrbitSimulation.test.ts`，覆盖整圈推进的数值有限性、纬度/经度/β/光照范围
  - [x] SubTask 7.7: 运行 `npm test`、`npm run typecheck` 与 `npm run lint` 验证

- [x] Task 8: 同步 README 与 Code Wiki
  - [x] SubTask 8.1: README 更新操作说明、功能表与目录结构（时间暂停、快捷键、分享/截图/全屏、周期/β 遥测）
  - [x] SubTask 8.2: 修正 `docs/code-wiki/01-architecture.md` 的资源释放说明
  - [x] SubTask 8.3: 更新 `03-api-core.md`、`04-api-scene.md`、`05-dependencies.md` 中已删除的导出与新增方法
  - [x] SubTask 8.4: 运行 `npm run format:check`（必要时先 `npm run format`）与 `npm run build` 最终验证

# Task Dependencies

- Task 3 依赖 Task 2（URL 需要编码暂停后的倍速状态）
- Task 4 依赖 Task 3（复制链接需要最新视图状态）
- Task 5 依赖 Task 2、Task 3、Task 4（快捷键需要复用暂停、深链接与工具动作）
- Task 7.2 依赖 Task 2（对接阶段与暂停逻辑已稳定）
- Task 7.4 依赖 Task 3（`viewState.ts` 已存在）
- Task 8 依赖 Task 1–7 全部完成
- Task 1 与 Task 6 可并行；Task 2 与 Task 6 可并行
