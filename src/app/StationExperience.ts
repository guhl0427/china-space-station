import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { OrbitSimulation } from '../orbit/OrbitSimulation';
import { SpaceEnvironment } from '../scene/Environment';
import { PostPipeline } from '../scene/PostPipeline';
import { detectQuality } from '../scene/RenderQuality';
import { createStationMaterials } from '../scene/materials';
import { yieldToMain } from '../scene/textures';
import { Station } from '../station/Station';
import { Hud } from '../ui/Hud';
import {
  DOCKING_DURATION,
  DOCKING_STAGES,
  dockingProgressAt,
  dockingSeparationAt,
  dockingStageIndexAt,
  easeInOutCubic,
} from './docking';
import { WARP_STEPS, parseViewState, serializeViewState } from './viewState';
import type { ViewState } from './viewState';

const OVERVIEW_POSITION = new THREE.Vector3(80, 41, 72);
// 注视点略低于构型几何中心：把模型整体抬到画面上半部，避开底部舱段索引栏
const OVERVIEW_TARGET = new THREE.Vector3(-4, 0.5, 0);
// 默认构图略微推近，让 55 米翼展成为画面主体，而不是缩在中央
const OVERVIEW_DISTANCE_SCALE = 0.84;
// 注视点允许滑动的范围（略大于构型包围盒）：滚轮朝光标缩放、拖动平移时，
// 旋转中心始终贴着模型，不会被甩到空白区域之外
const TARGET_MIN = new THREE.Vector3(-34, -30, -30);
const TARGET_MAX = new THREE.Vector3(20, 30, 30);
// 注视点越界时的回推量（每帧复用，避免动画循环里反复分配）
const TARGET_SHIFT = new THREE.Vector3();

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
  /** 任务开始时的机位偏移（相机 - 注视点），用于切入跟拍机位的过渡。 */
  enterOffset: THREE.Vector3;
  /** 切入跟拍机位的过渡进度 0→1。 */
  blend: number;
  /** 用户接管镜头后不再自动推拉，只做跟拍平移。 */
  manual: boolean;
  paused: boolean;
  speed: number;
}

interface TourStep {
  focusId?: string;
  title: string;
  text: string;
  /** 该镜停留时间（秒），导览自动播放时按此推进。 */
  hold: number;
}

const TOUR_STEPS: TourStep[] = [
  {
    title: '三舱 T 字构型',
    text: '天和核心舱居中，问天、梦天两座实验舱横向展开，形成跨度约 55 米的 T 字基本构型。先看整体，再逐段拆解。',
    hold: 10,
  },
  {
    focusId: 'tianhe',
    title: '天和核心舱',
    text: '全站的管理与生活中心。节点舱像十字路口一样连接各个舱段，大柱段给航天员提供工作与生活空间，尾部资源舱则集中放置推进剂。',
    hold: 11,
  },
  {
    focusId: 'wentian',
    title: '问天实验舱',
    text: '生命科学实验的主阵地。尾部的气闸舱是航天员出舱的“门”，舱外平台则像一排排插座，供实验载荷挂载。',
    hold: 11,
  },
  {
    focusId: 'mengtian',
    title: '梦天实验舱',
    text: '微重力与材料科学的实验舱。它与问天外形相近，但尾部是货物气闸舱——一个送人出舱，一个送货出舱。',
    hold: 11,
  },
  {
    focusId: 'solar',
    title: '大型柔性太阳翼',
    text: '单翼展开 27 米，双翼跨度超过 55 米。真实机构采用双自由度驱动；本模型演示单轴对日，即使整站进出地影，也能保持发电姿态。',
    hold: 11,
  },
  {
    focusId: 'arm',
    title: '七自由度机械臂',
    text: '臂展 10.2 米，能抓起 25 吨的舱段。两端都可以当“手”或“脚”，所以它能在舱体表面爬行，把载荷送到不同位置。',
    hold: 11,
  },
  {
    focusId: 'shenzhou',
    title: '停靠的飞船',
    text: '前端是神舟载人飞船，后端是天舟货运飞船。一个送人往返，一个送物资和推进剂，它们让空间站可以长期有人驻留。',
    hold: 11,
  },
  {
    title: '下一次对接',
    text: '飞船要先在远处对准对接轴，再到 30 米停泊点确认状态，最后以厘米级精度贴合并锁紧。点“对接演示”可以完整看一遍。',
    hold: 12,
  },
];

const easeOutQuint = (value: number): number => 1 - Math.pow(1 - value, 5);

/** 等待浏览器完成一次绘制，保证加载界面先出现在屏幕上再开始重活。 */
const nextFrame = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });

export class StationExperience {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(39, 1, 0.1, 45_000);
  private readonly controls: OrbitControls;
  private readonly timer = new THREE.Timer();
  private readonly manager = new THREE.LoadingManager();
  private readonly orbit = new OrbitSimulation();
  private readonly warpSteps = WARP_STEPS;
  // 默认按真实时间运行：初始布光与原设计一致，观众不会一进来就撞进地影；
  // 需要暂停或加快轨道演化时点“时间”按钮。
  private warpIndex = 1;
  private lastWarp = 1;
  private readonly directorPosition = new THREE.Vector3();
  private readonly directorTarget = new THREE.Vector3();
  private readonly directorShift = new THREE.Vector3();
  private docking: DockingState | undefined;
  private dockSequence = 0;
  private readonly speedSteps = [1, 2, 0.5];
  private speedIndex = 0;
  private tour: { index: number; playing: boolean; elapsed: number } | undefined;
  private narrationEnabled = true;
  private speechToken = 0;
  /** 自动演示是否正在进行（用于对接结束后给出收尾提示）。 */
  private demoRun = false;
  private lastInteraction = 0;
  private readonly idleTimeout = 120_000;
  private readonly hud: Hud;
  private station: Station | undefined;
  private environment: SpaceEnvironment | undefined;
  private post: PostPipeline | undefined;
  private readonly quality = detectQuality();
  private renderScale = 1;
  private frameCount = 0;
  private fpsWindow = 0;
  private lowFpsWindows = 0;
  private contextLost = false;

  private readonly tween: CameraTween = {
    active: false,
    elapsed: 0,
    duration: 1,
    fromPosition: new THREE.Vector3(),
    toPosition: new THREE.Vector3(),
    fromTarget: new THREE.Vector3(),
    toTarget: new THREE.Vector3(),
    easing: easeInOutCubic,
    onComplete: undefined,
  };

  private elapsed = 0;
  private autoRotateEnabled = true;
  /** 演示模式是否请求并持有了全屏；退出时只关闭自己打开的全屏。 */
  private presentationFullscreen = false;
  private readonly motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  private reducedMotion = this.motionQuery.matches;
  private loaded = false;
  private introPlayed = false;
  private pendingViewState: ViewState | undefined;
  private applyingViewState = false;
  private loadFallback = 0;
  private animationFrame = 0;
  private progress = 0;
  private disposed = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
      // 截图需要从 canvas 读回像素：渲染后缓冲必须保留到 toDataURL 调用
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(this.quality.pixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.camera.fov = this.viewportFov();
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.introPosition());

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(OVERVIEW_TARGET);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.rotateSpeed = 0.58;
    this.controls.zoomSpeed = 0.72;
    // 滚轮朝光标方向缩放：缩放后注视点会被重新放回镜头正前方，
    // 放大时绕的是光标下的舱段，而不是悬在构型下方的构图点，
    // 否则放大后舱段会被顶到画面上方、旋转也找不回来。
    this.controls.zoomToCursor = true;
    // 放大后允许右键 / 双指平移，任何一段结构都能拖回画面中央
    this.controls.enablePan = true;
    this.controls.panSpeed = 0.72;
    this.controls.minDistance = 16;
    this.controls.maxDistance = 210;
    this.controls.minPolarAngle = 0.12;
    this.controls.maxPolarAngle = Math.PI - 0.12;
    this.controls.autoRotate = false;
    this.controls.autoRotateSpeed = 0.16;
    this.controls.enabled = false;
    this.camera.lookAt(OVERVIEW_TARGET);

    this.manager.onProgress = (_url, loaded, total) => {
      this.reportProgress(0.08 + (loaded / Math.max(total, 1)) * 0.82);
    };
    this.manager.onError = (url) => {
      console.warn(`资源加载失败：${url}`);
    };
    this.manager.onLoad = () => {
      window.clearTimeout(this.loadFallback);
      this.loaded = true;
    };

    this.hud = new Hud({
      onAutoRotate: (enabled) => {
        this.setAutoRotate(enabled);
      },
      onResetView: () => {
        // 对接演示期间镜头锁在飞船上，重置视角不抢镜；任务结束会自动回全景
        if (this.docking) {
          return;
        }
        this.focusOverview(1.7);
      },
      onFocus: (id) => {
        if (this.tour) {
          this.exitTour();
        }
        this.lastInteraction = performance.now();
        this.focusHotspot(id);
        this.syncViewState();
      },
      onCycleWarp: () => {
        this.cycleWarp();
      },
      onStartDocking: () => {
        this.startDocking();
      },
      onTourToggle: () => {
        this.toggleTour();
      },
      onTourPrev: () => {
        this.stepTour(-1);
      },
      onTourNext: () => {
        this.stepTour(1);
      },
      onTourExit: () => {
        this.exitTour();
      },
      onTourNarration: () => {
        this.toggleNarration();
      },
      onMissionToggle: () => {
        this.toggleMissionPause();
      },
      onMissionSpeed: () => {
        this.cycleMissionSpeed();
      },
      onMissionCancel: () => {
        this.cancelDocking();
      },
      onSelectionChange: () => {
        this.syncViewState();
      },
      onLabelsChange: () => {
        this.syncViewState();
      },
      onCopyLink: () => {
        void this.copyViewLink();
      },
      onSaveImage: () => {
        this.captureScreenshot();
      },
      onToggleFullscreen: () => {
        this.toggleFullscreen();
      },
      onPresentationChange: (active) => {
        this.setPresentationFullscreen(active);
      },
    });
    this.setWarp(this.warpSteps[this.warpIndex]!);
    this.reportProgress(0.04);

    if (this.reducedMotion) {
      this.autoRotateEnabled = false;
      this.hud.setAutoRotate(false);
    }

    window.addEventListener('resize', this.handleResize);
    // 任何界面点击都算一次交互，避免用户在读卡片时被空闲逻辑切回全景
    document.addEventListener('pointerdown', this.handleInteraction);
    document.addEventListener('keydown', this.handleInteraction);
    window.addEventListener('keydown', this.handleGlobalKeydown);
    this.canvas.addEventListener('pointerdown', this.handleUserInterrupt);
    this.canvas.addEventListener('wheel', this.handleInteraction, { passive: true });
    this.canvas.addEventListener('wheel', this.handleDockInterrupt, { passive: true });
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    this.canvas.addEventListener('keydown', this.handleCanvasKeydown);
    this.motionQuery.addEventListener('change', this.handleMotionPreferenceChange);
    this.controls.addEventListener('start', this.handleUserInterrupt);
    document.addEventListener('fullscreenchange', this.handleFullscreenChange);

    this.lastInteraction = performance.now();
    this.handleResize();
  }

  async initialize(): Promise<void> {
    if (this.disposed) {
      return;
    }

    this.reportProgress(0.06);
    await nextFrame();
    if (this.disposed) {
      return;
    }

    const materials = await createStationMaterials((progress) => {
      this.reportProgress(0.08 + progress * 0.4);
    });
    if (this.disposed) {
      return;
    }

    await yieldToMain();
    this.station = new Station(materials);
    this.scene.add(this.station.root);
    this.hud.bindStation(this.station);
    this.pendingViewState = parseViewState(
      window.location.hash,
      this.station.hotspots.map((hotspot) => hotspot.id),
    );
    this.reportProgress(0.55);
    await yieldToMain();
    if (this.disposed) {
      return;
    }

    this.environment = new SpaceEnvironment(
      this.scene,
      this.renderer,
      this.manager,
      this.quality.shadowMapSize,
      this.quality.tier,
    );
    this.reportProgress(0.68);
    await yieldToMain();
    if (this.disposed) {
      return;
    }

    this.post = new PostPipeline(
      this.renderer,
      this.scene,
      this.camera,
      window.innerWidth,
      window.innerHeight,
      { samples: this.quality.samples, bloom: this.quality.bloom },
    );
    this.applyViewportSize();
    this.reportProgress(0.78);
    await yieldToMain();
    if (this.disposed) {
      return;
    }

    try {
      await this.renderer.compileAsync(this.scene, this.camera);
    } catch (error) {
      console.warn('着色器预编译失败，改为首帧编译', error);
    }
    this.reportProgress(0.9);
    await nextFrame();
    if (this.disposed) {
      return;
    }

    // 在加载界面仍遮挡时完成后期管线首帧，避免进入后长时间卡顿
    this.post.render(0);
    this.reportProgress(0.96);
  }

  start(): void {
    if (this.disposed || !this.post) {
      return;
    }

    this.timer.connect(document);
    this.loadFallback = window.setTimeout(() => {
      if (!this.loaded) {
        this.loaded = true;
      }
    }, 12_000);
    this.animationFrame = requestAnimationFrame(this.animate);
  }

  private reportProgress(value: number): void {
    if (value <= this.progress) {
      return;
    }
    this.progress = value;
    this.hud.setLoadingProgress(value);
  }

  private readonly handleResize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;

    this.applyViewportSize();

    const nextFov = this.viewportFov();
    const fovChanged = Math.abs(nextFov - this.camera.fov) > 0.1;
    this.camera.fov = nextFov;
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();

    // 对接、导览、转场或阅读浮层期间不重置镜头：这些状态下相机由各自的状态机接管
    const busy =
      this.docking !== undefined ||
      this.tour !== undefined ||
      this.tween.active ||
      this.hud.isOverlayOpen;
    if (fovChanged && this.introPlayed && !busy) {
      this.camera.position.copy(this.overviewPosition());
      this.controls.target.copy(OVERVIEW_TARGET);
      this.controls.update();
    }
  };

  /** 统一按当前画质档位与自适应缩放设置渲染尺寸。 */
  private applyViewportSize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const pixelRatio = this.quality.pixelRatio * this.renderScale;
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.post?.setSize(width, height, pixelRatio);
  }

  /**
   * 自适应分辨率：连续两个 1 s 窗口低于 45 fps 时下调一档，最多两档。
   * 只降不升，避免在阈值附近来回抖动。
   */
  private updateAdaptiveQuality(delta: number): void {
    this.frameCount += 1;
    this.fpsWindow += delta;
    if (this.fpsWindow < 1) {
      return;
    }

    const fps = this.frameCount / this.fpsWindow;
    this.frameCount = 0;
    this.fpsWindow = 0;

    if (fps >= 45) {
      this.lowFpsWindows = 0;
      return;
    }

    this.lowFpsWindows += 1;
    if (this.lowFpsWindows < 2 || this.renderScale <= 0.7) {
      return;
    }

    this.lowFpsWindows = 0;
    this.renderScale = Math.max(0.6, this.renderScale - 0.15);
    this.applyViewportSize();
  }

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    cancelAnimationFrame(this.animationFrame);
    this.hud.showContextLost();
  };

  private readonly handleContextRestored = (): void => {
    if (!this.contextLost) {
      return;
    }
    this.contextLost = false;
    this.post?.dispose();
    this.post = new PostPipeline(
      this.renderer,
      this.scene,
      this.camera,
      window.innerWidth,
      window.innerHeight,
      { samples: this.quality.samples, bloom: this.quality.bloom },
    );
    this.applyViewportSize();
    this.hud.hideContextLost();
    this.animationFrame = requestAnimationFrame(this.animate);
  };

  private readonly handleMotionPreferenceChange = (event: MediaQueryListEvent): void => {
    this.reducedMotion = event.matches;
    if (event.matches) {
      this.autoRotateEnabled = false;
      this.hud.setAutoRotate(false);
    }
  };

  /** canvas 聚焦后的键盘控制：方向键旋转、加减号缩放、0 回全景。 */
  private readonly handleCanvasKeydown = (event: KeyboardEvent): void => {
    if (this.docking !== undefined || this.tour !== undefined || this.tween.active) {
      return;
    }

    const offset = this.camera.position.clone().sub(this.controls.target);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    const step = THREE.MathUtils.degToRad(5);

    switch (event.key) {
      case 'ArrowLeft':
        spherical.theta += step;
        break;
      case 'ArrowRight':
        spherical.theta -= step;
        break;
      case 'ArrowUp':
        spherical.phi = THREE.MathUtils.clamp(spherical.phi - step * 0.8, 0.12, Math.PI - 0.12);
        break;
      case 'ArrowDown':
        spherical.phi = THREE.MathUtils.clamp(spherical.phi + step * 0.8, 0.12, Math.PI - 0.12);
        break;
      case '+':
      case '=':
        spherical.radius = THREE.MathUtils.clamp(spherical.radius * 0.9, 16, 210);
        break;
      case '-':
      case '_':
        spherical.radius = THREE.MathUtils.clamp(spherical.radius / 0.9, 16, 210);
        break;
      case '0':
        this.focusOverview(1.2);
        this.lastInteraction = performance.now();
        event.preventDefault();
        return;
      default:
        return;
    }

    this.camera.position
      .copy(this.controls.target)
      .add(new THREE.Vector3().setFromSpherical(spherical));
    this.controls.update();
    this.lastInteraction = performance.now();
    event.preventDefault();
  };

  private viewportFov(): number {
    const aspect = window.innerWidth / Math.max(window.innerHeight, 1);
    if (aspect < 0.65) {
      return 54;
    }
    if (aspect < 0.9) {
      return 46;
    }
    return 39;
  }

  private viewportScale(): number {
    const aspect = window.innerWidth / Math.max(window.innerHeight, 1);
    let scale = 1;
    if (aspect < 0.65) {
      scale = 1.75;
    } else if (aspect < 0.9) {
      scale = 1.35;
    }
    // 矮视口下留出底部索引栏空间，避免 55 米翼展被压到栏下
    if (window.innerHeight < 620) {
      scale *= 1.08;
    }
    return scale;
  }

  private overviewPosition(): THREE.Vector3 {
    return OVERVIEW_POSITION.clone()
      .sub(OVERVIEW_TARGET)
      .multiplyScalar(this.viewportScale() * OVERVIEW_DISTANCE_SCALE)
      .add(OVERVIEW_TARGET);
  }

  private introPosition(): THREE.Vector3 {
    return OVERVIEW_POSITION.clone()
      .sub(OVERVIEW_TARGET)
      .multiplyScalar(this.viewportScale() * OVERVIEW_DISTANCE_SCALE * 1.5)
      .add(OVERVIEW_TARGET);
  }

  private readonly handleInteraction = (): void => {
    this.lastInteraction = performance.now();
  };

  /** 页面级快捷键：舱段聚焦、视图开关、工具动作与暂停，复用已有状态机方法。 */
  private readonly handleGlobalKeydown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) {
      return;
    }

    const target = event.target;
    if (target instanceof Element) {
      if (target.closest('input, textarea, select, [contenteditable="true"]') !== null) {
        return;
      }
      // 按钮与链接上的 Space/Enter 属于原生激活，页面快捷键不抢
      if (
        (event.key === ' ' || event.key === 'Spacebar' || event.key === 'Enter') &&
        target.closest('button, a') !== null
      ) {
        return;
      }
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      if (this.hud.isCleanMode) {
        this.hud.setCleanMode(false);
      } else if (this.tour) {
        this.exitTour();
      } else if (this.hud.isOverlayOpen) {
        this.hud.dismissCard();
      }
      return;
    }

    if (event.key === ' ' || event.key === 'Spacebar') {
      event.preventDefault();
      if (this.docking) {
        this.toggleMissionPause();
        return;
      }
      if (this.tour) {
        this.tour.playing = !this.tour.playing;
        this.hud.setTourPlaying(this.tour.playing);
        return;
      }
      if (this.warpSteps[this.warpIndex] === 0) {
        this.setWarp(this.lastWarp);
      } else {
        this.setWarp(0);
      }
      return;
    }

    if (this.tour && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      this.stepTour(event.key === 'ArrowRight' ? 1 : -1);
      return;
    }

    if (/^[1-7]$/.test(event.key)) {
      if (this.docking) {
        return;
      }
      const hotspot = this.station?.hotspots[Number(event.key) - 1];
      if (!hotspot) {
        return;
      }
      event.preventDefault();
      this.hud.openHotspot(hotspot.id);
      return;
    }

    switch (event.key.toLowerCase()) {
      case 'o':
        this.setAutoRotate(!this.autoRotateEnabled);
        break;
      case 'l':
        this.hud.setLabelsVisible(!this.hud.labelsShown);
        break;
      case 'p':
        this.hud.togglePresentation();
        break;
      case 'w':
        this.cycleWarp();
        break;
      case 't':
        this.toggleTour();
        break;
      case 'n':
        this.toggleNarration();
        break;
      case 'h':
        this.hud.toggleCleanMode();
        break;
      case 'd':
        this.startDocking();
        break;
      case 'r':
        if (this.docking) {
          return;
        }
        this.hud.dismissCard();
        this.focusOverview(1.7);
        break;
      case 's':
        this.captureScreenshot();
        break;
      case 'c':
        void this.copyViewLink();
        break;
      case 'f':
        this.toggleFullscreen();
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  private readonly handleUserInterrupt = (): void => {
    this.lastInteraction = performance.now();
    // 对接期间用户一旦拖拽，镜头改由用户接管，仍保持跟拍平移
    if (this.docking) {
      this.docking.manual = true;
    }
    if (this.tour?.playing) {
      this.tour.playing = false;
      this.hud.setTourPlaying(false);
    }
    // 对接演示期间拖拽只改变绕飞船的观察角度，跟拍本身不会中断
    if (!this.tween.active) {
      return;
    }
    this.tween.active = false;
    this.controls.enabled = true;
    this.controls.autoRotate = false;
    this.controls.update();
  };

  /** 对接期间滚轮缩放同样视为用户接管镜头。 */
  private readonly handleDockInterrupt = (): void => {
    if (this.docking) {
      this.docking.manual = true;
    }
  };

  private animate = (timestamp: number): void => {
    this.animationFrame = requestAnimationFrame(this.animate);
    this.timer.update(timestamp);
    const frameDelta = Math.min(this.timer.getDelta(), 1);
    const delta = Math.min(frameDelta, 0.05);
    const warp = this.warpSteps[this.warpIndex]!;
    const paused = warp === 0;
    // 暂停时冻结仿真时间：轨道相位、星下点、地影、机械臂巡检、云层漂移
    // 与太阳翼对日角全部停住；相机、对接、导览与后期颗粒照常运行。
    if (!paused) {
      this.elapsed += delta;
    }
    const simDelta = paused ? 0 : delta;
    this.updateAdaptiveQuality(frameDelta);

    this.orbit.advance(frameDelta, warp);
    this.station?.update(this.elapsed, simDelta, this.orbit.sunScene);
    this.environment?.update(this.elapsed, this.orbit.sunScene, this.orbit.sunRadiance, {
      latitude: this.orbit.telemetry.latitude,
      longitude: this.orbit.telemetry.longitude,
    });
    this.hud.setOrbit(this.orbit.telemetry);
    this.updateDocking(delta);
    this.updateTour(delta);
    this.updateIdleRestore();

    if (this.loaded && !this.introPlayed) {
      this.introPlayed = true;
      this.hud.finishLoading();
      const state = this.pendingViewState;
      if (state !== undefined && Object.keys(state).length > 0) {
        // 有可恢复的视图深链接时跳过入场推镜，直接落到目标视图
        this.applyViewState(state);
      } else {
        this.playIntro();
      }
    }

    if (this.docking) {
      this.updateDirector(delta);
    } else if (this.tween.active) {
      this.updateTween(frameDelta);
      this.camera.lookAt(this.controls.target);
    } else {
      this.controls.update(delta);
      // 注视点吸附在构型范围内：朝空白天空缩放或大范围平移时，
      // 旋转中心不会被甩到模型之外，避免“怎么转都看不到空间站”。
      // 相机跟着同步平移，保证视线方向不变、平移在边界处干净地停住。
      // 对接演示期间注视点可以跟着飞船跑到上百米外，此时不做吸附。
      if (this.docking === undefined) {
        TARGET_SHIFT.copy(this.controls.target).clamp(TARGET_MIN, TARGET_MAX);
        TARGET_SHIFT.sub(this.controls.target);
        if (TARGET_SHIFT.lengthSq() > 0) {
          this.controls.target.add(TARGET_SHIFT);
          this.camera.position.add(TARGET_SHIFT);
        }
      }
    }

    this.hud.updateLabels(this.camera);

    this.post?.render(delta);
  };

  private playIntro(): void {
    this.controls.enabled = true;
    this.controls.autoRotate = false;

    if (this.reducedMotion) {
      this.camera.position.copy(this.overviewPosition());
      this.controls.target.copy(OVERVIEW_TARGET);
      this.controls.update();
      return;
    }

    this.controls.enabled = false;
    this.camera.position.copy(this.introPosition());
    this.controls.target.copy(OVERVIEW_TARGET);

    this.startTween(this.overviewPosition(), OVERVIEW_TARGET, 3.4, easeOutQuint, () => {
      this.controls.enabled = true;
      this.controls.autoRotate = this.autoRotateEnabled;
    });
  }

  /** 应用 URL 深链接状态：跳过入场推镜，先落全景再逐项恢复。 */
  private applyViewState(state: ViewState): void {
    this.applyingViewState = true;

    this.controls.enabled = true;
    this.controls.autoRotate = false;
    this.camera.position.copy(this.overviewPosition());
    this.controls.target.copy(OVERVIEW_TARGET);
    this.controls.update();

    if (state.labels !== undefined) {
      this.hud.setLabelsVisible(state.labels);
    }
    if (state.rotate !== undefined) {
      this.autoRotateEnabled = state.rotate;
      this.hud.setAutoRotate(state.rotate);
    }
    if (state.moduleId) {
      this.hud.openHotspot(state.moduleId);
    }
    // 倍速放在最后：打开舱段会触发转场，避免被后续镜头操作覆盖
    if (state.warp !== undefined) {
      this.setWarp(state.warp);
    }
    if (!state.moduleId) {
      this.controls.autoRotate = this.autoRotateEnabled;
    }

    this.applyingViewState = false;
    this.syncViewState();
  }

  private focusOverview(duration: number): void {
    this.startTween(this.overviewPosition(), OVERVIEW_TARGET, duration, easeInOutCubic, () => {
      this.restoreControls();
    });
  }

  /** 转场结束后的统一恢复：导览期间不自动环绕，避免镜头偏离讲解目标。 */
  private restoreControls(): void {
    this.controls.enabled = true;
    this.controls.autoRotate = this.tour === undefined && this.autoRotateEnabled;
  }

  private focusHotspot(id: string, avoidCard = true, distanceScale = 1): void {
    // 对接演示期间保持对飞船的跟拍，热点聚焦不打断任务镜头
    if (this.docking) {
      return;
    }
    const hotspot = this.station?.hotspots.find((item) => item.id === id);
    if (!hotspot) {
      return;
    }

    const target = hotspot.anchor.clone();
    const direction = hotspot.viewFrom
      ? hotspot.viewFrom.clone()
      : this.camera.position.clone().sub(target);
    if (direction.lengthSq() < 0.01) {
      direction.set(0.72, 0.36, 0.6);
    }
    direction.normalize();

    const position = target
      .clone()
      .addScaledVector(
        direction,
        hotspot.focusDistance * distanceScale * (this.camera.aspect < 0.9 ? 1.25 : 1),
      );
    position.y += 1.4;

    // 信息卡占据左侧屏幕，把注视点向左平移，让被选中的舱段落在卡片右侧的可视区域
    // 导览镜头不展开纸卡，保持画面居中，所以不做这项避让
    const cardElement = document.querySelector<HTMLElement>('#module-card');
    const cardWidth = avoidCard ? (cardElement?.getBoundingClientRect().width ?? 0) : 0;
    if (cardWidth > 0) {
      const viewportWidth = window.innerWidth;
      const halfScreen =
        position.distanceTo(target) *
        Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) *
        this.camera.aspect;
      const edge = Math.min(24, viewportWidth * 0.04);
      const freeCenter = (Math.min(cardWidth + edge * 2, viewportWidth) + viewportWidth - edge) / 2;
      const shift = Math.max(0, (freeCenter / viewportWidth - 0.5) * 2 * halfScreen);

      if (shift > 0) {
        // 用转场后的最终视线求屏幕右向量：屏幕右 = forward × up。
        // 用当前（转场前）朝向会把偏移方向算反，舱段会被推到纸卡背后。
        const forward = new THREE.Vector3().subVectors(target, position).normalize();
        const right = new THREE.Vector3().crossVectors(forward, this.camera.up).normalize();
        const offset = right.multiplyScalar(shift);
        target.sub(offset);
        position.sub(offset);
      }
    }

    this.startTween(position, target, 1.6, easeInOutCubic, () => {
      this.restoreControls();
    });
  }

  private cycleWarp(): void {
    const next = this.warpSteps[(this.warpIndex + 1) % this.warpSteps.length]!;
    this.setWarp(next);
  }

  /** 统一入口：定位倍速档位、记住上一个非零倍速并同步按钮。 */
  private setWarp(value: number): void {
    const index = this.warpSteps.indexOf(value);
    if (index < 0) {
      return;
    }
    this.warpIndex = index;
    if (value !== 0) {
      this.lastWarp = value;
    }
    this.hud.setWarp(value);
    this.syncViewState();
  }

  /** 把当前视图状态写回地址栏；构造期 station 尚未创建时直接跳过。 */
  private syncViewState(): void {
    if (!this.station || this.applyingViewState) {
      return;
    }

    const state: ViewState = {};
    const moduleId = this.hud.activeModuleId;
    if (moduleId !== undefined) {
      state.moduleId = moduleId;
    }
    state.warp = this.warpSteps[this.warpIndex]!;
    state.labels = this.hud.labelsShown;
    state.rotate = this.autoRotateEnabled;

    const hash = serializeViewState(state);
    window.history.replaceState(null, '', window.location.pathname + window.location.search + hash);
  }

  /** 自动环绕的唯一入口：按钮与快捷键都走这里，避免两套状态。 */
  private setAutoRotate(enabled: boolean): void {
    this.autoRotateEnabled = enabled;
    this.hud.setAutoRotate(enabled);
    if (!this.tween.active && !this.tour && !this.docking) {
      this.controls.autoRotate = enabled;
    }
    this.syncViewState();
  }

  /** 复制当前完整地址：优先异步剪贴板 API，失败时退回临时 textarea。 */
  private async copyViewLink(): Promise<void> {
    this.syncViewState();
    const url = window.location.href;

    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(url);
        this.hud.showToast('链接已复制');
        return;
      } catch {
        // 权限被拒或非安全上下文：继续尝试旧接口
      }
    }

    const textarea = document.createElement('textarea');
    textarea.value = url;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-1000px';
    textarea.style.opacity = '0';
    document.body.append(textarea);
    textarea.select();

    let copied: boolean;
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    textarea.remove();

    if (copied) {
      this.hud.showToast('链接已复制');
    } else {
      this.hud.showToast('复制失败，请手动复制地址栏');
    }
  }

  /** 先把最新一帧渲染到屏幕，再从 canvas 读回 PNG 并触发下载。 */
  private captureScreenshot(): void {
    this.post?.render(0);
    try {
      const dataUrl = this.renderer.domElement.toDataURL('image/png');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `tiangong-${stamp}.png`;
      document.body.append(link);
      link.click();
      link.remove();
      this.hud.showToast('三维画面已保存');
    } catch {
      this.hud.showToast('当前浏览器无法保存画面');
    }
  }

  private toggleFullscreen(): void {
    if (document.fullscreenElement !== null) {
      const exit = document.exitFullscreen?.();
      if (exit === undefined) {
        this.hud.showToast('当前浏览器不支持全屏');
        return;
      }
      exit.catch(() => this.hud.showToast('当前浏览器不支持全屏'));
      return;
    }

    const request = document.documentElement.requestFullscreen?.();
    if (request === undefined) {
      this.hud.showToast('当前浏览器不支持全屏');
      return;
    }
    request.catch(() => this.hud.showToast('当前浏览器不支持全屏'));
  }

  /** 演示模式联动全屏：进入时请求全屏，退出时只关闭由演示模式打开的全屏。 */
  private setPresentationFullscreen(active: boolean): void {
    if (active) {
      if (document.fullscreenElement !== null) {
        return;
      }
      const request = document.documentElement.requestFullscreen?.();
      if (request === undefined) {
        return;
      }
      request
        .then(() => {
          this.presentationFullscreen = true;
          // 请求期间用户可能已经退出演示模式，此时立刻收回全屏
          if (!this.hud.isPresenting) {
            this.setPresentationFullscreen(false);
          }
        })
        .catch(() => {
          this.presentationFullscreen = false;
        });
      return;
    }

    if (!this.presentationFullscreen) {
      return;
    }
    this.presentationFullscreen = false;
    document.exitFullscreen?.()?.catch(() => undefined);
  }

  private readonly handleFullscreenChange = (): void => {
    const active = document.fullscreenElement !== null;
    // 用户按 Esc 直接退出全屏时，同步释放演示模式对全屏的持有标记
    if (!active) {
      this.presentationFullscreen = false;
    }
    this.hud.setFullscreen(active);
  };

  /**
   * 对接演示：神舟与天舟交替出场，各自从靠泊状态撤离到 120 m，
   * 再沿对接轴重新接近并完成锁紧。演示时序经过压缩，距离按 1 单位 ≈ 1 m 显示。
   */
  private startDocking(): void {
    const station = this.station;
    if (!station || this.docking) {
      return;
    }

    if (this.tour) {
      this.exitTour();
    }

    const vehicle: 'shenzhou' | 'tianzhou' = this.dockSequence % 2 === 0 ? 'shenzhou' : 'tianzhou';
    this.dockSequence += 1;

    this.tween.active = false;
    this.controls.enabled = true;
    this.controls.autoRotate = false;
    this.hud.dismissCard();
    this.hud.beginMission(
      vehicle === 'shenzhou' ? '神舟载人飞船' : '天舟货运飞船',
      DOCKING_STAGES.map(({ name, desc }) => ({ name, desc })),
    );
    this.hud.setMissionOverlay(true);
    station.setShipSeparation(vehicle, 0);

    this.speedIndex = 0;
    this.hud.setMissionSpeed(this.speedSteps[this.speedIndex]!);
    this.docking = {
      vehicle,
      elapsed: 0,
      enterOffset: this.camera.position.clone().sub(this.controls.target),
      blend: 0,
      manual: false,
      paused: false,
      speed: 1,
    };
    // 跟拍期间滚轮缩放应围绕飞船而非光标，否则缩放会把注视点从飞船身上扯开
    this.controls.zoomToCursor = false;
  }

  private updateDocking(rawDelta: number): void {
    const state = this.docking;
    const station = this.station;
    if (!state || !station) {
      return;
    }

    // 暂停时保留导演机位的过渡与镜头跟随，但不再推进任务时间
    if (!state.paused) {
      state.elapsed += rawDelta * state.speed;
    }
    const t = state.elapsed;
    const separation = dockingSeparationAt(t);
    const stageIndex = dockingStageIndexAt(t);
    const stage = DOCKING_STAGES[stageIndex]!;

    station.setShipSeparation(state.vehicle, separation);
    this.hud.updateMission(stageIndex, stage.name, stage.desc, separation, dockingProgressAt(t));

    if (t >= DOCKING_DURATION) {
      this.docking = undefined;
      this.hud.setMissionOverlay(false);
      this.hud.endMission();
      this.controls.zoomToCursor = true;
      this.controls.autoRotate = this.autoRotateEnabled;
      if (this.demoRun) {
        this.demoRun = false;
        this.hud.showToast('演示结束 · 按 R 回到全景', 3200);
      }
      // 任务结束一律平滑回全景：跟拍过程中无论用户怎么转、怎么缩放，
      // 注视点都停在飞船上，结尾必须重新对回构型中心。
      this.focusOverview(1.8);
    }
  }

  private toggleMissionPause(): void {
    const state = this.docking;
    if (!state) {
      return;
    }
    state.paused = !state.paused;
    this.hud.setMissionPaused(state.paused);
  }

  private cycleMissionSpeed(): void {
    const state = this.docking;
    if (!state) {
      return;
    }
    this.speedIndex = (this.speedIndex + 1) % this.speedSteps.length;
    const speed = this.speedSteps[this.speedIndex]!;
    state.speed = speed;
    this.hud.setMissionSpeed(speed);
  }

  /** 随时中止对接演示：飞船回位、面板关闭、镜头回全景。 */
  private cancelDocking(): void {
    const state = this.docking;
    const station = this.station;
    if (!state || !station) {
      return;
    }
    station.setShipSeparation(state.vehicle, 0);
    this.docking = undefined;
    this.demoRun = false;
    this.hud.setMissionOverlay(false);
    this.hud.endMission();
    this.controls.zoomToCursor = true;
    this.focusOverview(1.5);
  }

  /** 自动演示：整体 → 逐舱 → 太阳翼/机械臂 → 飞船 → 对接，全程约 3 分钟。 */
  private toggleTour(): void {
    if (this.docking) {
      return;
    }
    if (!this.tour) {
      this.startTour();
      return;
    }
    this.tour.playing = !this.tour.playing;
    this.hud.setTourPlaying(this.tour.playing);
    this.setSpeechPaused(!this.tour.playing);
  }

  private startTour(): void {
    if (this.docking) {
      return;
    }
    this.demoRun = true;
    this.tour = { index: 0, playing: true, elapsed: 0 };
    this.controls.autoRotate = false;
    this.hud.dismissCard();
    this.hud.setTourMode(true);
    this.hud.setTourPlaying(true);
    this.hud.setTourNarration(this.narrationEnabled);
    this.lastInteraction = performance.now();
    this.gotoTourStep(0);
  }

  private stepTour(direction: number): void {
    const tour = this.tour;
    if (!tour) {
      return;
    }
    const next = tour.index + direction;
    // 演示是线性的：最后一镜再按“下一镜”直接进入对接，第一镜按“上一镜”停住
    if (next >= TOUR_STEPS.length) {
      this.finishTour();
      return;
    }
    if (next < 0) {
      return;
    }
    this.gotoTourStep(next);
  }

  private gotoTourStep(index: number): void {
    const tour = this.tour;
    if (!tour) {
      return;
    }
    const step = TOUR_STEPS[index];
    if (!step) {
      return;
    }
    tour.index = index;
    tour.elapsed = 0;
    const nextStep = TOUR_STEPS[index + 1];
    this.hud.beginTourStep(
      index + 1,
      TOUR_STEPS.length,
      step.title,
      step.text,
      nextStep?.title,
    );
    this.hud.setTourPlaying(tour.playing);
    this.hud.setTourProgress(0);
    this.speak(step.text);
    if (step.focusId) {
      // 导览不展开纸卡，镜头保持居中；比手动聚焦稍远一点，保留舱段整体轮廓
      this.focusHotspot(step.focusId, false, 1.22);
    } else {
      this.focusOverview(1.6);
    }
  }

  /** 旁白开启时按文字长度估算停留时间，保证解说完再切镜。 */
  private tourHold(step: TourStep): number {
    if (!this.narrationEnabled) {
      return step.hold;
    }
    const chars = step.text.replace(/\s/g, '').length;
    return Math.max(step.hold, chars / 4.2 + 2);
  }

  private updateTour(delta: number): void {
    const tour = this.tour;
    if (!tour || this.docking) {
      return;
    }
    // 镜头转场期间不计入停留时间，避免还没到位就切下一镜
    if (this.tween.active) {
      this.hud.setTourProgress(0);
      return;
    }
    if (!tour.playing) {
      return;
    }
    tour.elapsed += delta;
    const step = TOUR_STEPS[tour.index];
    if (!step) {
      return;
    }
    const hold = this.tourHold(step);
    this.hud.setTourProgress(Math.min(tour.elapsed / hold, 1));
    if (tour.elapsed < hold) {
      return;
    }
    if (tour.index >= TOUR_STEPS.length - 1) {
      this.finishTour();
      return;
    }
    this.gotoTourStep(tour.index + 1);
  }

  /** 演示最后一镜结束后直接进入对接，而不是循环回第一镜。 */
  private finishTour(): void {
    this.stopSpeaking();
    this.tour = undefined;
    this.hud.setTourMode(false);
    this.lastInteraction = performance.now();
    this.hud.showToast('自动演示 · 进入对接');
    this.startDocking();
  }

  private exitTour(): void {
    if (!this.tour) {
      return;
    }
    this.tour = undefined;
    this.demoRun = false;
    this.stopSpeaking();
    this.hud.setTourMode(false);
    this.lastInteraction = performance.now();
    this.focusOverview(1.6);
  }

  /** 旁白开关：关闭时立即停止朗读，打开时从当前镜重新朗读。 */
  private toggleNarration(): void {
    this.narrationEnabled = !this.narrationEnabled;
    this.hud.setTourNarration(this.narrationEnabled);
    if (!this.narrationEnabled) {
      this.stopSpeaking();
      return;
    }
    if (this.tour) {
      const step = TOUR_STEPS[this.tour.index];
      if (step) {
        this.speak(step.text);
      }
    }
  }

  private speak(text: string): void {
    this.stopSpeaking();
    if (
      !this.narrationEnabled ||
      typeof window.speechSynthesis === 'undefined' ||
      typeof window.SpeechSynthesisUtterance === 'undefined'
    ) {
      return;
    }
    const token = this.speechToken;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'zh-CN';
    utterance.rate = 0.95;
    utterance.pitch = 1;
    utterance.volume = 0.92;
    // Chrome 在 cancel 之后立即 speak 偶尔会丢帧，让出一小段时间再开始
    window.setTimeout(() => {
      if (token !== this.speechToken) {
        return;
      }
      window.speechSynthesis.speak(utterance);
    }, 40);
  }

  private stopSpeaking(): void {
    this.speechToken += 1;
    if (typeof window.speechSynthesis !== 'undefined') {
      window.speechSynthesis.cancel();
    }
  }

  private setSpeechPaused(paused: boolean): void {
    if (!this.narrationEnabled || typeof window.speechSynthesis === 'undefined') {
      return;
    }
    if (paused) {
      window.speechSynthesis.pause();
    } else {
      window.speechSynthesis.resume();
    }
  }

  /** 无人操作一段时间后回到全景，展馆场景不会停在某个局部特写上。 */
  private updateIdleRestore(): void {
    if (!this.loaded || this.docking || this.tour || this.tween.active) {
      return;
    }
    if (performance.now() - this.lastInteraction < this.idleTimeout) {
      return;
    }
    if (this.hud.isOverlayOpen) {
      this.lastInteraction = performance.now();
      return;
    }
    this.lastInteraction = performance.now();
    this.hud.dismissCard();
    this.focusOverview(2.4);
  }

  private updateDirector(delta: number): void {
    const state = this.docking;
    const station = this.station;
    if (!state || !station) {
      return;
    }

    const ship = state.vehicle === 'shenzhou' ? station.shenzhou : station.tianzhou;
    const outward = state.vehicle === 'shenzhou' ? 1 : -1;
    // 船体中心：对接面在 ship.position 处，船体沿 outward 方向延伸
    const centerX = ship.position.x + outward * (state.vehicle === 'shenzhou' ? 4.0 : 4.7);
    const separation = Math.abs(ship.position.x);
    // 注视点取飞船与对接端口（x≈0）的中点：远距离段能同时看到飞船和整站，
    // 30 m 停泊与最终逼近时又自然收束到对接口附近。
    this.directorTarget.set(centerX * 0.5, -1, 0);

    // 距离按“飞船到站体左翼”的完整跨度估算，给两端都留出余量
    const distance = Math.max(30, 26 + separation * 1.3);
    this.directorPosition.set(outward * 3.5, 10.5, 29).normalize();

    if (state.blend < 1) {
      // 开场从当前机位平滑切到侧后方跟拍机位：插值的是相对飞船的偏移，
      // 所以过渡过程中飞船也始终钉在画面中央。
      state.blend = Math.min(1, state.blend + delta / 1.4);
      const eased = easeInOutCubic(state.blend);
      this.directorPosition.multiplyScalar(distance).lerp(state.enterOffset, 1 - eased);
      this.camera.position.copy(this.directorTarget).add(this.directorPosition);
      this.controls.target.copy(this.directorTarget);
    } else if (state.manual) {
      // 用户接管后只做跟拍平移，保留其观察方位与缩放
      this.directorShift.subVectors(this.directorTarget, this.controls.target);
      this.controls.target.copy(this.directorTarget);
      this.camera.position.add(this.directorShift);
    } else {
      // 自动机位：保持侧后方视角，随分离距离推拉，避免远距离时空间站出画
      this.directorShift.subVectors(this.camera.position, this.controls.target).normalize();
      this.controls.target.copy(this.directorTarget);
      this.camera.position.copy(this.directorTarget).addScaledVector(this.directorShift, distance);
    }

    this.controls.update(delta);
  }

  private startTween(
    position: THREE.Vector3,
    target: THREE.Vector3,
    duration: number,
    easing: (value: number) => number,
    onComplete?: () => void,
  ): void {
    this.tween.active = true;
    this.tween.elapsed = 0;
    this.tween.duration = this.reducedMotion ? 0.01 : duration;
    this.tween.fromPosition.copy(this.camera.position);
    this.tween.toPosition.copy(position);
    this.tween.fromTarget.copy(this.controls.target);
    this.tween.toTarget.copy(target);
    this.tween.easing = easing;
    this.tween.onComplete = onComplete;
    this.controls.enabled = false;
    this.controls.autoRotate = false;
  }

  private updateTween(delta: number): void {
    const tween = this.tween;
    tween.elapsed += delta;
    const progress = Math.min(tween.elapsed / tween.duration, 1);
    const eased = tween.easing(progress);

    this.camera.position.lerpVectors(tween.fromPosition, tween.toPosition, eased);
    this.controls.target.lerpVectors(tween.fromTarget, tween.toTarget, eased);

    if (progress >= 1) {
      tween.active = false;
      tween.onComplete?.();
      tween.onComplete = undefined;
    }
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.animationFrame);
    window.clearTimeout(this.loadFallback);
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('pointerdown', this.handleInteraction);
    document.removeEventListener('keydown', this.handleInteraction);
    window.removeEventListener('keydown', this.handleGlobalKeydown);
    this.canvas.removeEventListener('pointerdown', this.handleUserInterrupt);
    this.canvas.removeEventListener('wheel', this.handleInteraction);
    this.canvas.removeEventListener('wheel', this.handleDockInterrupt);
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.canvas.removeEventListener('keydown', this.handleCanvasKeydown);
    this.motionQuery.removeEventListener('change', this.handleMotionPreferenceChange);
    this.controls.removeEventListener('start', this.handleUserInterrupt);
    document.removeEventListener('fullscreenchange', this.handleFullscreenChange);
    this.controls.dispose();
    this.timer.dispose();
    this.stopSpeaking();
    this.hud.dispose();
    this.post?.dispose();
    this.environment?.dispose();
    this.station?.dispose();
    this.renderer.dispose();
  }
}
