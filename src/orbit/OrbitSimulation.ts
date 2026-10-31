import * as THREE from 'three';

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

/** 真实轨道参数：天宫空间站 389.2 km 近圆轨道，倾角 41.5°。 */
const EARTH_RADIUS_KM = 6371;
const EARTH_MU = 398600.4418;
const EARTH_J2 = 1.08262668e-3;
/** 地球自转角速度（弧度/秒），用于星下点经度推算。 */
const EARTH_SPIN = 7.292115e-5;
const ALTITUDE_KM = 389.2;
const INCLINATION = 41.5 * DEG;
const ECCENTRICITY = 0.00008;

/** 页面原本的太阳方位：初始视角保持原有布光，之后随轨道真实演化。 */
const DESIGNED_SUN = new THREE.Vector3(0.34, 0.58, 0.74).normalize();

const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const t = THREE.MathUtils.clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** 低精度太阳星历（精度约 0.01°），只依赖时间，足够驱动光照与地影。 */
export function sunDirectionAt(timeMs: number, target: THREE.Vector3): THREE.Vector3 {
  const julianDay = 2440587.5 + timeMs / 86_400_000;
  const days = julianDay - 2451545.0;

  const meanLongitude = (280.46 + 0.9856474 * days) * DEG;
  const meanAnomaly = (357.528 + 0.9856003 * days) * DEG;
  const eclipticLongitude =
    meanLongitude + (1.915 * Math.sin(meanAnomaly) + 0.02 * Math.sin(2 * meanAnomaly)) * DEG;
  const obliquity = (23.439 - 0.0000004 * days) * DEG;

  target.set(
    Math.cos(eclipticLongitude),
    Math.cos(obliquity) * Math.sin(eclipticLongitude),
    Math.sin(obliquity) * Math.sin(eclipticLongitude),
  );
  return target;
}

export interface OrbitTelemetry {
  /** 当前轨道高度，km */
  altitude: number;
  /** 当前惯性速度，km/s */
  velocity: number;
  /** 轨道周期，分钟 */
  period: number;
  /** 星下点纬度，度 */
  latitude: number;
  /** 星下点经度，度，东经为正 */
  longitude: number;
  /** 日照系数，1 为全日照，0 为地影 */
  sunlight: number;
  /** 轨道相位 0..1（升交点起算） */
  phase: number;
  /** 太阳与轨道面夹角，度 */
  beta: number;
}

/**
 * 空间站在轨运动解算：
 * - 近圆开普勒轨道 + J2 节点进动（倾斜 41.5° 轨道的 Ω̇ ≈ -5.6°/天）
 * - 太阳方位由太阳星历给出，再投影到“地心指向站、速度指向前”的局部坐标
 * - 地影按地球在站上视半径（约 70.4°）判定，带一点半影过渡
 *
 * 场景中站体固定于原点、地球固定在下方的构图不变，只让时间、光照、
 * 星下点与太阳翼对日角随真实轨道演化，避免把 55 m 的站体放进 6000 单位的
 * 地球里而丢失构图。
 */
export class OrbitSimulation {
  /** 世界坐标（站体局部坐标）下的太阳方向。 */
  readonly sunScene = new THREE.Vector3();
  /** 太阳的 ECI 方向，供环境与星下点推算。 */
  readonly sunEci = new THREE.Vector3();

  private readonly epochMs = Date.now();
  private readonly semiMajor: number;
  private readonly meanMotion: number;
  private readonly raanRate: number;
  private readonly periodSeconds: number;

  private raan0 = 0;
  private meanAnomaly0 = 0;
  /** 把局部轨道坐标系的水平朝向旋到原设计方位角的固定偏航。 */
  private heading = 0;
  private elapsedSeconds = 0;
  private phaseValue = 0;
  private sunlitValue = 1;
  private betaValue = 0;
  private latitudeValue = 0;
  private longitudeValue = 0;
  private altitudeValue = ALTITUDE_KM;
  private velocityValue = 7.68;
  /** 站下地面相对站体的累计转角，驱动地球贴图转动。 */
  private groundAngle = 0;

  private readonly position = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private readonly nodeAxis = new THREE.Vector3();
  private readonly transverseAxis = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();

  constructor() {
    const radius = EARTH_RADIUS_KM + ALTITUDE_KM;
    this.semiMajor = radius;
    this.meanMotion = Math.sqrt(EARTH_MU / (radius * radius * radius));
    this.periodSeconds = (2 * Math.PI) / this.meanMotion;
    this.raanRate =
      -1.5 * this.meanMotion * EARTH_J2 * (EARTH_RADIUS_KM / radius) ** 2 * Math.cos(INCLINATION);

    sunDirectionAt(this.epochMs, this.sunEci);
    this.chooseElements();
    this.propagate(0);
  }

  /** 让太阳初始方位贴近页面原有布光，同时保证轨道相位不在起点就落入地影。 */
  private chooseElements(): void {
    const sun = this.sunEci;
    const sinInclination = Math.sin(INCLINATION);
    const cosInclination = Math.cos(INCLINATION);

    // 让太阳与轨道面的夹角等于原设计方位的水平分量，初始光照才能完全复现
    const betaTarget = Math.asin(Math.hypot(DESIGNED_SUN.x, DESIGNED_SUN.z));
    let sinBeta = Math.sin(betaTarget);

    // Ω 由 sinβ = sin i (s_x sinΩ - s_y cosΩ) + cos i s_z 解出，
    // 若当天的太阳赤纬使目标 β 不可达，则夹到可达范围内。
    const horizontal = Math.hypot(sun.x, sun.y);
    const ratio = THREE.MathUtils.clamp(
      (sinBeta - cosInclination * sun.z) / (sinInclination * horizontal),
      -1,
      1,
    );
    sinBeta = sinInclination * horizontal * ratio + cosInclination * sun.z;
    const beta = Math.asin(THREE.MathUtils.clamp(sinBeta, -1, 1));
    const cosBeta = Math.cos(beta);
    this.betaValue = beta * RAD;

    const phi = Math.atan2(sun.y, sun.x);
    this.raan0 = phi + Math.asin(ratio);
    this.buildOrbitAxes(this.raan0);

    // 初始太阳仰角沿用原布光；若与 β 不相容则取可达到的最高仰角
    const sinElevation = Math.min(DESIGNED_SUN.y, cosBeta);
    const phaseOffset = Math.acos(THREE.MathUtils.clamp(sinElevation / cosBeta, -1, 1));
    const sunPhase = Math.atan2(sun.dot(this.transverseAxis), sun.dot(this.nodeAxis));
    this.meanAnomaly0 = sunPhase + phaseOffset;

    // 站体局部水平朝向旋到原设计的太阳方位角，之后保持这一固定偏航
    this.buildLocalBasis();
    const sx = sun.dot(this.forward);
    const sz = sun.dot(this.side);
    const designedAzimuth = Math.atan2(DESIGNED_SUN.x, DESIGNED_SUN.z);
    this.heading = designedAzimuth - Math.atan2(sx, sz);
  }

  private buildOrbitAxes(raan: number): void {
    const cosNode = Math.cos(raan);
    const sinNode = Math.sin(raan);
    const cosInc = Math.cos(INCLINATION);
    const sinInc = Math.sin(INCLINATION);
    this.nodeAxis.set(cosNode, sinNode, 0);
    this.transverseAxis.set(-sinNode * cosInc, cosNode * cosInc, sinInc);
  }

  private buildLocalBasis(): void {
    const phase = this.meanAnomaly0;
    this.position
      .copy(this.nodeAxis)
      .multiplyScalar(Math.cos(phase))
      .addScaledVector(this.transverseAxis, Math.sin(phase));
    this.velocity
      .copy(this.nodeAxis)
      .multiplyScalar(-Math.sin(phase))
      .addScaledVector(this.transverseAxis, Math.cos(phase));

    this.up.copy(this.position).normalize();
    this.forward.copy(this.velocity).normalize();
    this.side.crossVectors(this.forward, this.up).normalize();
  }

  /** 推进仿真时钟；warp 为时间倍速。 */
  advance(deltaSeconds: number, warp: number): void {
    const step = deltaSeconds * warp;
    this.elapsedSeconds += step;
    this.propagate(this.elapsedSeconds);
    // 站下地面相对站体的转角 ≈ 轨道角速度 - 地球自转，一个轨道约转一圈
    this.groundAngle += (this.meanMotion - EARTH_SPIN) * step;
  }

  private propagate(elapsed: number): void {
    const eccentricAnomaly = this.meanAnomaly0 + this.meanMotion * elapsed;
    const trueAnomaly = eccentricAnomaly + 2 * ECCENTRICITY * Math.sin(eccentricAnomaly);
    const radius = this.semiMajor * (1 - ECCENTRICITY * Math.cos(eccentricAnomaly));
    const raan = this.raan0 + this.raanRate * elapsed;
    this.buildOrbitAxes(raan);

    const cosU = Math.cos(trueAnomaly);
    const sinU = Math.sin(trueAnomaly);
    this.position
      .copy(this.nodeAxis)
      .multiplyScalar(radius * cosU)
      .addScaledVector(this.transverseAxis, radius * sinU);
    this.velocity
      .copy(this.nodeAxis)
      .multiplyScalar(-sinU)
      .addScaledVector(this.transverseAxis, cosU)
      .normalize();

    this.altitudeValue = radius - EARTH_RADIUS_KM;
    this.velocityValue = Math.sqrt(EARTH_MU * (2 / radius - 1 / this.semiMajor));
    this.phaseValue =
      (((trueAnomaly % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2);

    this.updateSunDirection();
    this.updateEclipse(radius);
    this.updateSubPoint();
  }

  private updateSunDirection(): void {
    sunDirectionAt(this.epochMs + this.elapsedSeconds * 1000, this.sunEci);

    this.up.copy(this.position).normalize();
    this.forward.copy(this.velocity);
    this.side.crossVectors(this.forward, this.up).normalize();

    // 固定偏航：绕“天顶”轴把太阳方位旋回原设计方位。
    // forward 与 side 都垂直于 up，二者按 up 轴旋转时是完整矢量的线性组合，
    // 不能只改 x/z 分量（up 并不等同于世界 Y 轴）。
    const cosHeading = Math.cos(this.heading);
    const sinHeading = Math.sin(this.heading);
    const forwardX = this.forward.x;
    const forwardY = this.forward.y;
    const forwardZ = this.forward.z;
    const sideX = this.side.x;
    const sideY = this.side.y;
    const sideZ = this.side.z;

    this.forward.set(
      forwardX * cosHeading + sideX * sinHeading,
      forwardY * cosHeading + sideY * sinHeading,
      forwardZ * cosHeading + sideZ * sinHeading,
    );
    this.side.set(
      sideX * cosHeading - forwardX * sinHeading,
      sideY * cosHeading - forwardY * sinHeading,
      sideZ * cosHeading - forwardZ * sinHeading,
    );

    this.sunScene.set(
      this.sunEci.dot(this.forward),
      this.sunEci.dot(this.up),
      this.sunEci.dot(this.side),
    );
    this.sunScene.normalize();

    this.normal.crossVectors(this.up, this.velocity);
    this.betaValue = Math.asin(THREE.MathUtils.clamp(this.sunEci.dot(this.normal), -1, 1)) * RAD;
  }

  private updateEclipse(radius: number): void {
    // 太阳方向与地心方向（-r̂）的夹角小于地球视半径时进入地影
    const nadirAngle = Math.acos(THREE.MathUtils.clamp(-this.sunEci.dot(this.up), -1, 1));
    const earthAngularRadius = Math.asin(EARTH_RADIUS_KM / radius);
    this.sunlitValue = smoothstep(
      earthAngularRadius - 0.15 * DEG,
      earthAngularRadius + 0.45 * DEG,
      nadirAngle,
    );
  }

  private updateSubPoint(): void {
    const julianDay = 2440587.5 + (this.epochMs + this.elapsedSeconds * 1000) / 86_400_000;
    const gmst = (280.46061837 + 360.98564736629 * (julianDay - 2451545.0)) * DEG;

    const lat = Math.asin(this.position.z / this.position.length());
    let lon = Math.atan2(this.position.y, this.position.x) - gmst;
    lon = ((((lon + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;

    this.latitudeValue = lat * RAD;
    this.longitudeValue = lon * RAD;
  }

  get telemetry(): OrbitTelemetry {
    return {
      altitude: this.altitudeValue,
      velocity: this.velocityValue,
      period: this.periodSeconds / 60,
      latitude: this.latitudeValue,
      longitude: this.longitudeValue,
      sunlight: this.sunlitValue,
      phase: this.phaseValue,
      beta: this.betaValue,
    };
  }

  get sunlit(): boolean {
    return this.sunlitValue > 0.5;
  }

  get groundRotation(): number {
    return this.groundAngle;
  }

  get sunRadiance(): number {
    return this.sunlitValue;
  }
}
