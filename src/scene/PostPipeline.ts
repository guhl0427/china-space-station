import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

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
  private readonly bloom: UnrealBloomPass | undefined;
  private readonly outputPass: OutputPass;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number,
    settings: { samples: number; bloom: boolean } = { samples: 4, bloom: true },
  ) {
    const targetOptions: THREE.RenderTargetOptions = { type: THREE.HalfFloatType };
    if (settings.samples > 0) {
      targetOptions.samples = settings.samples;
    }
    const renderTarget = new THREE.WebGLRenderTarget(width, height, targetOptions);

    this.composer = new EffectComposer(renderer, renderTarget);
    this.composer.setPixelRatio(renderer.getPixelRatio());
    this.composer.setSize(width, height);

    this.composer.addPass(new RenderPass(scene, camera));

    if (settings.bloom) {
      const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.095, 0.42, 1.45);
      this.composer.addPass(bloom);
      this.bloom = bloom;
    }

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this.finalPass = new ShaderPass(FINAL_SHADER);
    this.composer.addPass(this.finalPass);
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

  dispose(): void {
    this.bloom?.dispose();
    this.outputPass.dispose();
    this.finalPass.dispose();
    this.composer.dispose();
  }
}
