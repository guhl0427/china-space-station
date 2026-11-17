/**
 * 全站尺寸的唯一来源：模型主结构与档案卡读数都从这里取值，
 * 避免“卡片写一个数、模型画另一个数”的口径漂移。
 * 单位统一为米（场景 1 单位 = 1 米，仅站体）。
 */

export const CORE_LENGTH = 16.6;
export const LAB_LENGTH = 17.9;
export const CORE_WING_LENGTH = 12.6;
export const LAB_WING_LENGTH = 27;
export const LAB_WING_SPAN = 55.4;

/** 神舟载人飞船：对接面在 x=0，船体沿 +X 延伸到 9.0 m。 */
export const SHENZHOU = {
  LENGTH: 9.0,
  MAX_DIAMETER: 2.8,
  ORBITAL: { start: 0.15, length: 2.6, radius: 1.125 },
  CAPSULE: { start: 2.75, length: 2.5, maxRadius: 1.3 },
  SERVICE: { start: 5.25, length: 3.0, radius: 1.4 },
  AFT_CAP: { start: 8.3, length: 0.35 },
  ENGINE: { start: 8.58, length: 0.42 },
} as const;

/** 天舟货运飞船：对接面在 x=0，船体沿 +X 延伸到 10.6 m。 */
export const TIANZHOU = {
  LENGTH: 10.6,
  MAX_DIAMETER: 3.35,
  CARGO: { start: 0.5, length: 5.2, radius: 1.675 },
  SERVICE: { start: 5.7, length: 4.1, radius: 1.675 },
  AFT_CAP: { start: 9.8, length: 0.36 },
  ENGINE: { start: 10.1, length: 0.5 },
} as const;
