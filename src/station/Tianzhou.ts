import * as THREE from 'three';
import type { StationMaterials } from '../scene/materials';
import { createNamePlateMaterial } from '../scene/materials';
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

/** 天舟货运飞船：对接面位于原点，船体向 +X 延伸（由调用方旋转后朝向后方）。 */
export function createTianzhou(materials: StationMaterials): THREE.Group {
  const group = new THREE.Group();

  const docking = createDockingPort(0.88, materials, false);
  docking.rotation.y = Math.PI;
  group.add(docking);

  const adapter = cylinderX(1.1, 0.95, 0.42, materials.gold, 48);
  adapter.position.x = 0.3;
  group.add(adapter);

  // 货运舱
  const cargo = cylinderX(1.85, 1.85, 4.8, materials.hull, 72);
  cargo.position.x = 3.0;
  group.add(cargo);

  for (const x of [0.65, 5.35]) {
    const ring = ringX(1.88, 0.05, materials.silver, 72);
    ring.position.x = x;
    group.add(ring);
  }

  const cargoGold = cylinderX(1.875, 1.875, 0.42, materials.gold, 72);
  cargoGold.position.x = 1.25;
  group.add(cargoGold);

  const cargoBand = cylinderX(1.87, 1.87, 0.22, materials.darkMetal, 72);
  cargoBand.position.x = 4.9;
  group.add(cargoBand);

  const cargoName = createNamePlate(2.1, createNamePlateMaterial('天舟', 'TIANZHOU CARGO VEHICLE'));
  cargoName.position.set(2.85, 1.87, 0);
  group.add(cargoName);

  const flag = createFlagPlate(0.44, materials.flag);
  flag.position.set(3.9, 1.87, 0);
  group.add(flag);

  // 推进舱
  const service = cylinderX(1.68, 1.68, 3.4, materials.hull, 64);
  service.position.x = 7.05;
  group.add(service);

  for (const x of [6.1, 7.0, 7.9]) {
    const goldBand = cylinderX(1.7, 1.7, 0.34, materials.gold, 64);
    goldBand.position.x = x;
    group.add(goldBand);
  }

  const serviceRing = ringX(1.69, 0.05, materials.silver, 64);
  serviceRing.position.x = 8.78;
  group.add(serviceRing);

  const aftCap = cylinderX(1.2, 1.64, 0.34, materials.darkMetal, 48);
  aftCap.position.x = 8.92;
  group.add(aftCap);

  const engine = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.3, 0.48, 22, 1, true),
    materials.darkMetal,
  );
  engine.geometry.rotateZ(-Math.PI / 2);
  engine.position.x = 9.18;
  engine.castShadow = true;
  group.add(engine);

  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
    const nozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.11, 0.18, 12, 1, true),
      materials.darkMetal,
    );
    nozzle.geometry.rotateZ(-Math.PI / 2);
    nozzle.position.set(8.98, Math.cos(angle) * 1.05, Math.sin(angle) * 1.05);
    group.add(nozzle);
  }

  for (const side of [-1, 1]) {
    const thruster = createThrusterCluster(0.17, materials);
    thruster.position.set(8.55, 1.15, side * 0.85);
    thruster.rotation.x = side * 0.35;
    group.add(thruster);
  }

  // 太阳翼
  for (const side of [-1, 1]) {
    const wing = new SolarWing(2.35, 5.3, materials, 2);
    wing.position.set(7.0, 0, side * 1.6);
    wing.rotation.y = side === 1 ? 0 : Math.PI;
    wing.rotation.z = 0.14 * side;
    group.add(wing);
  }

  // 通信天线
  const antennaBase = roundedBox(0.4, 0.22, 0.34, 0.04, materials.darkMetal);
  antennaBase.position.set(5.65, 1.9, 0.5);
  group.add(antennaBase);

  const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.9, 6), materials.silver);
  whip.position.set(5.65, 2.42, 0.5);
  whip.rotation.z = 0.08;
  group.add(whip);

  const whipTip = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), materials.lampWhite);
  whipTip.position.set(5.69, 2.87, 0.5);
  group.add(whipTip);

  const grapple = roundedBox(0.5, 0.34, 0.5, 0.04, materials.silver);
  grapple.position.set(1.05, 0.2, 1.7);
  group.add(grapple);

  return group;
}
