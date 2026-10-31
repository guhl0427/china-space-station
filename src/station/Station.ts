import * as THREE from 'three';
import type { StationMaterials } from '../scene/materials';
import { createHullModule } from './HullModule';
import {
  addHandrails,
  createAntennaDish,
  createDockingPort,
  createLatticeBeam,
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
import { createShenzhou } from './Shenzhou';
import { createTianzhou } from './Tianzhou';

export interface Spec {
  label: string;
  value: string;
}

export interface ModuleInfo {
  title: string;
  en: string;
  description: string;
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
    length: 6.2,
    radius: 2.1,
    title: '天和核心舱',
    subtitle: 'TIANHE',
    materials,
    showPlate: false,
    showFlag: false,
    ribs: 5,
    plateX: 0,
  });
  big.position.x = -8.7;
  group.add(big);

  const bigGoldWrap = cylinderX(2.115, 2.115, 0.75, materials.gold, 72);
  bigGoldWrap.position.x = -6.25;
  group.add(bigGoldWrap);

  const bigGoldWrapB = cylinderX(2.115, 2.115, 0.9, materials.gold, 72);
  bigGoldWrapB.position.x = -11.25;
  group.add(bigGoldWrapB);

  // 尾部资源舱
  const resourceCone = cylinderX(2.1, 1.85, 0.35, materials.hull, 48);
  resourceCone.position.x = -11.95;
  group.add(resourceCone);

  const resource = createHullModule({
    length: 2.0,
    radius: 1.85,
    title: '天和核心舱',
    subtitle: 'TIANHE',
    materials,
    showPlate: false,
    showFlag: false,
    ribs: 2,
    plateX: 0,
  });
  resource.position.x = -12.9;
  group.add(resource);

  const aftCone = cylinderX(1.85, 1.35, 0.35, materials.hull, 48);
  aftCone.position.x = -14.0;
  group.add(aftCone);

  const aftRing = ringX(1.4, 0.075, materials.gold, 48);
  aftRing.position.x = -14.15;
  group.add(aftRing);

  const aftPort = createDockingPort(1.2, materials, false);
  aftPort.rotation.y = Math.PI;
  aftPort.position.x = -14.28;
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

  // 核心舱太阳翼：两片 12.6m 单翼，向 ±Y 展开。
  // 太阳翼对日跟踪时绕展开轴整圈转动，翼面扫掠半径约 2.96m。
  // 机械臂基座距翼轴只有 2.67m，翼根外移前会被扫掠面切到；
  // 大柱段半径 2.1m，翼根导轨在旋转到朝向舱体时也会切进舱壁。
  // 因此把翼根外移到 ±2.8m：高于肩关节顶端（2.46m），也超出大柱段半径，
  // 再用驱动机构与斜撑补足 1.1m 的安装间距。
  const wingRootY = 2.8;
  for (const side of [1, -1] as const) {
    const wing = createLargeWing(12.6, 5.8, materials, side);
    wing.position.set(-4.75, side * wingRootY, 0);
    wing.rotation.y = 0.75;
    group.add(wing);
    wings.push(wing);

    const drive = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.72, 24), materials.gold);
    drive.geometry.rotateX(Math.PI / 2);
    drive.position.set(-4.75, side * (wingRootY + 0.15), 0);
    group.add(drive);

    const driveRing = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.04, 8, 32), materials.silver);
    driveRing.rotation.x = Math.PI / 2;
    driveRing.position.set(-4.75, side * (wingRootY - 0.17), 0);
    group.add(driveRing);

    for (const z of [-0.8, 0.8]) {
      group.add(
        strut(
          new THREE.Vector3(-5.5, side * 1.55, z),
          new THREE.Vector3(-4.75, side * (wingRootY + 0.15), 0),
          0.035,
          materials.silver,
        ),
      );
    }
  }

  // 机械臂
  const arm = new RoboticArm(materials);
  arm.position.set(-2.1, 1.7, 0.35);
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
    thruster.position.set(-13.35, side * 1.25, side * 1.15);
    thruster.rotation.z = Math.PI / 2;
    thruster.rotation.y = side * 0.35;
    group.add(thruster);
  }

  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
    const greeble = roundedBox(0.7, 0.4, 0.25, 0.035, materials.darkMetal);
    greeble.position.set(-13.2, Math.cos(angle) * 1.6, Math.sin(angle) * 1.6);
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

  const hull = createHullModule({
    length: 14.2,
    radius: 2.1,
    title: isWentian ? '问天实验舱' : '梦天实验舱',
    subtitle: isWentian ? 'WENTIAN' : 'MENGJIAN',
    materials,
    showPlate: false,
    showFlag: false,
    ribs: 12,
    plateX: 0,
  });
  hull.position.x = 8.3;
  group.add(hull);

  // 舱段前后金色多层隔热包覆
  const goldWrapA = cylinderX(2.115, 2.115, 1.05, materials.gold, 72);
  goldWrapA.position.x = 2.55;
  group.add(goldWrapA);

  const goldWrapB = cylinderX(2.115, 2.115, 0.95, materials.gold, 72);
  goldWrapB.position.x = 13.9;
  group.add(goldWrapB);

  // 外端气闸/货物舱段：真实问天、梦天在这里从 4.2m 主舱收窄到 2.8m 直径，
  // “主舱 → 锥形过渡 → 细气闸筒”的台阶轮廓是这两个舱段最好认的特征。
  const endCone = cylinderX(1.42, 2.1, 0.75, materials.hull, 64);
  endCone.position.x = 15.775;
  group.add(endCone);

  const airlock = cylinderX(1.42, 1.42, 1.7, materials.hull, 64);
  airlock.position.x = 17.0;
  group.add(airlock);

  const airlockRing = ringX(1.445, 0.05, materials.silver, 64);
  airlockRing.position.x = 16.16;
  group.add(airlockRing);

  const endGold = cylinderX(1.45, 1.45, 0.34, materials.gold, 64);
  endGold.position.x = 17.32;
  group.add(endGold);

  const endHatch = createEndHatch(1.05, materials);
  endHatch.position.x = 17.86;
  group.add(endHatch);

  addHandrails(group, 2.1, 1.4, 15.2, 2.3, materials, 1.8);
  addHandrails(group, 2.1, 1.4, 15.2, -2.3, materials, 1.8);
  addHandrails(group, 1.42, 16.35, 17.45, 2.0, materials, 0.55);

  // 实验舱辐射器
  const radiator = createRadiatorPanel(3.6, 1.9, materials);
  radiator.position.set(8.6, -2.9, 0);
  radiator.rotation.z = isWentian ? 0.03 : -0.03;
  group.add(radiator);

  for (const x of [7.2, 10.0]) {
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
  sidePanel.position.set(8.3, -0.35, radiatorSide * 2.46);
  group.add(sidePanel);

  for (const x of [6.7, 9.9]) {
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
    frame.position.set(8.3, y, radiatorSide * 2.47);
    group.add(frame);
  }

  for (const x of [6.38, 10.22]) {
    const frame = roundedBox(0.08, 2.08, 0.1, 0.02, materials.silver);
    frame.position.set(x, -0.35, radiatorSide * 2.47);
    group.add(frame);
  }

  for (let index = 0; index < 3; index += 1) {
    const tube = roundedBox(0.05, 1.9, 0.05, 0.01, materials.gold);
    tube.position.set(6.8 + index * 1.2, -0.35, radiatorSide * 2.51);
    group.add(tube);
  }

  // 金色隔热毯与设备舱门
  for (const flagSide of [1, -1]) {
    const blanket = roundedBox(1.55, 0.85, 0.03, 0.015, materials.gold);
    blanket.position.set(3.1, 0.55, flagSide * 2.12);
    group.add(blanket);

    const bayFrame = roundedBox(1.85, 1.25, 0.08, 0.02, materials.silver);
    bayFrame.position.set(11.6, -0.35, flagSide * 2.1);
    group.add(bayFrame);

    const bay = roundedBox(1.55, 0.95, 0.18, 0.03, materials.darkMetal);
    bay.position.set(11.6, -0.35, flagSide * 2.15);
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
    rack.position.set(12.4, 0.35, rackZ * 2.14);
    group.add(rack);

    const rackB = roundedBox(1.0, 0.55, 0.3, 0.04, materials.darkMetal);
    rackB.position.set(4.2, -0.55, rackZ * 2.15);
    group.add(rackB);
  }

  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 2.2, 20), materials.gold);
  tank.rotation.z = Math.PI / 2;
  tank.position.set(6.8, -1.0, radiatorSide * 2.25);
  group.add(tank);

  // 端部姿控推力器（贴在 4.2m 主舱尾端，避开收窄后的气闸段）
  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
    const normal = new THREE.Vector3(0, Math.cos(angle), Math.sin(angle));
    const thruster = createThrusterCluster(0.1, materials);
    thruster.position.set(15.05, normal.y * 2.02, normal.z * 2.02);
    thruster.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), normal);
    group.add(thruster);
  }

  // 舱外设备与载荷
  for (let index = 0; index < 6; index += 1) {
    const payload = roundedBox(
      0.55 + (index % 2) * 0.22,
      0.3,
      0.24,
      0.03,
      index % 2 === 0 ? materials.gold : materials.silver,
    );
    payload.position.set(3.6 + index * 1.7, 2.14, 0.85);
    group.add(payload);
  }

  const labDish = createAntennaDish(0.42, materials);
  labDish.position.set(13.2, 2.2, -1.15);
  group.add(labDish);

  const labDishB = createAntennaDish(0.3, materials);
  labDishB.position.set(5.4, 2.16, 1.1);
  group.add(labDishB);

  // 舱体两侧的国旗
  for (const flagSide of [1, -1]) {
    addFlag(
      group,
      0.62,
      new THREE.Vector3(9.6, 0.25, flagSide * 2.115),
      flagSide === 1 ? 0 : Math.PI,
      materials,
    );
  }

  if (isWentian) {
    // 问天实验舱的小型机械臂
    const smallArm = new RoboticArm(materials);
    smallArm.scale.setScalar(0.5);
    smallArm.position.set(9.2, 2.1, 0.2);
    smallArm.rotation.y = 0.8;
    group.add(smallArm);

    // 端部设备与出舱气闸门：真实问天的气闸舱顶部开有一扇朝上的出舱门
    const airlockBox = roundedBox(0.9, 0.5, 0.6, 0.04, materials.gold);
    airlockBox.position.set(14.95, 2.16, 0.35);
    group.add(airlockBox);

    const evaHatch = new THREE.Mesh(new THREE.CircleGeometry(0.6, 32), materials.darkMetal);
    evaHatch.rotation.x = -Math.PI / 2;
    evaHatch.position.set(16.95, 1.44, 0);
    group.add(evaHatch);

    const evaRim = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.05, 10, 36), materials.silver);
    evaRim.rotation.x = Math.PI / 2;
    evaRim.position.set(16.95, 1.43, 0);
    group.add(evaRim);
  } else {
    // 梦天实验舱货物气闸舱门：位于收窄后的细气闸段顶部，是它最显著的识别特征
    const cargoFrame = roundedBox(1.62, 0.42, 2.0, 0.03, materials.silver);
    cargoFrame.position.set(16.9, 1.26, 0.1);
    group.add(cargoFrame);

    const cargoDoor = roundedBox(1.36, 0.3, 1.72, 0.03, materials.darkMetal);
    cargoDoor.position.set(16.9, 1.44, 0.1);
    group.add(cargoDoor);

    const payloadPlatform = roundedBox(3.0, 0.1, 2.3, 0.03, materials.whiteStructure);
    payloadPlatform.position.set(12.8, 2.8, 0);
    group.add(payloadPlatform);

    // 载荷平台支撑立柱，让平台落在主舱顶面而不是悬空
    for (const x of [11.6, 13.9]) {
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
      payload.position.set(11.9 + index * 0.85, 3.12, 0.35);
      group.add(payload);
    }
  }

  // 外伸桁架与 27m 双翼
  const tripodBase = 17.9;
  for (const angle of [Math.PI / 2, (Math.PI * 7) / 6, (Math.PI * 11) / 6]) {
    group.add(
      strut(
        new THREE.Vector3(tripodBase, Math.cos(angle) * 1.46, Math.sin(angle) * 1.46),
        new THREE.Vector3(19.2, Math.cos(angle) * 0.28, Math.sin(angle) * 0.28),
        0.04,
        materials.silver,
      ),
    );
  }

  const boom = createLatticeBeam(6.1, 0.64, 6, materials.whiteStructure, 0.055);
  boom.position.x = tripodBase;
  group.add(boom);

  const boomCore = cylinderX(0.16, 0.16, 6.0, materials.whiteStructure, 16);
  boomCore.position.x = tripodBase + 3.05;
  group.add(boomCore);

  const boomCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.44, 0.44, 0.4, 24),
    materials.gold,
  );
  boomCollar.geometry.rotateZ(-Math.PI / 2);
  boomCollar.position.x = 18.15;
  group.add(boomCollar);

  const boomEquipment = roundedBox(0.5, 0.34, 0.4, 0.04, materials.darkMetal);
  boomEquipment.position.set(20.9, 0.45, 0.2);
  group.add(boomEquipment);

  const arrayAdapter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.44, 0.55, 24),
    materials.silver,
  );
  arrayAdapter.geometry.rotateZ(-Math.PI / 2);
  arrayAdapter.position.x = 23.82;
  group.add(arrayAdapter);

  const wingPair = new LargeSolarWingPair(27, 6.6, materials, isWentian);
  wingPair.position.x = 24.0;
  wingPair.rotation.y = -0.62;
  // flipFaces 的翼面法线朝 -Z，对日跟踪时取反
  wingPair.userData.wingSign = isWentian ? -1 : 1;
  group.add(wingPair);
  wings.push(wingPair);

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
    tianzhou.position.x = -14.45;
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

    this.hotspots = [
      {
        id: 'tianhe',
        code: '01',
        title: '天和核心舱',
        en: 'TIANHE CORE MODULE',
        meta: '核心舱 · 2021',
        anchor: new THREE.Vector3(-8.1, 2.2, 0),
        focusDistance: 42,
        viewFrom: new THREE.Vector3(0.52, 0.78, 0.35),
        info: {
          title: '天和核心舱',
          en: 'TIANHE CORE MODULE',
          description:
            '中国空间站的管理与控制中心，由节点舱、小柱段、大柱段与资源舱组成，承担交会对接、组合体姿态控制与乘组长期驻留。',
          specs: [
            { label: '舱体长度', value: '16.6 m' },
            { label: '最大直径', value: '4.2 m' },
            { label: '发射时间', value: '2021.04.29' },
            { label: '太阳翼', value: '2 × 12.6 m' },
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
          specs: [
            { label: '舱体长度', value: '17.9 m' },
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
          specs: [
            { label: '舱体长度', value: '17.9 m' },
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
          specs: [
            { label: '飞船长度', value: '≈ 9.0 m' },
            { label: '最大直径', value: '2.8 m' },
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
          specs: [
            { label: '飞船长度', value: '10.6 m' },
            { label: '最大直径', value: '3.35 m' },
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
        anchor: new THREE.Vector3(0.6, 15.0, 25.2),
        focusDistance: 95,
        viewFrom: new THREE.Vector3(0.12, 0.14, 1),
        info: {
          title: '大型柔性太阳翼',
          en: 'FLEXIBLE SOLAR ARRAY',
          description:
            '实验舱各配置两套双自由度柔性太阳翼，单翼展开长度 27 米，双翼展开跨度超过 55 米，是空间站的主要能源。',
          specs: [
            { label: '单翼长度', value: '27 m' },
            { label: '双翼跨度', value: '> 55 m' },
            { label: '电池类型', value: '三结砷化镓' },
            { label: '驱动方式', value: '双自由度' },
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
      this.tianzhou.position.x = -14.45 - separation;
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
}
