import { hash2D, mulberry32, Noise2D } from './noise';
import { TileType, WORLD_H, WORLD_W, WorldData, WorldPreset } from './types';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function generateWorld(preset: WorldPreset, customSeed?: number): WorldData {
  const seed = customSeed ?? Math.floor(Math.random() * 1_000_000_000);
  const rand = mulberry32(seed);

  const elevNoise = new Noise2D(seed + 11);
  const warpNoise = new Noise2D(seed + 37);
  const moistNoise = new Noise2D(seed + 73);
  const ridgeNoise = new Noise2D(seed + 131);

  const total = WORLD_W * WORLD_H;
  const tiles = new Uint8Array(total);
  const elevation = new Uint8Array(total);
  const variant = new Uint8Array(total);
  const trees = new Uint8Array(total);

  // Random island centers for archipelago preset
  const islandCount = 9 + Math.floor(rand() * 5);
  const islands: Array<{ cx: number; cy: number; rx: number; ry: number; power: number }> = [];
  if (preset === 'archipelago') {
    for (let i = 0; i < islandCount; i++) {
      const isMain = i < 3;
      islands.push({
        cx: 0.14 + rand() * 0.72,
        cy: 0.16 + rand() * 0.68,
        rx: isMain ? 0.16 + rand() * 0.08 : 0.07 + rand() * 0.07,
        ry: isMain ? 0.16 + rand() * 0.09 : 0.08 + rand() * 0.07,
        power: isMain ? 0.92 + rand() * 0.14 : 0.72 + rand() * 0.18,
      });
    }
  }

  // Slight organic asymmetry offsets for continent/ring
  const offX = (rand() - 0.5) * 0.12;
  const offY = (rand() - 0.5) * 0.1;

  for (let y = 0; y < WORLD_H; y++) {
    const ny = y / WORLD_H;
    const cy = (ny - 0.5) * 2; // -1..1

    for (let x = 0; x < WORLD_W; x++) {
      const idx = y * WORLD_W + x;
      const nx = x / WORLD_W;
      const cx = (nx - 0.5) * 2; // -1..1

      // Domain warp for organic coastlines
      const wx = (warpNoise.fbm(nx * 3.2, ny * 2.4, 3) - 0.5) * 0.24;
      const wy = (warpNoise.fbm(nx * 3.2 + 17.3, ny * 2.4 + 9.1, 3) - 0.5) * 0.24;

      const baseNoise = elevNoise.fbm((nx + wx) * 4.4, (ny + wy) * 3.1, 5, 2.08, 0.52);
      const ridge = ridgeNoise.ridged((nx + wx * 0.6) * 5.2, (ny + wy * 0.6) * 3.7, 4);
      const moisture = moistNoise.fbm(nx * 4.8 + 4.1, ny * 3.5 + 8.7, 4);

      let h = 0;

      if (preset === 'continent') {
        // Aspect-adjusted radial distance with warped silhouette
        const dx = (cx - offX + wx * 1.1) * 1.05;
        const dy = (cy - offY + wy * 1.1) * 1.12;
        const dist = Math.sqrt(dx * dx + dy * dy);
        // Smooth radial falloff keeping generous ocean border
        const mask = clamp01(1.16 - Math.pow(dist, 1.55) * 1.18);
        h = mask * (0.58 + baseNoise * 0.52) + Math.max(0, mask - 0.45) * ridge * 0.34;
      } else if (preset === 'archipelago') {
        let bestMask = 0;
        for (let i = 0; i < islands.length; i++) {
          const isl = islands[i];
          const dx = (nx + wx * 0.45 - isl.cx) / isl.rx;
          const dy = (ny + wy * 0.45 - isl.cy) / isl.ry;
          const d = Math.sqrt(dx * dx + dy * dy);
          const m = clamp01(1 - Math.pow(d, 1.65)) * isl.power;
          if (m > bestMask) bestMask = m;
        }
        // Soft ocean edge fade
        const edgeDist = Math.max(Math.abs(cx), Math.abs(cy));
        const edgeFade = clamp01((1.0 - edgeDist) * 5.5);
        h =
          (bestMask * (0.62 + baseNoise * 0.48) +
            Math.max(0, bestMask - 0.48) * ridge * 0.36) *
          edgeFade;
      } else {
        // 'ring' — Dramatic WorldBox-style atoll / ring landmass with central lagoon & tiny sanctuary isle
        const dx = (cx + wx * 0.85) * 1.08;
        const dy = (cy + wy * 0.85) * 1.12;
        const dist = Math.sqrt(dx * dx + dy * dy);

        // Ring peaks around radius ~0.58
        const ringBand = Math.exp(-Math.pow((dist - 0.58) / 0.23, 2));
        // Small volcanic / sanctuary peak right at the center
        const centerIsle = Math.exp(-Math.pow(dist / 0.15, 2)) * 0.82;
        const mask = Math.max(ringBand, centerIsle);

        // Soft outer ocean margin
        const outerFade = clamp01((0.98 - dist) * 4.5);
        h =
          (mask * (0.58 + baseNoise * 0.46) + Math.max(0, mask - 0.52) * ridge * 0.38) *
          outerFade;
      }

      h = clamp01(h);
      elevation[idx] = Math.round(h * 255);
      variant[idx] = Math.floor(hash2D(x, y, seed + 503) * 256);

      // Classify biomes with crisp WorldBox thresholds
      let tile: TileType;
      if (h < 0.27) {
        tile = TileType.DEEP_WATER;
      } else if (h < 0.385) {
        tile = TileType.SHALLOW_WATER;
      } else if (h < 0.44) {
        tile = TileType.SAND;
      } else if (h < 0.71) {
        // Land band: Fertile Soil, Lush Grass, and Forest
        const soilPatch = moistNoise.fbm(nx * 9.0 + 31.2, ny * 6.5 + 12.7, 3);
        if (h < 0.475 && soilPatch > 0.53) {
          tile = TileType.SOIL;
        } else if (moisture < 0.38 && soilPatch > 0.48 && h < 0.62) {
          tile = TileType.SOIL;
        } else if (moisture > 0.53 && h > 0.47 && h < 0.69) {
          tile = TileType.FOREST;
        } else {
          tile = TileType.GRASS;
        }
      } else if (h < 0.835) {
        tile = TileType.MOUNTAIN;
      } else {
        tile = TileType.SNOW;
      }

      tiles[idx] = tile;

      // Populate pixel trees inside Forest tiles (organic clumping + slight clearings)
      if (tile === TileType.FOREST) {
        const treeRoll = hash2D(x, y, seed + 911);
        const density = (moisture - 0.48) * 2.2;
        if (treeRoll < 0.52 + density * 0.32) {
          trees[idx] = 1 + Math.floor(hash2D(x, y, seed + 1201) * 3); // 1, 2, or 3
        }
      }
    }
  }

  // Smooth isolated 1-tile noise specks for cleaner WorldBox shorelines
  smoothCoastlines(tiles, elevation);

  return {
    width: WORLD_W,
    height: WORLD_H,
    tiles,
    elevation,
    variant,
    trees,
    fire: new Uint8Array(total),
    lavaTemp: new Uint8Array(total),
    territory: new Uint8Array(total),
    volcanoes: [],
    kingdoms: [],
    houses: [],
    ports: [],
    boats: [],
    entities: [],
    creatures: [],
    seed,
    preset,
  };
}

function smoothCoastlines(tiles: Uint8Array, elevation: Uint8Array): void {
  const copy = new Uint8Array(tiles);
  for (let y = 1; y < WORLD_H - 1; y++) {
    for (let x = 1; x < WORLD_W - 1; x++) {
      const idx = y * WORLD_W + x;
      const t = copy[idx];
      if (t === TileType.DEEP_WATER) {
        // Ensure deep water doesn't directly touch dry land (buffer with shallow water)
        const n = copy[idx - WORLD_W];
        const s = copy[idx + WORLD_W];
        const w = copy[idx - 1];
        const e = copy[idx + 1];
        if (n >= TileType.SAND || s >= TileType.SAND || w >= TileType.SAND || e >= TileType.SAND) {
          tiles[idx] = TileType.SHALLOW_WATER;
          elevation[idx] = 86;
        }
      }
    }
  }
}

export function computeWorldStats(world: WorldData): { landPercent: number; treeCount: number } {
  const total = world.width * world.height;
  let land = 0;
  let treeCount = 0;
  for (let i = 0; i < total; i++) {
    if (world.tiles[i] >= TileType.SAND) land++;
    if (world.tiles[i] === TileType.FOREST && world.trees[i] > 0) treeCount++;
  }
  return {
    landPercent: Math.round((land / total) * 100),
    treeCount,
  };
}
