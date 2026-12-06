import { describe, expect, it } from 'vitest';
import { qualityFor } from './RenderQuality';

describe('画质档位', () => {
  it('低内存或触屏设备落到低档', () => {
    const low = qualityFor(4, 8, false, 2);
    expect(low.tier).toBe('low');
    expect(low.pixelRatio).toBe(1);
    expect(low.samples).toBe(0);
    expect(low.bloom).toBe(false);
    expect(low.shadowMapSize).toBe(512);

    expect(qualityFor(16, 16, true, 2).tier).toBe('low');
  });

  it('中端设备落到中档', () => {
    const medium = qualityFor(8, 8, false, 2);
    expect(medium.tier).toBe('medium');
    expect(medium.pixelRatio).toBe(1.5);
    expect(medium.samples).toBe(2);
    expect(medium.bloom).toBe(true);
    expect(medium.shadowMapSize).toBe(1024);
  });

  it('高端设备落到高档', () => {
    const high = qualityFor(16, 16, false, 2);
    expect(high.tier).toBe('high');
    expect(high.pixelRatio).toBe(2);
    expect(high.samples).toBe(4);
    expect(high.bloom).toBe(true);
    expect(high.shadowMapSize).toBe(2048);
  });

  it('像素比低于上限时保留设备像素比', () => {
    expect(qualityFor(16, 16, false, 1).pixelRatio).toBe(1);
  });
});
