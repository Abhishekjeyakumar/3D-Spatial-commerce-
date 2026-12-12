import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Product } from '@/types/product';

export interface NormalizedModelTemplate {
  templateGroup: THREE.Group;
  footprintWidth: number;
  footprintDepth: number;
  height: number;
}

const templateCache = new Map<string, NormalizedModelTemplate>();
const inflightLoads = new Map<string, Promise<NormalizedModelTemplate>>();
let sharedLoader: GLTFLoader | null = null;

function getLoader(): GLTFLoader {
  if (!sharedLoader) {
    sharedLoader = new GLTFLoader();
  }
  return sharedLoader;
}

function disposeMaterial(material: THREE.Material): void {
  const matRecord = material as unknown as Record<string, unknown>;
  const textureKeys = [
    'map',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'aoMap',
    'emissiveMap',
    'alphaMap',
    'bumpMap',
    'displacementMap',
    'lightMap',
  ];

  for (const key of textureKeys) {
    const tex = matRecord[key];
    if (tex instanceof THREE.Texture) {
      tex.dispose();
    }
  }
  material.dispose();
}

export function disposeObject3D(object: THREE.Object3D): void {
  object.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      if (child.geometry) {
        child.geometry.dispose();
      }
      if (Array.isArray(child.material)) {
        child.material.forEach(disposeMaterial);
      } else if (child.material) {
        disposeMaterial(child.material);
      }
    }
  });
}

function validateAndNormalizeGLTF(
  rawScene: THREE.Group,
  product: Product
): NormalizedModelTemplate {
  let meshCount = 0;
  rawScene.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      const posAttr = node.geometry?.getAttribute('position');
      if (posAttr && posAttr.count > 0) {
        meshCount += 1;
        node.castShadow = true;
        node.receiveShadow = true;
      }
    }
  });

  if (meshCount === 0) {
    throw new Error(
      `Invalid 3D asset "${product.modelUrl}": file contains no renderable mesh geometry.`
    );
  }

  rawScene.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(rawScene);
  if (rawBox.isEmpty()) {
    throw new Error(
      `Invalid 3D asset "${product.modelUrl}": bounding box is empty.`
    );
  }

  const rawSize = rawBox.getSize(new THREE.Vector3());
  const rawMaxDim = Math.max(rawSize.x, rawSize.y, rawSize.z);
  const targetMaxDim = Math.max(product.width, product.height, product.depth);

  if (rawMaxDim > 0 && targetMaxDim > 0) {
    const uniformScale = targetMaxDim / rawMaxDim;
    if (Math.abs(uniformScale - 1) > 0.02) {
      rawScene.scale.multiplyScalar(uniformScale);
    }
  }

  rawScene.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(rawScene);
  const scaledSize = scaledBox.getSize(new THREE.Vector3());
  const scaledCenter = scaledBox.getCenter(new THREE.Vector3());

  const wrapper = new THREE.Group();
  wrapper.name = `product-template-${product.id}`;

  if (product.placementType === 'vertical') {
    // Wall decor: back sits flush at Z = 0, facing +Z outward into the room
    rawScene.position.set(-scaledCenter.x, -scaledCenter.y, -scaledBox.min.z);
  } else {
    // Horizontal (floor / table): bottom sits flush at Y = 0, centered on X and Z
    rawScene.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);
  }

  wrapper.add(rawScene);
  wrapper.updateMatrixWorld(true);

  return {
    templateGroup: wrapper,
    footprintWidth: Math.max(scaledSize.x, 0.15),
    footprintDepth: Math.max(scaledSize.z, 0.15),
    height: Math.max(scaledSize.y, 0.05),
  };
}

export async function loadProductModelTemplate(
  product: Product
): Promise<NormalizedModelTemplate> {
  const cached = templateCache.get(product.id);
  if (cached) {
    return cached;
  }

  const inflight = inflightLoads.get(product.id);
  if (inflight) {
    return inflight;
  }

  const loadPromise = (async () => {
    try {
      const loader = getLoader();
      const gltf = await loader.loadAsync(product.modelUrl);
      if (!gltf || !gltf.scene) {
        throw new Error(`Invalid GLB file at ${product.modelUrl}.`);
      }
      const normalized = validateAndNormalizeGLTF(gltf.scene, product);
      templateCache.set(product.id, normalized);
      return normalized;
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : `Failed to load 3D model from ${product.modelUrl}.`;
      throw new Error(message);
    } finally {
      inflightLoads.delete(product.id);
    }
  })();

  inflightLoads.set(product.id, loadPromise);
  return loadPromise;
}

export function instantiateProductClone(
  template: NormalizedModelTemplate
): THREE.Group {
  return template.templateGroup.clone(true);
}

export function clearProductModelCache(): void {
  templateCache.forEach((entry) => {
    disposeObject3D(entry.templateGroup);
  });
  templateCache.clear();
  inflightLoads.clear();
}
