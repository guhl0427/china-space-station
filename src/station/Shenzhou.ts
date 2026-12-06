import * as THREE from 'three';
import type { StationMaterials } from '../scene/materials';
import { createNamePlateMaterial } from '../scene/materials';
import { SHENZHOU } from './dimensions';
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

const CAPSULE_SCALE = SHENZHOU.CAPSULE.length / 2.42;

function createCapsule(materials: StationMaterials): THREE.Group {
  const group = new THREE.Group();
  const profile = [
    new THREE.Vector2(0.82, 0.0),
    new THREE.Vector2(1.0, 0.18),
    new THREE.Vector2(1.22, 0.7),
    new THREE.Vector2(1.3, 1.35),
    new THREE.Vector2(1.27, 1.9),
    new THREE.Vector2(1.1, 2.3),
    new THREE.Vector2(0.96, 2.42),
  ].map((point) => new THREE.Vector2(point.x, point.y * CAPSULE_SCALE));
  const geometry = new THREE.LatheGeometry(profile, 64);
  geometry.rotateZ(-Math.PI / 2);
  const capsule = new THREE.Mesh(geometry, materials.hull);
  capsule.castShadow = true;
  capsule.receiveShadow = true;
  group.add(capsule);

  const heatShield = new THREE.Mesh(
    new THREE.CylinderGeometry(1.29, 1.29, 0.16, 64),
    new THREE.MeshStandardMaterial({
      color: 0x3c332c,
      roughness: 0.92,
      metalness: 0.1,
    }),
  );
  heatShield.geometry.rotateZ(-Math.PI / 2);
  heatShield.position.x = 1.98 * CAPSULE_SCALE;
  group.add(heatShield);

  const seam = ringX(1.3, 0.028, materials.darkMetal, 64);
  seam.position.x = 1.35 * CAPSULE_SCALE;
  group.add(seam);

  const trim = ringX(0.84, 0.04, materials.silver, 48);
  trim.position.x = 0.04;
  group.add(trim);

  return group;
}

/** 神舟载人飞船：对接面位于原点，船体向 +X 延伸，总长 9.0 m、最大直径 2.8 m。 */
export function createShenzhou(materials: StationMaterials): THREE.Group {
  const group = new THREE.Group();

  const orbital = SHENZHOU.ORBITAL;
  const service = SHENZHOU.SERVICE;
  const orbitalCenter = orbital.start + orbital.length / 2;
  const serviceCenter = service.start + service.length / 2;

  const docking = createDockingPort(0.82, materials, false);
  docking.rotation.y = Math.PI;
  group.add(docking);

  // 轨道舱
  const orbitalShell = cylinderX(
    orbital.radius,
    orbital.radius,
    orbital.length,
    materials.hull,
    64,
  );
  orbitalShell.position.x = orbitalCenter;
  group.add(orbitalShell);

  for (const x of [orbital.start + 0.2, orbital.start + orbital.length - 0.15]) {
    const ring = ringX(orbital.radius + 0.03, 0.04, materials.silver, 64);
    ring.position.x = x;
    group.add(ring);
  }

  const orbitalGold = cylinderX(
    orbital.radius + 0.015,
    orbital.radius + 0.015,
    0.28,
    materials.gold,
    64,
  );
  orbitalGold.position.x = orbital.start + 0.47;
  group.add(orbitalGold);

  // 舷窗
  for (const x of [orbital.start + 0.85, orbital.start + 1.75]) {
    for (const angle of [Math.PI / 2, Math.PI]) {
      const normal = new THREE.Vector3(0, Math.cos(angle), Math.sin(angle));
      const glass = new THREE.Mesh(new THREE.CircleGeometry(0.11, 20), materials.glass);
      glass.position.copy(normal).multiplyScalar(orbital.radius + 0.01);
      glass.position.x = x;
      glass.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      group.add(glass);

      const frame = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.018, 8, 20), materials.silver);
      frame.position.copy(glass.position);
      frame.quaternion.copy(glass.quaternion);
      group.add(frame);
    }
  }

  const orbitalName = createNamePlate(
    1.15,
    createNamePlateMaterial('神舟', 'SHENZHOU CREW VEHICLE'),
  );
  orbitalName.position.set(orbitalCenter + 0.1, orbital.radius + 0.025, 0);
  group.add(orbitalName);

  // 返回舱
  const capsule = createCapsule(materials);
  capsule.position.x = SHENZHOU.CAPSULE.start;
  group.add(capsule);

  // 推进服务舱
  const serviceShell = cylinderX(
    service.radius,
    service.radius,
    service.length,
    materials.hull,
    64,
  );
  serviceShell.position.x = serviceCenter;
  group.add(serviceShell);

  for (const x of [service.start + 0.3, serviceCenter, service.start + service.length - 0.3]) {
    const goldBand = cylinderX(
      service.radius + 0.04,
      service.radius + 0.04,
      0.3,
      materials.gold,
      64,
    );
    goldBand.position.x = x;
    group.add(goldBand);
  }

  const serviceRing = ringX(service.radius + 0.01, 0.045, materials.silver, 64);
  serviceRing.position.x = service.start + service.length - 0.05;
  group.add(serviceRing);

  const aftCap = cylinderX(0.95, 1.39, SHENZHOU.AFT_CAP.length, materials.darkMetal, 48);
  aftCap.position.x = SHENZHOU.AFT_CAP.start + SHENZHOU.AFT_CAP.length / 2;
  group.add(aftCap);

  const engine = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.24, SHENZHOU.ENGINE.length, 20, 1, true),
    materials.darkMetal,
  );
  engine.geometry.rotateZ(-Math.PI / 2);
  engine.position.x = SHENZHOU.ENGINE.start + SHENZHOU.ENGINE.length / 2;
  engine.castShadow = true;
  group.add(engine);

  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
    const nozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.1, 0.16, 12, 1, true),
      materials.darkMetal,
    );
    nozzle.geometry.rotateZ(-Math.PI / 2);
    nozzle.position.set(8.62, Math.cos(angle) * 0.8, Math.sin(angle) * 0.8);
    group.add(nozzle);
  }

  const thruster = createThrusterCluster(0.14, materials);
  thruster.position.set(8.1, 0.96, 0.76);
  thruster.rotation.x = 0.4;
  group.add(thruster);

  // 太阳能电池翼
  const wingLength = 3.9;
  for (const side of [-1, 1]) {
    const wing = new SolarWing(1.75, wingLength, materials, 2);
    wing.position.set(6.6, 0, side * 1.35);
    wing.rotation.y = side === 1 ? 0 : Math.PI;
    wing.rotation.z = 0.12 * side;
    group.add(wing);
  }

  // 无线电天线
  const antenna = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.012, 0.75, 8),
    materials.silver,
  );
  antenna.position.set(3.05, 1.35, 0.2);
  antenna.rotation.z = -0.28;
  group.add(antenna);

  const antennaTip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), materials.lampWhite);
  antennaTip.position.set(2.94, 1.71, 0.2);
  group.add(antennaTip);

  const flag = createFlagPlate(0.64, materials.flag);
  flag.position.set(serviceCenter, service.radius + 0.012, 0);
  group.add(flag);

  const equipment = roundedBox(0.5, 0.3, 0.5, 0.03, materials.darkMetal);
  equipment.position.set(4.5, 0.1, 1.25);
  group.add(equipment);

  return group;
}
