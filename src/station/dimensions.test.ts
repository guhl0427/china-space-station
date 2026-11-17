import { describe, expect, it } from 'vitest';
import { SHENZHOU, TIANZHOU, CORE_WING_LENGTH, LAB_WING_LENGTH } from './dimensions';

describe('飞船尺寸常量', () => {
  it('神舟总长等于发动机末端', () => {
    expect(SHENZHOU.ENGINE.start + SHENZHOU.ENGINE.length).toBeCloseTo(SHENZHOU.LENGTH, 5);
  });

  it('神舟最大直径来自服务舱', () => {
    expect(SHENZHOU.SERVICE.radius * 2).toBeCloseTo(SHENZHOU.MAX_DIAMETER, 5);
  });

  it('神舟三段舱体首尾相接', () => {
    expect(SHENZHOU.ORBITAL.start + SHENZHOU.ORBITAL.length).toBeCloseTo(
      SHENZHOU.CAPSULE.start,
      5,
    );
    expect(SHENZHOU.CAPSULE.start + SHENZHOU.CAPSULE.length).toBeCloseTo(
      SHENZHOU.SERVICE.start,
      5,
    );
  });

  it('天舟总长等于发动机末端', () => {
    expect(TIANZHOU.ENGINE.start + TIANZHOU.ENGINE.length).toBeCloseTo(TIANZHOU.LENGTH, 5);
  });

  it('天舟最大直径来自货舱与服务舱', () => {
    expect(TIANZHOU.CARGO.radius * 2).toBeCloseTo(TIANZHOU.MAX_DIAMETER, 5);
    expect(TIANZHOU.SERVICE.radius * 2).toBeCloseTo(TIANZHOU.MAX_DIAMETER, 5);
  });

  it('天舟货舱与服务舱相接且止于尾帽', () => {
    expect(TIANZHOU.CARGO.start + TIANZHOU.CARGO.length).toBeCloseTo(
      TIANZHOU.SERVICE.start,
      5,
    );
    expect(TIANZHOU.SERVICE.start + TIANZHOU.SERVICE.length).toBeCloseTo(
      TIANZHOU.AFT_CAP.start,
      5,
    );
  });

  it('翼展与公开规格一致', () => {
    expect(CORE_WING_LENGTH).toBe(12.6);
    expect(LAB_WING_LENGTH).toBe(27);
  });
});
