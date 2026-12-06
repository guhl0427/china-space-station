import * as THREE from 'three';
import { createEnvironmentTexture, createSunSpriteTexture } from './textures';

const EARTH_RADIUS = 6000;
const EARTH_CENTER = new THREE.Vector3(0, -6980, -300);

const EARTH_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorldPosition;

  void main() {
    vUv = uv;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const EARTH_FRAGMENT = /* glsl */ `
  uniform sampler2D uDayMap;
  uniform sampler2D uNightMap;
  uniform sampler2D uCloudMap;
  uniform sampler2D uSpecularMap;
  uniform vec3 uSunDirection;
  uniform float uTime;

  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorldPosition;

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 sunDirection = normalize(uSunDirection);
    vec3 viewDirection = normalize(cameraPosition - vWorldPosition);

    float sunAmount = dot(normal, sunDirection);
    float daylight = smoothstep(-0.16, 0.2, sunAmount);

    vec3 dayColor = texture2D(uDayMap, vUv).rgb;
    // 略微降低饱和度：真实轨道视角的地球偏灰蓝，而不是明信片式的艳蓝
    dayColor = mix(vec3(dot(dayColor, vec3(0.299, 0.587, 0.114))), dayColor, 0.94);
    vec3 nightColor = texture2D(uNightMap, vUv).rgb;

    // 云层：2K 密度贴图，RGB 通道存覆盖度；再叠三层不同尺度补足高频细节。
    vec2 cloudUv = vUv + vec2(uTime * 0.00028, 0.0);
    float cover = texture2D(uCloudMap, cloudUv).r;
    float detailA = texture2D(uCloudMap, cloudUv * 3.6 + vec2(0.28, 0.41)).r;
    float detailB = texture2D(uCloudMap, cloudUv * 9.2 - vec2(0.17, 0.63)).r;
    float detailC = texture2D(uCloudMap, cloudUv * 22.0 + vec2(0.61, 0.13)).r;
    float cloudDetail = detailA * 0.46 + detailB * 0.34 + detailC * 0.2;
    // 细节只作用在云体边缘，云心保持厚实，避免整片云被打成噪点
    float cloudEdge = smoothstep(0.06, 0.46, cover) * (1.0 - smoothstep(0.66, 0.94, cover));
    float cloud = clamp(cover + (cloudDetail - 0.5) * (0.2 + cloudEdge * 0.5), 0.0, 1.0);
    float cloudShadow = texture2D(uCloudMap, cloudUv - vec2(0.0018, 0.0)).r;
    dayColor *= 1.0 - cloudShadow * 0.26;

    // 海面高光：压低峰值并放宽高光，避免在 Bloom 里烧成一个白斑
    vec3 halfDirection = normalize(viewDirection + sunDirection);
    float specularPower = pow(max(dot(normal, halfDirection), 0.0), 96.0);
    float ocean = texture2D(uSpecularMap, vUv).r;
    vec3 specular = vec3(0.58, 0.76, 0.95) * specularPower * ocean * daylight * 0.48;

    // 晨昏线上的暖色散射
    float terminator = smoothstep(-0.03, 0.2, sunAmount) * (1.0 - smoothstep(0.2, 0.46, sunAmount));
    vec3 horizonTint = mix(vec3(1.0), vec3(1.24, 1.0, 0.78), terminator * 0.85);

    vec3 surface = dayColor * (0.14 + 0.9 * daylight) * horizonTint * 1.12;
    surface += specular;

    // 云体内部按细节明暗拉开层次，避免大片白雾把地表细节抹平
    vec3 cloudLit = vec3(0.96, 0.97, 1.0) * (0.015 + daylight * 0.82) * horizonTint;
    cloudLit *= 0.82 + cloudDetail * 0.36;
    surface = mix(surface, cloudLit, cloud * 0.72);

    // 夜面城市灯光：地影里成为主要光源，色温略偏暖
    vec3 cityLights =
      nightColor * pow(1.0 - daylight, 1.25) * 2.45 * vec3(1.08, 0.98, 0.8);
    surface += cityLights;

    // 大气边缘的蓝色散射
    float fresnel = pow(1.0 - max(dot(normal, viewDirection), 0.0), 3.0);
    surface += vec3(0.16, 0.4, 0.78) * fresnel * (0.04 + daylight * 0.3);

    gl_FragColor = vec4(surface, 1.0);
  }
`;

const ATMOSPHERE_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vWorldPosition;

  void main() {
    vNormal = normalize(mat3(modelMatrix) * normal);
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const ATMOSPHERE_FRAGMENT = /* glsl */ `
  uniform vec3 uSunDirection;
  uniform float uRimPower;
  uniform float uOpacity;

  varying vec3 vNormal;
  varying vec3 vWorldPosition;

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 sunDirection = normalize(uSunDirection);
    vec3 viewDirection = normalize(cameraPosition - vWorldPosition);

    float rim = pow(1.0 - abs(dot(normal, viewDirection)), uRimPower);
    float sunFacing = dot(normal, sunDirection);
    float lit = smoothstep(-0.32, 0.42, sunFacing);
    // 晨昏线附近的暖色散射，模拟大气在日出/日落方向的橙红边缘
    float sunset = smoothstep(-0.3, 0.02, sunFacing) * (1.0 - smoothstep(0.02, 0.42, sunFacing));
    // 朝向太阳的前向散射：太阳位于地球背后时，边缘出现一圈更亮的蓝白光
    float forward = pow(max(dot(-viewDirection, sunDirection), 0.0), 5.0);

    vec3 color = mix(vec3(0.08, 0.26, 0.7), vec3(0.42, 0.7, 1.0), lit);
    color = mix(color, vec3(1.0, 0.6, 0.34), sunset * 0.6);

    float intensity = rim * (0.06 + lit * 0.8 + forward * 0.55) * uOpacity;
    gl_FragColor = vec4(color * intensity, intensity);
  }
`;

export class SpaceEnvironment {
  /** 世界坐标下的太阳方向，由轨道解算逐帧驱动。 */
  readonly sunDirection = new THREE.Vector3(0.34, 0.58, 0.74).normalize();
  readonly sunLight: THREE.DirectionalLight;

  private readonly earthPivot = new THREE.Group();
  private readonly subpointLocal = new THREE.Vector3();
  private readonly nadirDirection = new THREE.Vector3();
  private readonly earthMaterial: THREE.ShaderMaterial;
  private readonly atmosphereMaterial: THREE.ShaderMaterial;
  private readonly atmosphereOuterMaterial: THREE.ShaderMaterial;
  private readonly sunSprite: THREE.Sprite;
  private readonly earthshine: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly panelFill: THREE.DirectionalLight;
  private readonly hemisphere: THREE.HemisphereLight;
  private readonly baseDirection = new THREE.Vector3();
  private readonly earth: THREE.Mesh;
  private readonly atmosphere: THREE.Mesh;
  private readonly atmosphereOuter: THREE.Mesh;
  private readonly stars: THREE.Group;
  private readonly iblTexture: THREE.Texture;
  private readonly textures: THREE.Texture[] = [];

  constructor(
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
    manager: THREE.LoadingManager,
    shadowMapSize = 2048,
  ) {
    scene.background = new THREE.Color(0x010308);

    const loader = new THREE.TextureLoader(manager);
    const load = (path: string, colorSpace: THREE.ColorSpace): THREE.Texture => {
      const texture = loader.load(path);
      texture.colorSpace = colorSpace;
      texture.anisotropy = 16;
      this.textures.push(texture);
      return texture;
    };

    const dayMap = load('./textures/earth_day.jpg', THREE.SRGBColorSpace);
    const nightMap = load('./textures/earth_night.jpg', THREE.SRGBColorSpace);
    // 云层是密度数据而不是颜色贴图，使用线性颜色空间避免 sRGB 解码把云量压暗
    const cloudMap = load('./textures/earth_clouds_2k.jpg', THREE.NoColorSpace);
    const specularMap = load('./textures/earth_specular.jpg', THREE.SRGBColorSpace);

    this.earthMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uDayMap: { value: dayMap },
        uNightMap: { value: nightMap },
        uCloudMap: { value: cloudMap },
        uSpecularMap: { value: specularMap },
        uSunDirection: { value: this.sunDirection.clone() },
        uTime: { value: 0 },
      },
      vertexShader: EARTH_VERTEX,
      fragmentShader: EARTH_FRAGMENT,
    });

    const earth = new THREE.Mesh(
      new THREE.SphereGeometry(EARTH_RADIUS, 160, 96),
      this.earthMaterial,
    );
    this.earth = earth;

    // 地球朝向由星下点逐帧决定，不再使用固定俯仰与初始经度
    this.earthPivot.position.copy(EARTH_CENTER);
    this.earthPivot.add(earth);
    scene.add(this.earthPivot);

    this.atmosphereMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uSunDirection: { value: this.sunDirection.clone() },
        uRimPower: { value: 4.2 },
        uOpacity: { value: 1.0 },
      },
      vertexShader: ATMOSPHERE_VERTEX,
      fragmentShader: ATMOSPHERE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    });

    const atmosphere = new THREE.Mesh(
      new THREE.SphereGeometry(EARTH_RADIUS * 1.012, 128, 80),
      this.atmosphereMaterial,
    );
    atmosphere.position.copy(EARTH_CENTER);
    this.atmosphere = atmosphere;
    scene.add(atmosphere);

    // 外层大气：更宽、更淡的蓝色光晕，让地球边缘不会像贴图球一样突然截断
    this.atmosphereOuterMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uSunDirection: { value: this.sunDirection.clone() },
        uRimPower: { value: 2.0 },
        uOpacity: { value: 0.4 },
      },
      vertexShader: ATMOSPHERE_VERTEX,
      fragmentShader: ATMOSPHERE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    });

    const atmosphereOuter = new THREE.Mesh(
      new THREE.SphereGeometry(EARTH_RADIUS * 1.048, 96, 64),
      this.atmosphereOuterMaterial,
    );
    atmosphereOuter.position.copy(EARTH_CENTER);
    this.atmosphereOuter = atmosphereOuter;
    scene.add(atmosphereOuter);

    this.stars = this.createStars();
    scene.add(this.stars);

    this.sunLight = new THREE.DirectionalLight(0xfff2de, 4.2);
    this.sunLight.position.copy(this.sunDirection).multiplyScalar(220);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    this.sunLight.shadow.camera.near = 40;
    this.sunLight.shadow.camera.far = 500;
    this.sunLight.shadow.camera.left = -48;
    this.sunLight.shadow.camera.right = 48;
    this.sunLight.shadow.camera.top = 46;
    this.sunLight.shadow.camera.bottom = -46;
    this.sunLight.shadow.bias = -0.0003;
    this.sunLight.shadow.normalBias = 0.025;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // 地球反照形成的冷色补光：只保留很弱的一层，保证阴影侧仍有结构
    this.earthshine = new THREE.DirectionalLight(0x8db4d6, 0.32);
    this.earthshine.position.set(-this.sunDirection.x * 60, -70, -this.sunDirection.z * 60);
    scene.add(this.earthshine);

    // 逆光轮廓光：勾出舱体边缘，避免白色舱段在深空里失去体积感
    this.rimLight = new THREE.DirectionalLight(0x9dc6ee, 0.55);
    this.rimLight.position.set(-90, 26, -74);
    scene.add(this.rimLight);

    // 相机方向弱补光：抬起背光一侧的太阳翼，避免大面积电池毯发黑
    this.panelFill = new THREE.DirectionalLight(0x7fa6cf, 0.28);
    this.panelFill.position.set(48, 4, 96);
    scene.add(this.panelFill);

    this.hemisphere = new THREE.HemisphereLight(0x7aa6c8, 0x0a1014, 0.1);
    scene.add(this.hemisphere);

    const environmentTexture = createEnvironmentTexture(this.sunDirection);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environmentTarget = pmrem.fromEquirectangular(environmentTexture);
    scene.environment = environmentTarget.texture;
    scene.environmentIntensity = 0.6;
    this.iblTexture = environmentTarget.texture;
    environmentTexture.dispose();
    pmrem.dispose();

    this.sunSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createSunSpriteTexture(),
        color: 0xfff4df,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.sunSprite.position.copy(this.sunDirection).multiplyScalar(21000);
    this.sunSprite.scale.setScalar(1500);
    scene.add(this.sunSprite);
  }

  private createStars(): THREE.Group {
    const group = new THREE.Group();
    const random = (() => {
      let seed = 9482;
      return (): number => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
    })();
    const pixelRatio = Math.min(
      typeof window.devicePixelRatio === 'number' ? window.devicePixelRatio : 1,
      2,
    );

    const starVertex = /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aBrightness;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vBrightness;

      void main() {
        vColor = aColor;
        vBrightness = aBrightness;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uPixelRatio;
      }
    `;
    const starFragment = /* glsl */ `
      varying vec3 vColor;
      varying float vBrightness;

      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float distanceToCenter = length(p);
        float core = smoothstep(0.5, 0.0, distanceToCenter);
        float halo = pow(core, 3.0);
        // 亮星带十字星芒，暗星只有柔和光点
        float spikeX = max(0.0, 1.0 - abs(p.x) * 26.0) * max(0.0, 1.0 - abs(p.y) * 2.2);
        float spikeY = max(0.0, 1.0 - abs(p.y) * 26.0) * max(0.0, 1.0 - abs(p.x) * 2.2);
        float alpha = (core * 0.82 + halo * 0.35 + (spikeX + spikeY) * 0.2) * vBrightness;
        gl_FragColor = vec4(vColor * alpha, alpha);
      }
    `;

    // 银河带所在的平面：用一组正交基把恒星压到一条大圆附近
    const bandNormal = new THREE.Vector3(0.34, 0.82, 0.46).normalize();
    const bandU = new THREE.Vector3()
      .crossVectors(bandNormal, new THREE.Vector3(0, 1, 0))
      .normalize();
    const bandV = new THREE.Vector3().crossVectors(bandNormal, bandU).normalize();
    const direction = new THREE.Vector3();
    const tint = new THREE.Color();

    const addLayer = (
      count: number,
      radius: number,
      minSize: number,
      maxSize: number,
      minBrightness: number,
      maxBrightness: number,
      band: boolean,
    ): void => {
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      const brightness = new Float32Array(count);

      for (let index = 0; index < count; index += 1) {
        if (band) {
          const angle = random() * Math.PI * 2;
          const latitude = (random() + random() + random() - 1.5) * 0.16;
          direction
            .copy(bandU)
            .multiplyScalar(Math.cos(angle))
            .addScaledVector(bandV, Math.sin(angle))
            .addScaledVector(bandNormal, latitude)
            .normalize();
        } else {
          const theta = random() * Math.PI * 2;
          const cosPhi = random() * 2 - 1;
          const sinPhi = Math.sqrt(1 - cosPhi * cosPhi);
          direction.set(
            Math.cos(theta) * sinPhi,
            cosPhi,
            Math.sin(theta) * sinPhi,
          );
        }

        const distance = radius * (0.92 + random() * 0.08);
        positions[index * 3] = direction.x * distance;
        positions[index * 3 + 1] = direction.y * distance;
        positions[index * 3 + 2] = direction.z * distance;

        // 星等分布：多数暗星，少数亮星，避免整片星空一样亮
        const magnitude = Math.pow(random(), 2.8);
        sizes[index] = minSize + (maxSize - minSize) * magnitude;
        brightness[index] =
          minBrightness + (maxBrightness - minBrightness) * (0.2 + magnitude * 0.8);

        const warmth = random() * random();
        tint.setHSL(0.56 + (random() - 0.5) * 0.1, 0.06 + warmth * 0.2, 0.8 + warmth * 0.18);
        colors[index * 3] = tint.r;
        colors[index * 3 + 1] = tint.g;
        colors[index * 3 + 2] = tint.b;
      }

      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
      geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      geometry.setAttribute('aBrightness', new THREE.BufferAttribute(brightness, 1));

      const material = new THREE.ShaderMaterial({
        uniforms: {
          uPixelRatio: { value: pixelRatio },
        },
        vertexShader: starVertex,
        fragmentShader: starFragment,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      group.add(new THREE.Points(geometry, material));
    };

    // 暗星铺底、中等星、少量亮星，再加一层沿银河平面的密集暗星
    addLayer(11000, 15000, 0.7, 1.7, 0.25, 0.7, false);
    addLayer(2600, 14700, 1.2, 2.4, 0.45, 0.9, false);
    addLayer(320, 14400, 2.6, 4.8, 0.75, 1.0, false);
    addLayer(9000, 14800, 0.6, 1.5, 0.16, 0.5, true);

    return group;
  }

  /**
   * 每帧驱动轨道环境：
   * @param elapsed 真实运行秒数，用于云层缓慢漂移
   * @param sunDirection 世界坐标下的太阳方向（由轨道解算给出）
   * @param sunlight 日照系数，0 为地影
   * @param subpoint 星下点经纬度（度），决定地球朝向
   */
  update(
    elapsed: number,
    sunDirection: THREE.Vector3,
    sunlight: number,
    subpoint: { latitude: number; longitude: number },
  ): void {
    const lit = THREE.MathUtils.clamp(sunlight, 0, 1);

    this.sunDirection.copy(sunDirection);
    this.baseDirection.copy(sunDirection);

    // 把星下点所在的地表点转到“地心指向站体”的方向上：
    // SphereGeometry 的等距柱状贴图中，经纬度对应的本地单位向量如下。
    const latitude = THREE.MathUtils.degToRad(subpoint.latitude);
    const longitude = THREE.MathUtils.degToRad(subpoint.longitude);
    this.subpointLocal.set(
      Math.cos(latitude) * Math.cos(longitude),
      Math.sin(latitude),
      -Math.cos(latitude) * Math.sin(longitude),
    );
    this.nadirDirection.copy(EARTH_CENTER).negate().normalize();
    this.earthPivot.quaternion.setFromUnitVectors(this.subpointLocal, this.nadirDirection);

    this.earthMaterial.uniforms.uTime!.value = elapsed;
    this.earthMaterial.uniforms.uSunDirection!.value.copy(this.sunDirection);
    this.atmosphereMaterial.uniforms.uSunDirection!.value.copy(this.sunDirection);
    this.atmosphereOuterMaterial.uniforms.uSunDirection!.value.copy(this.sunDirection);

    this.sunLight.position.copy(this.baseDirection).multiplyScalar(220);
    this.sunSprite.position.copy(this.baseDirection).multiplyScalar(21000);
    this.earthshine.position.set(-this.baseDirection.x * 60, -70, -this.baseDirection.z * 60);

    // 进入地影后太阳直射消失，只留地球反照与轮廓补光，城市灯光成为主要光源
    this.sunLight.intensity = 0.06 + lit * 4.14;
    this.earthshine.intensity = 0.46 - lit * 0.14;
    this.rimLight.intensity = 0.78 - lit * 0.23;
    this.panelFill.intensity = 0.44 - lit * 0.16;
    this.hemisphere.intensity = 0.16 - lit * 0.06;

    const spriteMaterial = this.sunSprite.material as THREE.SpriteMaterial;
    spriteMaterial.opacity = 0.2 + lit * 0.6;
  }

  dispose(): void {
    this.earth.geometry.dispose();
    this.earthMaterial.dispose();
    this.atmosphere.geometry.dispose();
    this.atmosphereMaterial.dispose();
    this.atmosphereOuter.geometry.dispose();
    this.atmosphereOuterMaterial.dispose();
    this.stars.traverse((child) => {
      if (child instanceof THREE.Points) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
    });
    for (const texture of this.textures) {
      texture.dispose();
    }
    this.iblTexture.dispose();
    const spriteMaterial = this.sunSprite.material as THREE.SpriteMaterial;
    spriteMaterial.map?.dispose();
    spriteMaterial.dispose();
  }
}
