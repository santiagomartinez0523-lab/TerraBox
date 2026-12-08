import {
  computeIslandMap,
  findColonizationTarget,
  findNavalInvasionTarget,
  findNearestWaterTile,
  findPortSite,
  findWaterPath,
  isCoastalLandTile,
  isWaterTile,
} from './navalSim';
import { soundEngine } from './sound';
import {
  Boat,
  House,
  InspectionData,
  Kingdom,
  Port,
  RaceId,
  TileType,
  WORLD_H,
  WORLD_W,
  WorldData,
  WorldEntity,
} from './types';

export interface CivCallbacks {
  onTileModified: (minX: number, minY: number, maxX: number, maxY: number) => void;
  onTerritoryDirty: () => void;
  onCombatSparks: (x: number, y: number, colorA: string, colorB: string) => void;
  onWoodChips: (x: number, y: number) => void;
  onBuildDust: (x: number, y: number, color: string) => void;
  onWaterSplash: (x: number, y: number, count?: number) => void;
  onDiplomacyWave: (x: number, y: number, color: string, maxR: number) => void;
  onBannerEvent: (text: string, accent: string) => void;
}

const KINGDOM_PALETTE: Array<{ hex: string; rgb: [number, number, number] }> = [
  { hex: '#3b82f6', rgb: [59, 130, 246] }, // Royal Blue
  { hex: '#ef4444', rgb: [239, 68, 68] }, // Crimson
  { hex: '#10b981', rgb: [16, 185, 129] }, // Emerald
  { hex: '#f59e0b', rgb: [245, 158, 11] }, // Sun Gold
  { hex: '#a855f7', rgb: [168, 85, 247] }, // Imperial Violet
  { hex: '#ec4899', rgb: [236, 72, 153] }, // Rose
  { hex: '#14b8a6', rgb: [20, 184, 166] }, // Jade Teal
  { hex: '#f97316', rgb: [249, 115, 22] }, // Flame Amber
  { hex: '#84cc16', rgb: [132, 204, 22] }, // Moss Lime
  { hex: '#38bdf8', rgb: [56, 189, 248] }, // Sky Azure
  { hex: '#d946ef', rgb: [217, 70, 239] }, // Magenta
  { hex: '#6366f1', rgb: [99, 102, 241] }, // Indigo
];

const KINGDOM_PREFIX: Record<RaceId, string[]> = {
  human: ['Valen', 'Aethel', 'Sol', 'Elder', 'Cor', 'Mar', 'Ald', 'Nord', 'Vyr', 'Cal'],
  orc: ['Krag', 'Gor', 'Zul', 'Mok', 'Drek', 'Uruk', 'Thok', 'Brak', 'Grom', 'Skar'],
  elf: ['Syl', 'Loth', 'Ael', 'Mir', 'Elen', 'Thal', 'Vael', 'Fae', 'Cael', 'Lyra'],
};

const KINGDOM_SUFFIX: Record<RaceId, string[]> = {
  human: ['oria', 'gard', 'ia', 'heim', 'mar', 'land', 'hold', 'crest', 'vale', 'reach'],
  orc: ["'Thul", 'rak', 'maw', 'gor', 'grim', 'fang', 'ash', 'kosh', 'gath', 'skull'],
  elf: ['varis', 'alor', 'indra', 'wood', 'dell', 'wyn', 'thas', 'sari', 'veil', 'glade'],
};

const UNIT_NAMES: Record<RaceId, string[]> = {
  human: ['Alaric', 'Elena', 'Rowan', 'Lyra', 'Gideon', 'Clara', 'Bram', 'Mira', 'Cedric', 'Nora', 'Toren', 'Vera'],
  orc: ['Grom', 'Ugra', 'Korg', 'Zara', 'Thokk', 'Morg', 'Ruk', 'Vex', 'Drak', 'Brug', 'Skag', 'Nok'],
  elf: ['Aelar', 'Sylva', 'Faelan', 'Lirael', 'Theron', 'Elowen', 'Caelum', 'Nia', 'Vaelen', 'Aira', 'Orin', 'Sera'],
};

const RACE_STATS: Record<
  RaceId,
  { hp: number; damage: number; speed: number; soldierRatio: number; woodCost: number }
> = {
  human: { hp: 100, damage: 14, speed: 5.8, soldierRatio: 0.45, woodCost: 18 },
  orc: { hp: 145, damage: 23, speed: 5.1, soldierRatio: 0.58, woodCost: 16 },
  elf: { hp: 92, damage: 16, speed: 7.5, soldierRatio: 0.42, woodCost: 16 },
};

const MAX_WORLD_UNITS = 320;
const MAX_HOUSES_PER_KINGDOM = 22;
const MAX_PORTS_PER_KINGDOM = 2;
const PORT_WOOD_COST = 18;
const BOAT_WOOD_COST = 14;
const BOAT_SPEED = 9.4;

export function isHabitableLand(tile: TileType): boolean {
  return (
    tile === TileType.GRASS ||
    tile === TileType.SOIL ||
    tile === TileType.FOREST ||
    tile === TileType.SAND ||
    tile === TileType.ASH
  );
}

export function isFertileFoundingLand(tile: TileType): boolean {
  return tile === TileType.GRASS || tile === TileType.SOIL || tile === TileType.FOREST;
}

export function isWalkable(tile: TileType, allowShallowWade = false): boolean {
  if (tile === TileType.DEEP_WATER || tile === TileType.LAVA || tile === TileType.SNOW) {
    return false;
  }
  if (tile === TileType.SHALLOW_WATER) return allowShallowWade;
  return true;
}

export class CivSimulation {
  private nextKingdomId = 1;
  private nextEntityId = 1;
  private nextHouseId = 1;
  private nextPortId = 1;
  private nextBoatId = 1;
  private diplomacyAccum = 0;
  private houseAccum = 0;
  private portAccum = 0;
  private islandRefreshAccum = 0;
  private islandMap = new Uint16Array(WORLD_W * WORLD_H);
  private islandDirty = true;

  public reset(): void {
    this.nextKingdomId = 1;
    this.nextEntityId = 1;
    this.nextHouseId = 1;
    this.nextPortId = 1;
    this.nextBoatId = 1;
    this.diplomacyAccum = 0;
    this.houseAccum = 0;
    this.portAccum = 0;
    this.islandRefreshAccum = 0;
    this.islandDirty = true;
  }

  public markIslandsDirty(): void {
    this.islandDirty = true;
  }

  public syncIdsFromWorld(world: WorldData): void {
    let maxK = 0;
    let maxH = 0;
    let maxE = 0;
    let maxP = 0;
    let maxB = 0;
    for (const k of world.kingdoms) if (k.id > maxK) maxK = k.id;
    for (const h of world.houses) if (h.id > maxH) maxH = h.id;
    for (const e of world.entities) if (e.id > maxE) maxE = e.id;
    for (const p of world.ports) if (p.id > maxP) maxP = p.id;
    for (const b of world.boats) {
      if (b.id > maxB) maxB = b.id;
      for (const pass of b.passengers) {
        if (pass.id > maxE) maxE = pass.id;
      }
    }
    this.nextKingdomId = maxK + 1;
    this.nextHouseId = maxH + 1;
    this.nextEntityId = maxE + 1;
    this.nextPortId = maxP + 1;
    this.nextBoatId = maxB + 1;
    this.islandDirty = true;
  }

  private pickKingdomName(world: WorldData, race: RaceId): string {
    const pre = KINGDOM_PREFIX[race];
    const suf = KINGDOM_SUFFIX[race];
    for (let attempt = 0; attempt < 20; attempt++) {
      const candidate =
        pre[Math.floor(Math.random() * pre.length)] +
        suf[Math.floor(Math.random() * suf.length)];
      if (!world.kingdoms.some((k) => k.name === candidate)) {
        return candidate;
      }
    }
    return `${pre[0]}${suf[0]} ${this.nextKingdomId}`;
  }

  private pickUnitName(race: RaceId): string {
    const list = UNIT_NAMES[race];
    return list[Math.floor(Math.random() * list.length)];
  }

  private pickKingdomColor(world: WorldData): { hex: string; rgb: [number, number, number] } {
    const used = new Set(world.kingdoms.map((k) => k.color));
    const available = KINGDOM_PALETTE.filter((c) => !used.has(c.hex));
    const pool = available.length > 0 ? available : KINGDOM_PALETTE;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  public getKingdom(world: WorldData, id: number): Kingdom | undefined {
    for (let i = 0; i < world.kingdoms.length; i++) {
      if (world.kingdoms[i].id === id) return world.kingdoms[i];
    }
    return undefined;
  }

  public spawnUnitsAt(
    world: WorldData,
    race: RaceId,
    cx: number,
    cy: number,
    count: number,
    spreadRadius: number,
    currentYear: number,
    cb: CivCallbacks
  ): number {
    let spawned = 0;
    const pitch = race === 'human' ? 500 : race === 'orc' ? 320 : 640;

    for (let i = 0; i < count; i++) {
      if (world.entities.length >= MAX_WORLD_UNITS) break;

      let sx = cx;
      let sy = cy;
      if (i > 0 && spreadRadius > 0) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * Math.min(spreadRadius, 5.5);
        sx = Math.max(1, Math.min(WORLD_W - 2, Math.round(cx + Math.cos(a) * r)));
        sy = Math.max(1, Math.min(WORLD_H - 2, Math.round(cy + Math.sin(a) * r)));
      }

      const idx = sy * WORLD_W + sx;
      const tile = world.tiles[idx] as TileType;
      if (!isHabitableLand(tile)) continue;

      // Determine kingdom: join nearby friendly same-race kingdom, or found a new one!
      let kingdom = this.findNearestFriendlyKingdom(world, race, sx, sy, 16);

      if (!kingdom) {
        const existingOwner = world.territory[idx];
        const nearForeign = this.findNearestAnyKingdom(world, sx, sy, 13);

        if (
          existingOwner === 0 &&
          !nearForeign &&
          world.kingdoms.length < 24 &&
          (isFertileFoundingLand(tile) || this.hasNearbyFertileTile(world, sx, sy))
        ) {
          kingdom = this.foundKingdom(world, race, sx, sy, currentYear, cb);
        } else if (existingOwner > 0) {
          const ownerK = this.getKingdom(world, existingOwner);
          if (ownerK && ownerK.race === race) {
            kingdom = ownerK;
          } else {
            // Dropped different race right next to rival: allow founding if space exists
            kingdom = this.foundKingdom(world, race, sx, sy, currentYear, cb);
          }
        } else {
          // Far from fertile soil or near foreign border: still found a frontier settlement
          kingdom = this.foundKingdom(world, race, sx, sy, currentYear, cb);
        }
      }

      if (!kingdom) continue;

      this.createUnit(world, kingdom, sx + 0.5, sy + 0.5, currentYear);
      spawned++;
    }

    if (spawned > 0) {
      this.recomputeKingdomMetrics(world);
      soundEngine.playSpawnUnit(pitch);
    }
    return spawned;
  }

  private hasNearbyFertileTile(world: WorldData, cx: number, cy: number): boolean {
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || x >= WORLD_W || y < 0 || y >= WORLD_H) continue;
        if (isFertileFoundingLand(world.tiles[y * WORLD_W + x] as TileType)) return true;
      }
    }
    return false;
  }

  private findNearestFriendlyKingdom(
    world: WorldData,
    race: RaceId,
    x: number,
    y: number,
    maxDist: number
  ): Kingdom | undefined {
    let best: Kingdom | undefined;
    let bestDist = maxDist;
    const tileOwner = world.territory[y * WORLD_W + x];
    if (tileOwner > 0) {
      const k = this.getKingdom(world, tileOwner);
      if (k && k.race === race) return k;
    }
    for (let i = 0; i < world.kingdoms.length; i++) {
      const k = world.kingdoms[i];
      if (k.race !== race) continue;
      const d = Math.hypot(k.capitalX - x, k.capitalY - y);
      if (d < bestDist) {
        bestDist = d;
        best = k;
      }
    }
    return best;
  }

  private findNearestAnyKingdom(
    world: WorldData,
    x: number,
    y: number,
    maxDist: number
  ): Kingdom | undefined {
    for (let i = 0; i < world.kingdoms.length; i++) {
      const k = world.kingdoms[i];
      if (Math.hypot(k.capitalX - x, k.capitalY - y) < maxDist) {
        return k;
      }
    }
    return undefined;
  }

  private foundKingdom(
    world: WorldData,
    race: RaceId,
    cx: number,
    cy: number,
    currentYear: number,
    cb: CivCallbacks
  ): Kingdom | undefined {
    // Allocate free ID in 1..250
    let id = this.nextKingdomId++;
    if (id > 250) {
      const used = new Set(world.kingdoms.map((k) => k.id));
      id = 0;
      for (let cand = 1; cand <= 250; cand++) {
        if (!used.has(cand)) {
          id = cand;
          break;
        }
      }
      if (id === 0) return undefined;
    }

    const col = this.pickKingdomColor(world);
    const kingdom: Kingdom = {
      id,
      name: this.pickKingdomName(world, race),
      race,
      color: col.hex,
      rgb: col.rgb,
      capitalX: cx,
      capitalY: cy,
      centerX: cx,
      centerY: cy,
      foundedYear: Math.floor(currentYear),
      wood: 12,
      population: 0,
      soldiers: 0,
      houseCount: 0,
      portCount: 0,
      boatCount: 0,
      hasBuiltPort: false,
      territoryCount: 0,
      enemies: [],
      warCooldown: 8,
    };

    world.kingdoms.push(kingdom);

    // Claim initial circular territory
    this.claimTerritory(world, kingdom.id, cx, cy, 7.2, false, cb);

    // Build starter Town Hall (level 2)
    this.placeHouse(world, kingdom, cx, cy, 2, cb);

    soundEngine.playKingdomFounded();
    cb.onDiplomacyWave(cx + 0.5, cy + 0.5, kingdom.color, 9.5);
    cb.onBannerEvent(`Se fundó el Reino de ${kingdom.name}`, kingdom.color);
    return kingdom;
  }

  private claimTerritory(
    world: WorldData,
    kingdomId: number,
    cx: number,
    cy: number,
    radius: number,
    overwriteEnemy: boolean,
    cb: CivCallbacks
  ): void {
    const rCeil = Math.ceil(radius);
    const minX = Math.max(0, cx - rCeil);
    const maxX = Math.min(WORLD_W - 1, cx + rCeil);
    const minY = Math.max(0, cy - rCeil);
    const maxY = Math.min(WORLD_H - 1, cy + rCeil);
    const rSq = radius * radius;
    let changed = false;

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      const row = y * WORLD_W;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        if (dx * dx + dy * dy > rSq) continue;
        const idx = row + x;
        const tile = world.tiles[idx] as TileType;
        if (tile === TileType.DEEP_WATER || tile === TileType.SHALLOW_WATER || tile === TileType.LAVA) {
          continue;
        }
        const cur = world.territory[idx];
        if (cur === 0 || (overwriteEnemy && cur !== kingdomId)) {
          world.territory[idx] = kingdomId;
          changed = true;
        }
      }
    }

    if (changed) {
      cb.onTerritoryDirty();
    }
  }

  private placeHouse(
    world: WorldData,
    kingdom: Kingdom,
    tx: number,
    ty: number,
    level: 1 | 2,
    cb: CivCallbacks
  ): House {
    const idx = ty * WORLD_W + tx;
    // Clear tree on the building site (except elves keep lush floor)
    if (world.tiles[idx] === TileType.FOREST && world.trees[idx] > 0) {
      world.trees[idx] = 0;
      cb.onTileModified(tx, ty, tx, ty);
    }

    const maxHp = level === 2 ? 220 : 120;
    const house: House = {
      id: this.nextHouseId++,
      kingdomId: kingdom.id,
      race: kingdom.race,
      x: tx,
      y: ty,
      level,
      hp: maxHp,
      maxHp,
      birthTimer: 4 + Math.random() * 4,
    };
    world.houses.push(house);
    this.claimTerritory(world, kingdom.id, tx, ty, level === 2 ? 7.4 : 6.2, false, cb);
    cb.onBuildDust(tx + 0.5, ty + 0.5, kingdom.color);
    return house;
  }

  private createUnit(
    world: WorldData,
    kingdom: Kingdom,
    wx: number,
    wy: number,
    currentYear: number
  ): WorldEntity {
    const stats = RACE_STATS[kingdom.race];
    const isSoldier =
      kingdom.population >= 3 && Math.random() < stats.soldierRatio;
    const hpBoost = isSoldier ? 1.25 : 1.0;
    const dmgBoost = isSoldier ? 1.35 : 0.85;
    const maxHp = Math.round(stats.hp * hpBoost);

    const unit: WorldEntity = {
      id: this.nextEntityId++,
      name: this.pickUnitName(kingdom.race),
      kingdomId: kingdom.id,
      race: kingdom.race,
      role: isSoldier ? 'soldier' : 'villager',
      x: wx,
      y: wy,
      vx: 0,
      vy: 0,
      hp: maxHp,
      maxHp,
      damage: Math.round(stats.damage * dmgBoost),
      speed: stats.speed * (0.9 + Math.random() * 0.2),
      birthYear: Math.floor(currentYear),
      activity: 'wander',
      targetX: wx,
      targetY: wy,
      aiTimer: Math.random() * 0.6,
      walkPhase: Math.random() * Math.PI * 2,
      facing: Math.random() > 0.5 ? 1 : -1,
      attackCooldown: 0,
      hitFlash: 0,
    };

    world.entities.push(unit);
    kingdom.population++;
    if (isSoldier) kingdom.soldiers++;
    return unit;
  }

  // ---- Divine Diplomacy Powers ----

  public declareWar(world: WorldData, a: Kingdom, b: Kingdom, cb: CivCallbacks): boolean {
    if (a.id === b.id) return false;
    if (a.enemies.includes(b.id)) return false;
    a.enemies.push(b.id);
    if (!b.enemies.includes(a.id)) b.enemies.push(a.id);

    soundEngine.playWarHorn();
    cb.onDiplomacyWave(a.centerX + 0.5, a.centerY + 0.5, '#ef4444', 12);
    cb.onDiplomacyWave(b.centerX + 0.5, b.centerY + 0.5, '#ef4444', 12);
    cb.onBannerEvent(`¡Guerra entre ${a.name} y ${b.name}!`, '#ef4444');
    return true;
  }

  public provokeWarAt(world: WorldData, tx: number, ty: number, cb: CivCallbacks): boolean {
    if (world.kingdoms.length < 2) {
      cb.onBannerEvent('Necesitas al menos 2 reinos para iniciar una guerra', '#f59e0b');
      return false;
    }

    let source = this.findKingdomAtOrNear(world, tx, ty, 18);
    if (!source) {
      source = world.kingdoms[0];
    }

    // Pick closest non-enemy rival kingdom
    let target: Kingdom | undefined;
    let bestDist = Infinity;
    for (let i = 0; i < world.kingdoms.length; i++) {
      const k = world.kingdoms[i];
      if (k.id === source.id || source.enemies.includes(k.id)) continue;
      const d = Math.hypot(k.centerX - source.centerX, k.centerY - source.centerY);
      if (d < bestDist) {
        bestDist = d;
        target = k;
      }
    }

    if (!target) {
      cb.onBannerEvent(`${source.name} ya está en guerra con todos los reinos`, '#ef4444');
      return false;
    }

    return this.declareWar(world, source, target, cb);
  }

  public makePeaceAt(world: WorldData, tx: number, ty: number, cb: CivCallbacks): boolean {
    const clicked = this.findKingdomAtOrNear(world, tx, ty, 14);
    let peacemade = false;

    if (clicked && clicked.enemies.length > 0) {
      for (const enemyId of clicked.enemies) {
        const enemy = this.getKingdom(world, enemyId);
        if (enemy) {
          enemy.enemies = enemy.enemies.filter((id) => id !== clicked.id);
        }
      }
      clicked.enemies = [];
      clicked.warCooldown = 14;
      peacemade = true;
      cb.onDiplomacyWave(clicked.centerX + 0.5, clicked.centerY + 0.5, '#f8d264', 13);
      cb.onBannerEvent(`${clicked.name} firmó la paz`, '#f8d264');
    } else {
      // Global peace across all warring kingdoms
      for (const k of world.kingdoms) {
        if (k.enemies.length > 0) {
          k.enemies = [];
          k.warCooldown = 14;
          peacemade = true;
        }
      }
      if (peacemade) {
        cb.onDiplomacyWave(tx + 0.5, ty + 0.5, '#f8d264', 16);
        cb.onBannerEvent('Paz declarada en todo el mundo', '#f8d264');
      } else {
        cb.onBannerEvent('Todos los reinos ya están en paz', '#94a3b8');
      }
    }

    if (peacemade) {
      soundEngine.playPeaceChime();
    }
    return peacemade;
  }

  private findKingdomAtOrNear(
    world: WorldData,
    tx: number,
    ty: number,
    maxDist: number
  ): Kingdom | undefined {
    const tid = world.territory[ty * WORLD_W + tx];
    if (tid > 0) {
      const k = this.getKingdom(world, tid);
      if (k) return k;
    }
    let best: Kingdom | undefined;
    let bestD = maxDist;
    for (let i = 0; i < world.kingdoms.length; i++) {
      const k = world.kingdoms[i];
      const d = Math.hypot(k.centerX - tx, k.centerY - ty);
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    return best;
  }

  // ---- Inspector Query ----

  public inspectAt(world: WorldData, wx: number, wy: number, currentYear: number): InspectionData | null {
    // 1. Check nearest unit within 3.2 tiles first
    let bestUnit: WorldEntity | undefined;
    let bestDist = 3.2;
    for (let i = 0; i < world.entities.length; i++) {
      const u = world.entities[i];
      const d = Math.hypot(u.x - wx, u.y - wy);
      if (d < bestDist) {
        bestDist = d;
        bestUnit = u;
      }
    }

    if (bestUnit) {
      return this.buildUnitInspection(world, bestUnit, currentYear);
    }

    // 2. Otherwise inspect kingdom territory under cursor
    const tx = Math.floor(wx);
    const ty = Math.floor(wy);
    if (tx >= 0 && tx < WORLD_W && ty >= 0 && ty < WORLD_H) {
      const tid = world.territory[ty * WORLD_W + tx];
      if (tid > 0) {
        const k = this.getKingdom(world, tid);
        if (k) return this.buildKingdomInspection(world, k, currentYear);
      }
    }

    // 3. Fallback: near a kingdom center/house
    const nearK = this.findKingdomAtOrNear(world, Math.floor(wx), Math.floor(wy), 8);
    if (nearK) return this.buildKingdomInspection(world, nearK, currentYear);

    return null;
  }

  public refreshInspection(
    world: WorldData,
    target: { kind: 'unit' | 'kingdom'; id: number } | null,
    currentYear: number
  ): InspectionData | null {
    if (!target) return null;
    if (target.kind === 'unit') {
      const u = world.entities.find((e) => e.id === target.id);
      if (u) return this.buildUnitInspection(world, u, currentYear);
      return null;
    }
    const k = this.getKingdom(world, target.id);
    if (k) return this.buildKingdomInspection(world, k, currentYear);
    return null;
  }

  private buildUnitInspection(
    world: WorldData,
    u: WorldEntity,
    currentYear: number
  ): InspectionData {
    const k = this.getKingdom(world, u.kingdomId);
    const enemyNames = k
      ? k.enemies
          .map((eid) => this.getKingdom(world, eid)?.name)
          .filter((n): n is string => Boolean(n))
      : [];

    return {
      kind: 'unit',
      id: u.id,
      name: u.name,
      race: u.race,
      ageYears: Math.max(0, Math.floor(currentYear) - u.birthYear),
      hp: Math.max(0, Math.round(u.hp)),
      maxHp: u.maxHp,
      role: u.role,
      activity: u.activity,
      kingdomId: u.kingdomId,
      kingdomName: k?.name ?? 'Nómada',
      kingdomColor: k?.color ?? '#94a3b8',
      population: k?.population ?? 1,
      soldiers: k?.soldiers ?? (u.role === 'soldier' ? 1 : 0),
      houses: k?.houseCount ?? 0,
      ports: k?.portCount ?? 0,
      boats: k?.boatCount ?? 0,
      wood: Math.floor(k?.wood ?? 0),
      enemyNames,
    };
  }

  private buildKingdomInspection(
    world: WorldData,
    k: Kingdom,
    currentYear: number
  ): InspectionData {
    let totalHp = 0;
    let totalMaxHp = 0;
    let counted = 0;
    for (let i = 0; i < world.entities.length; i++) {
      const u = world.entities[i];
      if (u.kingdomId === k.id) {
        totalHp += u.hp;
        totalMaxHp += u.maxHp;
        counted++;
      }
    }
    for (let i = 0; i < world.boats.length; i++) {
      const b = world.boats[i];
      if (b.kingdomId !== k.id) continue;
      for (let j = 0; j < b.passengers.length; j++) {
        totalHp += b.passengers[j].hp;
        totalMaxHp += b.passengers[j].maxHp;
        counted++;
      }
    }
    const avgHp = counted > 0 ? Math.round(totalHp / counted) : 0;
    const avgMaxHp = counted > 0 ? Math.round(totalMaxHp / counted) : 100;
    const enemyNames = k.enemies
      .map((eid) => this.getKingdom(world, eid)?.name)
      .filter((n): n is string => Boolean(n));

    return {
      kind: 'kingdom',
      id: k.id,
      name: k.name,
      race: k.race,
      ageYears: Math.max(0, Math.floor(currentYear) - k.foundedYear),
      hp: avgHp,
      maxHp: avgMaxHp,
      kingdomId: k.id,
      kingdomName: k.name,
      kingdomColor: k.color,
      population: k.population,
      soldiers: k.soldiers,
      houses: k.houseCount,
      ports: k.portCount,
      boats: k.boatCount,
      wood: Math.floor(k.wood),
      enemyNames,
    };
  }

  // ---- Main Per-Frame Simulation Update ----

  public update(world: WorldData, dt: number, simSpeed: number, currentYear: number, cb: CivCallbacks): void {
    if (
      world.kingdoms.length === 0 &&
      world.entities.length === 0 &&
      world.houses.length === 0 &&
      world.ports.length === 0 &&
      world.boats.length === 0
    ) {
      return;
    }

    const effDt = dt * (simSpeed === 0 ? 0 : simSpeed === 1 ? 1 : simSpeed === 2 ? 1.85 : 3.2);

    // Always decay hit flash & knockback slightly
    for (let i = 0; i < world.entities.length; i++) {
      const u = world.entities[i];
      if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt * 6);
      if (Math.abs(u.vx) > 0.05 || Math.abs(u.vy) > 0.05) {
        const nx = Math.max(1, Math.min(WORLD_W - 2, u.x + u.vx * dt));
        const ny = Math.max(1, Math.min(WORLD_H - 2, u.y + u.vy * dt));
        u.x = nx;
        u.y = ny;
        const damp = Math.exp(-8 * dt);
        u.vx *= damp;
        u.vy *= damp;
      }
    }

    // Always gently bob moored/sailing boats even when paused for living water feel
    for (let i = 0; i < world.boats.length; i++) {
      world.boats[i].bobPhase += dt * (world.boats[i].mission === 'sailing' ? 5.2 : 3.0);
    }

    if (effDt <= 0) return;

    this.islandRefreshAccum += effDt;
    if (this.islandDirty || this.islandRefreshAccum >= 3.5) {
      this.islandDirty = false;
      this.islandRefreshAccum = 0;
      computeIslandMap(world, this.islandMap);
    }

    this.updateUnits(world, effDt, currentYear, cb);
    this.updateBoats(world, effDt, cb);

    this.houseAccum += effDt;
    if (this.houseAccum >= 0.45) {
      const step = this.houseAccum;
      this.houseAccum = 0;
      this.updateHousesAndGrowth(world, step, currentYear, cb);
      this.recomputeKingdomMetrics(world);
    }

    this.portAccum += effDt;
    if (this.portAccum >= 1.15) {
      const step = this.portAccum;
      this.portAccum = 0;
      this.updatePorts(world, step, cb);
      this.recomputeKingdomMetrics(world);
    }

    this.diplomacyAccum += effDt;
    if (this.diplomacyAccum >= 1.5) {
      const step = this.diplomacyAccum;
      this.diplomacyAccum = 0;
      this.updateDiplomacyAndConquests(world, step, cb);
    }
  }

  private updateUnits(world: WorldData, dt: number, currentYear: number, cb: CivCallbacks): void {
    const entities = world.entities;
    const { tiles, trees, fire } = world;

    for (let i = entities.length - 1; i >= 0; i--) {
      const u = entities[i];
      if (u.hp <= 0) {
        entities.splice(i, 1);
        continue;
      }

      const tx = Math.max(0, Math.min(WORLD_W - 1, Math.floor(u.x)));
      const ty = Math.max(0, Math.min(WORLD_H - 1, Math.floor(u.y)));
      const idx = ty * WORLD_W + tx;
      const tile = tiles[idx] as TileType;

      // Environmental hazard damage (lava, fire, drowning in deep water)
      if (tile === TileType.LAVA) {
        u.hp -= 55 * dt;
        u.hitFlash = 0.4;
      } else if (fire[idx] > 0) {
        u.hp -= 24 * dt;
        u.hitFlash = 0.3;
      } else if (tile === TileType.DEEP_WATER) {
        u.hp -= 18 * dt;
      }

      if (u.hp <= 0) {
        entities.splice(i, 1);
        continue;
      }

      const kingdom = this.getKingdom(world, u.kingdomId);
      if (!kingdom) {
        entities.splice(i, 1);
        continue;
      }

      if (u.attackCooldown > 0) u.attackCooldown -= dt;
      u.aiTimer -= dt;

      // Check for nearby enemies if kingdom is at war!
      let engagedEnemy: WorldEntity | null = null;
      if (kingdom.enemies.length > 0) {
        const searchR = u.role === 'soldier' ? 16 : 6.5;
        let bestD = searchR;
        for (let j = 0; j < entities.length; j++) {
          const other = entities[j];
          if (other.kingdomId === u.kingdomId) continue;
          if (!kingdom.enemies.includes(other.kingdomId)) continue;
          const d = Math.hypot(other.x - u.x, other.y - u.y);
          if (d < bestD) {
            bestD = d;
            engagedEnemy = other;
          }
        }
      }

      if (engagedEnemy) {
        u.activity = 'fight';
        const dx = engagedEnemy.x - u.x;
        const dy = engagedEnemy.y - u.y;
        const dist = Math.hypot(dx, dy);
        if (dx !== 0) u.facing = dx > 0 ? 1 : -1;

        if (dist <= 1.85) {
          // Melee strike!
          if (u.attackCooldown <= 0) {
            u.attackCooldown = u.race === 'elf' ? 0.55 : u.race === 'orc' ? 0.78 : 0.65;
            engagedEnemy.hp -= u.damage;
            engagedEnemy.hitFlash = 1;
            const push = dist > 0.01 ? 5.5 / dist : 3;
            engagedEnemy.vx += dx * push;
            engagedEnemy.vy += dy * push;

            const ek = this.getKingdom(world, engagedEnemy.kingdomId);
            cb.onCombatSparks(
              (u.x + engagedEnemy.x) * 0.5,
              (u.y + engagedEnemy.y) * 0.5,
              kingdom.color,
              ek?.color ?? '#ffffff'
            );
            soundEngine.playSwordClash();
          }
        } else {
          // Charge enemy
          this.moveUnitToward(world, u, engagedEnemy.x, engagedEnemy.y, dt, true);
        }
        continue;
      }

      // Defend against hostile monsters (Zombies, Wolves, and Dragons)!
      if (world.creatures.length > 0) {
        let monsterTarget: { idx: number; dist: number } | null = null;
        const maxRange = u.role === 'soldier' ? 19 : 6.5;

        for (let m = 0; m < world.creatures.length; m++) {
          const cr = world.creatures[m];
          if (cr.hp <= 0 || cr.kind === 'sheep') continue;
          if (cr.kind === 'dragon' && u.role !== 'soldier') continue;
          const limit =
            cr.kind === 'wolf' ? (u.role === 'soldier' ? 13 : 6) : maxRange;
          const d = Math.hypot(cr.x - u.x, cr.y - u.y);
          if (d < limit && (!monsterTarget || d < monsterTarget.dist)) {
            monsterTarget = { idx: m, dist: d };
          }
        }

        if (monsterTarget) {
          const cr = world.creatures[monsterTarget.idx];
          u.activity = 'fight';
          const dx = cr.x - u.x;
          const dy = cr.y - u.y;
          const dist = monsterTarget.dist;
          if (dx !== 0) u.facing = dx > 0 ? 1 : -1;

          const strikeRange = cr.kind === 'dragon' ? 7.5 : 1.9;
          if (dist <= strikeRange) {
            if (u.attackCooldown <= 0) {
              u.attackCooldown = u.race === 'elf' ? 0.52 : u.race === 'orc' ? 0.76 : 0.64;
              cr.hp -= cr.kind === 'dragon' ? u.damage * 0.9 : u.damage;
              cr.hitFlash = 1;
              if (cr.kind !== 'dragon') {
                const push = dist > 0.01 ? 4.8 / dist : 2.5;
                cr.vx += dx * push;
                cr.vy += dy * push;
              }
              cb.onCombatSparks(
                cr.kind === 'dragon' ? cr.x : (u.x + cr.x) * 0.5,
                cr.kind === 'dragon' ? cr.y - 1.5 : (u.y + cr.y) * 0.5,
                kingdom.color,
                cr.kind === 'zombie' ? '#84cc16' : cr.kind === 'dragon' ? '#ffaa2b' : '#cbd5e1'
              );
              soundEngine.playSwordClash();
            }
          } else {
            this.moveUnitToward(world, u, cr.x, cr.y, dt, cr.kind !== 'dragon');
          }
          continue;
        }
      }

      // Boarding a transport boat at a friendly port!
      if (u.activity === 'board' && u.boardBoatId !== undefined) {
        const boat = world.boats.find(
          (b) => b.id === u.boardBoatId && b.kingdomId === u.kingdomId
        );
        if (
          !boat ||
          boat.mission !== 'loading' ||
          boat.passengers.length >= boat.desiredPassengers
        ) {
          u.activity = 'wander';
          u.boardBoatId = undefined;
          u.aiTimer = 0.2;
        } else {
          const distToDock = Math.hypot(u.targetX - u.x, u.targetY - u.y);
          const distToBoat = Math.hypot(boat.x - u.x, boat.y - u.y);
          if (distToDock <= 1.85 || distToBoat <= 2.35) {
            u.boardBoatId = undefined;
            u.activity = 'wander';
            boat.passengers.push(u);
            entities.splice(i, 1);
            cb.onWaterSplash(boat.x, boat.y, 2);
            continue;
          }
          this.moveUnitToward(world, u, u.targetX, u.targetY, dt, false);
          continue;
        }
      }

      const unitIsland = this.islandMap[idx];

      // If soldier & kingdom is at war, march toward closest reachable enemy house on same island!
      if (u.role === 'soldier' && kingdom.enemies.length > 0) {
        if (u.aiTimer <= 0 || u.activity !== 'march') {
          u.aiTimer = 1.4 + Math.random() * 0.8;
          const localEnemyHouse = this.findNearestEnemyHouse(
            world,
            kingdom,
            u.x,
            u.y,
            Infinity,
            unitIsland > 0 ? unitIsland : undefined
          );
          if (localEnemyHouse) {
            u.activity = 'march';
            u.targetX = localEnemyHouse.x + 0.5;
            u.targetY = localEnemyHouse.y + 0.5;
          } else {
            // Enemy is across the sea: rally near a friendly port on this island if available!
            const homePort = world.ports.find(
              (p) =>
                p.kingdomId === kingdom.id &&
                (unitIsland === 0 || this.islandMap[p.landY * WORLD_W + p.landX] === unitIsland)
            );
            if (homePort) {
              u.activity = 'wander';
              u.targetX = homePort.landX + 0.5 + (Math.random() - 0.5) * 4;
              u.targetY = homePort.landY + 0.5 + (Math.random() - 0.5) * 4;
            } else {
              const anyEnemyHouse = this.findNearestEnemyHouse(world, kingdom, u.x, u.y);
              if (anyEnemyHouse) {
                u.activity = 'march';
                u.targetX = anyEnemyHouse.x + 0.5;
                u.targetY = anyEnemyHouse.y + 0.5;
              }
            }
          }
        }

        if (u.activity === 'march') {
          const distToTarget = Math.hypot(u.targetX - u.x, u.targetY - u.y);
          if (distToTarget <= 2.1) {
            const raided = this.findNearestEnemyHouse(world, kingdom, u.x, u.y, 2.8);
            if (raided && u.attackCooldown <= 0) {
              u.attackCooldown = 0.8;
              raided.hp -= u.damage * 1.15;
              cb.onCombatSparks(raided.x + 0.5, raided.y + 0.5, '#ff9f43', kingdom.color);
              soundEngine.playSwordClash();
              if (raided.hp <= 0) {
                this.destroyHouseOrConquer(world, raided, kingdom, cb);
              }
            }
          } else {
            this.moveUnitToward(world, u, u.targetX, u.targetY, dt, true);
          }
          continue;
        }
      }

      // Peaceful villager / garrison patrol AI
      if (u.aiTimer <= 0) {
        u.aiTimer = 1.6 + Math.random() * 1.8;
        const stats = RACE_STATS[kingdom.race];

        // 1. Try building a new house near the villager's current settlement/island
        if (
          u.role === 'villager' &&
          kingdom.wood >= stats.woodCost &&
          kingdom.houseCount < MAX_HOUSES_PER_KINGDOM
        ) {
          const site = this.findHouseBuildSite(world, kingdom, u.x, u.y);
          if (site) {
            u.activity = 'build';
            u.targetX = site.x + 0.5;
            u.targetY = site.y + 0.5;
          }
        }

        // 2. Otherwise look for nearby trees to gather wood
        if (u.activity !== 'build' && kingdom.wood < 62) {
          const treeSpot = this.findNearestTree(world, u.x, u.y, 15);
          if (treeSpot) {
            u.activity = 'chop';
            u.targetX = treeSpot.x + 0.5;
            u.targetY = treeSpot.y + 0.5;
          }
        }

        // 3. Otherwise patrol/wander around a local house on the same island
        if (u.activity === 'wander' || u.activity === 'march' || u.activity === 'fight') {
          u.activity = 'wander';
          let anchorX = u.x;
          let anchorY = u.y;
          const localHouse = world.houses.find(
            (h) =>
              h.kingdomId === kingdom.id &&
              (unitIsland === 0 || this.islandMap[h.y * WORLD_W + h.x] === unitIsland)
          );
          if (localHouse) {
            anchorX = localHouse.x + 0.5;
            anchorY = localHouse.y + 0.5;
          }
          const angle = Math.random() * Math.PI * 2;
          const dist = 2 + Math.random() * 8.5;
          u.targetX = Math.max(2, Math.min(WORLD_W - 3, anchorX + Math.cos(angle) * dist));
          u.targetY = Math.max(2, Math.min(WORLD_H - 3, anchorY + Math.sin(angle) * dist));
        }
      }

      const dTarget = Math.hypot(u.targetX - u.x, u.targetY - u.y);
      if (dTarget > 0.75) {
        this.moveUnitToward(world, u, u.targetX, u.targetY, dt, false);
      } else {
        // Arrived at target!
        if (u.activity === 'chop') {
          const cx = Math.floor(u.targetX);
          const cy = Math.floor(u.targetY);
          const cIdx = cy * WORLD_W + cx;
          if (tiles[cIdx] === TileType.FOREST && trees[cIdx] > 0) {
            kingdom.wood += kingdom.race === 'elf' ? 14 : 11;
            cb.onWoodChips(cx + 0.5, cy + 0.5);
            if (kingdom.race !== 'elf' || Math.random() < 0.42) {
              trees[cIdx] = 0;
              cb.onTileModified(cx, cy, cx, cy);
            }
          }
          u.activity = 'wander';
          u.aiTimer = 0.35;
        } else if (u.activity === 'build') {
          const bx = Math.floor(u.targetX);
          const by = Math.floor(u.targetY);
          const stats = RACE_STATS[kingdom.race];
          if (
            kingdom.wood >= stats.woodCost &&
            kingdom.houseCount < MAX_HOUSES_PER_KINGDOM &&
            this.isValidHouseSite(world, bx, by)
          ) {
            kingdom.wood -= stats.woodCost;
            this.placeHouse(world, kingdom, bx, by, 1, cb);
            kingdom.houseCount++;
            if (world.entities.length < MAX_WORLD_UNITS && Math.random() < 0.4) {
              this.createUnit(world, kingdom, bx + 0.5, by + 0.5, currentYear);
            }
          }
          u.activity = 'wander';
          u.aiTimer = 0.5;
        }
      }
    }
  }

  private moveUnitToward(
    world: WorldData,
    u: WorldEntity,
    tx: number,
    ty: number,
    dt: number,
    allowShallowWade: boolean
  ): void {
    const dx = tx - u.x;
    const dy = ty - u.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.05) return;

    if (Math.abs(dx) > 0.05) u.facing = dx > 0 ? 1 : -1;

    const step = Math.min(dist, u.speed * dt);
    const nx = Math.max(1, Math.min(WORLD_W - 2, u.x + (dx / dist) * step));
    const ny = Math.max(1, Math.min(WORLD_H - 2, u.y + (dy / dist) * step));
    const nTile = world.tiles[Math.floor(ny) * WORLD_W + Math.floor(nx)] as TileType;

    if (isWalkable(nTile, allowShallowWade)) {
      u.x = nx;
      u.y = ny;
      u.walkPhase += dt * u.speed * 2.6;
    } else {
      // Try sliding along X or Y axis to steer around coastline/lava
      const tryX = Math.max(1, Math.min(WORLD_W - 2, u.x + Math.sign(dx) * step));
      const tryY = Math.max(1, Math.min(WORLD_H - 2, u.y + Math.sign(dy) * step));
      if (isWalkable(world.tiles[Math.floor(u.y) * WORLD_W + Math.floor(tryX)] as TileType, allowShallowWade)) {
        u.x = tryX;
        u.walkPhase += dt * u.speed * 2.2;
      } else if (
        isWalkable(world.tiles[Math.floor(tryY) * WORLD_W + Math.floor(u.x)] as TileType, allowShallowWade)
      ) {
        u.y = tryY;
        u.walkPhase += dt * u.speed * 2.2;
      } else {
        // Pick a fresh nearby goal on next tick
        u.aiTimer = 0;
      }
    }
  }

  private findNearestTree(
    world: WorldData,
    ux: number,
    uy: number,
    maxR: number
  ): { x: number; y: number } | null {
    const cx = Math.floor(ux);
    const cy = Math.floor(uy);
    const minX = Math.max(1, cx - maxR);
    const maxX = Math.min(WORLD_W - 2, cx + maxR);
    const minY = Math.max(1, cy - maxR);
    const maxY = Math.min(WORLD_H - 2, cy + maxR);

    let bestX = -1;
    let bestY = -1;
    let bestD = Infinity;

    for (let y = minY; y <= maxY; y += 2) {
      const row = y * WORLD_W;
      for (let x = minX; x <= maxX; x += 2) {
        const idx = row + x;
        if (world.tiles[idx] === TileType.FOREST && world.trees[idx] > 0) {
          const d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
          if (d < bestD) {
            bestD = d;
            bestX = x;
            bestY = y;
          }
        }
      }
    }

    return bestX >= 0 ? { x: bestX, y: bestY } : null;
  }

  private isValidHouseSite(world: WorldData, x: number, y: number): boolean {
    if (x < 2 || x >= WORLD_W - 2 || y < 2 || y >= WORLD_H - 2) return false;
    const tile = world.tiles[y * WORLD_W + x] as TileType;
    if (!isFertileFoundingLand(tile) && tile !== TileType.SAND) return false;
    for (let i = 0; i < world.houses.length; i++) {
      const h = world.houses[i];
      if (Math.hypot(h.x - x, h.y - y) < 3.4) return false;
    }
    return true;
  }

  private findHouseBuildSite(
    world: WorldData,
    kingdom: Kingdom,
    anchorX = kingdom.centerX,
    anchorY = kingdom.centerY
  ): { x: number; y: number } | null {
    for (let attempt = 0; attempt < 22; attempt++) {
      const a = Math.random() * Math.PI * 2;
      const r = 3.2 + Math.random() * 10.5;
      const x = Math.round(anchorX + Math.cos(a) * r);
      const y = Math.round(anchorY + Math.sin(a) * r);
      if (x < 2 || x >= WORLD_W - 2 || y < 2 || y >= WORLD_H - 2) continue;
      const owner = world.territory[y * WORLD_W + x];
      if (owner !== kingdom.id && owner !== 0) continue;
      if (this.isValidHouseSite(world, x, y)) {
        return { x, y };
      }
    }
    return null;
  }

  private findNearestEnemyHouse(
    world: WorldData,
    kingdom: Kingdom,
    ux: number,
    uy: number,
    maxDist = Infinity,
    requiredIslandId?: number
  ): House | undefined {
    let best: House | undefined;
    let bestD = maxDist;
    for (let i = 0; i < world.houses.length; i++) {
      const h = world.houses[i];
      if (!kingdom.enemies.includes(h.kingdomId)) continue;
      if (requiredIslandId !== undefined && this.islandMap[h.y * WORLD_W + h.x] !== requiredIslandId) {
        continue;
      }
      const d = Math.hypot(h.x + 0.5 - ux, h.y + 0.5 - uy);
      if (d < bestD) {
        bestD = d;
        best = h;
      }
    }
    return best;
  }

  private destroyHouseOrConquer(
    world: WorldData,
    house: House,
    attacker: Kingdom,
    cb: CivCallbacks
  ): void {
    const defender = this.getKingdom(world, house.kingdomId);
    const idx = world.houses.indexOf(house);
    if (idx !== -1) {
      // If defender has no remaining defending soldiers nearby, capture the house!
      const defenderUnits = world.entities.filter((u) => u.kingdomId === house.kingdomId).length;
      if (defenderUnits <= 1 && defender) {
        this.conquerKingdom(world, attacker, defender, cb);
      } else {
        // Flip this house to attacker and expand border
        house.kingdomId = attacker.id;
        house.race = attacker.race;
        house.hp = Math.round(house.maxHp * 0.65);
        this.claimTerritory(world, attacker.id, house.x, house.y, 6.2, true, cb);
      }
    }
  }

  private updateHousesAndGrowth(
    world: WorldData,
    dt: number,
    currentYear: number,
    cb: CivCallbacks
  ): void {
    const { tiles, fire } = world;
    let territoryChanged = false;

    for (let i = world.houses.length - 1; i >= 0; i--) {
      const h = world.houses[i];
      const idx = h.y * WORLD_W + h.x;
      const tile = tiles[idx] as TileType;

      // Disasters destroy houses (water flood, lava, fire)
      if (tile === TileType.DEEP_WATER || tile === TileType.SHALLOW_WATER || tile === TileType.LAVA) {
        world.houses.splice(i, 1);
        territoryChanged = true;
        continue;
      }
      if (fire[idx] > 0) {
        h.hp -= 22 * dt;
        if (h.hp <= 0) {
          world.houses.splice(i, 1);
          cb.onCombatSparks(h.x + 0.5, h.y + 0.5, '#ff731d', '#363338');
          territoryChanged = true;
          continue;
        }
      } else if (h.hp < h.maxHp) {
        h.hp = Math.min(h.maxHp, h.hp + 4 * dt);
      }

      const kingdom = this.getKingdom(world, h.kingdomId);
      if (!kingdom) {
        world.houses.splice(i, 1);
        continue;
      }

      // Passive wood drip & population growth
      const popCap = Math.min(48, kingdom.houseCount * 4 + 3);
      h.birthTimer -= dt;
      if (h.birthTimer <= 0) {
        h.birthTimer = kingdom.race === 'elf' ? 7.5 : kingdom.race === 'orc' ? 8.2 : 7.8;
        if (kingdom.population < popCap && world.entities.length < MAX_WORLD_UNITS) {
          this.createUnit(
            world,
            kingdom,
            h.x + 0.5 + (Math.random() - 0.5) * 1.2,
            h.y + 0.5 + (Math.random() - 0.5) * 1.2,
            currentYear
          );
        }
      }
    }

    if (territoryChanged) {
      cb.onTerritoryDirty();
    }
  }

  private updateDiplomacyAndConquests(world: WorldData, dt: number, cb: CivCallbacks): void {
    // 1. Check if any kingdom lost all its people -> conquered by enemy or collapses
    for (let i = world.kingdoms.length - 1; i >= 0; i--) {
      const k = world.kingdoms[i];
      if (k.warCooldown > 0) k.warCooldown -= dt;

      if (k.population === 0) {
        // If at war with a living enemy, the enemy conquers its territory & houses!
        const victor = k.enemies
          .map((eid) => this.getKingdom(world, eid))
          .find((ek) => ek && ek.population > 0);
        if (victor) {
          this.conquerKingdom(world, victor, k, cb);
        } else if (k.houseCount === 0) {
          this.removeCollapsedKingdom(world, k, cb);
        }
      }
    }

    // 2. Automatic war outbreaks between mature neighboring kingdoms
    if (world.kingdoms.length >= 2) {
      for (let i = 0; i < world.kingdoms.length; i++) {
        const a = world.kingdoms[i];
        if (a.population < 6 || a.warCooldown > 0 || a.enemies.length >= 2) continue;

        for (let j = i + 1; j < world.kingdoms.length; j++) {
          const b = world.kingdoms[j];
          if (b.population < 6 || b.warCooldown > 0 || a.enemies.includes(b.id)) continue;

          const dist = Math.hypot(a.centerX - b.centerX, a.centerY - b.centerY);
          const navalRange = a.boatCount > 0 || b.boatCount > 0 ? 115 : 56;
          if (dist < navalRange) {
            const raceTension = a.race !== b.race ? 1.8 : 0.8;
            const orcAggro = a.race === 'orc' || b.race === 'orc' ? 1.6 : 1.0;
            const distScale = dist < 56 ? 1.0 : 0.55;
            const chance = 0.022 * raceTension * orcAggro * distScale;
            if (Math.random() < chance) {
              this.declareWar(world, a, b, cb);
              break;
            }
          }
        }
      }
    }
  }

  private conquerKingdom(
    world: WorldData,
    victor: Kingdom,
    loser: Kingdom,
    cb: CivCallbacks
  ): void {
    const loserId = loser.id;
    const victorId = victor.id;

    // Flip all territory tiles
    const terr = world.territory;
    for (let i = 0; i < terr.length; i++) {
      if (terr[i] === loserId) terr[i] = victorId;
    }

    // Flip all surviving houses
    for (let i = 0; i < world.houses.length; i++) {
      if (world.houses[i].kingdomId === loserId) {
        world.houses[i].kingdomId = victorId;
        world.houses[i].race = victor.race;
        world.houses[i].hp = world.houses[i].maxHp;
      }
    }

    // Flip all surviving ports to victor
    for (let i = 0; i < world.ports.length; i++) {
      if (world.ports[i].kingdomId === loserId) {
        world.ports[i].kingdomId = victorId;
        world.ports[i].race = victor.race;
        world.ports[i].hp = world.ports[i].maxHp;
      }
    }

    // Capture loser's boats (clear enemy passengers)
    for (let i = 0; i < world.boats.length; i++) {
      if (world.boats[i].kingdomId === loserId) {
        world.boats[i].kingdomId = victorId;
        world.boats[i].race = victor.race;
        world.boats[i].passengers = [];
        world.boats[i].mission = 'idle';
        world.boats[i].missionType = 'none';
        world.boats[i].waypoints = [];
        world.boats[i].missionTimer = 3;
      }
    }

    // Clean up enemy references & remove fallen kingdom
    for (const k of world.kingdoms) {
      k.enemies = k.enemies.filter((id) => id !== loserId);
    }
    const idx = world.kingdoms.indexOf(loser);
    if (idx !== -1) world.kingdoms.splice(idx, 1);

    victor.wood += 25;
    victor.warCooldown = 8;
    cb.onTerritoryDirty();
    cb.onDiplomacyWave(loser.centerX + 0.5, loser.centerY + 0.5, victor.color, 16);
    soundEngine.playKingdomFounded();
    cb.onBannerEvent(`¡${victor.name} conquistó ${loser.name}!`, victor.color);
    this.recomputeKingdomMetrics(world);
  }

  private removeCollapsedKingdom(world: WorldData, k: Kingdom, cb: CivCallbacks): void {
    const terr = world.territory;
    for (let i = 0; i < terr.length; i++) {
      if (terr[i] === k.id) terr[i] = 0;
    }
    world.ports = world.ports.filter((p) => p.kingdomId !== k.id);
    world.boats = world.boats.filter((b) => b.kingdomId !== k.id);
    for (const other of world.kingdoms) {
      other.enemies = other.enemies.filter((id) => id !== k.id);
    }
    const idx = world.kingdoms.indexOf(k);
    if (idx !== -1) world.kingdoms.splice(idx, 1);
    cb.onTerritoryDirty();
    cb.onBannerEvent(`${k.name} ha caído`, '#94a3b8');
  }

  // ---- Naval System: Ports & Transport Boats ----

  public destroyNavalInRadius(
    world: WorldData,
    cx: number,
    cy: number,
    radius: number,
    damage: number,
    cb: CivCallbacks
  ): void {
    for (let i = world.ports.length - 1; i >= 0; i--) {
      const p = world.ports[i];
      const d = Math.hypot(p.x + 0.5 - cx, p.y + 0.5 - cy);
      if (d <= radius) {
        p.hp -= damage * (1 - d / (radius + 1));
        if (p.hp <= 0) {
          world.ports.splice(i, 1);
          cb.onWoodChips(p.x + 0.5, p.y + 0.5);
          cb.onWaterSplash(p.x + 0.5, p.y + 0.5, 5);
        }
      }
    }

    for (let i = world.boats.length - 1; i >= 0; i--) {
      const b = world.boats[i];
      const d = Math.hypot(b.x - cx, b.y - cy);
      if (d <= radius) {
        b.hp -= damage * (1 - d / (radius + 1));
        if (b.hp <= 0) {
          world.boats.splice(i, 1);
          cb.onWoodChips(b.x, b.y);
          cb.onWaterSplash(b.x, b.y, 7);
        }
      }
    }
  }

  private updatePorts(world: WorldData, dt: number, cb: CivCallbacks): void {
    const { tiles, fire } = world;

    // 1. Validate existing ports & build transport boats
    for (let i = world.ports.length - 1; i >= 0; i--) {
      const port = world.ports[i];
      const waterIdx = port.y * WORLD_W + port.x;
      const landIdx = port.landY * WORLD_W + port.landX;
      const waterTile = tiles[waterIdx] as TileType;
      const landTile = tiles[landIdx] as TileType;

      if (!isWaterTile(waterTile) || !isCoastalLandTile(landTile)) {
        world.ports.splice(i, 1);
        cb.onWoodChips(port.x + 0.5, port.y + 0.5);
        continue;
      }

      if (fire[landIdx] > 0) {
        port.hp -= 24 * dt;
        if (port.hp <= 0) {
          world.ports.splice(i, 1);
          cb.onCombatSparks(port.x + 0.5, port.y + 0.5, '#ff731d', '#8c5e35');
          continue;
        }
      } else if (port.hp < port.maxHp) {
        port.hp = Math.min(port.maxHp, port.hp + 4 * dt);
      }

      const kingdom = this.getKingdom(world, port.kingdomId);
      if (!kingdom) {
        world.ports.splice(i, 1);
        continue;
      }

      // Check if this port already owns a boat
      const hasBoat = world.boats.some((b) => b.portId === port.id);
      if (!hasBoat) {
        port.boatBuildTimer -= dt;
        if (port.boatBuildTimer <= 0 && kingdom.wood >= BOAT_WOOD_COST) {
          kingdom.wood -= BOAT_WOOD_COST;
          port.boatBuildTimer = 11;
          const boat: Boat = {
            id: this.nextBoatId++,
            kingdomId: kingdom.id,
            portId: port.id,
            race: kingdom.race,
            x: port.x + 0.5,
            y: port.y + 0.5,
            facing: port.x >= port.landX ? 1 : -1,
            bobPhase: Math.random() * Math.PI * 2,
            hp: 130,
            maxHp: 130,
            mission: 'idle',
            missionType: 'none',
            destWaterX: port.x,
            destWaterY: port.y,
            destLandX: port.landX,
            destLandY: port.landY,
            waypoints: [],
            passengers: [],
            desiredPassengers: 0,
            missionTimer: 2.0 + Math.random() * 2.0,
          };
          world.boats.push(boat);
          soundEngine.playBoatLaunch();
          cb.onWaterSplash(boat.x, boat.y, 6);
        }
      }
    }

    // 2. Automatically construct Ports for coastal kingdoms with wood & population
    for (let i = 0; i < world.kingdoms.length; i++) {
      const k = world.kingdoms[i];
      if (k.portCount >= MAX_PORTS_PER_KINGDOM) continue;
      if (k.population < 4 || k.wood < PORT_WOOD_COST) continue;

      const site = findPortSite(world, k);
      if (!site) continue;

      k.wood -= PORT_WOOD_COST;
      const port: Port = {
        id: this.nextPortId++,
        kingdomId: k.id,
        race: k.race,
        x: site.x,
        y: site.y,
        landX: site.landX,
        landY: site.landY,
        hp: 160,
        maxHp: 160,
        boatBuildTimer: 3.0 + Math.random() * 2.0,
      };
      world.ports.push(port);
      k.portCount++;
      cb.onBuildDust(site.landX + 0.5, site.landY + 0.5, k.color);
      cb.onWaterSplash(site.x + 0.5, site.y + 0.5, 5);

      if (!k.hasBuiltPort) {
        k.hasBuiltPort = true;
        cb.onBannerEvent(`${k.name} construyó su primer puerto`, k.color);
      }
    }
  }

  private updateBoats(world: WorldData, dt: number, cb: CivCallbacks): void {
    const { tiles } = world;
    let missionSearchBudget = 1; // At most 1 BFS mission search per frame to guarantee 60 FPS

    for (let i = world.boats.length - 1; i >= 0; i--) {
      const boat = world.boats[i];
      const kingdom = this.getKingdom(world, boat.kingdomId);
      if (!kingdom || boat.hp <= 0) {
        this.disembarkBoatPassengers(world, boat, Math.floor(boat.x), Math.floor(boat.y));
        world.boats.splice(i, 1);
        continue;
      }

      // Ensure boat stays strictly on water tiles
      const btx = Math.max(0, Math.min(WORLD_W - 1, Math.floor(boat.x)));
      const bty = Math.max(0, Math.min(WORLD_H - 1, Math.floor(boat.y)));
      const curTile = tiles[bty * WORLD_W + btx] as TileType;
      if (!isWaterTile(curTile)) {
        const escape = findNearestWaterTile(world, btx, bty);
        if (escape) {
          boat.x = escape.x + 0.5;
          boat.y = escape.y + 0.5;
        } else {
          // Landlocked or hit by lava -> abandon ship safely
          this.disembarkBoatPassengers(world, boat, btx, bty);
          cb.onWoodChips(boat.x, boat.y);
          world.boats.splice(i, 1);
          continue;
        }
      }

      const homePort = world.ports.find((p) => p.id === boat.portId);

      // ---- State: IDLE (Moored at port, looking for colonization or invasion mission) ----
      if (boat.mission === 'idle') {
        if (homePort) {
          // Gently stay moored at the dock tile
          boat.x += (homePort.x + 0.5 - boat.x) * Math.min(1, dt * 4);
          boat.y += (homePort.y + 0.5 - boat.y) * Math.min(1, dt * 4);
        }

        boat.missionTimer -= dt;
        if (boat.missionTimer <= 0 && homePort && missionSearchBudget > 0) {
          missionSearchBudget--;

          // Priority A: Naval Invasion if kingdom is at war!
          if (kingdom.enemies.length > 0 && kingdom.population >= 4) {
            const plan = findNavalInvasionTarget(world, this.islandMap, homePort, kingdom);
            if (plan) {
              boat.mission = 'loading';
              boat.missionType = 'invade';
              boat.targetKingdomId = plan.targetKingdomId;
              boat.destWaterX = plan.waterX;
              boat.destWaterY = plan.waterY;
              boat.destLandX = plan.landX;
              boat.destLandY = plan.landY;
              boat.waypoints = plan.waypoints;
              boat.desiredPassengers = Math.min(
                5,
                Math.max(3, Math.floor(kingdom.population * 0.45))
              );
              boat.missionTimer = 9.5;
              continue;
            }
          }

          // Priority B: Island Colonization if kingdom is at peace!
          if (kingdom.enemies.length === 0 && kingdom.population >= 5) {
            const plan = findColonizationTarget(world, this.islandMap, homePort);
            if (plan) {
              boat.mission = 'loading';
              boat.missionType = 'colonize';
              boat.targetKingdomId = undefined;
              boat.destWaterX = plan.waterX;
              boat.destWaterY = plan.waterY;
              boat.destLandX = plan.landX;
              boat.destLandY = plan.landY;
              boat.waypoints = plan.waypoints;
              boat.desiredPassengers = Math.min(
                5,
                Math.max(3, Math.floor(kingdom.population * 0.38))
              );
              boat.missionTimer = 9.5;
              continue;
            }
          }

          boat.missionTimer = 3.5 + Math.random() * 2.5;
        }
        continue;
      }

      // ---- State: LOADING (Summoning 3-5 villagers/soldiers onto the boat at home port) ----
      if (boat.mission === 'loading') {
        if (!homePort) {
          this.disembarkBoatPassengers(world, boat, btx, bty);
          boat.mission = 'idle';
          boat.missionType = 'none';
          boat.missionTimer = 4;
          continue;
        }

        // Cancel invasion if peace was signed while loading
        if (
          boat.missionType === 'invade' &&
          (!boat.targetKingdomId || !kingdom.enemies.includes(boat.targetKingdomId))
        ) {
          this.disembarkBoatPassengers(world, boat, homePort.landX, homePort.landY);
          boat.mission = 'idle';
          boat.missionType = 'none';
          boat.waypoints = [];
          boat.missionTimer = 3;
          continue;
        }

        boat.missionTimer -= dt;
        const portIsland = this.islandMap[homePort.landY * WORLD_W + homePort.landX];

        // Summon nearby units on the port's island to come aboard
        const alreadyBoarding = world.entities.filter((u) => u.boardBoatId === boat.id).length;
        const needed = boat.desiredPassengers - boat.passengers.length - alreadyBoarding;
        if (needed > 0) {
          const candidates = world.entities
            .filter((u) => {
              if (u.kingdomId !== kingdom.id) return false;
              if (u.activity === 'fight' || u.activity === 'board') return false;
              const uIdx = Math.floor(u.y) * WORLD_W + Math.floor(u.x);
              if (portIsland > 0 && this.islandMap[uIdx] !== portIsland) return false;
              return true;
            })
            .sort((a, b) => {
              // Prefer soldiers for invade, villagers for colonize, then closest to port
              const aPref =
                boat.missionType === 'invade'
                  ? a.role === 'soldier'
                    ? 0
                    : 1
                  : a.role === 'villager'
                  ? 0
                  : 1;
              const bPref =
                boat.missionType === 'invade'
                  ? b.role === 'soldier'
                    ? 0
                    : 1
                  : b.role === 'villager'
                  ? 0
                  : 1;
              if (aPref !== bPref) return aPref - bPref;
              return (
                Math.hypot(a.x - homePort.landX, a.y - homePort.landY) -
                Math.hypot(b.x - homePort.landX, b.y - homePort.landY)
              );
            });

          // Leave at least 2 citizens behind to tend the homeland
          const maxCanTake = Math.max(0, candidates.length - 2);
          const takeCount = Math.min(needed, maxCanTake);
          for (let c = 0; c < takeCount; c++) {
            const u = candidates[c];
            u.activity = 'board';
            u.boardBoatId = boat.id;
            u.targetX = homePort.landX + 0.5;
            u.targetY = homePort.landY + 0.5;
          }
        }

        // Launch when full OR when timer expires with at least 2 passengers ready
        const readyToSail =
          boat.passengers.length >= boat.desiredPassengers ||
          (boat.missionTimer <= 0 && boat.passengers.length >= 2);

        if (readyToSail) {
          boat.mission = 'sailing';
          soundEngine.playBoatLaunch();
          cb.onWaterSplash(boat.x, boat.y, 7);

          if (boat.missionType === 'invade') {
            const enemy = boat.targetKingdomId
              ? this.getKingdom(world, boat.targetKingdomId)
              : undefined;
            cb.onDiplomacyWave(boat.x, boat.y, '#ef4444', 9);
            if (enemy) {
              cb.onBannerEvent(
                `¡${kingdom.name} lanzó una invasión naval contra ${enemy.name}!`,
                '#ef4444'
              );
            }
          }
        } else if (boat.missionTimer <= 0) {
          // Not enough crew arrived -> abort & unload
          this.disembarkBoatPassengers(world, boat, homePort.landX, homePort.landY);
          boat.mission = 'idle';
          boat.missionType = 'none';
          boat.waypoints = [];
          boat.missionTimer = 5;
        }
        continue;
      }

      // ---- State: SAILING or RETURNING (Navigating strictly over water waypoints) ----
      if (boat.mission === 'sailing' || boat.mission === 'returning') {
        if (boat.waypoints.length === 0) {
          if (boat.mission === 'sailing') {
            this.handleBoatArrival(world, boat, kingdom, homePort, cb);
          } else {
            boat.mission = 'idle';
            boat.missionType = 'none';
            boat.missionTimer = 4.0 + Math.random() * 3.0;
          }
          continue;
        }

        const wp = boat.waypoints[0];
        const dx = wp.x - boat.x;
        const dy = wp.y - boat.y;
        const dist = Math.hypot(dx, dy);

        if (dist <= 0.45) {
          boat.x = wp.x;
          boat.y = wp.y;
          boat.waypoints.shift();
          continue;
        }

        if (Math.abs(dx) > 0.05) boat.facing = dx > 0 ? 1 : -1;

        const step = Math.min(dist, BOAT_SPEED * dt);
        const nx = boat.x + (dx / dist) * step;
        const ny = boat.y + (dy / dist) * step;
        const ntx = Math.max(0, Math.min(WORLD_W - 1, Math.floor(nx)));
        const nty = Math.max(0, Math.min(WORLD_H - 1, Math.floor(ny)));

        if (isWaterTile(tiles[nty * WORLD_W + ntx] as TileType)) {
          boat.x = nx;
          boat.y = ny;
          // Gentle white water-wake particles behind moving boat
          if (Math.random() < dt * 7.5) {
            cb.onWaterSplash(boat.x - (dx / dist) * 0.55, boat.y - (dy / dist) * 0.55, 1);
          }
        } else {
          // Terrain changed mid-voyage! Recompute water route or return home
          const goalX =
            boat.mission === 'sailing'
              ? boat.destWaterX
              : homePort
              ? homePort.x
              : btx;
          const goalY =
            boat.mission === 'sailing'
              ? boat.destWaterY
              : homePort
              ? homePort.y
              : bty;
          const newPath = findWaterPath(world, btx, bty, goalX, goalY);
          if (newPath && newPath.length > 0) {
            boat.waypoints = newPath;
          } else {
            this.disembarkBoatPassengers(world, boat, btx, bty);
            boat.mission = 'idle';
            boat.missionType = 'none';
            boat.waypoints = [];
            boat.missionTimer = 5;
          }
        }
      }
    }
  }

  private handleBoatArrival(
    world: WorldData,
    boat: Boat,
    kingdom: Kingdom,
    homePort: Port | undefined,
    cb: CivCallbacks
  ): void {
    const landX = boat.destLandX;
    const landY = boat.destLandY;
    const isInvasion = boat.missionType === 'invade';
    const isColonize = boat.missionType === 'colonize';

    // Disembark all passengers onto the destination shore
    const landed = this.disembarkBoatPassengers(world, boat, landX, landY);
    cb.onWaterSplash(boat.x, boat.y, 6);

    if (isColonize && landed.length > 0) {
      // Claim coastal territory and erect a colony house on the new island!
      this.claimTerritory(world, kingdom.id, landX, landY, 6.2, false, cb);

      if (kingdom.houseCount < MAX_HOUSES_PER_KINGDOM) {
        const site = this.isValidHouseSite(world, landX, landY)
          ? { x: landX, y: landY }
          : this.findHouseBuildSite(world, kingdom, landX, landY);
        if (site) {
          this.placeHouse(world, kingdom, site.x, site.y, 1, cb);
          kingdom.houseCount++;
        }
      }

      cb.onDiplomacyWave(landX + 0.5, landY + 0.5, kingdom.color, 9);
      cb.onBannerEvent(`${kingdom.name} colonizó una nueva isla`, kingdom.color);
    } else if (isInvasion && landed.length > 0) {
      // Empower disembarked raiders to immediately storm enemy settlements
      for (let i = 0; i < landed.length; i++) {
        const u = landed[i];
        u.role = 'soldier';
        u.activity = 'march';
        u.aiTimer = 0;
      }
      cb.onDiplomacyWave(landX + 0.5, landY + 0.5, '#ef4444', 7);
    }

    // Sail back to home port
    boat.missionType = 'none';
    boat.targetKingdomId = undefined;

    if (homePort) {
      const btx = Math.max(0, Math.min(WORLD_W - 1, Math.floor(boat.x)));
      const bty = Math.max(0, Math.min(WORLD_H - 1, Math.floor(boat.y)));
      const returnPath = findWaterPath(world, btx, bty, homePort.x, homePort.y);
      if (returnPath && returnPath.length > 0) {
        boat.waypoints = returnPath;
        boat.mission = 'returning';
        return;
      }
    }

    boat.mission = 'idle';
    boat.waypoints = [];
    boat.missionTimer = 5;
  }

  private disembarkBoatPassengers(
    world: WorldData,
    boat: Boat,
    preferX: number,
    preferY: number
  ): WorldEntity[] {
    if (boat.passengers.length === 0) return [];

    // Locate safe walkable land tile at or near (preferX, preferY)
    let dropX = preferX;
    let dropY = preferY;
    const pIdx =
      Math.max(0, Math.min(WORLD_H - 1, preferY)) * WORLD_W +
      Math.max(0, Math.min(WORLD_W - 1, preferX));

    if (!isWalkable(world.tiles[pIdx] as TileType, false)) {
      let found = false;
      for (let r = 1; r <= 3 && !found; r++) {
        for (let dy = -r; dy <= r && !found; dy++) {
          for (let dx = -r; dx <= r && !found; dx++) {
            const nx = preferX + dx;
            const ny = preferY + dy;
            if (nx < 1 || nx >= WORLD_W - 1 || ny < 1 || ny >= WORLD_H - 1) continue;
            if (isWalkable(world.tiles[ny * WORLD_W + nx] as TileType, false)) {
              dropX = nx;
              dropY = ny;
              found = true;
            }
          }
        }
      }
    }

    const landed: WorldEntity[] = [];
    for (let i = 0; i < boat.passengers.length; i++) {
      const u = boat.passengers[i];
      u.x = Math.max(1, Math.min(WORLD_W - 2, dropX + 0.5 + (Math.random() - 0.5) * 1.1));
      u.y = Math.max(1, Math.min(WORLD_H - 2, dropY + 0.5 + (Math.random() - 0.5) * 1.1));
      u.vx = 0;
      u.vy = 0;
      u.boardBoatId = undefined;
      u.activity = 'wander';
      u.aiTimer = 0.2;
      world.entities.push(u);
      landed.push(u);
    }

    boat.passengers = [];
    return landed;
  }

  public recomputeKingdomMetrics(world: WorldData): void {
    const map = new Map<
      number,
      {
        pop: number;
        sol: number;
        houses: number;
        ports: number;
        boats: number;
        sumX: number;
        sumY: number;
        tCount: number;
      }
    >();
    for (const k of world.kingdoms) {
      map.set(k.id, { pop: 0, sol: 0, houses: 0, ports: 0, boats: 0, sumX: 0, sumY: 0, tCount: 0 });
    }

    for (let i = 0; i < world.entities.length; i++) {
      const u = world.entities[i];
      const rec = map.get(u.kingdomId);
      if (rec) {
        rec.pop++;
        if (u.role === 'soldier') rec.sol++;
      }
    }

    for (let i = 0; i < world.houses.length; i++) {
      const h = world.houses[i];
      const rec = map.get(h.kingdomId);
      if (rec) rec.houses++;
    }

    for (let i = 0; i < world.ports.length; i++) {
      const p = world.ports[i];
      const rec = map.get(p.kingdomId);
      if (rec) rec.ports++;
    }

    for (let i = 0; i < world.boats.length; i++) {
      const b = world.boats[i];
      const rec = map.get(b.kingdomId);
      if (rec) {
        rec.boats++;
        for (let j = 0; j < b.passengers.length; j++) {
          rec.pop++;
          if (b.passengers[j].role === 'soldier') rec.sol++;
        }
      }
    }

    // Sample every 2nd tile for super-fast territory centroid computation
    const terr = world.territory;
    for (let y = 0; y < WORLD_H; y += 2) {
      const row = y * WORLD_W;
      for (let x = 0; x < WORLD_W; x += 2) {
        const id = terr[row + x];
        if (id > 0) {
          const rec = map.get(id);
          if (rec) {
            rec.sumX += x;
            rec.sumY += y;
            rec.tCount++;
          }
        }
      }
    }

    for (const k of world.kingdoms) {
      const rec = map.get(k.id);
      if (!rec) continue;
      k.population = rec.pop;
      k.soldiers = rec.sol;
      k.houseCount = rec.houses;
      k.portCount = rec.ports;
      k.boatCount = rec.boats;
      k.territoryCount = rec.tCount * 4;
      if (rec.tCount > 0) {
        k.centerX = rec.sumX / rec.tCount;
        k.centerY = rec.sumY / rec.tCount;
      }
    }
  }
}
