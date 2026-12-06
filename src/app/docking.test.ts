import { describe, expect, it } from 'vitest';
import {
  dockingProgressAt,
  dockingSeparationAt,
  dockingStageIndexAt,
  easeInOutCubic,
} from './docking';

describe('对接时序', () => {
  it('分离距离按阶段分段变化', () => {
    expect(dockingSeparationAt(0)).toBeCloseTo(0, 5);
    expect(dockingSeparationAt(2)).toBeGreaterThan(0);
    expect(dockingSeparationAt(2)).toBeLessThan(120);
    expect(dockingSeparationAt(4)).toBeCloseTo(120, 5);
    expect(dockingSeparationAt(5)).toBeCloseTo(120, 5);
    expect(dockingSeparationAt(6)).toBeCloseTo(120, 5);
    expect(dockingSeparationAt(10)).toBeGreaterThan(30);
    expect(dockingSeparationAt(10)).toBeLessThan(120);
    expect(dockingSeparationAt(15)).toBeCloseTo(30, 5);
    expect(dockingSeparationAt(16)).toBeCloseTo(30, 5);
    expect(dockingSeparationAt(18)).toBeCloseTo(30, 5);
    expect(dockingSeparationAt(21)).toBeGreaterThan(0);
    expect(dockingSeparationAt(21)).toBeLessThan(30);
    expect(dockingSeparationAt(25)).toBeCloseTo(0, 5);
    expect(dockingSeparationAt(30)).toBeCloseTo(0, 5);
  });

  it('阶段下标落在对应区间', () => {
    expect(dockingStageIndexAt(0)).toBe(0);
    expect(dockingStageIndexAt(3.9)).toBe(0);
    expect(dockingStageIndexAt(4)).toBe(1);
    expect(dockingStageIndexAt(5.9)).toBe(1);
    expect(dockingStageIndexAt(6)).toBe(2);
    expect(dockingStageIndexAt(14.9)).toBe(2);
    expect(dockingStageIndexAt(15)).toBe(3);
    expect(dockingStageIndexAt(18)).toBe(4);
    expect(dockingStageIndexAt(25)).toBe(5);
    expect(dockingStageIndexAt(26.5)).toBe(6);
    expect(dockingStageIndexAt(28)).toBe(7);
  });

  it('整体进度限制在 0..1', () => {
    expect(dockingProgressAt(0)).toBe(0);
    expect(dockingProgressAt(14)).toBeCloseTo(0.5, 5);
    expect(dockingProgressAt(28)).toBe(1);
    expect(dockingProgressAt(30)).toBe(1);
  });

  it('缓动函数端点固定', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
  });
});
