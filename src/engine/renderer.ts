import { SUB_PIXEL, TileType, WORLD_H, WORLD_W, WorldData } from './types';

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
  private readonly bufferCtx: CanvasRenderingContext2D;
  private readonly imgData: ImageData;
  private readonly framePixels: Uint32Array;
  private readonly basePixels: Uint32Array;
  private readonly pixelW: number;
  private readonly pixelH: number;
  private readonly shorelineMask: Uint8Array; // bitmask: 1=N, 2=S, 4=W, 8=E touches land

  constructor() {
    this.pixelW = WORLD_W * SUB_PIXEL;
    this.pixelH = WORLD_H * SUB_PIXEL;

    this.bufferCanvas = document.createElement('canvas');
    this.bufferCanvas.width = this.pixelW;
    this.bufferCanvas.height = this.pixelH;

    const ctx = this.bufferCanvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Could not initialize 2D offscreen context');
    ctx.imageSmoothingEnabled = false;
    this.bufferCtx = ctx;

    this.imgData = ctx.createImageData(this.pixelW, this.pixelH);
    this.framePixels = new Uint32Array(this.imgData.data.buffer);
    this.basePixels = new Uint32Array(this.pixelW * this.pixelH);
    this.shorelineMask = new Uint8Array(WORLD_W * WORLD_H);
  }

  public bakeFullWorld(world: WorldData): void {
    this.bakeRegion(world, 0, 0, WORLD_W - 1, WORLD_H - 1);
  }

  public bakeRegion(world: WorldData, minX: number, minY: number, maxX: number, maxY: number): void {
    const x0 = Math.max(0, minX - 1);
    const y0 = Math.max(0, minY - 1);
    const x1 = Math.min(WORLD_W - 1, maxX + 1);
    const y1 = Math.min(WORLD_H - 1, maxY + 1);

    const { tiles, elevation, variant, trees } = world;
    const pw = this.pixelW;
    const base = this.basePixels;

    for (let y = y0; y <= y1; y++) {
      const rowOffset = y * WORLD_W;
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
          if (y > 0 && tiles[idx - WORLD_W] >= TileType.SAND) shoreBits |= 1;
          if (y < WORLD_H - 1 && tiles[idx + WORLD_W] >= TileType.SAND) shoreBits |= 2;
          if (x > 0 && tiles[idx - 1] >= TileType.SAND) shoreBits |= 4;
          if (x < WORLD_W - 1 && tiles[idx + 1] >= TileType.SAND) shoreBits |= 8;
        }
        this.shorelineMask[idx] = shoreBits;

        let cTL = 0;
        let cTR = 0;
        let cBL = 0;
        let cBR = 0;

        switch (tile) {
          case TileType.DEEP_WATER: {
            const c = PALETTE.deepWater[v & 3];
            const c2 = PALETTE.deepWater[(v + 1) & 3];
            cTL = c;
            cTR = v & 8 ? c2 : c;
            cBL = c;
            cBR = v & 16 ? c2 : c;
            break;
          }

          case TileType.SHALLOW_WATER: {
            const c = PALETTE.shallowWater[v & 3];
            const c2 = PALETTE.shallowWater[(v + 2) & 3];
            cTL = c;
            cTR = v & 4 ? c2 : c;
            cBL = v & 8 ? c2 : c;
            cBR = c;
            break;
          }

          case TileType.SAND: {
            const c = PALETTE.sand[v & 3];
            const touchesWater =
              (y > 0 && tiles[idx - WORLD_W] <= TileType.SHALLOW_WATER) ||
              (y < WORLD_H - 1 && tiles[idx + WORLD_W] <= TileType.SHALLOW_WATER) ||
              (x > 0 && tiles[idx - 1] <= TileType.SHALLOW_WATER) ||
              (x < WORLD_W - 1 && tiles[idx + 1] <= TileType.SHALLOW_WATER);
            const alt = touchesWater ? PALETTE.sandWet : PALETTE.sand[(v + 1) & 3];
            cTL = c;
            cTR = (v & 12) === 0 ? alt : c;
            cBL = touchesWater && (v & 2) ? alt : c;
            cBR = (v & 24) === 8 ? alt : c;
            break;
          }

          case TileType.SOIL: {
            const c = PALETTE.soil[v & 3];
            const speck = PALETTE.soilSpeck;
            cTL = (v & 7) === 0 ? speck : c;
            cTR = c;
            cBL = c;
            cBR = (v & 15) === 3 ? speck : PALETTE.soil[(v + 1) & 3];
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
              } else if (treeStage === 2) {
                cTL = PALETTE.treeCrownBright;
                cTR = PALETTE.treeCrownMid;
                cBL = PALETTE.treeCrownDark;
                cBR = PALETTE.treeTrunk;
              } else {
                cTL = PALETTE.treeCrownMid;
                cTR = PALETTE.treeCrownBright;
                cBL = floor;
                cBR = PALETTE.treeTrunk;
              }
            } else {
              cTL = floor;
              cTR = PALETTE.forestFloor[(v + 1) & 3];
              cBL = PALETTE.forestFloor[(v + 2) & 3];
              cBR = floor;
            }
            break;
          }

          case TileType.MOUNTAIN: {
            const c = PALETTE.mountainBase[v & 3];
            const nwElev = x > 0 && y > 0 ? elevation[idx - WORLD_W - 1] : elevation[idx];
            const seElev =
              x < WORLD_W - 1 && y < WORLD_H - 1 ? elevation[idx + WORLD_W + 1] : elevation[idx];
            const curElev = elevation[idx];

            cTL = curElev >= nwElev ? PALETTE.mountainLight : c;
            cTR = c;
            cBL = c;
            cBR = curElev > seElev + 2 ? PALETTE.mountainShadow : PALETTE.mountainBase[(v + 2) & 3];
            break;
          }

          case TileType.SNOW: {
            const c = PALETTE.snow[v & 3];
            const seTile =
              x < WORLD_W - 1 && y < WORLD_H - 1 ? tiles[idx + WORLD_W + 1] : TileType.SNOW;
            cTL = PALETTE.snow[2];
            cTR = c;
            cBL = c;
            cBR = seTile < TileType.SNOW ? PALETTE.snowShadow : PALETTE.snow[(v + 1) & 3];
            break;
          }

          case TileType.ASH: {
            const c = PALETTE.ash[v & 3];
            cTL = (v & 5) === 0 ? PALETTE.ashChar : c;
            cTR = c;
            cBL = PALETTE.ash[(v + 1) & 3];
            cBR = (v & 11) === 3 ? PALETTE.ashChar : c;
            break;
          }

          case TileType.LAVA: {
            cTL = PALETTE.lavaMid;
            cTR = PALETTE.lavaBright;
            cBL = PALETTE.lavaDeep;
            cBR = PALETTE.lavaMid;
            break;
          }
        }

        base[py0 + px] = cTL;
        base[py0 + px + 1] = cTR;
        base[py1 + px] = cBL;
        base[py1 + px + 1] = cBR;
      }
    }
  }

  /**
   * Composes animated water waves/foam, pulsing molten lava, and flickering pixel fire
   * onto the ImageData buffer and uploads it to the offscreen canvas.
   */
  public renderAnimatedFrame(world: WorldData, waterTime: number, fxTime: number): void {
    const frame = this.framePixels;
    frame.set(this.basePixels);

    const { tiles, variant, fire, lavaTemp } = world;
    const shore = this.shorelineMask;
    const pw = this.pixelW;

    const waveStep = Math.floor(waterTime * 3.5);
    const foamPhase = Math.sin(waterTime * 2.6);
    const glintTick = Math.floor(waterTime * 2.2);
    const fireTick = Math.floor(fxTime * 12);
    const lavaTick = Math.floor(fxTime * 4.5);

    for (let y = 0; y < WORLD_H; y++) {
      const row = y * WORLD_W;
      const py0 = y * SUB_PIXEL * pw;
      const py1 = (y * SUB_PIXEL + 1) * pw;

      for (let x = 0; x < WORLD_W; x++) {
        const idx = row + x;
        const tile = tiles[idx];
        const f = fire[idx];

        if (
          tile !== TileType.DEEP_WATER &&
          tile !== TileType.SHALLOW_WATER &&
          tile !== TileType.LAVA &&
          f === 0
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
          // Pulsing incandescent magma texture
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
            // Cooling crusted magma veins
            frame[py0 + px] = pulse < 5 ? PALETTE.lavaMid : PALETTE.lavaCrust;
            frame[py0 + px + 1] = PALETTE.lavaDeep;
            frame[py1 + px] = PALETTE.lavaCrust;
            frame[py1 + px + 1] = pulse > 10 ? PALETTE.lavaBright : PALETTE.lavaDeep;
          }
        }

        // Flickering pixel flames rendered directly over burning tiles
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
      }
    }

    this.bufferCtx.putImageData(this.imgData, 0, 0);
  }
}
