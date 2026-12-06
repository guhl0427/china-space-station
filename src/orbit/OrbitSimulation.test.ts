import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { OrbitSimulation, sunDirectionAt } from './OrbitSimulation';

const circularDistance = (a: number, b: number): number => {
  const diff = Math.abs(a - b) % 1;
  return Math.min(diff, 1 - diff);
};

describe('轨道解算', () => {
  it('初始遥测落在天宫真实参数附近', () => {
    const orbit = new OrbitSimulation();
    const telemetry = orbit.telemetry;

    expect(telemetry.altitude).toBeGreaterThan(388);
    expect(telemetry.altitude).toBeLessThan(391);
    expect(telemetry.velocity).toBeGreaterThan(7.5);
    expect(telemetry.velocity).toBeLessThan(7.8);
    expect(telemetry.period).toBeGreaterThan(90);
    expect(telemetry.period).toBeLessThan(95);
  });

  it('星下点与光照系数在有效范围内', () => {
    const orbit = new OrbitSimulation();
    const telemetry = orbit.telemetry;

    expect(Math.abs(telemetry.latitude)).toBeLessThanOrEqual(41.6);
    expect(telemetry.longitude).toBeGreaterThanOrEqual(-180);
    expect(telemetry.longitude).toBeLessThanOrEqual(180);
    expect(telemetry.sunlight).toBeGreaterThanOrEqual(0);
    expect(telemetry.sunlight).toBeLessThanOrEqual(1);
    expect(Number.isFinite(telemetry.beta)).toBe(true);
  });

  it('推进半个周期后相位相差约 0.5', () => {
    const orbit = new OrbitSimulation();
    const before = orbit.telemetry;
    orbit.advance((before.period * 60) / 2, 1);
    const after = orbit.telemetry;

    expect(circularDistance(after.phase, before.phase)).toBeCloseTo(0.5, 1);
  });

  it('太阳方向始终是单位向量', () => {
    const direction = sunDirectionAt(Date.now(), new THREE.Vector3());
    expect(direction.length()).toBeCloseTo(1, 6);
  });

  it('连续推进约两小时后遥测仍在有效范围内', () => {
    const orbit = new OrbitSimulation();
    for (let step = 0; step < 120; step += 1) {
      orbit.advance(60, 1);
    }
    const telemetry = orbit.telemetry;

    for (const value of [
      telemetry.altitude,
      telemetry.velocity,
      telemetry.period,
      telemetry.latitude,
      telemetry.longitude,
      telemetry.sunlight,
      telemetry.beta,
      telemetry.phase,
    ]) {
      expect(Number.isFinite(value)).toBe(true);
    }

    expect(telemetry.latitude).toBeGreaterThanOrEqual(-41.6);
    expect(telemetry.latitude).toBeLessThanOrEqual(41.6);
    expect(telemetry.longitude).toBeGreaterThanOrEqual(-180);
    expect(telemetry.longitude).toBeLessThanOrEqual(180);
    expect(telemetry.sunlight).toBeGreaterThanOrEqual(0);
    expect(telemetry.sunlight).toBeLessThanOrEqual(1);
    expect(telemetry.beta).toBeGreaterThan(-90);
    expect(telemetry.beta).toBeLessThan(90);
    expect(telemetry.period).toBeGreaterThan(90);
    expect(telemetry.period).toBeLessThan(95);
  });
});
