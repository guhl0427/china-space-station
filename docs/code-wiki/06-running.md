# 06 · 运行与构建

## 1. 环境要求

| 项       | 要求                                                                                   |
| -------- | -------------------------------------------------------------------------------------- |
| Node.js  | `>= 22.12.0`（`package.json` 的 `engines`）                                            |
| 包管理器 | npm（仓库含 `package-lock.json`）                                                      |
| 浏览器   | 支持 WebGL 2 的现代浏览器（Chrome / Edge / Safari 最新版）；不支持时显示 `#error` 面板 |
| 网络     | 开发/构建需要安装依赖；运行时不请求任何外部 CDN 或接口                                 |

---

## 2. 安装

```powershell
npm install
```

如需严格复现锁文件版本：

```powershell
npm ci
```

---

## 3. 常用命令

| 命令                   | 说明                                                     |
| ---------------------- | -------------------------------------------------------- |
| `npm run dev`          | 启动 Vite 开发服务器（`host: true`，端口 5173）          |
| `npm run build`        | 先 `tsc --noEmit` 类型检查，再 `vite build` 产出 `dist/` |
| `npm run preview`      | 本地预览构建产物                                         |
| `npm run typecheck`    | 仅类型检查（`tsc --noEmit`）                             |
| `npm run lint`         | ESLint（flat config，忽略 `dist`、`node_modules`）       |
| `npm test`             | Vitest 单次运行；当前 5 个测试文件 / 25 个用例           |
| `npm run format`       | Prettier 格式化全仓库                                    |
| `npm run format:check` | 校验格式（CI 可用）                                      |

开发服务器启动后：

```text
VITE v8.3.5  ready in ...
➜  Local:   http://localhost:5173/
➜  Network: http://<局域网 IP>:5173/
```

`server.host = true` 允许手机/平板通过局域网地址访问，便于验证触摸与窄屏布局。

---

## 4. 构建配置

### 4.1 `vite.config.ts`

```ts
export default defineConfig({
  base: './', // 产物使用相对路径，可部署到任意子目录
  server: { host: true, port: 5173 },
  build: { target: 'es2022', assetsInlineLimit: 0 },
});
```

- `base: './'`：`dist/index.html` 以相对路径引用 `assets/*`，也影响运行时 `./textures/...` 的解析。
- `target: 'es2022'`：可用顶层 `await`、类字段等现代语法。
- `assetsInlineLimit: 0`：所有资源独立成文件，便于缓存与替换。

### 4.2 构建产物

```text
dist/
├─ index.html
├─ favicon.svg
├─ textures/            # public/ 原样拷贝
└─ assets/
   ├─ index-<hash>.js
   └─ index-<hash>.css
```

产物为**纯静态站点**，无需 Node 服务端；但必须通过 HTTP(S) 访问（ES Module 与贴图请求在 `file://` 下会被浏览器拦截）。

### 4.3 部署示例（Nginx）

```nginx
server {
  listen 80;
  server_name example.com;
  root /var/www/tiangong/dist;

  location / {
    try_files $uri $uri/ /index.html;
  }

  # 带 hash 的静态资源可长缓存
  location /assets/ {
    expires 1y;
    add_header Cache-Control "public, immutable";
  }

  # 地球贴图体积较大，建议开启压缩与长缓存
  location /textures/ {
    expires 30d;
    add_header Cache-Control "public";
  }
}
```

---

## 5. TypeScript 与代码风格

`tsconfig.json` 的关键开关（修改代码时必须遵守）：

| 开关                                    | 影响                                                                                              |
| --------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `strict`                                | 全量严格检查                                                                                      |
| `noUnusedLocals` / `noUnusedParameters` | 未使用变量/参数直接报错                                                                           |
| `noUncheckedIndexedAccess`              | 索引访问结果为 `T \| undefined`，因此源码大量使用 `!`（如 `this.warpSteps[this.warpIndex]!`）     |
| `exactOptionalPropertyTypes`            | 可选属性不能显式赋 `undefined`（`CameraTween.onComplete` 因此声明为 `(() => void) \| undefined`） |
| `verbatimModuleSyntax`                  | 类型导入必须写 `import type`                                                                      |
| `moduleResolution: bundler`             | 允许导入 Three.js addons 的 `*.js` 路径                                                           |
| `noEmit`                                | 只做类型检查，产物交给 Vite                                                                       |

Prettier（`.prettierrc.json`）：单引号、尾逗号 `all`、100 列、2 空格缩进、分号。

ESLint（`eslint.config.js`）：`@eslint/js` recommended + `typescript-eslint` recommended + `eslint-config-prettier`；浏览器全局仅对 `src/**/*.ts` 生效，Node 全局对 `vite.config.ts` / `eslint.config.js` 生效。

---

## 6. 运行期行为说明

| 行为       | 细节                                                                                                                                                                                      |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 加载进度   | `Hud.setLoadingProgress` 分四段文案：建立轨道参考系 → 生成舱体表面材质 → 装配三舱 T 字构型 → 校准太阳翼对日姿态                                                                           |
| 加载兜底   | `start()` 设置 12 s 定时器，超时强制 `loaded = true`，避免贴图异常时卡在加载页                                                                                                            |
| 首帧预热   | `initialize()` 末尾执行 `post.render(0)`，在加载层仍遮挡时完成一次完整后期渲染，减少入场卡顿                                                                                              |
| 入场       | 3.4 s 推镜；`prefers-reduced-motion: reduce` 时跳过动画直接落位，且默认关闭自动环绕；URL 含合法深链接时直接应用目标视图，跳过推镜                                                         |
| 时间倍速   | 默认 ×1（真实时间）；`×60` 约 92.6 s 一圈轨道（约 1.5 分钟），`×600` 约 9 s 一圈；`暂停`（warp 0）冻结轨道相位、星下点、地影、机械臂巡检、云层漂移与太阳翼对日角，对接/导览/相机/后期照常 |
| 视图分享   | `#m=<id>&w=<0\|1\|60\|600>&l=<0\|1>&r=<0\|1>` 由 `history.replaceState` 同步；非法字段静默忽略                                                                                            |
| 空闲回全景 | 120 s 无交互（`document pointerdown`、`wheel`、`controls start` 都算交互）关闭纸卡并回全景                                                                                                |
| 视口变化   | 宽高比跨过 0.9 / 0.65 时自动切换 fov 并重置构图（仅在非补间状态）                                                                                                                         |
| 移动端     | 触摸提示 0.9 s 后出现、8.6 s 后消失；窄屏 fov 54 且全景机位外推 1.5 倍                                                                                                                    |

---

## 7. 性能注意事项

1. **贴图生成是主要启动成本**：舱体法线图 2048×1024 逐像素计算，已按每 64 行 `yieldToMain()` 切分；新增更大贴图时保持相同策略。
2. **像素比按画质档位**：`detectQuality()` 决定上限（低 1 / 中 1.5 / 高 2），连续低帧率时再由 `renderScale` 逐级下调，避免高 DPI 设备过载。
3. **后期 RT 为 HalfFloat**：MSAA 采样数（0 / 2 / 4）与 bloom 开关由画质档位决定，低端设备自动关闭 bloom 以降低显存与带宽压力。
4. **阴影只有一盏方向光**：`sunLight` 2048² 贴图，正交范围 ±48；新增投影光源会显著增加开销。
5. **标注布局每帧执行**：`Hud.updateLabels` 的尺寸读取已缓存到 `labelSize`（仅 resize 时重测），并复用临时向量、用 `labelLayout` 做变化检测，避免每帧强制重排与无谓的样式写入。
6. **逐帧零分配**：相机/HUD 的临时向量均为复用字段；新增每帧逻辑时不要 `new THREE.Vector3()`。

---

## 8. 故障排查

| 现象                                 | 可能原因                           | 处理                                                                                                  |
| ------------------------------------ | ---------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 页面只有加载页不消失                 | 地球贴图请求失败 / GPU 初始化异常  | 查看控制台 `资源加载失败：...`；12 s 后会自动进入                                                     |
| 直接显示“无法初始化三维场景”         | 浏览器不支持 WebGL 2，或初始化抛错 | 更换浏览器；查看控制台 `三维场景初始化失败` 的具体错误                                                |
| 控制台报 `Missing HUD element: #xxx` | `index.html` 缺少 `Hud` 必需元素   | 按 [05-dependencies.md](./05-dependencies.md#4-dom-契约) 补齐                                         |
| 标注位置错乱/引线指向空白            | 标注列安全区被新 HUD 元素挤压      | 检查 `.masthead` / `.telemetry` 高度与 `#labels` 的 `z-index`                                         |
| 放大后看不到空间站                   | 注视点钳制被移除或范围过小         | 保持 `TARGET_MIN/MAX` 与 `enablePan`、`zoomToCursor`                                                  |
| 聚焦后舱段被纸卡挡住                 | 纸卡避让的屏幕右向量算反           | 确认用 `target − position` 求 `forward` 后 `forward × camera.up`                                      |
| 太阳翼对日方向反了                   | `flipFaces` 与 `wingSign` 不一致   | 检查 `LargeSolarWingPair(..., isWentian)` 与 `userData.wingSign`                                      |
| 对接演示飞船跑出画面                 | 跟拍分支被用户操作打断             | 保持 `updateDirector` 每帧同步平移 `camera.position` 与 `controls.target`，不要用用户拖拽作为结束条件 |

---

## 9. 仓库状态与小工具目录

- `dev-server.log`：一次开发服务器启动日志（已 gitignore）。
- `.screenshots/`：调试截图目录（已 gitignore）。
- `.trae-html-share-packages/`：分享包产物（已 gitignore）。
- `dist/`：构建产物（已 gitignore）。

这些目录不参与源码构建，可安全删除。
