export const DEFAULT_WORLD_W = 200;
export const DEFAULT_WORLD_H = 140;
export const SUB_PIXEL = 2; // 2x2 crisp pixel-art sub-pixels per tile

export type WorldSizeId = 'normal' | 'large' | 'titanic';

export interface WorldSizeSpec {
  id: WorldSizeId;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
  desc: string;
}

export const WORLD_SIZES: WorldSizeSpec[] = [
  {
    id: 'normal',
    label: 'Normal',
    shortLabel: 'Normal',
    width: 200,
    height: 140,
    desc: '200×140',
  },
  {
    id: 'large',
    label: 'Grande',
    shortLabel: 'Grande',
    width: 320,
    height: 220,
    desc: '320×220',
  },
  {
    id: 'titanic',
    label: 'Titánico',
    shortLabel: 'Titánico',
    width: 440,
    height: 300,
    desc: '440×300',
  },
];

export const WORLD_SIZE_MAP: Record<WorldSizeId, WorldSizeSpec> = {
  normal: WORLD_SIZES[0],
  large: WORLD_SIZES[1],
  titanic: WORLD_SIZES[2],
};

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
  WASTELAND = 10,
  ROAD = 11,
  WHEAT = 12,
  ENCHANTED = 13,
  CORRUPT = 14,
  INFERNAL = 15,
  DESERT = 16,
  SWAMP = 17,
  ICE = 18,
  BRIDGE = 19,
  WALL = 20,
  TUMOR = 21,
}

export type WorldAgeId = 'hope' | 'ice' | 'sun' | 'dark';

export interface WorldAgeSpec {
  id: WorldAgeId;
  label: string;
  shortLabel: string;
  desc: string;
  accent: string;
}

export const WORLD_AGES: WorldAgeSpec[] = [
  {
    id: 'hope',
    label: 'Era de la Esperanza',
    shortLabel: 'Esperanza',
    desc: 'Clima equilibrado y crecimiento rápido de reinos',
    accent: '#86efac',
  },
  {
    id: 'ice',
    label: 'Era de Hielo',
    shortLabel: 'Hielo',
    desc: 'Nieve y mares congelados que permiten cruzar entre islas',
    accent: '#7dd3fc',
  },
  {
    id: 'sun',
    label: 'Era del Sol',
    shortLabel: 'Sol',
    desc: 'Calor seco, charcos evaporados e incendios forestales',
    accent: '#fbbf24',
  },
  {
    id: 'dark',
    label: 'Era de la Oscuridad',
    shortLabel: 'Oscuridad',
    desc: 'Noche iluminada por aldeas y fuego; más monstruos salvajes',
    accent: '#a78bfa',
  },
];

export const WORLD_AGE_MAP: Record<WorldAgeId, WorldAgeSpec> = {
  hope: WORLD_AGES[0],
  ice: WORLD_AGES[1],
  sun: WORLD_AGES[2],
  dark: WORLD_AGES[3],
};

export type TechLevel = 0 | 1 | 2 | 3;

export const TECH_LEVEL_LABELS: Record<TechLevel, string> = {
  0: 'Madera',
  1: 'Piedra',
  2: 'Hierro',
  3: 'Mithril',
};

export type WonderKind = 'pyramid' | 'colossus' | 'lighthouse' | 'sacred_tree';

export interface WonderSpec {
  kind: WonderKind;
  label: string;
  bonus: string;
  accent: string;
  preferredRaces: RaceId[];
}

export const WONDER_SPECS: Record<WonderKind, WonderSpec> = {
  pyramid: {
    kind: 'pyramid',
    label: 'Gran Pirámide',
    bonus: '+Crecimiento poblacional',
    accent: '#f59e0b',
    preferredRaces: ['human', 'dwarf'],
  },
  colossus: {
    kind: 'colossus',
    label: 'Coloso de Bronce',
    bonus: '+Fuerza y resistencia militar',
    accent: '#fb923c',
    preferredRaces: ['orc', 'dwarf'],
  },
  lighthouse: {
    kind: 'lighthouse',
    label: 'Gran Faro',
    bonus: '+Velocidad naval y oro comercial',
    accent: '#38bdf8',
    preferredRaces: ['human', 'elf'],
  },
  sacred_tree: {
    kind: 'sacred_tree',
    label: 'Árbol Sagrado Dorado',
    bonus: '+Regeneración de vida del reino',
    accent: '#fde047',
    preferredRaces: ['elf', 'human'],
  },
};

export type ToolbarTab = 'terrain' | 'biomes' | 'civ' | 'creatures' | 'powers' | 'disasters';

export type RaceId = 'human' | 'orc' | 'elf' | 'dwarf';

export type CreatureKind =
  | 'zombie'
  | 'dragon'
  | 'sheep'
  | 'wolf'
  | 'skeleton'
  | 'demon'
  | 'ufo'
  | 'white_mage'
  | 'necromancer'
  | 'tumor_mob'
  | 'mush';

export type ToolId =
  | 'deep_water'
  | 'shallow_water'
  | 'sand'
  | 'grass'
  | 'mountain'
  | 'forest'
  | 'rain'
  | 'biome_enchanted'
  | 'biome_corrupt'
  | 'biome_infernal'
  | 'biome_desert'
  | 'biome_swamp'
  | 'fire'
  | 'lightning'
  | 'lava'
  | 'volcano'
  | 'meteor'
  | 'tsar_bomb'
  | 'tornado'
  | 'earthquake'
  | 'grey_goo'
  | 'tumor_core'
  | 'mush_spores'
  | 'spawn_human'
  | 'spawn_orc'
  | 'spawn_elf'
  | 'spawn_dwarf'
  | 'provoke_war'
  | 'make_peace'
  | 'inspect'
  | 'divine_magnet'
  | 'madness'
  | 'blessing_shield'
  | 'destiny_scale'
  | 'monolith'
  | 'spawn_zombie'
  | 'spawn_dragon'
  | 'spawn_sheep'
  | 'spawn_wolf'
  | 'spawn_ufo'
  | 'spawn_magma_titan'
  | 'spawn_white_mage'
  | 'spawn_necromancer';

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
    id: 'mountain',
    tab: 'terrain',
    label: 'Montaña',
    shortLabel: 'Montaña',
    hint: 'Roca y cumbres nevadas',
    hotkey: '4',
    swatch: '#7b8491',
  },
];

export const BIOME_TOOLS: ToolSpec[] = [
  {
    id: 'grass',
    tab: 'biomes',
    label: 'Pasto',
    shortLabel: 'Pasto',
    hint: 'Praderas fértiles',
    hotkey: '1',
    swatch: '#63b33b',
  },
  {
    id: 'forest',
    tab: 'biomes',
    label: 'Bosque',
    shortLabel: 'Bosque',
    hint: 'Plantar árboles frondosos',
    hotkey: '2',
    swatch: '#2d7a32',
  },
  {
    id: 'rain',
    tab: 'biomes',
    label: 'Lluvia',
    shortLabel: 'Lluvia',
    hint: 'Apaga fuego, reverdece y brota árboles',
    hotkey: '3',
    swatch: '#5cc4f5',
  },
  {
    id: 'biome_enchanted',
    tab: 'biomes',
    label: 'Bioma Encantado',
    shortLabel: 'Encantado',
    hint: 'Pasto turquesa y esporas doradas; otorga rasgo Bendecido',
    hotkey: '4',
    swatch: '#2dd4bf',
  },
  {
    id: 'biome_corrupt',
    tab: 'biomes',
    label: 'Bioma Corrupto',
    shortLabel: 'Corrupto',
    hint: 'Tierra morada; los caídos aquí reviven como Esqueletos',
    hotkey: '5',
    swatch: '#7e3af2',
  },
  {
    id: 'biome_infernal',
    tab: 'biomes',
    label: 'Bioma Infernal',
    shortLabel: 'Infernal',
    hint: 'Grietas ardientes donde emergen Demonios de fuego',
    hotkey: '6',
    swatch: '#dc2626',
  },
  {
    id: 'biome_desert',
    tab: 'biomes',
    label: 'Desierto',
    shortLabel: 'Desierto',
    hint: 'Arena cálida, cactus y oasis; poca madera y paso lento',
    hotkey: '7',
    swatch: '#e8b959',
  },
  {
    id: 'biome_swamp',
    tab: 'biomes',
    label: 'Pantano',
    shortLabel: 'Pantano',
    hint: 'Tierra fangosa y charcos; ralentiza a los ejércitos',
    hotkey: '8',
    swatch: '#3f6236',
  },
];

export const CIV_TOOLS: ToolSpec[] = [
  {
    id: 'spawn_human',
    tab: 'civ',
    label: 'Humanos',
    shortLabel: 'Humanos',
    hint: 'Caminos, trigo, castillos y torres',
    hotkey: '1',
    swatch: '#4b91f1',
    isClickStrike: true,
  },
  {
    id: 'spawn_orc',
    tab: 'civ',
    label: 'Orcos',
    shortLabel: 'Orcos',
    hint: 'Tótems, cuarteles y guerreros feroces',
    hotkey: '2',
    swatch: '#6cb83f',
    isClickStrike: true,
  },
  {
    id: 'spawn_elf',
    tab: 'civ',
    label: 'Elfos',
    shortLabel: 'Elfos',
    hint: 'Casas-árbol, arqueros y amigos de lobos',
    hotkey: '3',
    swatch: '#34d399',
    isClickStrike: true,
  },
  {
    id: 'spawn_dwarf',
    tab: 'civ',
    label: 'Enanos',
    shortLabel: 'Enanos',
    hint: 'Ciudades de piedra, forjas, estatuas y armadura',
    hotkey: '4',
    swatch: '#d97706',
    isClickStrike: true,
  },
];

export const CREATURE_TOOLS: ToolSpec[] = [
  {
    id: 'spawn_zombie',
    tab: 'creatures',
    label: 'Zombi (Plaga)',
    shortLabel: 'Zombi',
    hint: 'Infecta y convierte habitantes al morderlos',
    hotkey: '1',
    swatch: '#84cc16',
    isClickStrike: true,
  },
  {
    id: 'spawn_dragon',
    tab: 'creatures',
    label: 'Dragón',
    shortLabel: 'Dragón',
    hint: 'Vuela escupiendo fuego sobre aldeas',
    hotkey: '2',
    swatch: '#ef4444',
    isClickStrike: true,
  },
  {
    id: 'spawn_sheep',
    tab: 'creatures',
    label: 'Oveja',
    shortLabel: 'Oveja',
    hint: 'Fauna pacífica que pasta y se reproduce',
    hotkey: '3',
    swatch: '#f1f5f9',
    isClickStrike: true,
  },
  {
    id: 'spawn_wolf',
    tab: 'creatures',
    label: 'Lobo',
    shortLabel: 'Lobo',
    hint: 'Caza ovejas y merodea aldeas',
    hotkey: '4',
    swatch: '#94a3b8',
    isClickStrike: true,
  },
  {
    id: 'spawn_ufo',
    tab: 'creatures',
    label: 'OVNI',
    shortLabel: 'OVNI',
    hint: 'Nave alienígena con rayo láser verde destructivo',
    hotkey: '5',
    swatch: '#4ade80',
    isClickStrike: true,
  },
  {
    id: 'spawn_magma_titan',
    tab: 'creatures',
    label: 'Titán de Magma',
    shortLabel: 'Titán',
    hint: 'Gólem colosal de obsidiana y magma controlable con WASD y rayos de lava',
    hotkey: '6',
    swatch: '#f97316',
    isClickStrike: true,
  },
  {
    id: 'spawn_white_mage',
    tab: 'creatures',
    label: 'Mago Blanco',
    shortLabel: 'M. Blanco',
    hint: 'Cura aldeanos, lanza luz contra no-muertos y puede teletransportarse',
    hotkey: '7',
    swatch: '#93c5fd',
    isClickStrike: true,
  },
  {
    id: 'spawn_necromancer',
    tab: 'creatures',
    label: 'Nigromante',
    shortLabel: 'Nigromante',
    hint: 'Hechicero oscuro hostil que lanza orbes y levanta Esqueletos',
    hotkey: '8',
    swatch: '#a855f7',
    isClickStrike: true,
  },
];

export const POWER_TOOLS: ToolSpec[] = [
  {
    id: 'provoke_war',
    tab: 'powers',
    label: 'Provocar Guerra',
    shortLabel: 'Guerra',
    hint: 'Haz clic en un reino para declarar guerra',
    hotkey: '1',
    swatch: '#ef4444',
    isClickStrike: true,
  },
  {
    id: 'make_peace',
    tab: 'powers',
    label: 'Paz',
    shortLabel: 'Paz',
    hint: 'Firma la paz en un reino o en todo el mundo',
    hotkey: '2',
    swatch: '#f8d264',
    isClickStrike: true,
  },
  {
    id: 'inspect',
    tab: 'powers',
    label: 'Inspector',
    shortLabel: 'Inspector',
    hint: 'Haz clic en un habitante o reino para inspeccionar',
    hotkey: '3',
    swatch: '#a5b4fc',
    isClickStrike: true,
  },
  {
    id: 'divine_magnet',
    tab: 'powers',
    label: 'Imán Divino',
    shortLabel: 'Imán',
    hint: 'Mantén clic para levantar unidades y soltarlas en otro lugar',
    hotkey: '4',
    swatch: '#38bdf8',
  },
  {
    id: 'madness',
    tab: 'powers',
    label: 'Polvo de Locura',
    shortLabel: 'Locura',
    hint: 'Enloquece unidades para que ataquen a todos, incluso aliados',
    hotkey: '5',
    swatch: '#c084fc',
  },
  {
    id: 'blessing_shield',
    tab: 'powers',
    label: 'Bendición y Escudo',
    shortLabel: 'Bendición',
    hint: 'Cura, quita locura, plaga zombi o fúngica y otorga escudo dorado',
    hotkey: '6',
    swatch: '#fde047',
  },
  {
    id: 'destiny_scale',
    tab: 'powers',
    label: 'Balanza del Destino',
    shortLabel: 'Balanza',
    hint: 'Desintegra al azar exactamente al 50% de las criaturas vivas',
    hotkey: '7',
    swatch: '#f59e0b',
    isClickStrike: true,
  },
  {
    id: 'monolith',
    tab: 'powers',
    label: 'El Monolito',
    shortLabel: 'Monolito',
    hint: 'Obelisco rúnico: emite ondas rojas que dan rasgos raros y mutan animales',
    hotkey: '8',
    swatch: '#dc2626',
    isClickStrike: true,
  },
];

export const DISASTER_TOOLS: ToolSpec[] = [
  {
    id: 'fire',
    tab: 'disasters',
    label: 'Fuego',
    shortLabel: 'Fuego',
    hint: 'Se propaga por bosques, pasto y trigo',
    hotkey: '1',
    swatch: '#ff731d',
  },
  {
    id: 'lightning',
    tab: 'disasters',
    label: 'Rayo',
    shortLabel: 'Rayo',
    hint: 'Cráter, incendio y onda eléctrica',
    hotkey: '2',
    swatch: '#7ce8ff',
    isClickStrike: true,
  },
  {
    id: 'lava',
    tab: 'disasters',
    label: 'Lava',
    shortLabel: 'Lava',
    hint: 'Fluye quemando; crea roca con agua',
    hotkey: '3',
    swatch: '#f04e18',
  },
  {
    id: 'volcano',
    tab: 'disasters',
    label: 'Volcán',
    shortLabel: 'Volcán',
    hint: 'Levanta un volcán activo en erupción',
    hotkey: '4',
    swatch: '#d93d18',
    isClickStrike: true,
  },
  {
    id: 'meteor',
    tab: 'disasters',
    label: 'Meteorito',
    shortLabel: 'Meteorito',
    hint: 'Impacto orbital con cráter y onda',
    hotkey: '5',
    swatch: '#ffaa2b',
    isClickStrike: true,
  },
  {
    id: 'tsar_bomb',
    tab: 'disasters',
    label: 'Bomba Zar',
    shortLabel: 'B. Zar',
    hint: 'Explosión nuclear colosal y tierra radiactiva',
    hotkey: '6',
    swatch: '#a3e635',
    isClickStrike: true,
  },
  {
    id: 'tornado',
    tab: 'disasters',
    label: 'Tornado',
    shortLabel: 'Tornado',
    hint: 'Remolino errático que arrasa árboles y casas',
    hotkey: '7',
    swatch: '#94a3b8',
    isClickStrike: true,
  },
  {
    id: 'earthquake',
    tab: 'disasters',
    label: 'Terremoto',
    shortLabel: 'Terremoto',
    hint: 'Falla sísmica en zig-zag que fractura el terreno',
    hotkey: '8',
    swatch: '#d97706',
    isClickStrike: true,
  },
  {
    id: 'grey_goo',
    tab: 'disasters',
    label: 'Enjambre Nanobot',
    shortLabel: 'Nanobots',
    hint: 'Nanobots que devoran tierra y ciudades; bórralos con Lluvia',
    hotkey: '9',
    swatch: '#94a3b8',
  },
  {
    id: 'tumor_core',
    tab: 'disasters',
    label: 'Colmena Carmesí',
    shortLabel: 'Colmena',
    hint: 'Núcleo vivo que extiende carne roja y engendra criaturas hostiles',
    hotkey: '0',
    swatch: '#dc2626',
    isClickStrike: true,
  },
  {
    id: 'mush_spores',
    tab: 'disasters',
    label: 'Plaga Fúngica',
    shortLabel: 'Fúngica',
    hint: 'Infecta en silencio; al morir el portador estalla en un Monstruo Hongo',
    hotkey: '-',
    swatch: '#4ade80',
  },
];

export const ALL_TOOLS: ToolSpec[] = [
  ...TERRAIN_TOOLS,
  ...BIOME_TOOLS,
  ...CIV_TOOLS,
  ...CREATURE_TOOLS,
  ...POWER_TOOLS,
  ...DISASTER_TOOLS,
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
  [TileType.WASTELAND]: 'Tierra radiactiva',
  [TileType.ROAD]: 'Camino empedrado',
  [TileType.WHEAT]: 'Campo de trigo',
  [TileType.ENCHANTED]: 'Bioma Encantado',
  [TileType.CORRUPT]: 'Bioma Corrupto',
  [TileType.INFERNAL]: 'Bioma Infernal',
  [TileType.DESERT]: 'Desierto',
  [TileType.SWAMP]: 'Pantano',
  [TileType.ICE]: 'Hielo',
  [TileType.BRIDGE]: 'Puente de madera',
  [TileType.WALL]: 'Muralla de piedra',
  [TileType.TUMOR]: 'Terreno Carmesí',
};

export const RACE_LABELS: Record<RaceId, string> = {
  human: 'Humanos',
  orc: 'Orcos',
  elf: 'Elfos',
  dwarf: 'Enanos',
};

export const RACE_CULTURES: Record<RaceId, string> = {
  human: 'Constructores y Agricultores',
  orc: 'Guerreros y Conquistadores',
  elf: 'Guardianes del Bosque',
  dwarf: 'Mineros y Arquitectos',
};

export type DisasterIntensity = 'rare' | 'normal' | 'chaos';

export interface WorldLaws {
  autoDisasters: boolean;
  disasterIntensity: DisasterIntensity;
  dynamicWeather: boolean;
  naturalMonsters: boolean;
  autoWars: boolean;
  rebellions: boolean;
}

export const DEFAULT_WORLD_LAWS: WorldLaws = {
  autoDisasters: true,
  disasterIntensity: 'normal',
  dynamicWeather: true,
  naturalMonsters: true,
  autoWars: true,
  rebellions: true,
};

export interface VolcanoVent {
  x: number;
  y: number;
  cooldown: number;
  /** Optional finite lifetime in sim seconds for natural volcanic eruptions; undefined = permanent player volcano */
  remainingLife?: number;
}

export type UnitRole = 'villager' | 'soldier';
export type UnitActivity = 'wander' | 'chop' | 'build' | 'march' | 'fight' | 'board';

export type UnitTrait = 'veteran' | 'giant' | 'immortal' | 'blessed' | 'pyromaniac';

export interface TraitSpec {
  id: UnitTrait;
  label: string;
  color: string;
  desc: string;
}

export const TRAIT_SPECS: Record<UnitTrait, TraitSpec> = {
  veteran: {
    id: 'veteran',
    label: 'Veterano',
    color: '#fb923c',
    desc: '+35% vida y daño tras sobrevivir combates',
  },
  giant: {
    id: 'giant',
    label: 'Gigante',
    color: '#c084fc',
    desc: 'Más alto, +55% vida y +25% daño',
  },
  immortal: {
    id: 'immortal',
    label: 'Inmortal',
    color: '#38bdf8',
    desc: 'No envejece ni muere de viejo',
  },
  blessed: {
    id: 'blessed',
    label: 'Bendecido',
    color: '#f8d264',
    desc: 'Regenera salud y +20% vida y daño',
  },
  pyromaniac: {
    id: 'pyromaniac',
    label: 'Pirómano',
    color: '#f87171',
    desc: 'Prende fuego al combatir o asaltar enemigos',
  },
};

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
  maxAge?: number;
  isKing?: boolean;
  traits?: UnitTrait[];
  kills?: number;
  activity: UnitActivity;
  targetX: number;
  targetY: number;
  aiTimer: number;
  walkPhase: number;
  facing: 1 | -1;
  attackCooldown: number;
  hitFlash: number;
  armor?: number; // 0..0.6 damage reduction fraction (Dwarves have high armor)
  boardBoatId?: number;
  madness?: boolean;
  shieldTimer?: number;
  magicStaff?: 'light' | 'dark';
  mushInfected?: boolean;
}

export type BuildingKind =
  | 'house'
  | 'hall'
  | 'castle'
  | 'watchtower'
  | 'barracks'
  | 'totem'
  | 'forge'
  | 'statue';

export interface House {
  id: number;
  kingdomId: number;
  race: RaceId;
  x: number; // integer tile coord
  y: number;
  level: 1 | 2 | 3; // 1 = Choza, 2 = Casa / Ayuntamiento, 3 = Mansión / Castillo
  kind?: BuildingKind;
  age?: number; // seconds alive for visual city evolution
  hp: number;
  maxHp: number;
  birthTimer: number;
  attackCooldown?: number; // Watchtower bow cooldown
  sparkTimer?: number; // Forge sparks / Orc campfire embers
  loyalty?: number; // 0..100 settlement loyalty to capital
}

export interface ArrowProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  life: number;
  maxLife: number;
  color: string;
  damage: number;
  attackerKingdomId: number;
  attackerEntityId?: number;
  attackerCreatureId?: number;
  kind?: 'arrow' | 'light_bolt' | 'dark_orb';
  targetKind: 'unit' | 'creature';
  targetId: number;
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
export type BoatMissionType = 'none' | 'colonize' | 'invade' | 'trade';

export interface Boat {
  id: number;
  kingdomId: number;
  portId: number;
  race: RaceId;
  role?: 'transport' | 'merchant';
  targetPortId?: number;
  tradeGold?: number;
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

export type AllianceReason = 'hegemon' | 'monsters';

export interface Alliance {
  id: number;
  name: string;
  color: string;
  memberIds: number[];
  reason: AllianceReason;
  targetKingdomId?: number;
  formedYear: number;
  expiresYear: number;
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
  gold?: number;
  techLevel?: TechLevel;
  techProgress?: number;
  hasBuiltWonder?: boolean;
  population: number;
  soldiers: number;
  houseCount: number;
  portCount: number;
  boatCount: number;
  hasBuiltPort?: boolean;
  territoryCount: number;
  enemies: number[];
  warCooldown: number;
  kingId?: number;
  loyalty?: number; // 0..100 minimum/summary loyalty across settlements
  rebellionCooldown?: number;
  allianceId?: number;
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
  mutated?: boolean;
}

export interface Monolith {
  id: number;
  x: number;
  y: number;
  pulseTimer: number;
  pulseVisual: number; // >0 expanding wave ring animation
}

export interface TumorCore {
  id: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  spreadTimer: number;
  spawnTimer: number;
  pulsePhase: number;
}

export interface WorldWonder {
  id: number;
  kind: WonderKind;
  kingdomId: number;
  x: number; // center tile coord (occupies 5x5 around x,y)
  y: number;
  hp: number;
  maxHp: number;
  builtYear: number;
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
  greyGoo: Uint8Array;
  territory: Uint8Array; // 0 = unclaimed, 1..254 = Kingdom.id
  volcanoes: VolcanoVent[];
  kingdoms: Kingdom[];
  alliances: Alliance[];
  houses: House[];
  ports: Port[];
  boats: Boat[];
  entities: WorldEntity[];
  creatures: Creature[];
  monoliths: Monolith[];
  tumorCores: TumorCore[];
  wonders: WorldWonder[];
  worldAge: WorldAgeId;
  ageLocked: boolean;
  nextAgeYear: number;
  seed: number;
  preset: WorldPreset;
  sizeId: WorldSizeId;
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
  isKing?: boolean;
  traits?: UnitTrait[];
  kills?: number;
  magicStaff?: 'light' | 'dark';
  mushInfected?: boolean;
  madness?: boolean;
  shieldActive?: boolean;
  kingdomId: number;
  kingdomName: string;
  kingdomColor: string;
  kingId?: number;
  kingName?: string;
  loyalty?: number;
  allianceName?: string;
  allianceColor?: string;
  allyNames?: string[];
  population: number;
  soldiers: number;
  houses: number;
  ports: number;
  boats: number;
  wood: number;
  gold?: number;
  techLevel?: TechLevel;
  wonders?: Array<{
    id: number;
    kind: WonderKind;
    label: string;
    bonus: string;
    accent: string;
    x: number;
    y: number;
  }>;
  enemyNames: string[];
}

export interface WorldBannerEvent {
  text: string;
  accent: string;
  year: number;
  id: number;
  x?: number;
  y?: number;
  isDisaster?: boolean;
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
  worldWidth: number;
  worldHeight: number;
  worldSizeId: WorldSizeId;
  worldAge: WorldAgeId;
  ageLocked: boolean;
  inspection: InspectionData | null;
  newEvents?: WorldBannerEvent[];
  titanActive?: boolean;
}
