import * as THREE from 'three';
import {
  createDockingTargetTexture,
  createFlagTexture,
  createGoldFoilMaps,
  createHullMaps,
  createLargeSolarCellTexture,
  createNamePlateTexture,
  createRadiatorTexture,
  createSolarCellTexture,
  createSolarNormalMap,
  createWarningStripeTexture,
  yieldToMain,
  type GoldFoilMaps,
  type HullMaps,
} from './textures';

export interface StationMaterials {
  hull: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  solar: THREE.MeshPhysicalMaterial;
  solarBack: THREE.MeshStandardMaterial;
  largeSolar: THREE.MeshPhysicalMaterial;
  largeSolarBack: THREE.MeshStandardMaterial;
  radiator: THREE.MeshStandardMaterial;
  darkMetal: THREE.MeshStandardMaterial;
  silver: THREE.MeshStandardMaterial;
  whiteStructure: THREE.MeshStandardMaterial;
  redAccent: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  dockingTarget: THREE.MeshStandardMaterial;
  flag: THREE.MeshStandardMaterial;
  warning: THREE.MeshStandardMaterial;
  lampRed: THREE.MeshBasicMaterial;
  lampGreen: THREE.MeshBasicMaterial;
  lampWhite: THREE.MeshBasicMaterial;
  hullMaps: HullMaps;
  goldMaps: GoldFoilMaps;
}

export async function createStationMaterials(
  onProgress?: (progress: number) => void,
): Promise<StationMaterials> {
  onProgress?.(0.05);
  const hullMaps = await createHullMaps();
  onProgress?.(0.38);
  const goldMaps = await createGoldFoilMaps();
  onProgress?.(0.56);
  const solarMap = createSolarCellTexture();
  await yieldToMain();
  onProgress?.(0.64);
  const solarNormal = await createSolarNormalMap();
  onProgress?.(0.7);
  const largeSolarMap = createLargeSolarCellTexture();
  onProgress?.(0.8);
  await yieldToMain();

  const hull = new THREE.MeshStandardMaterial({
    map: hullMaps.map,
    roughnessMap: hullMaps.roughnessMap,
    normalMap: hullMaps.normalMap,
    normalScale: new THREE.Vector2(1.18, 1.18),
    color: 0xeceae1,
    roughness: 0.78,
    metalness: 0.14,
    envMapIntensity: 0.8,
  });

  const gold = new THREE.MeshStandardMaterial({
    map: goldMaps.map,
    normalMap: goldMaps.normalMap,
    roughnessMap: goldMaps.roughnessMap,
    normalScale: new THREE.Vector2(1.22, 1.22),
    color: 0xffffff,
    metalness: 1,
    roughness: 0.72,
    envMapIntensity: 1.2,
  });

  const solar = new THREE.MeshPhysicalMaterial({
    map: solarMap,
    normalMap: solarNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
    color: 0xffffff,
    metalness: 0.38,
    roughness: 0.38,
    clearcoat: 0.6,
    clearcoatRoughness: 0.2,
    envMapIntensity: 1.0,
  });

  const solarBack = new THREE.MeshStandardMaterial({
    color: 0x1a1e23,
    metalness: 0.55,
    roughness: 0.55,
    envMapIntensity: 0.7,
  });

  const largeSolar = new THREE.MeshPhysicalMaterial({
    map: largeSolarMap,
    normalMap: solarNormal,
    normalScale: new THREE.Vector2(0.25, 0.25),
    color: 0xe6ecef,
    metalness: 0.34,
    roughness: 0.34,
    clearcoat: 0.42,
    clearcoatRoughness: 0.24,
    envMapIntensity: 0.92,
  });

  const largeSolarBack = new THREE.MeshStandardMaterial({
    color: 0x8b9192,
    metalness: 0.42,
    roughness: 0.52,
    envMapIntensity: 0.9,
  });

  const radiator = new THREE.MeshStandardMaterial({
    map: createRadiatorTexture(),
    color: 0xffffff,
    metalness: 0.18,
    roughness: 0.62,
    envMapIntensity: 0.9,
  });

  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x23272c,
    metalness: 0.82,
    roughness: 0.36,
    envMapIntensity: 1.1,
  });

  const silver = new THREE.MeshStandardMaterial({
    color: 0xaeb7be,
    metalness: 0.9,
    roughness: 0.27,
    envMapIntensity: 1.3,
  });

  const whiteStructure = new THREE.MeshStandardMaterial({
    color: 0xdde0db,
    metalness: 0.22,
    roughness: 0.5,
    envMapIntensity: 0.9,
  });

  const redAccent = new THREE.MeshStandardMaterial({
    color: 0xb3222c,
    metalness: 0.25,
    roughness: 0.42,
    envMapIntensity: 0.9,
  });

  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x0a1620,
    metalness: 0.7,
    roughness: 0.12,
    clearcoat: 0.85,
    clearcoatRoughness: 0.1,
    envMapIntensity: 1.05,
  });

  const dockingTarget = new THREE.MeshStandardMaterial({
    map: createDockingTargetTexture(),
    transparent: true,
    alphaTest: 0.04,
    depthWrite: false,
    roughness: 0.58,
    metalness: 0.12,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });

  const flag = new THREE.MeshStandardMaterial({
    map: createFlagTexture(),
    roughness: 0.58,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    transparent: true,
    alphaTest: 0.05,
  });

  const warning = new THREE.MeshStandardMaterial({
    map: createWarningStripeTexture(),
    roughness: 0.55,
    metalness: 0.15,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  return {
    hull,
    gold,
    solar,
    solarBack,
    largeSolar,
    largeSolarBack,
    radiator,
    darkMetal,
    silver,
    whiteStructure,
    redAccent,
    glass,
    dockingTarget,
    flag,
    warning,
    lampRed: new THREE.MeshBasicMaterial({ color: 0xff2538, toneMapped: false }),
    lampGreen: new THREE.MeshBasicMaterial({ color: 0x38ff8d, toneMapped: false }),
    lampWhite: new THREE.MeshBasicMaterial({ color: 0xe9f7ff, toneMapped: false }),
    hullMaps,
    goldMaps,
  };
}

export function createNamePlateMaterial(
  title: string,
  subtitle: string,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map: createNamePlateTexture(title, subtitle),
    transparent: true,
    alphaTest: 0.06,
    depthWrite: false,
    roughness: 0.6,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
}
