export const WARP_STEPS: readonly number[] = [0, 1, 60, 600];

export interface ViewState {
  moduleId?: string;
  warp?: number;
  labels?: boolean;
  rotate?: boolean;
}

/** 从 `#m=tianhe`、`m=tianhe` 或带完整 URL 的 hash 中取出查询片段。 */
function fragmentOf(hash: string): string {
  const marker = hash.indexOf('#');
  return marker >= 0 ? hash.slice(marker + 1) : hash;
}

export function parseViewState(hash: string, validModuleIds: readonly string[]): ViewState {
  const state: ViewState = {};
  const params = new URLSearchParams(fragmentOf(hash));

  const moduleId = params.get('m');
  if (moduleId && validModuleIds.includes(moduleId)) {
    state.moduleId = moduleId;
  }

  const warpValue = params.get('w');
  if (warpValue !== null && warpValue.trim() !== '') {
    const warp = Number(warpValue);
    if (WARP_STEPS.includes(warp)) {
      state.warp = warp;
    }
  }

  const labelsValue = params.get('l');
  if (labelsValue === '0') {
    state.labels = false;
  } else if (labelsValue === '1') {
    state.labels = true;
  }

  const rotateValue = params.get('r');
  if (rotateValue === '0') {
    state.rotate = false;
  } else if (rotateValue === '1') {
    state.rotate = true;
  }

  return state;
}

export function serializeViewState(state: ViewState): string {
  const params = new URLSearchParams();

  if (state.moduleId) {
    params.set('m', state.moduleId);
  }
  if (state.warp !== undefined && state.warp !== 1) {
    params.set('w', String(state.warp));
  }
  if (state.labels === false) {
    params.set('l', '0');
  }
  if (state.rotate === false) {
    params.set('r', '0');
  }

  const query = params.toString();
  return query ? `#${query}` : '';
}
