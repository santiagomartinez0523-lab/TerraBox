import { DEFAULT_WORLD_H, DEFAULT_WORLD_W, SUB_PIXEL, TileType, WorldData } from './types';

// Pack RGBA into little-endian Uint32 (ABGR) for fast ImageData writes
function packRGBA(r: number, g: number, b: number, a = 255): number {
  return ((a & 0xff) << 24) | ((b & 0xff) << 16) | ((g & 0xff) << 8) | (r & 0xff);
}

// Vibrant WorldBox-inspired pixel palette
const PALETTE = {
  deepWater: [
    packRGBA(22, 68, 128),
    packRGBA(26, 76, 140),
    packRGBA(30, 84, 152),
    packRGBA(20, 62, 118),
  ],
  deepWaterHighlight: packRGBA(52, 126, 198),
  deepWaterGlint: packRGBA(110, 184, 240),

  shallowWater: [
    packRGBA(46, 134, 200),
    packRGBA(54, 146, 212),
    packRGBA(64, 158, 222),
    packRGBA(42, 124, 190),
  ],
  shallowWave: packRGBA(102, 196, 242),
  shoreFoam: packRGBA(212, 242, 255),
  shoreFoamSoft: packRGBA(146, 216, 248),

  sand: [
    packRGBA(236, 210, 132),
    packRGBA(228, 199, 118),
    packRGBA(242, 218, 146),
    packRGBA(218, 188, 108),
  ],
  sandWet: packRGBA(206, 178, 102),

  soil: [
    packRGBA(158, 114, 72),
    packRGBA(146, 104, 64),
    packRGBA(168, 124, 80),
    packRGBA(136, 95, 58),
  ],
  soilSpeck: packRGBA(122, 84, 50),

  grass: [
    packRGBA(96, 176, 58),
    packRGBA(106, 186, 66),
    packRGBA(88, 166, 52),
    packRGBA(114, 194, 72),
  ],
  grassFlowerA: packRGBA(244, 222, 92),
  grassFlowerB: packRGBA(242, 126, 138),

  forestFloor: [
    packRGBA(72, 148, 48),
    packRGBA(64, 138, 44),
    packRGBA(80, 156, 54),
    packRGBA(58, 128, 40),
  ],
  treeTrunk: packRGBA(92, 60, 36),
  treeCrownDark: packRGBA(26, 86, 36),
  treeCrownMid: packRGBA(38, 116, 46),
  treeCrownBright: packRGBA(64, 152, 58),
  treePineDark: packRGBA(20, 74, 42),
  treePineBright: packRGBA(44, 118, 66),

  mountainBase: [
    packRGBA(110, 118, 130),
    packRGBA(122, 130, 142),
    packRGBA(98, 106, 118),
    packRGBA(132, 140, 152),
  ],
  mountainLight: packRGBA(154, 164, 176),
  mountainShadow: packRGBA(74, 82, 94),

  snow: [
    packRGBA(236, 244, 250),
    packRGBA(224, 236, 246),
    packRGBA(246, 250, 255),
    packRGBA(210, 226, 240),
  ],
  snowShadow: packRGBA(178, 202, 224),

  // Burned earth / ash
  ash: [
    packRGBA(58, 52, 56),
    packRGBA(46, 42, 46),
    packRGBA(68, 61, 64),
    packRGBA(38, 34, 38),
  ],
  ashChar: packRGBA(28, 25, 29),

  // Barren radioactive wasteland (Tsar Bomb fallout rim — stays sterile until rain!)
  wasteland: [
    packRGBA(116, 108, 62),
    packRGBA(102, 96, 54),
    packRGBA(126, 118, 66),
    packRGBA(90, 86, 48),
  ],
  wastelandCrack: packRGBA(64, 62, 36),
  wastelandGlow: packRGBA(168, 232, 68),
  wastelandGlowSoft: packRGBA(136, 186, 58),

  // Molten lava
  lavaDeep: packRGBA(186, 36, 18),
  lavaMid: packRGBA(235, 82, 22),
  lavaBright: packRGBA(255, 148, 32),
  lavaCore: packRGBA(255, 226, 92),
  lavaCrust: packRGBA(96, 32, 24),

  // Active fire flames
  fireRed: packRGBA(228, 52, 20),
  fireOrange: packRGBA(255, 136, 28),
  fireYellow: packRGBA(255, 232, 96),
  fireWhite: packRGBA(255, 252, 205),

  // Stone/cobble roads (Humans & Dwarf stone streets)
  road: [
    packRGBA(186, 174, 152),
    packRGBA(172, 160, 140),
    packRGBA(198, 187, 166),
    packRGBA(158, 147, 130),
  ],
  roadMortar: packRGBA(126, 117, 104),

  // Golden wheat farm fields (Humans)
  wheat: [
    packRGBA(236, 188, 52),
    packRGBA(246, 204, 74),
    packRGBA(220, 168, 38),
    packRGBA(250, 214, 92),
  ],
  wheatFurrow: packRGBA(154, 112, 42),
  wheatGleam: packRGBA(255, 234, 132),

  // 1. Enchanted biome (turquoise-emerald grass, luminous trees, golden spores)
  enchantedGrass: [
    packRGBA(44, 198, 146),
    packRGBA(36, 212, 168),
    packRGBA(58, 218, 152),
    packRGBA(30, 184, 142),
  ],
  enchantedTreeBright: packRGBA(110, 245, 224),
  enchantedTreeMid: packRGBA(45, 212, 191),
  enchantedTreeDark: packRGBA(16, 158, 146),
  enchantedTrunk: packRGBA(178, 152, 232),
  enchantedSpore: packRGBA(253, 224, 71),
  enchantedSporeSoft: packRGBA(254, 240, 138),

  // 2. Corrupt biome (dark purple earth & dry twisted dead trees)
  corruptSoil: [
    packRGBA(72, 34, 96),
    packRGBA(60, 26, 82),
    packRGBA(82, 40, 108),
    packRGBA(50, 22, 70),
  ],
  corruptSpeck: packRGBA(38, 16, 56),
  corruptDeadWood: packRGBA(48, 36, 60),
  corruptDeadBranch: packRGBA(74, 54, 92),
  corruptWisp: packRGBA(136, 78, 184),

  // 3. Infernal biome (charcoal/crimson earth with warm glowing magma cracks)
  infernalSoil: [
    packRGBA(74, 28, 27),
    packRGBA(60, 22, 24),
    packRGBA(88, 34, 29),
    packRGBA(46, 18, 20),
  ],
  infernalRock: packRGBA(36, 17, 20),
  infernalCrackRed: packRGBA(214, 48, 32),
  infernalCrackOrange: packRGBA(249, 115, 22),
  infernalCrackGold: packRGBA(253, 216, 74),

  // 4. Desert biome (warm ochre sand, cacti, and oasis palms)
  desertSand: [
    packRGBA(230, 185, 92),
    packRGBA(220, 170, 78),
    packRGBA(238, 198, 110),
    packRGBA(208, 158, 68),
  ],
  desertDuneShade: packRGBA(190, 140, 56),
  cactusDark: packRGBA(46, 116, 44),
  cactusBright: packRGBA(82, 168, 72),
  palmTrunk: packRGBA(126, 84, 48),
  palmFrondDark: packRGBA(44, 134, 52),
  palmFrondBright: packRGBA(88, 186, 78),

  // 5. Swamp biome (dark mossy green earth, muddy puddles, dark cypress)
  swampGround: [
    packRGBA(60, 90, 48),
    packRGBA(50, 76, 40),
    packRGBA(70, 102, 56),
    packRGBA(44, 68, 36),
  ],
  swampMud: packRGBA(82, 64, 44),
  swampPuddle: packRGBA(58, 96, 80),
  swampPuddleGlint: packRGBA(94, 134, 116),
  swampCypressDark: packRGBA(30, 62, 38),
  swampCypressMid: packRGBA(44, 86, 50),
  swampTrunk: packRGBA(72, 54, 38),

  // Grey Goo metallic nanobot swarm
  gooDark: packRGBA(58, 66, 78),
  gooMid: packRGBA(118, 128, 144),
  gooLight: packRGBA(178, 188, 202),
  gooGlint: packRGBA(232, 240, 250),
};

export type ParticleKind =
  | 'paint'
  | 'rain'
  | 'ember'
  | 'smoke'
  | 'steam'
  | 'spark'
  | 'debris'
  | 'lava_drop';

export interface RenderParticle {
  kind: ParticleKind;
  x: number; // world tile coords
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

export class WorldPixelRenderer {
  public readonly bufferCanvas: HTMLCanvasElement;
  public readonly minimapCanvas: HTMLCanvasElement;
  private readonly bufferCtx: CanvasRenderingContext2D;
  private readonly minimapCtx: CanvasRenderingContext2D;

  private worldW = 0;
  private worldH = 0;
  private pixelW = 0;
  private pixelH = 0;

  private imgData!: ImageData;
  private framePixels!: Uint32Array;
  private basePixels!: Uint32Array;
  private shorelineMask!: Uint8Array; // bitmask: 1=N, 2=S, 4=W, 8=E touches land

  private minimapImgData!: ImageData;
  private minimapPixels!: Uint32Array;

  // Throttle full-map animated water re-uploads when zoomed way out on huge worlds
  private lastAnimUploadTs = 0;
  private hasDirtyStaticTiles = true;

  constructor() {
    this.bufferCanvas = document.createElement('canvas');
    const ctx = this.bufferCanvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Could not initialize 2D offscreen context');
    ctx.imageSmoothingEnabled = false;
    this.bufferCtx = ctx;

    this.minimapCanvas = document.createElement('canvas');
    const mCtx = this.minimapCanvas.getContext('2d', { alpha: false });
    if (!mCtx) throw new Error('Could not initialize minimap offscreen context');
    mCtx.imageSmoothingEnabled = false;
    this.minimapCtx = mCtx;

    this.ensureWorldSize(DEFAULT_WORLD_W, DEFAULT_WORLD_H);
  }

  public ensureWorldSize(width: number, height: number): void {
    if (this.worldW === width && this.worldH === height) return;

    this.worldW = width;
    this.worldH = height;
    this.pixelW = width * SUB_PIXEL;
    this.pixelH = height * SUB_PIXEL;

    this.bufferCanvas.width = this.pixelW;
    this.bufferCanvas.height = this.pixelH;
    this.bufferCtx.imageSmoothingEnabled = false;

    this.imgData = this.bufferCtx.createImageData(this.pixelW, this.pixelH);
    this.framePixels = new Uint32Array(this.imgData.data.buffer);
    this.basePixels = new Uint32Array(this.pixelW * this.pixelH);
    this.shorelineMask = new Uint8Array(width * height);

    this.minimapCanvas.width = width;
    this.minimapCanvas.height = height;
    this.minimapCtx.imageSmoothingEnabled = false;
    this.minimapImgData = this.minimapCtx.createImageData(width, height);
    this.minimapPixels = new Uint32Array(this.minimapImgData.data.buffer);

    this.hasDirtyStaticTiles = true;
    this.lastAnimUploadTs = 0;
  }

  public bakeFullWorld(world: WorldData): void {
    this.ensureWorldSize(world.width, world.height);
    this.bakeRegion(world, 0, 0, world.width - 1, world.height - 1);
  }

  /**
   * Dirty-region offscreen tile baker: only recomputes pixels & uploads the exact modified
   * rectangle for both the main terrain buffer and the 1:1 minimap terrain buffer!
   */
  public bakeRegion(world: WorldData, minX: number, minY: number, maxX: number, maxY: number): void {
    this.ensureWorldSize(world.width, world.height);

    const w = world.width;
    const h = world.height;
    const x0 = Math.max(0, minX - 1);
    const y0 = Math.max(0, minY - 1);
    const x1 = Math.min(w - 1, maxX + 1);
    const y1 = Math.min(h - 1, maxY + 1);
    if (x0 > x1 || y0 > y1) return;

    const { tiles, elevation, variant, trees } = world;
    const pw = this.pixelW;
    const base = this.basePixels;
    const frame = this.framePixels;
    const mini = this.minimapPixels;

    for (let y = y0; y <= y1; y++) {
      const rowOffset = y * w;
      const py0 = y * SUB_PIXEL * pw;
      const py1 = (y * SUB_PIXEL + 1) * pw;

      for (let x = x0; x <= x1; x++) {
        const idx = rowOffset + x;
        const tile = tiles[idx] as TileType;
        const v = variant[idx];
        const px = x * SUB_PIXEL;

        // Track shoreline adjacency for animated foam
        let shoreBits = 0;
        if (tile === TileType.SHALLOW_WATER || tile === TileType.DEEP_WATER) {
          if (y > 0 && tiles[idx - w] >= TileType.SAND) shoreBits |= 1;
          if (y < h - 1 && tiles[idx + w] >= TileType.SAND) shoreBits |= 2;
          if (x > 0 && tiles[idx - 1] >= TileType.SAND) shoreBits |= 4;
          if (x < w - 1 && tiles[idx + 1] >= TileType.SAND) shoreBits |= 8;
        }
        this.shorelineMask[idx] = shoreBits;

        let cTL = 0;
        let cTR = 0;
        let cBL = 0;
        let cBR = 0;
        let miniColor = 0;

        switch (tile) {
          case TileType.DEEP_WATER: {
            const c = PALETTE.deepWater[v & 3];
            const c2 = PALETTE.deepWater[(v + 1) & 3];
            cTL = c;
            cTR = v & 8 ? c2 : c;
            cBL = c;
            cBR = v & 16 ? c2 : c;
            miniColor = PALETTE.deepWater[0];
            break;
          }

          case TileType.SHALLOW_WATER: {
            const c = PALETTE.shallowWater[v & 3];
            const c2 = PALETTE.shallowWater[(v + 2) & 3];
            cTL = c;
            cTR = v & 4 ? c2 : c;
            cBL = v & 8 ? c2 : c;
            cBR = c;
            miniColor = PALETTE.shallowWater[1];
            break;
          }

          case TileType.SAND: {
            const c = PALETTE.sand[v & 3];
            const touchesWater =
              (y > 0 && tiles[idx - w] <= TileType.SHALLOW_WATER) ||
              (y < h - 1 && tiles[idx + w] <= TileType.SHALLOW_WATER) ||
              (x > 0 && tiles[idx - 1] <= TileType.SHALLOW_WATER) ||
              (x < w - 1 && tiles[idx + 1] <= TileType.SHALLOW_WATER);
            const alt = touchesWater ? PALETTE.sandWet : PALETTE.sand[(v + 1) & 3];
            cTL = c;
            cTR = (v & 12) === 0 ? alt : c;
            cBL = touchesWater && (v & 2) ? alt : c;
            cBR = (v & 24) === 8 ? alt : c;
            miniColor = PALETTE.sand[0];
            break;
          }

          case TileType.SOIL: {
            const c = PALETTE.soil[v & 3];
            const speck = PALETTE.soilSpeck;
            cTL = (v & 7) === 0 ? speck : c;
            cTR = c;
            cBL = c;
            cBR = (v & 15) === 3 ? speck : PALETTE.soil[(v + 1) & 3];
            miniColor = PALETTE.soil[0];
            break;
          }

          case TileType.GRASS: {
            const c = PALETTE.grass[v & 3];
            const c2 = PALETTE.grass[(v + 1) & 3];
            cTL = c;
            cTR = v & 4 ? c2 : c;
            cBL = v & 8 ? c2 : c;
            cBR = c;
            if (v === 17) cTR = PALETTE.grassFlowerA;
            else if (v === 219) cBL = PALETTE.grassFlowerB;
            miniColor = PALETTE.grass[0];
            break;
          }

          case TileType.FOREST: {
            const floor = PALETTE.forestFloor[v & 3];
            const treeStage = trees[idx];
            if (treeStage > 0) {
              const isPine = treeStage === 3;
              if (isPine) {
                cTL = PALETTE.treePineBright;
                cTR = PALETTE.treePineDark;
                cBL = PALETTE.treeTrunk;
                cBR = PALETTE.treePineDark;
                miniColor = PALETTE.treePineDark;
              } else if (treeStage === 2) {
                cTL = PALETTE.treeCrownBright;
                cTR = PALETTE.treeCrownMid;
                cBL = PALETTE.treeCrownDark;
                cBR = PALETTE.treeTrunk;
                miniColor = PALETTE.treeCrownMid;
              } else {
                cTL = PALETTE.treeCrownMid;
                cTR = PALETTE.treeCrownBright;
                cBL = floor;
                cBR = PALETTE.treeTrunk;
                miniColor = PALETTE.treeCrownMid;
              }
            } else {
              cTL = floor;
              cTR = PALETTE.forestFloor[(v + 1) & 3];
              cBL = PALETTE.forestFloor[(v + 2) & 3];
              cBR = floor;
              miniColor = PALETTE.forestFloor[0];
            }
            break;
          }

          case TileType.MOUNTAIN: {
            const c = PALETTE.mountainBase[v & 3];
            const nwElev = x > 0 && y > 0 ? elevation[idx - w - 1] : elevation[idx];
            const seElev = x < w - 1 && y < h - 1 ? elevation[idx + w + 1] : elevation[idx];
            const curElev = elevation[idx];

            cTL = curElev >= nwElev ? PALETTE.mountainLight : c;
            cTR = c;
            cBL = c;
            cBR = curElev > seElev + 2 ? PALETTE.mountainShadow : PALETTE.mountainBase[(v + 2) & 3];
            miniColor = PALETTE.mountainBase[1];
            break;
          }

          case TileType.SNOW: {
            const c = PALETTE.snow[v & 3];
            const seTile = x < w - 1 && y < h - 1 ? tiles[idx + w + 1] : TileType.SNOW;
            cTL = PALETTE.snow[2];
            cTR = c;
            cBL = c;
            cBR = seTile < TileType.SNOW ? PALETTE.snowShadow : PALETTE.snow[(v + 1) & 3];
            miniColor = PALETTE.snow[0];
            break;
          }

          case TileType.ASH: {
            const c = PALETTE.ash[v & 3];
            cTL = (v & 5) === 0 ? PALETTE.ashChar : c;
            cTR = c;
            cBL = PALETTE.ash[(v + 1) & 3];
            cBR = (v & 11) === 3 ? PALETTE.ashChar : c;
            miniColor = PALETTE.ash[0];
            break;
          }

          case TileType.LAVA: {
            cTL = PALETTE.lavaMid;
            cTR = PALETTE.lavaBright;
            cBL = PALETTE.lavaDeep;
            cBR = PALETTE.lavaMid;
            miniColor = PALETTE.lavaBright;
            break;
          }

          case TileType.WASTELAND: {
            const c = PALETTE.wasteland[v & 3];
            cTL = (v & 7) === 0 ? PALETTE.wastelandCrack : c;
            cTR = (v & 15) === 5 ? PALETTE.wastelandGlowSoft : PALETTE.wasteland[(v + 1) & 3];
            cBL = PALETTE.wasteland[(v + 2) & 3];
            cBR = (v & 11) === 2 ? PALETTE.wastelandCrack : c;
            miniColor = PALETTE.wasteland[0];
            break;
          }

          case TileType.ROAD: {
            const c = PALETTE.road[v & 3];
            const alt = PALETTE.road[(v + 2) & 3];
            const checker = (x + y) & 1;
            cTL = checker === 0 ? c : alt;
            cTR = (v & 7) === 0 ? PALETTE.roadMortar : alt;
            cBL = (v & 11) === 4 ? PALETTE.roadMortar : alt;
            cBR = checker === 0 ? alt : c;
            miniColor = PALETTE.road[0];
            break;
          }

          case TileType.WHEAT: {
            const goldA = PALETTE.wheat[v & 3];
            const goldB = PALETTE.wheat[(v + 1) & 3];
            // Crisp horizontal crop rows with rich plowed furrow line
            cTL = goldA;
            cTR = goldB;
            cBL = (y & 1) === 0 ? PALETTE.wheatFurrow : goldB;
            cBR = (v & 7) === 0 ? PALETTE.wheatFurrow : goldA;
            miniColor = PALETTE.wheat[1];
            break;
          }

          case TileType.ENCHANTED: {
            const g = PALETTE.enchantedGrass[v & 3];
            const g2 = PALETTE.enchantedGrass[(v + 1) & 3];
            const stage = trees[idx];
            if (stage > 0) {
              cTL = PALETTE.enchantedTreeBright;
              cTR = stage === 3 ? PALETTE.enchantedSpore : PALETTE.enchantedTreeMid;
              cBL = stage === 1 ? g : PALETTE.enchantedTreeDark;
              cBR = PALETTE.enchantedTrunk;
              miniColor = PALETTE.enchantedTreeMid;
            } else {
              cTL = g;
              cTR = v & 4 ? g2 : g;
              cBL = v & 8 ? g2 : g;
              cBR = (v & 31) === 7 ? PALETTE.enchantedSporeSoft : g;
              miniColor = PALETTE.enchantedGrass[1];
            }
            break;
          }

          case TileType.CORRUPT: {
            const s = PALETTE.corruptSoil[v & 3];
            const stage = trees[idx];
            if (stage > 0) {
              cTL = PALETTE.corruptDeadBranch;
              cTR = stage === 2 ? PALETTE.corruptWisp : PALETTE.corruptDeadWood;
              cBL = s;
              cBR = PALETTE.corruptDeadWood;
              miniColor = PALETTE.corruptDeadBranch;
            } else {
              cTL = (v & 7) === 0 ? PALETTE.corruptSpeck : s;
              cTR = s;
              cBL = PALETTE.corruptSoil[(v + 1) & 3];
              cBR = (v & 15) === 5 ? PALETTE.corruptWisp : s;
              miniColor = PALETTE.corruptSoil[0];
            }
            break;
          }

          case TileType.INFERNAL: {
            const c = PALETTE.infernalSoil[v & 3];
            const stage = trees[idx];
            const hasCrack = stage > 0 || (v & 15) === 3 || (v & 15) === 11;
            if (stage === 2) {
              cTL = PALETTE.infernalRock;
              cTR = PALETTE.infernalCrackOrange;
              cBL = PALETTE.infernalCrackRed;
              cBR = PALETTE.infernalRock;
              miniColor = PALETTE.infernalCrackOrange;
            } else if (hasCrack) {
              cTL = PALETTE.infernalRock;
              cTR = PALETTE.infernalCrackRed;
              cBL = c;
              cBR = (v & 3) === 0 ? PALETTE.infernalCrackOrange : PALETTE.infernalCrackRed;
              miniColor = PALETTE.infernalCrackRed;
            } else {
              cTL = (v & 5) === 0 ? PALETTE.infernalRock : c;
              cTR = c;
              cBL = PALETTE.infernalSoil[(v + 2) & 3];
              cBR = (v & 9) === 1 ? PALETTE.infernalRock : c;
              miniColor = PALETTE.infernalSoil[0];
            }
            break;
          }

          case TileType.DESERT: {
            const d = PALETTE.desertSand[v & 3];
            const stage = trees[idx];
            if (stage === 3) {
              // Oasis palm tree
              cTL = PALETTE.palmFrondBright;
              cTR = PALETTE.palmFrondDark;
              cBL = d;
              cBR = PALETTE.palmTrunk;
              miniColor = PALETTE.palmFrondDark;
            } else if (stage > 0) {
              // Desert pixel cactus
              cTL = PALETTE.cactusBright;
              cTR = stage === 2 ? PALETTE.cactusDark : d;
              cBL = PALETTE.cactusDark;
              cBR = d;
              miniColor = PALETTE.cactusDark;
            } else {
              cTL = d;
              cTR = (v & 12) === 0 ? PALETTE.desertDuneShade : PALETTE.desertSand[(v + 1) & 3];
              cBL = (v & 16) ? PALETTE.desertDuneShade : d;
              cBR = d;
              miniColor = PALETTE.desertSand[0];
            }
            break;
          }

          case TileType.SWAMP: {
            const g = PALETTE.swampGround[v & 3];
            const stage = trees[idx];
            if (stage > 0) {
              // Dark mossy swamp cypress
              cTL = PALETTE.swampCypressMid;
              cTR = PALETTE.swampCypressDark;
              cBL = PALETTE.swampMud;
              cBR = PALETTE.swampTrunk;
              miniColor = PALETTE.swampCypressDark;
            } else if ((v & 7) <= 2) {
              // Muddy swamp puddle
              cTL = PALETTE.swampMud;
              cTR = PALETTE.swampPuddle;
              cBL = PALETTE.swampPuddle;
              cBR = (v & 16) ? PALETTE.swampPuddleGlint : PALETTE.swampMud;
              miniColor = PALETTE.swampPuddle;
            } else {
              cTL = g;
              cTR = PALETTE.swampGround[(v + 1) & 3];
              cBL = (v & 15) === 6 ? PALETTE.swampMud : g;
              cBR = g;
              miniColor = PALETTE.swampGround[0];
            }
            break;
          }
        }

        base[py0 + px] = cTL;
        base[py0 + px + 1] = cTR;
        base[py1 + px] = cBL;
        base[py1 + px + 1] = cBR;

        // Mirror immediately into live frame buffer so partial dirty uploads stay 100% synced
        frame[py0 + px] = cTL;
        frame[py0 + px + 1] = cTR;
        frame[py1 + px] = cBL;
        frame[py1 + px + 1] = cBR;

        mini[idx] = world.greyGoo && world.greyGoo[idx] > 0 ? PALETTE.gooLight : miniColor;
      }
    }

    // Partial dirty-rect upload to offscreen buffers (only changed tiles!)
    const dirtyPxX = x0 * SUB_PIXEL;
    const dirtyPxY = y0 * SUB_PIXEL;
    const dirtyPxW = (x1 - x0 + 1) * SUB_PIXEL;
    const dirtyPxH = (y1 - y0 + 1) * SUB_PIXEL;
    this.bufferCtx.putImageData(this.imgData, 0, 0, dirtyPxX, dirtyPxY, dirtyPxW, dirtyPxH);
    this.minimapCtx.putImageData(this.minimapImgData, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
    this.hasDirtyStaticTiles = true;
  }

  /**
   * Composes animated water waves/foam, pulsing molten lava, flickering fire, and wasteland shimmer
   * strictly inside the currently visible camera viewport bounds for rock-solid 60 FPS on Titanic maps.
   */
  public renderAnimatedFrame(
    world: WorldData,
    waterTime: number,
    fxTime: number,
    visMinX = 0,
    visMinY = 0,
    visMaxX = world.width - 1,
    visMaxY = world.height - 1,
    forceFullUpload = false
  ): void {
    this.ensureWorldSize(world.width, world.height);

    const w = world.width;
    const h = world.height;
    const x0 = Math.max(0, Math.min(w - 1, Math.floor(visMinX)));
    const y0 = Math.max(0, Math.min(h - 1, Math.floor(visMinY)));
    const x1 = Math.max(x0, Math.min(w - 1, Math.ceil(visMaxX)));
    const y1 = Math.max(y0, Math.min(h - 1, Math.ceil(visMaxY)));

    const visTiles = (x1 - x0 + 1) * (y1 - y0 + 1);
    const now = performance.now();

    // Adaptive animation cadence when zoomed all the way out on huge maps (keeps 60 FPS effortless!)
    // Painting/disasters already uploaded their exact dirty rect inside bakeRegion immediately.
    if (!forceFullUpload && !this.hasDirtyStaticTiles && visTiles > 45000) {
      const intervalMs = visTiles > 95000 ? 55 : 32;
      if (now - this.lastAnimUploadTs < intervalMs) {
        return;
      }
    }
    this.lastAnimUploadTs = now;
    this.hasDirtyStaticTiles = false;

    const frame = this.framePixels;
    const base = this.basePixels;
    const { tiles, variant, fire, lavaTemp, greyGoo } = world;
    const shore = this.shorelineMask;
    const pw = this.pixelW;

    const waveStep = Math.floor(waterTime * 3.5);
    const foamPhase = Math.sin(waterTime * 2.6);
    const glintTick = Math.floor(waterTime * 2.2);
    const fireTick = Math.floor(fxTime * 12);
    const lavaTick = Math.floor(fxTime * 4.5);

    const pxStart = x0 * SUB_PIXEL;
    const pxEnd = (x1 + 1) * SUB_PIXEL;

    for (let y = y0; y <= y1; y++) {
      const row = y * w;
      const py0 = y * SUB_PIXEL * pw;
      const py1 = (y * SUB_PIXEL + 1) * pw;

      // Fast native memcpy restore strictly for the visible horizontal slice
      frame.set(base.subarray(py0 + pxStart, py0 + pxEnd), py0 + pxStart);
      frame.set(base.subarray(py1 + pxStart, py1 + pxEnd), py1 + pxStart);

      for (let x = x0; x <= x1; x++) {
        const idx = row + x;
        const tile = tiles[idx];
        const f = fire[idx];
        const g = greyGoo ? greyGoo[idx] : 0;

        if (
          tile !== TileType.DEEP_WATER &&
          tile !== TileType.SHALLOW_WATER &&
          tile !== TileType.LAVA &&
          tile !== TileType.WASTELAND &&
          tile !== TileType.WHEAT &&
          tile !== TileType.ENCHANTED &&
          tile !== TileType.INFERNAL &&
          f === 0 &&
          g === 0
        ) {
          continue;
        }

        const v = variant[idx];
        const px = x * SUB_PIXEL;

        if (tile === TileType.SHALLOW_WATER) {
          const sBits = shore[idx];
          if (sBits !== 0) {
            const localFoam = Math.sin(waterTime * 2.8 + (x * 0.45 + y * 0.35) + (v & 7) * 0.3);
            if (localFoam > 0.18) {
              const foamColor = localFoam > 0.62 ? PALETTE.shoreFoam : PALETTE.shoreFoamSoft;
              if (sBits & 1) {
                frame[py0 + px] = foamColor;
                if (localFoam > 0.45) frame[py0 + px + 1] = foamColor;
              }
              if (sBits & 2) {
                frame[py1 + px + 1] = foamColor;
                if (localFoam > 0.45) frame[py1 + px] = foamColor;
              }
              if (sBits & 4) {
                frame[py0 + px] = foamColor;
              }
              if (sBits & 8) {
                frame[py1 + px + 1] = foamColor;
              }
            }
          } else {
            const ripple = (x + y * 2 + waveStep + (v >> 4)) & 31;
            if (ripple === 0 || (ripple === 1 && (v & 3) === 0)) {
              frame[py0 + px] = PALETTE.shallowWave;
              if (foamPhase > 0.2) frame[py0 + px + 1] = PALETTE.shallowWave;
            }
          }
        } else if (tile === TileType.DEEP_WATER) {
          const crest = (x * 2 - y + waveStep + (v >> 3)) & 47;
          if (crest === 0 && ((y + (v & 3)) & 1) === 0) {
            frame[py0 + px] = PALETTE.deepWaterHighlight;
            frame[py0 + px + 1] = PALETTE.deepWaterHighlight;
          } else {
            const glintHash = (x * 73 + y * 137 + glintTick * 29 + v) & 255;
            if (glintHash === 0) {
              frame[py1 + px + 1] = PALETTE.deepWaterGlint;
            }
          }
        } else if (tile === TileType.LAVA) {
          const heat = lavaTemp[idx];
          const pulse = (x * 13 + y * 29 + lavaTick * 7 + v) & 15;
          if (heat > 170) {
            frame[py0 + px] = pulse < 5 ? PALETTE.lavaCore : PALETTE.lavaBright;
            frame[py0 + px + 1] = pulse > 9 ? PALETTE.lavaCore : PALETTE.lavaMid;
            frame[py1 + px] = PALETTE.lavaBright;
            frame[py1 + px + 1] = pulse < 3 ? PALETTE.lavaDeep : PALETTE.lavaMid;
          } else if (heat > 70) {
            frame[py0 + px] = pulse < 4 ? PALETTE.lavaBright : PALETTE.lavaMid;
            frame[py0 + px + 1] = PALETTE.lavaDeep;
            frame[py1 + px] = pulse > 10 ? PALETTE.lavaBright : PALETTE.lavaMid;
            frame[py1 + px + 1] = pulse < 2 ? PALETTE.lavaCrust : PALETTE.lavaDeep;
          } else {
            frame[py0 + px] = pulse < 5 ? PALETTE.lavaMid : PALETTE.lavaCrust;
            frame[py0 + px + 1] = PALETTE.lavaDeep;
            frame[py1 + px] = PALETTE.lavaCrust;
            frame[py1 + px + 1] = pulse > 10 ? PALETTE.lavaBright : PALETTE.lavaDeep;
          }
        } else if (tile === TileType.WASTELAND) {
          const radHash = (x * 61 + y * 113 + lavaTick * 19 + v) & 127;
          if (radHash === 0) {
            frame[py0 + px + 1] = PALETTE.wastelandGlow;
          } else if (radHash === 17) {
            frame[py1 + px] = PALETTE.wastelandGlowSoft;
          }
        } else if (tile === TileType.WHEAT) {
          // Gentle golden breeze ripple sweeping across wheat fields
          const sway = (x + y + waveStep + (v >> 5)) & 15;
          if (sway === 0) {
            frame[py0 + px] = PALETTE.wheatGleam;
          } else if (sway === 1) {
            frame[py0 + px + 1] = PALETTE.wheatGleam;
          }
        } else if (tile === TileType.ENCHANTED) {
          // Shimmering golden spore twinkle on Enchanted grass & luminous trees
          const glint = (x * 43 + y * 89 + glintTick * 23 + v) & 95;
          if (glint === 0) {
            frame[py0 + px] = PALETTE.enchantedSpore;
          } else if (glint === 19) {
            frame[py1 + px + 1] = PALETTE.enchantedSporeSoft;
          }
        } else if (tile === TileType.INFERNAL) {
          // Warm pulsing magma cracks beneath charcoal crust
          const hasCrack = world.trees[idx] > 0 || (v & 15) === 3 || (v & 15) === 11;
          if (hasCrack) {
            const pulse = (x * 19 + y * 37 + lavaTick * 11 + v) & 15;
            if (pulse < 3) {
              frame[py0 + px + 1] = PALETTE.infernalCrackGold;
            } else if (pulse < 8) {
              frame[py0 + px + 1] = PALETTE.infernalCrackOrange;
            }
          }
        }

        if (f > 0) {
          const flick = (x * 31 + y * 57 + fireTick * 17 + v) & 7;
          if (f > 110) {
            frame[py0 + px] = flick < 3 ? PALETTE.fireWhite : PALETTE.fireYellow;
            frame[py0 + px + 1] = flick > 4 ? PALETTE.fireYellow : PALETTE.fireOrange;
            frame[py1 + px] = PALETTE.fireOrange;
            frame[py1 + px + 1] = flick < 2 ? PALETTE.fireYellow : PALETTE.fireRed;
          } else {
            frame[py0 + px] = flick < 4 ? PALETTE.fireOrange : PALETTE.fireYellow;
            frame[py0 + px + 1] = PALETTE.fireRed;
            frame[py1 + px] = flick > 4 ? PALETTE.fireOrange : PALETTE.fireRed;
          }
        }

        if (g > 0) {
          const swarm = (x * 37 + y * 73 + fireTick * 13 + v) & 7;
          frame[py0 + px] = swarm === 0 ? PALETTE.gooGlint : swarm < 4 ? PALETTE.gooLight : PALETTE.gooMid;
          frame[py0 + px + 1] = swarm === 5 ? PALETTE.gooDark : PALETTE.gooMid;
          frame[py1 + px] = swarm === 2 ? PALETTE.gooDark : PALETTE.gooMid;
          frame[py1 + px + 1] = swarm === 7 ? PALETTE.gooGlint : swarm > 3 ? PALETTE.gooLight : PALETTE.gooDark;
        }
      }
    }

    // Upload strictly the visible viewport dirty rectangle!
    const dirtyPxX = x0 * SUB_PIXEL;
    const dirtyPxY = y0 * SUB_PIXEL;
    const dirtyPxW = (x1 - x0 + 1) * SUB_PIXEL;
    const dirtyPxH = (y1 - y0 + 1) * SUB_PIXEL;
    this.bufferCtx.putImageData(this.imgData, 0, 0, dirtyPxX, dirtyPxY, dirtyPxW, dirtyPxH);
  }
}
