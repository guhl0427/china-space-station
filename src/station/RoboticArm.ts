import * as THREE from 'three';
import type { StationMaterials } from '../scene/materials';
import { roundedBox } from './parts';

function createBoom(length: number, materials: StationMaterials): THREE.Group {
  const group = new THREE.Group();

  const tube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, length, 24),
    materials.whiteStructure,
  );
  tube.position.y = length / 2;
  tube.castShadow = true;
  tube.receiveShadow = true;
  group.add(tube);

  for (const factor of [0.12, 0.5, 0.88]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.194, 0.194, 0.11, 24), materials.gold);
    band.position.y = length * factor;
    band.castShadow = true;
    group.add(band);
  }

  const equipment = roundedBox(0.34, 0.46, 0.24, 0.03, materials.darkMetal);
  equipment.position.set(0.2, length * 0.62, 0);
  group.add(equipment);

  return group;
}

function createJoint(radius: number, materials: StationMaterials): THREE.Group {
  const group = new THREE.Group();

  const sphere = new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 16), materials.darkMetal);
  sphere.castShadow = true;
  group.add(sphere);

  const ringA = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.95, radius * 0.12, 8, 32),
    materials.gold,
  );
  group.add(ringA);

  const ringB = ringA.clone();
  ringB.rotation.y = Math.PI / 2;
  group.add(ringB);

  return group;
}

/** 空间站机械臂，7 自由度构型，默认呈巡检姿态。 */
export class RoboticArm extends THREE.Group {
  private readonly yaw: THREE.Group;
  private readonly shoulder: THREE.Group;
  private readonly elbow: THREE.Group;
  private readonly wrist: THREE.Group;

  constructor(materials: StationMaterials) {
    super();

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.4, 0.34, 24),
      materials.silver,
    );
    pedestal.position.y = 0.17;
    pedestal.castShadow = true;
    this.add(pedestal);

    const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.12, 24), materials.gold);
    baseRing.position.y = 0.38;
    baseRing.castShadow = true;
    this.add(baseRing);

    const yaw = new THREE.Group();
    yaw.position.y = 0.46;
    yaw.rotation.y = -0.55;
    this.add(yaw);
    this.yaw = yaw;

    const shoulder = new THREE.Group();
    shoulder.rotation.z = -0.95;
    shoulder.rotation.x = 0.14;
    yaw.add(shoulder);
    this.shoulder = shoulder;

    const shoulderJoint = createJoint(0.3, materials);
    shoulder.add(shoulderJoint);

    const upperArm = createBoom(4.1, materials);
    upperArm.position.y = 0.2;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.y = 4.25;
    elbow.rotation.z = -0.5;
    shoulder.add(elbow);
    this.elbow = elbow;

    elbow.add(createJoint(0.28, materials));

    const forearm = createBoom(3.7, materials);
    forearm.position.y = 0.18;
    elbow.add(forearm);

    const wrist = new THREE.Group();
    wrist.position.y = 3.85;
    wrist.rotation.z = 0.34;
    wrist.rotation.x = 0.18;
    elbow.add(wrist);
    this.wrist = wrist;

    wrist.add(createJoint(0.24, materials));

    const wristBoom = createBoom(0.95, materials);
    wristBoom.position.y = 0.14;
    wrist.add(wristBoom);

    const endEffector = new THREE.Group();
    endEffector.position.y = 1.1;
    wrist.add(endEffector);

    const housing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.29, 0.38, 20),
      materials.darkMetal,
    );
    housing.position.y = 0.12;
    housing.castShadow = true;
    endEffector.add(housing);

    for (let index = 0; index < 3; index += 1) {
      const angle = (index / 3) * Math.PI * 2;
      const finger = roundedBox(0.13, 0.42, 0.1, 0.02, materials.silver);
      finger.position.set(Math.cos(angle) * 0.17, 0.46, Math.sin(angle) * 0.17);
      finger.rotation.x = Math.cos(angle) * 0.24;
      finger.rotation.z = Math.sin(angle) * 0.24;
      endEffector.add(finger);
    }

    const camera = roundedBox(0.18, 0.14, 0.2, 0.02, materials.darkMetal);
    camera.position.set(0.28, 0.2, 0.05);
    endEffector.add(camera);
  }

  /**
   * 巡检作业演示：基座缓慢回转、肩肘腕依次微调，
   * 让机械臂在待机状态下也有可读的大范围动作，而不是纯静态摆放。
   */
  update(elapsed: number): void {
    const t = elapsed;
    this.yaw.rotation.y = -0.55 + Math.sin(t * 0.035) * 0.28;
    this.shoulder.rotation.z = -0.95 + Math.sin(t * 0.045 + 1.1) * 0.16;
    this.elbow.rotation.z = -0.5 + Math.sin(t * 0.05 + 2.3) * 0.22;
    this.wrist.rotation.z = 0.34 + Math.sin(t * 0.06 + 3.4) * 0.2;
    this.wrist.rotation.x = 0.18 + Math.sin(t * 0.05 + 0.7) * 0.12;
  }
}
