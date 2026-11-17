import * as THREE from 'three';
import type { StationMaterials } from '../scene/materials';
import { createHullModule } from './HullModule';
import {
  addHandrails,
  createAntennaDish,
  createDockingPort,
  createNavLight,
  createThrusterCluster,
  cylinderX,
  cylinderZ,
  ringX,
  ringZ,
  roundedBox,
  strut,
} from './parts';
import { LargeSolarWingPair, createLargeWing } from './LargeSolarWing';
import { RoboticArm } from './RoboticArm';
import {
  CORE_LENGTH,
  CORE_WING_LENGTH,
  LAB_LENGTH,
  LAB_WING_LENGTH,
  LAB_WING_SPAN,
  SHENZHOU,
  TIANZHOU,
} from './dimensions';
import { createShenzhou } from './Shenzhou';
import { createTianzhou } from './Tianzhou';
import { batchStaticMeshes } from './batchStatic';

export interface Spec {
  label: string;
  value: string;
}

export interface ModuleInfo {
  title: string;
  en: string;
  description: string;
  /** 面向公众的三层讲解：它是什么 / 为什么要这样设计 / 观察要点。 */
  narrative: {
    what: string;
    why: string;
    how: string;
  };
  specs: Spec[];
}

export interface Hotspot {
  id: string;
  code: string;
  title: string;
  short?: string;
  en: string;
  meta: string;
  anchor: THREE.Vector3;
  focusDistance: number;
  /** 聚焦时的观察方向（从舱段指向相机），避免被自身太阳翼或相邻舱段挡住。 */
  viewFrom?: THREE.Vector3;
  info: ModuleInfo;
}

function createRadiatorPanel(
  width: number,
  depth: number,
  materials: StationMaterials,
): THREE.Group {
  const group = new THREE.Group();

  const panel = roundedBox(width, 0.07, depth, 0.02, materials.radiator);
  group.add(panel);

  for (const side of [-1, 1]) {
    const edge = roundedBox(width + 0.08, 0.09, 0.09, 0.02, materials.silver);
    edge.position.z = (side * depth) / 2;
    group.add(edge);
    const sideEdge = roundedBox(0.09, 0.09, depth, 0.02, materials.silver);
    sideEdge.position.x = (side * width) / 2;
    group.add(sideEdge);
  }

  for (let index = 1; index < 8; index += 1) {
    const rib = roundedBox(0.035, 0.035, depth - 0.12, 0.01, materials.silver);
    rib.position.x = -width / 2 + (index / 8) * width;
    rib.position.y = 0.045;
    group.add(rib);
  }

  return group;
}

function addFlag(
  parent: THREE.Object3D,
  width: number,
  position: THREE.Vector3,
  rotationY: number,
  materials: StationMaterials,
): void {
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(width, width * (2 / 3)), materials.flag);
  flag.position.copy(position);
  flag.rotation.y = rotationY;
  parent.add(flag);
}

function addNodePort(parent: THREE.Object3D, materials: StationMaterials, side: 1 | -1): void {
  const throat = cylinderZ(1.35, 1.35, 0.7, materials.gold, 56);
  throat.position.set(0, 0, side * 1.79);
  parent.add(throat);

  const collar = ringZ(1.4, 0.07, materials.silver, 56);
  collar.position.set(0, 0, side * 2.11);
  parent.add(collar);

  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
    const latch = roundedBox(0.16, 0.22, 0.4, 0.03, materials.darkMetal);
    latch.position.set(0, Math.cos(angle) * 1.42, side * 2.1 + Math.sin(angle) * 0.13);
    latch.rotation.z = -angle;
    parent.add(latch);
  }
}

function createEndHatch(radius: number, materials: StationMaterials): THREE.Group {
  const group = new THREE.Group();

  const door = new THREE.Mesh(new THREE.CircleGeometry(radius, 40), materials.darkMetal);
  door.rotation.y = Math.PI / 2;
  door.position.x = 0.02;
  group.add(door);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(radius + 0.04, 0.045, 8, 40),
    materials.silver,
  );
  ring.rotation.y = Math.PI / 2;
  ring.position.x = 0.05;
  group.add(ring);

  const inner = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.52, 0.03, 8, 32), materials.gold);
  inner.rotation.y = Math.PI / 2;
  inner.position.x = 0.06;
  group.add(inner);

  for (let index = 0; index < 8; index += 1) {
    const angle = (index / 8) * Math.PI * 2;
    const bolt = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), materials.silver);
    bolt.position.set(0.09, Math.cos(angle) * (radius + 0.13), Math.sin(angle) * (radius + 0.13));
    group.add(bolt);
  }

  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
    const bracket = roundedBox(0.22, 0.18, 0.7, 0.025, materials.silver);
    bracket.position.set(
      0.06,
      Math.cos(angle) * (radius + 0.35),
      Math.sin(angle) * (radius + 0.35),
    );
    bracket.rotation.x = angle;
    group.add(bracket);
  }

  return group;
}

function addCupola(parent: THREE.Object3D, materials: StationMaterials): void {
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(1.0, 1.08, 0.4, 32),
    materials.whiteStructure,
  );
  base.position.set(0.1, -1.62, 0);
  parent.add(base);

  const glass = new THREE.Mesh(
    new THREE.SphereGeometry(0.9, 32, 18, 0, Math.PI * 2, 0, Math.PI / 2.4),
    materials.glass,
  );
  glass.rotation.x = Math.PI;
  glass.position.set(0.1, -1.82, 0);
  parent.add(glass);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.06, 10, 40), materials.silver);
  rim.rotation.x = Math.PI / 2;
  rim.position.set(0.1, -1.78, 0);
  parent.add(rim);

  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * Math.PI * 2;
    const frame = roundedBox(0.08, 0.06, 1.75, 0.015, materials.silver);
    frame.position.set(0.1, -1.7, 0);
    frame.rotation.x = angle;
    parent.add(frame);
  }
}

function buildCore(materials: StationMaterials): {
  group: THREE.Group;
  arm: RoboticArm;
  wings: THREE.Object3D[];
} {
  const group = new THREE.Group();
  const wings: THREE.Object3D[] = [];

  // 节点舱：2.9m 直径的五端口枢纽，比大柱段（4.2m）明显纤细，这是真实核心舱的轮廓特征
  const nodeRadius = 1.46;
  const node = cylinderX(nodeRadius, nodeRadius, 3.0, materials.hull, 72);
  group.add(node);

  for (const x of [-1.44, 0, 1.44]) {
    const ring = ringX(nodeRadius + 0.02, 0.045, materials.whiteStructure, 72);
    ring.position.x = x;
    group.add(ring);
  }

  const nodeBand = cylinderX(nodeRadius + 0.03, nodeRadius + 0.03, 0.3, materials.gold, 72);
  nodeBand.position.x = 0.82;
  group.add(nodeBand);

  // 节点舱侧壁设备与金色隔热补片
  for (const side of [1, -1]) {
    const patch = roundedBox(0.92, 0.54, 0.03, 0.015, materials.gold);
    patch.position.set(0.1, 0.24, side * (nodeRadius + 0.02));
    patch.rotation.y = side === 1 ? 0 : Math.PI;
    group.add(patch);

    for (let index = 0; index < 2; index += 1) {
      const box = roundedBox(0.52, 0.28, 0.2, 0.03, materials.silver);
      box.position.set(-0.34 + index * 0.52, -0.78, side * (nodeRadius + 0.05));
      group.add(box);
    }
  }

  addHandrails(group, nodeRadius, -1.3, 1.3, 1.15, materials, 1.1);
  addHandrails(group, nodeRadius, -1.3, 1.3, -1.15, materials, 1.1);

  for (const angle of [0.35, -0.35, Math.PI - 0.35, Math.PI + 0.35]) {
    const normal = new THREE.Vector3(0, Math.cos(angle), Math.sin(angle));
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.1, 20), materials.glass);
    glass.position.copy(normal).multiplyScalar(nodeRadius + 0.02);
    glass.position.x = 1.05;
    glass.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    group.add(glass);

    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.016, 8, 20), materials.silver);
    frame.position.copy(glass.position);
    frame.quaternion.copy(glass.quaternion);
    group.add(frame);
  }

  addCupola(group, materials);

  // 前向对接通道与大型对接环
  const forwardCone = cylinderX(1.35, nodeRadius, 0.7, materials.hull, 64);
  forwardCone.position.x = 1.85;
  group.add(forwardCone);

  const forwardRing = ringX(1.43, 0.08, materials.gold, 64);
  forwardRing.position.x = 1.56;
  group.add(forwardRing);

  const forwardPort = createDockingPort(1.2, materials);
  forwardPort.position.x = 2.15;
  group.add(forwardPort);

  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
    const light = createNavLight(0xe9f7ff, 0.03, materials.lampWhite);
    light.position.set(2.1, Math.cos(angle) * 1.32, Math.sin(angle) * 1.32);
    group.add(light);
  }

  for (const side of [1, -1] as const) {
    addNodePort(group, materials, side);
  }

  // 小柱段：3.35m 直径的生活控制舱
  const smallCone = cylinderX(1.46, 1.675, 0.4, materials.hull, 64);
  smallCone.position.x = -1.7;
  group.add(smallCone);

  const small = createHullModule({
    length: 3.4,
    radius: 1.675,
    title: '天和核心舱',
    subtitle: 'TIANHE',
    materials,
    showPlate: false,
    showFlag: false,
    ribs: 3,
    plateX: 0,
  });
  small.position.x = -3.2;
  group.add(small);

  const smallGold = cylinderX(1.7, 1.7, 0.3, materials.gold, 64);
  smallGold.position.x = -4.6;
  group.add(smallGold);

  // 大柱段：4.2m 直径生活与实验舱
  const bigCone = cylinderX(1.675, 2.1, 0.6, materials.hull, 64);
  bigCone.position.x = -5.3;
  group.add(bigCone);

  const big = createHullModule({
    length: 6.0,
    radius: 2.1,
    title: '天和核心舱',
    subtitle: 'TIANHE',
    materials,
    showPlate: false,
    showFlag: false,
    ribs: 5,
    plateX: 0,
  });
  big.position.x = -8.6;
  group.add(big);

  const bigGoldWrap = cylinderX(2.115, 2.115, 0.75, materials.gold, 72);
  bigGoldWrap.position.x = -6.25;
  group.add(bigGoldWrap);

  const bigGoldWrapB = cylinderX(2.115, 2.115, 0.9, materials.gold, 72);
  bigGoldWrapB.position.x = -11.25;
  group.add(bigGoldWrapB);

  // 尾部资源舱：真实天和的资源舱保持 4.2m 全直径、长 2.1m，直到最后的后端通道
  // 才收窄到 2.7m 直径的对接环。原先提前收窄成 3.7m 的锥段会让核心舱显得短而鼓。
  const resource = createHullModule({
    length: 2.1,
    radius: 2.1,
    title: '天和核心舱',
    subtitle: 'TIANHE',
    materials,
    showPlate: false,
    showFlag: false,
    ribs: 2,
    plateX: 0,
  });
  resource.position.x = -12.65;
  group.add(resource);

  const resourceRing = ringX(2.115, 0.05, materials.gold, 72);
  resourceRing.position.x = -11.65;
  group.add(resourceRing);

  const aftCone = cylinderX(2.1, 1.35, 0.7, materials.hull, 48);
  aftCone.position.x = -14.05;
  group.add(aftCone);

  const aftRing = ringX(1.4, 0.075, materials.gold, 48);
  aftRing.position.x = -14.42;
  group.add(aftRing);

  const aftPort = createDockingPort(1.2, materials, false);
  aftPort.rotation.y = Math.PI;
  aftPort.position.x = -14.4;
  group.add(aftPort);

  // 中国国旗与识别标志
  for (const side of [1, -1]) {
    addFlag(
      group,
      0.72,
      new THREE.Vector3(-8.6, 0.55, side * 2.115),
      side === 1 ? 0 : Math.PI,
      materials,
    );
  }

  // 大柱段侧壁设备与舷窗
  for (const x of [-6.9, -10.5]) {
    const rack = roundedBox(1.5, 0.85, 0.35, 0.05, x > -8 ? materials.gold : materials.silver);
    rack.position.set(x, 0.45, 2.15);
    group.add(rack);

    const rackB = roundedBox(1.2, 0.55, 0.3, 0.04, materials.darkMetal);
    rackB.position.set(x, -0.7, -2.15);
    group.add(rackB);
  }

  for (const x of [-7.4, -8.4, -9.4]) {
    const windowGlass = new THREE.Mesh(new THREE.CircleGeometry(0.13, 20), materials.glass);
    windowGlass.position.set(x, 1.0, 2.115);
    group.add(windowGlass);

    const windowRing = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.02, 8, 20), materials.silver);
    windowRing.position.set(x, 1.0, 2.12);
    group.add(windowRing);
  }

  // 大柱段侧面辐射器
  const sideRadiator = new THREE.Mesh(new THREE.BoxGeometry(3.3, 2.0, 0.07), materials.radiator);
  sideRadiator.position.set(-8.5, -0.15, 2.45);
  group.add(sideRadiator);

  for (const x of [-9.5, -7.5]) {
    for (const y of [-0.8, 0.5]) {
      group.add(
        strut(new THREE.Vector3(x, y, 2.1), new THREE.Vector3(x, y, 2.42), 0.028, materials.silver),
      );
    }
  }

  const sideRadiatorFrameTop = roundedBox(3.42, 0.08, 0.1, 0.02, materials.silver);
  sideRadiatorFrameTop.position.set(-8.5, 0.87, 2.46);
  group.add(sideRadiatorFrameTop);

  const sideRadiatorFrameBottom = roundedBox(3.42, 0.08, 0.1, 0.02, materials.silver);
  sideRadiatorFrameBottom.position.set(-8.5, -1.17, 2.46);
  group.add(sideRadiatorFrameBottom);

  // 核心舱辐射器
  const radiator = createRadiatorPanel(4.2, 1.9, materials);
  radiator.position.set(-8.7, -3.05, 0);
  group.add(radiator);

  for (const x of [-10.6, -6.8]) {
    for (const z of [-0.65, 0.65]) {
      group.add(
        strut(
          new THREE.Vector3(x, -1.92, z),
          new THREE.Vector3(x, -2.98, z),
          0.026,
          materials.silver,
        ),
      );
    }
  }

  // 核心舱太阳翼：单翼 12.6m、双翼展 25.2m，与真实天和一致。
  // 真实天和的翼片沿 T 字横轴（Z）从大柱段两侧水平展开，翼面绕该轴整圈对日转动。
  const wingRootZ = 2.15;
  for (const side of [1, -1] as const) {
    const mount = new THREE.Group();
    mount.position.set(-7.0, 0, side * wingRootZ);
    mount.rotation.x = side * (Math.PI / 2);
    group.add(mount);

    const wing = createLargeWing(CORE_WING_LENGTH, 5.4, materials, 1);
    mount.add(wing);
    wings.push(wing);

    // 对日定向驱动筒：轴线沿 Z，翼面绕它整圈转动
    const drive = cylinderZ(0.44, 0.44, 0.6, materials.gold, 24);
    drive.position.set(-7.0, 0, side * 1.95);
    group.add(drive);

    const driveRing = ringZ(0.46, 0.04, materials.silver, 32);
    driveRing.position.set(-7.0, 0, side * 2.28);
    group.add(driveRing);
  }

  // 机械臂：真实安装位置在小柱段前段靠近节点舱处。
  // 基座前移到 x=-1.45，与翼轴的距离大于太阳翼扫掠半径，整圈旋转都不会碰上。
  const arm = new RoboticArm(materials);
  arm.position.set(-1.45, 1.5, 0.35);
  arm.rotation.y = 0.55;
  group.add(arm);

  // 通信天线
  const dishA = createAntennaDish(0.6, materials);
  dishA.position.set(-6.9, 2.32, 1.1);
  dishA.rotation.z = 0.22;
  group.add(dishA);

  const dishB = createAntennaDish(0.4, materials);
  dishB.position.set(-11.7, -2.32, -1.05);
  dishB.rotation.z = Math.PI + 0.18;
  group.add(dishB);

  const dishC = createAntennaDish(0.32, materials);
  dishC.position.set(-10.5, 2.3, -1.2);
  dishC.rotation.z = -0.2;
  group.add(dishC);

  const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.15, 6), materials.silver);
  whip.position.set(-5.9, 2.6, 0.8);
  whip.rotation.z = -0.22;
  group.add(whip);

  // 尾部推进器
  for (const side of [1, -1] as const) {
    const thruster = createThrusterCluster(0.16, materials);
    thruster.position.set(-13.4, side * 1.5, side * 1.5);
    thruster.rotation.z = Math.PI / 2;
    thruster.rotation.y = side * 0.35;
    group.add(thruster);
  }

  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
    const greeble = roundedBox(0.7, 0.4, 0.25, 0.035, materials.darkMetal);
    greeble.position.set(-13.2, Math.cos(angle) * 2.12, Math.sin(angle) * 2.12);
    greeble.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, Math.cos(angle), Math.sin(angle)),
    );
    group.add(greeble);
  }

  addFlag(group, 0.5, new THREE.Vector3(-3.3, 0.2, 1.7), 0, materials);

  const navRed = createNavLight(0xff2538, 0.05, materials.lampRed);
  navRed.position.set(-1.7, 0, 2.15);
  group.add(navRed);

  const navGreen = createNavLight(0x38ff8d, 0.05, materials.lampGreen);
  navGreen.position.set(-1.7, 0, -2.15);
  group.add(navGreen);

  return { group, arm, wings };
}

function buildLab(
  materials: StationMaterials,
  side: 1 | -1,
): { group: THREE.Group; wings: THREE.Object3D[] } {
  const isWentian = side === 1;
  const group = new THREE.Group();
  const wings: THREE.Object3D[] = [];

  group.position.set(0, 0, side * 2.1);
  group.rotation.y = isWentian ? -Math.PI / 2 : Math.PI / 2;

  // 与节点舱连接的锥形对接段
  const adapter = cylinderX(2.1, 1.35, 1.2, materials.hull, 64);
  adapter.position.x = 0.6;
  group.add(adapter);

  const adapterRing = ringX(1.4, 0.055, materials.gold, 48);
  adapterRing.position.x = 0.04;
  group.add(adapterRing);

  const adapterCollar = ringX(2.08, 0.05, materials.silver, 64);
  adapterCollar.position.x = 1.2;
  group.add(adapterCollar);

  // 工作舱：真实问天、梦天的工作舱约 9m 长、4.2m 直径，
  // 占整舱 17.9m 的一半左右，不是一根贯穿到舱尾的长筒。
  const hull = createHullModule({
    length: 9.0,
    radius: 2.1,
    title: isWentian ? '问天实验舱' : '梦天实验舱',
    subtitle: isWentian ? 'WENTIAN' : 'MENGJIAN',
    materials,
    showPlate: false,
    showFlag: false,
    ribs: 8,
    plateX: 0,
  });
  hull.position.x = 5.7;
  group.add(hull);

  // 舱段前后金色多层隔热包覆
  const goldWrapA = cylinderX(2.115, 2.115, 1.05, materials.gold, 72);
  goldWrapA.position.x = 2.55;
  group.add(goldWrapA);

  const goldWrapB = cylinderX(2.115, 2.115, 0.95, materials.gold, 72);
  goldWrapB.position.x = 9.55;
  group.add(goldWrapB);

  // 气闸舱/货物气闸舱：真实问天、梦天在 9m 工作舱之后是一段“外方内圆”的方形舱体，
  // 侧向约 4.2m、轴向约 3.6m，问天的出舱气闸门、梦天的货物气闸门都开在这里。
  const airlockBox = roundedBox(3.6, 4.2, 4.2, 0.32, materials.hull);
  airlockBox.position.x = 12.0;
  group.add(airlockBox);

  // 方形气闸舱 → 2.8m 直径资源舱的收窄过渡
  const endCone = cylinderX(1.4, 2.06, 0.6, materials.hull, 64);
  endCone.position.x = 14.1;
  group.add(endCone);

  // 资源舱：2.8m 细筒、长 3.5m，末端是对日定向装置（真实机构为双自由度，本模型演示单轴）
  const resource = cylinderX(1.4, 1.4, 3.5, materials.hull, 64);
  resource.position.x = 16.15;
  group.add(resource);

  const resourceRing = ringX(1.42, 0.05, materials.silver, 64);
  resourceRing.position.x = 14.45;
  group.add(resourceRing);

  const resourceGold = cylinderX(1.43, 1.43, 0.5, materials.gold, 64);
  resourceGold.position.x = 17.55;
  group.add(resourceGold);

  addHandrails(group, 2.1, 1.6, 9.8, 2.3, materials, 1.8);
  addHandrails(group, 2.1, 1.6, 9.8, -2.3, materials, 1.8);
  addHandrails(group, 1.4, 14.6, 17.2, 2.0, materials, 0.6);
  addHandrails(group, 1.4, 14.6, 17.2, -2.0, materials, 0.6);

  // 实验舱辐射器
  const radiator = createRadiatorPanel(3.6, 1.9, materials);
  radiator.position.set(7.0, -2.9, 0);
  radiator.rotation.z = isWentian ? 0.03 : -0.03;
  group.add(radiator);

  for (const x of [5.6, 8.4]) {
    for (const z of [-0.65, 0.65]) {
      group.add(
        strut(
          new THREE.Vector3(x, -1.95, z),
          new THREE.Vector3(x, -2.83, z),
          0.026,
          materials.silver,
        ),
      );
    }
  }

  // 实验舱侧面大型辐射器与设备机柜
  const radiatorSide = isWentian ? -1 : 1;
  const sidePanel = new THREE.Mesh(new THREE.BoxGeometry(3.7, 2.0, 0.07), materials.radiator);
  sidePanel.position.set(7.0, -0.35, radiatorSide * 2.46);
  group.add(sidePanel);

  for (const x of [5.6, 8.4]) {
    for (const y of [-1.0, 0.35]) {
      group.add(
        strut(
          new THREE.Vector3(x, y, radiatorSide * 2.1),
          new THREE.Vector3(x, y, radiatorSide * 2.43),
          0.03,
          materials.silver,
        ),
      );
    }
  }

  for (const y of [-1.35, 0.65]) {
    const frame = roundedBox(3.82, 0.08, 0.1, 0.02, materials.silver);
    frame.position.set(7.0, y, radiatorSide * 2.47);
    group.add(frame);
  }

  for (const x of [5.08, 8.92]) {
    const frame = roundedBox(0.08, 2.08, 0.1, 0.02, materials.silver);
    frame.position.set(x, -0.35, radiatorSide * 2.47);
    group.add(frame);
  }

  for (let index = 0; index < 3; index += 1) {
    const tube = roundedBox(0.05, 1.9, 0.05, 0.01, materials.gold);
    tube.position.set(5.5 + index * 1.2, -0.35, radiatorSide * 2.51);
    group.add(tube);
  }

  // 金色隔热毯与设备舱门
  for (const flagSide of [1, -1]) {
    const blanket = roundedBox(1.55, 0.85, 0.03, 0.015, materials.gold);
    blanket.position.set(2.9, 0.55, flagSide * 2.12);
    group.add(blanket);

    // 设备舱门开在方形气闸舱的平面侧壁
    const bayFrame = roundedBox(1.85, 1.25, 0.08, 0.02, materials.silver);
    bayFrame.position.set(11.4, -0.35, flagSide * 2.12);
    group.add(bayFrame);

    const bay = roundedBox(1.55, 0.95, 0.18, 0.03, materials.darkMetal);
    bay.position.set(11.4, -0.35, flagSide * 2.17);
    group.add(bay);
  }

  for (const rackZ of [-1, 1]) {
    const rack = roundedBox(
      1.5,
      0.9,
      0.38,
      0.05,
      rackZ === radiatorSide ? materials.gold : materials.silver,
    );
    rack.position.set(13.0, 0.35, rackZ * 2.16);
    group.add(rack);

    const rackB = roundedBox(1.0, 0.55, 0.3, 0.04, materials.darkMetal);
    rackB.position.set(3.9, -0.55, rackZ * 2.15);
    group.add(rackB);
  }

  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 2.2, 20), materials.gold);
  tank.rotation.z = Math.PI / 2;
  tank.position.set(6.3, -1.0, radiatorSide * 2.25);
  group.add(tank);

  // 端部姿控推力器（贴在 4.2m 工作舱尾端，避开收窄后的气闸段）
  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
    const normal = new THREE.Vector3(0, Math.cos(angle), Math.sin(angle));
    const thruster = createThrusterCluster(0.1, materials);
    thruster.position.set(9.95, normal.y * 2.02, normal.z * 2.02);
    thruster.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), normal);
    group.add(thruster);
  }

  // 舱外设备与载荷
  for (let index = 0; index < 3; index += 1) {
    const payload = roundedBox(
      0.55 + (index % 2) * 0.22,
      0.3,
      0.24,
      0.03,
      index % 2 === 0 ? materials.gold : materials.silver,
    );
    payload.position.set(3.4 + index * 1.7, 2.14, 0.85);
    group.add(payload);
  }

  const labDish = createAntennaDish(0.42, materials);
  labDish.position.set(12.7, 2.12, -1.55);
  group.add(labDish);

  const labDishB = createAntennaDish(0.3, materials);
  labDishB.position.set(5.4, 2.16, 1.1);
  group.add(labDishB);

  // 舱体两侧的国旗
  for (const flagSide of [1, -1]) {
    addFlag(
      group,
      0.62,
      new THREE.Vector3(9.0, 0.25, flagSide * 2.115),
      flagSide === 1 ? 0 : Math.PI,
      materials,
    );
  }

  if (isWentian) {
    // 问天实验舱的小型机械臂
    const smallArm = new RoboticArm(materials);
    smallArm.scale.setScalar(0.5);
    smallArm.position.set(9.2, 2.06, 0.3);
    smallArm.rotation.y = 0.8;
    group.add(smallArm);

    // 问天的出舱气闸门开在方形气闸舱顶部
    const hatchEquipment = roundedBox(0.9, 0.5, 0.6, 0.04, materials.gold);
    hatchEquipment.position.set(11.1, 2.14, 1.1);
    group.add(hatchEquipment);

    const evaHatch = new THREE.Mesh(new THREE.CircleGeometry(0.6, 32), materials.darkMetal);
    evaHatch.rotation.x = -Math.PI / 2;
    evaHatch.position.set(12.4, 2.12, 0);
    group.add(evaHatch);

    const evaRim = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.05, 10, 36), materials.silver);
    evaRim.rotation.x = Math.PI / 2;
    evaRim.position.set(12.4, 2.11, 0);
    group.add(evaRim);
  } else {
    // 梦天实验舱货物气闸舱门：方形货物气闸舱顶部的大口盖
    const cargoFrame = roundedBox(1.62, 0.42, 2.0, 0.03, materials.silver);
    cargoFrame.position.set(12.0, 2.12, 0.1);
    group.add(cargoFrame);

    const cargoDoor = roundedBox(1.36, 0.3, 1.72, 0.03, materials.darkMetal);
    cargoDoor.position.set(12.0, 2.3, 0.1);
    group.add(cargoDoor);

    // 舱外载荷平台：立在 9m 工作舱顶部
    const payloadPlatform = roundedBox(3.0, 0.1, 2.3, 0.03, materials.whiteStructure);
    payloadPlatform.position.set(8.7, 2.8, 0);
    group.add(payloadPlatform);

    // 载荷平台支撑立柱，让平台落在主舱顶面而不是悬空
    for (const x of [7.5, 9.9]) {
      for (const z of [-0.75, 0.75]) {
        group.add(
          strut(
            new THREE.Vector3(x, 2.05, z),
            new THREE.Vector3(x, 2.76, z),
            0.03,
            materials.silver,
          ),
        );
      }
    }

    for (let index = 0; index < 3; index += 1) {
      const payload = roundedBox(0.6, 0.55, 0.45, 0.04, materials.gold);
      payload.position.set(7.8 + index * 0.85, 3.12, 0.35);
      group.add(payload);
    }
  }

  // 资源舱末端舱门与对日定向装置（真实机构双自由度）
  const resourceHatch = createEndHatch(0.95, materials);
  resourceHatch.position.x = 17.9;
  group.add(resourceHatch);

  const driveMast = cylinderX(0.62, 0.62, 1.5, materials.gold, 40);
  driveMast.position.x = 18.65;
  group.add(driveMast);

  const driveRing = ringX(0.66, 0.05, materials.silver, 40);
  driveRing.position.x = 17.95;
  group.add(driveRing);

  // 27m 级双翼：沿 T 字横轴展开、与核心舱轴向平行，对日定向装置装在资源舱末端
  const wingPair = new LargeSolarWingPair(27, 4.65, materials, isWentian);
  wingPair.position.x = 20.2;
  wingPair.rotation.x = -Math.PI / 2;
  group.add(wingPair);

  for (const wing of wingPair.wings) {
    // flipFaces 的翼面法线朝 -Z，对日跟踪时取反
    wing.userData.wingSign = isWentian ? -1 : 1;
    wings.push(wing);
  }

  return { group, wings };
}

export class Station {
  readonly root = new THREE.Group();
  readonly shenzhou: THREE.Group;
  readonly tianzhou: THREE.Group;
  readonly hotspots: Hotspot[];
  private readonly animatedWings: Array<{ object: THREE.Object3D; sign: number }> = [];
  private readonly arm: RoboticArm;
  private readonly sunLocal = new THREE.Vector3();
  private readonly parentQuaternion = new THREE.Quaternion();
  private wingTrackingInitialized = false;

  constructor(materials: StationMaterials) {
    const core = buildCore(materials);
    this.root.add(core.group);
    this.arm = core.arm;
    for (const wing of core.wings) {
      this.animatedWings.push({ object: wing, sign: 1 });
    }

    for (const side of [1, -1] as const) {
      const lab = buildLab(materials, side);
      this.root.add(lab.group);
      for (const wing of lab.wings) {
        this.animatedWings.push({ object: wing, sign: Number(wing.userData.wingSign ?? 1) });
      }
    }

    const shenzhou = createShenzhou(materials);
    shenzhou.position.x = 2.58;
    this.root.add(shenzhou);
    this.shenzhou = shenzhou;

    const tianzhou = createTianzhou(materials);
    tianzhou.rotation.y = Math.PI;
    tianzhou.position.x = -14.57;
    this.root.add(tianzhou);
    this.tianzhou = tianzhou;

    this.root.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        const isDecal = materials.some((material) => material.transparent);
        child.castShadow = !isDecal;
        child.receiveShadow = !isDecal;
      }
    });

    // 静态舱体合批：减去大量独立管路、桁架与环件的 draw call。
    // 柔性翼、机械臂与两艘飞船保留独立对象，动画与对接不受影响。
    const kept = [
      ...this.animatedWings.map((entry) => entry.object),
      this.arm,
      shenzhou,
      tianzhou,
    ];
    const reduced = batchStaticMeshes(this.root, kept);
    if (import.meta.env.DEV) {
      console.info(`静态合批完成，减少 ${reduced} 个 draw call`);
    }

    this.hotspots = [
      {
        id: 'tianhe',
        code: '01',
        title: '天和核心舱',
        en: 'TIANHE CORE MODULE',
        meta: '核心舱 · 2021',
        anchor: new THREE.Vector3(-8.6, 2.2, 0),
        focusDistance: 42,
        viewFrom: new THREE.Vector3(0.52, 0.78, 0.35),
        info: {
          title: '天和核心舱',
          en: 'TIANHE CORE MODULE',
          description:
            '中国空间站的管理与控制中心，由节点舱、小柱段、大柱段与资源舱组成，承担交会对接、组合体姿态控制与乘组长期驻留。',
          narrative: {
            what: '全长 16.6 米，由节点舱、小柱段、大柱段和资源舱四段串联而成。节点舱上的多个对接口，是三舱与飞船汇合的“十字路口”。',
            why: '核心舱放在构型正中，三舱和两艘飞船都围绕它停靠；大柱段直径 4.2 米，为航天员留出工作与生活空间；推进剂放在尾部资源舱，与密封舱隔开。',
            how: '拖动模型绕到节点舱一侧，能看到球形舱体上的多个对接口；再对比大柱段与资源舱的粗细变化，就能读出“控制—生活—动力”的分工。',
          },
          specs: [
            { label: '舱体长度', value: `${CORE_LENGTH} m` },
            { label: '最大直径', value: '4.2 m' },
            { label: '发射时间', value: '2021.04.29' },
            { label: '太阳翼', value: `2 × ${CORE_WING_LENGTH} m` },
          ],
        },
      },
      {
        id: 'wentian',
        code: '02',
        title: '问天实验舱',
        en: 'WENTIAN LAB MODULE',
        meta: '实验舱 · 2022',
        anchor: new THREE.Vector3(0, 2.2, 10.0),
        focusDistance: 40,
        viewFrom: new THREE.Vector3(0.34, 0.7, 0.62),
        info: {
          title: '问天实验舱',
          en: 'WENTIAN LAB MODULE',
          description:
            '面向生命科学与生物技术的实验舱，配置气闸舱、舱外实验平台和小型机械臂，可支持航天员出舱活动。',
          narrative: {
            what: `全长 ${LAB_LENGTH} 米，横向对接在节点舱侧向端口。尾部是气闸舱与舱外实验平台，还带一台小型机械臂。`,
            why: '生命科学实验需要独立空间和洁净的出入路径，气闸舱让航天员不必穿过核心舱就能出舱，减少舱内污染与行走距离。',
            how: '从侧上方看，气闸舱是带圆形舱门的短圆柱；舱外平台上密布的方形接口，就是实验载荷的“插座”。',
          },
          specs: [
            { label: '舱体长度', value: `${LAB_LENGTH} m` },
            { label: '最大直径', value: '4.2 m' },
            { label: '发射时间', value: '2022.07.24' },
            { label: '实验领域', value: '生命科学' },
          ],
        },
      },
      {
        id: 'mengtian',
        code: '03',
        title: '梦天实验舱',
        en: 'MENGJIAN LAB MODULE',
        meta: '实验舱 · 2022',
        anchor: new THREE.Vector3(0, 2.2, -10.0),
        focusDistance: 40,
        viewFrom: new THREE.Vector3(0.34, 0.7, -0.62),
        info: {
          title: '梦天实验舱',
          en: 'MENGJIAN LAB MODULE',
          description:
            '面向微重力物理与空间材料科学的实验舱，配置货物气闸舱与舱外载荷平台，两舱共同构成 T 字构型。',
          narrative: {
            what: `全长 ${LAB_LENGTH} 米，与问天对称分布在核心舱两侧，配置货物气闸舱和舱外载荷平台。`,
            why: '微重力与材料实验需要把样品频繁送出舱外，货物气闸舱能把整件载荷送出，不必让航天员出舱搬运。',
            how: '对比两座实验舱尾部：问天是供人出入的气闸舱，梦天是供货物进出的方形舱门，这是区分两舱最直观的特征。',
          },
          specs: [
            { label: '舱体长度', value: `${LAB_LENGTH} m` },
            { label: '最大直径', value: '4.2 m' },
            { label: '发射时间', value: '2022.10.31' },
            { label: '实验领域', value: '微重力科学' },
          ],
        },
      },
      {
        id: 'shenzhou',
        code: '04',
        title: '神舟载人飞船',
        short: '神舟飞船',
        en: 'SHENZHOU CREW VEHICLE',
        meta: '载人飞船 · 前向',
        anchor: new THREE.Vector3(8.8, 1.9, 0),
        focusDistance: 26,
        viewFrom: new THREE.Vector3(0.2, 0.32, 0.93),
        info: {
          title: '神舟载人飞船',
          en: 'SHENZHOU CREW VEHICLE',
          description:
            '由轨道舱、返回舱与推进舱组成，承担航天员天地往返运输，目前对接于核心舱节点舱前向端口。',
          narrative: {
            what: '全长约 9 米，由轨道舱、返回舱、推进舱三段组成，最大直径 2.8 米，可乘 3 人。',
            why: '返回舱做成钝锥形，是为了再入时形成稳定的气动外形并承受高温；推进舱集中放置发动机与推进剂；轨道舱在对接后兼作过道。',
            how: '从侧面看三段直径变化：最前端是对接机构，中间是钟形返回舱，尾部推进舱带发动机喷管。',
          },
          specs: [
            { label: '飞船长度', value: `${SHENZHOU.LENGTH} m` },
            { label: '最大直径', value: `${SHENZHOU.MAX_DIAMETER} m` },
            { label: '乘员定员', value: '3 人' },
            { label: '当前状态', value: '前向对接' },
          ],
        },
      },
      {
        id: 'tianzhou',
        code: '05',
        title: '天舟货运飞船',
        short: '天舟货运',
        en: 'TIANZHOU CARGO VEHICLE',
        meta: '货运飞船 · 后向',
        anchor: new THREE.Vector3(-20.2, 2.1, 0),
        focusDistance: 34,
        viewFrom: new THREE.Vector3(-0.2, 0.32, 0.93),
        info: {
          title: '天舟货运飞船',
          en: 'TIANZHOU CARGO VEHICLE',
          description:
            '承担推进剂补加、货物补给与废弃物离轨处理，对接于核心舱后向端口，是空间站的“补给线”。',
          narrative: {
            what: '全长 10.6 米，由密封货舱与推进舱组成，最大直径 3.35 米，上行载货约 6.9 吨。',
            why: '货舱运送生活物资与实验设备，推进舱还能为空间站补加推进剂；停靠核心舱后向端口，方便长期在轨补给。',
            how: '注意它没有返回舱，外形比神舟更“胖”；尾部发动机与两侧太阳翼是辨认货运飞船的要点。',
          },
          specs: [
            { label: '飞船长度', value: `${TIANZHOU.LENGTH} m` },
            { label: '最大直径', value: `${TIANZHOU.MAX_DIAMETER} m` },
            { label: '上行载货', value: '≈ 6.9 t' },
            { label: '当前状态', value: '后向对接' },
          ],
        },
      },
      {
        id: 'solar',
        code: '06',
        title: '柔性太阳翼',
        en: 'FLEXIBLE SOLAR ARRAY',
        meta: '能源系统 · 27 m',
        anchor: new THREE.Vector3(12.5, 1.2, 21.4),
        focusDistance: 85,
        viewFrom: new THREE.Vector3(0.3, 0.5, 0.8),
        info: {
          title: '大型柔性太阳翼',
          en: 'FLEXIBLE SOLAR ARRAY',
          description:
            `实验舱各配置两套柔性太阳翼，单翼展开长度 ${LAB_WING_LENGTH} 米，双翼展开跨度超过 55 米，是空间站的主要能源。`,
          narrative: {
            what: `两座实验舱各配置两套柔性太阳翼，单翼展开长 ${LAB_WING_LENGTH} 米，双翼跨度超过 55 米。`,
            why: '空间站每 90 多分钟经历一次日照与地影，真实机构采用双自由度驱动让翼面持续对日；本模型演示单轴对日。柔性基板发射时可折叠收拢，节省整流罩空间。',
            how: '看翼面上的电池片网格与根部铰链；把“时间”切到 ×60，观察整站进出地影时亮度变化，太阳翼仍保持对日姿态。',
          },
          specs: [
            { label: '单翼长度', value: `${LAB_WING_LENGTH} m` },
            { label: '双翼跨度', value: `> ${LAB_WING_SPAN} m` },
            { label: '电池类型', value: '三结砷化镓' },
            { label: '驱动方式', value: '双自由度（演示单轴）' },
          ],
        },
      },
      {
        id: 'arm',
        code: '07',
        title: '七自由度机械臂',
        short: '空间机械臂',
        en: 'SPACE STATION ROBOTIC ARM',
        meta: '机械臂 · 7 DOF',
        anchor: new THREE.Vector3(-1.0, 5.4, 0.6),
        focusDistance: 30,
        viewFrom: new THREE.Vector3(0.55, 0.72, 0.42),
        info: {
          title: '空间站机械臂',
          en: 'SPACE STATION ROBOTIC ARM',
          description:
            '具备 7 个自由度，可完成舱段转位、舱外载荷操作与航天员出舱支持，是空间站的关键作业装备。',
          narrative: {
            what: '臂展 10.2 米，7 个自由度，最大负载 25 吨，可在舱体表面“爬行”转移位置。',
            why: '7 个自由度让末端能在舱外任意位置以合适姿态作业，类似人的肩、肘、腕；两端都能当“手”或“脚”，才能在舱体上换锚点移动。',
            how: '留意关节处的圆柱形关节模块与末端执行器；它的作业区域与太阳翼旋转扫掠范围刻意错开，避免碰撞。',
          },
          specs: [
            { label: '臂展长度', value: '10.2 m' },
            { label: '自由度', value: '7 DOF' },
            { label: '最大负载', value: '25 t' },
            { label: '安装位置', value: '天和核心舱' },
          ],
        },
      },
    ];
  }

  /** 沿对接轴调整飞船与端口的间距；1 个场景单位约等于 1 米。 */
  setShipSeparation(vehicle: 'shenzhou' | 'tianzhou', separation: number): void {
    if (vehicle === 'shenzhou') {
      this.shenzhou.position.x = 2.58 + separation;
    } else {
      this.tianzhou.position.x = -14.57 - separation;
    }
  }

  /**
   * 太阳翼单轴对日跟踪：翼面绕展开方向（局部 Y）转动，使电池面法线尽量朝向太阳。
   * 首次解算直接吸附到目标角，之后按约 7°/s 的驱动速率缓慢跟随。
   */
  update(elapsed: number, delta: number, sunDirection: THREE.Vector3): void {
    this.arm.update(elapsed);

    for (const entry of this.animatedWings) {
      const { object, sign } = entry;
      const parent = object.parent;
      if (!parent) {
        continue;
      }

      parent.getWorldQuaternion(this.parentQuaternion).invert();
      this.sunLocal.copy(sunDirection).applyQuaternion(this.parentQuaternion);
      const target = Math.atan2(sign * this.sunLocal.x, sign * this.sunLocal.z);

      if (!this.wingTrackingInitialized) {
        object.rotation.y = target;
        continue;
      }

      let difference = target - object.rotation.y;
      difference =
        ((((difference + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
      const maxStep = 0.12 * Math.min(delta, 0.1);
      object.rotation.y += THREE.MathUtils.clamp(difference, -maxStep, maxStep);
    }

    this.wingTrackingInitialized = true;
  }

  /** 释放站体自身创建的几何与材质（材质跨网格共享，按引用去重）。 */
  dispose(): void {
    const materials = new Set<THREE.Material>();
    this.root.traverse((child) => {
      if (!(child instanceof THREE.Mesh) && !(child instanceof THREE.Points)) {
        return;
      }
      child.geometry.dispose();
      const material = child.material;
      if (Array.isArray(material)) {
        for (const entry of material) {
          materials.add(entry);
        }
      } else {
        materials.add(material);
      }
    });
    for (const material of materials) {
      material.dispose();
    }
    this.animatedWings.length = 0;
  }
}
