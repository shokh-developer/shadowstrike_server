import { Cache, LoadingManager } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { CHARACTER_ASSETS } from '@/config/characterAssets';

const ENEMY_ANIMS = [
  '/models/Walking%20(2).fbx',
  '/models/Standing%20Idle%20(1).fbx',
  '/models/Standing%20React%20Death%20Backward%20(1).fbx',
];

const toUnique = (items: string[]) => Array.from(new Set(items));

export const GAME_ASSET_URLS = toUnique([
  ...Object.values(CHARACTER_ASSETS).flatMap((asset) => [
    asset.modelPath,
    asset.walkAnimPath,
    asset.idleAnimPath,
    asset.deathAnimPath,
  ]),
  ...ENEMY_ANIMS,
]);

export async function preloadGameAssets(onProgress?: (value: number) => void) {
  Cache.enabled = true;
  onProgress?.(0);
  const total = GAME_ASSET_URLS.length || 1;
  let completed = 0;
  let maxSeen = 0;
  const updateProgress = () => {
    const value = Math.round((completed / total) * 100);
    maxSeen = Math.max(maxSeen, value);
    onProgress?.(maxSeen);
  };

  const manager = new LoadingManager();
  manager.onProgress = (_url, loaded, managerTotal) => {
    if (!managerTotal) return;
    const value = Math.round((loaded / managerTotal) * 100);
    maxSeen = Math.max(maxSeen, value);
    onProgress?.(maxSeen);
  };

  const gltfLoader = new GLTFLoader(manager);
  const fbxLoader = new FBXLoader(manager);

  await Promise.allSettled(
    GAME_ASSET_URLS.map(async (url) => {
      try {
        const lower = url.toLowerCase();
        if (lower.endsWith('.glb')) {
          await gltfLoader.loadAsync(url);
          return;
        }
        if (lower.endsWith('.fbx')) {
          await fbxLoader.loadAsync(url);
        }
      } finally {
        // Count both success and failure so the splash can always finish.
        completed += 1;
        updateProgress();
      }
    })
  );

  onProgress?.(100);
}
