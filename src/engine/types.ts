export const WORLD_W = 200;
export const WORLD_H = 140;
export const SUB_PIXEL = 2; // 2x2 crisp pixel-art sub-pixels per tile (400x280 ImageData)

export enum TileType {
  DEEP_WATER = 0,
  SHALLOW_WATER = 1,
  SAND = 2,
  SOIL = 3,
  GRASS = 4,
  FOREST = 5,
  MOUNTAIN = 6,
  SNOW = 7,
  ASH = 8,
  LAVA = 9,
}

export type ToolbarTab = 'terrain' | 'nature' | 'civ' | 'creatures';

export type RaceId = 'human' | 'orc' | 'elf';

export type CreatureKind = 'zombie' | 'dragon' | 'sheep' | 'wolf';

export type ToolId =
  | 'deep_water'
  | 'shallow_water'
  | 'sand'
  | 'grass'
  | 'mountain'
  | 'forest'
  | 'rain'
  | 'fire'
  | 'lightning'
  | 'lava'
  | 'volcano'
  | 'meteor'
  | 'spawn_human'
  | 'spawn_orc'
  | 'spawn_elf'
  | 'provoke_war'
  | 'make_peace'
  | 'inspect'
  | 'spawn_zombie'
  | 'spawn_dragon'
  | 'spawn_sheep'
  | 'spawn_wolf';

export type BrushSizeId = 'pixel' | 'small' | 'medium' | 'large';

export type WorldPreset = 'continent' | 'archipelago' | 'ring';

export type SimSpeed = 0 | 1 | 2 | 5;

export type GamePhase = 'TITLE' | 'PLAYING';

export interface BrushSizeSpec {
  id: BrushSizeId;
  label: string;
  shortLabel: string;
  radius: number; // 0 = exact 1x1 tile
}

export const BRUSH_SIZES: BrushSizeSpec[] = [
  { id: 'pixel', label: '1×1', shortLabel: '1×1', radius: 0 },
  { id: 'small', label: 'Pequeño', shortLabel: 'Peq', radius: 2.5 },
  { id: 'medium', label: 'Mediano', shortLabel: 'Med', radius: 6.2 },
  { id: 'large', label: 'Grande', shortLabel: 'Gra', radius: 12.5 },
];

export interface ToolSpec {
  id: ToolId;
  tab: ToolbarTab;
  label: string;
  shortLabel: string;
  hint: string;
  hotkey: string;
  swatch: string;
  isClickStrike?: boolean; // Single-click action instead of drag paint
}

export const TERRAIN_TOOLS: ToolSpec[] = [
  {
    id: 'deep_water',
    tab: 'terrain',
    label: 'Agua Profunda',
    shortLabel: 'Profunda',
    hint: 'Océano hondo',
    hotkey: '1',
    swatch: '#1c5699',
  },
  {
    id: 'shallow_water',
    tab: 'terrain',
    label: 'Agua Clara',
    shortLabel: 'A. Clara',
    hint: 'Aguas costeras',
    hotkey: '2',
    swatch: '#3a97d4',
  },
  {
    id: 'sand',
    tab: 'terrain',
    label: 'Arena',
    shortLabel: 'Arena',
    hint: 'Playas y dunas',
    hotkey: '3',
    swatch: '#ebd181',
  },
  {
    id: 'grass',
    tab: 'terrain',
    label: 'Pasto',
    shortLabel: 'Pasto',
    hint: 'Praderas fértiles',
    hotkey: '4',
    swatch: '#63b33b',
  },
  {
    id: 'mountain',
    tab: 'terrain',
    label: 'Montaña',
    shortLabel: 'Montaña',
    hint: 'Roca y cumbres',
    hotkey: '5',
    swatch: '#7b8491',
  },
  {
    id: 'forest',
    tab: 'terrain',
    label: 'Bosque',
    shortLabel: 'Bosque',
    hint: 'Plantar árboles',
    hotkey: '6',
    swatch: '#2d7a32',
  },
];

export const NATURE_TOOLS: ToolSpec[] = [
  {
    id: 'rain',
    tab: 'nature',
    label: 'Lluvia',
    shortLabel: 'Lluvia',
    hint: 'Apaga fuego, reverdece y brota árboles',
    hotkey: '1',
    swatch: '#5cc4f5',
  },
  {
    id: 'fire',
    tab: 'nature',
    label: 'Fuego',
    shortLabel: 'Fuego',
    hint: 'Se propaga por bosques y pasto',
    hotkey: '2',
    swatch: '#ff731d',
  },
  {
    id: 'lightning',
    tab: 'nature',
    label: 'Rayo',
    shortLabel: 'Rayo',
    hint: 'Cráter, incendio y onda eléctrica',
    hotkey: '3',
    swatch: '#7ce8ff',
    isClickStrike: true,
  },
  {
    id: 'lava',
    tab: 'nature',
    label: 'Lava',
    shortLabel: 'Lava',
    hint: 'Fluye quemando; crea roca con agua',
    hotkey: '4',
    swatch: '#f04e18',
  },
  {
    id: 'volcano',
    tab: 'nature',
    label: 'Volcán',
    shortLabel: 'Volcán',
    hint: 'Levanta un volcán activo en erupción',
    hotkey: '5',
    swatch: '#d93d18',
    isClickStrike: true,
  },
  {
    id: 'meteor',
    tab: 'nature',
    label: 'Meteorito',
    shortLabel: 'Meteorito',
    hint: 'Impacto orbital con cráter y onda',
    hotkey: '6',
    swatch: '#ffaa2b',
    isClickStrike: true,
  },
];

export const CIV_TOOLS: ToolSpec[] = [
  {
    id: 'spawn_human',
    tab: 'civ',
    label: 'Humanos',
    shortLabel: 'Humanos',
    hint: 'Equilibrados · Casas de madera y piedra',
    hotkey: '1',
    swatch: '#4b91f1',
    isClickStrike: true,
  },
  {
    id: 'spawn_orc',
    tab: 'civ',
    label: 'Orcos',
    shortLabel: 'Orcos',
    hint: 'Fuertes en combate · Choza rústica',
    hotkey: '2',
    swatch: '#6cb83f',
    isClickStrike: true,
  },
  {
    id: 'spawn_elf',
    tab: 'civ',
    label: 'Elfos',
    shortLabel: 'Elfos',
    hint: 'Rápidos · Aman los bosques',
    hotkey: '3',
    swatch: '#34d399',
    isClickStrike: true,
  },
  {
    id: 'provoke_war',
    tab: 'civ',
    label: 'Provocar Guerra',
    shortLabel: 'Guerra',
    hint: 'Haz clic en un reino para declarar guerra',
    hotkey: '4',
    swatch: '#ef4444',
    isClickStrike: true,
  },
  {
    id: 'make_peace',
    tab: 'civ',
    label: 'Paz',
    shortLabel: 'Paz',
    hint: 'Firma la paz en un reino o en todo el mundo',
    hotkey: '5',
    swatch: '#f8d264',
    isClickStrike: true,
  },
  {
    id: 'inspect',
    tab: 'civ',
    label: 'Inspector',
    shortLabel: 'Inspector',
    hint: 'Haz clic en un habitante o reino para inspeccionar',
    hotkey: '6',
    swatch: '#a5b4fc',
    isClickStrike: true,
  },
];

export const CREATURE_TOOLS: ToolSpec[] = [
  {
    id: 'spawn_zombie',
    tab: 'creatures',
    label: 'Zombi (Plaga)',
    shortLabel: 'Zombi',
    hint: 'Lento e infeccioso · Convierte habitantes al morderlos',
    hotkey: '1',
    swatch: '#84cc16',
    isClickStrike: true,
  },
  {
    id: 'spawn_dragon',
    tab: 'creatures',
    label: 'Dragón',
    shortLabel: 'Dragón',
    hint: 'Vuela sobre todo el mapa escupiendo fuego sobre aldeas',
    hotkey: '2',
    swatch: '#ef4444',
    isClickStrike: true,
  },
  {
    id: 'spawn_sheep',
    tab: 'creatures',
    label: 'Oveja',
    shortLabel: 'Oveja',
    hint: 'Fauna pacífica · Pasta en praderas y se reproduce',
    hotkey: '3',
    swatch: '#f1f5f9',
    isClickStrike: true,
  },
  {
    id: 'spawn_wolf',
    tab: 'creatures',
    label: 'Lobo',
    shortLabel: 'Lobo',
    hint: 'Depredador salvaje · Caza ovejas y merodea aldeas',
    hotkey: '4',
    swatch: '#94a3b8',
    isClickStrike: true,
  },
];

export const ALL_TOOLS: ToolSpec[] = [
  ...TERRAIN_TOOLS,
  ...NATURE_TOOLS,
  ...CIV_TOOLS,
  ...CREATURE_TOOLS,
];

export const TILE_NAMES: Record<TileType, string> = {
  [TileType.DEEP_WATER]: 'Agua profunda',
  [TileType.SHALLOW_WATER]: 'Agua poco profunda',
  [TileType.SAND]: 'Arena',
  [TileType.SOIL]: 'Tierra fértil',
  [TileType.GRASS]: 'Pasto',
  [TileType.FOREST]: 'Bosque',
  [TileType.MOUNTAIN]: 'Montaña',
  [TileType.SNOW]: 'Nieve',
  [TileType.ASH]: 'Tierra quemada',
  [TileType.LAVA]: 'Lava',
};

export const RACE_LABELS: Record<RaceId, string> = {
  human: 'Humanos',
  orc: 'Orcos',
  elf: 'Elfos',
};

export interface VolcanoVent {
  x: number;
  y: number;
  cooldown: number;
}

export type UnitRole = 'villager' | 'soldier';
export type UnitActivity = 'wander' | 'chop' | 'build' | 'march' | 'fight' | 'board';

export interface WorldEntity {
  id: number;
  name: string;
  kingdomId: number;
  race: RaceId;
  role: UnitRole;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  damage: number;
  speed: number;
  birthYear: number;
  activity: UnitActivity;
  targetX: number;
  targetY: number;
  aiTimer: number;
  walkPhase: number;
  facing: 1 | -1;
  attackCooldown: number;
  hitFlash: number;
  boardBoatId?: number;
}

export interface House {
  id: number;
  kingdomId: number;
  race: RaceId;
  x: number; // integer tile coord
  y: number;
  level: 1 | 2;
  hp: number;
  maxHp: number;
  birthTimer: number;
}

export interface Port {
  id: number;
  kingdomId: number;
  race: RaceId;
  x: number; // integer tile coord in SHALLOW_WATER
  y: number;
  landX: number; // adjacent coastal land tile for boarding/disembarking
  landY: number;
  hp: number;
  maxHp: number;
  boatBuildTimer: number;
}

export type BoatMission = 'idle' | 'loading' | 'sailing' | 'returning';
export type BoatMissionType = 'none' | 'colonize' | 'invade';

export interface Boat {
  id: number;
  kingdomId: number;
  portId: number;
  race: RaceId;
  x: number; // float tile coord (strictly on water)
  y: number;
  facing: 1 | -1;
  bobPhase: number;
  hp: number;
  maxHp: number;
  mission: BoatMission;
  missionType: BoatMissionType;
  targetKingdomId?: number;
  destWaterX: number;
  destWaterY: number;
  destLandX: number;
  destLandY: number;
  waypoints: Array<{ x: number; y: number }>;
  passengers: WorldEntity[];
  desiredPassengers: number;
  missionTimer: number;
}

export interface Kingdom {
  id: number; // 1..254
  name: string;
  race: RaceId;
  color: string;
  rgb: [number, number, number];
  capitalX: number;
  capitalY: number;
  centerX: number;
  centerY: number;
  foundedYear: number;
  wood: number;
  population: number;
  soldiers: number;
  houseCount: number;
  portCount: number;
  boatCount: number;
  hasBuiltPort?: boolean;
  territoryCount: number;
  enemies: number[];
  warCooldown: number;
}

export interface Creature {
  id: number;
  kind: CreatureKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  damage: number;
  speed: number;
  facing: 1 | -1;
  animPhase: number;
  aiTimer: number;
  attackCooldown: number;
  specialTimer: number;
  targetX: number;
  targetY: number;
  hitFlash: number;
  breathTimer: number;
  breathTargetX: number;
  breathTargetY: number;
}

export interface WorldData {
  width: number;
  height: number;
  tiles: Uint8Array;
  elevation: Uint8Array;
  variant: Uint8Array;
  trees: Uint8Array;
  fire: Uint8Array;
  lavaTemp: Uint8Array;
  territory: Uint8Array; // 0 = unclaimed, 1..254 = Kingdom.id
  volcanoes: VolcanoVent[];
  kingdoms: Kingdom[];
  houses: House[];
  ports: Port[];
  boats: Boat[];
  entities: WorldEntity[];
  creatures: Creature[];
  seed: number;
  preset: WorldPreset;
}

export interface InspectionData {
  kind: 'unit' | 'kingdom';
  id: number;
  name: string;
  race: RaceId;
  ageYears: number;
  hp: number;
  maxHp: number;
  role?: UnitRole;
  activity?: UnitActivity;
  kingdomId: number;
  kingdomName: string;
  kingdomColor: string;
  population: number;
  soldiers: number;
  houses: number;
  ports: number;
  boats: number;
  wood: number;
  enemyNames: string[];
}

export interface WorldBannerEvent {
  text: string;
  accent: string;
  year: number;
  id: number;
}

export interface HudSnapshot {
  fps: number;
  year: number;
  zoomPercent: number;
  hoverX: number;
  hoverY: number;
  hoverTile: TileType | null;
  hoverKingdomName: string | null;
  landPercent: number;
  treeCount: number;
  fireCount: number;
  totalPopulation: number;
  kingdomCount: number;
  inspection: InspectionData | null;
}
