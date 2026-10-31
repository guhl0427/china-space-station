import * as THREE from 'three';
import type { StationMaterials } from '../scene/materials';
import { roundedBox } from './parts';

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

/**
 * 柔性太阳翼：沿局部 +Z 展开，电池面朝向 +Y。
 * 由两段半刚性电池毯、中央承力桅杆与根部驱动机构组成。
 */
export class SolarWing extends THREE.Group {
  constructor(width: number, length: number, materials: StationMaterials, segments = 2) {
    super();

    const drive = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.42, 32), materials.gold);
    drive.geometry.rotateX(Math.PI / 2);
    drive.position.z = 0.05;
    drive.castShadow = true;
    this.add(drive);

    const driveRing = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.035, 8, 40), materials.silver);
    driveRing.position.z = 0.24;
    driveRing.castShadow = true;
    this.add(driveRing);

    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.075, length, 12),
      materials.silver,
    );
    mast.geometry.rotateX(Math.PI / 2);
    mast.position.set(0, -0.09, length / 2 + 0.38);
    mast.castShadow = true;
    this.add(mast);

    const segmentLength = length / segments;
    const panelThickness = 0.055;

    for (let index = 0; index < segments; index += 1) {
      const start = 0.42 + index * segmentLength;
      const panel = new THREE.Mesh(UNIT_BOX, [
        materials.darkMetal,
        materials.darkMetal,
        materials.solar,
        materials.solarBack,
        materials.darkMetal,
        materials.darkMetal,
      ]);
      panel.scale.set(width, panelThickness, segmentLength - 0.22);
      panel.position.set(0, 0, start + segmentLength / 2);
      panel.rotation.x = index === 0 ? -0.012 : 0.018;
      panel.castShadow = true;
      panel.receiveShadow = true;
      this.add(panel);

      // 板框
      const topRail = roundedBox(width + 0.12, 0.075, 0.075, 0.02, materials.silver);
      topRail.position.set(0, 0.05, start + segmentLength / 2);
      this.add(topRail);

      for (const side of [-1, 1]) {
        const sideRail = roundedBox(0.075, 0.075, segmentLength - 0.16, 0.02, materials.silver);
        sideRail.position.set((side * (width + 0.09)) / 2, 0.05, start + segmentLength / 2);
        this.add(sideRail);
      }

      // 展开铰链
      const hinge = new THREE.Mesh(
        new THREE.CylinderGeometry(0.075, 0.075, width + 0.22, 10),
        materials.gold,
      );
      hinge.geometry.rotateZ(Math.PI / 2);
      hinge.position.set(0, 0.03, start - 0.17);
      hinge.castShadow = true;
      this.add(hinge);

      const hingeBand = roundedBox(0.16, 0.12, 0.16, 0.03, materials.darkMetal);
      hingeBand.position.set(-width / 2 - 0.02, 0.03, start - 0.17);
      this.add(hingeBand);

      // 背面纵向加强梁
      const spar = roundedBox(0.07, 0.06, segmentLength - 0.3, 0.015, materials.darkMetal);
      spar.position.set(0, -0.075, start + segmentLength / 2);
      this.add(spar);

      // 根部线缆
      if (index === 0) {
        const cable = new THREE.Mesh(
          new THREE.TubeGeometry(
            new THREE.CatmullRomCurve3([
              new THREE.Vector3(-0.18, -0.02, 0.22),
              new THREE.Vector3(-0.3, -0.16, 0.38),
              new THREE.Vector3(-0.24, -0.14, 0.7),
              new THREE.Vector3(-0.12, -0.06, 1.0),
            ]),
            20,
            0.018,
            6,
            false,
          ),
          materials.darkMetal,
        );
        this.add(cable);
      }
    }

    // 翼尖导航灯
    const tipLight = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), materials.lampWhite);
    tipLight.position.set(0, 0.05, length + 0.42);
    this.add(tipLight);
  }
}
