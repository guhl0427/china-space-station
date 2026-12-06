export const DOCKING_DURATION = 28;

export interface DockingStage {
  name: string;
  desc: string;
  /** 该阶段结束的时间点（秒），最后一阶段用 Infinity。 */
  until: number;
}

/** 交会对接的科普阶段划分：时间经过压缩，仅用于说明过程。 */
export const DOCKING_STAGES: DockingStage[] = [
  {
    name: '分离撤离',
    desc: '飞船从端口分离，退到安全距离，为再次接近留出空间。',
    until: 4,
  },
  {
    name: '远距离导引',
    desc: '飞船与地面协同修正相对位置，把误差收敛到预定走廊内。',
    until: 6,
  },
  {
    name: '远距离接近',
    desc: '飞船沿对接轴自主接近，雷达与光学敏感器接力测量相对距离和姿态。',
    until: 15,
  },
  {
    name: '停泊点 · 30 m',
    desc: '在 30 米停泊点悬停确认状态，航天员与地面可以决定中止或继续。',
    until: 18,
  },
  {
    name: '最终逼近',
    desc: '以厘米级精度沿轴向贴近，接近速度降到每秒几厘米。',
    until: 25,
  },
  {
    name: '接触捕获',
    desc: '对接环接触并锁紧，缓冲机构吸收残余的相对速度。',
    until: 26.5,
  },
  {
    name: '锁紧完成',
    desc: '完成机械锁紧与密封检查，两艘飞行器成为一体。',
    until: 28,
  },
  {
    name: '对接完成',
    desc: '通道打开，航天员或货物可以进入空间站。',
    until: Number.POSITIVE_INFINITY,
  },
];

export const easeInOutCubic = (value: number): number =>
  value < 0.5 ? 4 * value * value * value : 1 - Math.pow(-2 * value + 2, 3) / 2;

/** 任务时间对应的飞船与对接端口分离距离（1 单位 ≈ 1 m）。 */
export function dockingSeparationAt(t: number): number {
  const time = Math.max(0, t);
  if (time < 4) {
    return easeInOutCubic(time / 4) * 120;
  }
  if (time < 6) {
    return 120;
  }
  if (time < 15) {
    return 120 - 90 * easeInOutCubic((time - 6) / 9);
  }
  if (time < 18) {
    return 30;
  }
  if (time < 25) {
    return 30 * (1 - easeInOutCubic((time - 18) / 7));
  }
  return 0;
}

/** 任务时间所处的阶段下标，超出最后阶段时停在末项。 */
export function dockingStageIndexAt(t: number): number {
  const index = Math.max(
    0,
    DOCKING_STAGES.findIndex((stage) => t < stage.until),
  );
  return Math.min(index, DOCKING_STAGES.length - 1);
}

/** 任务整体进度 0..1。 */
export function dockingProgressAt(t: number): number {
  return Math.min(Math.max(t, 0) / DOCKING_DURATION, 1);
}
