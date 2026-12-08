import { Kingdom, Port, TileType, WorldData } from './types';

// Dynamically-sized typed scratch buffers for zero-GC island labeling & water BFS
let bfsQueue = new Int32Array(200 * 140);
let bfsParent = new Int32Array(200 * 140);
let bfsStamp = new Uint32Array(200 * 140);
let currentStamp = 1;

function ensureNavalBuffers(total: number): void {
  if (bfsQueue.length < total) {
    bfsQueue = new Int32Array(total);
    bfsParent = new Int32Array(total);
    bfsStamp = new Uint32Array(total);
    currentStamp = 1;
  }
}

const CARDINAL_DX = [1, -1, 0, 0];
const CARDINAL_DY = [0, 0, 1, -1];

const DIR8_DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DIR8_DY = [0, 0, 1, -1, 1, -1, 1, -1];

export function isWaterTile(tile: TileType): boolean {
  return tile === TileType.DEEP_WATER || tile === TileType.SHALLOW_WATER;
}

export function isCoastalLandTile(tile: TileType): boolean {
  return (
    tile === TileType.SAND ||
    tile === TileType.SOIL ||
    tile === TileType.GRASS ||
    tile === TileType.FOREST ||
    tile === TileType.ASH ||
    tile === TileType.ROAD ||
    tile === TileType.WHEAT
  );
}

function isLandComponentTile(tile: TileType): boolean {
  return (
    tile !== TileType.DEEP_WATER &&
    tile !== TileType.SHALLOW_WATER &&
    tile !== TileType.LAVA &&
    tile !== TileType.SNOW
  );
}

function isFertileTile(tile: TileType): boolean {
  return tile === TileType.GRASS || tile === TileType.SOIL || tile === TileType.FOREST;
}

/**
 * Labels every connected landmass (island/continent) with an integer ID >= 1.
 * Water / lava / snow tiles receive 0.
 */
export function computeIslandMap(world: WorldData, out: Uint16Array): void {
  const w = world.width;
  const h = world.height;
  const total = w * h;
  ensureNavalBuffers(total);

  out.fill(0);
  const tiles = world.tiles;
  let nextIslandId = 1;

  for (let startIdx = 0; startIdx < total; startIdx++) {
    if (out[startIdx] !== 0) continue;
    if (!isLandComponentTile(tiles[startIdx] as TileType)) continue;

    const islandId = nextIslandId < 65535 ? nextIslandId++ : 65535;
    let head = 0;
    let tail = 0;
    bfsQueue[tail++] = startIdx;
    out[startIdx] = islandId;

    while (head < tail) {
      const idx = bfsQueue[head++];
      const x = idx % w;
      const y = (idx - x) / w;

      if (x > 0) {
        const n = idx - 1;
        if (out[n] === 0 && isLandComponentTile(tiles[n] as TileType)) {
          out[n] = islandId;
          bfsQueue[tail++] = n;
        }
      }
      if (x < w - 1) {
        const n = idx + 1;
        if (out[n] === 0 && isLandComponentTile(tiles[n] as TileType)) {
          out[n] = islandId;
          bfsQueue[tail++] = n;
        }
      }
      if (y > 0) {
        const n = idx - w;
        if (out[n] === 0 && isLandComponentTile(tiles[n] as TileType)) {
          out[n] = islandId;
          bfsQueue[tail++] = n;
        }
      }
      if (y < h - 1) {
        const n = idx + w;
        if (out[n] === 0 && isLandComponentTile(tiles[n] as TileType)) {
          out[n] = islandId;
          bfsQueue[tail++] = n;
        }
      }
    }
  }
}

/**
 * Fast straight-line water check so open-sea voyages skip BFS when clear.
 */
function hasClearWaterLine(
  world: WorldData,
  sx: number,
  sy: number,
  ex: number,
  ey: number
): boolean {
  const w = world.width;
  const h = world.height;
  const dx = ex - sx;
  const dy = ey - sy;
  const steps = Math.max(Math.abs(dx), Math.abs(dy)) * 2;
  if (steps <= 1) return true;
  const tiles = world.tiles;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = Math.floor(sx + dx * t + 0.5);
    const y = Math.floor(sy + dy * t + 0.5);
    if (x < 0 || x >= w || y < 0 || y >= h) return false;
    if (!isWaterTile(tiles[y * w + x] as TileType)) return false;
  }
  return true;
}

/**
 * Finds a strictly water-only path (DEEP_WATER or SHALLOW_WATER) between two water tiles.
 * Returns simplified world-tile waypoints (centered at +0.5), or null if unreachable by sea.
 */
export function findWaterPath(
  world: WorldData,
  sx: number,
  sy: number,
  ex: number,
  ey: number
): Array<{ x: number; y: number }> | null {
  const w = world.width;
  const h = world.height;
  if (sx < 0 || sx >= w || sy < 0 || sy >= h || ex < 0 || ex >= w || ey < 0 || ey >= h) {
    return null;
  }

  const tiles = world.tiles;
  const startIdx = sy * w + sx;
  const goalIdx = ey * w + ex;
  if (!isWaterTile(tiles[startIdx] as TileType) || !isWaterTile(tiles[goalIdx] as TileType)) {
    return null;
  }

  if (startIdx === goalIdx) {
    return [{ x: ex + 0.5, y: ey + 0.5 }];
  }

  if (hasClearWaterLine(world, sx, sy, ex, ey)) {
    return [{ x: ex + 0.5, y: ey + 0.5 }];
  }

  ensureNavalBuffers(w * h);

  currentStamp++;
  if (currentStamp >= 0xfffffff0) {
    bfsStamp.fill(0);
    currentStamp = 1;
  }
  const stamp = currentStamp;

  let head = 0;
  let tail = 0;
  bfsQueue[tail++] = startIdx;
  bfsStamp[startIdx] = stamp;
  bfsParent[startIdx] = -1;

  let found = false;

  while (head < tail) {
    const idx = bfsQueue[head++];
    if (idx === goalIdx) {
      found = true;
      break;
    }

    const x = idx % w;
    const y = (idx - x) / w;

    for (let d = 0; d < 8; d++) {
      const dx = DIR8_DX[d];
      const dy = DIR8_DY[d];
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;

      const nIdx = ny * w + nx;
      if (bfsStamp[nIdx] === stamp) continue;
      if (!isWaterTile(tiles[nIdx] as TileType)) continue;

      // Prevent diagonal corner-cutting across land tips
      if (d >= 4) {
        if (
          !isWaterTile(tiles[y * w + nx] as TileType) ||
          !isWaterTile(tiles[ny * w + x] as TileType)
        ) {
          continue;
        }
      }

      bfsStamp[nIdx] = stamp;
      bfsParent[nIdx] = idx;
      bfsQueue[tail++] = nIdx;
    }
  }

  if (!found) return null;

  // Reconstruct tile chain from goal back to start
  const raw: number[] = [];
  let cur = goalIdx;
  while (cur !== -1 && cur !== startIdx) {
    raw.push(cur);
    cur = bfsParent[cur];
  }
  raw.reverse();

  // Simplify waypoints: keep turns + every 4th tile + final goal
  const waypoints: Array<{ x: number; y: number }> = [];
  let prevDx = 0;
  let prevDy = 0;
  let prevX = sx;
  let prevY = sy;

  for (let i = 0; i < raw.length; i++) {
    const idx = raw[i];
    const x = idx % w;
    const y = (idx - x) / w;
    const dx = x - prevX;
    const dy = y - prevY;
    const isLast = i === raw.length - 1;
    const turned = i > 0 && (dx !== prevDx || dy !== prevDy);

    if (isLast || turned || i % 4 === 3) {
      waypoints.push({ x: x + 0.5, y: y + 0.5 });
    }
    prevDx = dx;
    prevDy = dy;
    prevX = x;
    prevY = y;
  }

  return waypoints;
}

/**
 * Finds a suitable shallow-water coastal tile touching a kingdom's territory to construct a Port.
 */
export function findPortSite(
  world: WorldData,
  kingdom: Kingdom
): { x: number; y: number; landX: number; landY: number } | null {
  const w = world.width;
  const h = world.height;
  const { tiles, territory, ports } = world;
  let best: { x: number; y: number; landX: number; landY: number } | null = null;
  let bestScore = Infinity;

  // Scan the map for shallow water adjacent to kingdom territory
  for (let y = 2; y < h - 2; y++) {
    const row = y * w;
    for (let x = 2; x < w - 2; x++) {
      const idx = row + x;
      if (tiles[idx] !== TileType.SHALLOW_WATER) continue;

      // Require at least 2 adjacent water tiles so the dock opens into navigable sea
      let waterNeighbors = 0;
      let landX = -1;
      let landY = -1;

      for (let d = 0; d < 4; d++) {
        const nx = x + CARDINAL_DX[d];
        const ny = y + CARDINAL_DY[d];
        const nIdx = ny * w + nx;
        const nt = tiles[nIdx] as TileType;
        if (isWaterTile(nt)) {
          waterNeighbors++;
        } else if (territory[nIdx] === kingdom.id && isCoastalLandTile(nt)) {
          landX = nx;
          landY = ny;
        }
      }

      if (landX < 0 || waterNeighbors < 2) continue;

      // Ensure comfortable spacing from existing ports
      let tooClose = false;
      for (let p = 0; p < ports.length; p++) {
        if (Math.hypot(ports[p].x - x, ports[p].y - y) < 8.5) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      // Prefer coastal spots close to kingdom center with mild organic variation
      const dist = Math.hypot(x - kingdom.centerX, y - kingdom.centerY);
      const score = dist + Math.random() * 6;
      if (score < bestScore) {
        bestScore = score;
        best = { x, y, landX, landY };
      }
    }
  }

  return best;
}

export interface NavalMissionPlan {
  waterX: number;
  waterY: number;
  landX: number;
  landY: number;
  waypoints: Array<{ x: number; y: number }>;
  targetKingdomId?: number;
}

/**
 * Discovers an unclaimed fertile island reachable by water from the given Port.
 */
export function findColonizationTarget(
  world: WorldData,
  islandMap: Uint16Array,
  port: Port
): NavalMissionPlan | null {
  const w = world.width;
  const h = world.height;
  const { tiles, territory } = world;
  const homeIsland = islandMap[port.landY * w + port.landX];

  const candidates: Array<{
    waterX: number;
    waterY: number;
    landX: number;
    landY: number;
    dist: number;
  }> = [];

  const stride = w > 300 ? 3 : 2;
  // Strided scan across the world to quickly collect coastal beaches on OTHER islands
  for (let y = 3; y < h - 3; y += stride) {
    const row = y * w;
    for (let x = 3; x < w - 3; x += stride) {
      const idx = row + x;
      if (tiles[idx] !== TileType.SHALLOW_WATER) continue;

      for (let d = 0; d < 4; d++) {
        const lx = x + CARDINAL_DX[d];
        const ly = y + CARDINAL_DY[d];
        const lIdx = ly * w + lx;
        const lt = tiles[lIdx] as TileType;
        if (!isCoastalLandTile(lt)) continue;
        if (territory[lIdx] !== 0) continue;

        const targetIsland = islandMap[lIdx];
        if (targetIsland === 0 || targetIsland === homeIsland) continue;

        // Verify this island coast actually has unclaimed fertile land nearby
        let fertileCount = 0;
        let enemyNear = false;
        for (let oy = -4; oy <= 4 && !enemyNear; oy += 2) {
          const cy = ly + oy;
          if (cy < 1 || cy >= h - 1) continue;
          for (let ox = -4; ox <= 4; ox += 2) {
            const cx = lx + ox;
            if (cx < 1 || cx >= w - 1) continue;
            const cIdx = cy * w + cx;
            if (territory[cIdx] !== 0) {
              enemyNear = true;
              break;
            }
            if (isFertileTile(tiles[cIdx] as TileType)) {
              fertileCount++;
            }
          }
        }

        if (enemyNear || fertileCount < 3) continue;

        const dist = Math.hypot(x - port.x, y - port.y);
        if (dist < 10) continue;

        candidates.push({ waterX: x, waterY: y, landX: lx, landY: ly, dist });
        break;
      }
    }
  }

  if (candidates.length === 0) return null;

  // Sort by distance with a slight shuffle among the closest islands so empires spread out naturally
  candidates.sort((a, b) => a.dist - b.dist);
  const topSlice = candidates.slice(0, Math.min(8, candidates.length));
  for (let i = topSlice.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = topSlice[i];
    topSlice[i] = topSlice[j];
    topSlice[j] = tmp;
  }

  for (let i = 0; i < Math.min(4, topSlice.length); i++) {
    const c = topSlice[i];
    const waypoints = findWaterPath(world, port.x, port.y, c.waterX, c.waterY);
    if (waypoints && waypoints.length > 0) {
      return {
        waterX: c.waterX,
        waterY: c.waterY,
        landX: c.landX,
        landY: c.landY,
        waypoints,
      };
    }
  }

  return null;
}

/**
 * Finds a coastal landing beach on an enemy kingdom's island reachable by sea for a naval invasion.
 */
export function findNavalInvasionTarget(
  world: WorldData,
  islandMap: Uint16Array,
  port: Port,
  kingdom: Kingdom
): NavalMissionPlan | null {
  if (kingdom.enemies.length === 0) return null;

  const w = world.width;
  const h = world.height;
  const { tiles, territory, houses } = world;
  const homeIsland = islandMap[port.landY * w + port.landX];

  // Gather enemy anchor points (houses first, then enemy kingdom centers)
  const enemyTargets: Array<{ enemyId: number; tx: number; ty: number; diffIsland: boolean }> = [];

  for (let i = 0; i < houses.length; i++) {
    const hs = houses[i];
    if (!kingdom.enemies.includes(hs.kingdomId)) continue;
    const hIsland = islandMap[hs.y * w + hs.x];
    const diffIsland = hIsland !== 0 && hIsland !== homeIsland;
    enemyTargets.push({ enemyId: hs.kingdomId, tx: hs.x, ty: hs.y, diffIsland });
  }

  for (let i = 0; i < world.kingdoms.length; i++) {
    const ek = world.kingdoms[i];
    if (!kingdom.enemies.includes(ek.id)) continue;
    const cx = Math.max(1, Math.min(w - 2, Math.round(ek.centerX)));
    const cy = Math.max(1, Math.min(h - 2, Math.round(ek.centerY)));
    const eIsland = islandMap[cy * w + cx];
    const diffIsland = eIsland !== 0 && eIsland !== homeIsland;
    enemyTargets.push({ enemyId: ek.id, tx: cx, ty: cy, diffIsland });
  }

  if (enemyTargets.length === 0) return null;

  // Strictly prioritize enemies on OTHER islands; allow distant coastal raids (>30 tiles) as fallback
  const offIsland = enemyTargets.filter((t) => t.diffIsland);
  const pool =
    offIsland.length > 0
      ? offIsland
      : enemyTargets.filter((t) => Math.hypot(t.tx - port.x, t.ty - port.y) > 30);

  if (pool.length === 0) return null;

  // Pick a random target from the pool (up to 3 attempts) and find a nearby landing shore
  for (let attempt = 0; attempt < 3; attempt++) {
    const pick = pool[Math.floor(Math.random() * pool.length)];
    const targetIsland = islandMap[pick.ty * w + pick.tx];

    let bestCoast: { waterX: number; waterY: number; landX: number; landY: number; d: number } | null =
      null;

    const searchR = 16;
    const minX = Math.max(2, pick.tx - searchR);
    const maxX = Math.min(w - 3, pick.tx + searchR);
    const minY = Math.max(2, pick.ty - searchR);
    const maxY = Math.min(h - 3, pick.ty + searchR);

    for (let y = minY; y <= maxY; y++) {
      const row = y * w;
      for (let x = minX; x <= maxX; x++) {
        const idx = row + x;
        if (tiles[idx] !== TileType.SHALLOW_WATER) continue;

        for (let d = 0; d < 4; d++) {
          const lx = x + CARDINAL_DX[d];
          const ly = y + CARDINAL_DY[d];
          const lIdx = ly * w + lx;
          if (!isCoastalLandTile(tiles[lIdx] as TileType)) continue;
          if (targetIsland > 0 && islandMap[lIdx] !== targetIsland) continue;

          const isEnemyTerr = territory[lIdx] === pick.enemyId;
          const distToTarget = Math.hypot(lx - pick.tx, ly - pick.ty) - (isEnemyTerr ? 3 : 0);
          if (!bestCoast || distToTarget < bestCoast.d) {
            bestCoast = { waterX: x, waterY: y, landX: lx, landY: ly, d: distToTarget };
          }
        }
      }
    }

    if (bestCoast) {
      const waypoints = findWaterPath(world, port.x, port.y, bestCoast.waterX, bestCoast.waterY);
      if (waypoints && waypoints.length > 0) {
        return {
          waterX: bestCoast.waterX,
          waterY: bestCoast.waterY,
          landX: bestCoast.landX,
          landY: bestCoast.landY,
          waypoints,
          targetKingdomId: pick.enemyId,
        };
      }
    }
  }

  return null;
}

/**
 * Finds the nearest water tile within radius 2 if terrain changed beneath a boat.
 */
export function findNearestWaterTile(
  world: WorldData,
  cx: number,
  cy: number
): { x: number; y: number } | null {
  const w = world.width;
  const h = world.height;
  const tiles = world.tiles;
  for (let r = 1; r <= 2; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 1 || nx >= w - 1 || ny < 1 || ny >= h - 1) continue;
        if (isWaterTile(tiles[ny * w + nx] as TileType)) {
          return { x: nx, y: ny };
        }
      }
    }
  }
  return null;
}
