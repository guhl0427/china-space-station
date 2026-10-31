import * as THREE from 'three';
import type { StationMaterials } from '../scene/materials';
import { createNamePlateMaterial } from '../scene/materials';
import {
  addHandrails,
  createFlagPlate,
  createNamePlate,
  cylinderX,
  ringX,
  roundedBox,
} from './parts';

export interface HullModuleOptions {
  length: number;
  radius: number;
  title: string;
  subtitle: string;
  materials: StationMaterials;
  showPlate?: boolean;
  showFlag?: boolean;
  plateX?: number;
  ribs?: number;
}

function addEquipmentBox(
  parent: THREE.Object3D,
  radius: number,
  x: number,
  angle: number,
  width: number,
  height: number,
  depth: number,
  material: THREE.Material,
): void {
  const box = roundedBox(width, height, depth, 0.025, material);
  const y = Math.cos(angle) * (radius + depth / 2 - 0.02);
  const z = Math.sin(angle) * (radius + depth / 2 - 0.02);
  box.position.set(x, y, z);
  box.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(0, Math.cos(angle), Math.sin(angle)),
  );
  parent.add(box);
}

function addSurfacePatch(
  parent: THREE.Object3D,
  radius: number,
  x: number,
  angle: number,
  width: number,
  height: number,
  material: THREE.Material,
): void {
  const normal = new THREE.Vector3(0, Math.cos(angle), Math.sin(angle));
  const patch = roundedBox(width, height, 0.025, 0.012, material);
  patch.position.copy(normal).multiplyScalar(radius + 0.025);
  patch.position.x = x;
  patch.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  parent.add(patch);
}

function addHatch(
  parent: THREE.Object3D,
  radius: number,
  x: number,
  angle: number,
  materials: StationMaterials,
): void {
  const normal = new THREE.Vector3(0, Math.cos(angle), Math.sin(angle));

  const hatch = new THREE.Mesh(
    new THREE.CylinderGeometry(0.38, 0.4, 0.09, 24),
    materials.darkMetal,
  );
  hatch.position.copy(normal).multiplyScalar(radius + 0.02);
  hatch.position.x = x;
  hatch.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
  parent.add(hatch);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 8, 28), materials.silver);
  ring.position.copy(hatch.position);
  ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  parent.add(ring);

  for (let index = 0; index < 6; index += 1) {
    const boltAngle = (index / 6) * Math.PI * 2;
    const bolt = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), materials.silver);
    const lateral = new THREE.Vector3(0, -Math.sin(angle), Math.cos(angle));
    bolt.position.copy(normal).multiplyScalar(radius + 0.075);
    bolt.position.x = x + Math.cos(boltAngle) * 0.36;
    bolt.position.addScaledVector(lateral, Math.sin(boltAngle) * 0.36);
    parent.add(bolt);
  }
}

export function createHullModule(options: HullModuleOptions): THREE.Group {
  const { length, radius, title, subtitle, materials, plateX = 0 } = options;
  const group = new THREE.Group();

  const hull = cylinderX(radius, radius, length, materials.hull, 72);
  group.add(hull);

  // 端框
  for (const side of [-1, 1]) {
    const weld = ringX(radius + 0.012, 0.045, materials.silver, 72);
    weld.position.x = (side * length) / 2;
    group.add(weld);
  }

  // 环向加强框
  const ribCount = options.ribs ?? Math.max(2, Math.round(length / 1.25));
  for (let index = 1; index < ribCount; index += 1) {
    const x = -length / 2 + (index / ribCount) * length;
    const rib = ringX(radius + 0.022, 0.032, materials.whiteStructure, 64);
    rib.position.x = x;
    group.add(rib);
  }

  // 金色多层隔热组件束带
  for (const factor of [0.12, 0.86]) {
    const blanket = cylinderX(radius + 0.028, radius + 0.028, 0.34, materials.gold, 64);
    blanket.position.x = -length / 2 + factor * length;
    group.add(blanket);
  }

  addHandrails(group, radius, -length / 2 + 0.5, length / 2 - 0.5, 2.35, materials, 1.6);
  addHandrails(group, radius, -length / 2 + 0.7, length / 2 - 0.7, -2.25, materials, 1.6);

  // 外挂设备
  const equipmentAngles = [1.8, 2.6, 3.2, 4.1, 4.9, 5.6];
  for (let index = 0; index < 14; index += 1) {
    const angle = equipmentAngles[index % equipmentAngles.length] ?? 2.2;
    const x = -length / 2 + 0.9 + (index / 14) * (length - 1.8);
    const isGold = index % 3 === 0;
    addEquipmentBox(
      group,
      radius,
      x,
      angle + (index % 2 === 0 ? 0.1 : -0.14),
      0.42 + (index % 3) * 0.2,
      0.22 + (index % 2) * 0.14,
      0.16,
      isGold ? materials.gold : materials.silver,
    );
  }

  // 金色多层隔热毯补片
  for (let index = 0; index < 4; index += 1) {
    addSurfacePatch(
      group,
      radius,
      -length / 2 + 1.4 + (index / 3) * (length - 2.8),
      0.9 + index * 1.35,
      1.05 + (index % 2) * 0.4,
      0.55 + (index % 3) * 0.12,
      materials.gold,
    );
  }

  // 检修舱门
  addHatch(group, radius, -length * 0.22, 3.35, materials);
  addHatch(group, radius, length * 0.2, 4.75, materials);

  // 线缆与设备导轨
  for (const angle of [2.1, 4.7]) {
    for (let index = 0; index < 5; index += 1) {
      const x = -length / 2 + 1.2 + (index / 5) * (length - 2.4);
      addEquipmentBox(group, radius, x, angle, 0.9, 0.09, 0.1, materials.darkMetal);
    }
  }

  // 姿态敏感器与小型天线
  const sensor = roundedBox(0.3, 0.3, 0.18, 0.03, materials.darkMetal);
  sensor.position.set(length / 2 - 1.2, radius + 0.1, 0);
  group.add(sensor);

  const sensorEye = new THREE.Mesh(new THREE.CircleGeometry(0.07, 16), materials.glass);
  sensorEye.position.set(length / 2 - 1.2, radius + 0.2, 0);
  sensorEye.rotation.x = -Math.PI / 2;
  group.add(sensorEye);

  if (options.showPlate !== false) {
    const plateWidth = Math.min(3.4, length * 0.42);
    const plate = createNamePlate(plateWidth, createNamePlateMaterial(title, subtitle));
    plate.position.set(plateX, radius + 0.018, 0);
    group.add(plate);

    if (options.showFlag !== false) {
      const flag = createFlagPlate(plateWidth * 0.24, materials.flag);
      flag.position.set(plateX + plateWidth / 2 + plateWidth * 0.18, radius + 0.02, 0);
      group.add(flag);
    }
  }

  return group;
}

/** 舱段端部的锥形对接适配器，沿 +X 收窄。 */
export function createDockingAdapter(
  radiusStart: number,
  radiusEnd: number,
  length: number,
  materials: StationMaterials,
): THREE.Group {
  const group = new THREE.Group();

  const cone = cylinderX(radiusEnd, radiusStart, length, materials.hull, 64);
  cone.position.x = length / 2;
  group.add(cone);

  const collar = ringX(radiusStart, 0.05, materials.silver, 64);
  collar.position.x = 0.01;
  group.add(collar);

  const neck = cylinderX(radiusEnd + 0.02, radiusEnd + 0.02, 0.24, materials.gold, 64);
  neck.position.x = length + 0.12;
  group.add(neck);

  return group;
}
