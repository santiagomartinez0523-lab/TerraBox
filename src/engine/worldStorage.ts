import {
  Boat,
  Creature,
  House,
  Kingdom,
  Port,
  VolcanoVent,
  WORLD_H,
  WORLD_W,
  WorldData,
  WorldEntity,
  WorldPreset,
} from './types';

export interface ChronicleEntry {
  id: number;
  year: number;
  text: string;
  accent: string;
}

const STORAGE_KEY = 'terrabox_saved_world_v1';

interface SerializedWorld {
  version: 1;
  savedAt: number;
  year: number;
  seed: number;
  preset: WorldPreset;
  tiles: string;
  elevation: string;
  variant: string;
  trees: string;
  fire: string;
  lavaTemp: string;
  territory: string;
  volcanoes: VolcanoVent[];
  kingdoms: Kingdom[];
  houses: House[];
  ports?: Port[];
  boats?: Boat[];
  entities: WorldEntity[];
  creatures?: Creature[];
  chronicle: ChronicleEntry[];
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

function base64ToUint8(base64: string, expectedLen: number): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(expectedLen);
  const len = Math.min(expectedLen, binary.length);
  for (let i = 0; i < len; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function hasSavedWorld(): boolean {
  try {
    return typeof window !== 'undefined' && Boolean(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return false;
  }
}

export function saveWorldToStorage(
  world: WorldData,
  year: number,
  chronicle: ChronicleEntry[]
): boolean {
  try {
    const payload: SerializedWorld = {
      version: 1,
      savedAt: Date.now(),
      year,
      seed: world.seed,
      preset: world.preset,
      tiles: uint8ToBase64(world.tiles),
      elevation: uint8ToBase64(world.elevation),
      variant: uint8ToBase64(world.variant),
      trees: uint8ToBase64(world.trees),
      fire: uint8ToBase64(world.fire),
      lavaTemp: uint8ToBase64(world.lavaTemp),
      territory: uint8ToBase64(world.territory),
      volcanoes: world.volcanoes,
      kingdoms: world.kingdoms,
      houses: world.houses,
      ports: world.ports,
      boats: world.boats,
      entities: world.entities,
      creatures: world.creatures,
      chronicle: chronicle.slice(0, 40),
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
} | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SerializedWorld;
    if (!parsed || parsed.version !== 1) return null;

    const total = WORLD_W * WORLD_H;
    const kingdoms: Kingdom[] = Array.isArray(parsed.kingdoms)
      ? parsed.kingdoms.map((k) => ({
          ...k,
          portCount: typeof k.portCount === 'number' ? k.portCount : 0,
          boatCount: typeof k.boatCount === 'number' ? k.boatCount : 0,
        }))
      : [];

    const world: WorldData = {
      width: WORLD_W,
      height: WORLD_H,
      seed: parsed.seed ?? 1,
      preset: parsed.preset ?? 'continent',
      tiles: base64ToUint8(parsed.tiles, total),
      elevation: base64ToUint8(parsed.elevation, total),
      variant: base64ToUint8(parsed.variant, total),
      trees: base64ToUint8(parsed.trees, total),
      fire: base64ToUint8(parsed.fire, total),
      lavaTemp: base64ToUint8(parsed.lavaTemp, total),
      territory: base64ToUint8(parsed.territory, total),
      volcanoes: Array.isArray(parsed.volcanoes) ? parsed.volcanoes : [],
      kingdoms,
      houses: Array.isArray(parsed.houses) ? parsed.houses : [],
      ports: Array.isArray(parsed.ports) ? parsed.ports : [],
      boats: Array.isArray(parsed.boats) ? parsed.boats : [],
      entities: Array.isArray(parsed.entities) ? parsed.entities : [],
      creatures: Array.isArray(parsed.creatures) ? parsed.creatures : [],
    };

    return {
      world,
      year: typeof parsed.year === 'number' && parsed.year >= 1 ? parsed.year : 1,
      chronicle: Array.isArray(parsed.chronicle) ? parsed.chronicle : [],
    };
  } catch {
    return null;
  }
}
