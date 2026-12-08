import {
  Alliance,
  Boat,
  Creature,
  DEFAULT_WORLD_H,
  DEFAULT_WORLD_LAWS,
  DEFAULT_WORLD_W,
  DisasterIntensity,
  House,
  Kingdom,
  Monolith,
  Port,
  TechLevel,
  TumorCore,
  VolcanoVent,
  WorldAgeId,
  WorldData,
  WorldEntity,
  WorldLaws,
  WorldPreset,
  WorldSizeId,
  WorldWonder,
} from './types';

export interface ChronicleEntry {
  id: number;
  year: number;
  text: string;
  accent: string;
  x?: number;
  y?: number;
  isDisaster?: boolean;
}

const STORAGE_KEY = 'eonterra_saved_world_v2';
const LEGACY_STORAGE_KEY = 'terrabox_saved_world_v1';
const SUPPORTED_VERSIONS = new Set([1, 2]);
const VALID_AGES: ReadonlySet<string> = new Set(['hope', 'ice', 'sun', 'dark']);
const VALID_PRESETS: ReadonlySet<string> = new Set(['continent', 'archipelago', 'ring']);

interface SerializedWorld {
  version: 1 | 2;
  savedAt: number;
  year: number;
  seed: number;
  preset: WorldPreset;
  sizeId?: WorldSizeId;
  width?: number;
  height?: number;
  tiles: string;
  elevation: string;
  variant: string;
  trees: string;
  fire: string;
  lavaTemp: string;
  greyGoo?: string;
  territory: string;
  volcanoes: VolcanoVent[];
  kingdoms: Kingdom[];
  alliances?: Alliance[];
  houses: House[];
  ports?: Port[];
  boats?: Boat[];
  entities: WorldEntity[];
  creatures?: Creature[];
  monoliths?: Monolith[];
  tumorCores?: TumorCore[];
  wonders?: WorldWonder[];
  worldAge?: WorldAgeId;
  ageLocked?: boolean;
  nextAgeYear?: number;
  chronicle: ChronicleEntry[];
  worldLaws?: WorldLaws;
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return btoa(binary);
}

function base64ToUint8Safe(base64: unknown, expectedLen: number): Uint8Array | null {
  if (typeof base64 !== 'string' || base64.length === 0) return null;
  try {
    const binary = atob(base64);
    const out = new Uint8Array(expectedLen);
    const len = Math.min(expectedLen, binary.length);
    for (let i = 0; i < len; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

function isFiniteCoord(n: unknown, max: number): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max;
}

export function hasSavedWorld(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return Boolean(
      window.localStorage.getItem(STORAGE_KEY) || window.localStorage.getItem(LEGACY_STORAGE_KEY)
    );
  } catch {
    return false;
  }
}

export function saveWorldToStorage(
  world: WorldData,
  year: number,
  chronicle: ChronicleEntry[],
  worldLaws?: WorldLaws
): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const payload: SerializedWorld = {
      version: 2,
      savedAt: Date.now(),
      year: Number.isFinite(year) && year >= 1 ? Math.floor(year) : 1,
      seed: Number.isFinite(world.seed) ? world.seed : 1,
      preset: world.preset,
      sizeId: world.sizeId,
      width: world.width,
      height: world.height,
      tiles: uint8ToBase64(world.tiles),
      elevation: uint8ToBase64(world.elevation),
      variant: uint8ToBase64(world.variant),
      trees: uint8ToBase64(world.trees),
      fire: uint8ToBase64(world.fire),
      lavaTemp: uint8ToBase64(world.lavaTemp),
      greyGoo: uint8ToBase64(world.greyGoo),
      territory: uint8ToBase64(world.territory),
      volcanoes: world.volcanoes,
      kingdoms: world.kingdoms,
      alliances: world.alliances,
      houses: world.houses,
      ports: world.ports,
      boats: world.boats,
      entities: world.entities,
      creatures: world.creatures,
      monoliths: world.monoliths,
      tumorCores: world.tumorCores,
      wonders: world.wonders,
      worldAge: world.worldAge,
      ageLocked: world.ageLocked,
      nextAgeYear: world.nextAgeYear,
      chronicle: chronicle.slice(0, 45),
      worldLaws: worldLaws ?? { ...DEFAULT_WORLD_LAWS },
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadWorldFromStorage(): {
  world: WorldData;
  year: number;
  chronicle: ChronicleEntry[];
  worldLaws: WorldLaws;
} | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw =
      window.localStorage.getItem(STORAGE_KEY) || window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw || typeof raw !== 'string') return null;

    const parsed = JSON.parse(raw) as Partial<SerializedWorld> | null;
    if (!parsed || typeof parsed !== 'object' || !SUPPORTED_VERSIONS.has(parsed.version as number)) {
      return null;
    }

    const width =
      typeof parsed.width === 'number' && Number.isInteger(parsed.width) && parsed.width >= 60 && parsed.width <= 600
        ? parsed.width
        : DEFAULT_WORLD_W;
    const height =
      typeof parsed.height === 'number' && Number.isInteger(parsed.height) && parsed.height >= 60 && parsed.height <= 600
        ? parsed.height
        : DEFAULT_WORLD_H;

    const sizeId: WorldSizeId =
      parsed.sizeId === 'large' || parsed.sizeId === 'titanic' || parsed.sizeId === 'normal'
        ? parsed.sizeId
        : width >= 400
        ? 'titanic'
        : width >= 300
        ? 'large'
        : 'normal';

    const total = width * height;
    const tiles = base64ToUint8Safe(parsed.tiles, total);
    const elevation = base64ToUint8Safe(parsed.elevation, total);
    const variant = base64ToUint8Safe(parsed.variant, total);
    const trees = base64ToUint8Safe(parsed.trees, total);
    const fire = base64ToUint8Safe(parsed.fire, total);
    const lavaTemp = base64ToUint8Safe(parsed.lavaTemp, total);
    const territory = base64ToUint8Safe(parsed.territory, total);
    if (!tiles || !elevation || !variant || !trees || !fire || !lavaTemp || !territory) {
      return null;
    }

    const greyGoo = base64ToUint8Safe(parsed.greyGoo, total) ?? new Uint8Array(total);

    const kingdoms: Kingdom[] = Array.isArray(parsed.kingdoms)
      ? parsed.kingdoms
          .filter((k): k is Kingdom => Boolean(k && typeof k.id === 'number' && typeof k.name === 'string'))
          .map((k) => {
            const rawTech = typeof k.techLevel === 'number' ? Math.max(0, Math.min(3, Math.floor(k.techLevel))) : 0;
            return {
              ...k,
              portCount: typeof k.portCount === 'number' ? k.portCount : 0,
              boatCount: typeof k.boatCount === 'number' ? k.boatCount : 0,
              loyalty: typeof k.loyalty === 'number' ? k.loyalty : 100,
              rebellionCooldown: typeof k.rebellionCooldown === 'number' ? k.rebellionCooldown : 0,
              techLevel: rawTech as TechLevel,
              techProgress: typeof k.techProgress === 'number' ? k.techProgress : 0,
              gold: typeof k.gold === 'number' && Number.isFinite(k.gold) ? Math.max(0, k.gold) : 0,
              hasBuiltWonder: Boolean(k.hasBuiltWonder),
            };
          })
      : [];

    const houses: House[] = Array.isArray(parsed.houses)
      ? parsed.houses
          .filter((h): h is House => Boolean(h && isFiniteCoord(h.x, width) && isFiniteCoord(h.y, height)))
          .map((h) => ({
            ...h,
            kind: h.kind ?? (h.level >= 2 ? 'hall' : 'house'),
            age: typeof h.age === 'number' ? h.age : 0,
            loyalty: typeof h.loyalty === 'number' ? h.loyalty : 100,
          }))
      : [];

    const entities: WorldEntity[] = Array.isArray(parsed.entities)
      ? parsed.entities
          .filter((e): e is WorldEntity => Boolean(e && isFiniteCoord(e.x, width) && isFiniteCoord(e.y, height)))
          .map((e) => ({
            ...e,
            traits: Array.isArray(e.traits) ? e.traits : [],
            kills: typeof e.kills === 'number' ? e.kills : 0,
            isKing: Boolean(e.isKing),
            magicStaff: e.magicStaff === 'light' || e.magicStaff === 'dark' ? e.magicStaff : undefined,
            mushInfected: Boolean(e.mushInfected),
          }))
      : [];

    const creatures: Creature[] = Array.isArray(parsed.creatures)
      ? parsed.creatures.filter(
          (c): c is Creature => Boolean(c && isFiniteCoord(c.x, width) && isFiniteCoord(c.y, height))
        )
      : [];

    const monoliths: Monolith[] = Array.isArray(parsed.monoliths)
      ? parsed.monoliths.filter(
          (m): m is Monolith => Boolean(m && isFiniteCoord(m.x, width) && isFiniteCoord(m.y, height))
        )
      : [];

    const tumorCores: TumorCore[] = Array.isArray(parsed.tumorCores)
      ? parsed.tumorCores.filter(
          (t): t is TumorCore => Boolean(t && isFiniteCoord(t.x, width) && isFiniteCoord(t.y, height))
        )
      : [];

    const wonders: WorldWonder[] = Array.isArray(parsed.wonders)
      ? parsed.wonders.filter(
          (wn): wn is WorldWonder => Boolean(wn && isFiniteCoord(wn.x, width) && isFiniteCoord(wn.y, height))
        )
      : [];

    const year =
      typeof parsed.year === 'number' && Number.isFinite(parsed.year) && parsed.year >= 1
        ? Math.floor(parsed.year)
        : 1;
    const worldAge: WorldAgeId =
      typeof parsed.worldAge === 'string' && VALID_AGES.has(parsed.worldAge)
        ? (parsed.worldAge as WorldAgeId)
        : 'hope';
    const preset: WorldPreset =
      typeof parsed.preset === 'string' && VALID_PRESETS.has(parsed.preset)
        ? (parsed.preset as WorldPreset)
        : 'continent';

    const world: WorldData = {
      width,
      height,
      sizeId,
      seed: typeof parsed.seed === 'number' && Number.isFinite(parsed.seed) ? parsed.seed : 1,
      preset,
      tiles,
      elevation,
      variant,
      trees,
      fire,
      lavaTemp,
      greyGoo,
      territory,
      volcanoes: Array.isArray(parsed.volcanoes) ? parsed.volcanoes : [],
      kingdoms,
      alliances: Array.isArray(parsed.alliances) ? parsed.alliances : [],
      houses,
      ports: Array.isArray(parsed.ports) ? parsed.ports : [],
      boats: Array.isArray(parsed.boats) ? parsed.boats : [],
      entities,
      creatures,
      monoliths,
      tumorCores,
      wonders,
      worldAge,
      ageLocked: Boolean(parsed.ageLocked),
      nextAgeYear:
        typeof parsed.nextAgeYear === 'number' && Number.isFinite(parsed.nextAgeYear)
          ? parsed.nextAgeYear
          : year + 50,
    };

    const rawLaws = parsed.worldLaws;
    const intensity: DisasterIntensity =
      rawLaws?.disasterIntensity === 'rare' ||
      rawLaws?.disasterIntensity === 'normal' ||
      rawLaws?.disasterIntensity === 'chaos'
        ? rawLaws.disasterIntensity
        : DEFAULT_WORLD_LAWS.disasterIntensity;
    const worldLaws: WorldLaws = {
      autoDisasters:
        typeof rawLaws?.autoDisasters === 'boolean'
          ? rawLaws.autoDisasters
          : DEFAULT_WORLD_LAWS.autoDisasters,
      disasterIntensity: intensity,
      dynamicWeather:
        typeof rawLaws?.dynamicWeather === 'boolean'
          ? rawLaws.dynamicWeather
          : DEFAULT_WORLD_LAWS.dynamicWeather,
      naturalMonsters:
        typeof rawLaws?.naturalMonsters === 'boolean'
          ? rawLaws.naturalMonsters
          : DEFAULT_WORLD_LAWS.naturalMonsters,
      autoWars:
        typeof rawLaws?.autoWars === 'boolean' ? rawLaws.autoWars : DEFAULT_WORLD_LAWS.autoWars,
      rebellions:
        typeof rawLaws?.rebellions === 'boolean' ? rawLaws.rebellions : DEFAULT_WORLD_LAWS.rebellions,
    };

    const chronicle: ChronicleEntry[] = Array.isArray(parsed.chronicle)
      ? parsed.chronicle.filter(
          (entry): entry is ChronicleEntry =>
            Boolean(entry && typeof entry.text === 'string' && typeof entry.year === 'number')
        )
      : [];

    return {
      world,
      year,
      chronicle,
      worldLaws,
    };
  } catch {
    return null;
  }
}
