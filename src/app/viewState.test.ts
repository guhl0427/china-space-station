import { describe, expect, it } from 'vitest';
import { parseViewState, serializeViewState } from './viewState';

const MODULES = ['tianhe', 'wentian', 'mengtian'];

describe('视图状态深链接', () => {
  it('解析完整 hash', () => {
    expect(parseViewState('#m=tianhe&w=60&l=0&r=0', MODULES)).toEqual({
      moduleId: 'tianhe',
      warp: 60,
      labels: false,
      rotate: false,
    });
  });

  it('解析不带井号的片段并保留暂停倍速', () => {
    expect(parseViewState('m=wentian&w=0', MODULES)).toEqual({
      moduleId: 'wentian',
      warp: 0,
    });
  });

  it('忽略非法字段', () => {
    expect(parseViewState('#m=nope&w=17&l=x&r=yes', MODULES)).toEqual({});
  });

  it('接受 ×1 与开启状态的布尔值', () => {
    expect(parseViewState('#w=1', MODULES)).toEqual({ warp: 1 });
    expect(parseViewState('#l=1&r=1', MODULES)).toEqual({ labels: true, rotate: true });
  });

  it('序列化时省略默认值', () => {
    expect(serializeViewState({})).toBe('');
    expect(serializeViewState({ moduleId: 'tianhe' })).toBe('#m=tianhe');
    expect(serializeViewState({ moduleId: 'tianhe', warp: 60, labels: false, rotate: false })).toBe(
      '#m=tianhe&w=60&l=0&r=0',
    );
    expect(serializeViewState({ warp: 0 })).toBe('#w=0');
    expect(serializeViewState({ warp: 1 })).toBe('');
  });
});
