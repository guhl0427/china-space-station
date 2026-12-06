import * as THREE from 'three';
import type { StationMaterials } from '../scene/materials';
import { createNamePlateMaterial } from '../scene/materials';
import { TIANZHOU } from './dimensions';
import { SolarWing } from './SolarWing';
import {
  createDockingPort,
  createFlagPlate,
  createNamePlate,
  createThrusterCluster,
  cylinderX,
  ringX,
  roundedBox,
} from './parts';

/** 服务舱尾端加强环的位置（尾帽与发动机之间的过渡面）。 */
const TAIL_RING_X = TIANZHOU.AFT_CAP.start - 0.05;

/** 天舟货运飞船：对接面位于原点，船体向 +X 延伸，总长 10.6 m、最大直径 3.35 m。 */
export function createTianzhou(materials: StationMaterials): THREE.Group {
  const group = new THREE.Group();

  const cargo = TIANZHOU.CARGO;
  const service = TIANZHOU.SERVICE;
  const cargoCenter = cargo.start + cargo.length / 2;
  const serviceCenter = service.start + service.length / 2;

  const docking = createDockingPort(0.88, materials, false);
  docking.rotation.y = Math.PI;
  group.add(docking);

  const adapter = cylinderX(1.1, 0.95, 0.42, materials.gold, 48);
  adapter.position.x = 0.3;
  group.add(adapter);

  // 货运舱
  const cargoShell = cylinderX(cargo.radius, cargo.radius, cargo.length, materials.hull, 72);
  cargoShell.position.x = cargoCenter;
  group.add(cargoShell);

  for (const x of [cargo.start + 0.15, cargo.start + cargo.length - 0.35]) {
    const ring = ringX(cargo.radius + 0.03, 0.05, materials.silver, 72);
    ring.position.x = x;
    group.add(ring);
  }

  const cargoGold = cylinderX(cargo.radius + 0.025, cargo.radius + 0.025, 0.42, materials.gold, 72);
  cargoGold.position.x = cargo.start + 0.75;
  group.add(cargoGold);

  const cargoBand = cylinderX(
    cargo.radius + 0.02,
    cargo.radius + 0.02,
    0.22,
    materials.darkMetal,
    72,
  );
  cargoBand.position.x = cargo.start + 4.4;
  group.add(cargoBand);

  const cargoName = createNamePlate(2.1, createNamePlateMaterial('天舟', 'TIANZHOU CARGO VEHICLE'));
  cargoName.position.set(cargoCenter - 0.15, cargo.radius + 0.02, 0);
  group.add(cargoName);

  const flag = createFlagPlate(0.44, materials.flag);
  flag.position.set(cargo.start + 3.4, cargo.radius + 0.02, 0);
  group.add(flag);

  // 推进舱
  const serviceShell = cylinderX(
    service.radius,
    service.radius,
    service.length,
    materials.hull,
    64,
  );
  serviceShell.position.x = serviceCenter;
  group.add(serviceShell);

  for (const x of [service.start + 0.4, serviceCenter, service.start + service.length - 0.4]) {
    const goldBand = cylinderX(
      service.radius + 0.025,
      service.radius + 0.025,
      0.34,
      materials.gold,
      64,
    );
    goldBand.position.x = x;
    group.add(goldBand);
  }

  const serviceRing = ringX(service.radius + 0.015, 0.05, materials.silver, 64);
  serviceRing.position.x = TAIL_RING_X;
  group.add(serviceRing);

  const aftCap = cylinderX(1.2, 1.66, TIANZHOU.AFT_CAP.length, materials.darkMetal, 48);
  aftCap.position.x = TIANZHOU.AFT_CAP.start + TIANZHOU.AFT_CAP.length / 2;
  group.add(aftCap);

  const engine = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.3, TIANZHOU.ENGINE.length, 22, 1, true),
    materials.darkMetal,
  );
  engine.geometry.rotateZ(-Math.PI / 2);
  engine.position.x = TIANZHOU.ENGINE.start + TIANZHOU.ENGINE.length / 2;
  engine.castShadow = true;
  group.add(engine);

  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
    const nozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.11, 0.18, 12, 1, true),
      materials.darkMetal,
    );
    nozzle.geometry.rotateZ(-Math.PI / 2);
    nozzle.position.set(10.13, Math.cos(angle) * 1.05, Math.sin(angle) * 1.05);
    group.add(nozzle);
  }

  for (const side of [-1, 1]) {
    const thruster = createThrusterCluster(0.17, materials);
    thruster.position.set(9.5, 1.15, side * 0.85);
    thruster.rotation.x = side * 0.35;
    group.add(thruster);
  }

  // 太阳翼
  for (const side of [-1, 1]) {
    const wing = new SolarWing(2.35, 5.3, materials, 2);
    wing.position.set(7.7, 0, side * 1.6);
    wing.rotation.y = side === 1 ? 0 : Math.PI;
    wing.rotation.z = 0.14 * side;
    group.add(wing);
  }

  // 通信天线
  const antennaBase = roundedBox(0.4, 0.22, 0.34, 0.04, materials.darkMetal);
  antennaBase.position.set(5.55, 1.72, 0.5);
  group.add(antennaBase);

  const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.9, 6), materials.silver);
  whip.position.set(5.55, 2.24, 0.5);
  whip.rotation.z = 0.08;
  group.add(whip);

  const whipTip = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), materials.lampWhite);
  whipTip.position.set(5.59, 2.69, 0.5);
  group.add(whipTip);

  const grapple = roundedBox(0.5, 0.34, 0.5, 0.04, materials.silver);
  grapple.position.set(1.05, 0.2, 1.7);
  group.add(grapple);

  return group;
}
