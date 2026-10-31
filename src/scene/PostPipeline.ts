import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';

const FINAL_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uResolution;
    varying vec2 vUv;

    void main() {
      vec2 centered = vUv - 0.5;
      float aberration = dot(centered, centered) * 0.0016;
      vec3 color;
      color.r = texture2D(tDiffuse, vUv - centered * aberration).r;
      color.g = texture2D(tDiffuse, vUv).g;
      color.b = texture2D(tDiffuse, vUv + centered * aberration).b;

      float vignette = smoothstep(1.12, 0.24, length(centered));
      color *= mix(0.84, 1.0, vignette);

      float grain = fract(sin(dot(vUv * uResolution + uTime * 37.0, vec2(12.9898, 78.233))) * 43758.5453);
      color += (grain - 0.5) * 0.014;

      gl_FragColor = vec4(color, 1.0);
    }
  `,
};

export class PostPipeline {
  readonly composer: EffectComposer;
  private readonly finalPass: ShaderPass;
  private readonly bokeh: BokehPass;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number,
  ) {
    const renderTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      samples: 4,
    });

    this.composer = new EffectComposer(renderer, renderTarget);
    this.composer.setPixelRatio(renderer.getPixelRatio());
    this.composer.setSize(width, height);

    this.composer.addPass(new RenderPass(scene, camera));

    // 景深：只在聚焦特写时启用，用极小的光圈量把前后景轻轻推虚，
    // 避免相邻舱段在画面边缘与主体争抢注意力。全景态关闭以省掉一次场景重绘。
    this.bokeh = new BokehPass(scene, camera, { focus: 60, aperture: 0.00038, maxblur: 0.0085 });
    this.bokeh.enabled = false;
    this.composer.addPass(this.bokeh);

    const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.14, 0.3, 1.22);
    this.composer.addPass(bloom);
    this.composer.addPass(new OutputPass());

    this.finalPass = new ShaderPass(FINAL_SHADER);
    this.composer.addPass(this.finalPass);
  }

  /** 聚焦时传入相机到注视点的距离；传 undefined 关闭景深。 */
  setDepthOfField(focus: number | undefined): void {
    if (focus === undefined) {
      if (this.bokeh.enabled) {
        this.bokeh.enabled = false;
      }
      return;
    }
    this.bokeh.enabled = true;
    const uniforms = this.bokeh.uniforms as { focus: { value: number } };
    uniforms.focus.value = focus;
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.finalPass.uniforms.uResolution!.value.set(width, height);
  }

  render(delta: number): void {
    this.finalPass.uniforms.uTime!.value += delta;
    this.composer.render(delta);
  }
}
