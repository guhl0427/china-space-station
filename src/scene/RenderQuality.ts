export type QualityTier = 'high' | 'medium' | 'low';

export interface QualitySettings {
  tier: QualityTier;
  /** 已包含 DPR 上限的渲染像素比。 */
  pixelRatio: number;
  /** MSAA 采样数，0 表示关闭。 */
  samples: number;
  bloom: boolean;
  shadowMapSize: number;
}

interface NavigatorWithHints extends Navigator {
  deviceMemory?: number;
}

/**
 * 按设备内存、核心数、指针类型选择画质档位。
 * 规则保持简单、可预测：命中低档条件即停，避免同一台设备在不同浏览器里跳档。
 */
export function qualityFor(
  memory: number,
  cores: number,
  coarse: boolean,
  dpr: number,
): QualitySettings {
  if (memory <= 4 || cores <= 4 || coarse) {
    return {
      tier: 'low',
      pixelRatio: Math.min(dpr, 1),
      samples: 0,
      bloom: false,
      shadowMapSize: 512,
    };
  }

  if (memory <= 8 || cores <= 8) {
    return {
      tier: 'medium',
      pixelRatio: Math.min(dpr, 1.5),
      samples: 2,
      bloom: true,
      shadowMapSize: 1024,
    };
  }

  return {
    tier: 'high',
    pixelRatio: Math.min(dpr, 2),
    samples: 4,
    bloom: true,
    shadowMapSize: 2048,
  };
}

/** 读取当前设备参数并给出画质档位。 */
export function detectQuality(): QualitySettings {
  const dpr = typeof window.devicePixelRatio === 'number' ? window.devicePixelRatio : 1;
  const memory = (navigator as NavigatorWithHints).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 8;
  const coarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

  return qualityFor(memory, cores, coarse, dpr);
}
