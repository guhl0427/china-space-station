# 04 · 关键类与函数（场景与站体层）

本文覆盖 `src/scene/*` 与 `src/station/*`。核心编排与 HUD 见 [03-api-core.md](./03-api-core.md)。

---

## 1. `class SpaceEnvironment`

`src/scene/Environment.ts`。构造参数：`(scene, renderer, manager, shadowMapSize = 2048, textureTier: QualityTier = 'high')`。

### 1.1 常量

| 常量                                      | 值                 | 说明                                                                 |
| ----------------------------------------- | ------------------ | -------------------------------------------------------------------- |
| `EARTH_RADIUS`                            | `6000`             | 场景中的地球半径（约 1/1000 构图缩放，仅站体为 1:1，需在文案中披露） |
| `EARTH_CENTER`                            | `(0, -6980, -300)` | 地球球心，使地平线落在画面下方                                       |
| `EARTH_VERTEX / EARTH_FRAGMENT`           | GLSL               | 地球表面着色器                                                       |
| `ATMOSPHERE_VERTEX / ATMOSPHERE_FRAGMENT` | GLSL               | 大气边缘散射                                                         |

### 1.2 公开成员

| 成员           | 类型               | 说明                                             |
| -------------- | ------------------ | ------------------------------------------------ |
| `sunDirection` | `Vector3`          | 当前太阳方向（世界坐标），构造时为单位化设计方位 |
| `sunLight`     | `DirectionalLight` | 主光源，初始强度 4.2                             |

### 1.3 构造过程

1. `scene.background = 0x010308`。
2. 用 `TextureLoader(manager)` 加载地球贴图（`anisotropy = 16`）：日面 `earth_day_{8k,4k}.jpg`（sRGB）、云层 `earth_clouds_{8k,4k}.jpg`（线性 + `RedFormat`）、地形法线 `earth_normal_{8k,4k}.png`、夜面灯光 `earth_night_{8k,4k}.jpg`（sRGB）、海陆掩码 `earth_water_4k.png`（线性 + `RedFormat`）。日面与云层是否用 8K 由构造参数 `textureTier` 与 `renderer.capabilities.maxTextureSize` 共同决定，法线与夜面只在 `textureTier === 'high'` 时用 8K。
3. 细节噪声体 `createDetailNoiseVolume()`（`textures.ts`）：64³ 可平铺三维值噪声，着色器按多个尺度采样，补充贴图分辨率之外的细节。
4. 地球 `SphereGeometry(6000, 160, 96)` + 自定义着色器；放在 `earthPivot`（位置 = `EARTH_CENTER`）内，朝向由星下点逐帧决定。
5. 大气：内外两层 `BackSide` + `AdditiveBlending` + `depthWrite: false` 球壳（1.012R / 1.048R），含晨昏线暖色与朝向太阳的前向散射。
6. 星空：`createStars()` 四层自定义 `Points` 着色器（暗星、中星、亮星与银河带），逐星控制大小、亮度与色温，固定种子 LCG。
7. 灯光：

| 灯光         | 颜色                  | 强度 | 用途                                                                         |
| ------------ | --------------------- | ---- | ---------------------------------------------------------------------------- |
| `sunLight`   | `0xfff2de`            | 4.2  | 唯一投影光；阴影贴图 2048²，正交范围 ±48，`bias -0.0003`，`normalBias 0.025` |
| `earthshine` | `0x8db4d6`            | 0.32 | 地球反照冷色补光                                                             |
| `rimLight`   | `0x9dc6ee`            | 0.55 | 逆光轮廓光                                                                   |
| `panelFill`  | `0x7fa6cf`            | 0.28 | 相机方向弱补光，抬起背光翼面                                                 |
| `hemisphere` | `0x7aa6c8 / 0x0a1014` | 0.1  | 半球环境光                                                                   |

8. 环境反射：`createEnvironmentTexture(sunDirection)` → `PMREMGenerator.fromEquirectangular()` → `scene.environment`，`environmentIntensity = 0.6`。
9. 太阳精灵：位置 = 太阳方向 × 21000，缩放 2100，加法混合，`toneMapped: false`。

### 1.4 `update(elapsed, sunDirection, sunlight, subpoint)`

| 参数           | 说明                                                        |
| -------------- | ----------------------------------------------------------- |
| `elapsed`      | 真实运行秒数，驱动云层缓慢漂移（`uTime`）；暂停时使用冻结值 |
| `sunDirection` | 世界坐标太阳方向（来自 `OrbitSimulation.sunScene`）         |
| `sunlight`     | 日照系数 0..1（来自 `sunRadiance`）                         |
| `subpoint`     | 星下点 `{ latitude, longitude }`（度），决定地球朝向        |

逐帧行为：

- 按星下点求地球本地单位向量，再与地心指向站体的方向做 `setFromUnitVectors`，写入 `earthPivot.quaternion`；
- 地球与大气着色器的 `uSunDirection` 同步；
- 太阳灯/太阳精灵绕站体按方向重定位；地球反照补光跟随太阳水平分量反向偏移；
- 强度随日照插值（`lit = clamp(sunlight,0,1)`）：

```text
sunLight     = 0.06 + lit × 4.14
earthshine   = 0.46 − lit × 0.14
rimLight     = 0.78 − lit × 0.23
panelFill    = 0.44 − lit × 0.16
hemisphere   = 0.16 − lit × 0.06
sunSprite α  = 0.25 + lit × 0.75
```

### 1.5 地球着色器要点

- 日面：纹素级反锐化掩模（`uSharpen`，`uDayTexel` 为贴图纹素尺寸）+ 10% 降饱和（`uSaturation`）；
- 细节：三维噪声体按 4 个尺度采样，低频用于陆地微起伏（屏幕空间导数求法线，`uBump`）与云缘侵蚀，高频用于像素级颗粒与海面高光破碎（`uDetail`）；
- 地形：法线贴图按 `uRelief` 放大（原始幅度极弱）后与切线基合成，陆地受光取扰动法线与太阳的夹角，并设 `daylight × 0.55` 的下限防止低太阳高度角下出现纯黑条带；
- 云层：密度图 + 噪声侵蚀，云影与云体受光都沿太阳在切平面上的方向偏移采样（`arcToUv` 负责把地表弧度换算成 UV）；
- 海面高光：两个 Blinn-Phong 瓣（指数 96 与 20），乘以 `(1 − land)` 与日照；
- 晨昏线：暖色 `(1.24, 1.0, 0.78)` 混合；
- 夜面：城市灯光 × `(1 − daylight)^1.25 × 2.45`，被云遮挡部分压暗 70%；
- 大气边缘：`fresnel = pow(1 − dot(N,V), 3)` 叠加蓝色。

---

## 2. `class PostPipeline`

`src/scene/PostPipeline.ts`。构造参数：`(renderer, scene, camera, width, height)`。

| 成员        | 说明                                                   |
| ----------- | ------------------------------------------------------ |
| `composer`  | `EffectComposer`，RT 为 `HalfFloatType` + `samples: 4` |
| `finalPass` | 自定 `ShaderPass`                                      |

链路：

```text
RenderPass
→ UnrealBloomPass(resolution, strength 0.14, radius 0.3, threshold 1.22)
→ OutputPass
→ ShaderPass(FINAL_SHADER)
```

`FINAL_SHADER` uniform：`tDiffuse`、`uTime`、`uResolution`。片元效果：

- 色散：`aberration = dot(centered, centered) × 0.0016`，R/B 通道沿径向反向偏移；
- 暗角：`smoothstep(1.12, 0.24, length(centered))`，亮度 0.84 → 1.0；
- 胶片颗粒：`fract(sin(dot(uv×res + t×37, …)) × 43758.5453)`，幅度 ±0.007。

| 方法      | 签名                                  | 说明                                         |
| --------- | ------------------------------------- | -------------------------------------------- |
| `setSize` | `(width, height, pixelRatio) => void` | 同步 composer 尺寸、像素比与 `uResolution`   |
| `render`  | `(delta: number) => void`             | `uTime += delta` 后 `composer.render(delta)` |

---

## 3. `src/scene/materials.ts`

### 3.1 `interface StationMaterials`

19 个字段（17 个材质 + 2 组贴图引用），材质均为共享实例：

| 字段                              | 类型                   | 关键参数                                                                      |
| --------------------------------- | ---------------------- | ----------------------------------------------------------------------------- |
| `hull`                            | `MeshStandardMaterial` | `map/roughnessMap/normalMap`，色 `0xeceae1`，rough 0.78，metal 0.14，env 0.8  |
| `gold`                            | `MeshStandardMaterial` | 金箔三图，metal 1，rough 0.78，env 1.2                                        |
| `solar`                           | `MeshPhysicalMaterial` | 电池贴图 + 法线，metal 0.38，rough 0.38，clearcoat 0.6                        |
| `solarBack`                       | `MeshStandardMaterial` | 色 `0x1a1e23`，metal 0.55，rough 0.55                                         |
| `largeSolar`                      | `MeshPhysicalMaterial` | 大翼电池贴图，色 `0xe6ecef`，metal 0.34，rough 0.34，clearcoat 0.42，env 0.92 |
| `largeSolarBack`                  | `MeshStandardMaterial` | 色 `0x8b9192`，metal 0.42，rough 0.52                                         |
| `radiator`                        | `MeshStandardMaterial` | 辐射器贴图，metal 0.18，rough 0.62                                            |
| `darkMetal`                       | `MeshStandardMaterial` | `0x23272c`，metal 0.82，rough 0.36，env 1.1                                   |
| `silver`                          | `MeshStandardMaterial` | `0xaeb7be`，metal 0.9，rough 0.27，env 1.3                                    |
| `whiteStructure`                  | `MeshStandardMaterial` | `0xdde0db`，metal 0.22，rough 0.5                                             |
| `redAccent`                       | `MeshStandardMaterial` | `0xb3222c`                                                                    |
| `glass`                           | `MeshPhysicalMaterial` | `0x0a1620`，metal 0.7，rough 0.12，clearcoat 0.85                             |
| `flag`                            | `MeshStandardMaterial` | 国旗贴图，`transparent` + `alphaTest 0.05` + `polygonOffset -2`               |
| `warning`                         | `MeshStandardMaterial` | 警示斜纹 + `polygonOffset -2`                                                 |
| `lampRed / lampGreen / lampWhite` | `MeshBasicMaterial`    | `toneMapped: false`                                                           |
| `hullMaps / goldMaps`             | 贴图组                 | 供其他模块复用/排查                                                           |

### 3.2 函数

| 函数                      | 签名                                                           | 说明                                                                                                                            |
| ------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `createStationMaterials`  | `(onProgress?: (p:number)=>void) => Promise<StationMaterials>` | 顺序：hull maps（0.05→0.38）→ gold maps（0.56）→ 电池贴图（0.64）→ 电池法线（0.70）→ 大翼贴图（0.80）；中途两次 `yieldToMain()` |
| `createNamePlateMaterial` | `(title, subtitle) => MeshStandardMaterial`                    | 铭牌临时材质；`transparent` + `alphaTest 0.06` + `depthWrite:false` + `polygonOffset -3`                                        |

---

## 4. `src/scene/textures.ts`

### 4.1 基础设施

| 函数                          | 签名                                                      | 说明                                         |
| ----------------------------- | --------------------------------------------------------- | -------------------------------------------- |
| `yieldToMain`                 | `() => Promise<void>`                                     | `setTimeout(resolve, 0)`，让出一帧主线程     |
| `mulberry32`                  | `(seed: number) => Rng`                                   | 可复现伪随机                                 |
| `createCanvas`                | `(w, h) => [HTMLCanvasElement, CanvasRenderingContext2D]` | 取不到 2D context 时抛错                     |
| `canvasTexture`               | `(canvas, colorSpace = SRGB) => CanvasTexture`            | 设置色彩空间、`anisotropy = 8`               |
| `fillNoise`                   | `(ctx, w, h, rng, count, maxAlpha)`                       | 黑白噪点                                     |
| `createRoughnessMapFromNoise` | `(w, h, rng, [min,max]) => CanvasTexture`                 | 灰度粗糙度图，`NoColorSpace`                 |
| `normalMapFromHeight`         | `async (source, strength) => CanvasTexture`               | 中心差分求法线；**每 64 行 `yieldToMain()`** |

### 4.2 贴图工厂

| 函数                          | 返回                     | 尺寸      | 备注                                                                                                                             |
| ----------------------------- | ------------------------ | --------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `createHullMaps`              | `HullMaps`               | 2048×1024 | 26 块隔热板色差、256/128 网格拼接缝、铆钉阵列、60 道流痕、18 处检修标记、26000 噪点；粗糙度 512²（92–172）；法线由高度图强度 1.4 |
| `createGoldFoilMaps`          | `GoldFoilMaps`           | 1024²     | 620 个 3–5 边形褶皱同时写颜色与高度；法线强度 2.2                                                                                |
| `createSolarCellTexture`      | `CanvasTexture`          | 1024²     | 20×40 电池、HSL 蓝紫渐变、细栅线、焊带、22 组边框铆钉；`anisotropy = 16`                                                         |
| `createSolarNormalMap`        | `Promise<CanvasTexture>` | 512²      | 8×46 栅格高度图 → 法线（强度 1.4）                                                                                               |
| `createLargeSolarCellTexture` | `CanvasTexture`          | 1024²     | 8×46 电池、每 8 行模组缝、斜向镀膜反光、三重边框、24 组张紧点                                                                    |
| `createRadiatorTexture`       | `CanvasTexture`          | 512×1024  | 冷却管路（每 18 px）+ 横向集管（每 128 px）                                                                                      |
| `createFlagTexture`           | `CanvasTexture`          | 600×400   | 五星位置/角度按国旗比例                                                                                                          |
| `createNamePlateTexture`      | `CanvasTexture`          | 1024×256  | `Microsoft YaHei / PingFang SC` 标题 + 等宽英文 + 分隔线                                                                         |
| `createWarningStripeTexture`  | `CanvasTexture`          | 256×64    | 黄底黑斜纹（36 px 周期）                                                                                                         |
| `createGlowTexture`           | `CanvasTexture`          | 256²      | 径向衰减，用于导航灯 Sprite                                                                                                      |
| `createSunSpriteTexture`      | `CanvasTexture`          | 512²      | 多段暖色径向渐变                                                                                                                 |
| `createEnvironmentTexture`    | `CanvasTexture`          | 2048×1024 | 等距圆柱：深空渐变 + 地球反照 + 太阳光斑（由方向反算 uv）+ 500 星尘；`mapping = EquirectangularReflectionMapping`                |

---

## 5. `class Station`

`src/station/Station.ts`。构造参数：`(materials: StationMaterials)`。

### 5.1 接口

```ts
interface Spec {
  label: string;
  value: string;
}

interface ModuleInfo {
  title: string;
  en: string;
  description: string;
  narrative: { what: string; why: string; how: string }; // 它是什么 / 为什么这样设计 / 观察要点
  specs: Spec[];
}

interface Hotspot {
  id: string;
  code: string;
  title: string;
  short?: string;
  en: string;
  meta: string;
  anchor: THREE.Vector3; // root 局部坐标
  focusDistance: number;
  viewFrom?: THREE.Vector3; // 从舱段指向相机的观察方向
  info: ModuleInfo;
}
```

### 5.2 公开成员与方法

| 成员                    | 类型                                     | 说明                                            |
| ----------------------- | ---------------------------------------- | ----------------------------------------------- |
| `root`                  | `THREE.Group`                            | 整个站体（含两艘飞船）                          |
| `shenzhou` / `tianzhou` | `THREE.Group`                            | 供对接演示移动                                  |
| `hotspots`              | `Hotspot[]`                              | 7 个热点                                        |
| `setShipSeparation`     | `(vehicle, separation) => void`          | 神舟 `x = 2.58 + s`；天舟 `x = -14.57 - s`      |
| `update`                | `(elapsed, delta, sunDirection) => void` | 机械臂 + 太阳翼对日                             |
| `animatedWings`         | 私有                                     | `{object, sign}[]`，核心舱 2 片 + 每实验舱 2 片 |

### 5.3 装配顺序（构造函数）

1. `buildCore(materials)` → `root`，记录机械臂与核心舱两片翼。
2. `side = 1`（问天，`z = +2.1`）与 `side = -1`（梦天，`z = -2.1`）各调用 `buildLab`，翼的 `sign` 取 `userData.wingSign`。
3. 神舟 `position.x = 2.58`；天舟 `rotation.y = π`、`position.x = -14.57`。
4. 全树遍历设置阴影：**透明贴花（`material.transparent`）不投影也不接收阴影**，避免铭牌/国旗出现硬阴影。
5. 写入 7 个热点（见 5.6）。

### 5.4 核心舱几何（`buildCore`）

| 部件             | 参数/位置                                                                                                              |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 节点舱           | `cylinderX(1.46, 1.46, 3.0)`，中心在原点；3 道端框/加强环 `x = -1.44 / 0 / 1.44`                                       |
| 节点舱金带       | `x = 0.82`                                                                                                             |
| 舷窗             | 4 个，`x = 1.05`，法线沿 `(0, cosθ, sinθ)`                                                                             |
| 观察窗（Cupola） | 节点舱下侧 `y ≈ -1.62 ~ -1.82`                                                                                         |
| 前向通道         | 锥段 `x = 1.85`（1.35 → 1.46），金环 `x = 1.56`，对接机构 `x = 2.15`                                                   |
| 侧向端口         | 喉部 `z = ±1.79`，卡环 `z = ±2.11`，4 个锁钩                                                                           |
| 小柱段           | 过渡锥 `x = -1.7`；舱体 `length 3.4 / r 1.675 / x = -3.2`；金环 `x = -4.6`                                             |
| 大柱段           | 过渡锥 `x = -5.3`；舱体 `length 6.0 / r 2.1 / x = -8.6`；金箔束带 `x = -6.25 / -11.25`                                 |
| 资源舱           | `length 2.1 / r 2.1 / x = -12.65`；尾锥 `x = -14.05`（2.1 → 1.35）；尾对接机构 `x = -14.4`（绕 Y 转 π）                |
| 核心舱太阳翼     | 安装点 `x = -7.0, z = ±2.15`，`rotation.x = ±π/2`；`createLargeWing(12.05, 5.4, materials, 1)`；对日驱动筒 `z = ±1.95` |
| 机械臂           | 基座 `(-1.45, 1.5, 0.35)`，`rotation.y = 0.55`                                                                         |
| 侧辐射器         | `3.3 × 2.0 × 0.07`，`(-8.5, -0.15, 2.45)`                                                                              |
| 底部辐射器       | `createRadiatorPanel(4.2, 1.9)`，`(-8.7, -3.05, 0)`                                                                    |
| 天线             | 3 个抛物面 + 1 根鞭状天线                                                                                              |
| 尾部推力器       | `(-13.4, ±1.5, ±1.5)`                                                                                                  |

> 总长 ≈ 16.6 m（前对接面 `x ≈ 2.4` 到尾对接面 `x ≈ -14.6`），最大直径 4.2 m。

### 5.5 实验舱几何（`buildLab(materials, side)`）

整体先摆位：`group.position.z = side × 2.1`，问天 `rotation.y = -π/2`、梦天 `+π/2`，之后所有部件用局部 +X 从节点舱向外排列。

| 部件               | 参数/位置                                                                             |
| ------------------ | ------------------------------------------------------------------------------------- |
| 对接适配锥         | `x = 0.6`（2.1 → 1.35，长 1.2），金环 `x = 0.04`，银环 `x = 1.2`                      |
| 工作舱             | `length 9.0 / r 2.1 / x = 5.7`                                                        |
| 金箔包覆           | `x = 2.55`（长 1.05）、`x = 9.55`（长 0.95）                                          |
| 气闸舱（外方内圆） | `roundedBox(3.6, 4.2, 4.2)`，`x = 12.0`                                               |
| 收窄过渡           | `x = 14.1`（1.4 → 2.06）                                                              |
| 资源舱             | `cylinderX(1.4, 1.4, 3.5)`，`x = 16.15`；银环 `x = 14.45`；金环 `x = 17.55`           |
| 底部辐射器         | `3.6 × 1.9`，`(7.0, -2.9, 0)`，倾角 `±0.03`                                           |
| 侧面辐射器         | `3.7 × 2.0 × 0.07`，`z = radiatorSide × 2.46`（问天 −1、梦天 +1）                     |
| 设备舱门           | 方形气闸舱侧壁 `x = 11.4`                                                             |
| 载荷/机柜/贮箱     | `x = 3.4~13.0` 分布                                                                   |
| 端部推力器         | `x = 9.95`，半径 2.02 圆周 4 个                                                       |
| 资源舱端门         | `createEndHatch(0.95)`，`x = 17.9`                                                    |
| 双自由度驱动       | 桅杆 `x = 18.65`，环 `x = 17.95`                                                      |
| 大型双翼           | `LargeSolarWingPair(27, 4.65, materials, isWentian)`，`x = 20.2`，`rotation.x = -π/2` |

问天专属：

- 小型机械臂（`scale = 0.5`）位于 `(9.2, 2.06, 0.3)`；
- 出舱气闸门 `CircleGeometry(0.6)` 在方形气闸舱顶部 `(12.4, 2.12, 0)`。

梦天专属：

- 货物气闸舱门 `1.36 × 0.3 × 1.72`，`(12.0, 2.3, 0.1)`；
- 舱外载荷平台 `3.0 × 0.1 × 2.3`，`(8.7, 2.8, 0)`，由 4 根立柱支撑到主舱顶面；
- 平台载荷 3 件，`y = 3.12`。

> 总长 ≈ 17.9 m；「9 m 工作舱 + 3.6 m 方形气闸舱 + 3.5 m 资源舱 + 过渡段」是按真实公开尺寸排布的。

### 5.6 热点数据

| id         | code | 标题           | anchor              | focusDistance | viewFrom             |
| ---------- | ---- | -------------- | ------------------- | ------------- | -------------------- |
| `tianhe`   | 01   | 天和核心舱     | `(-8.6, 2.2, 0)`    | 42            | `(0.52, 0.78, 0.35)` |
| `wentian`  | 02   | 问天实验舱     | `(0, 2.2, 10.0)`    | 40            | `(0.34, 0.7, 0.62)`  |
| `mengtian` | 03   | 梦天实验舱     | `(0, 2.2, -10.0)`   | 40            | `(0.34, 0.7, -0.62)` |
| `shenzhou` | 04   | 神舟载人飞船   | `(8.8, 1.9, 0)`     | 26            | `(0.2, 0.32, 0.93)`  |
| `tianzhou` | 05   | 天舟货运飞船   | `(-20.2, 2.1, 0)`   | 34            | `(-0.2, 0.32, 0.93)` |
| `solar`    | 06   | 柔性太阳翼     | `(12.5, 1.2, 21.4)` | 85            | `(0.3, 0.5, 0.8)`    |
| `arm`      | 07   | 七自由度机械臂 | `(-1.0, 5.4, 0.6)`  | 30            | `(0.55, 0.72, 0.42)` |

每个热点的 `info` 含 `description`、三层 `narrative`、4 条 `specs`（长度/直径/发射时间/领域等）。

### 5.7 太阳翼对日算法

```ts
parent.getWorldQuaternion(q).invert();
sunLocal.copy(sunDirection).applyQuaternion(q);
const target = Math.atan2(sign * sunLocal.x, sign * sunLocal.z);

// 首帧直接吸附，之后限速跟随
const difference = wrapToPi(target - object.rotation.y);
const maxStep = 0.12 * Math.min(delta, 0.1);
object.rotation.y += clamp(difference, -maxStep, maxStep);
```

- `sign` 来自 `userData.wingSign`（核心舱恒为 1，梦天为 −1，因为 `flipFaces` 把翼面法线翻到 −Z）；
- `0.12 rad/s ≈ 6.9°/s`，接近真实太阳翼驱动速率；
- 首帧吸附保证加载完成后翼面已处于正确对日姿态。

---

## 6. `src/station/HullModule.ts`

### 6.1 `interface HullModuleOptions`

| 字段                 | 类型               | 默认                 | 说明                           |
| -------------------- | ------------------ | -------------------- | ------------------------------ |
| `length`             | `number`           | —                    | 舱段长度                       |
| `radius`             | `number`           | —                    | 半径                           |
| `title` / `subtitle` | `string`           | —                    | 铭牌中英文                     |
| `materials`          | `StationMaterials` | —                    | 材质库                         |
| `showPlate`          | `boolean`          | `true`               | 是否生成铭牌                   |
| `showFlag`           | `boolean`          | `true`               | 是否生成国旗（需 `showPlate`） |
| `plateX`             | `number`           | `0`                  | 铭牌轴向偏移                   |
| `ribs`               | `number`           | `round(length/1.25)` | 加强框数量                     |

### 6.2 `createHullModule(options)`

生成顺序：主筒体（72 段）→ 两端端框 → 环向加强框 → 2 道金箔束带（12% / 86% 处）→ 两列扶手（角度 2.35 / −2.25）→ 14 个外挂设备盒（6 种角度循环）→ 4 块金箔补片 → 2 个检修舱门 → 2 组线缆导轨 → 姿态敏感器 + 玻璃视窗 → 可选铭牌 + 国旗。

私有辅助：

| 函数              | 作用                           |
| ----------------- | ------------------------------ |
| `addEquipmentBox` | 以法线四元数把盒子贴到圆柱表面 |
| `addSurfacePatch` | 薄片隔热毯补片                 |
| `addHatch`        | 舱门（圆柱 + 环 + 6 颗螺栓）   |

---

## 7. `src/station/parts.ts`

所有工厂默认 `castShadow = true`、`receiveShadow = true`。

| 函数                    | 签名                                                                    | 说明                                                                 |
| ----------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `cylinderX`             | `(rTop, rBottom, length, material, segments = 64) => Mesh`              | `CylinderGeometry` 绕 Z 旋 −90°，轴向 +X                             |
| `cylinderZ`             | `(rTop, rBottom, length, material, segments = 64) => Mesh`              | 绕 X 旋 90°，轴向 +Z                                                 |
| `ringX`                 | `(radius, tube, material, segments = 72) => Mesh`                       | `TorusGeometry` 绕 Y 旋 90°，环面法线 +X                             |
| `ringZ`                 | `(radius, tube, material, segments = 72) => Mesh`                       | 环面法线 +Z                                                          |
| `roundedBox`            | `(w, h, d, radius, material, segments = 2) => Mesh`                     | `RoundedBoxGeometry`                                                 |
| `strut`                 | `(start, end, radius, material, segments = 8) => Mesh`                  | 两点间圆柱，位置取中点，四元数对齐                                   |
| `createDockingPort`     | `(radius, materials, showWarning = true) => Group`                      | 卡环 + 端环 + 玻璃内盘 + 3 组导向瓣/锁钩 + 可选警示环                |
| `addHandrails`          | `(parent, radius, startX, endX, angle, materials, every = 1.4) => void` | 环形扶手：一根长导轨 + 若干支柱 + 握把                               |
| `createAntennaDish`     | `(radius, materials) => Group`                                          | 安装座 + 万向球 + 抛物面（`SphereGeometry` 1/2.6 球冠）+ 馈源 + 喇叭 |
| `createThrusterCluster` | `(radius, materials) => Group`                                          | 4 喷管姿控推力器组                                                   |
| `createNavLight`        | `(color, size = 0.055, material?) => Group`                             | 灯珠 + 加法混合光晕 Sprite（`createGlowTexture`）                    |
| `createNamePlate`       | `(width, material) => Mesh`                                             | 平面铭牌，局部 −90° 旋转使 +Y 为外法线                               |
| `createFlagPlate`       | `(width, material) => Mesh`                                             | 国旗平面（宽高比 3:2）                                               |

---

## 8. 太阳翼与机械臂

### 8.1 `createLargeWing(length, width, materials, direction)`

局部 `+Y` 为展开方向、`+Z` 为电池面法线、`direction = ±1` 控制向哪一侧展开。

| 结构            | 说明                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------- |
| 电池毯 ×2       | `BoxGeometry(halfWidth, blanketLength, 0.055)`，6 面材质仅前面为 `largeSolar`；`gap = 0.55` |
| 中央承力梁      | `roundedBox(0.13, length-0.1, 0.1)`                                                         |
| 边缘纵梁 ×2     | `width/2` 处                                                                                |
| 横梁 ×4         | 2% / 34% / 67% / 98.5% 处（根部与翼尖为金色，中间白色）                                     |
| 背面纵筋 ×4     | `±width×0.24 / ±width×0.4`，`z = -0.0385`                                                   |
| 背面横向节条 ×4 | 16% / 45% / 78% / 92%                                                                       |
| 根部支架 ×2     | `±width×0.3`                                                                                |
| 根部铰链 ×2     | 金色圆柱，`y = direction×0.13`                                                              |

### 8.2 `class LargeSolarWingPair extends THREE.Group`

构造：`(length, width, materials, flipFaces = false)`。

- 中央轮毂（金色圆柱，轴向 X，`r 0.8 / len 1.6`）+ 两侧银环；
- 两片 `createLargeWing`，`flipFaces` 时 `rotation.y = π`；
- 每片配银套环与红色端帽；
- 根部横梁 `width + 0.4` + 2 根斜撑 + 外伸插接座（`x = -0.75`）。

> `flipFaces` 与 `Station` 里的 `wingSign = -1` 是一对：翼面法线翻到 −Z 后，对日角度需要取反。

### 8.3 `class SolarWing extends THREE.Group`

构造：`(width, length, materials, segments = 2)`。局部 `+Z` 展开、电池面朝 `+Y`。

驱动筒 → 驱动环 → 桅杆 → 逐段电池板（六面材质，正面 `solar`、背面 `solarBack`）→ 板框/侧框 → 展开铰链 + 铰链带 → 背面加强梁 → 首段根部线缆（`TubeGeometry` + `CatmullRomCurve3`）→ 翼尖导航灯。

### 8.4 `class RoboticArm extends THREE.Group`

层级与初始角：

```text
底座 (y 0.17) → 金色基环 (y 0.38)
└ yaw (y 0.46, rotY -0.55)
  └ shoulder (rotZ -0.95, rotX 0.14)
    ├ 球关节 r0.3
    └ 上臂 4.1 m (y 0.2)
      └ elbow (y 4.25, rotZ -0.5)
        ├ 球关节 r0.28
        └ 前臂 3.7 m (y 0.18)
          └ wrist (y 3.85, rotZ 0.34, rotX 0.18)
            ├ 球关节 r0.24
            ├ 腕部短杆 0.95 m
            └ 末端执行器 (y 1.1)：壳体 + 3 指 + 相机
```

`update(elapsed)`：

```ts
yaw.rotation.y      = -0.55 + sin(t×0.035)        × 0.28;
shoulder.rotation.z = -0.95 + sin(t×0.045 + 1.1)  × 0.16;
elbow.rotation.z    = -0.50 + sin(t×0.050 + 2.3)  × 0.22;
wrist.rotation.z    =  0.34 + sin(t×0.060 + 3.4)  × 0.20;
wrist.rotation.x    =  0.18 + sin(t×0.050 + 0.7)  × 0.12;
```

频率与相位错开，避免整臂像一根刚性杆同步摆动。

---

## 9. 飞船

### 9.1 `createShenzhou(materials): THREE.Group`

**对接面在原点，船体向 +X 延伸**；由 `Station` 放在 `x = 2.58`。

| 段                    | 位置/尺寸                                                                                             |
| --------------------- | ----------------------------------------------------------------------------------------------------- |
| 对接机构              | 原点，绕 Y 转 π，无警示环                                                                             |
| 轨道舱                | `cylinderX(1.02, 1.02, 2.35)`，`x = 1.32`；金环 `x = 0.62`；舷窗 2×2                                  |
| 返回舱                | `LatheGeometry` 钟形轮廓（0.82 → 1.3 → 0.96），`x = 2.48`；防热大底 `x = 1.98`；接缝环 `x = 1.35`     |
| 推进舱                | `cylinderX(1.25, 1.25, 2.35)`，`x = 6.12`；3 道金带；尾盖 `x = 7.45`；主发动机 `x = 7.78`；4 个小喷管 |
| 太阳翼                | `SolarWing(1.75, 3.9, materials, 2)`，`x = 6.0, z = ±1.2`，`rotZ = ±0.12`                             |
| 铭牌/国旗/天线/设备盒 | 轨道舱顶与推进舱侧                                                                                    |

### 9.2 `createTianzhou(materials): THREE.Group`

同样“对接面在原点、向 +X 延伸”，由 `Station` 旋转 π 朝后并放在 `x = -14.57`。

| 段            | 位置/尺寸                                                                                |
| ------------- | ---------------------------------------------------------------------------------------- |
| 对接机构      | 原点，绕 Y 转 π                                                                          |
| 适配段        | `cylinderX(1.1, 0.95, 0.42)`，`x = 0.3`                                                  |
| 货运舱        | `cylinderX(1.85, 1.85, 4.8)`，`x = 3.0`；两端银环 `x = 0.65 / 5.35`                      |
| 金带/暗带     | `x = 1.25` / `x = 4.9`                                                                   |
| 推进舱        | `cylinderX(1.68, 1.68, 3.4)`，`x = 7.05`；3 道金带；尾盖 `x = 8.92`；主发动机 `x = 9.18` |
| 太阳翼        | `SolarWing(2.35, 5.3, materials, 2)`，`x = 7.0, z = ±1.6`，`rotZ = ±0.14`                |
| 天线/捕获把手 | `x = 5.65` 鞭状天线；`(1.05, 0.2, 1.7)` 抓取把手                                         |

> 神舟全长约 9 m、天舟约 10.6 m，与档案卡规格一致。

---

## 10. `src/scene/RenderQuality.ts`

画质档位选择，与 Three.js 无直接耦合，便于单测。

| 导出            | 签名                                                                               | 说明                                                                                                                                         |
| --------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `qualityFor`    | `(memory: number, cores: number, coarse: boolean, dpr: number) => QualitySettings` | 纯函数：按设备内存、CPU 核心数、是否粗指针与 DPR 返回档位                                                                                    |
| `detectQuality` | `() => QualitySettings`                                                            | 读取 `navigator.deviceMemory`、`hardwareConcurrency`、`(pointer: coarse)` 与 `devicePixelRatio`，缺省 8 GB / 8 核 / 1，然后委托 `qualityFor` |

| 档位     | 命中条件                        | `pixelRatio`    | `samples` | `bloom` | `shadowMapSize` |
| -------- | ------------------------------- | --------------- | --------- | ------- | --------------- |
| `low`    | 内存 ≤ 4 GB 或核心 ≤ 4 或粗指针 | `min(dpr, 1)`   | 0         | 关闭    | 512             |
| `medium` | 内存 ≤ 8 GB 或核心 ≤ 8          | `min(dpr, 1.5)` | 2         | 开启    | 1024            |
| `high`   | 其余                            | `min(dpr, 2)`   | 4         | 开启    | 2048            |

规则按“命中低档即停”排列，避免同一设备在不同浏览器里跳档；`StationExperience` 用返回的 `samples/bloom/shadowMapSize` 初始化后期与灯光，并在低帧率时只下调 `renderScale`，不重新选档。
