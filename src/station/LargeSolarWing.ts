import * as THREE from 'three';
import type { StationMaterials } from '../scene/materials';
import { roundedBox, strut } from './parts';

const WING_THICKNESS = 0.055;

/**
 * 单片大面积柔性太阳翼：局部 +Y 为展开方向，局部 +Z 为电池面法线。
 * 每片由两列纵向电池毯、中央承力梁与多道横向展开梁组成。
 */
export function createLargeWing(
  length: number,
  width: number,
  materials: StationMaterials,
  direction: 1 | -1,
): THREE.Group {
  const group = new THREE.Group();
  const gap = 0.55;
  const halfWidth = (width - gap) / 2;
  // 真实柔性翼的电池毯几乎从根部铰链就开始展开，根部机构只占很短一段。
  const rootOffset = 0.35;
  const blanketLength = length - rootOffset - 0.25;
  const xOffset = halfWidth / 2 + gap / 2;
  const centerY = direction * (rootOffset + blanketLength / 2);

  const blanketMaterials = [
    materials.largeSolarBack,
    materials.largeSolarBack,
    materials.largeSolarBack,
    materials.largeSolarBack,
    materials.largeSolar,
    materials.largeSolarBack,
  ];

  for (const sign of [-1, 1]) {
    const blanket = new THREE.Mesh(
      new THREE.BoxGeometry(halfWidth, blanketLength, WING_THICKNESS),
      blanketMaterials,
    );
    blanket.position.set(sign * xOffset, centerY, 0);
    blanket.castShadow = true;
    blanket.receiveShadow = true;
    group.add(blanket);
  }

  // 中央承力梁与边缘纵梁
  const spar = roundedBox(0.13, length - 0.1, 0.1, 0.015, materials.silver);
  spar.position.set(0, direction * (length / 2), 0.02);
  group.add(spar);

  for (const sign of [-1, 1]) {
    const rail = roundedBox(0.075, length - 0.12, 0.08, 0.01, materials.silver);
    rail.position.set((sign * width) / 2, direction * (length / 2), 0.02);
    group.add(rail);
  }

  // 根部与翼尖加强梁、白色横向展开梁
  for (const [fraction, thickness, material] of [
    [0.02, 0.22, materials.gold],
    [0.34, 0.17, materials.whiteStructure],
    [0.67, 0.17, materials.whiteStructure],
    [0.985, 0.22, materials.gold],
  ] as const) {
    const beam = roundedBox(width + 0.12, thickness, 0.1, 0.02, material);
    beam.position.set(0, direction * (fraction * length), 0.015);
    group.add(beam);
  }

  // 背面纵筋与横向节条：真实柔性翼背面是展开后的桁架支撑面，
  // 这些深色构件让翼面在逆光与侧视角下不再是一块空白板。
  for (const sign of [-1, 1]) {
    for (const factor of [0.24, 0.4]) {
      const rib = roundedBox(0.06, length - 1.3, 0.05, 0.01, materials.darkMetal);
      rib.position.set(sign * width * factor, centerY, -WING_THICKNESS * 0.7);
      group.add(rib);
    }
  }

  for (const fraction of [0.16, 0.45, 0.78, 0.92]) {
    const batten = roundedBox(width - 0.22, 0.035, 0.04, 0.01, materials.darkMetal);
    batten.position.set(0, direction * (fraction * length), -WING_THICKNESS * 0.7);
    group.add(batten);
  }

  // 根部支架：把铰链与电池毯根部连成一体的展开机构
  for (const sign of [-1, 1]) {
    const yoke = roundedBox(0.06, rootOffset, 0.06, 0.01, materials.silver);
    yoke.position.set(sign * width * 0.3, direction * (rootOffset / 2), 0);
    group.add(yoke);
  }

  // 根部铰链与展开机构
  for (const sign of [-1, 1]) {
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.34, 10), materials.gold);
    hinge.position.set((sign * width) / 2, direction * 0.13, 0);
    group.add(hinge);
  }

  return group;
}

/**
 * 实验舱端部的双翼组件：两片 27m 级太阳翼从中央轮毂向两侧展开。
 * 局部 +X 为外伸桁架方向，局部 +Y 为翼展方向。
 */
export class LargeSolarWingPair extends THREE.Group {
  readonly wings: THREE.Group[] = [];

  constructor(length: number, width: number, materials: StationMaterials, flipFaces = false) {
    super();

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 1.6, 32), materials.gold);
    hub.geometry.rotateZ(-Math.PI / 2);
    hub.castShadow = true;
    this.add(hub);

    for (const x of [-0.72, 0.72]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.83, 0.05, 8, 32), materials.silver);
      ring.rotation.y = Math.PI / 2;
      ring.position.x = x;
      this.add(ring);
    }

    for (const direction of [1, -1] as const) {
      const wing = createLargeWing(length, width, materials, direction);
      if (flipFaces) {
        wing.rotation.y = Math.PI;
      }
      this.add(wing);
      this.wings.push(wing);

      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.5, 0.5, 0.34, 24),
        materials.silver,
      );
      collar.position.set(0, direction * 0.33, 0);
      this.add(collar);

      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.44, 0.44, 0.22, 20),
        materials.redAccent,
      );
      cap.position.set(0, direction * 0.52, 0);
      this.add(cap);
    }

    // 中央根部桁架：主梁 + 两条斜撑，把双翼的展开载荷传回外伸桁架
    const rootBeam = roundedBox(width + 0.4, 0.22, 0.25, 0.03, materials.whiteStructure);
    rootBeam.position.z = -0.02;
    this.add(rootBeam);

    for (const sign of [-1, 1]) {
      this.add(
        strut(
          new THREE.Vector3(-0.75, 0, 0),
          new THREE.Vector3(sign * (width / 2 + 0.1), 0, -0.18),
          0.045,
          materials.silver,
        ),
      );
    }

    const outriggerSocket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.34, 0.5, 20),
      materials.silver,
    );
    outriggerSocket.geometry.rotateZ(-Math.PI / 2);
    outriggerSocket.position.x = -0.75;
    this.add(outriggerSocket);
  }
}
