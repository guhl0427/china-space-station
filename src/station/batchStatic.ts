import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

interface BatchEntry {
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
  signature: string;
  meshes: THREE.Mesh[];
}

const hasKeptAncestor = (object: THREE.Object3D, keep: Set<THREE.Object3D>): boolean => {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (keep.has(current)) {
      return true;
    }
    current = current.parent;
  }
  return false;
};

const attributeSignature = (geometry: THREE.BufferGeometry): string =>
  Object.keys(geometry.attributes)
    .sort()
    .map((name) => {
      const attribute = geometry.attributes[name]!;
      return `${name}:${attribute.itemSize}:${attribute.normalized ? 1 : 0}`;
    })
    .join('|');

/**
 * 合并同材质、同顶点布局、同阴影标记的静态网格，降低 draw call。
 * 柔性翼、机械臂与飞船通过 `keep` 排除，保持各自动画能力。
 *
 * @returns 合并掉的 Mesh 数量
 */
export function batchStaticMeshes(root: THREE.Object3D, keep: THREE.Object3D[] = []): number {
  root.updateMatrixWorld(true);
  const keepSet = new Set(keep);
  const rootInverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map<string, BatchEntry>();

  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || child instanceof THREE.InstancedMesh) {
      return;
    }
    if (hasKeptAncestor(child, keepSet)) {
      return;
    }
    if (Array.isArray(child.material) || child.material.transparent) {
      return;
    }
    if (!child.geometry.index || Object.keys(child.geometry.morphAttributes).length > 0) {
      return;
    }

    const signature = attributeSignature(child.geometry);
    const key = `${child.material.uuid}|${signature}|${child.castShadow ? 1 : 0}|${
      child.receiveShadow ? 1 : 0
    }`;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: child.material,
        castShadow: child.castShadow,
        receiveShadow: child.receiveShadow,
        signature,
        meshes: [],
      };
      buckets.set(key, bucket);
    }
    bucket.meshes.push(child);
  });

  let removed = 0;
  let created = 0;
  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) {
      continue;
    }

    const geometries: THREE.BufferGeometry[] = [];
    for (const mesh of bucket.meshes) {
      const geometry = mesh.geometry.clone();
      geometry.applyMatrix4(mesh.matrixWorld);
      geometry.applyMatrix4(rootInverse);
      geometries.push(geometry);
    }

    const mergedGeometry = mergeGeometries(geometries, false);
    for (const geometry of geometries) {
      geometry.dispose();
    }
    if (!mergedGeometry) {
      continue;
    }

    const mesh = new THREE.Mesh(mergedGeometry, bucket.material);
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;

    for (const source of bucket.meshes) {
      source.removeFromParent();
      source.geometry.dispose();
    }
    removed += bucket.meshes.length;
    created += 1;
    root.add(mesh);
  }

  return removed - created;
}
