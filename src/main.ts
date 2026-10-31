import { StationExperience } from './app/StationExperience';

function showError(error: unknown): void {
  console.error('三维场景初始化失败', error);
  document.querySelector('#loader')?.classList.add('is-done');
  const errorPanel = document.querySelector<HTMLElement>('#error');
  if (errorPanel) {
    errorPanel.hidden = false;
  }
}

const canvas = document.querySelector<HTMLCanvasElement>('#scene');

if (!canvas) {
  throw new Error('三维画布未找到');
}

try {
  const experience = new StationExperience(canvas);
  window.addEventListener('pagehide', () => experience.dispose());
  void experience
    .initialize()
    .then(() => experience.start())
    .catch(showError);
} catch (error) {
  showError(error);
}
