import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { StationMaterials } from '../scene/materials';
import { createGlowTexture } from '../scene/textures';

export function applyShadow(object: THREE.Object3D, cast = true, receive = true): void {
  object.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

export function cylinderX(
  radiusTop: number,
  radiusBottom: number,
  length: number,
  material: THREE.Material,
  segments = 64,
): THREE.Mesh {
  const geometry = new THREE.CylinderGeometry(radiusTop, radiusBottom, length, segments, 1);
  geometry.rotateZ(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function cylinderZ(
  radiusTop: number,
  radiusBottom: number,
  length: number,
  material: THREE.Material,
  segments = 64,
): THREE.Mesh {
  const geometry = new THREE.CylinderGeometry(radiusTop, radiusBottom, length, segments, 1);
  geometry.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function ringX(
  radius: number,
  tube: number,
  material: THREE.Material,
  segments = 72,
): THREE.Mesh {
  const geometry = new THREE.TorusGeometry(radius, tube, 10, segments);
  geometry.rotateY(Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function ringZ(
  radius: number,
  tube: number,
  material: THREE.Material,
  segments = 72,
): THREE.Mesh {
  const geometry = new THREE.TorusGeometry(radius, tube, 10, segments);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function roundedBox(
  width: number,
  height: number,
  depth: number,
  radius: number,
  material: THREE.Material,
  segments = 2,
): THREE.Mesh {
  const geometry = new RoundedBoxGeometry(width, height, depth, segments, radius);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function strut(
  start: THREE.Vector3,
  end: THREE.Vector3,
  radius: number,
  material: THREE.Material,
  segments = 8,
): THREE.Mesh {
  const direction = new THREE.Vector3().subVectors(end, start);
  const length = direction.length();
  const geometry = new THREE.CylinderGeometry(radius, radius, length, segments, 1);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(start).addScaledVector(direction, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** 三角截面桁架梁，沿局部 +X 方向延伸。 */
export function createLatticeBeam(
  length: number,
  side: number,
  bays: number,
  material: THREE.Material,
  radius = 0.038,
): THREE.Group {
  const group = new THREE.Group();
  const ringOffset = side * 0.5;
  const nodes: THREE.Vector3[][] = [];

  for (let bay = 0; bay <= bays; bay += 1) {
    const x = (bay / bays) * length;
    nodes.push(
      [90, 210, 330].map((degrees) => {
        const angle = THREE.MathUtils.degToRad(degrees);
        return new THREE.Vector3(x, Math.cos(angle) * ringOffset, Math.sin(angle) * ringOffset);
      }),
    );
  }

  for (let bay = 0; bay < bays; bay += 1) {
    const start = nodes[bay];
    const end = nodes[bay + 1];
    if (!start || !end) {
      continue;
    }
    for (let index = 0; index < 3; index += 1) {
      const a = start[index];
      const b = end[index];
      if (!a || !b) {
        continue;
      }
      group.add(strut(a, b, radius, material, 6));
    }
    for (let index = 0; index < 3; index += 1) {
      const a = start[index];
      const b = end[(index + 1) % 3];
      if (!a || !b) {
        continue;
      }
      group.add(strut(a, b, radius * 0.72, material, 5));
    }
  }

  for (const ring of nodes) {
    for (let index = 0; index < 3; index += 1) {
      const a = ring[index];
      const b = ring[(index + 1) % 3];
      if (!a || !b) {
        continue;
      }
      group.add(strut(a, b, radius * 0.72, material, 5));
    }
  }

  return group;
}

/** 对接机构，沿局部 +X 方向，基座位于原点。 */
export function createDockingPort(
  radius: number,
  materials: StationMaterials,
  showWarning = true,
): THREE.Group {
  const group = new THREE.Group();

  const collar = cylinderX(radius, radius, 0.3, materials.darkMetal, 48);
  collar.position.x = 0.15;
  group.add(collar);

  const outer = ringX(radius, 0.075, materials.silver, 64);
  outer.position.x = 0.03;
  group.add(outer);

  const lip = ringX(radius - 0.03, 0.05, materials.silver, 64);
  lip.position.x = 0.29;
  group.add(lip);

  const innerDisc = cylinderX(radius - 0.14, radius - 0.14, 0.05, materials.glass, 40);
  innerDisc.position.x = 0.16;
  group.add(innerDisc);

  // 导向瓣与锁钩
  for (let index = 0; index < 3; index += 1) {
    const angle = (index / 3) * Math.PI * 2 + Math.PI / 6;
    const y = Math.cos(angle) * (radius - 0.02);
    const z = Math.sin(angle) * (radius - 0.02);

    const petal = roundedBox(0.28, 0.1, 0.16, 0.03, materials.silver);
    petal.position.set(0.3, y, z);
    petal.rotation.x = angle;
    group.add(petal);

    const latch = roundedBox(0.2, 0.16, 0.12, 0.025, materials.darkMetal);
    latch.position.set(0.11, Math.cos(angle) * (radius + 0.1), Math.sin(angle) * (radius + 0.1));
    latch.rotation.x = angle;
    group.add(latch);
  }

  if (showWarning) {
    const stripe = new THREE.Mesh(
      new THREE.CylinderGeometry(radius + 0.012, radius + 0.012, 0.08, 48, 1, true),
      materials.warning,
    );
    stripe.geometry.rotateZ(-Math.PI / 2);
    stripe.position.x = 0.39;
    group.add(stripe);
  }

  return group;
}

/** 环形扶手，沿 X 轴布置。 */
export function addHandrails(
  parent: THREE.Object3D,
  radius: number,
  startX: number,
  endX: number,
  angle: number,
  materials: StationMaterials,
  every = 1.4,
): void {
  const offset = radius + 0.17;
  const y = Math.cos(angle) * offset;
  const z = Math.sin(angle) * offset;
  const length = endX - startX;
  const count = Math.max(2, Math.round(length / every));
  const railRadius = 0.018;

  const rail = cylinderX(railRadius, railRadius, length, materials.silver, 8);
  rail.position.set(startX + length / 2, y, z);
  parent.add(rail);

  for (let index = 0; index <= count; index += 1) {
    const x = startX + (index / count) * length;
    const inner = new THREE.Vector3(
      x,
      Math.cos(angle) * (radius + 0.02),
      Math.sin(angle) * (radius + 0.02),
    );
    const outer = new THREE.Vector3(x, y, z);
    parent.add(strut(inner, outer, 0.012, materials.silver, 6));

    if (index % 2 === 0 && index !== 0 && index !== count) {
      const grip = cylinderX(0.028, 0.028, 0.11, materials.darkMetal, 8);
      grip.position.set(x, y, z);
      parent.add(grip);
    }
  }
}

export function createAntennaDish(radius: number, materials: StationMaterials): THREE.Group {
  const group = new THREE.Group();

  const mount = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.12, 0.35, 16),
    materials.darkMetal,
  );
  mount.position.y = 0.17;
  mount.castShadow = true;
  group.add(mount);

  const gimbal = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), materials.silver);
  gimbal.position.y = 0.38;
  gimbal.castShadow = true;
  group.add(gimbal);

  const dish = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2.6),
    new THREE.MeshStandardMaterial({
      color: 0xc9d1d7,
      metalness: 0.85,
      roughness: 0.26,
      side: THREE.DoubleSide,
      envMapIntensity: 1.3,
    }),
  );
  dish.position.y = 0.55;
  dish.rotation.x = Math.PI;
  dish.castShadow = true;
  group.add(dish);

  const feed = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.018, radius * 0.9, 6),
    materials.silver,
  );
  feed.position.y = 0.55 + radius * 0.45;
  group.add(feed);

  const horn = new THREE.Mesh(
    new THREE.ConeGeometry(0.055, 0.12, 12, 1, true),
    materials.darkMetal,
  );
  horn.position.y = 0.55 + radius * 0.9;
  horn.rotation.x = Math.PI;
  group.add(horn);

  return group;
}

export function createThrusterCluster(radius: number, materials: StationMaterials): THREE.Group {
  const group = new THREE.Group();
  const body = roundedBox(0.55, 0.34, 0.42, 0.06, materials.darkMetal);
  group.add(body);

  for (let index = 0; index < 4; index += 1) {
    const offsetX = (index % 2 === 0 ? -1 : 1) * 0.16;
    const offsetZ = (index < 2 ? -1 : 1) * 0.13;
    const nozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.4, radius, 0.24, 16, 1, true),
      materials.darkMetal,
    );
    nozzle.position.set(offsetX, -0.22, offsetZ);
    nozzle.castShadow = true;
    group.add(nozzle);
  }

  return group;
}

export function createNavLight(
  color: 0xff2538 | 0x38ff8d | 0xe9f7ff,
  size = 0.055,
  material?: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(size, 12, 8),
    material ??
      (color === 0xff2538
        ? new THREE.MeshBasicMaterial({ color, toneMapped: false })
        : color === 0x38ff8d
          ? new THREE.MeshBasicMaterial({ color, toneMapped: false })
          : new THREE.MeshBasicMaterial({ color, toneMapped: false })),
  );
  group.add(bulb);

  const spriteMaterial = new THREE.SpriteMaterial({
    map: createGlowTexture(),
    color,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(spriteMaterial);
  sprite.scale.setScalar(size * 6);
  group.add(sprite);

  return group;
}

/** 贴在圆柱舱体表面的铭牌，局部 +Y 为舱体外法线方向。 */
export function createNamePlate(width: number, material: THREE.Material): THREE.Mesh {
  const height = width / 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

export function createFlagPlate(width: number, material: THREE.Material): THREE.Mesh {
  const height = width * (2 / 3);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}
