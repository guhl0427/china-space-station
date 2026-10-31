import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SpaceEnvironment } from '../scene/Environment';
import { PostPipeline } from '../scene/PostPipeline';
import { createStationMaterials } from '../scene/materials';
import { yieldToMain } from '../scene/textures';
import { Station } from '../station/Station';
import { Hud } from '../ui/Hud';

const OVERVIEW_POSITION = new THREE.Vector3(80, 41, 72);
// 注视点略低于构型几何中心：把模型整体抬到画面上半部，避开底部舱段索引栏
const OVERVIEW_TARGET = new THREE.Vector3(-2, -7, 0);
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

const easeInOutCubic = (value: number): number =>
  value < 0.5 ? 4 * value * value * value : 1 - Math.pow(-2 * value + 2, 3) / 2;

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
  private readonly hud: Hud;
  private station: Station | undefined;
  private environment: SpaceEnvironment | undefined;
  private post: PostPipeline | undefined;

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
  private focusedId: string | undefined;
  private autoRotateEnabled = true;
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private loaded = false;
  private introPlayed = false;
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
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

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
        this.autoRotateEnabled = enabled;
        if (!this.tween.active) {
          this.controls.autoRotate = enabled;
        }
      },
      onResetView: () => {
        this.focusOverview(1.7);
      },
      onFocus: (id) => {
        this.focusHotspot(id);
      },
    });
    this.reportProgress(0.04);

    if (this.reducedMotion) {
      this.autoRotateEnabled = false;
      this.hud.setAutoRotate(false);
    }

    window.addEventListener('resize', this.handleResize);
    this.canvas.addEventListener('pointerdown', this.handleUserInterrupt);
    this.controls.addEventListener('start', this.handleUserInterrupt);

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
    this.reportProgress(0.55);
    await yieldToMain();
    if (this.disposed) {
      return;
    }

    this.environment = new SpaceEnvironment(this.scene, this.renderer, this.manager);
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
    );
    this.post.setSize(window.innerWidth, window.innerHeight, Math.min(window.devicePixelRatio, 2));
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
    const pixelRatio = Math.min(window.devicePixelRatio, 2);

    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);

    const nextFov = this.viewportFov();
    const fovChanged = Math.abs(nextFov - this.camera.fov) > 0.1;
    this.camera.fov = nextFov;
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
    this.post?.setSize(width, height, pixelRatio);

    if (fovChanged && this.introPlayed && !this.tween.active) {
      this.camera.position.copy(this.overviewPosition());
      this.controls.target.copy(OVERVIEW_TARGET);
      this.controls.update();
    }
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
      scale = 1.5;
    } else if (aspect < 0.9) {
      scale = 1.2;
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
      .multiplyScalar(this.viewportScale())
      .add(OVERVIEW_TARGET);
  }

  private introPosition(): THREE.Vector3 {
    return OVERVIEW_POSITION.clone()
      .sub(OVERVIEW_TARGET)
      .multiplyScalar(this.viewportScale() * 1.5)
      .add(OVERVIEW_TARGET);
  }

  private readonly handleUserInterrupt = (): void => {
    if (!this.tween.active) {
      return;
    }
    this.tween.active = false;
    this.controls.enabled = true;
    this.controls.autoRotate = false;
    this.controls.update();
  };

  private animate = (timestamp: number): void => {
    this.animationFrame = requestAnimationFrame(this.animate);
    this.timer.update(timestamp);
    const frameDelta = Math.min(this.timer.getDelta(), 1);
    const delta = Math.min(frameDelta, 0.05);
    this.elapsed += delta;

    this.station?.update(this.elapsed);
    this.environment?.update(this.elapsed);

    if (this.loaded && !this.introPlayed) {
      this.introPlayed = true;
      this.hud.finishLoading();
      this.playIntro();
    }

    if (this.tween.active) {
      this.updateTween(frameDelta);
      this.camera.lookAt(this.controls.target);
    } else {
      this.controls.update(delta);
      // 注视点吸附在构型范围内：朝空白天空缩放或大范围平移时，
      // 旋转中心不会被甩到模型之外，避免“怎么转都看不到空间站”。
      // 相机跟着同步平移，保证视线方向不变、平移在边界处干净地停住。
      TARGET_SHIFT.copy(this.controls.target).clamp(TARGET_MIN, TARGET_MAX);
      TARGET_SHIFT.sub(this.controls.target);
      if (TARGET_SHIFT.lengthSq() > 0) {
        this.controls.target.add(TARGET_SHIFT);
        this.camera.position.add(TARGET_SHIFT);
      }
    }

    this.hud.updateLabels(this.camera);

    // 聚焦特写时按相机到注视点的距离合焦，全景态关闭景深
    if (this.post) {
      this.post.setDepthOfField(
        this.focusedId === undefined
          ? undefined
          : this.camera.position.distanceTo(this.controls.target),
      );
    }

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

  private focusOverview(duration: number): void {
    this.focusedId = undefined;
    this.startTween(this.overviewPosition(), OVERVIEW_TARGET, duration, easeInOutCubic, () => {
      this.controls.enabled = true;
      this.controls.autoRotate = this.autoRotateEnabled;
    });
  }

  private focusHotspot(id: string): void {
    const hotspot = this.station?.hotspots.find((item) => item.id === id);
    if (!hotspot) {
      return;
    }

    this.focusedId = id;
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
      .addScaledVector(direction, hotspot.focusDistance * (this.camera.aspect < 0.9 ? 1.25 : 1));
    position.y += 1.4;

    // 信息卡占据左侧屏幕，把注视点向左平移，让被选中的舱段落在卡片右侧的可视区域
    const cardElement = document.querySelector<HTMLElement>('#module-card');
    const cardWidth = cardElement?.getBoundingClientRect().width ?? 0;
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
      this.controls.enabled = true;
      this.controls.autoRotate = this.autoRotateEnabled;
    });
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
    this.canvas.removeEventListener('pointerdown', this.handleUserInterrupt);
    this.controls.removeEventListener('start', this.handleUserInterrupt);
    this.controls.dispose();
    this.timer.dispose();
    this.renderer.dispose();
  }
}
