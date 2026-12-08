import { hash2D, mulberry32, Noise2D } from './noise';
import {
  TileType,
  WORLD_SIZE_MAP,
  WorldData,
  WorldPreset,
  WorldSizeId,
} from './types';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

interface LandmassCenter {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  power: number;
}

export function generateWorld(
  preset: WorldPreset,
  sizeId: WorldSizeId = 'normal',
  customSeed?: number
): WorldData {
  const sizeSpec = WORLD_SIZE_MAP[sizeId] ?? WORLD_SIZE_MAP.normal;
  const width = sizeSpec.width;
  const height = sizeSpec.height;
  const scaleFactor = width / 200; // 1.0 (normal), 1.6 (large), 2.2 (titanic)

  const seed = customSeed ?? Math.floor(Math.random() * 1_000_000_000);
  const rand = mulberry32(seed);

  const elevNoise = new Noise2D(seed + 11);
  const warpNoise = new Noise2D(seed + 37);
  const moistNoise = new Noise2D(seed + 73);
  const ridgeNoise = new Noise2D(seed + 131);

  const total = width * height;
  const tiles = new Uint8Array(total);
  const elevation = new Uint8Array(total);
  const variant = new Uint8Array(total);
  const trees = new Uint8Array(total);

  // Build landmass layout scaled cleanly to map size
  const continents: LandmassCenter[] = [];
  if (preset === 'continent' && sizeId !== 'normal') {
    // Large maps: 2–3 continents; Titanic maps: 3–5 distinct continents + satellite islands!
    const majorCount = sizeId === 'titanic' ? 4 + Math.floor(rand() * 2) : 2 + Math.floor(rand() * 2);
    const cols = sizeId === 'titanic' ? 3 : 2;
    const rows = sizeId === 'titanic' ? 2 : 2;

    // Place continents in well-separated grid sectors with organic jitter so straits stay navigable
    const sectors: Array<{ c: number; r: number }> = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        sectors.push({ c, r });
      }
    }
    // Shuffle sectors
    for (let i = sectors.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = sectors[i];
      sectors[i] = sectors[j];
      sectors[j] = tmp;
    }

    for (let i = 0; i < Math.min(majorCount, sectors.length); i++) {
      const sec = sectors[i];
      const baseCx = (sec.c + 0.5) / cols;
      const baseCy = (sec.r + 0.5) / rows;
      continents.push({
        cx: clamp01(baseCx + (rand() - 0.5) * (0.34 / cols)),
        cy: clamp01(baseCy + (rand() - 0.5) * (0.34 / rows)),
        rx: (sizeId === 'titanic' ? 0.165 : 0.215) + rand() * 0.065,
        ry: (sizeId === 'titanic' ? 0.21 : 0.24) + rand() * 0.065,
        power: 0.94 + rand() * 0.14,
      });
    }

    // Add 3–6 medium satellite islands in open seas for colonization & naval empires
    const satCount = sizeId === 'titanic' ? 6 : 3;
    for (let i = 0; i < satCount; i++) {
      continents.push({
        cx: 0.1 + rand() * 0.8,
        cy: 0.12 + rand() * 0.76,
        rx: 0.055 + rand() * 0.045,
        ry: 0.065 + rand() * 0.05,
        power: 0.78 + rand() * 0.16,
      });
    }
  }

  // Random island centers for archipelago preset (dramatically richer on Large/Titanic)
  const islandCount =
    sizeId === 'titanic'
      ? 24 + Math.floor(rand() * 8)
      : sizeId === 'large'
      ? 16 + Math.floor(rand() * 6)
      : 9 + Math.floor(rand() * 5);
  const mainIslandCount = sizeId === 'titanic' ? 7 : sizeId === 'large' ? 5 : 3;
  const islands: LandmassCenter[] = [];
  if (preset === 'archipelago') {
    for (let i = 0; i < islandCount; i++) {
      const isMain = i < mainIslandCount;
      const sizeScale = sizeId === 'titanic' ? 0.72 : sizeId === 'large' ? 0.85 : 1.0;
      islands.push({
        cx: 0.11 + rand() * 0.78,
        cy: 0.12 + rand() * 0.76,
        rx: (isMain ? 0.155 + rand() * 0.075 : 0.06 + rand() * 0.06) * sizeScale,
        ry: (isMain ? 0.16 + rand() * 0.08 : 0.065 + rand() * 0.065) * sizeScale,
        power: isMain ? 0.93 + rand() * 0.14 : 0.72 + rand() * 0.18,
      });
    }
  }

  // Slight organic asymmetry offsets for single continent / ring
  const offX = (rand() - 0.5) * 0.12;
  const offY = (rand() - 0.5) * 0.1;

  // Noise frequencies scale proportionally so mountains, forests, and coasts stay richly detailed
  const freqScale = 1 + (scaleFactor - 1) * 0.82;

  for (let y = 0; y < height; y++) {
    const ny = y / height;
    const cy = (ny - 0.5) * 2; // -1..1

    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const nx = x / width;
      const cx = (nx - 0.5) * 2; // -1..1

      // Domain warp for organic coastlines
      const wx = (warpNoise.fbm(nx * 3.2 * freqScale, ny * 2.4 * freqScale, 3) - 0.5) * (0.24 / Math.sqrt(freqScale));
      const wy =
        (warpNoise.fbm(nx * 3.2 * freqScale + 17.3, ny * 2.4 * freqScale + 9.1, 3) - 0.5) *
        (0.24 / Math.sqrt(freqScale));

      const baseNoise = elevNoise.fbm(
        (nx + wx) * 4.4 * freqScale,
        (ny + wy) * 3.1 * freqScale,
        5,
        2.08,
        0.52
      );
      const ridge = ridgeNoise.ridged(
        (nx + wx * 0.6) * 5.2 * freqScale,
        (ny + wy * 0.6) * 3.7 * freqScale,
        4
      );
      const moisture = moistNoise.fbm(nx * 4.8 * freqScale + 4.1, ny * 3.5 * freqScale + 8.7, 4);

      let h = 0;

      if (preset === 'continent') {
        if (sizeId === 'normal') {
          const dx = (cx - offX + wx * 1.1) * 1.05;
          const dy = (cy - offY + wy * 1.1) * 1.12;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const mask = clamp01(1.16 - Math.pow(dist, 1.55) * 1.18);
          h = mask * (0.58 + baseNoise * 0.52) + Math.max(0, mask - 0.45) * ridge * 0.34;
        } else {
          // Multi-continent epic geography with deep ocean straits & sweeping mountain ranges
          let bestMask = 0;
          for (let i = 0; i < continents.length; i++) {
            const c = continents[i];
            const dx = (nx + wx * 0.6 - c.cx) / c.rx;
            const dy = (ny + wy * 0.6 - c.cy) / c.ry;
            const d = Math.sqrt(dx * dx + dy * dy);
            const m = clamp01(1.06 - Math.pow(d, 1.65) * 1.06) * c.power;
            if (m > bestMask) bestMask = m;
          }
          const edgeDist = Math.max(Math.abs(cx), Math.abs(cy));
          const edgeFade = clamp01((1.0 - edgeDist) * 7.2);
          h =
            (bestMask * (0.58 + baseNoise * 0.5) +
              Math.max(0, bestMask - 0.46) * ridge * 0.38) *
            edgeFade;
        }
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
        const edgeDist = Math.max(Math.abs(cx), Math.abs(cy));
        const edgeFade = clamp01((1.0 - edgeDist) * 6.0);
        h =
          (bestMask * (0.62 + baseNoise * 0.48) +
            Math.max(0, bestMask - 0.48) * ridge * 0.36) *
          edgeFade;
      } else {
        // 'ring' — Epic atoll / ring landmass with central lagoon & sanctuary island(s)
        const dx = (cx + wx * 0.85) * 1.08;
        const dy = (cy + wy * 0.85) * 1.12;
        const dist = Math.sqrt(dx * dx + dy * dy);

        const ringWidth = sizeId === 'normal' ? 0.23 : 0.2;
        const ringBand = Math.exp(-Math.pow((dist - 0.6) / ringWidth, 2));
        const centerRadius = sizeId === 'normal' ? 0.15 : 0.19;
        const centerIsle = Math.exp(-Math.pow(dist / centerRadius, 2)) * 0.86;
        const mask = Math.max(ringBand, centerIsle);

        const outerFade = clamp01((0.98 - dist) * 5.0);
        h =
          (mask * (0.58 + baseNoise * 0.46) + Math.max(0, mask - 0.52) * ridge * 0.38) *
          outerFade;
      }

      h = clamp01(h);
      elevation[idx] = Math.round(h * 255);
      variant[idx] = Math.floor(hash2D(x, y, seed + 503) * 256);

      // Classify biomes with crisp elevation and moisture thresholds
      let tile: TileType;
      if (h < 0.27) {
        tile = TileType.DEEP_WATER;
      } else if (h < 0.385) {
        tile = TileType.SHALLOW_WATER;
      } else if (h < 0.44) {
        tile = TileType.SAND;
      } else if (h < 0.71) {
        const soilPatch = moistNoise.fbm(
          nx * 9.0 * freqScale + 31.2,
          ny * 6.5 * freqScale + 12.7,
          3
        );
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

      if (tile === TileType.FOREST) {
        const treeRoll = hash2D(x, y, seed + 911);
        const density = (moisture - 0.48) * 2.2;
        if (treeRoll < 0.52 + density * 0.32) {
          trees[idx] = 1 + Math.floor(hash2D(x, y, seed + 1201) * 3);
        }
      }
    }
  }

  smoothCoastlines(tiles, elevation, width, height);

  if (sizeId !== 'normal') {
    applyProceduralSpecialBiomes(tiles, elevation, trees, width, height, seed, sizeId, rand);
  }

  return {
    width,
    height,
    tiles,
    elevation,
    variant,
    trees,
    fire: new Uint8Array(total),
    lavaTemp: new Uint8Array(total),
    greyGoo: new Uint8Array(total),
    territory: new Uint8Array(total),
    volcanoes: [],
    kingdoms: [],
    alliances: [],
    houses: [],
    ports: [],
    boats: [],
    entities: [],
    creatures: [],
    monoliths: [],
    tumorCores: [],
    wonders: [],
    worldAge: 'hope',
    ageLocked: false,
    nextAgeYear: 45 + Math.floor(rand() * 16),
    seed,
    preset,
    sizeId,
  };
}

function smoothCoastlines(
  tiles: Uint8Array,
  elevation: Uint8Array,
  width: number,
  height: number
): void {
  const copy = new Uint8Array(tiles);
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      const t = copy[idx];
      if (t === TileType.DEEP_WATER) {
        const n = copy[idx - width];
        const s = copy[idx + width];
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

/**
 * Paints organic regional patches of the 5 special biomes (Desert with oases, Swamp,
 * Enchanted, Corrupt, Infernal) on Large and Titanic worlds so exploration feels rich
 * while preserving abundant classic grasslands for civilizations.
 */
function applyProceduralSpecialBiomes(
  tiles: Uint8Array,
  elevation: Uint8Array,
  trees: Uint8Array,
  width: number,
  height: number,
  seed: number,
  sizeId: WorldSizeId,
  rand: () => number
): void {
  const biomeWarp = new Noise2D(seed + 887);

  interface BiomePatchPlan {
    tile: TileType;
    radius: number;
    count: number;
  }

  const isTitanic = sizeId === 'titanic';
  const plans: BiomePatchPlan[] = [
    { tile: TileType.DESERT, radius: isTitanic ? 26 : 21, count: isTitanic ? 2 : 1 },
    { tile: TileType.SWAMP, radius: isTitanic ? 22 : 18, count: isTitanic ? 2 : 1 },
    { tile: TileType.ENCHANTED, radius: isTitanic ? 21 : 17, count: isTitanic ? 2 : 1 },
    { tile: TileType.CORRUPT, radius: isTitanic ? 16 : 13, count: isTitanic ? 2 : 1 },
    { tile: TileType.INFERNAL, radius: isTitanic ? 15 : 12, count: isTitanic ? 2 : 1 },
  ];

  const placedCenters: Array<{ x: number; y: number; r: number }> = [];

  const canReplaceTile = (t: TileType): boolean =>
    t === TileType.GRASS || t === TileType.FOREST || t === TileType.SOIL || t === TileType.SAND;

  for (const plan of plans) {
    for (let c = 0; c < plan.count; c++) {
      // Find a suitable inland center far enough from existing special biome patches
      let bestX = -1;
      let bestY = -1;
      for (let attempt = 0; attempt < 90; attempt++) {
        const cx = 14 + Math.floor(rand() * (width - 28));
        const cy = 14 + Math.floor(rand() * (height - 28));
        const t = tiles[cy * width + cx] as TileType;
        if (t !== TileType.GRASS && t !== TileType.FOREST && t !== TileType.SOIL) continue;

        let tooClose = false;
        for (const p of placedCenters) {
          const minDist = (p.r + plan.radius) * 0.95;
          if (Math.hypot(cx - p.x, cy - p.y) < minDist) {
            tooClose = true;
            break;
          }
        }
        if (!tooClose) {
          bestX = cx;
          bestY = cy;
          break;
        }
      }

      if (bestX < 0) continue;
      placedCenters.push({ x: bestX, y: bestY, r: plan.radius });

      const r = plan.radius;
      const x0 = Math.max(2, Math.floor(bestX - r * 1.35));
      const x1 = Math.min(width - 3, Math.ceil(bestX + r * 1.35));
      const y0 = Math.max(2, Math.floor(bestY - r * 1.35));
      const y1 = Math.min(height - 3, Math.ceil(bestY + r * 1.35));

      const desertTiles: Array<{ x: number; y: number }> = [];

      for (let y = y0; y <= y1; y++) {
        const row = y * width;
        for (let x = x0; x <= x1; x++) {
          const idx = row + x;
          const cur = tiles[idx] as TileType;
          if (!canReplaceTile(cur)) continue;

          const dx = (x - bestX) / r;
          const dy = (y - bestY) / (r * 0.92);
          const dist = Math.sqrt(dx * dx + dy * dy);
          const n = biomeWarp.fbm(x * 0.085 + c * 11.3, y * 0.085 + plan.tile * 5.7, 3);
          const threshold = 0.72 + (n - 0.5) * 0.56;
          if (dist > threshold) continue;

          tiles[idx] = plan.tile;
          trees[idx] = 0;

          const floraRoll = hash2D(x, y, seed + 1700 + plan.tile * 71);
          if (plan.tile === TileType.ENCHANTED) {
            if (floraRoll < 0.34) {
              trees[idx] = 1 + Math.floor(hash2D(x, y, seed + 1901) * 3);
            }
          } else if (plan.tile === TileType.CORRUPT) {
            if (floraRoll < 0.22) {
              trees[idx] = 1 + Math.floor(hash2D(x, y, seed + 1933) * 2);
            }
          } else if (plan.tile === TileType.INFERNAL) {
            if (floraRoll < 0.16) {
              trees[idx] = 1 + Math.floor(hash2D(x, y, seed + 1979) * 2);
            }
          } else if (plan.tile === TileType.DESERT) {
            if (floraRoll < 0.085) {
              trees[idx] = 1 + Math.floor(hash2D(x, y, seed + 2011) * 2);
            }
            if (dist < 0.45) {
              desertTiles.push({ x, y });
            }
          } else if (plan.tile === TileType.SWAMP) {
            if (floraRoll < 0.24) {
              trees[idx] = 1 + Math.floor(hash2D(x, y, seed + 2053) * 2);
            }
          }
        }
      }

      // Carve 1-2 crisp desert oases (small shallow-water pools ringed by palm trees)
      if (plan.tile === TileType.DESERT && desertTiles.length > 25) {
        const oasisCount = isTitanic ? 2 : 1;
        for (let o = 0; o < oasisCount; o++) {
          const pick = desertTiles[Math.floor(rand() * desertTiles.length)];
          if (!pick) continue;
          const ox = pick.x;
          const oy = pick.y;
          for (let dy = -3; dy <= 3; dy++) {
            for (let dx = -3; dx <= 3; dx++) {
              const nx = ox + dx;
              const ny = oy + dy;
              if (nx <= 2 || ny <= 2 || nx >= width - 3 || ny >= height - 3) continue;
              const nIdx = ny * width + nx;
              if (tiles[nIdx] !== TileType.DESERT) continue;
              const d2 = dx * dx + dy * dy;
              if (d2 <= 2.3) {
                tiles[nIdx] = TileType.SHALLOW_WATER;
                elevation[nIdx] = 88;
                trees[nIdx] = 0;
              } else if (d2 <= 8.5) {
                const palmRoll = hash2D(nx, ny, seed + 2207 + o * 37);
                if (palmRoll < 0.56) {
                  trees[nIdx] = 3; // Oasis palm tree (harvestable wood!)
                }
              }
            }
          }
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
    const t = world.tiles[i];
    if (t >= TileType.SAND) land++;
    if (
      world.trees[i] > 0 &&
      (t === TileType.FOREST ||
        t === TileType.ENCHANTED ||
        t === TileType.SWAMP ||
        (t === TileType.DESERT && world.trees[i] === 3))
    ) {
      treeCount++;
    }
  }
  return {
    landPercent: Math.round((land / total) * 100),
    treeCount,
  };
}
