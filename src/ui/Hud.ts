import * as THREE from 'three';
import type { OrbitTelemetry } from '../orbit/OrbitSimulation';
import type { Hotspot, Station } from '../station/Station';

export interface MissionStageInfo {
  name: string;
  desc: string;
}

/** 上一次写入 DOM 的标注几何，用来跳过未变化的样式写入。 */
interface LabelLayout {
  left: string;
  top: string;
  points: string;
  anchor: string;
}

export interface HudCallbacks {
  onAutoRotate: (enabled: boolean) => void;
  onResetView: () => void;
  onFocus: (id: string) => void;
  onCycleWarp: () => void;
  onStartDocking: () => void;
  onTourToggle: () => void;
  onTourPrev: () => void;
  onTourNext: () => void;
  onTourExit: () => void;
  onTourNarration: () => void;
  onMissionToggle: () => void;
  onMissionSpeed: () => void;
  onMissionCancel: () => void;
  onCopyLink: () => void;
  onSaveImage: () => void;
  onToggleFullscreen: () => void;
  onSelectionChange?: (id: string | undefined) => void;
  onLabelsChange?: (visible: boolean) => void;
  /** 演示模式开关；应用层据此联动全屏。 */
  onPresentationChange?: (active: boolean) => void;
}

function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Missing HUD element: ${selector}`);
  }
  return element;
}

const pad2 = (value: number): string => String(value).padStart(2, '0');

export class Hud {
  private readonly app = requireElement<HTMLDivElement>('#app');
  private readonly labelsLayer = requireElement<HTMLDivElement>('#labels');
  private readonly labelLines = requireElement<SVGSVGElement>('#label-lines');
  private readonly card = requireElement<HTMLElement>('#module-card');
  private readonly cardClose = requireElement<HTMLButtonElement>('#module-close');
  private readonly cardIndex = requireElement<HTMLElement>('#card-index');
  private readonly cardTitle = requireElement<HTMLElement>('#card-title');
  private readonly cardEn = requireElement<HTMLElement>('#card-en');
  private readonly cardDesc = requireElement<HTMLElement>('#card-desc');
  private readonly cardSpecs = requireElement<HTMLElement>('#card-specs');
  private readonly loader = requireElement<HTMLDivElement>('#loader');
  private readonly loaderBar = requireElement<HTMLElement>('#loader-progress');
  private readonly loaderPercent = requireElement<HTMLElement>('#loader-percent');
  private readonly loaderStatus = requireElement<HTMLElement>('#loader-status');
  private readonly missionDays = requireElement<HTMLElement>('#mission-days');
  private readonly utcClock = requireElement<HTMLElement>('#utc-clock');
  private readonly altitude = requireElement<HTMLElement>('#telemetry-altitude');
  private readonly velocity = requireElement<HTMLElement>('#telemetry-velocity');
  private readonly tickerAltitude = requireElement<HTMLElement>('#ticker-altitude');
  private readonly tickerVelocity = requireElement<HTMLElement>('#ticker-velocity');
  private readonly tickerClock = requireElement<HTMLElement>('#ticker-clock');
  private readonly indexList = requireElement<HTMLElement>('#index-list');
  private readonly orbitButton = requireElement<HTMLButtonElement>('[data-action="orbit"]');
  private readonly warpButton = requireElement<HTMLButtonElement>('[data-action="warp"]');
  private readonly labelsButton = requireElement<HTMLButtonElement>('[data-action="labels"]');
  private readonly presentButton = requireElement<HTMLButtonElement>('[data-action="present"]');
  private readonly orbitDot = requireElement<SVGCircleElement>('#orbit-station-dot');
  private readonly orbitSubpoint = requireElement<HTMLElement>('#orbit-subpoint');
  private readonly orbitLight = requireElement<HTMLElement>('#orbit-light');
  private readonly orbitPeriod = requireElement<HTMLElement>('#orbit-period');
  private readonly orbitBeta = requireElement<HTMLElement>('#orbit-beta');
  private readonly tickerPeriod = requireElement<HTMLElement>('#ticker-period');
  private readonly tickerBeta = requireElement<HTMLElement>('#ticker-beta');
  private readonly mission = requireElement<HTMLElement>('#mission');
  private readonly missionVehicle = requireElement<HTMLElement>('#mission-vehicle');
  private readonly missionStage = requireElement<HTMLElement>('#mission-stage');
  private readonly missionDistance = requireElement<HTMLElement>('#mission-distance');
  private readonly missionProgress = requireElement<HTMLElement>('#mission-progress');
  private readonly missionTimeline = requireElement<HTMLElement>('#mission-timeline');
  private readonly missionDesc = requireElement<HTMLElement>('#mission-desc');
  private readonly missionToggle = requireElement<HTMLButtonElement>('#mission-toggle');
  private readonly missionSpeed = requireElement<HTMLButtonElement>('#mission-speed');
  private readonly missionCancel = requireElement<HTMLButtonElement>('#mission-cancel');
  private readonly missionLive = requireElement<HTMLElement>('#mission-live');
  private previousFocus: HTMLElement | null = null;
  private readonly controls = requireElement<HTMLElement>('.controls');
  private readonly controlsToggle = requireElement<HTMLButtonElement>('#controls-toggle');
  private readonly controlsPanel = requireElement<HTMLElement>('#controls-panel');
  private readonly tour = requireElement<HTMLElement>('#tour');
  private readonly tourCounter = requireElement<HTMLElement>('#tour-counter');
  private readonly tourTitle = requireElement<HTMLElement>('#tour-title');
  private readonly tourText = requireElement<HTMLElement>('#tour-text');
  private readonly tourNext = requireElement<HTMLElement>('#tour-next');
  private readonly tourProgress = requireElement<HTMLElement>('#tour-progress');
  private readonly tourToggle = requireElement<HTMLButtonElement>('#tour-toggle');
  private readonly tourNarrate = requireElement<HTMLButtonElement>('#tour-narrate');
  private readonly tourButton = requireElement<HTMLButtonElement>('[data-action="tour"]');
  private readonly dossier = requireElement<HTMLElement>('#dossier');
  private readonly touchHint = requireElement<HTMLElement>('#touch-hint');
  private readonly cardNarrative = requireElement<HTMLElement>('#card-narrative');
  private readonly shareLink = requireElement<HTMLButtonElement>('#share-link');
  private readonly saveImage = requireElement<HTMLButtonElement>('#save-image');
  private readonly fullscreenButton = requireElement<HTMLButtonElement>('#toggle-fullscreen');
  private readonly toast = requireElement<HTMLElement>('#toast');
  private toastTimer = 0;

  private readonly buttons = new Map<string, HTMLButtonElement>();
  private readonly indexItems = new Map<string, HTMLButtonElement>();
  private readonly lines = new Map<string, SVGPolylineElement>();
  private readonly anchors = new Map<string, SVGCircleElement>();
  private readonly labelSize = new Map<string, { width: number; height: number }>();
  private readonly forward = new THREE.Vector3();
  private readonly projected = new THREE.Vector3();
  private readonly worldPosition = new THREE.Vector3();
  private readonly toCamera = new THREE.Vector3();
  private readonly labelLayout = new Map<string, LabelLayout>();

  private station: Station | undefined;
  private labelsVisible = true;
  private readonly masthead = document.querySelector<HTMLElement>('.masthead');
  private readonly telemetry = document.querySelector<HTMLElement>('.telemetry');
  private readonly errorPanel = requireElement<HTMLElement>('#error');
  private readonly errorTitle = requireElement<HTMLElement>('#error-title');
  private readonly errorBody = requireElement<HTMLElement>('#error-body');
  private activeId: string | undefined;
  private dockingMode = false;
  private tourMode = false;
  private missionTicks: HTMLElement[] = [];
  private missionStageIndex = -1;
  private lastOrbitReadout = 0;
  private readonly satelliteTimer: number;
  private readonly utcTimer: number;

  constructor(private readonly callbacks: HudCallbacks) {
    this.card.inert = true;
    this.cardClose.addEventListener('click', () => this.clearSelection());

    // 纸卡是弹层式的阅读区：Escape 关闭，Tab 不逃逸到背后的三维界面
    this.card.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.clearSelection();
      } else if (event.key === 'Tab') {
        event.preventDefault();
        this.cardClose.focus();
      }
    });

    this.controls.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('.controls__btn');
      if (!button) {
        return;
      }
      const action = button.dataset.action;

      if (action === 'orbit') {
        const enabled = !button.classList.contains('is-active');
        button.classList.toggle('is-active', enabled);
        button.setAttribute('aria-pressed', String(enabled));
        this.callbacks.onAutoRotate(enabled);
      } else if (action === 'labels') {
        this.setLabelsVisible(!this.labelsVisible);
      } else if (action === 'warp') {
        this.callbacks.onCycleWarp();
      } else if (action === 'dock') {
        this.callbacks.onStartDocking();
      } else if (action === 'tour') {
        this.callbacks.onTourToggle();
      } else if (action === 'present') {
        this.togglePresentation();
      } else if (action === 'reset') {
        this.clearSelection();
        this.callbacks.onResetView();
      }

      // 启动模式类操作后收起面板；视图开关与时间倍速保持展开，方便连续调整
      if (action === 'dock' || action === 'tour' || action === 'present' || action === 'reset') {
        this.setControlsOpen(false);
      }
    });

    this.controlsToggle.addEventListener('click', () => {
      if (this.isPresenting) {
        this.togglePresentation();
        return;
      }
      this.setControlsOpen(!this.controls.classList.contains('is-open'));
    });
    document.addEventListener('pointerdown', this.handleDocumentPointerDown, true);

    this.tour.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-tour]');
      if (!button) {
        return;
      }
      const action = button.dataset.tour;
      if (action === 'prev') {
        this.callbacks.onTourPrev();
      } else if (action === 'next') {
        this.callbacks.onTourNext();
      } else if (action === 'toggle') {
        this.callbacks.onTourToggle();
      } else if (action === 'narrate') {
        this.callbacks.onTourNarration();
      } else if (action === 'exit') {
        this.callbacks.onTourExit();
      }
    });

    this.missionToggle.addEventListener('click', () => this.callbacks.onMissionToggle());
    this.missionSpeed.addEventListener('click', () => this.callbacks.onMissionSpeed());
    this.missionCancel.addEventListener('click', () => this.callbacks.onMissionCancel());

    for (const trigger of document.querySelectorAll<HTMLButtonElement>('[data-dossier-open]')) {
      trigger.addEventListener('click', () => this.setDossierOpen(true));
    }
    requireElement<HTMLButtonElement>('#dossier-close').addEventListener('click', () => {
      this.setDossierOpen(false);
    });
    this.shareLink.addEventListener('click', () => this.callbacks.onCopyLink());
    this.saveImage.addEventListener('click', () => this.callbacks.onSaveImage());
    this.fullscreenButton.addEventListener('click', () => this.callbacks.onToggleFullscreen());
    window.addEventListener('keydown', this.handleKeydown);

    this.app.addEventListener('pointerdown', () => this.touchHint.classList.remove('is-visible'), {
      once: true,
    });

    this.updateMissionDays();
    this.updateClock();
    this.satelliteTimer = window.setInterval(() => this.updateMissionDays(), 60_000);
    this.utcTimer = window.setInterval(() => this.updateClock(), 1_000);
  }

  private readonly handleKeydown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      if (!this.controlsPanel.hidden) {
        this.setControlsOpen(false);
        return;
      }
      this.setDossierOpen(false);
    }
  };

  private readonly handleDocumentPointerDown = (event: PointerEvent): void => {
    if (this.controlsPanel.hidden) {
      return;
    }
    if (!this.controls.contains(event.target as Node)) {
      this.setControlsOpen(false);
    }
  };

  private setControlsOpen(open: boolean): void {
    this.controlsPanel.hidden = !open;
    this.controlsToggle.setAttribute('aria-expanded', String(open));
    this.controls.classList.toggle('is-open', open);
  }

  /** 是否有需要用户阅读的浮层；空闲回全景据此让路。 */
  get isOverlayOpen(): boolean {
    return this.activeId !== undefined || this.dossier.classList.contains('is-open');
  }

  get activeModuleId(): string | undefined {
    return this.activeId;
  }

  get labelsShown(): boolean {
    return this.labelsVisible;
  }

  dispose(): void {
    window.clearInterval(this.satelliteTimer);
    window.clearInterval(this.utcTimer);
    window.clearTimeout(this.toastTimer);
    window.removeEventListener('keydown', this.handleKeydown);
    window.removeEventListener('resize', this.handleLabelResize);
    document.removeEventListener('pointerdown', this.handleDocumentPointerDown, true);
  }

  bindStation(station: Station): void {
    this.station = station;
    this.indexList.replaceChildren();

    station.hotspots.forEach((hotspot, position) => {
      const code = hotspot.code ?? pad2(position + 1);

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'label';
      button.dataset.id = hotspot.id;
      button.setAttribute('aria-label', `查看${hotspot.title}`);
      button.innerHTML = `
        <span class="label__no">${code}</span>
        <span class="label__name">${hotspot.short ?? hotspot.title}</span>
      `;
      button.addEventListener('click', () => {
        this.select(hotspot);
        this.callbacks.onFocus(hotspot.id);
      });
      this.labelsLayer.append(button);
      this.buttons.set(hotspot.id, button);

      const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      line.style.display = 'none';
      this.labelLines.append(line);
      this.lines.set(hotspot.id, line);

      const anchor = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      anchor.setAttribute('r', '1.6');
      anchor.setAttribute('fill', 'rgba(236, 228, 213, 0.55)');
      anchor.style.display = 'none';
      this.labelLines.append(anchor);
      this.anchors.set(hotspot.id, anchor);

      const label = hotspot.short ?? hotspot.title;
      // 极窄屏每列只有约 50px，五字全称会被省略号截断，用去掉通名的简称
      const compact = label.replace(/核心舱|实验舱|载人飞船|货运飞船|飞船|货运|柔性|空间/g, '');
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'index__item';
      item.dataset.id = hotspot.id;
      item.innerHTML = `
        <span class="index__no">${code}</span>
        <span class="index__name index__name--full">${label}</span>
        <span class="index__name index__name--compact">${compact}</span>
        <span class="index__meta">${hotspot.meta ?? hotspot.en}</span>
      `;
      item.addEventListener('click', () => {
        this.select(hotspot);
        this.callbacks.onFocus(hotspot.id);
      });
      this.indexList.append(item);
      this.indexItems.set(hotspot.id, item);
    });

    window.requestAnimationFrame(() => this.measureLabels());
    window.addEventListener('resize', this.handleLabelResize);
  }

  setAutoRotate(enabled: boolean): void {
    this.orbitButton.classList.toggle('is-active', enabled);
    this.orbitButton.setAttribute('aria-pressed', String(enabled));
  }

  /** 演示模式是否开启，供全屏联动判断当前状态。 */
  get isPresenting(): boolean {
    return this.app.classList.contains('app-is-presenting');
  }

  /**
   * 演示模式：放大字号、提高对比度、收起次要读数并联动全屏，
   * 面向投影与远距离观看；再按一次恢复常规视图。
   */
  togglePresentation(): void {
    const active = !this.isPresenting;
    this.app.classList.toggle('app-is-presenting', active);
    this.presentButton.classList.toggle('is-active', active);
    this.presentButton.setAttribute('aria-pressed', String(active));
    // 演示期间收起分组面板，入口按钮同时充当退出入口
    this.setControlsOpen(false);
    this.controlsToggle.textContent = active ? '退出演示' : '控制';
    // 字号变化会改变标注实际宽高，下一帧重新测量后再参与引线排布
    window.requestAnimationFrame(() => this.measureLabels());
    this.callbacks.onPresentationChange?.(active);
    this.showToast(active ? '演示模式已开启 · 按 P 退出' : '演示模式已关闭');
  }

  /** 统一切换结构标注：同步按钮、引线层与无障碍状态。 */
  setLabelsVisible(visible: boolean): void {
    this.labelsVisible = visible;
    this.labelsButton.classList.toggle('is-active', visible);
    this.labelsButton.setAttribute('aria-pressed', String(visible));
    this.labelsLayer.classList.toggle('is-off', !visible);
    this.labelLines.classList.toggle('is-off', !visible);
    this.labelsLayer.inert = !visible;
    this.callbacks.onLabelsChange?.(visible);
  }

  /** 供深链接与快捷键复用：按 id 打开舱段档案卡并聚焦镜头。 */
  openHotspot(id: string): boolean {
    const hotspot = this.station?.hotspots.find((item) => item.id === id);
    if (!hotspot) {
      return false;
    }
    this.select(hotspot);
    this.callbacks.onFocus(id);
    return true;
  }

  /** 更新时间倍速按钮的文案与激活态；warp = 0 表示暂停，同样算激活态。 */
  setWarp(warp: number): void {
    const paused = warp === 0;
    const active = paused || warp > 1;
    this.warpButton.textContent = paused ? '时间 暂停' : `时间 ×${warp}`;
    this.warpButton.classList.toggle('is-active', active);
    this.warpButton.setAttribute('aria-pressed', String(active));
  }

  /** 工具操作结果的非阻塞提示：复用同一个节点，重复调用会重置计时。 */
  showToast(message: string, duration = 2400): void {
    this.toast.textContent = message;
    this.toast.classList.add('is-visible');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toast.classList.remove('is-visible');
    }, duration);
  }

  /** 全屏按钮文案与 aria-pressed 跟随浏览器实际状态。 */
  setFullscreen(active: boolean): void {
    this.fullscreenButton.textContent = active ? '退出全屏' : '全屏查看';
    this.fullscreenButton.setAttribute('aria-pressed', String(active));
  }

  /** 每帧同步轨道遥测；文字读数按 0.4 s 节流，小图上的站体位置逐帧平滑。 */
  setOrbit(telemetry: OrbitTelemetry): void {
    const angle = telemetry.phase * Math.PI * 2;
    this.orbitDot.setAttribute('cx', (28 + Math.cos(angle) * 27).toFixed(2));
    this.orbitDot.setAttribute('cy', (28 + Math.sin(angle) * 27).toFixed(2));

    const now = performance.now();
    if (now - this.lastOrbitReadout < 400) {
      return;
    }
    this.lastOrbitReadout = now;

    const altitude = telemetry.altitude.toFixed(1);
    const velocity = telemetry.velocity.toFixed(2);
    this.altitude.textContent = altitude;
    this.velocity.textContent = velocity;
    this.tickerAltitude.textContent = altitude;
    this.tickerVelocity.textContent = velocity;

    const latitudeMark = telemetry.latitude >= 0 ? 'N' : 'S';
    const longitudeMark = telemetry.longitude >= 0 ? 'E' : 'W';
    this.orbitSubpoint.textContent = `${Math.abs(telemetry.latitude).toFixed(1)}°${latitudeMark} ${Math.abs(
      telemetry.longitude,
    ).toFixed(1)}°${longitudeMark}`;

    const sunlit = telemetry.sunlight > 0.5;
    this.orbitLight.textContent = sunlit ? '日照' : '地影';
    this.orbitLight.classList.toggle('is-eclipse', !sunlit);

    const period = telemetry.period.toFixed(1);
    const beta = telemetry.beta.toFixed(1);
    this.orbitPeriod.textContent = period;
    this.orbitBeta.textContent = beta;
    this.tickerPeriod.textContent = period;
    this.tickerBeta.textContent = beta;
  }

  /** 对接任务面板：开始、逐阶段刷新、结束。 */
  beginMission(vehicle: string, stages: MissionStageInfo[]): void {
    this.missionVehicle.textContent = vehicle;
    this.missionStage.textContent = stages[0]?.name ?? '分离撤离';
    this.missionDistance.textContent = '0.0 m';
    this.missionProgress.style.width = '0%';
    this.missionDesc.textContent = stages[0]?.desc ?? '';
    this.mission.classList.add('is-open');
    this.mission.setAttribute('aria-hidden', 'false');
    this.mission.inert = false;
    this.mission.classList.remove('is-paused');
    this.missionToggle.textContent = '暂停';
    this.missionSpeed.textContent = '×1';
    this.missionStageIndex = -1;
    this.missionLive.textContent = '';

    this.missionTicks = stages.map((stage, index) => {
      const tick = document.createElement('span');
      tick.className = 'mission__tick';
      tick.title = `${pad2(index + 1)} ${stage.name}`;
      return tick;
    });
    this.missionTimeline.replaceChildren(...this.missionTicks);

    this.setDockingMode(true);
  }

  updateMission(
    stageIndex: number,
    stage: string,
    desc: string,
    distance: number,
    progress: number,
  ): void {
    this.missionStage.textContent = stage;
    this.missionDistance.textContent = `${distance.toFixed(1)} m`;
    this.missionProgress.style.width = `${Math.round(progress * 100)}%`;

    if (stageIndex !== this.missionStageIndex) {
      this.missionStageIndex = stageIndex;
      this.missionDesc.textContent = desc;
      // 只播报阶段变化，距离读数每帧刷新不进 live region
      this.missionLive.textContent = `${stage}。${desc}`;
      this.missionTicks.forEach((tick, index) => {
        tick.classList.toggle('is-done', index < stageIndex);
        tick.classList.toggle('is-current', index === stageIndex);
      });
    }
  }

  setMissionPaused(paused: boolean): void {
    this.mission.classList.toggle('is-paused', paused);
    this.missionToggle.textContent = paused ? '继续' : '暂停';
  }

  setMissionSpeed(speed: number): void {
    this.missionSpeed.textContent = `×${speed}`;
  }

  /** 对接期间锁住会打断任务的操作入口，结束后恢复。 */
  setMissionOverlay(active: boolean): void {
    for (const action of ['dock', 'tour', 'reset'] as const) {
      const button = this.controls.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
      if (button) {
        button.disabled = active;
      }
    }
    this.labelsLayer.inert = active;
    this.indexList.inert = active;
  }

  endMission(): void {
    this.mission.classList.remove('is-open');
    this.mission.setAttribute('aria-hidden', 'true');
    this.mission.inert = true;
    this.mission.classList.remove('is-paused');
    this.setDockingMode(false);
  }

  /** 导览面板：逐镜刷新标题、字幕与进度，并同步播放状态。 */
  setTourMode(active: boolean): void {
    this.tourMode = active;
    this.app.classList.toggle('app-is-touring', active);
    this.tour.classList.toggle('is-open', active);
    this.tour.setAttribute('aria-hidden', String(!active));
    this.tourButton.classList.toggle('is-active', active);
    this.tourButton.setAttribute('aria-pressed', String(active));
    if (active) {
      this.clearSelection();
      this.hideLabels();
    } else {
      this.tourProgress.style.width = '0%';
    }
  }

  beginTourStep(
    index: number,
    total: number,
    title: string,
    text: string,
    nextTitle?: string,
  ): void {
    this.tourCounter.textContent = `${pad2(index)} / ${pad2(total)}`;
    this.tourTitle.textContent = title;
    this.tourText.textContent = text;
    this.tourNext.textContent = nextTitle ? `下一镜 · ${nextTitle}` : '最后一镜 · 随后进入对接演示';
    this.tourProgress.style.width = '0%';
  }

  /** 旁白开关：只同步按钮状态，实际语音由应用层控制。 */
  setTourNarration(enabled: boolean): void {
    this.tourNarrate.textContent = enabled ? '旁白 开' : '旁白 关';
    this.tourNarrate.setAttribute('aria-pressed', String(enabled));
  }

  /** 纯净模式：隐藏界面装饰，只保留讲解字幕与对接信息。 */
  toggleCleanMode(): void {
    this.setCleanMode(!this.isCleanMode);
  }

  get isCleanMode(): boolean {
    return this.app.classList.contains('app-is-clean');
  }

  setCleanMode(active: boolean): void {
    this.app.classList.toggle('app-is-clean', active);
    this.showToast(active ? '已隐藏界面 · 按 H 或 Esc 恢复' : '界面已恢复');
  }

  setTourProgress(progress: number): void {
    this.tourProgress.style.width = `${Math.round(progress * 100)}%`;
  }

  setTourPlaying(playing: boolean): void {
    this.tourToggle.textContent = playing ? '暂停' : '继续';
    this.tour.classList.toggle('is-paused', !playing);
  }

  private setDossierOpen(open: boolean): void {
    this.dossier.classList.toggle('is-open', open);
    this.dossier.setAttribute('aria-hidden', String(!open));
  }

  dismissCard(): void {
    this.clearSelection();
  }

  /** 对接演示期间隐藏舱段标注，避免引线指向已经离开端口的飞船。 */
  private setDockingMode(active: boolean): void {
    this.dockingMode = active;
    if (active) {
      this.hideLabels();
    }
  }

  /** 对接与导览期间统一清空标注和引线，避免画面里留下无主折线。 */
  private hideLabels(): void {
    for (const button of this.buttons.values()) {
      button.classList.remove('is-visible');
      this.setLabelFocusable(button, false);
    }
    for (const line of this.lines.values()) {
      line.style.display = 'none';
    }
    for (const anchor of this.anchors.values()) {
      anchor.style.display = 'none';
    }
  }

  setLoadingProgress(progress: number): void {
    const percent = Math.round(THREE.MathUtils.clamp(progress, 0, 1) * 100);
    this.loaderBar.style.width = `${percent}%`;
    this.loaderPercent.textContent = `${percent}%`;

    if (progress < 0.2) {
      this.loaderStatus.textContent = '正在建立轨道参考系';
    } else if (progress < 0.55) {
      this.loaderStatus.textContent = '正在生成舱体表面材质';
    } else if (progress < 0.85) {
      this.loaderStatus.textContent = '正在装配三舱 T 字构型';
    } else {
      this.loaderStatus.textContent = '正在校准太阳翼对日姿态';
    }
  }

  finishLoading(): void {
    this.loaderBar.style.width = '100%';
    this.loaderPercent.textContent = '100%';
    this.loaderStatus.textContent = '在轨构型已建立';

    window.setTimeout(() => {
      this.loader.classList.add('is-done');
      this.app.classList.add('app-is-ready');

      // 触摸提示等场景真正露出后再出现，否则会被加载页整个吃掉展示时间
      if (window.matchMedia('(hover: none)').matches) {
        window.setTimeout(() => this.touchHint.classList.add('is-visible'), 900);
        window.setTimeout(() => this.touchHint.classList.remove('is-visible'), 8600);
      }
    }, 460);
  }

  /** WebGL 上下文丢失：暂停渲染循环并给出可恢复的提示。 */
  showContextLost(): void {
    this.loader.classList.add('is-done');
    this.errorTitle.textContent = '渲染上下文已丢失';
    this.errorBody.textContent = '正在等待显卡恢复，画面会自动继续；若长时间无响应请刷新页面。';
    this.errorPanel.hidden = false;
  }

  hideContextLost(): void {
    this.errorTitle.textContent = '无法初始化三维场景';
    this.errorBody.textContent =
      '当前浏览器或设备不支持 WebGL 2，请使用最新版 Chrome、Edge 或 Safari 访问。';
    this.errorPanel.hidden = true;
  }

  updateLabels(camera: THREE.PerspectiveCamera): void {
    if (!this.labelsVisible || this.dockingMode || this.tourMode) {
      return;
    }

    const station = this.station;
    if (!station) {
      return;
    }

    const width = window.innerWidth;
    const height = window.innerHeight;

    // 工程制图式标注：标注不再浮在模型上，而是排到画面两侧的窄列里，
    // 用折线引线指回舱段，避免七个黑框压在空间站主体上。
    const presenting = this.isPresenting;
    const edge = Math.min(26, Math.max(16, width * 0.035));
    // 演示模式字号更大，标注列同步加宽，避免长舱段名挤进模型区
    const columnWidth = presenting
      ? Math.min(178, Math.max(108, width * 0.2))
      : Math.min(132, Math.max(84, width * 0.17));
    const leftInner = edge + columnWidth;
    const rightInner = width - edge - columnWidth;
    // 演示模式索引栏更高，底部留白同步上移
    const bottomLimit = height - (presenting ? 132 : 116);

    const masthead = this.masthead;
    const telemetry = this.telemetry;
    const mastheadBottom =
      masthead && masthead.offsetParent !== null ? masthead.getBoundingClientRect().bottom : 0;
    const telemetryBottom =
      telemetry && telemetry.offsetParent !== null ? telemetry.getBoundingClientRect().bottom : 0;
    const leftTop = Math.max(96, mastheadBottom + 26);
    const rightTop = Math.max(96, telemetryBottom + 26);
    // 右下角控制入口始终占据同一位置，右侧标注列统一让开它
    const rightLimit =
      this.controls.offsetParent !== null
        ? Math.min(bottomLimit, this.controlsToggle.getBoundingClientRect().top - 10)
        : bottomLimit;

    camera.getWorldDirection(this.forward);
    station.root.updateWorldMatrix(true, false);

    const candidates: Array<{
      button: HTMLButtonElement;
      line: SVGPolylineElement;
      anchorPoint: SVGCircleElement;
      anchorX: number;
      anchorY: number;
      left: boolean;
    }> = [];

    for (const hotspot of station.hotspots) {
      const button = this.buttons.get(hotspot.id);
      const line = this.lines.get(hotspot.id);
      const anchorPoint = this.anchors.get(hotspot.id);
      if (!button || !line || !anchorPoint) {
        continue;
      }

      // 聚焦舱段时只保留当前标注与引线，其余引线会被纸卡遮住一半，
      // 只剩几条无主线的折线指向画面边缘，反而更乱。
      if (this.activeId !== undefined && hotspot.id !== this.activeId) {
        this.setLabelVisible(button, false);
        this.setLineDisplay(line, false);
        this.setLineDisplay(anchorPoint, false);
        continue;
      }

      this.worldPosition.copy(hotspot.anchor);
      station.root.localToWorld(this.worldPosition);

      this.projected.copy(this.worldPosition).project(camera);
      this.toCamera.copy(this.worldPosition).sub(camera.position);
      const facing = this.toCamera.dot(this.forward) > 0;
      const inFrame =
        facing &&
        this.projected.z > -1 &&
        this.projected.z < 1 &&
        Math.abs(this.projected.x) < 1.05 &&
        Math.abs(this.projected.y) < 1.05;

      if (!inFrame) {
        this.setLabelVisible(button, false);
        this.setLineDisplay(line, false);
        this.setLineDisplay(anchorPoint, false);
        continue;
      }

      const anchorX = (this.projected.x * 0.5 + 0.5) * width;
      const anchorY = (-this.projected.y * 0.5 + 0.5) * height;

      this.setLabelVisible(button, true);
      this.setLineDisplay(line, true);
      this.setLineDisplay(anchorPoint, true);

      candidates.push({
        button,
        line,
        anchorPoint,
        anchorX,
        anchorY,
        left: anchorX < (leftInner + rightInner) / 2,
      });
    }

    for (const side of [true, false]) {
      const items = candidates.filter((item) => item.left === side);
      if (items.length === 0) {
        continue;
      }

      items.sort((a, b) => a.anchorY - b.anchorY);

      const top = side ? leftTop : rightTop;
      const limit = side ? bottomLimit : rightLimit;
      const available = limit - top;
      const heights = items.map(
        (item) => this.labelSize.get(item.button.dataset.id ?? '')?.height ?? 20,
      );
      const tallest = Math.max(...heights, 18);
      const gap =
        items.length > 1
          ? THREE.MathUtils.clamp((available - items.length * tallest) / (items.length - 1), 4, 22)
          : 0;

      // 先按锚点高度顺排，再回推一次，保证整列不越过底栏
      const positions: number[] = [];
      let cursor = top + tallest / 2;
      for (const item of items) {
        const y = Math.max(cursor, item.anchorY);
        positions.push(y);
        cursor = y + tallest + gap;
      }
      const overflow =
        positions.length > 0 ? positions[positions.length - 1]! + tallest / 2 - limit : 0;
      if (overflow > 0) {
        for (let index = 0; index < positions.length; index += 1) {
          positions[index] = Math.max(top + tallest / 2, positions[index]! - overflow);
        }
      }

      items.forEach((item, index) => {
        const y = THREE.MathUtils.clamp(positions[index]!, top + tallest / 2, limit);
        const size = this.labelSize.get(item.button.dataset.id ?? '') ?? { width: 96, height: 20 };
        const labelWidth = Math.min(size.width, columnWidth);
        const id = item.button.dataset.id ?? '';

        if (item.button.classList.contains('is-left') !== side) {
          item.button.classList.toggle('is-left', side);
          item.button.classList.toggle('is-right', !side);
        }

        let layout = this.labelLayout.get(id);
        if (!layout) {
          layout = { left: '', top: '', points: '', anchor: '' };
          this.labelLayout.set(id, layout);
        }

        const leftValue = side
          ? `${(leftInner - labelWidth).toFixed(1)}px`
          : `${rightInner.toFixed(1)}px`;
        if (layout.left !== leftValue) {
          layout.left = leftValue;
          item.button.style.left = leftValue;
        }
        const topValue = `${y.toFixed(1)}px`;
        if (layout.top !== topValue) {
          layout.top = topValue;
          item.button.style.top = topValue;
        }

        const elbowX = side ? leftInner + 7 : rightInner - 7;
        const endX = side ? leftInner : rightInner;
        const points = `${item.anchorX.toFixed(1)},${item.anchorY.toFixed(1)} ${elbowX.toFixed(
          1,
        )},${y.toFixed(1)} ${endX.toFixed(1)},${y.toFixed(1)}`;
        if (layout.points !== points) {
          layout.points = points;
          item.line.setAttribute('points', points);
        }

        const anchorCx = item.anchorX.toFixed(1);
        const anchorCy = item.anchorY.toFixed(1);
        const anchor = `${anchorCx},${anchorCy}`;
        if (layout.anchor !== anchor) {
          layout.anchor = anchor;
          item.anchorPoint.setAttribute('cx', anchorCx);
          item.anchorPoint.setAttribute('cy', anchorCy);
        }
      });
    }
  }

  /** 标注可见性只在状态变化时写 class，并同步 Tab 可达性。 */
  private setLabelVisible(button: HTMLButtonElement, visible: boolean): void {
    if (button.classList.contains('is-visible') !== visible) {
      button.classList.toggle('is-visible', visible);
    }
    this.setLabelFocusable(button, visible);
  }

  /** 引线与锚点只在显示状态变化时写样式。 */
  private setLineDisplay(element: SVGElement, visible: boolean): void {
    const display = visible ? '' : 'none';
    if (element.style.display !== display) {
      element.style.display = display;
    }
  }

  private readonly handleLabelResize = (): void => {
    window.requestAnimationFrame(() => this.measureLabels());
  };

  private measureLabels(): void {
    for (const [id, button] of this.buttons) {
      this.labelSize.set(id, {
        width: button.offsetWidth || 96,
        height: button.offsetHeight || 22,
      });
    }
  }

  private select(hotspot: Hotspot): void {
    this.previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.activeId = hotspot.id;
    for (const [id, button] of this.buttons) {
      button.classList.toggle('is-active', id === hotspot.id);
      this.setLabelFocusable(button, id === hotspot.id);
    }
    for (const [id, item] of this.indexItems) {
      item.classList.toggle('is-active', id === hotspot.id);
    }

    this.cardIndex.textContent = hotspot.code ?? '01';
    this.cardTitle.textContent = hotspot.info.title;
    this.cardEn.textContent = hotspot.info.en;
    this.cardDesc.textContent = hotspot.info.description;
    this.cardNarrative.innerHTML = [
      { label: '它是什么', text: hotspot.info.narrative.what },
      { label: '为什么这样设计', text: hotspot.info.narrative.why },
      { label: '观察要点', text: hotspot.info.narrative.how },
    ]
      .map(
        (item) =>
          `<div class="module-card__section"><dt>${item.label}</dt><dd>${item.text}</dd></div>`,
      )
      .join('');
    this.cardSpecs.innerHTML = hotspot.info.specs
      .map((spec) => `<div><dt>${spec.label}</dt><dd>${spec.value}</dd></div>`)
      .join('');
    this.card.classList.add('is-open');
    this.card.setAttribute('aria-hidden', 'false');
    this.card.inert = false;
    this.app.classList.add('app-is-focused');
    this.cardClose.focus({ preventScroll: true });
    // 选中态在演示模式下会增加底板内边距，标注宽高随之变化
    window.requestAnimationFrame(() => this.measureLabels());
    this.callbacks.onSelectionChange?.(hotspot.id);
  }

  private clearSelection(): void {
    const hadFocus = this.card.contains(document.activeElement);
    this.activeId = undefined;
    this.card.classList.remove('is-open');
    this.card.setAttribute('aria-hidden', 'true');
    this.card.inert = true;
    this.app.classList.remove('app-is-focused');
    for (const button of this.buttons.values()) {
      button.classList.remove('is-active');
      this.setLabelFocusable(button, true);
    }
    for (const item of this.indexItems.values()) {
      item.classList.remove('is-active');
    }
    if (hadFocus && this.previousFocus?.isConnected) {
      this.previousFocus.focus({ preventScroll: true });
    }
    this.previousFocus = null;
    window.requestAnimationFrame(() => this.measureLabels());
    this.callbacks.onSelectionChange?.(undefined);
  }

  /** 只让可见且当前选中的标注进入 Tab 序列，避免键盘落到隐藏按钮上。 */
  private setLabelFocusable(button: HTMLButtonElement, focusable: boolean): void {
    const tabIndex = focusable ? 0 : -1;
    if (button.tabIndex !== tabIndex) {
      button.tabIndex = tabIndex;
    }
  }

  private updateMissionDays(): void {
    const launch = new Date('2021-04-29T03:23:00Z').getTime();
    const days = Math.max(0, Math.floor((Date.now() - launch) / 86_400_000));
    this.missionDays.textContent = days.toLocaleString('zh-CN');
  }

  private updateClock(): void {
    const now = new Date();
    const clock = `${pad2(now.getUTCHours())}:${pad2(now.getUTCMinutes())}:${pad2(now.getUTCSeconds())}`;
    this.utcClock.textContent = clock;
    this.tickerClock.textContent = clock;
  }
}
