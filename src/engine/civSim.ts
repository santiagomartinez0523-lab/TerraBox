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
  Alliance,
  AllianceReason,
  Boat,
  BuildingKind,
  House,
  InspectionData,
  Kingdom,
  Port,
  RaceId,
  TileType,
  TRAIT_SPECS,
  UnitTrait,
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
  onBannerEvent: (text: string, accent: string, x?: number, y?: number, isDisaster?: boolean) => void;
  onFireArrow: (
    sx: number,
    sy: number,
    tx: number,
    ty: number,
    color: string,
    damage: number,
    attackerKingdomId: number,
    targetKind: 'unit' | 'creature',
    targetId: number,
    attackerEntityId?: number
  ) => void;
  onForgeSparks: (x: number, y: number, isCampfire?: boolean) => void;
  onIgniteTile?: (tx: number, ty: number) => void;
  onUnitDied?: (x: number, y: number) => void;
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
  dwarf: ['Khaz', 'Dur', 'Thor', 'Barak', 'Karaz', 'Grim', 'Iron', 'Bryn', 'Krag', 'Norn'],
};

const KINGDOM_SUFFIX: Record<RaceId, string[]> = {
  human: ['oria', 'gard', 'ia', 'heim', 'mar', 'land', 'hold', 'crest', 'vale', 'reach'],
  orc: ["'Thul", 'rak', 'maw', 'gor', 'grim', 'fang', 'ash', 'kosh', 'gath', 'skull'],
  elf: ['varis', 'alor', 'indra', 'wood', 'dell', 'wyn', 'thas', 'sari', 'veil', 'glade'],
  dwarf: ['dum', 'hold', 'deep', 'forge', 'delve', 'peak', 'anvil', 'heim', 'hall', 'crag'],
};

const UNIT_NAMES: Record<RaceId, string[]> = {
  human: ['Alaric', 'Elena', 'Rowan', 'Lyra', 'Gideon', 'Clara', 'Bram', 'Mira', 'Cedric', 'Nora', 'Toren', 'Vera'],
  orc: ['Grom', 'Ugra', 'Korg', 'Zara', 'Thokk', 'Morg', 'Ruk', 'Vex', 'Drak', 'Brug', 'Skag', 'Nok'],
  elf: ['Aelar', 'Sylva', 'Faelan', 'Lirael', 'Theron', 'Elowen', 'Caelum', 'Nia', 'Vaelen', 'Aira', 'Orin', 'Sera'],
  dwarf: ['Thorin', 'Balin', 'Dwalin', 'Brog', 'Helga', 'Durin', 'Gimli', 'Astrid', 'Bori', 'Kili', 'Thrain', 'Runa'],
};

const RACE_STATS: Record<
  RaceId,
  { hp: number; damage: number; speed: number; soldierRatio: number; woodCost: number; armor: number }
> = {
  human: { hp: 105, damage: 14, speed: 5.9, soldierRatio: 0.45, woodCost: 17, armor: 0.08 },
  orc: { hp: 175, damage: 27, speed: 5.3, soldierRatio: 0.68, woodCost: 15, armor: 0.12 },
  elf: { hp: 94, damage: 16, speed: 7.6, soldierRatio: 0.46, woodCost: 16, armor: 0.05 },
  dwarf: { hp: 155, damage: 19, speed: 4.8, soldierRatio: 0.5, woodCost: 17, armor: 0.36 },
};

const RACE_MAX_AGE: Record<RaceId, [number, number]> = {
  human: [64, 86],
  orc: [46, 64],
  dwarf: [96, 132],
  elf: [145, 192],
};

const ALLIANCE_NAMES: string[] = [
  'Pacto del Alba',
  'Liga de Acero',
  'Coalición del Norte',
  'Alianza de Escudos',
  'Hermandad del Sol',
  'Pacto de Ceniza',
  'Liga de la Corona',
  'Guardia Unida',
  'Pacto de Hierro',
  'Alianza Estelar',
];

const ALLIANCE_COLORS: string[] = [
  '#38bdf8',
  '#f8d264',
  '#a3e635',
  '#c084fc',
  '#2dd4bf',
];

function hasTrait(u: WorldEntity, trait: UnitTrait): boolean {
  return Boolean(u.traits && u.traits.includes(trait));
}

const MAX_WORLD_UNITS = 340;
const MAX_HOUSES_PER_KINGDOM = 24;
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
    tile === TileType.ASH ||
    tile === TileType.ROAD ||
    tile === TileType.WHEAT ||
    tile === TileType.ENCHANTED ||
    tile === TileType.DESERT ||
    tile === TileType.SWAMP
  );
}

export function isFertileFoundingLand(tile: TileType): boolean {
  return (
    tile === TileType.GRASS ||
    tile === TileType.SOIL ||
    tile === TileType.FOREST ||
    tile === TileType.ROAD ||
    tile === TileType.WHEAT ||
    tile === TileType.ENCHANTED ||
    tile === TileType.DESERT ||
    tile === TileType.SWAMP
  );
}

function isHarvestableTreeTile(tile: TileType, treeStage: number): boolean {
  if (treeStage <= 0) return false;
  if (tile === TileType.FOREST || tile === TileType.ENCHANTED || tile === TileType.SWAMP) {
    return true;
  }
  // Desert only yields wood from oasis palms (stage 3), not cacti (1..2)
  return tile === TileType.DESERT && treeStage === 3;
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
  private nextAllianceId = 1;
  private nextEntityId = 1;
  private nextHouseId = 1;
  private nextPortId = 1;
  private nextBoatId = 1;
  private diplomacyAccum = 0;
  private houseAccum = 0;
  private portAccum = 0;
  private islandRefreshAccum = 0;
  private islandMap = new Uint16Array(200 * 140);
  private islandDirty = true;

  private ensureIslandMapSize(world: WorldData): void {
    const needed = world.width * world.height;
    if (this.islandMap.length !== needed) {
      this.islandMap = new Uint16Array(needed);
      this.islandDirty = true;
    }
  }

  public reset(): void {
    this.nextKingdomId = 1;
    this.nextAllianceId = 1;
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
    let maxA = 0;
    let maxH = 0;
    let maxE = 0;
    let maxP = 0;
    let maxB = 0;
    for (const k of world.kingdoms) if (k.id > maxK) maxK = k.id;
    for (const a of world.alliances) if (a.id > maxA) maxA = a.id;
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
    this.nextAllianceId = maxA + 1;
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

  private pickAllianceName(world: WorldData): string {
    const used = new Set(world.alliances.map((a) => a.name));
    const available = ALLIANCE_NAMES.filter((n) => !used.has(n));
    const pool = available.length > 0 ? available : ALLIANCE_NAMES;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  private pickUnitName(race: RaceId): string {
    const list = UNIT_NAMES[race];
    return list[Math.floor(Math.random() * list.length)];
  }

  private pickKingdomColor(
    world: WorldData,
    avoidColor?: string
  ): { hex: string; rgb: [number, number, number] } {
    const used = new Set(world.kingdoms.map((k) => k.color));
    if (avoidColor) used.add(avoidColor);
    const available = KINGDOM_PALETTE.filter((c) => !used.has(c.hex));
    if (available.length > 0) {
      return available[Math.floor(Math.random() * available.length)];
    }
    const fallback = KINGDOM_PALETTE.filter((c) => c.hex !== avoidColor);
    const pool = fallback.length > 0 ? fallback : KINGDOM_PALETTE;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  public getKingdom(world: WorldData, id: number): Kingdom | undefined {
    for (let i = 0; i < world.kingdoms.length; i++) {
      if (world.kingdoms[i].id === id) return world.kingdoms[i];
    }
    return undefined;
  }

  public getAlliance(world: WorldData, id: number | undefined): Alliance | undefined {
    if (id === undefined) return undefined;
    for (let i = 0; i < world.alliances.length; i++) {
      if (world.alliances[i].id === id) return world.alliances[i];
    }
    return undefined;
  }

  private areAllied(world: WorldData, a: Kingdom, b: Kingdom): boolean {
    if (a.allianceId === undefined || b.allianceId === undefined) return false;
    return a.allianceId === b.allianceId && Boolean(this.getAlliance(world, a.allianceId));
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
    const pitch =
      race === 'human' ? 500 : race === 'orc' ? 320 : race === 'elf' ? 640 : 275;

    for (let i = 0; i < count; i++) {
      if (world.entities.length >= MAX_WORLD_UNITS) break;

      let sx = cx;
      let sy = cy;
      if (i > 0 && spreadRadius > 0) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * Math.min(spreadRadius, 5.5);
        sx = Math.max(1, Math.min(world.width - 2, Math.round(cx + Math.cos(a) * r)));
        sy = Math.max(1, Math.min(world.height - 2, Math.round(cy + Math.sin(a) * r)));
      }

      const idx = sy * world.width + sx;
      const tile = world.tiles[idx] as TileType;
      // Dwarves can also be spawned right on mountain foothills (nudged to adjacent land if needed)
      if (!isHabitableLand(tile) && !(race === 'dwarf' && tile === TileType.MOUNTAIN)) continue;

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
        if (x < 0 || x >= world.width || y < 0 || y >= world.height) continue;
        if (isFertileFoundingLand(world.tiles[y * world.width + x] as TileType)) return true;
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
    const tileOwner = world.territory[y * world.width + x];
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

    // Dwarves prefer anchoring their capital right beside nearby mountains if available!
    let capX = cx;
    let capY = cy;
    if (race === 'dwarf') {
      const mtnSite = this.findNearestMountainFoothill(world, cx, cy, 8);
      if (mtnSite) {
        capX = mtnSite.x;
        capY = mtnSite.y;
      }
    }

    const col = this.pickKingdomColor(world);
    const kingdom: Kingdom = {
      id,
      name: this.pickKingdomName(world, race),
      race,
      color: col.hex,
      rgb: col.rgb,
      capitalX: capX,
      capitalY: capY,
      centerX: capX,
      centerY: capY,
      foundedYear: Math.floor(currentYear),
      wood: 14,
      population: 0,
      soldiers: 0,
      houseCount: 0,
      portCount: 0,
      boatCount: 0,
      hasBuiltPort: false,
      territoryCount: 0,
      enemies: [],
      warCooldown: race === 'orc' ? 4 : 8,
      loyalty: 100,
      rebellionCooldown: 20,
    };

    world.kingdoms.push(kingdom);

    // Claim initial circular territory
    this.claimTerritory(world, kingdom.id, capX, capY, 7.4, false, cb);

    // Build starter Town Hall (level 2)
    this.placeHouse(world, kingdom, capX, capY, 2, cb, 'hall');

    // Race-specific founding flourish!
    if (race === 'human') {
      this.plantHumanWheat(world, kingdom, capX, capY, cb, 4);
    } else if (race === 'elf') {
      this.plantElfTrees(world, capX, capY, cb, 6);
    } else if (race === 'dwarf') {
      this.paveDwarfPlaza(world, capX, capY, cb);
    } else if (race === 'orc') {
      const totemSite = this.findHouseBuildSite(world, kingdom, capX, capY);
      if (totemSite) {
        this.placeHouse(world, kingdom, totemSite.x, totemSite.y, 1, cb, 'totem');
      }
    }

    soundEngine.playKingdomFounded();
    cb.onDiplomacyWave(capX + 0.5, capY + 0.5, kingdom.color, 9.5);
    cb.onBannerEvent(`Se fundó el Reino de ${kingdom.name}`, kingdom.color, capX + 0.5, capY + 0.5);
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
    const maxX = Math.min(world.width - 1, cx + rCeil);
    const minY = Math.max(0, cy - rCeil);
    const maxY = Math.min(world.height - 1, cy + rCeil);
    const rSq = radius * radius;
    let changed = false;

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      const row = y * world.width;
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
    level: 1 | 2 | 3,
    cb: CivCallbacks,
    kind: BuildingKind = level === 2 ? 'hall' : 'house'
  ): House {
    const idx = ty * world.width + tx;
    // Elves integrate treehouses WITH forest trees instead of cutting them down!
    if (kingdom.race === 'elf') {
      if (world.tiles[idx] === TileType.GRASS || world.tiles[idx] === TileType.SOIL) {
        world.tiles[idx] = TileType.FOREST;
        world.trees[idx] = 2;
        cb.onTileModified(tx, ty, tx, ty);
      }
    } else if (world.tiles[idx] === TileType.FOREST && world.trees[idx] > 0) {
      world.trees[idx] = 0;
      cb.onTileModified(tx, ty, tx, ty);
    }

    const baseHp =
      kind === 'castle'
        ? 460
        : kind === 'hall'
        ? 240
        : kind === 'watchtower' || kind === 'barracks' || kind === 'forge' || kind === 'statue'
        ? 230
        : kind === 'totem'
        ? 160
        : level === 3
        ? 250
        : level === 2
        ? 175
        : 120;
    // Dwarven stone & bronze buildings are extraordinarily durable!
    const maxHp = Math.round(baseHp * (kingdom.race === 'dwarf' ? 1.6 : 1.0));

    // Find nearest existing friendly building BEFORE pushing so Humans & Dwarves can pave roads to it
    let nearestOther: House | null = null;
    let nearestD = 26;
    if (kingdom.race === 'human' || kingdom.race === 'dwarf') {
      for (let i = 0; i < world.houses.length; i++) {
        const other = world.houses[i];
        if (other.kingdomId !== kingdom.id) continue;
        const d = Math.hypot(other.x - tx, other.y - ty);
        if (d > 1 && d < nearestD) {
          nearestD = d;
          nearestOther = other;
        }
      }
    }

    const house: House = {
      id: this.nextHouseId++,
      kingdomId: kingdom.id,
      race: kingdom.race,
      x: tx,
      y: ty,
      level,
      kind,
      age: 0,
      hp: maxHp,
      maxHp,
      birthTimer: 4 + Math.random() * 4,
      attackCooldown: 0,
      sparkTimer: 0.6 + Math.random() * 1.4,
      loyalty: 100,
    };
    world.houses.push(house);

    const claimR =
      kind === 'castle'
        ? 9.2
        : kind === 'hall' || kind === 'barracks' || kind === 'statue'
        ? 7.8
        : kind === 'watchtower'
        ? 7.2
        : 6.2;
    this.claimTerritory(world, kingdom.id, tx, ty, claimR, false, cb);

    // Pave roads connecting Human & Dwarf buildings!
    if (nearestOther) {
      this.carveRoadBetween(world, tx, ty, nearestOther.x, nearestOther.y, cb);
    }
    if (kingdom.race === 'dwarf') {
      this.paveDwarfPlaza(world, tx, ty, cb);
    } else if (kingdom.race === 'elf') {
      this.plantElfTrees(world, tx, ty, cb, 3);
    }

    cb.onBuildDust(tx + 0.5, ty + 0.5, kingdom.color);
    return house;
  }

  private createUnit(
    world: WorldData,
    kingdom: Kingdom,
    wx: number,
    wy: number,
    currentYear: number,
    forceSoldier = false
  ): WorldEntity {
    const stats = RACE_STATS[kingdom.race];
    const hasBarracks =
      kingdom.race === 'orc' &&
      world.houses.some((h) => h.kingdomId === kingdom.id && h.kind === 'barracks');
    const ratio = hasBarracks ? Math.min(0.84, stats.soldierRatio + 0.14) : stats.soldierRatio;
    const isSoldier = forceSoldier || (kingdom.population >= 3 && Math.random() < ratio);
    const hpBoost = isSoldier ? 1.25 : 1.0;
    const dmgBoost = isSoldier ? 1.35 : 0.85;
    let maxHp = Math.round(stats.hp * hpBoost);
    let damage = Math.round(stats.damage * dmgBoost);
    const unitArmor = Math.min(0.5, stats.armor + (isSoldier ? 0.08 : 0));

    // Roll rare innate hero traits at birth
    const traits: UnitTrait[] = [];
    if (Math.random() < 0.045) {
      traits.push('giant');
      maxHp = Math.round(maxHp * 1.55);
      damage = Math.round(damage * 1.25);
    }
    if (Math.random() < 0.035) {
      traits.push('blessed');
      maxHp = Math.round(maxHp * 1.2);
      damage = Math.round(damage * 1.2);
    }
    if (Math.random() < 0.035) {
      traits.push('pyromaniac');
    }
    if (Math.random() < 0.022) {
      traits.push('immortal');
    }

    const [minAge, maxAge] = RACE_MAX_AGE[kingdom.race];
    const lifespan = minAge + Math.floor(Math.random() * (maxAge - minAge + 1));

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
      damage,
      speed: stats.speed * (0.9 + Math.random() * 0.2),
      birthYear: Math.floor(currentYear),
      maxAge: lifespan,
      isKing: false,
      traits,
      kills: 0,
      activity: 'wander',
      targetX: wx,
      targetY: wy,
      aiTimer: Math.random() * 0.6,
      walkPhase: Math.random() * Math.PI * 2,
      facing: Math.random() > 0.5 ? 1 : -1,
      attackCooldown: 0,
      hitFlash: 0,
      armor: unitArmor,
    };

    world.entities.push(unit);
    kingdom.population++;
    if (isSoldier) kingdom.soldiers++;

    // Crown starter King immediately if kingdom has no ruler yet
    if (kingdom.kingId === undefined) {
      unit.isKing = true;
      unit.maxHp = Math.round(unit.maxHp * 1.18);
      unit.hp = unit.maxHp;
      kingdom.kingId = unit.id;
    }

    return unit;
  }

  private grantTrait(u: WorldEntity, trait: UnitTrait): boolean {
    if (!u.traits) u.traits = [];
    if (u.traits.includes(trait)) return false;
    u.traits.push(trait);
    if (trait === 'veteran') {
      const bonusHp = Math.round(u.maxHp * 0.35);
      u.maxHp += bonusHp;
      u.hp = Math.min(u.maxHp, u.hp + bonusHp);
      u.damage = Math.round(u.damage * 1.35);
    } else if (trait === 'giant') {
      const bonusHp = Math.round(u.maxHp * 0.55);
      u.maxHp += bonusHp;
      u.hp = Math.min(u.maxHp, u.hp + bonusHp);
      u.damage = Math.round(u.damage * 1.25);
    } else if (trait === 'blessed') {
      const bonusHp = Math.round(u.maxHp * 0.2);
      u.maxHp += bonusHp;
      u.hp = Math.min(u.maxHp, u.hp + bonusHp);
      u.damage = Math.round(u.damage * 1.2);
    }
    return true;
  }

  public blessUnit(u: WorldEntity): void {
    u.madness = false;
    this.grantTrait(u, 'blessed');
    u.hp = u.maxHp;
    u.shieldTimer = 25;
  }

  public cureZombieAt(
    world: WorldData,
    x: number,
    y: number,
    currentYear: number,
    cb: CivCallbacks
  ): boolean {
    if (world.entities.length >= MAX_WORLD_UNITS) return false;
    const tx = Math.max(2, Math.min(world.width - 3, Math.floor(x)));
    const ty = Math.max(2, Math.min(world.height - 3, Math.floor(y)));
    let targetKingdom: Kingdom | undefined;
    let bestD = Infinity;
    for (let i = 0; i < world.kingdoms.length; i++) {
      const k = world.kingdoms[i];
      if (k.population <= 0) continue;
      const d = Math.hypot(k.centerX + 0.5 - x, k.centerY + 0.5 - y);
      if (d < bestD) {
        bestD = d;
        targetKingdom = k;
      }
    }
    if (!targetKingdom) {
      const spawned = this.spawnUnitsAt(world, 'human', tx, ty, 1, 0, currentYear, cb);
      if (spawned > 0) {
        const newest = world.entities[world.entities.length - 1];
        if (newest) this.blessUnit(newest);
        return true;
      }
      return false;
    }
    const unit = this.createUnit(world, targetKingdom, x, y, currentYear, false);
    this.blessUnit(unit);
    world.entities.push(unit);
    this.recomputeKingdomMetrics(world);
    return true;
  }

  public recordKillByEntityId(
    world: WorldData,
    entityId: number | undefined,
    cb: CivCallbacks
  ): void {
    if (entityId === undefined) return;
    const killer = world.entities.find((e) => e.id === entityId);
    if (killer && killer.hp > 0) {
      this.recordUnitKill(world, killer, cb);
    }
  }

  private recordUnitKill(world: WorldData, killer: WorldEntity, cb: CivCallbacks): void {
    killer.kills = (killer.kills ?? 0) + 1;
    // Earn Veteran trait after 3 kills or surviving a close battle with >= 2 kills
    const closeCall = killer.hp > 0 && killer.hp < killer.maxHp * 0.45 && killer.kills >= 2;
    if ((killer.kills >= 3 || closeCall) && this.grantTrait(killer, 'veteran')) {
      cb.onBuildDust(killer.x, killer.y, '#fb923c');
    }
    // Legendary warriors with >= 8 kills have a chance to ascend to Immortal
    if (killer.kills >= 8 && Math.random() < 0.22 && this.grantTrait(killer, 'immortal')) {
      const k = this.getKingdom(world, killer.kingdomId);
      cb.onDiplomacyWave(killer.x, killer.y, '#38bdf8', 5.5);
      cb.onBannerEvent(
        `${killer.name}${k ? ` (${k.name})` : ''} alcanzó la inmortalidad en combate`,
        '#38bdf8',
        killer.x,
        killer.y
      );
    }
  }

  private findKingdomKing(world: WorldData, kingdom: Kingdom): WorldEntity | undefined {
    if (kingdom.kingId === undefined) return undefined;
    for (let i = 0; i < world.entities.length; i++) {
      const u = world.entities[i];
      if (u.id === kingdom.kingId && u.kingdomId === kingdom.id && u.hp > 0) {
        return u;
      }
    }
    for (let i = 0; i < world.boats.length; i++) {
      const b = world.boats[i];
      if (b.kingdomId !== kingdom.id) continue;
      for (let j = 0; j < b.passengers.length; j++) {
        const p = b.passengers[j];
        if (p.id === kingdom.kingId && p.hp > 0) return p;
      }
    }
    return undefined;
  }

  private ensureKingdomKing(
    world: WorldData,
    kingdom: Kingdom,
    cb: CivCallbacks,
    announceSuccession = true
  ): WorldEntity | undefined {
    const existing = this.findKingdomKing(world, kingdom);
    if (existing) {
      existing.isKing = true;
      return existing;
    }

    const hadKingBefore = kingdom.kingId !== undefined;

    // Collect all living candidates (land + embarked passengers)
    const candidates: WorldEntity[] = [];
    for (let i = 0; i < world.entities.length; i++) {
      const u = world.entities[i];
      if (u.kingdomId === kingdom.id && u.hp > 0) {
        u.isKing = false;
        candidates.push(u);
      }
    }
    for (let i = 0; i < world.boats.length; i++) {
      const b = world.boats[i];
      if (b.kingdomId !== kingdom.id) continue;
      for (let j = 0; j < b.passengers.length; j++) {
        const p = b.passengers[j];
        if (p.hp > 0) {
          p.isKing = false;
          candidates.push(p);
        }
      }
    }

    if (candidates.length === 0) {
      kingdom.kingId = undefined;
      return undefined;
    }

    // Merit-based succession: strongest veteran or hero in the kingdom inherits the crown!
    let best = candidates[0];
    let bestScore = -1;
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const traits = c.traits ?? [];
      const score =
        (c.kills ?? 0) * 18 +
        (traits.includes('veteran') ? 28 : 0) +
        (traits.includes('giant') ? 22 : 0) +
        (traits.includes('blessed') ? 20 : 0) +
        (traits.includes('immortal') ? 16 : 0) +
        (traits.includes('pyromaniac') ? 8 : 0) +
        (c.role === 'soldier' ? 12 : 0) +
        c.maxHp * 0.14;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }

    best.isKing = true;
    best.maxHp = Math.round(best.maxHp * 1.15);
    best.hp = Math.min(best.maxHp, best.hp + Math.round(best.maxHp * 0.25));
    kingdom.kingId = best.id;

    // Record notable coronations in the World Chronicle without spamming tiny newborn realms
    const hasHeroicRecord = (best.kills ?? 0) >= 2 || (best.traits && best.traits.length > 0);
    if (announceSuccession && hadKingBefore && (hasHeroicRecord || kingdom.population >= 6)) {
      const traitNote =
        best.traits && best.traits.length > 0
          ? ` (${TRAIT_SPECS[best.traits[0]].label})`
          : '';
      cb.onDiplomacyWave(best.x, best.y, '#f8d264', 7.5);
      cb.onBannerEvent(
        `${best.name}${traitNote} fue coronado Rey de ${kingdom.name}`,
        '#f8d264',
        best.x,
        best.y
      );
    }

    return best;
  }

  // ---- Cultural Architecture & Terraforming Helpers ----

  private carveRoadBetween(
    world: WorldData,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    cb: CivCallbacks
  ): void {
    const w = world.width;
    const h = world.height;
    let cx = x0;
    let cy = y0;
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;
    let steps = 0;

    // Clean orthogonal L-shaped cobblestone street (classic WorldBox grid aesthetic!)
    const horizFirst = ((x0 + y0) & 1) === 0;
    while ((cx !== x1 || cy !== y1) && steps < 48) {
      steps++;
      if (horizFirst) {
        if (cx !== x1) cx += cx < x1 ? 1 : -1;
        else if (cy !== y1) cy += cy < y1 ? 1 : -1;
      } else {
        if (cy !== y1) cy += cy < y1 ? 1 : -1;
        else if (cx !== x1) cx += cx < x1 ? 1 : -1;
      }
      if (cx < 1 || cx >= w - 1 || cy < 1 || cy >= h - 1) break;
      const idx = cy * w + cx;
      const tile = world.tiles[idx] as TileType;
      if (
        tile === TileType.GRASS ||
        tile === TileType.SOIL ||
        tile === TileType.SAND ||
        tile === TileType.ASH ||
        (tile === TileType.FOREST && world.trees[idx] === 0)
      ) {
        world.tiles[idx] = TileType.ROAD;
        world.trees[idx] = 0;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
      }
    }

    if (maxX >= minX && maxY >= minY) {
      cb.onTileModified(minX, minY, maxX, maxY);
    }
  }

  private paveDwarfPlaza(world: WorldData, cx: number, cy: number, cb: CivCallbacks): void {
    const w = world.width;
    const h = world.height;
    let changed = false;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (Math.abs(dx) + Math.abs(dy) > 1) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (x < 1 || x >= w - 1 || y < 1 || y >= h - 1) continue;
        const idx = y * w + x;
        const tile = world.tiles[idx] as TileType;
        if (tile === TileType.GRASS || tile === TileType.SOIL || tile === TileType.SAND || tile === TileType.FOREST) {
          world.tiles[idx] = TileType.ROAD;
          world.trees[idx] = 0;
          changed = true;
        }
      }
    }
    if (changed) {
      cb.onTileModified(Math.max(0, cx - 1), Math.max(0, cy - 1), Math.min(w - 1, cx + 1), Math.min(h - 1, cy + 1));
    }
  }

  private plantHumanWheat(
    world: WorldData,
    kingdom: Kingdom,
    cx: number,
    cy: number,
    cb: CivCallbacks,
    maxTiles = 3
  ): void {
    const w = world.width;
    const h = world.height;
    // Pick a neat 2x2 farm patch offset from the house so villages develop golden crop plots!
    const angle = Math.random() * Math.PI * 2;
    const dist = 2.4 + Math.random() * 3.8;
    const px = Math.round(cx + Math.cos(angle) * dist);
    const py = Math.round(cy + Math.sin(angle) * dist);
    let planted = 0;
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;

    for (let dy = 0; dy <= 1 && planted < maxTiles; dy++) {
      for (let dx = 0; dx <= 1 && planted < maxTiles; dx++) {
        const x = px + dx;
        const y = py + dy;
        if (x < 2 || x >= w - 2 || y < 2 || y >= h - 2) continue;
        const idx = y * w + x;
        const owner = world.territory[idx];
        if (owner !== kingdom.id && owner !== 0) continue;
        const tile = world.tiles[idx] as TileType;
        if (tile !== TileType.GRASS && tile !== TileType.SOIL) continue;
        // Avoid planting directly underneath a building
        if (world.houses.some((hs) => Math.abs(hs.x - x) <= 1 && Math.abs(hs.y - y) <= 1)) continue;

        world.tiles[idx] = TileType.WHEAT;
        world.trees[idx] = 0;
        planted++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (planted > 0) {
      cb.onTileModified(minX, minY, maxX, maxY);
    }
  }

  private plantElfTrees(
    world: WorldData,
    cx: number,
    cy: number,
    cb: CivCallbacks,
    count = 3
  ): void {
    const w = world.width;
    const h = world.height;
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;
    let planted = 0;

    for (let attempt = 0; attempt < count * 4 && planted < count; attempt++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.4 + Math.random() * 5.2;
      const x = Math.round(cx + Math.cos(a) * r);
      const y = Math.round(cy + Math.sin(a) * r);
      if (x < 1 || x >= w - 1 || y < 1 || y >= h - 1) continue;
      const idx = y * w + x;
      const tile = world.tiles[idx] as TileType;
      if (tile === TileType.GRASS || tile === TileType.SOIL || (tile === TileType.FOREST && world.trees[idx] === 0)) {
        world.tiles[idx] = TileType.FOREST;
        world.trees[idx] = Math.random() < 0.72 ? 2 : 3;
        planted++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }

    if (planted > 0) {
      cb.onTileModified(minX, minY, maxX, maxY);
    }
  }

  private isNearMountain(world: WorldData, x: number, y: number, radius = 5): boolean {
    const w = world.width;
    const h = world.height;
    const minX = Math.max(0, x - radius);
    const maxX = Math.min(w - 1, x + radius);
    const minY = Math.max(0, y - radius);
    const maxY = Math.min(h - 1, y + radius);
    for (let yy = minY; yy <= maxY; yy += 2) {
      const row = yy * w;
      for (let xx = minX; xx <= maxX; xx += 2) {
        const t = world.tiles[row + xx] as TileType;
        if (t === TileType.MOUNTAIN || t === TileType.SNOW) return true;
      }
    }
    return false;
  }

  private findNearestMountainFoothill(
    world: WorldData,
    cx: number,
    cy: number,
    maxR: number
  ): { x: number; y: number } | null {
    const w = world.width;
    const h = world.height;
    let best: { x: number; y: number } | null = null;
    let bestScore = Infinity;

    for (let dy = -maxR; dy <= maxR; dy++) {
      for (let dx = -maxR; dx <= maxR; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 3 || x >= w - 3 || y < 3 || y >= h - 3) continue;
        const tile = world.tiles[y * w + x] as TileType;
        if (!isFertileFoundingLand(tile) && tile !== TileType.SAND) continue;
        if (world.territory[y * w + x] !== 0) continue;
        // Must touch a mountain tile within 2 tiles!
        let touchesMtn = false;
        for (let my = -2; my <= 2 && !touchesMtn; my++) {
          for (let mx = -2; mx <= 2 && !touchesMtn; mx++) {
            const mt = world.tiles[(y + my) * w + (x + mx)] as TileType;
            if (mt === TileType.MOUNTAIN) touchesMtn = true;
          }
        }
        if (!touchesMtn) continue;
        const d = dx * dx + dy * dy;
        if (d < bestScore) {
          bestScore = d;
          best = { x, y };
        }
      }
    }
    return best;
  }

  private countNearbyWheat(world: WorldData, cx: number, cy: number, radius = 5): number {
    const w = world.width;
    const h = world.height;
    const minX = Math.max(0, cx - radius);
    const maxX = Math.min(w - 1, cx + radius);
    const minY = Math.max(0, cy - radius);
    const maxY = Math.min(h - 1, cy + radius);
    let count = 0;
    for (let y = minY; y <= maxY; y++) {
      const row = y * w;
      for (let x = minX; x <= maxX; x++) {
        if (world.tiles[row + x] === TileType.WHEAT) count++;
      }
    }
    return count;
  }

  // ---- Divine Diplomacy Powers ----

  public declareWar(
    world: WorldData,
    a: Kingdom,
    b: Kingdom,
    cb: CivCallbacks,
    silent = false
  ): boolean {
    if (a.id === b.id) return false;
    if (a.enemies.includes(b.id)) return false;

    // If they were in the same alliance and war is forced, break alliance membership for aggressor
    if (this.areAllied(world, a, b)) {
      const alliance = this.getAlliance(world, a.allianceId);
      if (alliance) {
        alliance.memberIds = alliance.memberIds.filter((mid) => mid !== a.id);
      }
      a.allianceId = undefined;
    }

    a.enemies.push(b.id);
    if (!b.enemies.includes(a.id)) b.enemies.push(a.id);

    if (!silent) {
      soundEngine.playWarHorn();
      cb.onDiplomacyWave(a.centerX + 0.5, a.centerY + 0.5, '#ef4444', 12);
      cb.onDiplomacyWave(b.centerX + 0.5, b.centerY + 0.5, '#ef4444', 12);
      cb.onBannerEvent(
        `¡Guerra entre ${a.name} y ${b.name}!`,
        '#ef4444',
        (a.centerX + b.centerX) * 0.5 + 0.5,
        (a.centerY + b.centerY) * 0.5 + 0.5
      );
    }

    // Mutual defense: allies of a or b join the war against the external aggressor
    this.callAlliesToWar(world, a, b);
    this.callAlliesToWar(world, b, a);
    return true;
  }

  private callAlliesToWar(world: WorldData, defender: Kingdom, aggressor: Kingdom): void {
    const alliance = this.getAlliance(world, defender.allianceId);
    if (!alliance) return;
    for (let i = 0; i < alliance.memberIds.length; i++) {
      const allyId = alliance.memberIds[i];
      if (allyId === defender.id || allyId === aggressor.id) continue;
      const ally = this.getKingdom(world, allyId);
      if (!ally) continue;
      if (!ally.enemies.includes(aggressor.id)) ally.enemies.push(aggressor.id);
      if (!aggressor.enemies.includes(ally.id)) aggressor.enemies.push(ally.id);
    }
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
      cb.onBannerEvent(`${clicked.name} firmó la paz`, '#f8d264', clicked.centerX + 0.5, clicked.centerY + 0.5);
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
        cb.onBannerEvent('Paz declarada en todo el mundo', '#f8d264', tx + 0.5, ty + 0.5);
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
    const tid =
      tx >= 0 && tx < world.width && ty >= 0 && ty < world.height
        ? world.territory[ty * world.width + tx]
        : 0;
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
    if (tx >= 0 && tx < world.width && ty >= 0 && ty < world.height) {
      const tid = world.territory[ty * world.width + tx];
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
    const alliance = k ? this.getAlliance(world, k.allianceId) : undefined;
    const allyNames = alliance && k
      ? alliance.memberIds
          .filter((mid) => mid !== k.id)
          .map((mid) => this.getKingdom(world, mid)?.name)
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
      isKing: Boolean(u.isKing || (k && k.kingId === u.id)),
      traits: u.traits ? [...u.traits] : [],
      kills: u.kills ?? 0,
      kingdomId: u.kingdomId,
      kingdomName: k?.name ?? 'Nómada',
      kingdomColor: k?.color ?? '#94a3b8',
      loyalty: k ? Math.round(k.loyalty ?? 100) : undefined,
      allianceName: alliance?.name,
      allianceColor: alliance?.color,
      allyNames,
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
    const king = this.findKingdomKing(world, k);
    const alliance = this.getAlliance(world, k.allianceId);
    const allyNames = alliance
      ? alliance.memberIds
          .filter((mid) => mid !== k.id)
          .map((mid) => this.getKingdom(world, mid)?.name)
          .filter((n): n is string => Boolean(n))
      : [];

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
      kingId: king?.id,
      kingName: king?.name,
      traits: king?.traits ? [...king.traits] : undefined,
      kills: king?.kills ?? 0,
      loyalty: Math.round(k.loyalty ?? 100),
      allianceName: alliance?.name,
      allianceColor: alliance?.color,
      allyNames,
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

  public update(
    world: WorldData,
    dt: number,
    simSpeed: number,
    currentYear: number,
    cb: CivCallbacks,
    autoWars = true,
    rebellionsEnabled = true
  ): void {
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
        const nx = Math.max(1, Math.min(world.width - 2, u.x + u.vx * dt));
        const ny = Math.max(1, Math.min(world.height - 2, u.y + u.vy * dt));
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

    this.ensureIslandMapSize(world);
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
      this.updateDiplomacyAndConquests(world, step, currentYear, cb, autoWars, rebellionsEnabled);
    }
  }

  private updateUnits(world: WorldData, dt: number, currentYear: number, cb: CivCallbacks): void {
    const entities = world.entities;
    const { tiles, trees, fire } = world;

    for (let i = entities.length - 1; i >= 0; i--) {
      const u = entities[i];
      if (u.hp <= 0) {
        cb.onUnitDied?.(u.x, u.y);
        entities.splice(i, 1);
        continue;
      }

      const tx = Math.max(0, Math.min(world.width - 1, Math.floor(u.x)));
      const ty = Math.max(0, Math.min(world.height - 1, Math.floor(u.y)));
      const idx = ty * world.width + tx;
      const tile = tiles[idx] as TileType;

      // Natural old-age mortality (Immortal units never die of old age!)
      if (!hasTrait(u, 'immortal')) {
        const maxAge = u.maxAge ?? RACE_MAX_AGE[u.race][1];
        if (currentYear - u.birthYear >= maxAge) {
          cb.onUnitDied?.(u.x, u.y);
          entities.splice(i, 1);
          continue;
        }
      }

      // Enchanted biome grants the Blessed trait to units walking upon it!
      if (tile === TileType.ENCHANTED && !hasTrait(u, 'blessed')) {
        if (this.grantTrait(u, 'blessed')) {
          cb.onBuildDust(u.x, u.y, '#fde047');
        }
      }

      // Blessed trait slowly regenerates health
      if (hasTrait(u, 'blessed') && u.hp < u.maxHp) {
        u.hp = Math.min(u.maxHp, u.hp + 2.8 * dt);
      }

      // Tick temporary divine shield duration
      if (u.shieldTimer && u.shieldTimer > 0) {
        u.shieldTimer = Math.max(0, u.shieldTimer - dt);
      }
      const selfShieldScale = u.shieldTimer && u.shieldTimer > 0 ? 0.5 : 1.0;

      // Environmental hazard damage (lava, fire, drowning in deep water; armor & shield help!)
      const envArmor = 1 - (u.armor ?? 0) * 0.55;
      if (tile === TileType.LAVA) {
        u.hp -= 55 * selfShieldScale * dt;
        u.hitFlash = 0.4;
      } else if (fire[idx] > 0) {
        // Pyromaniacs take reduced fire damage
        const pyroResist = hasTrait(u, 'pyromaniac') ? 0.3 : 1.0;
        u.hp -= 24 * envArmor * pyroResist * selfShieldScale * dt;
        u.hitFlash = 0.3;
      } else if (tile === TileType.DEEP_WATER) {
        u.hp -= 18 * selfShieldScale * dt;
      }

      if (u.hp <= 0) {
        cb.onUnitDied?.(u.x, u.y);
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

      const isElfArcher = u.race === 'elf' && u.role === 'soldier';

      // Check for nearby enemies if kingdom is at war, unit has Madness, or defending vs a mad unit!
      let engagedEnemy: WorldEntity | null = null;
      if (u.madness) {
        let bestD = 15;
        for (let j = 0; j < entities.length; j++) {
          const other = entities[j];
          if (other.id === u.id || other.hp <= 0) continue;
          const d = Math.hypot(other.x - u.x, other.y - u.y);
          if (d < bestD) {
            bestD = d;
            engagedEnemy = other;
          }
        }
      } else {
        const searchR = u.role === 'soldier' ? (isElfArcher ? 18 : 16) : 6.5;
        let bestD = searchR;
        const atWar = kingdom.enemies.length > 0;
        for (let j = 0; j < entities.length; j++) {
          const other = entities[j];
          if (other.id === u.id || other.hp <= 0) continue;
          const isWarEnemy =
            atWar && other.kingdomId !== u.kingdomId && kingdom.enemies.includes(other.kingdomId);
          const isMadThreat = Boolean(other.madness);
          if (!isWarEnemy && !isMadThreat) continue;
          const d = Math.hypot(other.x - u.x, other.y - u.y);
          const limit = isWarEnemy ? bestD : Math.min(bestD, 9.5);
          if (d < limit) {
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

        if (isElfArcher && dist > 2.2 && dist <= 10.8) {
          // Elf Archers loose ranged pixel arrows before melee!
          if (u.attackCooldown <= 0) {
            u.attackCooldown = 0.72;
            cb.onFireArrow(
              u.x,
              u.y - 0.5,
              engagedEnemy.x,
              engagedEnemy.y - 0.4,
              u.madness ? '#e879f9' : '#a7f3d0',
              u.damage * 0.92,
              kingdom.id,
              'unit',
              engagedEnemy.id,
              u.id
            );
            soundEngine.playBowTwang();
          }
        } else if (dist <= 1.85) {
          // Melee strike!
          if (u.attackCooldown <= 0) {
            u.attackCooldown =
              u.race === 'elf' ? 0.55 : u.race === 'orc' ? 0.72 : u.race === 'dwarf' ? 0.7 : 0.65;
            const armorScale = 1 - (engagedEnemy.armor ?? 0);
            const targetShield = engagedEnemy.shieldTimer && engagedEnemy.shieldTimer > 0 ? 0.5 : 1.0;
            const wasAlive = engagedEnemy.hp > 0;
            engagedEnemy.hp -= u.damage * armorScale * targetShield;
            engagedEnemy.hitFlash = 1;
            const push = dist > 0.01 ? 5.5 / dist : 3;
            engagedEnemy.vx += dx * push;
            engagedEnemy.vy += dy * push;

            // Pyromaniac trait: ignites fire under enemy ONLY during combat!
            if (hasTrait(u, 'pyromaniac') && Math.random() < 0.36) {
              cb.onIgniteTile?.(Math.floor(engagedEnemy.x), Math.floor(engagedEnemy.y));
            }

            if (wasAlive && engagedEnemy.hp <= 0) {
              this.recordUnitKill(world, u, cb);
            }

            const ek = this.getKingdom(world, engagedEnemy.kingdomId);
            cb.onCombatSparks(
              (u.x + engagedEnemy.x) * 0.5,
              (u.y + engagedEnemy.y) * 0.5,
              u.madness ? '#c084fc' : kingdom.color,
              ek?.color ?? '#ffffff'
            );
            soundEngine.playSwordClash();
          }
        } else {
          // Charge enemy (Elf archers stop at bow range)
          this.moveUnitToward(world, u, engagedEnemy.x, engagedEnemy.y, dt, true);
        }
        continue;
      }

      // Defend against hostile monsters (Zombies, Wolves, and Dragons)!
      // Wolves are peaceful with Elves, so Elves never hunt wolves.
      if (world.creatures.length > 0) {
        let monsterTarget: { idx: number; dist: number } | null = null;
        const maxRange = u.role === 'soldier' ? 19 : 6.5;

        for (let m = 0; m < world.creatures.length; m++) {
          const cr = world.creatures[m];
          if (cr.hp <= 0 || cr.kind === 'sheep') continue;
          if (cr.kind === 'wolf' && u.race === 'elf') continue;
          const isAerial = cr.kind === 'dragon' || cr.kind === 'ufo';
          if (isAerial && u.role !== 'soldier') continue;
          const limit =
            cr.kind === 'wolf' ? (u.role === 'soldier' ? 13 : 6) : maxRange;
          const d = Math.hypot(cr.x - u.x, cr.y - u.y);
          if (d < limit && (!monsterTarget || d < monsterTarget.dist)) {
            monsterTarget = { idx: m, dist: d };
          }
        }

        if (monsterTarget) {
          const cr = world.creatures[monsterTarget.idx];
          const isAerial = cr.kind === 'dragon' || cr.kind === 'ufo';
          u.activity = 'fight';
          const dx = cr.x - u.x;
          const dy = cr.y - u.y;
          const dist = monsterTarget.dist;
          if (dx !== 0) u.facing = dx > 0 ? 1 : -1;

          const archerRange = isAerial ? 13.5 : 10.8;
          if (isElfArcher && dist > 2.2 && dist <= archerRange) {
            if (u.attackCooldown <= 0) {
              u.attackCooldown = 0.68;
              cb.onFireArrow(
                u.x,
                u.y - 0.5,
                cr.x,
                isAerial ? cr.y - 1.5 : cr.y - 0.3,
                '#fde047',
                isAerial ? u.damage * 1.1 : u.damage * 0.95,
                kingdom.id,
                'creature',
                cr.id,
                u.id
              );
              soundEngine.playBowTwang();
            }
          } else {
            const strikeRange = isAerial ? 7.5 : 1.9;
            if (dist <= strikeRange) {
              if (u.attackCooldown <= 0) {
                u.attackCooldown =
                  u.race === 'elf' ? 0.52 : u.race === 'orc' ? 0.72 : u.race === 'dwarf' ? 0.68 : 0.64;
                const wasAlive = cr.hp > 0;
                cr.hp -= isAerial ? u.damage * 0.9 : u.damage;
                cr.hitFlash = 1;
                if (!isAerial) {
                  const push = dist > 0.01 ? 4.8 / dist : 2.5;
                  cr.vx += dx * push;
                  cr.vy += dy * push;
                }
                if (hasTrait(u, 'pyromaniac') && !isAerial && Math.random() < 0.32) {
                  cb.onIgniteTile?.(Math.floor(cr.x), Math.floor(cr.y));
                }
                if (wasAlive && cr.hp <= 0) {
                  this.recordUnitKill(world, u, cb);
                }
                cb.onCombatSparks(
                  isAerial ? cr.x : (u.x + cr.x) * 0.5,
                  isAerial ? cr.y - 1.5 : (u.y + cr.y) * 0.5,
                  kingdom.color,
                  cr.kind === 'zombie'
                    ? '#84cc16'
                    : cr.kind === 'ufo'
                    ? '#4ade80'
                    : cr.kind === 'dragon' || cr.kind === 'demon'
                    ? '#ffaa2b'
                    : cr.kind === 'skeleton'
                    ? '#c084fc'
                    : '#cbd5e1'
                );
                soundEngine.playSwordClash();
              }
            } else {
              this.moveUnitToward(world, u, cr.x, cr.y, dt, !isAerial);
            }
          }
          continue;
        }
      }

      // Boarding a transport boat at a friendly port (mad units refuse to board)!
      if (!u.madness && u.activity === 'board' && u.boardBoatId !== undefined) {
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
                (unitIsland === 0 || this.islandMap[p.landY * world.width + p.landX] === unitIsland)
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
              // Pyromaniac trait: ignites enemy houses during raids!
              if (hasTrait(u, 'pyromaniac') && Math.random() < 0.42) {
                cb.onIgniteTile?.(raided.x, raided.y);
              }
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
          !u.madness &&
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
              (unitIsland === 0 || this.islandMap[h.y * world.width + h.x] === unitIsland)
          );
          if (localHouse) {
            anchorX = localHouse.x + 0.5;
            anchorY = localHouse.y + 0.5;
          }
          const angle = Math.random() * Math.PI * 2;
          const dist = 2 + Math.random() * 8.5;
          u.targetX = Math.max(2, Math.min(world.width - 3, anchorX + Math.cos(angle) * dist));
          u.targetY = Math.max(2, Math.min(world.height - 3, anchorY + Math.sin(angle) * dist));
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
          const cIdx = cy * world.width + cx;
          if (isHarvestableTreeTile(tiles[cIdx] as TileType, trees[cIdx])) {
            kingdom.wood += kingdom.race === 'elf' ? 14 : kingdom.race === 'dwarf' ? 12 : 11;
            cb.onWoodChips(cx + 0.5, cy + 0.5);
            // Elves preserve the forest — they sustainably harvest without felling trees!
            if (kingdom.race !== 'elf') {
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
            this.placeHouse(world, kingdom, bx, by, 1, cb, 'house');
            kingdom.houseCount++;
            if (world.entities.length < MAX_WORLD_UNITS && Math.random() < 0.42) {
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

    // Terrain speed modifiers: paved roads speed up travel, deserts slow slightly, swamps bog down armies!
    const curTile = world.tiles[Math.floor(u.y) * world.width + Math.floor(u.x)] as TileType;
    const terrainMult =
      curTile === TileType.ROAD
        ? 1.22
        : curTile === TileType.DESERT
        ? 0.82
        : curTile === TileType.SWAMP
        ? 0.56
        : 1.0;

    const step = Math.min(dist, u.speed * terrainMult * dt);
    const nx = Math.max(1, Math.min(world.width - 2, u.x + (dx / dist) * step));
    const ny = Math.max(1, Math.min(world.height - 2, u.y + (dy / dist) * step));
    const nTile = world.tiles[Math.floor(ny) * world.width + Math.floor(nx)] as TileType;

    if (isWalkable(nTile, allowShallowWade)) {
      u.x = nx;
      u.y = ny;
      u.walkPhase += dt * u.speed * terrainMult * 2.6;
    } else {
      // Try sliding along X or Y axis to steer around coastline/lava
      const tryX = Math.max(1, Math.min(world.width - 2, u.x + Math.sign(dx) * step));
      const tryY = Math.max(1, Math.min(world.height - 2, u.y + Math.sign(dy) * step));
      if (isWalkable(world.tiles[Math.floor(u.y) * world.width + Math.floor(tryX)] as TileType, allowShallowWade)) {
        u.x = tryX;
        u.walkPhase += dt * u.speed * 2.2;
      } else if (
        isWalkable(world.tiles[Math.floor(tryY) * world.width + Math.floor(u.x)] as TileType, allowShallowWade)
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
    const maxX = Math.min(world.width - 2, cx + maxR);
    const minY = Math.max(1, cy - maxR);
    const maxY = Math.min(world.height - 2, cy + maxR);

    let bestX = -1;
    let bestY = -1;
    let bestD = Infinity;

    for (let y = minY; y <= maxY; y += 2) {
      const row = y * world.width;
      for (let x = minX; x <= maxX; x += 2) {
        const idx = row + x;
        if (isHarvestableTreeTile(world.tiles[idx] as TileType, world.trees[idx])) {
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
    if (x < 2 || x >= world.width - 2 || y < 2 || y >= world.height - 2) return false;
    const tile = world.tiles[y * world.width + x] as TileType;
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
    anchorY = kingdom.centerY,
    preferPerimeter = false,
    preferMountain = false
  ): { x: number; y: number } | null {
    // Dwarves build orderly stone cities aligned to a clean 4-tile orthogonal grid!
    if (kingdom.race === 'dwarf' && !preferPerimeter) {
      let bestGrid: { x: number; y: number } | null = null;
      let bestScore = Infinity;
      const baseGridX = Math.round((anchorX - kingdom.capitalX) / 4);
      const baseGridY = Math.round((anchorY - kingdom.capitalY) / 4);

      for (let gy = -3; gy <= 3; gy++) {
        for (let gx = -3; gx <= 3; gx++) {
          if (gx === 0 && gy === 0) continue;
          const x = kingdom.capitalX + (baseGridX + gx) * 4;
          const y = kingdom.capitalY + (baseGridY + gy) * 4;
          if (x < 2 || x >= world.width - 2 || y < 2 || y >= world.height - 2) continue;
          const owner = world.territory[y * world.width + x];
          if (owner !== kingdom.id && owner !== 0) continue;
          if (!this.isValidHouseSite(world, x, y)) continue;
          const nearMtn = this.isNearMountain(world, x, y, 5);
          const dist = Math.hypot(x - anchorX, y - anchorY);
          const score = dist - (nearMtn ? (preferMountain ? 12 : 4.5) : 0) + Math.random() * 1.6;
          if (score < bestScore) {
            bestScore = score;
            bestGrid = { x, y };
          }
        }
      }
      if (bestGrid) return bestGrid;
    }

    let bestSite: { x: number; y: number } | null = null;
    let bestScore = Infinity;
    for (let attempt = 0; attempt < 26; attempt++) {
      const a = Math.random() * Math.PI * 2;
      const r = preferPerimeter ? 6.2 + Math.random() * 6.8 : 3.2 + Math.random() * 10.5;
      const x = Math.round(anchorX + Math.cos(a) * r);
      const y = Math.round(anchorY + Math.sin(a) * r);
      if (x < 2 || x >= world.width - 2 || y < 2 || y >= world.height - 2) continue;
      const owner = world.territory[y * world.width + x];
      if (owner !== kingdom.id && owner !== 0) continue;
      if (!this.isValidHouseSite(world, x, y)) continue;

      let score = r;
      if (preferMountain && this.isNearMountain(world, x, y, 5)) {
        score -= 10;
      }
      if (kingdom.race === 'elf' && world.tiles[y * world.width + x] === TileType.FOREST) {
        score -= 5;
      }
      if (score < bestScore) {
        bestScore = score;
        bestSite = { x, y };
      }
    }
    return bestSite;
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
      if (requiredIslandId !== undefined && this.islandMap[h.y * world.width + h.x] !== requiredIslandId) {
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
      const kind: BuildingKind = h.kind ?? (h.level >= 2 ? 'hall' : 'house');
      h.kind = kind;
      h.age = (h.age ?? 0) + dt;

      const idx = h.y * world.width + h.x;
      const tile = tiles[idx] as TileType;

      // Disasters destroy houses (water flood, lava, fire)
      if (tile === TileType.DEEP_WATER || tile === TileType.SHALLOW_WATER || tile === TileType.LAVA) {
        world.houses.splice(i, 1);
        territoryChanged = true;
        continue;
      }
      if (fire[idx] > 0) {
        // Dwarf stone & bronze structures resist 75% of fire damage!
        const fireMult = h.race === 'dwarf' ? 0.25 : 1.0;
        h.hp -= 22 * fireMult * dt;
        if (h.hp <= 0) {
          world.houses.splice(i, 1);
          cb.onCombatSparks(h.x + 0.5, h.y + 0.5, '#ff731d', '#363338');
          territoryChanged = true;
          continue;
        }
      } else if (h.hp < h.maxHp) {
        h.hp = Math.min(h.maxHp, h.hp + 4.5 * dt);
      }

      const kingdom = this.getKingdom(world, h.kingdomId);
      if (!kingdom) {
        world.houses.splice(i, 1);
        continue;
      }

      // ---- 1. City Visual Evolution: Residential Houses evolve Choza (1) -> Casa (2) -> Mansión (3) ----
      if (kind === 'house') {
        if (h.level === 1 && h.age >= 16 && kingdom.wood >= 12) {
          kingdom.wood -= 6;
          h.level = 2;
          h.maxHp = Math.round(175 * (h.race === 'dwarf' ? 1.6 : 1.0));
          h.hp = h.maxHp;
          cb.onBuildDust(h.x + 0.5, h.y + 0.5, '#f8d264');
        } else if (h.level === 2 && h.age >= 38 && kingdom.population >= 7 && kingdom.wood >= 18) {
          kingdom.wood -= 10;
          h.level = 3;
          h.maxHp = Math.round(250 * (h.race === 'dwarf' ? 1.6 : 1.0));
          h.hp = h.maxHp;
          this.claimTerritory(world, kingdom.id, h.x, h.y, 7.2, false, cb);
          cb.onBuildDust(h.x + 0.5, h.y + 0.5, '#fde047');
        }
      }

      // ---- 2. Human Capital Upgrade: Town Hall -> Grand Castle when city reaches >= 10 population! ----
      if (h.race === 'human' && kind === 'hall' && kingdom.population >= 10) {
        h.kind = 'castle';
        h.level = 3;
        h.maxHp = 460;
        h.hp = 460;
        this.claimTerritory(world, kingdom.id, h.x, h.y, 9.5, false, cb);
        cb.onBuildDust(h.x + 0.5, h.y + 0.5, '#fde047');
        cb.onDiplomacyWave(h.x + 0.5, h.y + 0.5, kingdom.color, 9);
        cb.onBannerEvent(`${kingdom.name} construyó un Gran Castillo`, kingdom.color, h.x + 0.5, h.y + 0.5);
      }

      // ---- 3. Human Watchtower Ranged Arrow Defense ----
      if (kind === 'watchtower') {
        h.attackCooldown = Math.max(0, (h.attackCooldown ?? 0) - dt);
        if (h.attackCooldown <= 0) {
          let shot = false;
          // Priority A: Enemy kingdom soldiers/units OR mad units within 15.5 tiles
          {
            let bestUnit: WorldEntity | null = null;
            let bestD = 15.5;
            for (let uIdx = 0; uIdx < world.entities.length; uIdx++) {
              const u = world.entities[uIdx];
              if (u.hp <= 0) continue;
              const isEnemy =
                kingdom.enemies.length > 0 && kingdom.enemies.includes(u.kingdomId);
              if (!isEnemy && !u.madness) continue;
              const d = Math.hypot(u.x - (h.x + 0.5), u.y - (h.y + 0.5));
              if (d < bestD) {
                bestD = d;
                bestUnit = u;
              }
            }
            if (bestUnit) {
              h.attackCooldown = 1.05;
              cb.onFireArrow(
                h.x + 0.5,
                h.y - 0.8,
                bestUnit.x,
                bestUnit.y - 0.3,
                '#fde047',
                22,
                kingdom.id,
                'unit',
                bestUnit.id
              );
              soundEngine.playBowTwang();
              shot = true;
            }
          }
          // Priority B: Hostile monsters (zombies, wolves, dragons, UFOs) within 15.5 tiles
          if (!shot && world.creatures.length > 0) {
            let bestCrIdx = -1;
            let bestD = 15.5;
            for (let m = 0; m < world.creatures.length; m++) {
              const cr = world.creatures[m];
              if (cr.hp <= 0 || cr.kind === 'sheep') continue;
              const d = Math.hypot(cr.x - (h.x + 0.5), cr.y - (h.y + 0.5));
              if (d < bestD) {
                bestD = d;
                bestCrIdx = m;
              }
            }
            if (bestCrIdx !== -1) {
              const cr = world.creatures[bestCrIdx];
              const isAerial = cr.kind === 'dragon' || cr.kind === 'ufo';
              h.attackCooldown = 1.05;
              cb.onFireArrow(
                h.x + 0.5,
                h.y - 0.8,
                cr.x,
                isAerial ? cr.y - 1.5 : cr.y - 0.3,
                '#fde047',
                isAerial ? 28 : 22,
                kingdom.id,
                'creature',
                cr.id
              );
              soundEngine.playBowTwang();
            }
          }
        }
      }

      // ---- 4. Dwarf Forge Sparks + Material Yield & Orc Totem Campfire Embers ----
      if (kind === 'forge' || kind === 'totem') {
        if (kind === 'forge') {
          kingdom.wood = Math.min(90, kingdom.wood + 2.2 * dt);
        }
        h.sparkTimer = (h.sparkTimer ?? 1.0) - dt;
        if (h.sparkTimer <= 0) {
          h.sparkTimer = kind === 'forge' ? 1.1 + Math.random() * 1.4 : 0.75 + Math.random() * 0.9;
          cb.onForgeSparks(h.x + 0.5, h.y + 0.2, kind === 'totem');
          if (kind === 'forge' && Math.random() < 0.28) {
            soundEngine.playForgeClang();
          }
        }
      }

      // ---- 5. Periodic Cultural Terraforming: Human Wheat Farms & Elf Forest Planting ----
      if (h.race === 'human' && (kind === 'house' || kind === 'hall' || kind === 'castle')) {
        if (Math.random() < dt * 0.14) {
          this.plantHumanWheat(world, kingdom, h.x, h.y, cb, 2);
        }
      } else if (h.race === 'elf' && (kind === 'house' || kind === 'hall')) {
        if (Math.random() < dt * 0.16) {
          this.plantElfTrees(world, h.x, h.y, cb, 2);
        }
      }

      // ---- 6. Population Growth (Boosted by Wheat for Humans, Barracks for Orcs, and House Tier!) ----
      if (kind !== 'watchtower' && kind !== 'statue' && kind !== 'totem') {
        const popCap = Math.min(54, kingdom.houseCount * 4 + 4);
        let growthRate = 1.0;
        if (h.race === 'human') {
          const nearbyWheat = this.countNearbyWheat(world, h.x, h.y, 5);
          growthRate += Math.min(0.7, nearbyWheat * 0.09);
        } else if (kind === 'barracks') {
          growthRate = 1.45;
        }
        if (h.level === 3 || kind === 'castle') growthRate += 0.25;

        h.birthTimer -= dt * growthRate;
        if (h.birthTimer <= 0) {
          h.birthTimer =
            kingdom.race === 'elf'
              ? 7.6
              : kingdom.race === 'orc'
              ? 6.9
              : kingdom.race === 'dwarf'
              ? 8.0
              : 7.4;
          if (kingdom.population < popCap && world.entities.length < MAX_WORLD_UNITS) {
            this.createUnit(
              world,
              kingdom,
              h.x + 0.5 + (Math.random() - 0.5) * 1.2,
              h.y + 0.5 + (Math.random() - 0.5) * 1.2,
              currentYear,
              kind === 'barracks'
            );
          }
        }
      }
    }

    // ---- 7. Automatic Cultural Landmark Construction per Kingdom ----
    for (let kIdx = 0; kIdx < world.kingdoms.length; kIdx++) {
      const k = world.kingdoms[kIdx];
      if (k.houseCount >= MAX_HOUSES_PER_KINGDOM || k.wood < 18) continue;

      if (k.race === 'human' && k.population >= 7) {
        const towers = world.houses.filter((h) => h.kingdomId === k.id && h.kind === 'watchtower').length;
        const maxTowers = k.population >= 14 ? 3 : 2;
        if (towers < maxTowers && Math.random() < dt * 0.35) {
          const site = this.findHouseBuildSite(world, k, k.centerX, k.centerY, true, false);
          if (site) {
            k.wood -= 16;
            this.placeHouse(world, k, site.x, site.y, 2, cb, 'watchtower');
            k.houseCount++;
          }
        }
      } else if (k.race === 'orc' && k.population >= 5) {
        const barracks = world.houses.filter((h) => h.kingdomId === k.id && h.kind === 'barracks').length;
        const totems = world.houses.filter((h) => h.kingdomId === k.id && h.kind === 'totem').length;
        if (barracks < (k.population >= 12 ? 2 : 1) && Math.random() < dt * 0.4) {
          const site = this.findHouseBuildSite(world, k, k.centerX, k.centerY, false, false);
          if (site) {
            k.wood -= 16;
            this.placeHouse(world, k, site.x, site.y, 2, cb, 'barracks');
            k.houseCount++;
          }
        } else if (totems < 3 && Math.random() < dt * 0.3) {
          const site = this.findHouseBuildSite(world, k, k.centerX, k.centerY, false, false);
          if (site) {
            k.wood -= 10;
            this.placeHouse(world, k, site.x, site.y, 1, cb, 'totem');
            k.houseCount++;
          }
        }
      } else if (k.race === 'dwarf' && k.population >= 5) {
        const forges = world.houses.filter((h) => h.kingdomId === k.id && h.kind === 'forge').length;
        const statues = world.houses.filter((h) => h.kingdomId === k.id && h.kind === 'statue').length;
        if (forges < (k.population >= 11 ? 2 : 1) && Math.random() < dt * 0.42) {
          const site = this.findHouseBuildSite(world, k, k.capitalX, k.capitalY, false, true);
          if (site) {
            k.wood -= 16;
            this.placeHouse(world, k, site.x, site.y, 2, cb, 'forge');
            k.houseCount++;
          }
        } else if (statues < 1 && (k.population >= 9 || k.houseCount >= 5) && Math.random() < dt * 0.32) {
          const site = this.findHouseBuildSite(world, k, k.capitalX, k.capitalY, false, false);
          if (site) {
            k.wood -= 18;
            this.placeHouse(world, k, site.x, site.y, 3, cb, 'statue');
            k.houseCount++;
            cb.onBannerEvent(`${k.name} esculpió una Estatua Monumental`, k.color, site.x + 0.5, site.y + 0.5);
          }
        }
      }
    }

    if (territoryChanged) {
      cb.onTerritoryDirty();
    }
  }

  private updateDiplomacyAndConquests(
    world: WorldData,
    dt: number,
    currentYear: number,
    cb: CivCallbacks,
    autoWars = true,
    rebellionsEnabled = true
  ): void {
    // 1. Check if any kingdom lost all its people -> conquered by enemy or collapses, and ensure every realm has a King!
    for (let i = world.kingdoms.length - 1; i >= 0; i--) {
      const k = world.kingdoms[i];
      if (k.warCooldown > 0) k.warCooldown -= dt;
      if ((k.rebellionCooldown ?? 0) > 0) {
        k.rebellionCooldown = Math.max(0, (k.rebellionCooldown ?? 0) - dt);
      }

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
      } else {
        this.ensureKingdomKing(world, k, cb, true);
      }
    }

    // 2. Loyalty & Rebellions (Civil Wars in overextended empires)
    this.updateLoyaltyAndRebellions(world, dt, currentYear, cb, rebellionsEnabled);

    // 3. Temporary Alliances against hegemons or monster plagues
    this.updateAlliances(world, currentYear, cb);

    // 4. Automatic war outbreaks between mature neighboring kingdoms (respects autoWars & Alliances)
    if (autoWars && world.kingdoms.length >= 2) {
      for (let i = 0; i < world.kingdoms.length; i++) {
        const a = world.kingdoms[i];
        const minPopA = a.race === 'orc' ? 5 : 6;
        if (a.population < minPopA || a.warCooldown > 0 || a.enemies.length >= 2) continue;

        for (let j = i + 1; j < world.kingdoms.length; j++) {
          const b = world.kingdoms[j];
          const minPopB = b.race === 'orc' ? 5 : 6;
          if (
            b.population < minPopB ||
            b.warCooldown > 0 ||
            a.enemies.includes(b.id) ||
            this.areAllied(world, a, b)
          ) {
            continue;
          }

          const dist = Math.hypot(a.centerX - b.centerX, a.centerY - b.centerY);
          const navalRange = a.boatCount > 0 || b.boatCount > 0 ? 125 : 60;
          if (dist < navalRange) {
            const raceTension = a.race !== b.race ? 1.85 : 0.8;
            const orcAggro = a.race === 'orc' || b.race === 'orc' ? 2.45 : 1.0;
            const distScale = dist < 60 ? 1.0 : 0.6;
            const chance = 0.023 * raceTension * orcAggro * distScale;
            if (Math.random() < chance) {
              this.declareWar(world, a, b, cb);
              break;
            }
          }
        }
      }
    }
  }

  private updateLoyaltyAndRebellions(
    world: WorldData,
    dt: number,
    currentYear: number,
    cb: CivCallbacks,
    rebellionsEnabled: boolean
  ): void {
    // Group houses by kingdom to evaluate peripheral settlement loyalty cleanly
    const housesByKingdom = new Map<number, House[]>();
    for (let i = 0; i < world.houses.length; i++) {
      const h = world.houses[i];
      let arr = housesByKingdom.get(h.kingdomId);
      if (!arr) {
        arr = [];
        housesByKingdom.set(h.kingdomId, arr);
      }
      arr.push(h);
    }

    for (let i = world.kingdoms.length - 1; i >= 0; i--) {
      const k = world.kingdoms[i];
      const houses = housesByKingdom.get(k.id);
      if (!houses || houses.length === 0) {
        k.loyalty = 100;
        continue;
      }

      if (!rebellionsEnabled) {
        for (let j = 0; j < houses.length; j++) {
          houses[j].loyalty = Math.min(100, (houses[j].loyalty ?? 100) + dt * 6);
        }
        k.loyalty = 100;
        continue;
      }

      const isLargeEmpire = k.population >= 35 || houses.length >= 11;
      let minLoyalty = 100;
      let rebelSeed: House | null = null;

      for (let j = 0; j < houses.length; j++) {
        const h = houses[j];
        const curLoy = h.loyalty ?? 100;
        const dist = Math.hypot(h.x - k.capitalX, h.y - k.capitalY);
        const isCapitalCore = dist < 12 || h.kind === 'castle' || (h.kind === 'hall' && dist < 14);

        if (isCapitalCore) {
          h.loyalty = Math.min(100, curLoy + dt * 3.5);
          continue;
        }

        const isDistant = dist >= 25 && k.population >= 18;
        if (isLargeEmpire || isDistant) {
          const popPressure = Math.max(0, (k.population - 32) * 0.16);
          const distPressure = dist >= 20 ? (dist - 18) * 0.11 : 0;
          const warWeariness = k.enemies.length >= 2 ? 0.85 : 0;
          const drain = (popPressure + distPressure + warWeariness) * dt * 0.72;
          if (drain > 0.05) {
            h.loyalty = Math.max(0, curLoy - drain);
          } else {
            h.loyalty = Math.min(100, curLoy + dt * 1.4);
          }
        } else {
          h.loyalty = Math.min(100, curLoy + dt * 2.2);
        }

        if (h.loyalty < minLoyalty) {
          minLoyalty = h.loyalty;
        }
        if (h.loyalty <= 0 && !rebelSeed) {
          rebelSeed = h;
        }
      }

      k.loyalty = Math.round(minLoyalty);

      // Trigger civil war when a distant/overextended settlement hits 0 loyalty
      if (
        rebelSeed &&
        (k.rebellionCooldown ?? 0) <= 0 &&
        k.population >= 18 &&
        houses.length >= 6 &&
        world.kingdoms.length < 18
      ) {
        this.triggerRebellion(world, k, rebelSeed, currentYear, cb);
      }
    }
  }

  private triggerRebellion(
    world: WorldData,
    parent: Kingdom,
    seedHouse: House,
    currentYear: number,
    cb: CivCallbacks
  ): void {
    // Allocate kingdom ID in 1..250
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
      if (id === 0) return;
    }

    const col = this.pickKingdomColor(world, parent.color);
    const rebel: Kingdom = {
      id,
      name: this.pickKingdomName(world, parent.race),
      race: parent.race,
      color: col.hex,
      rgb: col.rgb,
      capitalX: seedHouse.x,
      capitalY: seedHouse.y,
      centerX: seedHouse.x,
      centerY: seedHouse.y,
      foundedYear: Math.floor(currentYear),
      wood: Math.max(18, Math.floor(parent.wood * 0.35)),
      population: 0,
      soldiers: 0,
      houseCount: 0,
      portCount: 0,
      boatCount: 0,
      hasBuiltPort: false,
      territoryCount: 0,
      enemies: [],
      warCooldown: 3,
      loyalty: 100,
      rebellionCooldown: 50,
    };

    parent.wood = Math.max(8, parent.wood - Math.floor(parent.wood * 0.3));
    parent.rebellionCooldown = 48;
    world.kingdoms.push(rebel);

    // Transfer houses closer to rebel seed than parent capital (at least seedHouse, up to 45% of parent houses)
    const parentHouses = world.houses.filter((h) => h.kingdomId === parent.id);
    const maxRebelHouses = Math.max(2, Math.floor(parentHouses.length * 0.45));
    const flippedHouses: House[] = [];

    // Sort by distance to seedHouse so a coherent geographic province secedes
    const sorted = parentHouses
      .filter((h) => {
        const dCap = Math.hypot(h.x - parent.capitalX, h.y - parent.capitalY);
        return h === seedHouse || dCap >= 10;
      })
      .sort(
        (a, b) =>
          Math.hypot(a.x - seedHouse.x, a.y - seedHouse.y) -
          Math.hypot(b.x - seedHouse.x, b.y - seedHouse.y)
      );

    for (let i = 0; i < sorted.length && flippedHouses.length < maxRebelHouses; i++) {
      const h = sorted[i];
      const dRebel = Math.hypot(h.x - seedHouse.x, h.y - seedHouse.y);
      const dCap = Math.hypot(h.x - parent.capitalX, h.y - parent.capitalY);
      if (h === seedHouse || dRebel <= 14 || dRebel < dCap * 0.82) {
        h.kingdomId = rebel.id;
        h.loyalty = 100;
        if (h === seedHouse) {
          h.kind = 'hall';
          h.level = Math.max(2, h.level) as 1 | 2 | 3;
        }
        flippedHouses.push(h);
      }
    }

    // Reset remaining parent houses loyalty so there's no instant double-rebellion cascade
    for (let i = 0; i < world.houses.length; i++) {
      if (world.houses[i].kingdomId === parent.id) {
        world.houses[i].loyalty = Math.max(70, world.houses[i].loyalty ?? 100);
      }
    }
    parent.loyalty = 80;

    // Flip territory around rebel houses
    for (let i = 0; i < flippedHouses.length; i++) {
      const fh = flippedHouses[i];
      this.claimTerritory(world, rebel.id, fh.x, fh.y, 7.2, true, cb);
    }

    // Recruit nearby non-king units (at least 4, up to ~42% of parent population)
    const parentUnits = world.entities.filter(
      (u) => u.kingdomId === parent.id && u.id !== parent.kingId && u.hp > 0
    );
    const desiredRebels = Math.max(4, Math.min(Math.floor(parentUnits.length * 0.42), 18));
    parentUnits.sort(
      (a, b) =>
        Math.hypot(a.x - seedHouse.x, a.y - seedHouse.y) -
        Math.hypot(b.x - seedHouse.x, b.y - seedHouse.y)
    );
    for (let i = 0; i < Math.min(desiredRebels, parentUnits.length); i++) {
      const u = parentUnits[i];
      u.kingdomId = rebel.id;
      u.isKing = false;
      u.activity = 'wander';
      // Ensure the rebellion has fighters ready for civil war
      if (i < Math.ceil(desiredRebels * 0.6)) {
        u.role = 'soldier';
      }
    }

    // Flip any port right beside the rebel province
    for (let i = 0; i < world.ports.length; i++) {
      const p = world.ports[i];
      if (
        p.kingdomId === parent.id &&
        Math.hypot(p.x - seedHouse.x, p.y - seedHouse.y) <
          Math.hypot(p.x - parent.capitalX, p.y - parent.capitalY)
      ) {
        p.kingdomId = rebel.id;
      }
    }

    this.recomputeKingdomMetrics(world);
    this.ensureKingdomKing(world, rebel, cb, false);

    // Start civil war immediately!
    this.declareWar(world, rebel, parent, cb, true);

    soundEngine.playWarHorn();
    cb.onTerritoryDirty();
    cb.onDiplomacyWave(seedHouse.x + 0.5, seedHouse.y + 0.5, rebel.color, 14);
    cb.onDiplomacyWave(seedHouse.x + 0.5, seedHouse.y + 0.5, '#ef4444', 10);
    cb.onBannerEvent(
      `¡Rebelión! ${rebel.name} se independizó de ${parent.name} y estalló una guerra civil`,
      rebel.color,
      seedHouse.x + 0.5,
      seedHouse.y + 0.5
    );
  }

  private updateAlliances(world: WorldData, currentYear: number, cb: CivCallbacks): void {
    const dragonCount = world.creatures.filter((c) => c.kind === 'dragon' && c.hp > 0).length;
    const ufoCount = world.creatures.filter((c) => c.kind === 'ufo' && c.hp > 0).length;
    const zombieCount = world.creatures.filter((c) => c.kind === 'zombie' && c.hp > 0).length;
    const demonCount = world.creatures.filter((c) => c.kind === 'demon' && c.hp > 0).length;
    const skeletonCount = world.creatures.filter((c) => c.kind === 'skeleton' && c.hp > 0).length;
    const monsterThreatActive =
      dragonCount > 0 || ufoCount > 0 || zombieCount >= 6 || demonCount >= 3 || skeletonCount >= 8;
    const monsterThreatCleared =
      dragonCount === 0 && ufoCount === 0 && zombieCount < 3 && demonCount === 0 && skeletonCount < 3;

    // 1. Maintain or dissolve existing alliances
    for (let i = world.alliances.length - 1; i >= 0; i--) {
      const al = world.alliances[i];
      al.memberIds = al.memberIds.filter((mid) => {
        const mk = this.getKingdom(world, mid);
        return Boolean(mk && mk.population > 0);
      });

      let shouldDissolve = al.memberIds.length < 2 || currentYear >= al.expiresYear;
      if (!shouldDissolve && al.reason === 'hegemon') {
        const target =
          al.targetKingdomId !== undefined
            ? this.getKingdom(world, al.targetKingdomId)
            : undefined;
        if (!target || target.population <= 0) {
          shouldDissolve = true;
        } else {
          let sumPop = 0;
          for (const mid of al.memberIds) {
            sumPop += this.getKingdom(world, mid)?.population ?? 0;
          }
          const avgPop = sumPop / al.memberIds.length;
          if (target.population < avgPop * 1.15) {
            shouldDissolve = true;
          }
        }
      } else if (!shouldDissolve && al.reason === 'monsters' && monsterThreatCleared) {
        shouldDissolve = true;
      }

      if (shouldDissolve) {
        let focusX: number | undefined;
        let focusY: number | undefined;
        for (const mid of al.memberIds) {
          const mk = this.getKingdom(world, mid);
          if (mk) {
            mk.allianceId = undefined;
            if (focusX === undefined) {
              focusX = mk.centerX + 0.5;
              focusY = mk.centerY + 0.5;
            }
          }
        }
        world.alliances.splice(i, 1);
        cb.onBannerEvent(
          `Se disolvió la alianza ${al.name} tras concluir su pacto`,
          '#94a3b8',
          focusX,
          focusY
        );
        continue;
      }

      // Enforce peace among allies & shared war against target hegemon
      for (let aIdx = 0; aIdx < al.memberIds.length; aIdx++) {
        const mk = this.getKingdom(world, al.memberIds[aIdx]);
        if (!mk) continue;
        mk.allianceId = al.id;
        mk.enemies = mk.enemies.filter((eid) => !al.memberIds.includes(eid));

        if (al.reason === 'hegemon' && al.targetKingdomId !== undefined) {
          const heg = this.getKingdom(world, al.targetKingdomId);
          if (heg) {
            if (!mk.enemies.includes(heg.id)) mk.enemies.push(heg.id);
            if (!heg.enemies.includes(mk.id)) heg.enemies.push(mk.id);
          }
        }
      }
    }

    // 2. Form new temporary alliances (max 3 active)
    if (world.alliances.length >= 3 || world.kingdoms.length < 2) return;

    // 2A. Hegemonic Empire Threat: small kingdoms band together against a giant empire
    let hegemon: Kingdom | undefined;
    for (let i = 0; i < world.kingdoms.length; i++) {
      const k = world.kingdoms[i];
      if (k.population >= 24 && (!hegemon || k.population > hegemon.population)) {
        hegemon = k;
      }
    }

    if (hegemon && Math.random() < 0.14) {
      const alreadyTargeted = world.alliances.some(
        (al) => al.reason === 'hegemon' && al.targetKingdomId === hegemon!.id
      );
      if (!alreadyTargeted) {
        const candidates = world.kingdoms.filter(
          (k) =>
            k.id !== hegemon!.id &&
            k.allianceId === undefined &&
            k.population >= 4 &&
            k.population <= hegemon!.population * 0.65
        );
        const chosen = this.pickCompatibleAllianceMembers(candidates, 3);
        if (chosen.length >= 2) {
          this.createAlliance(world, chosen, 'hegemon', currentYear, cb, hegemon);
          return;
        }
      }
    }

    // 2B. Monster Plague Threat: Dragon or Zombie outbreak unites vulnerable kingdoms
    if (monsterThreatActive && Math.random() < 0.18) {
      const alreadyMonsterPact = world.alliances.some((al) => al.reason === 'monsters');
      if (!alreadyMonsterPact) {
        const candidates = world.kingdoms.filter(
          (k) => k.allianceId === undefined && k.population >= 4
        );
        const chosen = this.pickCompatibleAllianceMembers(candidates, 3);
        if (chosen.length >= 2) {
          this.createAlliance(world, chosen, 'monsters', currentYear, cb);
        }
      }
    }
  }

  private pickCompatibleAllianceMembers(candidates: Kingdom[], maxMembers: number): Kingdom[] {
    if (candidates.length < 2) return [];
    // Prefer kingdoms that are not currently at war with each other
    const picked: Kingdom[] = [candidates[0]];
    for (let i = 1; i < candidates.length && picked.length < maxMembers; i++) {
      const cand = candidates[i];
      const hostileToPicked = picked.some((p) => p.enemies.includes(cand.id));
      if (!hostileToPicked) {
        picked.push(cand);
      }
    }
    return picked;
  }

  private createAlliance(
    world: WorldData,
    members: Kingdom[],
    reason: AllianceReason,
    currentYear: number,
    cb: CivCallbacks,
    targetHegemon?: Kingdom
  ): void {
    const id = this.nextAllianceId++;
    const color = ALLIANCE_COLORS[(id - 1) % ALLIANCE_COLORS.length];
    const name = this.pickAllianceName(world);
    const durationYears = reason === 'hegemon' ? 28 : 20;

    const alliance: Alliance = {
      id,
      name,
      color,
      memberIds: members.map((m) => m.id),
      reason,
      targetKingdomId: targetHegemon?.id,
      formedYear: Math.floor(currentYear),
      expiresYear: Math.floor(currentYear) + durationYears,
    };
    world.alliances.push(alliance);

    let sumX = 0;
    let sumY = 0;
    for (let i = 0; i < members.length; i++) {
      const m = members[i];
      m.allianceId = id;
      m.enemies = m.enemies.filter((eid) => !alliance.memberIds.includes(eid));
      sumX += m.centerX;
      sumY += m.centerY;
      cb.onDiplomacyWave(m.centerX + 0.5, m.centerY + 0.5, color, 11);

      if (targetHegemon) {
        if (!m.enemies.includes(targetHegemon.id)) m.enemies.push(targetHegemon.id);
        if (!targetHegemon.enemies.includes(m.id)) targetHegemon.enemies.push(m.id);
      }
    }

    const avgX = sumX / members.length + 0.5;
    const avgY = sumY / members.length + 0.5;
    const names = members.map((m) => m.name).join(' y ');
    soundEngine.playPeaceChime();
    cb.onBannerEvent(
      reason === 'hegemon' && targetHegemon
        ? `¡Alianza! ${names} formaron ${name} contra ${targetHegemon.name}`
        : `¡Alianza! ${names} formaron ${name} ante la amenaza monstruosa`,
      color,
      avgX,
      avgY
    );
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
        world.houses[i].loyalty = 75;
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

    // Clean up enemy & alliance references & remove fallen kingdom
    for (const k of world.kingdoms) {
      k.enemies = k.enemies.filter((id) => id !== loserId);
    }
    for (const al of world.alliances) {
      al.memberIds = al.memberIds.filter((id) => id !== loserId);
    }
    const idx = world.kingdoms.indexOf(loser);
    if (idx !== -1) world.kingdoms.splice(idx, 1);

    victor.wood += 25;
    victor.warCooldown = 8;
    cb.onTerritoryDirty();
    cb.onDiplomacyWave(loser.centerX + 0.5, loser.centerY + 0.5, victor.color, 16);
    soundEngine.playKingdomFounded();
    cb.onBannerEvent(
      `¡${victor.name} conquistó ${loser.name}!`,
      victor.color,
      loser.centerX + 0.5,
      loser.centerY + 0.5
    );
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
    for (const al of world.alliances) {
      al.memberIds = al.memberIds.filter((id) => id !== k.id);
    }
    const idx = world.kingdoms.indexOf(k);
    if (idx !== -1) world.kingdoms.splice(idx, 1);
    cb.onTerritoryDirty();
    cb.onBannerEvent(`${k.name} ha caído`, '#94a3b8', k.centerX + 0.5, k.centerY + 0.5);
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
      const waterIdx = port.y * world.width + port.x;
      const landIdx = port.landY * world.width + port.landX;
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
      // Humans & Dwarves automatically connect new ports to their city road network!
      if (k.race === 'human' || k.race === 'dwarf') {
        let nearestH: House | null = null;
        let bestD = 36;
        for (let hIdx = 0; hIdx < world.houses.length; hIdx++) {
          const hs = world.houses[hIdx];
          if (hs.kingdomId !== k.id) continue;
          const d = Math.hypot(hs.x - site.landX, hs.y - site.landY);
          if (d < bestD) {
            bestD = d;
            nearestH = hs;
          }
        }
        if (nearestH) {
          this.carveRoadBetween(world, site.landX, site.landY, nearestH.x, nearestH.y, cb);
        }
      }
      cb.onBuildDust(site.landX + 0.5, site.landY + 0.5, k.color);
      cb.onWaterSplash(site.x + 0.5, site.y + 0.5, 5);

      if (!k.hasBuiltPort) {
        k.hasBuiltPort = true;
        cb.onBannerEvent(`${k.name} construyó su primer puerto`, k.color, site.x + 0.5, site.y + 0.5);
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
      const btx = Math.max(0, Math.min(world.width - 1, Math.floor(boat.x)));
      const bty = Math.max(0, Math.min(world.height - 1, Math.floor(boat.y)));
      const curTile = tiles[bty * world.width + btx] as TileType;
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

          // Priority A: Naval Invasion if kingdom is at war (Orcs invade even faster & more eagerly!)
          const minInvadePop = kingdom.race === 'orc' ? 3 : 4;
          if (kingdom.enemies.length > 0 && kingdom.population >= minInvadePop) {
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
                Math.max(3, Math.floor(kingdom.population * (kingdom.race === 'orc' ? 0.55 : 0.45)))
              );
              boat.missionTimer = kingdom.race === 'orc' ? 7.5 : 9.5;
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
        const portIsland = this.islandMap[homePort.landY * world.width + homePort.landX];

        // Summon nearby units on the port's island to come aboard
        const alreadyBoarding = world.entities.filter((u) => u.boardBoatId === boat.id).length;
        const needed = boat.desiredPassengers - boat.passengers.length - alreadyBoarding;
        if (needed > 0) {
          const candidates = world.entities
            .filter((u) => {
              if (u.kingdomId !== kingdom.id) return false;
              if (u.activity === 'fight' || u.activity === 'board') return false;
              const uIdx = Math.floor(u.y) * world.width + Math.floor(u.x);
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
                '#ef4444',
                boat.destLandX + 0.5,
                boat.destLandY + 0.5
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
        const ntx = Math.max(0, Math.min(world.width - 1, Math.floor(nx)));
        const nty = Math.max(0, Math.min(world.height - 1, Math.floor(ny)));

        if (isWaterTile(tiles[nty * world.width + ntx] as TileType)) {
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
      cb.onBannerEvent(`${kingdom.name} colonizó una nueva isla`, kingdom.color, landX + 0.5, landY + 0.5);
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
      const btx = Math.max(0, Math.min(world.width - 1, Math.floor(boat.x)));
      const bty = Math.max(0, Math.min(world.height - 1, Math.floor(boat.y)));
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
      Math.max(0, Math.min(world.height - 1, preferY)) * world.width +
      Math.max(0, Math.min(world.width - 1, preferX));

    if (!isWalkable(world.tiles[pIdx] as TileType, false)) {
      let found = false;
      for (let r = 1; r <= 3 && !found; r++) {
        for (let dy = -r; dy <= r && !found; dy++) {
          for (let dx = -r; dx <= r && !found; dx++) {
            const nx = preferX + dx;
            const ny = preferY + dy;
            if (nx < 1 || nx >= world.width - 1 || ny < 1 || ny >= world.height - 1) continue;
            if (isWalkable(world.tiles[ny * world.width + nx] as TileType, false)) {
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
      u.x = Math.max(1, Math.min(world.width - 2, dropX + 0.5 + (Math.random() - 0.5) * 1.1));
      u.y = Math.max(1, Math.min(world.height - 2, dropY + 0.5 + (Math.random() - 0.5) * 1.1));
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
    for (let y = 0; y < world.height; y += 2) {
      const row = y * world.width;
      for (let x = 0; x < world.width; x += 2) {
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
