import { CivCallbacks, CivSimulation } from './civSim';
import { CreatureCallbacks, CreatureSimulation } from './creatureSim';
import { RenderParticle, WorldPixelRenderer } from './renderer';
import { soundEngine } from './sound';
import {
  ALL_TOOLS,
  ArrowProjectile,
  BRUSH_SIZES,
  Boat,
  BrushSizeId,
  BuildingKind,
  Creature,
  CreatureKind,
  GamePhase,
  House,
  HudSnapshot,
  Kingdom,
  Port,
  RaceId,
  SimSpeed,
  TileType,
  ToolId,
  WorldBannerEvent,
  WorldData,
  WorldEntity,
  WorldPreset,
  WorldSizeId,
} from './types';
import { computeWorldStats, generateWorld } from './worldGen';
import { ChronicleEntry, loadWorldFromStorage, saveWorldToStorage } from './worldStorage';

interface PixelCloud {
  x: number; // world tile coords
  y: number;
  speed: number; // tiles per second
  puffs: Array<{ dx: number; dy: number; w: number; h: number }>;
}

interface CameraState {
  x: number; // world tile coordinate at center of viewport
  y: number;
  zoom: number; // screen CSS pixels per 1 world tile
  targetZoom: number;
}

interface LightningBolt {
  points: Array<{ x: number; y: number }>;
  branch: Array<{ x: number; y: number }>;
  life: number;
  maxLife: number;
}

interface MeteorProjectile {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  x: number;
  y: number;
  elapsed: number;
  duration: number;
  craterRadius: number;
}

interface ShockwaveEffect {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
}

interface TsarBombProjectile {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  x: number;
  y: number;
  elapsed: number;
  duration: number;
  blastRadius: number;
}

interface MushroomCloudEffect {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  scale: number;
}

interface ActiveTornado {
  x: number;
  y: number;
  angle: number;
  age: number;
  maxAge: number;
  spinPhase: number;
  damageAccum: number;
  windAccum: number;
  radius: number;
}

interface EarthquakeCrackEffect {
  segments: Array<{ x0: number; y0: number; x1: number; y1: number }>;
  life: number;
  maxLife: number;
}

const TOOL_PARTICLE_COLORS: Record<string, string[]> = {
  deep_water: ['#266ec2', '#499be6', '#7ac7f8'],
  shallow_water: ['#49a5e0', '#87d2f8', '#d4f2ff'],
  sand: ['#f0d98c', '#e0c068', '#fff0b8'],
  grass: ['#67ba3e', '#8bd455', '#4c942c'],
  mountain: ['#8a94a2', '#646d7a', '#dce8f4'],
  forest: ['#2d8237', '#49a846', '#1e5c29'],
  lava: ['#ff5e1a', '#ff9b24', '#ffe066'],
  fire: ['#ff6a1a', '#ffaa24', '#fff08a'],
};

const MAX_PARTICLES = 460;

export class WorldEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private renderer: WorldPixelRenderer;
  private civSim: CivSimulation;
  private creatureSim: CreatureSimulation;
  private world: WorldData;

  // Offscreen cached territory borders canvas (dynamically sized, rebaked only when dirty)
  private borderCanvas: HTMLCanvasElement;
  private borderCtx: CanvasRenderingContext2D;
  private borderImgData: ImageData;
  private borderPixels: Uint32Array;
  private territoryDirty = true;
  private showBorders = true;
  private showClouds = true;
  private clouds: PixelCloud[] = [];
  private lastLightningLogTime = 0;

  // Interactive minimap canvas attached from UI
  private minimapCanvas: HTMLCanvasElement | null = null;
  private minimapCtx: CanvasRenderingContext2D | null = null;

  private camera: CameraState = {
    x: 100,
    y: 70,
    zoom: 6,
    targetZoom: 6,
  };

  private phase: GamePhase = 'TITLE';
  private activeTool: ToolId = 'grass';
  private activeBrushSize: BrushSizeId = 'medium';
  private simSpeed: SimSpeed = 1;

  // Active inspection target
  private inspectedTarget: { kind: 'unit' | 'kingdom'; id: number } | null = null;
  private nextEventId = 1;

  // Simulation time & counters
  private yearFloat = 1;
  private waterTime = 0;
  private fxTime = 0;
  private titlePanTime = 0;
  private simTickAccum = 0;
  private fireTickAccum = 0;
  private lavaTickAccum = 0;
  private rainHoldAccum = 0;
  private landPercent = 50;
  private treeCount = 0;
  private activeFireCount = 0;
  private activeLavaCount = 0;

  // Screen & camera feedback effects
  private shakeIntensity = 0;
  private flashAlpha = 0;
  private flashColor = '#ffffff';

  // Active disaster VFX
  private particles: RenderParticle[] = [];
  private lightningBolts: LightningBolt[] = [];
  private meteors: MeteorProjectile[] = [];
  private shockwaves: ShockwaveEffect[] = [];
  private tsarBombs: TsarBombProjectile[] = [];
  private mushroomClouds: MushroomCloudEffect[] = [];
  private tornadoes: ActiveTornado[] = [];
  private quakeCracks: EarthquakeCrackEffect[] = [];
  private arrows: ArrowProjectile[] = [];

  // Input state (isolated from React)
  private heldKeys = new Set<string>();
  private isSpaceHeld = false;
  private isPainting = false;
  private isPanning = false;
  private panLastClientX = 0;
  private panLastClientY = 0;
  private lastPaintTileX = -1;
  private lastPaintTileY = -1;
  private hoverTileX = -1;
  private hoverTileY = -1;
  private pointerInside = false;

  // Viewport geometry
  private viewW = 1;
  private viewH = 1;
  private dpr = 1;

  // Loop management
  private rafId: number | null = null;
  private lastFrameTs = 0;
  private fpsSamples: number[] = [];
  private currentFps = 60;
  private hudEmitAccum = 0;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onCursorModeChange?: (mode: 'paint' | 'grab' | 'grabbing' | 'inspect') => void;
  private onBannerEvent?: (event: WorldBannerEvent) => void;

  // Reusable scratch buffers (resized dynamically with world dimensions)
  private fireNext = new Uint8Array(200 * 140);
  private civCallbacks: CivCallbacks;
  private creatureCallbacks: CreatureCallbacks;

  constructor(
    canvas: HTMLCanvasElement,
    initialPreset: WorldPreset,
    initialSize: WorldSizeId,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onCursorModeChange?: (mode: 'paint' | 'grab' | 'grabbing' | 'inspect') => void,
    onBannerEvent?: (event: WorldBannerEvent) => void
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Could not initialize main 2D canvas context');
    ctx.imageSmoothingEnabled = false;
    this.ctx = ctx;

    this.onHudUpdate = onHudUpdate;
    this.onCursorModeChange = onCursorModeChange;
    this.onBannerEvent = onBannerEvent;

    // Offscreen border overlay canvas
    this.borderCanvas = document.createElement('canvas');
    this.borderCanvas.width = 200;
    this.borderCanvas.height = 140;
    const bCtx = this.borderCanvas.getContext('2d');
    if (!bCtx) throw new Error('Could not initialize border overlay context');
    bCtx.imageSmoothingEnabled = false;
    this.borderCtx = bCtx;
    this.borderImgData = bCtx.createImageData(200, 140);
    this.borderPixels = new Uint32Array(this.borderImgData.data.buffer);

    this.renderer = new WorldPixelRenderer();
    this.civSim = new CivSimulation();
    this.creatureSim = new CreatureSimulation();
    this.civCallbacks = {
      onTileModified: (minX, minY, maxX, maxY) => {
        this.renderer.bakeRegion(this.world, minX, minY, maxX, maxY);
      },
      onTerritoryDirty: () => {
        this.territoryDirty = true;
      },
      onCombatSparks: (x, y, colorA, colorB) => {
        for (let i = 0; i < 5; i++) {
          const a = Math.random() * Math.PI * 2;
          const spd = 6 + Math.random() * 14;
          const colors = ['#ffffff', '#fff59d', '#ff6b4a', colorA, colorB];
          this.pushParticle({
            kind: 'spark',
            x,
            y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd - 4,
            gravity: 22,
            life: 0,
            maxLife: 0.18 + Math.random() * 0.16,
            color: colors[Math.floor(Math.random() * colors.length)],
            size: 0.9,
          });
        }
      },
      onWoodChips: (x, y) => {
        for (let i = 0; i < 4; i++) {
          const a = Math.random() * Math.PI * 2;
          const spd = 3 + Math.random() * 7;
          this.pushParticle({
            kind: 'debris',
            x,
            y,
            vx: Math.cos(a) * spd,
            vy: -4 - Math.random() * 5,
            gravity: 26,
            life: 0,
            maxLife: 0.25 + Math.random() * 0.18,
            color: Math.random() > 0.4 ? '#8c5e35' : '#4a9e3f',
            size: 0.85,
          });
        }
      },
      onBuildDust: (x, y, color) => {
        for (let i = 0; i < 7; i++) {
          const a = Math.random() * Math.PI * 2;
          const spd = 3 + Math.random() * 8;
          this.pushParticle({
            kind: 'paint',
            x,
            y,
            vx: Math.cos(a) * spd,
            vy: -4 - Math.random() * 6,
            gravity: 20,
            life: 0,
            maxLife: 0.3 + Math.random() * 0.22,
            color: i < 3 ? color : '#e2d5be',
            size: 1.0,
          });
        }
      },
      onWaterSplash: (x, y, count = 4) => {
        for (let i = 0; i < count; i++) {
          const a = Math.random() * Math.PI * 2;
          const spd = 1.5 + Math.random() * 5.2;
          this.pushParticle({
            kind: 'paint',
            x: x + (Math.random() - 0.5) * 0.45,
            y: y + (Math.random() - 0.5) * 0.45,
            vx: Math.cos(a) * spd * 0.65,
            vy: Math.sin(a) * spd * 0.4 - 1.5 - Math.random() * 2.5,
            gravity: 11,
            life: 0,
            maxLife: 0.24 + Math.random() * 0.2,
            color: i % 2 === 0 ? '#e6f8ff' : '#8fd8ff',
            size: 0.8 + Math.random() * 0.35,
          });
        }
      },
      onDiplomacyWave: (x, y, color, maxR) => {
        this.shockwaves.push({
          x,
          y,
          radius: 0.8,
          maxRadius: maxR,
          life: 0,
          maxLife: 0.48,
          color,
        });
      },
      onBannerEvent: (text, accent) => {
        this.emitWorldEvent(text, accent);
      },
      onFireArrow: (sx, sy, tx, ty, color, damage, attackerKingdomId, targetKind, targetId) => {
        if (this.arrows.length >= 120) return;
        const dx = tx - sx;
        const dy = ty - sy;
        const dist = Math.max(0.5, Math.hypot(dx, dy));
        const speed = 26;
        const maxLife = Math.min(0.9, dist / speed);
        this.arrows.push({
          x: sx,
          y: sy,
          vx: (dx / dist) * speed,
          vy: (dy / dist) * speed,
          startX: sx,
          startY: sy,
          targetX: tx,
          targetY: ty,
          life: 0,
          maxLife,
          color,
          damage,
          attackerKingdomId,
          targetKind,
          targetId,
        });
      },
      onForgeSparks: (x, y, isCampfire = false) => {
        const count = isCampfire ? 3 : 4;
        for (let i = 0; i < count; i++) {
          const colors = isCampfire
            ? ['#ff5722', '#ff9800', '#ffe066']
            : ['#ffe066', '#ff9f1c', '#ffffff', '#ff6b2b'];
          this.pushParticle({
            kind: 'ember',
            x: x + (Math.random() - 0.5) * 0.8,
            y: y + (Math.random() - 0.5) * 0.4,
            vx: (Math.random() - 0.5) * (isCampfire ? 2.5 : 5.5),
            vy: -(3.5 + Math.random() * (isCampfire ? 4.5 : 7.5)),
            gravity: isCampfire ? -1.5 : 9,
            life: 0,
            maxLife: 0.35 + Math.random() * 0.35,
            color: colors[Math.floor(Math.random() * colors.length)],
            size: isCampfire ? 0.75 : 0.8,
          });
        }
      },
    };

    this.creatureCallbacks = {
      onIgniteArea: (cx, cy, radius) => {
        const w = this.world.width;
        const h = this.world.height;
        const rCeil = Math.ceil(radius);
        const minX = Math.max(1, cx - rCeil);
        const maxX = Math.min(w - 2, cx + rCeil);
        const minY = Math.max(1, cy - rCeil);
        const maxY = Math.min(h - 2, cy + rCeil);
        const { tiles } = this.world;
        for (let y = minY; y <= maxY; y++) {
          for (let x = minX; x <= maxX; x++) {
            const d = Math.hypot(x - cx, y - cy);
            if (d > radius) continue;
            const idx = y * w + x;
            const t = tiles[idx] as TileType;
            if (t === TileType.DEEP_WATER || t === TileType.SHALLOW_WATER || t === TileType.LAVA) {
              continue;
            }
            if (t === TileType.SNOW) {
              tiles[idx] = TileType.MOUNTAIN;
              this.renderer.bakeRegion(this.world, x, y, x, y);
              continue;
            }
            if (Math.random() < 0.72) {
              this.igniteTile(idx, 185 + Math.floor(Math.random() * 60));
            }
          }
        }
        this.spawnFireParticles(cx + 0.5, cy + 0.5, 4);
      },
      onDragonFireStream: (sx, sy, tx, ty) => {
        const dx = tx - sx;
        const dy = ty - sy;
        const dist = Math.hypot(dx, dy) || 1;
        for (let i = 0; i < 3; i++) {
          const t = Math.random() * 0.85;
          const px = sx + dx * t + (Math.random() - 0.5) * 1.1;
          const py = sy + dy * t + (Math.random() - 0.5) * 1.1;
          const isSmoke = i === 2 && Math.random() < 0.4;
          this.pushParticle({
            kind: isSmoke ? 'smoke' : 'ember',
            x: px,
            y: py,
            vx: (dx / dist) * (10 + Math.random() * 8) + (Math.random() - 0.5) * 4,
            vy: (dy / dist) * (10 + Math.random() * 8) + (Math.random() - 0.5) * 4 - 1.5,
            gravity: isSmoke ? -2 : 4,
            life: 0,
            maxLife: isSmoke ? 0.42 : 0.24 + Math.random() * 0.16,
            color: isSmoke
              ? '#3f3b45'
              : Math.random() > 0.45
              ? '#ff6e1a'
              : '#ffe066',
            size: isSmoke ? 1.3 : 1.15,
          });
        }
      },
      onCombatSparks: (x, y, colorA, colorB) => this.civCallbacks.onCombatSparks(x, y, colorA, colorB),
      onPlagueBurst: (x, y) => {
        for (let i = 0; i < 8; i++) {
          const a = Math.random() * Math.PI * 2;
          const spd = 2.5 + Math.random() * 7;
          this.pushParticle({
            kind: 'paint',
            x,
            y,
            vx: Math.cos(a) * spd,
            vy: -3 - Math.random() * 5,
            gravity: 12,
            life: 0,
            maxLife: 0.32 + Math.random() * 0.24,
            color: i % 2 === 0 ? '#a3e635' : '#4d7c0f',
            size: 1.0,
          });
        }
      },
      onDiplomacyWave: (x, y, color, maxR) => this.civCallbacks.onDiplomacyWave(x, y, color, maxR),
      onBannerEvent: (text, accent) => this.emitWorldEvent(text, accent),
      onCivChanged: () => {
        this.territoryDirty = true;
        this.civSim.recomputeKingdomMetrics(this.world);
      },
    };

    this.world = generateWorld(initialPreset, initialSize);
    this.syncWorldBuffers();
    this.initClouds();
    this.renderer.bakeFullWorld(this.world);
    this.refreshWorldStats();

    this.resize();
    this.fitCameraToWorld(true);
    this.attachEvents();
    this.startLoop();
  }

  private syncWorldBuffers(): void {
    const w = this.world.width;
    const h = this.world.height;
    if (this.borderCanvas.width !== w || this.borderCanvas.height !== h) {
      this.borderCanvas.width = w;
      this.borderCanvas.height = h;
      this.borderCtx.imageSmoothingEnabled = false;
      this.borderImgData = this.borderCtx.createImageData(w, h);
      this.borderPixels = new Uint32Array(this.borderImgData.data.buffer);
      this.territoryDirty = true;
    }
    if (this.fireNext.length !== w * h) {
      this.fireNext = new Uint8Array(w * h);
    }
  }

  public attachMinimapCanvas(canvas: HTMLCanvasElement | null): void {
    this.minimapCanvas = canvas;
    if (canvas) {
      const mCtx = canvas.getContext('2d', { alpha: false });
      if (mCtx) {
        mCtx.imageSmoothingEnabled = false;
        this.minimapCtx = mCtx;
        this.drawMinimap();
      } else {
        this.minimapCtx = null;
      }
    } else {
      this.minimapCtx = null;
    }
  }

  public panCameraToNormalized(nx: number, ny: number): void {
    const clampedNx = Math.max(0, Math.min(1, nx));
    const clampedNy = Math.max(0, Math.min(1, ny));
    this.camera.x = clampedNx * this.world.width;
    this.camera.y = clampedNy * this.world.height;
    this.clampCamera();
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.detachEvents();
  }

  public setPhase(phase: GamePhase): void {
    this.phase = phase;
    if (phase === 'PLAYING') {
      this.fitCameraToWorld(false);
    }
    this.updateCursorMode();
    this.emitHudSnapshot();
  }

  public setTool(tool: ToolId): void {
    this.activeTool = tool;
    this.updateCursorMode();
  }

  public setBrushSize(size: BrushSizeId): void {
    this.activeBrushSize = size;
  }

  public setSpeed(speed: SimSpeed): void {
    this.simSpeed = speed;
    this.emitHudSnapshot();
  }

  public setShowBorders(show: boolean): void {
    this.showBorders = show;
  }

  public setShowClouds(show: boolean): void {
    this.showClouds = show;
  }

  public clearInspection(): void {
    this.inspectedTarget = null;
    this.emitHudSnapshot();
  }

  public inspectKingdom(kingdomId: number): void {
    this.inspectedTarget = { kind: 'kingdom', id: kingdomId };
    this.emitHudSnapshot();
  }

  public saveToLocalStorage(chronicle: ChronicleEntry[]): boolean {
    const ok = saveWorldToStorage(this.world, this.yearFloat, chronicle);
    if (ok) {
      soundEngine.playSaveLoadChime(false);
    }
    return ok;
  }

  public loadFromLocalStorage(): {
    preset: WorldPreset;
    sizeId: WorldSizeId;
    year: number;
    chronicle: ChronicleEntry[];
  } | null {
    const loaded = loadWorldFromStorage();
    if (!loaded) return null;

    this.world = loaded.world;
    this.syncWorldBuffers();
    this.initClouds();
    this.yearFloat = loaded.year;
    this.civSim.syncIdsFromWorld(this.world);
    this.creatureSim.syncIdsFromWorld(this.world);

    let fireCnt = 0;
    let lavaCnt = 0;
    for (let i = 0; i < this.world.tiles.length; i++) {
      if (this.world.fire[i] > 0) fireCnt++;
      if (this.world.tiles[i] === TileType.LAVA) lavaCnt++;
    }
    this.activeFireCount = fireCnt;
    this.activeLavaCount = lavaCnt;

    this.particles.length = 0;
    this.lightningBolts.length = 0;
    this.meteors.length = 0;
    this.shockwaves.length = 0;
    this.tsarBombs.length = 0;
    this.mushroomClouds.length = 0;
    this.tornadoes.length = 0;
    this.quakeCracks.length = 0;
    this.arrows.length = 0;
    this.inspectedTarget = null;
    this.territoryDirty = true;

    this.renderer.bakeFullWorld(this.world);
    this.civSim.recomputeKingdomMetrics(this.world);
    this.refreshWorldStats();
    this.fitCameraToWorld(false);
    soundEngine.playSaveLoadChime(true);
    this.emitHudSnapshot();

    return {
      preset: this.world.preset,
      sizeId: this.world.sizeId,
      year: Math.floor(this.yearFloat),
      chronicle: loaded.chronicle,
    };
  }

  public exportMapPng(): { dataUrl: string; year: number } {
    const w = this.world.width;
    const h = this.world.height;
    const scale = w > 350 ? 4 : w > 250 ? 5 : 6;
    const expCanvas = document.createElement('canvas');
    expCanvas.width = w * scale;
    expCanvas.height = h * scale;
    const eCtx = expCanvas.getContext('2d');
    if (!eCtx) {
      return { dataUrl: this.canvas.toDataURL('image/png'), year: Math.floor(this.yearFloat) };
    }
    eCtx.imageSmoothingEnabled = false;

    this.renderer.renderAnimatedFrame(this.world, this.waterTime, this.fxTime, 0, 0, w - 1, h - 1, true);
    eCtx.drawImage(
      this.renderer.bufferCanvas,
      0,
      0,
      this.renderer.bufferCanvas.width,
      this.renderer.bufferCanvas.height,
      0,
      0,
      expCanvas.width,
      expCanvas.height
    );

    if (this.showBorders && this.world.kingdoms.length > 0) {
      if (this.territoryDirty) this.rebakeTerritoryBorders();
      eCtx.drawImage(this.borderCanvas, 0, 0, w, h, 0, 0, expCanvas.width, expCanvas.height);
    }

    // Temporarily render houses, units, clouds, and kingdom labels at exact export scale
    const prevZoom = this.camera.zoom;
    const prevW = this.viewW;
    const prevH = this.viewH;
    this.camera.zoom = scale;
    this.viewW = expCanvas.width;
    this.viewH = expCanvas.height;

    if (this.world.ports.length > 0) this.drawPorts(eCtx, 0, 0);
    if (this.world.boats.length > 0) this.drawBoats(eCtx, 0, 0);
    if (this.world.houses.length > 0) this.drawHouses(eCtx, 0, 0);
    if (this.world.entities.length > 0) this.drawUnits(eCtx, 0, 0);
    if (this.world.creatures.length > 0) {
      this.drawGroundCreatures(eCtx, 0, 0);
      this.drawFlyingDragons(eCtx, 0, 0);
    }
    if (this.showClouds) this.drawClouds(eCtx, 0, 0);
    if (this.showBorders && this.world.kingdoms.length > 0) this.drawKingdomLabels(eCtx, 0, 0);

    this.camera.zoom = prevZoom;
    this.viewW = prevW;
    this.viewH = prevH;

    soundEngine.playCameraShutter();
    return { dataUrl: expCanvas.toDataURL('image/png'), year: Math.floor(this.yearFloat) };
  }

  private emitWorldEvent(text: string, accent: string): void {
    if (this.onBannerEvent) {
      this.onBannerEvent({
        text,
        accent,
        year: Math.floor(this.yearFloat),
        id: this.nextEventId++,
      });
    }
  }

  private initClouds(): void {
    this.clouds = [];
    const w = this.world.width;
    const h = this.world.height;
    const shapes: Array<Array<{ dx: number; dy: number; w: number; h: number }>> = [
      [
        { dx: 0, dy: 2, w: 16, h: 4 },
        { dx: 3, dy: 0, w: 9, h: 3 },
        { dx: 7, dy: 1, w: 7, h: 4 },
      ],
      [
        { dx: 0, dy: 2, w: 22, h: 5 },
        { dx: 4, dy: 0, w: 12, h: 3 },
        { dx: 11, dy: 1, w: 8, h: 4 },
      ],
      [
        { dx: 0, dy: 1, w: 12, h: 3 },
        { dx: 2, dy: 0, w: 7, h: 2 },
      ],
    ];

    const cloudCount = w > 350 ? 26 : w > 250 ? 18 : 11;
    for (let i = 0; i < cloudCount; i++) {
      this.clouds.push({
        x: (i / cloudCount) * (w + 40) - 20 + Math.random() * 14,
        y: 6 + ((i * 19 + Math.random() * 16) % Math.max(16, h - 18)),
        speed: 1.1 + Math.random() * 1.4,
        puffs: shapes[i % shapes.length],
      });
    }
  }

  public regenerateWorld(preset: WorldPreset, sizeId?: WorldSizeId): void {
    const nextSize = sizeId ?? this.world.sizeId;
    this.world = generateWorld(preset, nextSize);
    this.syncWorldBuffers();
    this.initClouds();
    this.civSim.reset();
    this.creatureSim.reset();
    this.renderer.bakeFullWorld(this.world);
    this.territoryDirty = true;
    this.inspectedTarget = null;
    this.yearFloat = 1;
    this.activeFireCount = 0;
    this.activeLavaCount = 0;
    this.particles.length = 0;
    this.lightningBolts.length = 0;
    this.meteors.length = 0;
    this.shockwaves.length = 0;
    this.tsarBombs.length = 0;
    this.mushroomClouds.length = 0;
    this.tornadoes.length = 0;
    this.quakeCracks.length = 0;
    this.arrows.length = 0;
    this.shakeIntensity = 0;
    this.flashAlpha = 0;
    this.refreshWorldStats();
    this.fitCameraToWorld(this.phase === 'TITLE');
    soundEngine.playWorldGenerated();
    this.emitHudSnapshot();
  }

  public fitCameraToWorld(instant = false): void {
    const w = this.world.width;
    const h = this.world.height;
    const padX = 56;
    const padY = 148;
    const availW = Math.max(200, this.viewW - padX);
    const availH = Math.max(200, this.viewH - padY);
    const fitZoom = Math.min(availW / w, availH / h);
    const clampedZoom = Math.max(0.85, Math.min(18, fitZoom));

    this.camera.x = w / 2;
    this.camera.y = h / 2;
    this.camera.targetZoom = clampedZoom;
    if (instant) {
      this.camera.zoom = clampedZoom;
    }
  }

  public zoomByStep(factor: number): void {
    const minZoom = this.getMinZoom();
    this.camera.targetZoom = Math.max(minZoom, Math.min(36, this.camera.targetZoom * factor));
  }

  private getMinZoom(): number {
    const fit = Math.min((this.viewW * 0.88) / this.world.width, (this.viewH * 0.84) / this.world.height);
    return Math.max(0.75, Math.min(fit * 0.78, 4));
  }

  private getBrushRadius(): number {
    const spec = BRUSH_SIZES.find((b) => b.id === this.activeBrushSize);
    return spec ? spec.radius : 6.2;
  }

  private isClickStrikeTool(tool: ToolId): boolean {
    const spec = ALL_TOOLS.find((t) => t.id === tool);
    return Boolean(spec?.isClickStrike);
  }

  private refreshWorldStats(): void {
    const stats = computeWorldStats(this.world);
    this.landPercent = stats.landPercent;
    this.treeCount = stats.treeCount;
  }

  private resize = (): void => {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    this.viewW = Math.max(1, Math.floor(rect?.width ?? window.innerWidth));
    this.viewH = Math.max(1, Math.floor(rect?.height ?? window.innerHeight));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(this.viewW * this.dpr);
    this.canvas.height = Math.floor(this.viewH * this.dpr);
    this.ctx.imageSmoothingEnabled = false;
  };

  private screenToWorld(clientX: number, clientY: number): { wx: number; wy: number } {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const wx = (sx - this.viewW / 2) / this.camera.zoom + this.camera.x;
    const wy = (sy - this.viewH / 2) / this.camera.zoom + this.camera.y;
    return { wx, wy };
  }

  private clampCamera(): void {
    const w = this.world.width;
    const h = this.world.height;
    const marginX = Math.max(16, w * 0.12);
    const marginY = Math.max(16, h * 0.12);
    this.camera.x = Math.max(-marginX, Math.min(w + marginX, this.camera.x));
    this.camera.y = Math.max(-marginY, Math.min(h + marginY, this.camera.y));
  }

  private updateCursorMode(): void {
    if (!this.onCursorModeChange) return;
    if (this.phase === 'TITLE') {
      this.onCursorModeChange('grab');
      return;
    }
    if (this.isPanning) {
      this.onCursorModeChange('grabbing');
    } else if (this.isSpaceHeld) {
      this.onCursorModeChange('grab');
    } else if (this.activeTool === 'inspect') {
      this.onCursorModeChange('inspect');
    } else {
      this.onCursorModeChange('paint');
    }
  }

  // ---- Input event handlers ----

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this.phase === 'TITLE') return;

    this.pointerInside = true;

    if (e.button === 2 || e.button === 1 || (e.button === 0 && this.isSpaceHeld)) {
      e.preventDefault();
      this.isPanning = true;
      this.panLastClientX = e.clientX;
      this.panLastClientY = e.clientY;
      this.canvas.setPointerCapture(e.pointerId);
      this.updateCursorMode();
      return;
    }

    if (e.button === 0) {
      const { wx, wy } = this.screenToWorld(e.clientX, e.clientY);
      const tx = Math.floor(wx);
      const ty = Math.floor(wy);
      this.hoverTileX = tx;
      this.hoverTileY = ty;

      if (tx < 0 || tx >= this.world.width || ty < 0 || ty >= this.world.height) return;

      if (this.isClickStrikeTool(this.activeTool)) {
        this.triggerClickStrike(this.activeTool, tx, ty, wx, wy);
        return;
      }

      this.isPainting = true;
      this.canvas.setPointerCapture(e.pointerId);
      this.applyBrushAt(tx, ty);
      this.lastPaintTileX = tx;
      this.lastPaintTileY = ty;
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    this.pointerInside = true;

    if (this.isPanning) {
      const dx = e.clientX - this.panLastClientX;
      const dy = e.clientY - this.panLastClientY;
      this.panLastClientX = e.clientX;
      this.panLastClientY = e.clientY;

      this.camera.x -= dx / this.camera.zoom;
      this.camera.y -= dy / this.camera.zoom;
      this.clampCamera();
      return;
    }

    const { wx, wy } = this.screenToWorld(e.clientX, e.clientY);
    const tx = Math.floor(wx);
    const ty = Math.floor(wy);
    this.hoverTileX = tx;
    this.hoverTileY = ty;

    if (this.isPainting && this.phase === 'PLAYING') {
      this.paintStrokeLine(this.lastPaintTileX, this.lastPaintTileY, tx, ty);
      this.lastPaintTileX = tx;
      this.lastPaintTileY = ty;
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.isPanning) {
      this.isPanning = false;
      this.updateCursorMode();
    }
    if (this.isPainting) {
      this.isPainting = false;
      this.lastPaintTileX = -1;
      this.lastPaintTileY = -1;
      this.refreshWorldStats();
    }
    if (this.canvas.hasPointerCapture(e.pointerId)) {
      this.canvas.releasePointerCapture(e.pointerId);
    }
  };

  private onPointerLeave = (): void => {
    this.pointerInside = false;
    this.hoverTileX = -1;
    this.hoverTileY = -1;
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.phase === 'TITLE') return;
    e.preventDefault();

    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    const beforeWx = (sx - this.viewW / 2) / this.camera.zoom + this.camera.x;
    const beforeWy = (sy - this.viewH / 2) / this.camera.zoom + this.camera.y;

    const zoomFactor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    const minZoom = this.getMinZoom();
    const newZoom = Math.max(minZoom, Math.min(36, this.camera.zoom * zoomFactor));

    this.camera.zoom = newZoom;
    this.camera.targetZoom = newZoom;

    this.camera.x = beforeWx - (sx - this.viewW / 2) / newZoom;
    this.camera.y = beforeWy - (sy - this.viewH / 2) / newZoom;
    this.clampCamera();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.phase === 'TITLE') return;

    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    const code = e.code;
    if (code === 'Space') {
      e.preventDefault();
      if (!this.isSpaceHeld) {
        this.isSpaceHeld = true;
        this.updateCursorMode();
      }
      return;
    }

    if (
      code === 'KeyW' ||
      code === 'KeyA' ||
      code === 'KeyS' ||
      code === 'KeyD' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
      this.heldKeys.add(code);
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'Space') {
      this.isSpaceHeld = false;
      this.updateCursorMode();
    }
    this.heldKeys.delete(e.code);
  };

  private onWindowBlur = (): void => {
    this.heldKeys.clear();
    this.isSpaceHeld = false;
    this.isPanning = false;
    this.isPainting = false;
    this.updateCursorMode();
  };

  private attachEvents(): void {
    window.addEventListener('resize', this.resize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);

    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('pointerleave', this.onPointerLeave);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
  }

  private detachEvents(): void {
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);

    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.canvas.removeEventListener('wheel', this.onWheel);
  }

  // ---- Particle spawners (pooled) ----

  private pushParticle(p: RenderParticle): void {
    if (this.particles.length >= MAX_PARTICLES) {
      this.particles.shift();
    }
    this.particles.push(p);
  }

  private spawnSteamBurst(wx: number, wy: number, count = 3): void {
    for (let i = 0; i < count; i++) {
      this.pushParticle({
        kind: 'steam',
        x: wx + (Math.random() - 0.5) * 1.1,
        y: wy + (Math.random() - 0.5) * 0.8,
        vx: (Math.random() - 0.5) * 3.5,
        vy: -5 - Math.random() * 6,
        gravity: -2,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.4,
        color: Math.random() > 0.35 ? '#eef6ff' : '#c6deee',
        size: 1.1 + Math.random() * 0.9,
      });
    }
  }

  private spawnFireParticles(wx: number, wy: number, count = 1): void {
    for (let i = 0; i < count; i++) {
      const isSmoke = Math.random() < 0.46;
      if (isSmoke) {
        this.pushParticle({
          kind: 'smoke',
          x: wx + (Math.random() - 0.5) * 0.9,
          y: wy - 0.3,
          vx: (Math.random() - 0.5) * 2.6 + 0.8,
          vy: -4.5 - Math.random() * 4.5,
          gravity: -1.5,
          life: 0,
          maxLife: 0.55 + Math.random() * 0.55,
          color: Math.random() > 0.5 ? '#48454d' : '#2f2d33',
          size: 1.2 + Math.random() * 0.8,
        });
      } else {
        const emberColors = ['#ff5a1a', '#ff9824', '#ffe46b'];
        this.pushParticle({
          kind: 'ember',
          x: wx + (Math.random() - 0.5) * 0.9,
          y: wy,
          vx: (Math.random() - 0.5) * 4.5,
          vy: -6 - Math.random() * 8,
          gravity: -1,
          life: 0,
          maxLife: 0.35 + Math.random() * 0.38,
          color: emberColors[Math.floor(Math.random() * emberColors.length)],
          size: 0.85 + Math.random() * 0.4,
        });
      }
    }
  }

  private spawnRainDrops(cx: number, cy: number, radius: number): void {
    const r = Math.max(1.2, radius);
    const count = radius === 0 ? 3 : radius < 4 ? 7 : radius < 8 ? 14 : 22;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.sqrt(Math.random()) * r;
      const targetX = cx + Math.cos(angle) * dist;
      const targetY = cy + Math.sin(angle) * dist;
      const fallH = 7 + Math.random() * 9;
      this.pushParticle({
        kind: 'rain',
        x: targetX - fallH * 0.22,
        y: targetY - fallH,
        vx: 7.5,
        vy: 34 + Math.random() * 10,
        gravity: 0,
        life: 0,
        maxLife: fallH / 38,
        color: Math.random() > 0.35 ? '#7ed4ff' : '#c7efff',
        size: 1,
      });
    }
  }

  private spawnBrushParticles(wx: number, wy: number, radius: number, tool: ToolId): void {
    const colors = TOOL_PARTICLE_COLORS[tool];
    if (!colors) return;
    const count = radius === 0 ? 2 : radius < 4 ? 3 : 5;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.random() * Math.max(0.5, radius * 0.85);
      const speed = 3 + Math.random() * 9;
      this.pushParticle({
        kind: 'paint',
        x: wx + Math.cos(angle) * dist,
        y: wy + Math.sin(angle) * dist,
        vx: Math.cos(angle) * speed * 0.55,
        vy: -3 - Math.random() * 7,
        gravity: 28,
        life: 0,
        maxLife: 0.22 + Math.random() * 0.22,
        color: colors[Math.floor(Math.random() * colors.length)],
        size: 1 + (Math.random() > 0.65 ? 0.6 : 0),
      });
    }
  }

  // ---- Click-strike Disasters & Civilization Powers ----

  private triggerClickStrike(tool: ToolId, cx: number, cy: number, wx: number, wy: number): void {
    if (tool === 'lightning') {
      this.strikeLightning(cx, cy);
    } else if (tool === 'volcano') {
      this.createVolcano(cx, cy);
    } else if (tool === 'meteor') {
      this.launchMeteor(cx, cy);
    } else if (tool === 'tsar_bomb') {
      this.launchTsarBomb(cx, cy);
    } else if (tool === 'tornado') {
      this.spawnTornado(cx, cy);
    } else if (tool === 'earthquake') {
      this.triggerEarthquake(cx, cy);
    } else if (
      tool === 'spawn_human' ||
      tool === 'spawn_orc' ||
      tool === 'spawn_elf' ||
      tool === 'spawn_dwarf'
    ) {
      const race: RaceId =
        tool === 'spawn_human'
          ? 'human'
          : tool === 'spawn_orc'
          ? 'orc'
          : tool === 'spawn_elf'
          ? 'elf'
          : 'dwarf';
      const count =
        this.activeBrushSize === 'pixel'
          ? 1
          : this.activeBrushSize === 'small'
          ? 2
          : this.activeBrushSize === 'medium'
          ? 4
          : 7;
      this.civSim.spawnUnitsAt(
        this.world,
        race,
        cx,
        cy,
        count,
        this.getBrushRadius(),
        this.yearFloat,
        this.civCallbacks
      );
      this.emitHudSnapshot();
    } else if (
      tool === 'spawn_zombie' ||
      tool === 'spawn_dragon' ||
      tool === 'spawn_sheep' ||
      tool === 'spawn_wolf'
    ) {
      const kind: CreatureKind =
        tool === 'spawn_zombie'
          ? 'zombie'
          : tool === 'spawn_dragon'
          ? 'dragon'
          : tool === 'spawn_sheep'
          ? 'sheep'
          : 'wolf';
      const count =
        this.activeBrushSize === 'pixel'
          ? 1
          : this.activeBrushSize === 'small'
          ? 2
          : this.activeBrushSize === 'medium'
          ? 4
          : 7;
      this.creatureSim.spawnCreatureAt(
        this.world,
        kind,
        cx,
        cy,
        count,
        this.getBrushRadius(),
        this.creatureCallbacks
      );
      this.emitHudSnapshot();
    } else if (tool === 'provoke_war') {
      this.civSim.provokeWarAt(this.world, cx, cy, this.civCallbacks);
      this.emitHudSnapshot();
    } else if (tool === 'make_peace') {
      this.civSim.makePeaceAt(this.world, cx, cy, this.civCallbacks);
      this.emitHudSnapshot();
    } else if (tool === 'inspect') {
      const data = this.civSim.inspectAt(this.world, wx, wy, this.yearFloat);
      if (data) {
        this.inspectedTarget = { kind: data.kind, id: data.id };
        soundEngine.playUiClick(580);
      } else {
        this.inspectedTarget = null;
      }
      this.emitHudSnapshot();
    }
  }

  private applyRadialKnockback(
    cx: number,
    cy: number,
    radius: number,
    force: number,
    damage: number
  ): void {
    const rSq = radius * radius;
    for (let i = this.world.entities.length - 1; i >= 0; i--) {
      const ent = this.world.entities[i];
      const dx = ent.x - cx;
      const dy = ent.y - cy;
      const dSq = dx * dx + dy * dy;
      if (dSq < rSq && dSq > 0.001) {
        const d = Math.sqrt(dSq);
        const falloff = 1 - d / radius;
        ent.vx += (dx / d) * force * falloff;
        ent.vy += (dy / d) * force * falloff;
        ent.hp -= damage * falloff;
        ent.hitFlash = 1;
        if (ent.hp <= 0) {
          this.world.entities.splice(i, 1);
        }
      }
    }

    // Also blast & damage creatures (lightning & meteors can stop dragons and zombie hordes!)
    for (let i = this.world.creatures.length - 1; i >= 0; i--) {
      const cr = this.world.creatures[i];
      const dx = cr.x - cx;
      const dy = cr.y - cy;
      const dSq = dx * dx + dy * dy;
      if (dSq < rSq && dSq > 0.001) {
        const d = Math.sqrt(dSq);
        const falloff = 1 - d / radius;
        const pushScale = cr.kind === 'dragon' ? 0.35 : 1.0;
        cr.vx += (dx / d) * force * pushScale * falloff;
        cr.vy += (dy / d) * force * pushScale * falloff;
        // Divine strikes deal strong extra damage to boss dragons
        cr.hp -= damage * (cr.kind === 'dragon' ? 2.4 : 1.0) * falloff;
        cr.hitFlash = 1;
        if (cr.hp <= 0) {
          if (cr.kind === 'dragon') {
            this.emitWorldEvent('¡Un Dragón ha sido derrotado!', '#f8d264');
          }
          this.world.creatures.splice(i, 1);
        }
      }
    }

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const dx = p.x - cx;
      const dy = p.y - cy;
      const dSq = dx * dx + dy * dy;
      if (dSq < rSq && dSq > 0.01) {
        const d = Math.sqrt(dSq);
        const falloff = 1 - d / radius;
        p.vx += (dx / d) * force * 0.75 * falloff;
        p.vy += (dy / d) * force * 0.75 * falloff - 4 * falloff;
      }
    }
  }

  private strikeLightning(cx: number, cy: number): void {
    soundEngine.playLightning();

    const topY = Math.min(-18, cy - 58);
    const segments = 11;
    const points: Array<{ x: number; y: number }> = [];
    let curX = cx + (Math.random() - 0.5) * 14;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const py = topY + (cy + 0.5 - topY) * t;
      const px =
        i === segments
          ? cx + 0.5
          : curX + (cx + 0.5 - curX) * (t * 0.55) + (Math.random() - 0.5) * 5.2;
      points.push({ x: px, y: py });
      curX = px;
    }

    const branchStart = points[Math.floor(segments * 0.45)];
    const dir = Math.random() > 0.5 ? 1 : -1;
    const branch = [
      { x: branchStart.x, y: branchStart.y },
      { x: branchStart.x + dir * (3 + Math.random() * 4), y: branchStart.y + 6 },
      { x: branchStart.x + dir * (6 + Math.random() * 5), y: branchStart.y + 13 },
    ];

    this.lightningBolts.push({ points, branch, life: 0, maxLife: 0.28 });
    this.flashColor = '#dcf6ff';
    this.flashAlpha = 0.42;
    this.shakeIntensity = Math.max(this.shakeIntensity, 6.5);

    const brushScale =
      this.activeBrushSize === 'pixel'
        ? 0.75
        : this.activeBrushSize === 'small'
        ? 0.9
        : this.activeBrushSize === 'medium'
        ? 1.15
        : 1.5;
    const craterR = 2.6 * brushScale;
    const fireR = 5.0 * brushScale;
    const maxR = Math.ceil(fireR);

    const w = this.world.width;
    const h = this.world.height;
    const minX = Math.max(0, cx - maxR);
    const maxX = Math.min(w - 1, cx + maxR);
    const minY = Math.max(0, cy - maxR);
    const maxY = Math.min(h - 1, cy + maxR);

    const { tiles, elevation, trees, lavaTemp } = this.world;
    const centerTile = tiles[cy * w + cx] as TileType;
    const hitWater = centerTile === TileType.DEEP_WATER || centerTile === TileType.SHALLOW_WATER;

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const d = Math.hypot(x - cx, y - cy);
        const idx = y * w + x;
        const t = tiles[idx] as TileType;

        if (d <= craterR) {
          trees[idx] = 0;
          if (t === TileType.DEEP_WATER || t === TileType.SHALLOW_WATER) {
            if (Math.random() < 0.45) this.spawnSteamBurst(x + 0.5, y + 0.5, 1);
          } else {
            tiles[idx] = d < craterR * 0.58 ? TileType.ASH : TileType.SOIL;
            elevation[idx] = Math.max(105, elevation[idx] - 18);
            lavaTemp[idx] = 0;
            if (d >= craterR * 0.45 && Math.random() < 0.7) {
              this.igniteTile(idx, 130 + Math.floor(Math.random() * 70));
            }
          }
        } else if (d <= fireR) {
          if (t === TileType.FOREST || t === TileType.GRASS || t === TileType.SOIL) {
            if (Math.random() < 0.62) {
              this.igniteTile(idx, 150 + Math.floor(Math.random() * 85));
            }
          }
        }
      }
    }

    this.renderer.bakeRegion(this.world, minX, minY, maxX, maxY);
    this.applyRadialKnockback(cx + 0.5, cy + 0.5, fireR * 2.2, 32, 65);
    this.shockwaves.push({
      x: cx + 0.5,
      y: cy + 0.5,
      radius: 0.5,
      maxRadius: fireR * 1.4,
      life: 0,
      maxLife: 0.24,
      color: '#9eeeff',
    });

    const sparkCount = hitWater ? 18 : 22;
    for (let i = 0; i < sparkCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 8 + Math.random() * 18;
      const isSpark = i < 12;
      this.pushParticle({
        kind: isSpark ? 'spark' : 'debris',
        x: cx + 0.5,
        y: cy + 0.5,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - (isSpark ? 3 : 9),
        gravity: isSpark ? 8 : 34,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.28,
        color: isSpark
          ? Math.random() > 0.4
            ? '#ffffff'
            : '#6ee7ff'
          : hitWater
          ? '#a8e4ff'
          : Math.random() > 0.5
          ? '#755336'
          : '#ff9626',
        size: isSpark ? 0.9 : 1.15,
      });
    }

    this.civSim.destroyNavalInRadius(this.world, cx + 0.5, cy + 0.5, fireR * 1.15, 95, this.civCallbacks);
    this.civSim.markIslandsDirty();
    this.civSim.recomputeKingdomMetrics(this.world);
    this.refreshWorldStats();

    const nowMs = performance.now();
    if (nowMs - this.lastLightningLogTime > 3200) {
      this.lastLightningLogTime = nowMs;
      this.emitWorldEvent('Un rayo golpeó la tierra', '#7ce8ff');
    }
  }

  private createVolcano(cx: number, cy: number): void {
    soundEngine.playVolcanoSpawn();
    this.shakeIntensity = Math.max(this.shakeIntensity, 4.5);

    const coneR =
      this.activeBrushSize === 'large' ? 7.5 : this.activeBrushSize === 'pixel' ? 4.2 : 5.6;
    const craterR = Math.max(1.3, coneR * 0.34);
    const maxR = Math.ceil(coneR);
    const w = this.world.width;
    const h = this.world.height;
    const minX = Math.max(0, cx - maxR);
    const maxX = Math.min(w - 1, cx + maxR);
    const minY = Math.max(0, cy - maxR);
    const maxY = Math.min(h - 1, cy + maxR);

    const { tiles, elevation, trees, fire, lavaTemp } = this.world;

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d > coneR) continue;
        const idx = y * w + x;
        trees[idx] = 0;

        if (d <= craterR) {
          tiles[idx] = TileType.LAVA;
          elevation[idx] = 242;
          lavaTemp[idx] = 255;
          fire[idx] = 0;
          this.activeLavaCount++;
        } else if (d <= coneR * 0.82) {
          tiles[idx] = TileType.MOUNTAIN;
          elevation[idx] = Math.round(188 + (1 - d / coneR) * 58);
          lavaTemp[idx] = 0;
        } else if (tiles[idx] > TileType.SHALLOW_WATER) {
          tiles[idx] = TileType.ASH;
          elevation[idx] = Math.max(elevation[idx], 155);
        }
      }
    }

    const exists = this.world.volcanoes.some((v) => Math.hypot(v.x - cx, v.y - cy) < 3.5);
    if (!exists) {
      this.world.volcanoes.push({ x: cx, y: cy, cooldown: 0.35 });
    }

    this.renderer.bakeRegion(this.world, minX, minY, maxX, maxY);
    this.spawnVolcanoEruptionBurst(cx, cy);
    this.refreshWorldStats();
    this.emitWorldEvent('Un volcán entró en erupción', '#f04e18');
  }

  private spawnVolcanoEruptionBurst(cx: number, cy: number): void {
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 4 + Math.random() * 11;
      const isLava = i < 7;
      this.pushParticle({
        kind: isLava ? 'lava_drop' : 'smoke',
        x: cx + 0.5 + (Math.random() - 0.5),
        y: cy + 0.5,
        vx: Math.cos(a) * spd,
        vy: isLava ? -10 - Math.random() * 10 : -7 - Math.random() * 5,
        gravity: isLava ? 34 : -2,
        life: 0,
        maxLife: isLava ? 0.45 + Math.random() * 0.35 : 0.7 + Math.random() * 0.4,
        color: isLava ? (Math.random() > 0.4 ? '#ff7a1f' : '#ffe066') : '#3b3840',
        size: isLava ? 1.15 : 1.5,
      });
    }
  }

  private launchMeteor(tx: number, ty: number): void {
    soundEngine.playMeteorLaunch();

    const craterRadius =
      this.activeBrushSize === 'pixel'
        ? 4.8
        : this.activeBrushSize === 'small'
        ? 6.4
        : this.activeBrushSize === 'medium'
        ? 8.5
        : 11.8;

    const fromLeft = Math.random() > 0.35;
    const offsetX = (fromLeft ? -1 : 1) * (46 + Math.random() * 20);
    const offsetY = -(54 + Math.random() * 16);

    this.meteors.push({
      startX: tx + 0.5 + offsetX,
      startY: ty + 0.5 + offsetY,
      targetX: tx + 0.5,
      targetY: ty + 0.5,
      x: tx + 0.5 + offsetX,
      y: ty + 0.5 + offsetY,
      elapsed: 0,
      duration: 0.56,
      craterRadius,
    });
  }

  private detonateMeteor(m: MeteorProjectile): void {
    soundEngine.playMeteorImpact();

    const cx = Math.floor(m.targetX);
    const cy = Math.floor(m.targetY);
    const r = m.craterRadius;
    const outerR = r * 1.48;
    const maxR = Math.ceil(outerR);

    const w = this.world.width;
    const h = this.world.height;
    const minX = Math.max(0, cx - maxR);
    const maxX = Math.min(w - 1, cx + maxR);
    const minY = Math.max(0, cy - maxR);
    const maxY = Math.min(h - 1, cy + maxR);

    const { tiles, elevation, trees, fire, lavaTemp } = this.world;
    const centerIdx = Math.max(0, Math.min(w * h - 1, cy * w + cx));
    const impactInOcean =
      tiles[centerIdx] === TileType.DEEP_WATER || tiles[centerIdx] === TileType.SHALLOW_WATER;

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const jitter = ((x * 41 + y * 83) & 7) * 0.12;
        const d = Math.hypot(dx, dy) + jitter - 0.4;
        if (d > outerR) continue;

        const idx = y * w + x;
        const prev = tiles[idx] as TileType;

        if (d <= r * 0.46) {
          trees[idx] = 0;
          fire[idx] = 0;
          if (impactInOcean) {
            tiles[idx] = TileType.DEEP_WATER;
            elevation[idx] = 32;
            lavaTemp[idx] = 0;
            if (Math.random() < 0.3) this.spawnSteamBurst(x + 0.5, y + 0.5, 1);
          } else {
            tiles[idx] = TileType.LAVA;
            elevation[idx] = 128;
            lavaTemp[idx] = 245;
            this.activeLavaCount++;
          }
        } else if (d <= r * 0.92) {
          trees[idx] = 0;
          if (impactInOcean && d <= r * 0.72) {
            tiles[idx] = TileType.SHALLOW_WATER;
            elevation[idx] = 82;
            lavaTemp[idx] = 0;
          } else if (d > r * 0.72 && Math.random() < 0.42 && !impactInOcean) {
            tiles[idx] = TileType.MOUNTAIN;
            elevation[idx] = 195;
            lavaTemp[idx] = 0;
          } else if (prev > TileType.SHALLOW_WATER || !impactInOcean) {
            tiles[idx] = TileType.ASH;
            elevation[idx] = Math.max(115, elevation[idx] - 12);
            lavaTemp[idx] = 0;
          }
          if (tiles[idx] === TileType.ASH && Math.random() < 0.32) {
            this.igniteTile(idx, 120 + Math.floor(Math.random() * 80));
          }
        } else {
          if (prev === TileType.FOREST || prev === TileType.GRASS || prev === TileType.SOIL) {
            if (Math.random() < 0.55) {
              this.igniteTile(idx, 165 + Math.floor(Math.random() * 80));
            }
          }
        }
      }
    }

    this.world.volcanoes = this.world.volcanoes.filter(
      (v) => Math.hypot(v.x - cx, v.y - cy) > r * 0.9
    );
    // Destroy houses inside the crater blast
    const prevHouses = this.world.houses.length;
    this.world.houses = this.world.houses.filter((h) => Math.hypot(h.x - cx, h.y - cy) > r * 0.95);
    if (this.world.houses.length !== prevHouses) {
      this.territoryDirty = true;
    }

    this.renderer.bakeRegion(this.world, minX, minY, maxX, maxY);

    this.flashColor = impactInOcean ? '#dff4ff' : '#ffd894';
    this.flashAlpha = 0.54;
    this.shakeIntensity = Math.max(this.shakeIntensity, 12.5);

    this.shockwaves.push({
      x: m.targetX,
      y: m.targetY,
      radius: 1,
      maxRadius: outerR * 1.9,
      life: 0,
      maxLife: 0.42,
      color: impactInOcean ? '#b8ecff' : '#ffbf47',
    });
    this.shockwaves.push({
      x: m.targetX,
      y: m.targetY,
      radius: 0.5,
      maxRadius: outerR * 1.35,
      life: 0,
      maxLife: 0.3,
      color: '#ffffff',
    });

    this.applyRadialKnockback(m.targetX, m.targetY, outerR * 2.1, 45, 110);

    const burstCount = 38;
    for (let i = 0; i < burstCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 7 + Math.random() * 24;
      const roll = Math.random();
      if (impactInOcean && roll < 0.55) {
        this.pushParticle({
          kind: 'steam',
          x: m.targetX + (Math.random() - 0.5) * 3,
          y: m.targetY + (Math.random() - 0.5) * 3,
          vx: Math.cos(a) * spd * 0.55,
          vy: -6 - Math.random() * 12,
          gravity: -2,
          life: 0,
          maxLife: 0.6 + Math.random() * 0.55,
          color: Math.random() > 0.4 ? '#eef8ff' : '#a8e2ff',
          size: 1.6 + Math.random() * 1.1,
        });
      } else if (roll < 0.45) {
        this.pushParticle({
          kind: 'ember',
          x: m.targetX,
          y: m.targetY,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 8,
          gravity: 22,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.45,
          color: Math.random() > 0.4 ? '#ff7b1c' : '#ffe36e',
          size: 1.2 + Math.random() * 0.5,
        });
      } else {
        this.pushParticle({
          kind: 'smoke',
          x: m.targetX + (Math.random() - 0.5) * 3,
          y: m.targetY + (Math.random() - 0.5) * 2,
          vx: Math.cos(a) * spd * 0.45,
          vy: -5 - Math.random() * 9,
          gravity: -2,
          life: 0,
          maxLife: 0.65 + Math.random() * 0.6,
          color: Math.random() > 0.5 ? '#4c4752' : '#2c2830',
          size: 1.6 + Math.random() * 1.2,
        });
      }
    }

    this.civSim.destroyNavalInRadius(this.world, m.targetX, m.targetY, r * 1.15, 220, this.civCallbacks);
    this.civSim.markIslandsDirty();
    this.civSim.recomputeKingdomMetrics(this.world);
    this.refreshWorldStats();
    this.emitWorldEvent('Un meteorito impactó el mundo', '#ffaa2b');
  }

  // ---- Epic Disasters: Tsar Bomb, Tornado & Earthquake ----

  private launchTsarBomb(tx: number, ty: number): void {
    soundEngine.playTsarWhistle();

    const blastRadius =
      this.activeBrushSize === 'pixel'
        ? 18
        : this.activeBrushSize === 'small'
        ? 23
        : this.activeBrushSize === 'medium'
        ? 28
        : 35;

    const driftX = (Math.random() - 0.5) * 8;
    const dropH = 62 + Math.random() * 12;

    this.tsarBombs.push({
      startX: tx + 0.5 + driftX,
      startY: ty + 0.5 - dropH,
      targetX: tx + 0.5,
      targetY: ty + 0.5,
      x: tx + 0.5 + driftX,
      y: ty + 0.5 - dropH,
      elapsed: 0,
      duration: 0.66,
      blastRadius,
    });
  }

  private detonateTsarBomb(bomb: TsarBombProjectile): void {
    soundEngine.playTsarExplosion();

    const cx = Math.floor(bomb.targetX);
    const cy = Math.floor(bomb.targetY);
    const r = bomb.blastRadius;
    const outerR = r * 1.18;
    const maxR = Math.ceil(outerR);

    const w = this.world.width;
    const h = this.world.height;
    const minX = Math.max(0, cx - maxR);
    const maxX = Math.min(w - 1, cx + maxR);
    const minY = Math.max(0, cy - maxR);
    const maxY = Math.min(h - 1, cy + maxR);

    const { tiles, elevation, trees, fire, lavaTemp, territory } = this.world;

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const noise = (((x * 53 + y * 97) & 15) - 7.5) * 0.14;
        const d = Math.hypot(dx, dy) + noise;
        if (d > outerR) continue;

        const idx = y * w + x;
        const prev = tiles[idx] as TileType;

        // Vaporize all trees inside the entire nuclear zone
        trees[idx] = 0;

        if (d <= r * 0.96 && territory[idx] > 0) {
          territory[idx] = 0;
          this.territoryDirty = true;
        }

        if (d <= r * 0.34) {
          // Ground zero crater carved into deep water
          this.extinguishTile(idx);
          tiles[idx] = TileType.DEEP_WATER;
          elevation[idx] = 24;
          lavaTemp[idx] = 0;
        } else if (d <= r * 0.45) {
          // Crater inner rim / shallow water basin
          this.extinguishTile(idx);
          tiles[idx] = TileType.SHALLOW_WATER;
          elevation[idx] = 74;
          lavaTemp[idx] = 0;
        } else if (d <= r * 0.78) {
          // Scorched earth & charred ash ring
          lavaTemp[idx] = 0;
          if (prev === TileType.DEEP_WATER) {
            tiles[idx] = TileType.SHALLOW_WATER;
            elevation[idx] = 78;
          } else if (prev !== TileType.SHALLOW_WATER) {
            tiles[idx] = TileType.ASH;
            elevation[idx] = Math.max(105, Math.min(165, elevation[idx] - 20));
            if (d > r * 0.54 && Math.random() < 0.24) {
              this.igniteTile(idx, 140 + Math.floor(Math.random() * 85));
            } else {
              this.extinguishTile(idx);
            }
          }
        } else {
          // Outer radioactive barren wasteland ring — stays sterile until rained on!
          if (
            prev !== TileType.DEEP_WATER &&
            prev !== TileType.SHALLOW_WATER &&
            prev !== TileType.LAVA
          ) {
            this.extinguishTile(idx);
            tiles[idx] = TileType.WASTELAND;
            if (prev === TileType.SNOW) {
              elevation[idx] = Math.min(elevation[idx], 195);
            }
            if (Math.random() < 0.08 && d < r * 0.95) {
              this.igniteTile(idx, 110 + Math.floor(Math.random() * 60));
            }
          }
        }
      }
    }

    // Vaporize volcanoes, houses, ports, and boats across the massive blast radius
    this.world.volcanoes = this.world.volcanoes.filter(
      (v) => Math.hypot(v.x - cx, v.y - cy) > r * 0.92
    );
    const prevHouses = this.world.houses.length;
    this.world.houses = this.world.houses.filter(
      (h) => Math.hypot(h.x - cx, h.y - cy) > r * 1.04
    );
    if (this.world.houses.length !== prevHouses) {
      this.territoryDirty = true;
    }

    this.civSim.destroyNavalInRadius(
      this.world,
      bomb.targetX,
      bomb.targetY,
      r * 1.12,
      999,
      this.civCallbacks
    );

    // Vaporize/blast all units & creatures in the giant shockwave
    this.applyRadialKnockback(bomb.targetX, bomb.targetY, outerR * 1.32, 76, 420);

    this.renderer.bakeRegion(this.world, minX, minY, maxX, maxY);

    // Blinding brief white flash & colossal camera shake
    this.flashColor = '#ffffff';
    this.flashAlpha = 0.94;
    this.shakeIntensity = Math.max(this.shakeIntensity, 21);

    // Giant staggered concentric shockwave rings
    this.shockwaves.push({
      x: bomb.targetX,
      y: bomb.targetY,
      radius: 1.5,
      maxRadius: outerR * 1.68,
      life: 0,
      maxLife: 0.72,
      color: '#ffffff',
    });
    this.shockwaves.push({
      x: bomb.targetX,
      y: bomb.targetY,
      radius: 1,
      maxRadius: outerR * 1.35,
      life: 0,
      maxLife: 0.56,
      color: '#fef08a',
    });
    this.shockwaves.push({
      x: bomb.targetX,
      y: bomb.targetY,
      radius: 0.5,
      maxRadius: outerR * 1.05,
      life: 0,
      maxLife: 0.44,
      color: '#ff7b1c',
    });

    // Rising pixel-art mushroom cloud animation
    this.mushroomClouds.push({
      x: bomb.targetX,
      y: bomb.targetY,
      life: 0,
      maxLife: 5.2,
      scale: r / 24,
    });

    // Massive radial burst of fireballs, ash smoke, and radioactive fallout embers
    for (let i = 0; i < 64; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 12 + Math.random() * 34;
      const roll = Math.random();
      if (roll < 0.42) {
        this.pushParticle({
          kind: 'ember',
          x: bomb.targetX + (Math.random() - 0.5) * 4,
          y: bomb.targetY + (Math.random() - 0.5) * 4,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 9,
          gravity: 16,
          life: 0,
          maxLife: 0.55 + Math.random() * 0.55,
          color: Math.random() > 0.45 ? '#fff085' : '#ff6a1a',
          size: 1.5 + Math.random() * 0.7,
        });
      } else if (roll < 0.78) {
        this.pushParticle({
          kind: 'smoke',
          x: bomb.targetX + (Math.random() - 0.5) * 6,
          y: bomb.targetY + (Math.random() - 0.5) * 4,
          vx: Math.cos(a) * spd * 0.45,
          vy: -7 - Math.random() * 12,
          gravity: -2.2,
          life: 0,
          maxLife: 0.9 + Math.random() * 0.9,
          color: Math.random() > 0.5 ? '#52525b' : '#27272a',
          size: 2.0 + Math.random() * 1.3,
        });
      } else {
        this.pushParticle({
          kind: 'spark',
          x: bomb.targetX + Math.cos(a) * (r * 0.7),
          y: bomb.targetY + Math.sin(a) * (r * 0.7),
          vx: Math.cos(a) * 10,
          vy: -4 - Math.random() * 6,
          gravity: 6,
          life: 0,
          maxLife: 0.7 + Math.random() * 0.6,
          color: '#a3e635',
          size: 1.1,
        });
      }
    }

    this.civSim.markIslandsDirty();
    this.civSim.recomputeKingdomMetrics(this.world);
    this.refreshWorldStats();
    this.emitWorldEvent('¡Una Bomba Zar devastó el mundo!', '#a3e635');
  }

  private spawnTornado(cx: number, cy: number): void {
    soundEngine.playTornadoWind(true);

    const radius =
      this.activeBrushSize === 'pixel'
        ? 2.2
        : this.activeBrushSize === 'small'
        ? 2.6
        : this.activeBrushSize === 'medium'
        ? 3.1
        : 3.9;

    // Cap simultaneous tornadoes for guaranteed 60 FPS
    if (this.tornadoes.length >= 5) {
      this.tornadoes.shift();
    }

    this.tornadoes.push({
      x: cx + 0.5,
      y: cy + 0.5,
      angle: Math.random() * Math.PI * 2,
      age: 0,
      maxAge: 16 + Math.random() * 4, // 16–20 seconds
      spinPhase: Math.random() * Math.PI * 2,
      damageAccum: 0,
      windAccum: 0,
      radius,
    });

    this.shockwaves.push({
      x: cx + 0.5,
      y: cy + 0.5,
      radius: 0.6,
      maxRadius: radius * 2.2,
      life: 0,
      maxLife: 0.34,
      color: '#cbd5e1',
    });

    this.emitWorldEvent('¡Un Tornado arrasa el territorio!', '#cbd5e1');
  }

  private updateTornadoes(dt: number): void {
    if (this.tornadoes.length === 0) return;

    const speedFactor = this.simSpeed === 0 ? 0 : Math.min(this.simSpeed, 2.2);
    const stepDt = dt * speedFactor;

    const { tiles, elevation, trees } = this.world;

    for (let i = this.tornadoes.length - 1; i >= 0; i--) {
      const t = this.tornadoes[i];
      t.spinPhase += dt * 16;

      if (stepDt <= 0) continue;

      t.age += stepDt;
      if (t.age >= t.maxAge) {
        this.tornadoes.splice(i, 1);
        continue;
      }

      // Erratic wandering movement with smooth curved turns
      t.angle += (Math.random() - 0.5) * 4.8 * stepDt + Math.sin(t.age * 1.9) * 1.1 * stepDt;
      const moveSpeed = 6.8 + Math.sin(t.age * 3.1) * 2.0;
      t.x += Math.cos(t.angle) * moveSpeed * stepDt;
      t.y += Math.sin(t.angle) * moveSpeed * stepDt;

      // Soft bounce off map borders
      const w = this.world.width;
      const h = this.world.height;
      const margin = 5;
      if (t.x < margin) {
        t.x = margin;
        t.angle = Math.atan2(Math.sin(t.angle), Math.abs(Math.cos(t.angle)));
      } else if (t.x > w - margin) {
        t.x = w - margin;
        t.angle = Math.atan2(Math.sin(t.angle), -Math.abs(Math.cos(t.angle)));
      }
      if (t.y < margin) {
        t.y = margin;
        t.angle = Math.atan2(Math.abs(Math.sin(t.angle)), Math.cos(t.angle));
      } else if (t.y > h - margin) {
        t.y = h - margin;
        t.angle = Math.atan2(-Math.abs(Math.sin(t.angle)), Math.cos(t.angle));
      }

      // Periodic howling 8-bit wind sound
      t.windAccum += stepDt;
      if (t.windAccum >= 0.85) {
        t.windAccum = 0;
        soundEngine.playTornadoWind(false);
      }

      // Suck in & fling nearby units and ground creatures
      const pullR = t.radius * 3.3;
      const pullRSq = pullR * pullR;
      const coreR = t.radius * 1.15;

      for (let u = this.world.entities.length - 1; u >= 0; u--) {
        const ent = this.world.entities[u];
        const dx = t.x - ent.x;
        const dy = t.y - ent.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < pullRSq && dSq > 0.001) {
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const ny = dy / d;
          if (d < coreR) {
            // Fling violently out of the funnel!
            const flingA = Math.random() * Math.PI * 2;
            const flingSpd = 26 + Math.random() * 20;
            ent.vx = Math.cos(flingA) * flingSpd;
            ent.vy = Math.sin(flingA) * flingSpd - 8;
            ent.hp -= (16 + Math.random() * 14) * stepDt * 6;
            ent.hitFlash = 0.85;
            if (ent.hp <= 0) {
              this.world.entities.splice(u, 1);
            }
          } else {
            // Spiral suction pull inward + tangential whirl
            const pull = (1 - d / pullR) * 34 * stepDt;
            ent.vx += (nx * 0.72 - ny * 0.95) * pull;
            ent.vy += (ny * 0.72 + nx * 0.95) * pull;
          }
        }
      }

      for (let c = this.world.creatures.length - 1; c >= 0; c--) {
        const cr = this.world.creatures[c];
        if (cr.kind === 'dragon') continue;
        const dx = t.x - cr.x;
        const dy = t.y - cr.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < pullRSq && dSq > 0.001) {
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const ny = dy / d;
          if (d < coreR) {
            const flingA = Math.random() * Math.PI * 2;
            const flingSpd = 24 + Math.random() * 18;
            cr.vx = Math.cos(flingA) * flingSpd;
            cr.vy = Math.sin(flingA) * flingSpd - 7;
            cr.hp -= (14 + Math.random() * 12) * stepDt * 5;
            cr.hitFlash = 0.8;
            if (cr.hp <= 0) {
              this.world.creatures.splice(c, 1);
            }
          } else {
            const pull = (1 - d / pullR) * 30 * stepDt;
            cr.vx += (nx * 0.72 - ny * 0.95) * pull;
            cr.vy += (ny * 0.72 + nx * 0.95) * pull;
          }
        }
      }

      // Swirling debris particles around the funnel
      if (Math.random() < 0.85) {
        const a = t.spinPhase + Math.random() * Math.PI * 2;
        const dist = 0.5 + Math.random() * (t.radius * 0.9);
        const cxTile = Math.max(0, Math.min(w - 1, Math.floor(t.x)));
        const cyTile = Math.max(0, Math.min(h - 1, Math.floor(t.y)));
        const groundT = tiles[cyTile * w + cxTile] as TileType;
        const debrisColor =
          groundT === TileType.DEEP_WATER || groundT === TileType.SHALLOW_WATER
            ? '#b8ecff'
            : groundT === TileType.SAND
            ? '#ebd181'
            : groundT === TileType.FOREST || groundT === TileType.GRASS
            ? Math.random() > 0.5
              ? '#5ca83b'
              : '#7c5330'
            : '#94a3b8';

        this.pushParticle({
          kind: 'debris',
          x: t.x + Math.cos(a) * dist,
          y: t.y + Math.sin(a) * dist * 0.65 - Math.random() * 2.5,
          vx: -Math.sin(a) * 14 + (Math.random() - 0.5) * 4,
          vy: -7 - Math.random() * 9,
          gravity: 12,
          life: 0,
          maxLife: 0.36 + Math.random() * 0.28,
          color: debrisColor,
          size: 0.95 + Math.random() * 0.45,
        });
      }

      // Terrain churning, tree uprooting, and house destruction tick
      t.damageAccum += stepDt;
      if (t.damageAccum >= 0.11) {
        t.damageAccum = 0;

        const cx = Math.floor(t.x);
        const cy = Math.floor(t.y);
        const rCeil = Math.ceil(t.radius);
        const minX = Math.max(1, cx - rCeil);
        const maxX = Math.min(w - 2, cx + rCeil);
        const minY = Math.max(1, cy - rCeil);
        const maxY = Math.min(h - 2, cy + rCeil);

        let dirty = false;
        let islandChanged = false;

        for (let y = minY; y <= maxY; y++) {
          for (let x = minX; x <= maxX; x++) {
            const d = Math.hypot(x - cx, y - cy);
            if (d > t.radius) continue;
            const idx = y * w + x;
            const cur = tiles[idx] as TileType;

            // Rip up trees in the tornado's path
            if (trees[idx] > 0) {
              trees[idx] = 0;
              if (cur === TileType.FOREST && Math.random() < 0.72) {
                tiles[idx] = Math.random() < 0.55 ? TileType.SOIL : TileType.GRASS;
              }
              dirty = true;
            }

            // Extinguish or scatter fire
            if (this.world.fire[idx] > 0 && Math.random() < 0.4) {
              this.extinguishTile(idx);
            }

            // Churn & scatter soil, sand, grass, and coastal water into a messy trail
            if (Math.random() < 0.24 && cur !== TileType.MOUNTAIN && cur !== TileType.SNOW && cur !== TileType.LAVA) {
              const ox = Math.max(1, Math.min(w - 2, x + Math.round((Math.random() - 0.5) * 3)));
              const oy = Math.max(1, Math.min(h - 2, y + Math.round((Math.random() - 0.5) * 3)));
              const oIdx = oy * w + ox;
              const other = tiles[oIdx] as TileType;

              if (cur === TileType.GRASS || cur === TileType.FOREST) {
                tiles[idx] = TileType.SOIL;
                dirty = true;
              } else if (
                (cur === TileType.SHALLOW_WATER && (other === TileType.SAND || other === TileType.SOIL)) ||
                (other === TileType.SHALLOW_WATER && (cur === TileType.SAND || cur === TileType.SOIL))
              ) {
                tiles[idx] = other;
                tiles[oIdx] = cur;
                const tmpE = elevation[idx];
                elevation[idx] = elevation[oIdx];
                elevation[oIdx] = tmpE;
                dirty = true;
                islandChanged = true;
              } else if (other !== TileType.MOUNTAIN && other !== TileType.SNOW && other !== TileType.LAVA && other !== TileType.DEEP_WATER && cur !== TileType.DEEP_WATER) {
                tiles[idx] = other;
                tiles[oIdx] = cur;
                dirty = true;
              }
            }
          }
        }

        // Destroy any houses touched by the funnel
        const prevHouses = this.world.houses.length;
        for (let hIdx = this.world.houses.length - 1; hIdx >= 0; hIdx--) {
          const h = this.world.houses[hIdx];
          if (Math.hypot(h.x - t.x, h.y - t.y) <= t.radius + 0.9) {
            this.civCallbacks.onBuildDust(h.x + 0.5, h.y + 0.5, '#c4925a');
            this.world.houses.splice(hIdx, 1);
          }
        }
        if (this.world.houses.length !== prevHouses) {
          this.territoryDirty = true;
          this.civSim.recomputeKingdomMetrics(this.world);
        }

        // Damage ports & boats caught in the waterspout
        this.civSim.destroyNavalInRadius(
          this.world,
          t.x,
          t.y,
          t.radius + 0.9,
          70,
          this.civCallbacks
        );

        if (dirty) {
          this.renderer.bakeRegion(this.world, minX - 2, minY - 2, maxX + 2, maxY + 2);
          if (islandChanged) {
            this.civSim.markIslandsDirty();
          }
        }
      }
    }
  }

  private triggerEarthquake(cx: number, cy: number): void {
    soundEngine.playEarthquakeRumble();

    // Heavy sustained screen shake
    this.shakeIntensity = Math.max(this.shakeIntensity, 17.5);
    this.flashColor = '#fde68a';
    this.flashAlpha = 0.22;

    const faultLength =
      this.activeBrushSize === 'pixel'
        ? 30
        : this.activeBrushSize === 'small'
        ? 42
        : this.activeBrushSize === 'medium'
        ? 56
        : 76;

    const mainAngle = Math.random() * Math.PI;
    const cosA = Math.cos(mainAngle);
    const sinA = Math.sin(mainAngle);
    const perpX = -sinA;
    const perpY = cosA;

    const numSteps = Math.max(10, Math.round(faultLength / 3.8));
    const faultPoints: Array<{ x: number; y: number }> = [];
    let lateral = 0;

    const w = this.world.width;
    const h = this.world.height;

    for (let s = 0; s <= numSteps; s++) {
      const frac = s / numSteps - 0.5; // -0.5 .. +0.5
      // Sharp zig-zag tectonic fault deviations
      lateral = lateral * 0.35 + (Math.random() - 0.5) * 9.5;
      if (s === Math.floor(numSteps / 2)) lateral *= 0.25;
      const px = Math.max(2, Math.min(w - 3, cx + cosA * frac * faultLength + perpX * lateral));
      const py = Math.max(2, Math.min(h - 3, cy + sinA * frac * faultLength + perpY * lateral));
      faultPoints.push({ x: px, y: py });
    }

    const segments: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
    for (let s = 0; s < faultPoints.length - 1; s++) {
      segments.push({
        x0: faultPoints[s].x,
        y0: faultPoints[s].y,
        x1: faultPoints[s + 1].x,
        y1: faultPoints[s + 1].y,
      });
    }

    // Add 1–2 jagged branching tectonic cracks off the main fault
    const branchCount = this.activeBrushSize === 'large' ? 2 : 1;
    for (let b = 0; b < branchCount; b++) {
      const anchor = faultPoints[Math.floor(faultPoints.length * (b === 0 ? 0.38 : 0.66))];
      const bAngle = mainAngle + (b % 2 === 0 ? 1 : -1) * (0.75 + Math.random() * 0.55);
      let bx = anchor.x;
      let by = anchor.y;
      for (let k = 0; k < 4; k++) {
        const nextA = bAngle + (Math.random() - 0.5) * 0.9;
        const step = 3.5 + Math.random() * 2.5;
        const nx = Math.max(2, Math.min(w - 3, bx + Math.cos(nextA) * step));
        const ny = Math.max(2, Math.min(h - 3, by + Math.sin(nextA) * step));
        segments.push({ x0: bx, y0: by, x1: nx, y1: ny });
        bx = nx;
        by = ny;
      }
    }

    const { tiles, elevation, trees, lavaTemp, territory } = this.world;
    let dirtyMinX = w;
    let dirtyMinY = h;
    let dirtyMaxX = -1;
    let dirtyMaxY = -1;

    const upliftSide = Math.random() > 0.5 ? 1 : -1;

    for (let s = 0; s < segments.length; s++) {
      const seg = segments[s];
      const dx = seg.x1 - seg.x0;
      const dy = seg.y1 - seg.y0;
      const segLen = Math.hypot(dx, dy) || 1;
      const nx = -dy / segLen;
      const ny = dx / segLen;

      const sampleCount = Math.ceil(segLen * 1.4);
      for (let k = 0; k <= sampleCount; k++) {
        const frac = k / sampleCount;
        const fx = seg.x0 + dx * frac;
        const fy = seg.y0 + dy * frac;

        const rBand = 4;
        const x0 = Math.max(1, Math.floor(fx) - rBand);
        const x1 = Math.min(w - 2, Math.floor(fx) + rBand);
        const y0 = Math.max(1, Math.floor(fy) - rBand);
        const y1 = Math.min(h - 2, Math.floor(fy) + rBand);

        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const ox = x - fx;
            const oy = y - fy;
            const d = Math.hypot(ox, oy);
            if (d > 3.8) continue;

            const idx = y * w + x;
            const cur = tiles[idx] as TileType;
            const side = (ox * nx + oy * ny) * upliftSide;

            if (d <= 1.25) {
              // Deep jagged fissure core: cracks into sunken water or dark fractured rock/earth
              trees[idx] = 0;
              this.extinguishTile(idx);
              if (
                cur === TileType.DEEP_WATER ||
                cur === TileType.SHALLOW_WATER ||
                Math.random() < 0.42
              ) {
                tiles[idx] = Math.random() < 0.45 ? TileType.DEEP_WATER : TileType.SHALLOW_WATER;
                elevation[idx] = tiles[idx] === TileType.DEEP_WATER ? 34 : 76;
                lavaTemp[idx] = 0;
                if (territory[idx] > 0) {
                  territory[idx] = 0;
                  this.territoryDirty = true;
                }
              } else {
                tiles[idx] = Math.random() < 0.6 ? TileType.ASH : TileType.SOIL;
                elevation[idx] = Math.max(96, elevation[idx] - 32);
                lavaTemp[idx] = 0;
              }
            } else if (side > 0.35 && d <= 3.3) {
              // Uplifted tectonic ridge -> rises into jagged mountains & snowy crests!
              trees[idx] = 0;
              if (cur !== TileType.LAVA) {
                const nextElev = Math.min(242, Math.max(192, elevation[idx] + 48));
                elevation[idx] = nextElev;
                tiles[idx] = nextElev >= 226 && Math.random() < 0.35 ? TileType.SNOW : TileType.MOUNTAIN;
              }
            } else if (side < -0.35 && d <= 2.9) {
              // Subsided fault shoulder -> sinks into cracked soil, sand, or shallow water
              if (Math.random() < 0.55) {
                trees[idx] = 0;
                if (cur === TileType.MOUNTAIN || cur === TileType.SNOW) {
                  tiles[idx] = TileType.SOIL;
                  elevation[idx] = 138;
                } else if (cur === TileType.GRASS || cur === TileType.FOREST) {
                  tiles[idx] = Math.random() < 0.32 ? TileType.SHALLOW_WATER : TileType.SOIL;
                  elevation[idx] = tiles[idx] === TileType.SHALLOW_WATER ? 80 : 124;
                } else if (cur === TileType.SAND && Math.random() < 0.5) {
                  tiles[idx] = TileType.SHALLOW_WATER;
                  elevation[idx] = 78;
                }
              }
            }

            dirtyMinX = Math.min(dirtyMinX, x);
            dirtyMaxX = Math.max(dirtyMaxX, x);
            dirtyMinY = Math.min(dirtyMinY, y);
            dirtyMaxY = Math.max(dirtyMaxY, y);
          }
        }

        // Flying rock chunks & dust puffs along the fracture line
        if (k % 2 === 0 && Math.random() < 0.72) {
          this.pushParticle({
            kind: 'debris',
            x: fx + (Math.random() - 0.5) * 2,
            y: fy + (Math.random() - 0.5) * 2,
            vx: (Math.random() - 0.5) * 14,
            vy: -6 - Math.random() * 12,
            gravity: 34,
            life: 0,
            maxLife: 0.4 + Math.random() * 0.35,
            color: Math.random() > 0.45 ? '#7c8491' : '#8f623c',
            size: 1.15 + Math.random() * 0.5,
          });
        }
      }
    }

    // Helper: minimum distance from point to any fault segment
    const distToFault = (px: number, py: number): number => {
      let best = Infinity;
      for (let s = 0; s < segments.length; s++) {
        const seg = segments[s];
        const vx = seg.x1 - seg.x0;
        const vy = seg.y1 - seg.y0;
        const lenSq = vx * vx + vy * vy || 1;
        const t = Math.max(0, Math.min(1, ((px - seg.x0) * vx + (py - seg.y0) * vy) / lenSq));
        const d = Math.hypot(px - (seg.x0 + vx * t), py - (seg.y0 + vy * t));
        if (d < best) best = d;
      }
      return best;
    };

    // Destroy houses, ports, and volcanoes right on the seismic fault!
    const prevHouses = this.world.houses.length;
    for (let hIdx = this.world.houses.length - 1; hIdx >= 0; hIdx--) {
      const h = this.world.houses[hIdx];
      if (distToFault(h.x, h.y) <= 2.9) {
        this.civCallbacks.onBuildDust(h.x + 0.5, h.y + 0.5, '#94a3b8');
        this.world.houses.splice(hIdx, 1);
      }
    }
    if (this.world.houses.length !== prevHouses) {
      this.territoryDirty = true;
    }

    this.world.volcanoes = this.world.volcanoes.filter((v) => distToFault(v.x, v.y) > 2.4);

    // Destroy ports & shake/damage units along the fault
    for (let pIdx = this.world.ports.length - 1; pIdx >= 0; pIdx--) {
      const p = this.world.ports[pIdx];
      if (distToFault(p.x, p.y) <= 3.0) {
        this.civCallbacks.onBuildDust(p.x + 0.5, p.y + 0.5, '#8c5e35');
        this.world.ports.splice(pIdx, 1);
      }
    }

    for (let u = this.world.entities.length - 1; u >= 0; u--) {
      const ent = this.world.entities[u];
      const d = distToFault(ent.x, ent.y);
      if (d <= 5.5) {
        const a = Math.random() * Math.PI * 2;
        const push = (1 - d / 5.5) * 26;
        ent.vx += Math.cos(a) * push;
        ent.vy += Math.sin(a) * push - 4;
        ent.hp -= (1 - d / 5.5) * 45;
        ent.hitFlash = 0.85;
        if (ent.hp <= 0) this.world.entities.splice(u, 1);
      }
    }

    for (let c = this.world.creatures.length - 1; c >= 0; c--) {
      const cr = this.world.creatures[c];
      if (cr.kind === 'dragon') continue;
      const d = distToFault(cr.x, cr.y);
      if (d <= 5.5) {
        const a = Math.random() * Math.PI * 2;
        const push = (1 - d / 5.5) * 24;
        cr.vx += Math.cos(a) * push;
        cr.vy += Math.sin(a) * push - 4;
        cr.hp -= (1 - d / 5.5) * 40;
        cr.hitFlash = 0.8;
        if (cr.hp <= 0) this.world.creatures.splice(c, 1);
      }
    }

    this.quakeCracks.push({
      segments,
      life: 0,
      maxLife: 1.05,
    });

    if (dirtyMaxX >= dirtyMinX) {
      this.renderer.bakeRegion(this.world, dirtyMinX, dirtyMinY, dirtyMaxX, dirtyMaxY);
    }

    this.civSim.markIslandsDirty();
    this.civSim.recomputeKingdomMetrics(this.world);
    this.refreshWorldStats();
    this.emitWorldEvent('¡Un fuerte Terremoto fracturó la tierra!', '#f59e0b');
  }

  // ---- Brush Painting & Continuous Elemental Tools ----

  private paintStrokeLine(x0: number, y0: number, x1: number, y1: number): void {
    if (x0 < 0 || y0 < 0) {
      this.applyBrushAt(x1, y1);
      return;
    }
    const dx = x1 - x0;
    const dy = y1 - y0;
    const steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
    const radius = this.getBrushRadius();
    const stepStride = radius >= 6 ? 2 : 1;

    for (let i = stepStride; i <= steps; i += stepStride) {
      const t = i / steps;
      const px = Math.round(x0 + dx * t);
      const py = Math.round(y0 + dy * t);
      this.applyBrushAt(px, py);
    }
    if (steps % stepStride !== 0) {
      this.applyBrushAt(x1, y1);
    }
  }

  private igniteTile(idx: number, intensity: number): void {
    if (this.world.fire[idx] === 0) {
      this.activeFireCount++;
    }
    if (intensity > this.world.fire[idx]) {
      this.world.fire[idx] = Math.min(255, intensity);
    }
  }

  private extinguishTile(idx: number): boolean {
    if (this.world.fire[idx] > 0) {
      this.world.fire[idx] = 0;
      this.activeFireCount = Math.max(0, this.activeFireCount - 1);
      return true;
    }
    return false;
  }

  private applyBrushAt(cx: number, cy: number): void {
    const w = this.world.width;
    const h = this.world.height;
    const radius = this.getBrushRadius();
    const rCeil = Math.ceil(radius);
    const minX = Math.max(0, cx - rCeil);
    const maxX = Math.min(w - 1, cx + rCeil);
    const minY = Math.max(0, cy - rCeil);
    const maxY = Math.min(h - 1, cy + rCeil);

    if (minX > maxX || minY > maxY) return;

    const { tiles, elevation, trees, lavaTemp, territory } = this.world;
    const rSq = radius * radius;
    const tool = this.activeTool;
    let changed = false;
    let steamSpawned = 0;

    if (tool === 'rain') {
      this.spawnRainDrops(cx + 0.5, cy + 0.5, radius);
      soundEngine.playBrushStroke('rain');
    }

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      const row = y * w;

      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const distSq = dx * dx + dy * dy;

        if (radius > 0) {
          const jitter = ((x * 37 + y * 91) & 7) * 0.08;
          if (distSq > rSq + jitter * radius) continue;
        } else if (x !== cx || y !== cy) {
          continue;
        }

        const idx = row + x;
        const prevTile = tiles[idx] as TileType;
        const distNorm = radius > 0 ? Math.sqrt(distSq) / radius : 0;

        switch (tool) {
          case 'deep_water': {
            this.extinguishTile(idx);
            if (territory[idx] > 0) {
              territory[idx] = 0;
              this.territoryDirty = true;
            }
            if (prevTile === TileType.LAVA) {
              tiles[idx] = TileType.MOUNTAIN;
              elevation[idx] = 192;
              lavaTemp[idx] = 0;
              if (steamSpawned < 10) {
                this.spawnSteamBurst(x + 0.5, y + 0.5, 2);
                steamSpawned++;
              }
              soundEngine.playSteamHiss();
              changed = true;
            } else if (prevTile !== TileType.DEEP_WATER) {
              tiles[idx] = TileType.DEEP_WATER;
              elevation[idx] = 40;
              trees[idx] = 0;
              lavaTemp[idx] = 0;
              changed = true;
            }
            break;
          }

          case 'shallow_water': {
            this.extinguishTile(idx);
            if (territory[idx] > 0) {
              territory[idx] = 0;
              this.territoryDirty = true;
            }
            if (prevTile === TileType.LAVA) {
              tiles[idx] = TileType.MOUNTAIN;
              elevation[idx] = 190;
              lavaTemp[idx] = 0;
              if (steamSpawned < 10) {
                this.spawnSteamBurst(x + 0.5, y + 0.5, 2);
                steamSpawned++;
              }
              soundEngine.playSteamHiss();
              changed = true;
            } else if (prevTile !== TileType.SHALLOW_WATER) {
              tiles[idx] = TileType.SHALLOW_WATER;
              elevation[idx] = 84;
              trees[idx] = 0;
              lavaTemp[idx] = 0;
              changed = true;
            }
            break;
          }

          case 'sand': {
            this.extinguishTile(idx);
            if (prevTile !== TileType.SAND) {
              tiles[idx] = TileType.SAND;
              elevation[idx] = 106;
              trees[idx] = 0;
              lavaTemp[idx] = 0;
              changed = true;
            }
            break;
          }

          case 'grass': {
            this.extinguishTile(idx);
            const target =
              radius >= 5 && distNorm > 0.88 && prevTile <= TileType.SAND
                ? TileType.SOIL
                : TileType.GRASS;
            if (prevTile !== target || trees[idx] > 0) {
              tiles[idx] = target;
              elevation[idx] = Math.max(
                132,
                Math.min(168, elevation[idx] < 120 ? 140 : elevation[idx])
              );
              trees[idx] = 0;
              lavaTemp[idx] = 0;
              changed = true;
            }
            break;
          }

          case 'mountain': {
            this.extinguishTile(idx);
            trees[idx] = 0;
            lavaTemp[idx] = 0;
            const boost = radius === 0 ? 18 : Math.round((1 - distNorm * 0.6) * 20);
            const nextElev = Math.min(255, Math.max(186, elevation[idx] + boost));
            elevation[idx] = nextElev;

            const shouldSnow =
              nextElev >= 224 || (radius >= 6 && distNorm < 0.34 && nextElev >= 210);
            const target = shouldSnow ? TileType.SNOW : TileType.MOUNTAIN;
            if (prevTile !== target || boost > 0) {
              tiles[idx] = target;
              changed = true;
            }
            break;
          }

          case 'forest': {
            if (
              prevTile === TileType.DEEP_WATER ||
              prevTile === TileType.SHALLOW_WATER ||
              prevTile === TileType.LAVA
            ) {
              break;
            }
            this.extinguishTile(idx);
            if (prevTile !== TileType.FOREST) {
              tiles[idx] = TileType.FOREST;
              if (elevation[idx] < 126) elevation[idx] = 136;
              changed = true;
            }
            if (trees[idx] === 0) {
              const chance = radius === 0 ? 1 : 0.72 - distNorm * 0.35;
              if (Math.random() < chance) {
                trees[idx] = 1 + Math.floor(Math.random() * 3);
                changed = true;
              }
            }
            break;
          }

          case 'rain': {
            if (this.extinguishTile(idx)) {
              if (steamSpawned < 14) {
                this.spawnSteamBurst(x + 0.5, y + 0.5, 2);
                steamSpawned++;
              }
              soundEngine.playSteamHiss();
              changed = true;
            }
            if (prevTile === TileType.LAVA) {
              tiles[idx] = TileType.MOUNTAIN;
              elevation[idx] = 192;
              lavaTemp[idx] = 0;
              if (steamSpawned < 14) {
                this.spawnSteamBurst(x + 0.5, y + 0.5, 2);
                steamSpawned++;
              }
              soundEngine.playSteamHiss();
              changed = true;
            } else if (prevTile === TileType.WASTELAND) {
              // Rain cleanses radioactive barren earth back into fertile soil!
              if (radius === 0 || Math.random() < 0.36) {
                tiles[idx] = TileType.SOIL;
                if (elevation[idx] < 126) elevation[idx] = 136;
                if (steamSpawned < 14) {
                  this.spawnSteamBurst(x + 0.5, y + 0.5, 1);
                  steamSpawned++;
                }
                changed = true;
              }
            } else if (
              prevTile === TileType.SAND ||
              prevTile === TileType.SOIL ||
              prevTile === TileType.ASH
            ) {
              if (radius === 0 || Math.random() < 0.28) {
                tiles[idx] = TileType.GRASS;
                if (elevation[idx] < 126) elevation[idx] = 136;
                changed = true;
              }
            } else if (
              prevTile === TileType.GRASS ||
              (prevTile === TileType.FOREST && trees[idx] === 0)
            ) {
              if (Math.random() < (radius === 0 ? 0.5 : 0.055)) {
                tiles[idx] = TileType.FOREST;
                trees[idx] = 1 + Math.floor(Math.random() * 3);
                changed = true;
              }
            }
            break;
          }

          case 'fire': {
            if (
              prevTile === TileType.DEEP_WATER ||
              prevTile === TileType.SHALLOW_WATER ||
              prevTile === TileType.LAVA
            ) {
              break;
            }
            if (prevTile === TileType.SNOW) {
              tiles[idx] = TileType.MOUNTAIN;
              if (steamSpawned < 8) {
                this.spawnSteamBurst(x + 0.5, y + 0.5, 1);
                steamSpawned++;
              }
              changed = true;
              break;
            }
            const igniteChance = radius === 0 ? 1 : 0.62 - distNorm * 0.25;
            if (Math.random() < igniteChance) {
              const fuel =
                prevTile === TileType.FOREST
                  ? 220
                  : prevTile === TileType.GRASS
                  ? 185
                  : prevTile === TileType.SOIL
                  ? 125
                  : 85;
              this.igniteTile(idx, fuel + Math.floor(Math.random() * 35));
              if (Math.random() < 0.22) {
                this.spawnFireParticles(x + 0.5, y + 0.5, 1);
              }
              changed = true;
            }
            break;
          }

          case 'lava': {
            this.extinguishTile(idx);
            if (prevTile === TileType.DEEP_WATER || prevTile === TileType.SHALLOW_WATER) {
              tiles[idx] = TileType.MOUNTAIN;
              elevation[idx] = 194;
              lavaTemp[idx] = 0;
              trees[idx] = 0;
              if (steamSpawned < 14) {
                this.spawnSteamBurst(x + 0.5, y + 0.5, 2);
                steamSpawned++;
              }
              soundEngine.playSteamHiss();
              changed = true;
            } else {
              if (prevTile !== TileType.LAVA) {
                this.activeLavaCount++;
              }
              tiles[idx] = TileType.LAVA;
              trees[idx] = 0;
              lavaTemp[idx] = 240 + Math.floor(Math.random() * 15);
              if (elevation[idx] < 135) elevation[idx] = 148;
              changed = true;
            }
            break;
          }
        }
      }
    }

    if (tool === 'rain' && this.world.volcanoes.length > 0) {
      const checkR = Math.max(2, radius);
      this.world.volcanoes = this.world.volcanoes.filter(
        (v) => Math.hypot(v.x - cx, v.y - cy) > checkR
      );
    }

    if (changed) {
      this.renderer.bakeRegion(this.world, minX, minY, maxX, maxY);
      if (
        tool === 'deep_water' ||
        tool === 'shallow_water' ||
        tool === 'sand' ||
        tool === 'grass' ||
        tool === 'mountain' ||
        tool === 'lava'
      ) {
        this.civSim.markIslandsDirty();
      }
      if (tool !== 'rain') {
        soundEngine.playBrushStroke(tool);
        this.spawnBrushParticles(cx + 0.5, cy + 0.5, radius, tool);
      }
    }
  }

  // ---- Real-time Cellular Simulations (Fire, Lava, Volcanoes, Nature) ----

  private stepFireSimulation(): void {
    if (this.activeFireCount <= 0) return;

    const w = this.world.width;
    const h = this.world.height;
    const { tiles, trees, fire } = this.world;
    const next = this.fireNext;
    next.set(fire);

    let dirtyMinX = w;
    let dirtyMinY = h;
    let dirtyMaxX = -1;
    let dirtyMaxY = -1;
    let count = 0;
    let particleBudget = 16;

    const dirs = [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1];

    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        const f = fire[idx];
        if (f === 0) continue;

        const tile = tiles[idx] as TileType;

        if (tile === TileType.DEEP_WATER || tile === TileType.SHALLOW_WATER) {
          next[idx] = 0;
          continue;
        }

        if (particleBudget > 0 && Math.random() < 0.08) {
          this.spawnFireParticles(x + 0.5, y + 0.5, 1);
          particleBudget--;
        }

        if (f > 55 && Math.random() < 0.36) {
          const dIdx = idx + dirs[Math.floor(Math.random() * dirs.length)];
          if (next[dIdx] === 0) {
            const nt = tiles[dIdx] as TileType;
            if (nt === TileType.FOREST) {
              const spreadChance = trees[dIdx] > 0 ? 0.62 : 0.42;
              if (Math.random() < spreadChance) {
                next[dIdx] = 205 + Math.floor(Math.random() * 45);
              }
            } else if (nt === TileType.GRASS || nt === TileType.WHEAT) {
              if (Math.random() < (nt === TileType.WHEAT ? 0.52 : 0.36)) {
                next[dIdx] = 160 + Math.floor(Math.random() * 45);
              }
            } else if (nt === TileType.SOIL && Math.random() < 0.1) {
              next[dIdx] = 95;
            }
          }
        }

        const decay =
          tile === TileType.FOREST
            ? 11
            : tile === TileType.GRASS || tile === TileType.WHEAT
            ? 15
            : 24;
        const rem = f - (decay + Math.floor(Math.random() * 9));
        if (rem <= 0) {
          next[idx] = 0;
          if (
            tile === TileType.FOREST ||
            tile === TileType.GRASS ||
            tile === TileType.SOIL ||
            tile === TileType.WHEAT
          ) {
            tiles[idx] = TileType.ASH;
            trees[idx] = 0;
            dirtyMinX = Math.min(dirtyMinX, x);
            dirtyMaxX = Math.max(dirtyMaxX, x);
            dirtyMinY = Math.min(dirtyMinY, y);
            dirtyMaxY = Math.max(dirtyMaxY, y);
          }
        } else {
          next[idx] = rem;
          if (tile === TileType.FOREST && trees[idx] > 0 && rem < 100) {
            trees[idx] = 0;
            dirtyMinX = Math.min(dirtyMinX, x);
            dirtyMaxX = Math.max(dirtyMaxX, x);
            dirtyMinY = Math.min(dirtyMinY, y);
            dirtyMaxY = Math.max(dirtyMaxY, y);
          }
        }
      }
    }

    fire.set(next);
    for (let i = 0; i < fire.length; i++) {
      if (fire[i] > 0) count++;
    }
    this.activeFireCount = count;

    if (dirtyMaxX >= dirtyMinX) {
      this.renderer.bakeRegion(this.world, dirtyMinX, dirtyMinY, dirtyMaxX, dirtyMaxY);
    }
  }

  private stepLavaSimulation(): void {
    const w = this.world.width;
    const h = this.world.height;
    const { tiles, elevation, trees, lavaTemp } = this.world;
    let dirtyMinX = w;
    let dirtyMinY = h;
    let dirtyMaxX = -1;
    let dirtyMaxY = -1;
    let steamBudget = 12;
    let playedSteam = false;

    for (let i = 0; i < this.world.volcanoes.length; i++) {
      const v = this.world.volcanoes[i];
      v.cooldown -= 0.22;
      if (v.cooldown <= 0) {
        v.cooldown = 1.6 + Math.random() * 1.4;
        const vIdx = v.y * w + v.x;
        tiles[vIdx] = TileType.LAVA;
        lavaTemp[vIdx] = 255;
        this.activeLavaCount++;

        const a = Math.random() * Math.PI * 2;
        const ex = Math.max(1, Math.min(w - 2, Math.round(v.x + Math.cos(a) * 2)));
        const ey = Math.max(1, Math.min(h - 2, Math.round(v.y + Math.sin(a) * 2)));
        const eIdx = ey * w + ex;
        if (tiles[eIdx] !== TileType.DEEP_WATER && tiles[eIdx] !== TileType.SHALLOW_WATER) {
          tiles[eIdx] = TileType.LAVA;
          lavaTemp[eIdx] = 248;
          trees[eIdx] = 0;
          dirtyMinX = Math.min(dirtyMinX, ex);
          dirtyMaxX = Math.max(dirtyMaxX, ex);
          dirtyMinY = Math.min(dirtyMinY, ey);
          dirtyMaxY = Math.max(dirtyMaxY, ey);
        }
        this.spawnVolcanoEruptionBurst(v.x, v.y);
      }
    }

    if (this.activeLavaCount <= 0 && dirtyMaxX < dirtyMinX) return;

    const ortho = [-1, 1, -w, w];
    let lavaCount = 0;
    const flowTargets: Array<{ idx: number; temp: number; x: number; y: number }> = [];

    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        if (tiles[idx] !== TileType.LAVA) continue;

        let touchedWater = false;

        for (let k = 0; k < 4; k++) {
          const nIdx = idx + ortho[k];
          const nt = tiles[nIdx] as TileType;

          if (nt === TileType.DEEP_WATER || nt === TileType.SHALLOW_WATER) {
            touchedWater = true;
          } else if (nt === TileType.SNOW) {
            tiles[nIdx] = TileType.SHALLOW_WATER;
            elevation[nIdx] = 172;
            dirtyMinX = Math.min(dirtyMinX, x - 1);
            dirtyMaxX = Math.max(dirtyMaxX, x + 1);
            dirtyMinY = Math.min(dirtyMinY, y - 1);
            dirtyMaxY = Math.max(dirtyMaxY, y + 1);
            touchedWater = true;
          } else if (nt === TileType.FOREST || nt === TileType.GRASS) {
            if (Math.random() < 0.35) {
              this.igniteTile(nIdx, 200 + Math.floor(Math.random() * 45));
            }
          }
        }

        if (touchedWater) {
          tiles[idx] = TileType.MOUNTAIN;
          elevation[idx] = 194;
          lavaTemp[idx] = 0;
          dirtyMinX = Math.min(dirtyMinX, x);
          dirtyMaxX = Math.max(dirtyMaxX, x);
          dirtyMinY = Math.min(dirtyMinY, y);
          dirtyMaxY = Math.max(dirtyMaxY, y);
          if (steamBudget > 0) {
            this.spawnSteamBurst(x + 0.5, y + 0.5, 3);
            steamBudget--;
            playedSteam = true;
          }
          continue;
        }

        lavaCount++;
        const temp = lavaTemp[idx];

        if (Math.random() < 0.015) {
          this.spawnFireParticles(x + 0.5, y + 0.5, 1);
        }

        if (temp > 42 && Math.random() < 0.24) {
          const dir = ortho[Math.floor(Math.random() * 4)];
          const nIdx = idx + dir;
          const nt = tiles[nIdx] as TileType;
          const nx = nIdx % w;
          const ny = Math.floor(nIdx / w);

          if (nt === TileType.DEEP_WATER || nt === TileType.SHALLOW_WATER) {
            tiles[idx] = TileType.MOUNTAIN;
            elevation[idx] = 192;
            lavaTemp[idx] = 0;
            dirtyMinX = Math.min(dirtyMinX, x);
            dirtyMaxX = Math.max(dirtyMaxX, x);
            dirtyMinY = Math.min(dirtyMinY, y);
            dirtyMaxY = Math.max(dirtyMaxY, y);
            if (steamBudget > 0) {
              this.spawnSteamBurst(nx + 0.5, ny + 0.5, 3);
              steamBudget--;
              playedSteam = true;
            }
          } else if (
            nt === TileType.SAND ||
            nt === TileType.SOIL ||
            nt === TileType.GRASS ||
            nt === TileType.FOREST ||
            nt === TileType.ASH ||
            (nt === TileType.MOUNTAIN && elevation[nIdx] <= elevation[idx] + 4 && temp > 175)
          ) {
            flowTargets.push({ idx: nIdx, temp: Math.max(20, temp - 26), x: nx, y: ny });
          }
        }

        const nearVolcano = this.world.volcanoes.some(
          (v) => Math.abs(v.x - x) <= 2 && Math.abs(v.y - y) <= 2
        );
        if (!nearVolcano) {
          const nextTemp = temp - (Math.random() < 0.5 ? 6 : 4);
          if (nextTemp <= 10) {
            tiles[idx] = TileType.MOUNTAIN;
            elevation[idx] = Math.max(188, elevation[idx]);
            lavaTemp[idx] = 0;
            dirtyMinX = Math.min(dirtyMinX, x);
            dirtyMaxX = Math.max(dirtyMaxX, x);
            dirtyMinY = Math.min(dirtyMinY, y);
            dirtyMaxY = Math.max(dirtyMaxY, y);
          } else {
            lavaTemp[idx] = nextTemp;
          }
        }
      }
    }

    for (let i = 0; i < flowTargets.length; i++) {
      const ft = flowTargets[i];
      if (tiles[ft.idx] !== TileType.LAVA) {
        tiles[ft.idx] = TileType.LAVA;
        trees[ft.idx] = 0;
        this.extinguishTile(ft.idx);
        lavaTemp[ft.idx] = ft.temp;
        lavaCount++;
        dirtyMinX = Math.min(dirtyMinX, ft.x);
        dirtyMaxX = Math.max(dirtyMaxX, ft.x);
        dirtyMinY = Math.min(dirtyMinY, ft.y);
        dirtyMaxY = Math.max(dirtyMaxY, ft.y);
      }
    }

    this.activeLavaCount = lavaCount;

    if (playedSteam) {
      soundEngine.playSteamHiss();
    }

    if (dirtyMaxX >= dirtyMinX) {
      this.renderer.bakeRegion(this.world, dirtyMinX, dirtyMinY, dirtyMaxX, dirtyMaxY);
    }
  }

  private stepWorldSimulation(): void {
    const w = this.world.width;
    const h = this.world.height;
    const { tiles, trees, fire } = this.world;
    let dirtyMinX = w;
    let dirtyMinY = h;
    let dirtyMaxX = -1;
    let dirtyMaxY = -1;

    const sampleCount = Math.max(14, Math.round((14 * w * h) / 28000));
    for (let s = 0; s < sampleCount; s++) {
      const x = 1 + Math.floor(Math.random() * (w - 2));
      const y = 1 + Math.floor(Math.random() * (h - 2));
      const idx = y * w + x;
      if (fire[idx] > 0) continue;
      const tile = tiles[idx];

      if (tile === TileType.ASH) {
        if (
          tiles[idx - 1] === TileType.GRASS ||
          tiles[idx + 1] === TileType.GRASS ||
          tiles[idx - w] === TileType.GRASS ||
          tiles[idx + w] === TileType.GRASS
        ) {
          if (Math.random() < 0.14) {
            tiles[idx] = TileType.SOIL;
            dirtyMinX = Math.min(dirtyMinX, x);
            dirtyMaxX = Math.max(dirtyMaxX, x);
            dirtyMinY = Math.min(dirtyMinY, y);
            dirtyMaxY = Math.max(dirtyMaxY, y);
          }
        }
      } else if (tile === TileType.SOIL) {
        if (
          tiles[idx - 1] === TileType.GRASS ||
          tiles[idx + 1] === TileType.GRASS ||
          tiles[idx - w] === TileType.GRASS ||
          tiles[idx + w] === TileType.GRASS
        ) {
          if (Math.random() < 0.25) {
            tiles[idx] = TileType.GRASS;
            dirtyMinX = Math.min(dirtyMinX, x);
            dirtyMaxX = Math.max(dirtyMaxX, x);
            dirtyMinY = Math.min(dirtyMinY, y);
            dirtyMaxY = Math.max(dirtyMaxY, y);
          }
        }
      } else if (tile === TileType.FOREST && trees[idx] === 0) {
        if (
          trees[idx - 1] > 0 ||
          trees[idx + 1] > 0 ||
          trees[idx - w] > 0 ||
          trees[idx + w] > 0
        ) {
          if (Math.random() < 0.2) {
            trees[idx] = 1 + Math.floor(Math.random() * 3);
            this.treeCount++;
            dirtyMinX = Math.min(dirtyMinX, x);
            dirtyMaxX = Math.max(dirtyMaxX, x);
            dirtyMinY = Math.min(dirtyMinY, y);
            dirtyMaxY = Math.max(dirtyMaxY, y);
          }
        }
      }
    }

    if (dirtyMaxX >= dirtyMinX) {
      this.renderer.bakeRegion(this.world, dirtyMinX, dirtyMinY, dirtyMaxX, dirtyMaxY);
    }
  }

  // ---- Territory Border Overlay Baking (Only when dirty!) ----

  private rebakeTerritoryBorders(): void {
    const w = this.world.width;
    const h = this.world.height;
    const terr = this.world.territory;
    const pixels = this.borderPixels;
    pixels.fill(0);

    if (this.world.kingdoms.length === 0) {
      this.borderCtx.putImageData(this.borderImgData, 0, 0);
      this.territoryDirty = false;
      return;
    }

    // Lookup table of packed fill & border colors per kingdom ID
    const fillMap = new Uint32Array(256);
    const edgeMap = new Uint32Array(256);
    for (let i = 0; i < this.world.kingdoms.length; i++) {
      const k = this.world.kingdoms[i];
      const [r, g, b] = k.rgb;
      fillMap[k.id] = ((56 & 0xff) << 24) | ((b & 0xff) << 16) | ((g & 0xff) << 8) | (r & 0xff);
      edgeMap[k.id] = ((232 & 0xff) << 24) | ((b & 0xff) << 16) | ((g & 0xff) << 8) | (r & 0xff);
    }

    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const idx = row + x;
        const id = terr[idx];
        if (id === 0) continue;

        const isEdge =
          x === 0 ||
          x === w - 1 ||
          y === 0 ||
          y === h - 1 ||
          terr[idx - 1] !== id ||
          terr[idx + 1] !== id ||
          terr[idx - w] !== id ||
          terr[idx + w] !== id;

        pixels[idx] = isEdge ? edgeMap[id] : fillMap[id];
      }
    }

    this.borderCtx.putImageData(this.borderImgData, 0, 0);
    this.territoryDirty = false;
  }

  // ---- Main 60fps loop ----

  private startLoop(): void {
    this.lastFrameTs = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastFrameTs) / 1000;
      this.lastFrameTs = now;
      const dt = Math.min(Math.max(rawDt, 0.0001), 0.05);

      this.update(dt, rawDt);
      this.draw();

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private update(dt: number, rawDt: number): void {
    if (rawDt > 0) {
      this.fpsSamples.push(1 / rawDt);
      if (this.fpsSamples.length > 24) this.fpsSamples.shift();
      let sum = 0;
      for (let i = 0; i < this.fpsSamples.length; i++) sum += this.fpsSamples[i];
      this.currentFps = Math.round(sum / this.fpsSamples.length);
    }

    this.fxTime += dt;

    if (Math.abs(this.camera.targetZoom - this.camera.zoom) > 0.01) {
      const blend = 1 - Math.exp(-12 * dt);
      this.camera.zoom += (this.camera.targetZoom - this.camera.zoom) * blend;
    } else {
      this.camera.zoom = this.camera.targetZoom;
    }

    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.6);
    }
    if (this.shakeIntensity > 0) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 28);
    }

    if (this.phase === 'TITLE') {
      const w = this.world.width;
      const h = this.world.height;
      this.titlePanTime += dt;
      this.waterTime += dt;
      this.updateClouds(dt);
      const baseFit = Math.max((this.viewW * 0.96) / w, (this.viewH * 0.96) / h);
      this.camera.targetZoom = Math.max(baseFit * 1.15, 2.8);
      this.camera.x = w * 0.5 + Math.sin(this.titlePanTime * 0.16) * (w * 0.13);
      this.camera.y = h * 0.5 + Math.cos(this.titlePanTime * 0.11) * (h * 0.1);
    } else {
      let moveX = 0;
      let moveY = 0;
      if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) moveY -= 1;
      if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) moveY += 1;
      if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) moveX -= 1;
      if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) moveX += 1;

      if (moveX !== 0 || moveY !== 0) {
        const len = Math.hypot(moveX, moveY);
        const speedTilesPerSec = Math.max(18, 420 / this.camera.zoom);
        this.camera.x += (moveX / len) * speedTilesPerSec * dt;
        this.camera.y += (moveY / len) * speedTilesPerSec * dt;
        this.clampCamera();
      }

      if (
        this.isPainting &&
        (this.activeTool === 'rain' || this.activeTool === 'fire') &&
        this.hoverTileX >= 0 &&
        this.hoverTileX < this.world.width &&
        this.hoverTileY >= 0 &&
        this.hoverTileY < this.world.height
      ) {
        this.rainHoldAccum += dt;
        if (this.rainHoldAccum >= 0.065) {
          this.rainHoldAccum = 0;
          this.applyBrushAt(this.hoverTileX, this.hoverTileY);
        }
      } else {
        this.rainHoldAccum = 0;
      }

      // Update civilizations & creatures/monsters
      this.civSim.update(this.world, dt, this.simSpeed, this.yearFloat, this.civCallbacks);
      this.creatureSim.update(this.world, dt, this.simSpeed, this.creatureCallbacks);

      if (this.simSpeed > 0) {
        const waterRate = this.simSpeed === 1 ? 1 : this.simSpeed === 2 ? 1.45 : 2.15;
        this.waterTime += dt * waterRate;
        this.updateClouds(dt * waterRate);
        this.yearFloat += dt * 0.42 * this.simSpeed;

        const simScale = this.simSpeed === 1 ? 1 : this.simSpeed === 2 ? 1.8 : 3.2;

        this.simTickAccum += dt * this.simSpeed;
        while (this.simTickAccum >= 0.35) {
          this.simTickAccum -= 0.35;
          this.stepWorldSimulation();
        }

        this.fireTickAccum += dt * simScale;
        if (this.fireTickAccum >= 0.13) {
          this.fireTickAccum = 0;
          this.stepFireSimulation();
        }

        this.lavaTickAccum += dt * simScale;
        if (this.lavaTickAccum >= 0.24) {
          this.lavaTickAccum = 0;
          this.stepLavaSimulation();
        }
      }
    }

    // Update falling meteors
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.elapsed += dt;
      const t = Math.min(1, m.elapsed / m.duration);
      const ease = t * t;
      m.x = m.startX + (m.targetX - m.startX) * ease;
      m.y = m.startY + (m.targetY - m.startY) * ease;

      for (let k = 0; k < 2; k++) {
        this.pushParticle({
          kind: k === 0 ? 'ember' : 'smoke',
          x: m.x + (Math.random() - 0.5) * 1.4,
          y: m.y + (Math.random() - 0.5) * 1.4,
          vx: (Math.random() - 0.5) * 5,
          vy: (Math.random() - 0.5) * 5 - 2,
          gravity: k === 0 ? 4 : -2,
          life: 0,
          maxLife: k === 0 ? 0.26 + Math.random() * 0.2 : 0.45 + Math.random() * 0.3,
          color: k === 0 ? (Math.random() > 0.4 ? '#ff8b1f' : '#fff08a') : '#3d3942',
          size: k === 0 ? 1.3 : 1.7,
        });
      }

      if (t >= 1) {
        this.meteors.splice(i, 1);
        this.detonateMeteor(m);
      }
    }

    // Update falling Tsar Bombs
    for (let i = this.tsarBombs.length - 1; i >= 0; i--) {
      const b = this.tsarBombs[i];
      b.elapsed += dt;
      const t = Math.min(1, b.elapsed / b.duration);
      const ease = t * t;
      b.x = b.startX + (b.targetX - b.startX) * ease;
      b.y = b.startY + (b.targetY - b.startY) * ease;

      if (Math.random() < 0.65) {
        this.pushParticle({
          kind: 'smoke',
          x: b.x + (Math.random() - 0.5) * 0.8,
          y: b.y - 1.2,
          vx: (Math.random() - 0.5) * 2,
          vy: -3 - Math.random() * 2,
          gravity: -1,
          life: 0,
          maxLife: 0.32,
          color: '#cbd5e1',
          size: 1.0,
        });
      }

      if (t >= 1) {
        this.tsarBombs.splice(i, 1);
        this.detonateTsarBomb(b);
      }
    }

    // Update rising nuclear mushroom clouds
    for (let i = this.mushroomClouds.length - 1; i >= 0; i--) {
      const mc = this.mushroomClouds[i];
      mc.life += dt;
      if (mc.life >= mc.maxLife) {
        this.mushroomClouds.splice(i, 1);
      }
    }

    // Update active tornadoes
    this.updateTornadoes(dt);

    // Update fading seismic fault crack lines
    for (let i = this.quakeCracks.length - 1; i >= 0; i--) {
      this.quakeCracks[i].life += dt;
      if (this.quakeCracks[i].life >= this.quakeCracks[i].maxLife) {
        this.quakeCracks.splice(i, 1);
      }
    }

    for (let i = this.lightningBolts.length - 1; i >= 0; i--) {
      this.lightningBolts[i].life += dt;
      if (this.lightningBolts[i].life >= this.lightningBolts[i].maxLife) {
        this.lightningBolts.splice(i, 1);
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life += dt;
      const t = sw.life / sw.maxLife;
      sw.radius = sw.maxRadius * (1 - Math.pow(1 - Math.min(1, t), 2.4));
      if (sw.life >= sw.maxLife) {
        this.shockwaves.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
    }

    if (this.arrows.length > 0 && this.simSpeed > 0) {
      this.updateArrows(dt * (this.simSpeed === 1 ? 1 : this.simSpeed === 2 ? 1.8 : 2.8));
    }

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.1) {
      this.hudEmitAccum = 0;
      this.emitHudSnapshot();
    }
  }

  private emitHudSnapshot(): void {
    const w = this.world.width;
    const h = this.world.height;
    let hoverTile: TileType | null = null;
    let hoverKingdomName: string | null = null;
    if (
      this.hoverTileX >= 0 &&
      this.hoverTileX < w &&
      this.hoverTileY >= 0 &&
      this.hoverTileY < h
    ) {
      const idx = this.hoverTileY * w + this.hoverTileX;
      hoverTile = this.world.tiles[idx] as TileType;
      const tid = this.world.territory[idx];
      if (tid > 0) {
        hoverKingdomName = this.civSim.getKingdom(this.world, tid)?.name ?? null;
      }
    }

    const inspection = this.civSim.refreshInspection(
      this.world,
      this.inspectedTarget,
      this.yearFloat
    );
    if (!inspection && this.inspectedTarget) {
      this.inspectedTarget = null;
    }

    let embarkedPop = 0;
    for (let i = 0; i < this.world.boats.length; i++) {
      embarkedPop += this.world.boats[i].passengers.length;
    }

    this.onHudUpdate({
      fps: this.currentFps,
      year: Math.floor(this.yearFloat),
      zoomPercent: Math.round((this.camera.zoom / 6) * 100),
      hoverX: this.hoverTileX,
      hoverY: this.hoverTileY,
      hoverTile,
      hoverKingdomName,
      landPercent: this.landPercent,
      treeCount: this.treeCount,
      fireCount: this.activeFireCount,
      totalPopulation: this.world.entities.length + embarkedPop,
      kingdomCount: this.world.kingdoms.length,
      worldWidth: w,
      worldHeight: h,
      worldSizeId: this.world.sizeId,
      inspection,
    });
  }

  // ---- Rendering ----

  private draw(): void {
    const ctx = this.ctx;
    const w = this.world.width;
    const h = this.world.height;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.imageSmoothingEnabled = false;

    ctx.fillStyle = '#0b192c';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    const shakeX =
      this.shakeIntensity > 0.1 ? (Math.random() - 0.5) * this.shakeIntensity * 2 : 0;
    const shakeY =
      this.shakeIntensity > 0.1 ? (Math.random() - 0.5) * this.shakeIntensity * 2 : 0;

    const drawW = w * this.camera.zoom;
    const drawH = h * this.camera.zoom;
    const originX = Math.round(this.viewW / 2 - this.camera.x * this.camera.zoom + shakeX);
    const originY = Math.round(this.viewH / 2 - this.camera.y * this.camera.zoom + shakeY);

    // 1. Viewport-culled animated pixel world terrain (only animates & uploads visible tiles!)
    const visMinX = Math.max(0, Math.floor((0 - originX) / this.camera.zoom) - 2);
    const visMaxX = Math.min(w - 1, Math.ceil((this.viewW - originX) / this.camera.zoom) + 2);
    const visMinY = Math.max(0, Math.floor((0 - originY) / this.camera.zoom) - 2);
    const visMaxY = Math.min(h - 1, Math.ceil((this.viewH - originY) / this.camera.zoom) + 2);
    this.renderer.renderAnimatedFrame(
      this.world,
      this.waterTime,
      this.fxTime,
      visMinX,
      visMinY,
      visMaxX,
      visMaxY,
      false
    );

    // World border frame
    const borderPx = Math.max(2, Math.min(5, Math.round(this.camera.zoom * 0.45)));
    ctx.fillStyle = '#060d18';
    ctx.fillRect(
      originX - borderPx - 2,
      originY - borderPx - 2,
      Math.round(drawW) + (borderPx + 2) * 2,
      Math.round(drawH) + (borderPx + 2) * 2
    );
    ctx.fillStyle = '#223654';
    ctx.fillRect(
      originX - borderPx,
      originY - borderPx,
      Math.round(drawW) + borderPx * 2,
      Math.round(drawH) + borderPx * 2
    );

    ctx.drawImage(
      this.renderer.bufferCanvas,
      0,
      0,
      this.renderer.bufferCanvas.width,
      this.renderer.bufferCanvas.height,
      originX,
      originY,
      Math.round(drawW),
      Math.round(drawH)
    );

    // 2. Kingdom territory borders & soft tint overlay
    if (this.world.kingdoms.length > 0 && this.territoryDirty) {
      this.rebakeTerritoryBorders();
    }
    if (this.showBorders && this.world.kingdoms.length > 0) {
      ctx.drawImage(
        this.borderCanvas,
        0,
        0,
        w,
        h,
        originX,
        originY,
        Math.round(drawW),
        Math.round(drawH)
      );
    }

    // 3. Pixel-art Coastal Ports & Transport Boats
    if (this.world.ports.length > 0) {
      this.drawPorts(ctx, originX, originY);
    }
    if (this.world.boats.length > 0) {
      this.drawBoats(ctx, originX, originY);
    }

    // 3b. Pixel-art Houses & Town Halls
    if (this.world.houses.length > 0) {
      this.drawHouses(ctx, originX, originY);
    }

    // 4. Pixel-art 3x4 Characters (Villagers & Soldiers) & Ground Creatures (Zombies, Sheep, Wolves)
    if (this.world.entities.length > 0) {
      this.drawUnits(ctx, originX, originY);
    }
    if (this.world.creatures.length > 0) {
      this.drawGroundCreatures(ctx, originX, originY);
    }

    // 4b. Flying Dragons (soaring above trees, houses, and mountains with ground shadow + fire breath)
    if (this.world.creatures.length > 0) {
      this.drawFlyingDragons(ctx, originX, originY);
    }

    // 4b2. Ranged Pixel Arrows (Elf Archers & Human Watchtowers)
    if (this.arrows.length > 0) {
      this.drawArrows(ctx, originX, originY);
    }

    // 4c. Active Earthquake Fault Glow & Pixel-Art Tornadoes
    if (this.quakeCracks.length > 0) {
      this.drawQuakeCracks(ctx, originX, originY);
    }
    if (this.tornadoes.length > 0) {
      this.drawTornadoes(ctx, originX, originY);
    }

    // 4d. Atmospheric Pixel-Art Clouds drifting across the world
    if (this.showClouds) {
      this.drawClouds(ctx, originX, originY);
    }

    // 5. Kingdom Name Banners on Map (when borders toggle is ON)
    if (this.showBorders && this.phase === 'PLAYING' && this.world.kingdoms.length > 0) {
      this.drawKingdomLabels(ctx, originX, originY);
    }

    // 6. Shockwaves
    if (this.shockwaves.length > 0) {
      for (let i = 0; i < this.shockwaves.length; i++) {
        const sw = this.shockwaves[i];
        const alpha = Math.max(0, 1 - sw.life / sw.maxLife);
        const sx = originX + sw.x * this.camera.zoom;
        const sy = originY + sw.y * this.camera.zoom;
        const sr = sw.radius * this.camera.zoom;

        ctx.save();
        ctx.globalAlpha = alpha * 0.9;
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = Math.max(2, Math.round(this.camera.zoom * 0.55 * alpha + 1));
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 7. Pooled Pixel Particles
    if (this.particles.length > 0) {
      const z = this.camera.zoom;
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        const lifeT = p.life / p.maxLife;
        const alpha = p.kind === 'rain' ? 0.88 : Math.max(0, 1 - lifeT);
        const sx = Math.round(originX + p.x * z);
        const sy = Math.round(originY + p.y * z);

        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;

        if (p.kind === 'rain') {
          const dropW = Math.max(1.5, Math.round(z * 0.22));
          const dropH = Math.max(5, Math.round(z * 1.15));
          ctx.fillRect(sx, sy, dropW, dropH);
        } else if (p.kind === 'smoke' || p.kind === 'steam') {
          const grow = 1 + lifeT * 0.6;
          const s = Math.max(2, Math.round(p.size * grow * z * 0.55));
          ctx.fillRect(sx - Math.floor(s / 2), sy - Math.floor(s / 2), s, s);
        } else {
          const s = Math.max(2, Math.round(p.size * z * 0.55));
          ctx.fillRect(sx - Math.floor(s / 2), sy - Math.floor(s / 2), s, s);
        }
      }
      ctx.globalAlpha = 1;
    }

    // 8. Falling Meteors
    if (this.meteors.length > 0) {
      const z = this.camera.zoom;
      for (let i = 0; i < this.meteors.length; i++) {
        const m = this.meteors[i];
        const prog = Math.min(1, m.elapsed / m.duration);

        const tx = Math.round(originX + m.targetX * z);
        const ty = Math.round(originY + m.targetY * z);
        const shadowR = Math.max(3, Math.round((0.8 + prog * 2.4) * z));
        ctx.fillStyle = 'rgba(8, 10, 16, 0.5)';
        ctx.beginPath();
        ctx.ellipse(tx, ty, shadowR, shadowR * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();

        const mx = Math.round(originX + m.x * z);
        const my = Math.round(originY + m.y * z);
        const bSize = Math.max(6, Math.round(z * 2.1));
        const half = Math.floor(bSize / 2);

        ctx.fillStyle = '#ff6a1a';
        ctx.fillRect(mx - half - 2, my - half - 2, bSize + 4, bSize + 4);
        ctx.fillStyle = '#ffe46b';
        ctx.fillRect(mx - half, my - half, bSize, bSize);
        const core = Math.max(3, Math.floor(bSize * 0.55));
        const cHalf = Math.floor(core / 2);
        ctx.fillStyle = '#472a28';
        ctx.fillRect(mx - cHalf, my - cHalf, core, core);
      }
    }

    // 8b. Falling Tsar Bombs & Rising Pixel-Art Mushroom Clouds
    if (this.tsarBombs.length > 0) {
      this.drawTsarBombs(ctx, originX, originY);
    }
    if (this.mushroomClouds.length > 0) {
      this.drawMushroomClouds(ctx, originX, originY);
    }

    // 9. Lightning Bolts
    if (this.lightningBolts.length > 0) {
      const z = this.camera.zoom;
      for (let i = 0; i < this.lightningBolts.length; i++) {
        const bolt = this.lightningBolts[i];
        const alpha = Math.max(0, 1 - bolt.life / bolt.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.lineCap = 'square';
        ctx.lineJoin = 'miter';

        ctx.strokeStyle = '#5ee8ff';
        ctx.lineWidth = Math.max(4, Math.round(z * 0.95));
        ctx.beginPath();
        bolt.points.forEach((pt, idx) => {
          const sx = originX + pt.x * z;
          const sy = originY + pt.y * z;
          if (idx === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.stroke();

        ctx.lineWidth = Math.max(2, Math.round(z * 0.45));
        ctx.beginPath();
        bolt.branch.forEach((pt, idx) => {
          const sx = originX + pt.x * z;
          const sy = originY + pt.y * z;
          if (idx === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(2, Math.round(z * 0.38));
        ctx.beginPath();
        bolt.points.forEach((pt, idx) => {
          const sx = originX + pt.x * z;
          const sy = originY + pt.y * z;
          if (idx === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.stroke();
        ctx.restore();
      }
    }

    // 10. Screen Impact Flash
    if (this.flashAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
      ctx.restore();
    }

    // 11. Brush / Strike Cursor Preview
    if (
      this.phase === 'PLAYING' &&
      this.pointerInside &&
      !this.isPanning &&
      !this.isSpaceHeld &&
      this.hoverTileX >= 0 &&
      this.hoverTileX < w &&
      this.hoverTileY >= 0 &&
      this.hoverTileY < h
    ) {
      this.drawBrushPreview(ctx, originX, originY);
    }

    ctx.restore();

    // 12. Interactive Minimap (fast GPU composite of offscreen terrain + kingdoms + camera box)
    if (this.phase === 'PLAYING') {
      this.drawMinimap();
    }
  }

  private drawMinimap(): void {
    const mCanvas = this.minimapCanvas;
    const mCtx = this.minimapCtx;
    if (!mCanvas || !mCtx) return;

    const w = this.world.width;
    const h = this.world.height;
    const cw = mCanvas.width;
    const ch = mCanvas.height;

    mCtx.imageSmoothingEnabled = false;
    mCtx.drawImage(this.renderer.minimapCanvas, 0, 0, w, h, 0, 0, cw, ch);

    // Kingdom territory overlay on minimap
    if (this.world.kingdoms.length > 0) {
      if (this.territoryDirty) {
        this.rebakeTerritoryBorders();
      }
      mCtx.drawImage(this.borderCanvas, 0, 0, w, h, 0, 0, cw, ch);
    }

    // Highlight active bosses/disasters (dragons & tornadoes) as crisp pulsing pips
    const sx = cw / w;
    const sy = ch / h;
    for (let i = 0; i < this.world.creatures.length; i++) {
      const cr = this.world.creatures[i];
      if (cr.kind === 'dragon') {
        const px = Math.round(cr.x * sx);
        const py = Math.round(cr.y * sy);
        mCtx.fillStyle = '#090d14';
        mCtx.fillRect(px - 2, py - 2, 5, 5);
        mCtx.fillStyle = '#ff7b1c';
        mCtx.fillRect(px - 1, py - 1, 3, 3);
      }
    }
    for (let i = 0; i < this.tornadoes.length; i++) {
      const t = this.tornadoes[i];
      const px = Math.round(t.x * sx);
      const py = Math.round(t.y * sy);
      mCtx.fillStyle = '#090d14';
      mCtx.fillRect(px - 2, py - 2, 4, 4);
      mCtx.fillStyle = '#e2e8f0';
      mCtx.fillRect(px - 1, py - 1, 2, 2);
    }

    // Crisp white viewport rectangle showing currently visible region of the world
    const halfVisW = this.viewW / (2 * this.camera.zoom);
    const halfVisH = this.viewH / (2 * this.camera.zoom);
    const leftTile = Math.max(0, this.camera.x - halfVisW);
    const topTile = Math.max(0, this.camera.y - halfVisH);
    const rightTile = Math.min(w, this.camera.x + halfVisW);
    const bottomTile = Math.min(h, this.camera.y + halfVisH);

    if (rightTile > leftTile && bottomTile > topTile) {
      const rx = Math.round(leftTile * sx);
      const ry = Math.round(topTile * sy);
      const rw = Math.max(6, Math.round((rightTile - leftTile) * sx));
      const rh = Math.max(5, Math.round((bottomTile - topTile) * sy));
      const clampedX = Math.max(1, Math.min(cw - rw - 1, rx));
      const clampedY = Math.max(1, Math.min(ch - rh - 1, ry));

      // Subtle dark outline for high contrast over snow/sand
      mCtx.strokeStyle = 'rgba(6, 12, 22, 0.85)';
      mCtx.lineWidth = 3;
      mCtx.strokeRect(clampedX + 0.5, clampedY + 0.5, Math.min(cw - 2, rw) - 1, Math.min(ch - 2, rh) - 1);

      // Pure crisp white camera frame
      mCtx.strokeStyle = '#ffffff';
      mCtx.lineWidth = 1.5;
      mCtx.strokeRect(clampedX + 0.5, clampedY + 0.5, Math.min(cw - 2, rw) - 1, Math.min(ch - 2, rh) - 1);
    }
  }

  private drawPorts(ctx: CanvasRenderingContext2D, originX: number, originY: number): void {
    const z = this.camera.zoom;
    const kingdomColors = new Map<number, string>();
    for (let i = 0; i < this.world.kingdoms.length; i++) {
      kingdomColors.set(this.world.kingdoms[i].id, this.world.kingdoms[i].color);
    }

    const ports = this.world.ports;
    for (let i = 0; i < ports.length; i++) {
      const p: Port = ports[i];
      const wx = Math.round(originX + (p.x + 0.5) * z);
      const wy = Math.round(originY + (p.y + 0.5) * z);
      if (wx < -32 || wx > this.viewW + 32 || wy < -32 || wy > this.viewH + 32) continue;

      const lx = Math.round(originX + (p.landX + 0.5) * z);
      const ly = Math.round(originY + (p.landY + 0.5) * z);
      const kColor = kingdomColors.get(p.kingdomId) ?? '#e2e8f0';

      const px = Math.max(1, Math.round(z * 0.28));
      const dx = p.x - p.landX;
      const dy = p.y - p.landY;
      const horizontal = Math.abs(dx) >= Math.abs(dy);

      // Pier deck spanning from coastal land tile into the shallow water dock tile
      const minX = Math.min(lx, wx);
      const minY = Math.min(ly, wy);
      const spanW = horizontal ? Math.abs(wx - lx) + px * 3 : px * 4;
      const spanH = horizontal ? px * 4 : Math.abs(wy - ly) + px * 3;
      const deckX = horizontal ? minX - Math.floor(px * 1.5) : wx - Math.floor(spanW / 2);
      const deckY = horizontal ? wy - Math.floor(spanH / 2) : minY - Math.floor(px * 1.5);

      // Underwater wooden pilings & shadow
      ctx.fillStyle = 'rgba(6, 16, 30, 0.45)';
      ctx.fillRect(deckX, deckY + spanH, spanW, Math.max(2, px));
      ctx.fillStyle = '#4a2e16';
      ctx.fillRect(deckX, deckY + spanH - px, px, px * 2);
      ctx.fillRect(deckX + spanW - px, deckY + spanH - px, px, px * 2);

      // Crisp dark outline + warm oak pier planks
      ctx.fillStyle = '#2b1a0c';
      ctx.fillRect(deckX - 1, deckY - 1, spanW + 2, spanH + 2);
      ctx.fillStyle = '#9e6b3b';
      ctx.fillRect(deckX, deckY, spanW, spanH);

      // Lighter plank highlights & plank seam lines
      ctx.fillStyle = '#c48f56';
      if (horizontal) {
        ctx.fillRect(deckX, deckY, spanW, Math.max(1, px));
        ctx.fillStyle = '#6b4522';
        for (let sx = deckX + px * 2; sx < deckX + spanW - px; sx += px * 2) {
          ctx.fillRect(sx, deckY, Math.max(1, Math.floor(px * 0.6)), spanH);
        }
      } else {
        ctx.fillRect(deckX, deckY, Math.max(1, px), spanH);
        ctx.fillStyle = '#6b4522';
        for (let sy = deckY + px * 2; sy < deckY + spanH - px; sy += px * 2) {
          ctx.fillRect(deckX, sy, spanW, Math.max(1, Math.floor(px * 0.6)));
        }
      }

      // Tiny cargo crate on shore end
      ctx.fillStyle = '#d4a359';
      ctx.fillRect(lx - px, ly - px, px * 2, px * 2);
      ctx.fillStyle = '#5c3a1d';
      ctx.fillRect(lx - px, ly, px * 2, Math.max(1, Math.floor(px * 0.6)));

      // Dockside harbor banner post in kingdom color
      const postX = wx + (dx >= 0 ? px : -px * 2);
      const postTop = wy - px * 5;
      ctx.fillStyle = '#3d2410';
      ctx.fillRect(postX, postTop, Math.max(1, px), px * 5);
      ctx.fillStyle = kColor;
      ctx.fillRect(postX + Math.max(1, px), postTop, Math.max(2, px * 2), Math.max(2, Math.round(px * 1.5)));
    }
  }

  private drawBoats(ctx: CanvasRenderingContext2D, originX: number, originY: number): void {
    const z = this.camera.zoom;
    const kingdomColors = new Map<number, string>();
    for (let i = 0; i < this.world.kingdoms.length; i++) {
      kingdomColors.set(this.world.kingdoms[i].id, this.world.kingdoms[i].color);
    }

    const boats = this.world.boats;
    for (let i = 0; i < boats.length; i++) {
      const b: Boat = boats[i];
      const sx = Math.round(originX + b.x * z);
      const sy = Math.round(originY + b.y * z);
      if (sx < -36 || sx > this.viewW + 36 || sy < -36 || sy > this.viewH + 36) continue;

      const kColor = kingdomColors.get(b.kingdomId) ?? '#e2e8f0';
      const px = Math.max(1, Math.round(z * 0.34));
      const bob = Math.round(Math.sin(b.bobPhase) * Math.max(1, px * 0.45));
      const dir = b.facing;

      const hullW = px * 7;
      const hullH = px * 2;
      const left = sx - Math.floor(hullW / 2);
      const baseY = sy + bob;

      // Water reflection shadow + animated sea foam when sailing
      ctx.fillStyle = 'rgba(7, 24, 48, 0.46)';
      ctx.fillRect(left + px, baseY + px, hullW - px * 2, Math.max(2, px));

      if (b.mission === 'sailing' || b.mission === 'returning') {
        const wakeX = dir > 0 ? left - px * 2 : left + hullW;
        ctx.fillStyle = 'rgba(232, 249, 255, 0.78)';
        ctx.fillRect(wakeX, baseY + Math.floor(px * 0.5), px * 2, Math.max(1, px));
      }

      // Stepped pixel-art wooden hull (keel + gunwale + deck)
      ctx.fillStyle = '#241409';
      ctx.fillRect(left - 1, baseY - hullH - 1, hullW + 2, hullH + 2);
      ctx.fillStyle = '#6e421f';
      ctx.fillRect(left + px, baseY - px, hullW - px * 2, px);
      ctx.fillStyle = '#a86b36';
      ctx.fillRect(left, baseY - hullH, hullW, px);
      // Pointed prow pixel in facing direction
      const prowX = dir > 0 ? left + hullW : left - px;
      ctx.fillStyle = '#c48549';
      ctx.fillRect(prowX, baseY - hullH, px, px);

      // Tiny crew dots on deck when carrying settlers/soldiers
      if (b.passengers.length > 0) {
        const shown = Math.min(4, b.passengers.length);
        for (let p = 0; p < shown; p++) {
          const cx = left + px + Math.floor((p * (hullW - px * 3)) / Math.max(1, shown - 1));
          ctx.fillStyle = b.missionType === 'invade' ? '#e2e8f0' : '#f5d0a9';
          ctx.fillRect(cx, baseY - hullH - px, Math.max(1, px), Math.max(1, px));
        }
      }

      // Vertical wooden mast
      const mastX = sx - Math.floor(px * 0.5);
      const mastTop = baseY - hullH - px * 5;
      ctx.fillStyle = '#472a12';
      ctx.fillRect(mastX, mastTop, Math.max(1, px), px * 5);

      // Billowing pixel-art sail in Kingdom color!
      const sailW = Math.max(3, px * 4);
      const sailH = Math.max(3, px * 3);
      const sailX = dir > 0 ? mastX + Math.max(1, px) - px : mastX - sailW + px;
      const sailY = mastTop + px;

      ctx.fillStyle = '#0c111a';
      ctx.fillRect(sailX - 1, sailY - 1, sailW + 2, sailH + 2);
      ctx.fillStyle = kColor;
      ctx.fillRect(sailX, sailY, sailW, sailH);
      // Crisp white/cream vertical sail stripe for WorldBox readability
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.fillRect(sailX + Math.floor(sailW * 0.35), sailY, Math.max(1, px), sailH);

      // Crimson war pennant on masthead during naval invasions!
      if (b.missionType === 'invade') {
        ctx.fillStyle = '#ef4444';
        const flagX = dir > 0 ? mastX + Math.max(1, px) : mastX - px * 2;
        ctx.fillRect(flagX, mastTop, Math.max(2, px * 2), Math.max(1, px));
      }
    }
  }

  private updateArrows(dt: number): void {
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.life += dt;
      a.x += a.vx * dt;
      a.y += a.vy * dt;

      if (a.life >= a.maxLife) {
        // Apply arrow damage to target unit or creature on arrival!
        if (a.targetKind === 'unit') {
          const uIdx = this.world.entities.findIndex((u) => u.id === a.targetId);
          if (uIdx !== -1) {
            const target = this.world.entities[uIdx];
            const armorScale = 1 - (target.armor ?? 0);
            target.hp -= a.damage * armorScale;
            target.hitFlash = 1;
            const len = Math.hypot(a.vx, a.vy) || 1;
            target.vx += (a.vx / len) * 2.4;
            target.vy += (a.vy / len) * 2.4;
            this.civCallbacks.onCombatSparks(target.x, target.y, a.color, '#ffffff');
            if (target.hp <= 0) {
              this.world.entities.splice(uIdx, 1);
            }
          }
        } else {
          const cIdx = this.world.creatures.findIndex((c) => c.id === a.targetId);
          if (cIdx !== -1) {
            const cr = this.world.creatures[cIdx];
            cr.hp -= a.damage;
            cr.hitFlash = 1;
            this.civCallbacks.onCombatSparks(
              cr.x,
              cr.kind === 'dragon' ? cr.y - 1.5 : cr.y,
              a.color,
              '#ffffff'
            );
            if (cr.hp <= 0) {
              if (cr.kind === 'dragon') {
                this.emitWorldEvent('¡Un Dragón ha sido derrotado!', '#f8d264');
              }
              this.world.creatures.splice(cIdx, 1);
            }
          }
        }
        this.arrows.splice(i, 1);
      }
    }
  }

  private drawArrows(ctx: CanvasRenderingContext2D, originX: number, originY: number): void {
    const z = this.camera.zoom;
    const px = Math.max(1, Math.round(z * 0.28));

    for (let i = 0; i < this.arrows.length; i++) {
      const a = this.arrows[i];
      const prog = Math.min(1, a.life / Math.max(0.01, a.maxLife));
      // Crisp subtle parabolic arc height
      const arcLift = Math.sin(prog * Math.PI) * Math.min(2.2, a.maxLife * 3.2);

      const sx = originX + a.x * z;
      const sy = originY + (a.y - arcLift) * z;
      if (sx < -24 || sx > this.viewW + 24 || sy < -24 || sy > this.viewH + 24) continue;

      const len = Math.hypot(a.vx, a.vy) || 1;
      const nx = a.vx / len;
      const ny = a.vy / len;
      const shaftLen = Math.max(4, px * 4);

      const tailX = Math.round(sx - nx * shaftLen);
      const tailY = Math.round(sy - ny * shaftLen);
      const tipX = Math.round(sx + nx * px);
      const tipY = Math.round(sy + ny * px);

      // Dark outline for crisp readability against bright grass/snow
      ctx.strokeStyle = '#0b111c';
      ctx.lineWidth = Math.max(2, px + 1);
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();

      // Wooden shaft + bright glowing fletching/tip
      ctx.strokeStyle = '#d4a359';
      ctx.lineWidth = Math.max(1, px * 0.8);
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();

      // Bright arrowhead tip & fletching feather pixel
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(tipX - Math.floor(px * 0.5), tipY - Math.floor(px * 0.5), Math.max(2, px), Math.max(2, px));
      ctx.fillStyle = a.color;
      ctx.fillRect(tailX - Math.floor(px * 0.5), tailY - Math.floor(px * 0.5), Math.max(2, px), Math.max(2, px));
    }
  }

  private drawHouses(ctx: CanvasRenderingContext2D, originX: number, originY: number): void {
    const z = this.camera.zoom;
    const kingdomColors = new Map<number, string>();
    for (let i = 0; i < this.world.kingdoms.length; i++) {
      kingdomColors.set(this.world.kingdoms[i].id, this.world.kingdoms[i].color);
    }

    const fireFlicker = Math.floor(this.fxTime * 9);
    const houses = this.world.houses;
    for (let i = 0; i < houses.length; i++) {
      const h: House = houses[i];
      const sx = Math.round(originX + (h.x + 0.5) * z);
      const sy = Math.round(originY + (h.y + 0.5) * z);

      // Cull off-screen houses
      if (sx < -44 || sx > this.viewW + 44 || sy < -44 || sy > this.viewH + 44) continue;

      const kColor = kingdomColors.get(h.kingdomId) ?? '#e2e8f0';
      const kind: BuildingKind = h.kind ?? (h.level >= 2 ? 'hall' : 'house');
      const px = Math.max(1, Math.round(z * 0.3));
      const u = Math.max(1.5, z * 0.34);
      const yBase = Math.round(sy + u * 1.45);
      let topMostY = yBase - Math.round(u * 5);
      let barW = Math.round(u * 5.2);
      let barLeft = Math.round(sx - barW / 2);

      // ---- SPECIAL CULTURAL LANDMARKS ----
      if (kind === 'castle') {
        // Grand Human Stone Castle with crenellated keep, twin turrets, gatehouse & fluttering banners!
        const cw = Math.round(u * 8.2);
        const keepH = Math.round(u * 4.4);
        const tw = Math.round(u * 2.2);
        const towerH = Math.round(u * 5.8);
        const x0 = Math.round(sx - cw / 2);
        barW = cw + 2;
        barLeft = x0 - 1;
        topMostY = yBase - towerH - Math.round(u * 2.2);

        // Ground shadow
        ctx.fillStyle = 'rgba(8, 12, 18, 0.48)';
        ctx.fillRect(x0 - 2, yBase - 1, cw + 4, Math.max(2, Math.round(u * 1.1)));

        // Central stone keep wall
        ctx.fillStyle = '#0c111a';
        ctx.fillRect(x0 - 1, yBase - keepH - 1, cw + 2, keepH + 2);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(x0, yBase - keepH, cw, keepH);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(x0, yBase - keepH, cw, Math.max(1, px));
        // Battlement merlons along central keep
        ctx.fillStyle = '#64748b';
        for (let bx = x0 + px; bx < x0 + cw - px; bx += px * 2) {
          ctx.fillRect(bx, yBase - keepH - px, px, px);
        }

        // Twin flanking stone turrets
        const leftTX = x0 - Math.round(u * 0.5);
        const rightTX = x0 + cw - tw + Math.round(u * 0.5);
        for (const tx of [leftTX, rightTX]) {
          ctx.fillStyle = '#0c111a';
          ctx.fillRect(tx - 1, yBase - towerH - 1, tw + 2, towerH + 2);
          ctx.fillStyle = '#8b95a5';
          ctx.fillRect(tx, yBase - towerH, tw, towerH);
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(tx, yBase - towerH, Math.max(1, Math.floor(tw * 0.35)), towerH);
          // Pointed kingdom-colored turret roof
          ctx.fillStyle = kColor;
          ctx.fillRect(tx - 1, yBase - towerH - Math.round(u * 1.3), tw + 2, Math.round(u * 1.3));
          ctx.fillRect(tx + Math.floor(tw * 0.25), yBase - towerH - Math.round(u * 2.1), Math.max(2, Math.floor(tw * 0.5)), Math.round(u * 0.9));
        }

        // Arched wooden castle gate + warm palace windows
        const gateW = Math.max(2, Math.round(u * 2.0));
        const gateH = Math.max(2, Math.round(u * 2.0));
        ctx.fillStyle = '#2d1c10';
        ctx.fillRect(sx - Math.floor(gateW / 2), yBase - gateH, gateW, gateH);
        ctx.fillStyle = '#ffe066';
        ctx.fillRect(sx - Math.round(u * 1.7), yBase - Math.round(keepH * 0.72), Math.max(1, px), Math.max(1, px));
        ctx.fillRect(sx + Math.round(u * 0.9), yBase - Math.round(keepH * 0.72), Math.max(1, px), Math.max(1, px));

        // Central royal banner
        const poleTop = yBase - keepH - Math.round(u * 3.4);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(sx, poleTop, Math.max(1, Math.round(u * 0.45)), Math.round(u * 3.4));
        ctx.fillStyle = kColor;
        ctx.fillRect(sx + 1, poleTop, Math.max(3, Math.round(u * 2.2)), Math.max(2, Math.round(u * 1.3)));
        ctx.fillStyle = '#fde047';
        ctx.fillRect(sx, poleTop - Math.max(1, Math.floor(px * 0.6)), Math.max(1, px), Math.max(1, px));
      } else if (kind === 'watchtower') {
        // Human Border Watchtower (tall stone turret + timber parapet + kingdom pennant)
        const tw = Math.round(u * 3.5);
        const th = Math.round(u * 5.6);
        const x0 = Math.round(sx - tw / 2);
        barW = tw + 4;
        barLeft = x0 - 2;
        topMostY = yBase - th - Math.round(u * 2.0);

        ctx.fillStyle = 'rgba(8, 12, 18, 0.45)';
        ctx.fillRect(x0 - 1, yBase - 1, tw + 2, Math.max(2, Math.round(u * 0.9)));

        // Tall stone shaft
        ctx.fillStyle = '#0c111a';
        ctx.fillRect(x0 - 1, yBase - th - 1, tw + 2, th + 2);
        ctx.fillStyle = '#7e8999';
        ctx.fillRect(x0, yBase - th, tw, th);
        ctx.fillStyle = '#b4bfd0';
        ctx.fillRect(x0, yBase - th, Math.max(1, Math.floor(tw * 0.35)), th);

        // Wooden overhang gallery & parapet
        const galW = tw + Math.max(2, px * 2);
        const galX = Math.round(sx - galW / 2);
        const galH = Math.max(2, Math.round(u * 1.4));
        ctx.fillStyle = '#6e4726';
        ctx.fillRect(galX, yBase - th - galH + px, galW, galH);
        ctx.fillStyle = kColor;
        ctx.fillRect(galX, yBase - th - galH - Math.max(1, Math.round(u * 0.8)), galW, Math.max(1, Math.round(u * 0.9)));

        // Dark archer slit
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(sx - Math.max(1, Math.floor(px * 0.4)), yBase - Math.round(th * 0.65), Math.max(1, Math.floor(px * 0.8)), Math.max(2, Math.round(u * 1.4)));
        // Pennant
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(sx, topMostY, Math.max(1, Math.floor(px * 0.5)), Math.round(u * 1.8));
        ctx.fillStyle = kColor;
        ctx.fillRect(sx + 1, topMostY, Math.max(2, Math.round(u * 1.6)), Math.max(2, Math.round(u * 0.9)));
      } else if (kind === 'totem') {
        // Orc Red War Totem + Flickering Animated Pixel Campfire!
        const poleW = Math.max(2, Math.round(u * 1.7));
        const poleH = Math.round(u * 4.8);
        const poleX = Math.round(sx - poleW - u * 0.2);
        barW = Math.round(u * 5.2);
        barLeft = Math.round(sx - barW / 2);
        topMostY = yBase - poleH - Math.round(u * 1.2);

        ctx.fillStyle = 'rgba(8, 12, 18, 0.42)';
        ctx.fillRect(barLeft, yBase - 1, barW, Math.max(2, Math.round(u * 0.8)));

        // Carved crimson-painted war totem pole
        ctx.fillStyle = '#1c0d0c';
        ctx.fillRect(poleX - 1, yBase - poleH - 1, poleW + 2, poleH + 2);
        ctx.fillStyle = '#7c2d12';
        ctx.fillRect(poleX, yBase - poleH, poleW, poleH);
        // Bright red tribal war bands
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(poleX, yBase - Math.round(poleH * 0.82), poleW, Math.max(1, px));
        ctx.fillRect(poleX, yBase - Math.round(poleH * 0.45), poleW, Math.max(1, px));
        // Kingdom color stripe & ivory skull with horns at top
        ctx.fillStyle = kColor;
        ctx.fillRect(poleX - px, yBase - Math.round(poleH * 0.7), poleW + px * 2, Math.max(1, px));
        ctx.fillStyle = '#f5ecd7';
        ctx.fillRect(poleX, yBase - poleH - px, poleW, Math.max(1, px));
        ctx.fillRect(poleX - px, yBase - poleH - px * 2, Math.max(1, px), Math.max(1, px));
        ctx.fillRect(poleX + poleW, yBase - poleH - px * 2, Math.max(1, px), Math.max(1, px));

        // Animated pixel campfire right beside the totem!
        const fireX = Math.round(sx + u * 0.7);
        ctx.fillStyle = '#4a2c16';
        ctx.fillRect(fireX - px, yBase - px, px * 3, Math.max(1, px));
        const flick = (fireFlicker + h.id) & 3;
        ctx.fillStyle = '#ea580c';
        ctx.fillRect(fireX - Math.floor(px * 0.5), yBase - px * 2 - (flick & 1), px * 2, px * 2);
        ctx.fillStyle = flick === 0 ? '#ffffff' : '#fde047';
        ctx.fillRect(fireX, yBase - px * 2 - ((flick + 1) & 1), Math.max(1, px), Math.max(1, px));
      } else if (kind === 'barracks') {
        // Orc Spiked War Barracks (Cuartel de Guerra)
        const bw = Math.round(u * 7.2);
        const bh = Math.round(u * 3.6);
        const rh = Math.round(u * 2.2);
        const x0 = Math.round(sx - bw / 2);
        barW = bw + 2;
        barLeft = x0 - 1;
        topMostY = yBase - bh - rh - Math.round(u * 1.4);

        ctx.fillStyle = 'rgba(8, 12, 18, 0.46)';
        ctx.fillRect(x0 - 1, yBase - 1, bw + 2, Math.max(2, Math.round(u)));

        // Heavy dark timber walls + spiked iron trim
        ctx.fillStyle = '#0c111a';
        ctx.fillRect(x0 - 1, yBase - bh - rh - 1, bw + 2, bh + rh + 2);
        ctx.fillStyle = '#4e331f';
        ctx.fillRect(x0, yBase - bh, bw, bh);
        ctx.fillStyle = '#2f1f13';
        ctx.fillRect(x0 - 1, yBase - bh - rh, bw + 2, rh);
        // Crimson & Kingdom war-paint roof bands
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(x0, yBase - bh - Math.round(rh * 0.72), bw, Math.max(1, Math.round(u * 0.7)));
        ctx.fillStyle = kColor;
        ctx.fillRect(x0 + px, yBase - bh - Math.round(rh * 0.35), bw - px * 2, Math.max(1, Math.round(u * 0.6)));
        // Bone horns on roof corners
        ctx.fillStyle = '#efe5cf';
        const spike = Math.max(2, Math.round(u * 1.1));
        ctx.fillRect(x0 - 1, yBase - bh - rh - spike, Math.max(1, px), spike);
        ctx.fillRect(x0 + bw - Math.max(1, px) + 1, yBase - bh - rh - spike, Math.max(1, px), spike);
        // Crossed iron blades emblem + blazing doorway
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(sx - px, yBase - bh - Math.floor(rh * 0.5), px * 2, Math.max(1, px));
        ctx.fillStyle = '#ff6a1a';
        ctx.fillRect(sx - px, yBase - Math.round(bh * 0.6), px * 2, Math.round(bh * 0.6));
      } else if (kind === 'forge') {
        // Dwarf Mine / Forge (heavy grey-stone vault, glowing molten furnace, chimney!)
        const fw = Math.round(u * 6.6);
        const fh = Math.round(u * 3.8);
        const x0 = Math.round(sx - fw / 2);
        barW = fw + 2;
        barLeft = x0 - 1;
        topMostY = yBase - fh - Math.round(u * 2.2);

        ctx.fillStyle = 'rgba(8, 12, 18, 0.48)';
        ctx.fillRect(x0 - 1, yBase - 1, fw + 2, Math.max(2, Math.round(u)));

        // Tall stone smelter chimney
        const chW = Math.max(2, Math.round(u * 1.7));
        const chX = x0 + fw - chW - Math.round(u * 0.4);
        ctx.fillStyle = '#0c111a';
        ctx.fillRect(chX - 1, topMostY - 1, chW + 2, fh + Math.round(u * 2.2));
        ctx.fillStyle = '#475569';
        ctx.fillRect(chX, topMostY, chW, fh + Math.round(u * 2.0));
        ctx.fillStyle = '#d97706';
        ctx.fillRect(chX, topMostY, chW, Math.max(1, px));

        // Cut-stone forge hall body + bronze roof trim
        ctx.fillStyle = '#0c111a';
        ctx.fillRect(x0 - 1, yBase - fh - 1, fw + 2, fh + 2);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(x0, yBase - fh, fw, fh);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(x0, yBase - fh, fw, Math.max(1, px));
        // Bronze cornice + kingdom stripe
        ctx.fillStyle = '#d97706';
        ctx.fillRect(x0 - 1, yBase - fh - Math.max(1, px), fw + 2, Math.max(1, px));
        ctx.fillStyle = kColor;
        ctx.fillRect(x0, yBase - Math.round(fh * 0.8), fw, Math.max(1, Math.floor(px * 0.8)));

        // Glowing pulsing molten furnace mouth!
        const mW = Math.max(2, Math.round(u * 2.2));
        const mH = Math.max(2, Math.round(u * 2.0));
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(x0 + Math.round(u * 0.9), yBase - mH, mW, mH);
        const glowPulse = (fireFlicker + h.id) & 1;
        ctx.fillStyle = glowPulse ? '#ff7b1a' : '#f97316';
        ctx.fillRect(x0 + Math.round(u * 1.1), yBase - Math.round(mH * 0.8), Math.max(1, mW - px), Math.round(mH * 0.8));
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(x0 + Math.round(u * 1.3), yBase - Math.round(mH * 0.55), Math.max(1, Math.floor(mW * 0.45)), Math.max(1, Math.floor(mH * 0.45)));
      } else if (kind === 'statue') {
        // Dwarf Monumental Bronze & Stone Statue!
        const baseW = Math.round(u * 5.2);
        const pedH = Math.round(u * 2.1);
        const figH = Math.round(u * 4.4);
        const x0 = Math.round(sx - baseW / 2);
        barW = baseW + 2;
        barLeft = x0 - 1;
        topMostY = yBase - pedH - figH - Math.round(u * 0.8);

        ctx.fillStyle = 'rgba(8, 12, 18, 0.48)';
        ctx.fillRect(x0 - 1, yBase - 1, baseW + 2, Math.max(2, Math.round(u)));

        // Carved granite stepped pedestal
        ctx.fillStyle = '#0c111a';
        ctx.fillRect(x0 - 1, yBase - pedH - 1, baseW + 2, pedH + 2);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(x0, yBase - pedH, baseW, pedH);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(x0, yBase - pedH, baseW, Math.max(1, Math.floor(px * 0.7)));
        // Kingdom color rune band on pedestal
        ctx.fillStyle = kColor;
        ctx.fillRect(x0 + px, yBase - Math.round(pedH * 0.55), Math.max(2, baseW - px * 2), Math.max(1, Math.floor(px * 0.7)));

        // Sculpted golden-bronze Dwarf King figure
        const figW = Math.max(3, Math.round(u * 2.8));
        const figX = Math.round(sx - figW / 2);
        const figTop = yBase - pedH - figH;
        ctx.fillStyle = '#1c140a';
        ctx.fillRect(figX - 1, figTop - 1, figW + 2, figH + 2);
        ctx.fillStyle = '#b45309';
        ctx.fillRect(figX, figTop, figW, figH);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(figX + Math.floor(figW * 0.15), figTop + Math.floor(figH * 0.1), Math.max(1, Math.floor(figW * 0.7)), Math.floor(figH * 0.55));
        // Golden horned crown + gleaming hammer silhouette
        ctx.fillStyle = '#fde047';
        ctx.fillRect(figX, figTop - Math.max(1, Math.floor(px * 0.7)), figW, Math.max(1, Math.floor(px * 0.8)));
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(figX + figW, figTop + Math.floor(figH * 0.2), Math.max(1, px), Math.round(figH * 0.7));
        ctx.fillRect(figX + figW - Math.floor(px * 0.5), figTop + Math.floor(figH * 0.12), Math.max(2, px * 2), Math.max(1, px));
      } else {
        // ---- RESIDENTIAL HOUSES (EVOLVING LEVELS 1 -> 2 -> 3) & STARTER TOWN HALLS ----
        const tier = kind === 'hall' ? 2 : h.level;
        const sizeScale = tier === 3 ? 1.32 : tier === 2 ? 1.08 : 0.88;
        const w = Math.round(u * 4.8 * sizeScale);
        const bodyH = Math.round(u * (tier === 3 ? 3.8 : tier === 2 ? 3.0 : 2.3));
        const roofH = Math.round(u * (tier === 3 ? 2.4 : tier === 2 ? 2.0 : 1.6));
        const x0 = Math.round(sx - w / 2);
        barW = w + 2;
        barLeft = x0 - 1;
        topMostY = yBase - bodyH - roofH - (kind === 'hall' ? Math.round(u * 2.6) : Math.round(u * 0.8));

        // Ground shadow
        ctx.fillStyle = 'rgba(8, 12, 18, 0.42)';
        ctx.fillRect(x0 - 1, yBase - 1, w + 2, Math.max(2, Math.round(u * 0.9)));

        if (h.race === 'human') {
          if (tier === 1) {
            // Level 1 Choza: Cozy rustic wood & thatch hut
            ctx.fillStyle = '#a87844';
            ctx.fillRect(x0, yBase - bodyH, w, bodyH);
            ctx.fillStyle = '#0c111a';
            ctx.fillRect(x0 - 1, yBase - bodyH - roofH - 1, w + 2, roofH + 1);
            ctx.fillStyle = '#d4a348';
            ctx.fillRect(x0 - 1, yBase - bodyH - roofH, w + 2, roofH);
            ctx.fillStyle = kColor;
            ctx.fillRect(x0, yBase - bodyH - Math.max(1, Math.round(u * 0.65)), w, Math.max(1, Math.round(u * 0.65)));
            ctx.fillStyle = '#472c16';
            ctx.fillRect(sx - Math.round(u * 0.45), yBase - Math.round(bodyH * 0.6), Math.max(1, Math.round(u * 0.9)), Math.round(bodyH * 0.6));
          } else {
            // Level 2 Casa / Level 3 Mansión: Stone foundation, timber walls, pitched kingdom roof, chimney & warm windows!
            ctx.fillStyle = '#7e8999';
            ctx.fillRect(x0, yBase - Math.round(bodyH * 0.44), w, Math.round(bodyH * 0.44));
            ctx.fillStyle = tier === 3 ? '#e2d2b5' : '#c4925a';
            ctx.fillRect(x0, yBase - bodyH, w, Math.round(bodyH * 0.62));
            // Timber cross-beam on Level 3 Mansion
            if (tier === 3) {
              ctx.fillStyle = '#6b4728';
              ctx.fillRect(x0, yBase - Math.round(bodyH * 0.56), w, Math.max(1, Math.floor(px * 0.7)));
              // Stone chimney
              ctx.fillStyle = '#64748b';
              ctx.fillRect(x0 + w - Math.max(2, px * 2), yBase - bodyH - roofH - Math.max(2, px), Math.max(2, px), Math.max(2, px * 2));
            }
            // Pitched roof in kingdom color
            ctx.fillStyle = '#0c111a';
            ctx.fillRect(x0 - 1, yBase - bodyH - roofH - 1, w + 2, roofH + 1);
            ctx.fillStyle = kColor;
            ctx.fillRect(x0 - 1, yBase - bodyH - roofH, w + 2, roofH);
            if (tier === 3) {
              ctx.fillRect(x0 + px, yBase - bodyH - roofH - px, Math.max(2, w - px * 2), px);
            }
            ctx.fillStyle = 'rgba(255,255,255,0.25)';
            ctx.fillRect(x0, yBase - bodyH - roofH, w, Math.max(1, Math.round(u * 0.55)));
            // Warm glowing windows (double windows on Mansion!)
            ctx.fillStyle = '#ffe066';
            if (tier === 3) {
              const winS = Math.max(1, Math.round(u * 1.0));
              ctx.fillRect(x0 + px, yBase - Math.round(bodyH * 0.82), winS, winS);
              ctx.fillRect(x0 + w - px - winS, yBase - Math.round(bodyH * 0.82), winS, winS);
              ctx.fillStyle = '#4a2e16';
              ctx.fillRect(sx - Math.floor(winS * 0.6), yBase - Math.round(bodyH * 0.48), Math.max(2, Math.round(u * 1.2)), Math.round(bodyH * 0.48));
            } else {
              ctx.fillRect(sx - Math.round(u * 0.55), yBase - Math.round(bodyH * 0.72), Math.max(1, Math.round(u * 1.1)), Math.max(1, Math.round(u * 1.05)));
            }
          }
        } else if (h.race === 'orc') {
          // Orc: Level 1 Hide Hut -> Level 2 Tusk Lodge -> Level 3 Spiked Stronghold!
          ctx.fillStyle = tier === 1 ? '#6e4c2e' : '#523620';
          ctx.fillRect(x0, yBase - bodyH, w, bodyH);
          ctx.fillStyle = tier === 3 ? '#2c1c12' : '#3d2a1b';
          ctx.fillRect(x0 - 1, yBase - bodyH - roofH, w + 2, roofH);
          // Kingdom war stripe + crimson accent on tier 3
          ctx.fillStyle = kColor;
          ctx.fillRect(x0, yBase - bodyH - Math.round(roofH * 0.65), w, Math.max(1, Math.round(u * 0.85)));
          if (tier === 3) {
            ctx.fillStyle = '#dc2626';
            ctx.fillRect(x0 + px, yBase - bodyH - roofH, Math.max(2, w - px * 2), Math.max(1, px));
          }
          // Bone tusks (bigger & doubled on tier 2/3)
          ctx.fillStyle = '#efe5cf';
          const tusk = Math.max(1, Math.round(u * (tier === 3 ? 1.1 : 0.8)));
          ctx.fillRect(x0 - 1, yBase - bodyH - roofH - tusk, tusk, tusk);
          ctx.fillRect(x0 + w - tusk + 1, yBase - bodyH - roofH - tusk, tusk, tusk);
          // Glowing orange hearth doorway
          ctx.fillStyle = '#ff7b24';
          ctx.fillRect(sx - Math.round(u * 0.55), yBase - Math.round(bodyH * 0.58), Math.max(1, Math.round(u * 1.1)), Math.max(1, Math.round(bodyH * 0.58)));
        } else if (h.race === 'elf') {
          // Elf: Forest-integrated Treehouses! Level 1 Leaf Pod -> Level 2 Golden Treehouse -> Level 3 Enchanted Spire Palace!
          ctx.fillStyle = '#5c4028';
          // Living tree trunk support roots
          ctx.fillRect(sx - Math.max(1, Math.round(u * 0.8)), yBase - Math.round(bodyH * 0.4), Math.max(2, Math.round(u * 1.6)), Math.round(bodyH * 0.45));
          // Golden-ivory timber pavilion
          ctx.fillStyle = tier === 3 ? '#f0dfa8' : '#d9c58e';
          ctx.fillRect(x0, yBase - bodyH, w, Math.round(bodyH * 0.82));
          // Lush emerald leafy canopy roof
          ctx.fillStyle = '#1f7a3f';
          ctx.fillRect(x0 - 1, yBase - bodyH - roofH, w + 2, roofH);
          ctx.fillStyle = '#34d399';
          ctx.fillRect(x0, yBase - bodyH - roofH, w, Math.max(1, Math.round(u * 0.6)));
          // Kingdom ribbon + golden spire on Level 3
          ctx.fillStyle = kColor;
          ctx.fillRect(x0 + 1, yBase - bodyH - roofH - Math.max(1, Math.round(u * 0.55)), Math.max(2, w - 2), Math.max(1, Math.round(u * 0.85)));
          if (tier === 3) {
            ctx.fillStyle = '#fde047';
            ctx.fillRect(sx - Math.max(1, Math.floor(px * 0.5)), yBase - bodyH - roofH - Math.round(u * 1.8), Math.max(1, px), Math.round(u * 1.3));
          }
          // Luminous mint elf lantern windows
          ctx.fillStyle = '#a7f3d0';
          if (tier === 3) {
            ctx.fillRect(x0 + px, yBase - Math.round(bodyH * 0.72), Math.max(1, px), Math.max(1, px));
            ctx.fillRect(x0 + w - px * 2, yBase - Math.round(bodyH * 0.72), Math.max(1, px), Math.max(1, px));
          } else {
            ctx.fillRect(sx - Math.round(u * 0.5), yBase - Math.round(bodyH * 0.7), Math.max(1, Math.round(u * 1.05)), Math.max(1, Math.round(u * 1.05)));
          }
        } else {
          // Dwarf: Fire-resistant Cut-Stone & Bronze Architecture! Level 1 Stone Cottage -> Level 2 Bronze Hall -> Level 3 Stone Citadel!
          ctx.fillStyle = '#0c111a';
          ctx.fillRect(x0 - 1, yBase - bodyH - roofH - 1, w + 2, bodyH + roofH + 2);
          // Heavy cut granite masonry walls
          ctx.fillStyle = tier === 3 ? '#64748b' : '#738091';
          ctx.fillRect(x0, yBase - bodyH, w, bodyH);
          // Vertical stone pilaster highlight
          ctx.fillStyle = '#94a3b8';
          ctx.fillRect(x0, yBase - bodyH, Math.max(1, px), bodyH);
          ctx.fillRect(x0 + w - Math.max(1, px), yBase - bodyH, Math.max(1, px), bodyH);
          // Flat/stepped slate & bronze roof
          ctx.fillStyle = '#334155';
          ctx.fillRect(x0 - 1, yBase - bodyH - roofH, w + 2, roofH);
          // Gleaming bronze trim + kingdom banner stripe
          ctx.fillStyle = '#d97706';
          ctx.fillRect(x0 - 1, yBase - bodyH - Math.max(1, Math.round(u * 0.6)), w + 2, Math.max(1, Math.round(u * 0.6)));
          ctx.fillStyle = kColor;
          ctx.fillRect(x0, yBase - bodyH - roofH, w, Math.max(1, Math.round(u * 0.75)));
          if (tier === 3) {
            // Bronze dome crest on Dwarf Citadel Manor
            ctx.fillStyle = '#f59e0b';
            ctx.fillRect(sx - Math.round(w * 0.25), yBase - bodyH - roofH - Math.max(1, px), Math.max(2, Math.round(w * 0.5)), Math.max(1, px));
          }
          // Warm amber forge-lit windows & iron gate
          ctx.fillStyle = '#fbbf24';
          if (tier === 3) {
            ctx.fillRect(x0 + px, yBase - Math.round(bodyH * 0.72), Math.max(1, px), Math.max(1, px));
            ctx.fillRect(x0 + w - px * 2, yBase - Math.round(bodyH * 0.72), Math.max(1, px), Math.max(1, px));
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(sx - Math.floor(px * 0.6), yBase - Math.round(bodyH * 0.5), Math.max(2, Math.round(px * 1.2)), Math.round(bodyH * 0.5));
          } else {
            ctx.fillRect(sx - Math.round(u * 0.5), yBase - Math.round(bodyH * 0.65), Math.max(1, Math.round(u)), Math.max(1, Math.round(u)));
          }
        }

        // Starter Town Hall flag pole
        if (kind === 'hall') {
          const poleX = x0 + w;
          const poleTop = yBase - bodyH - roofH - Math.round(u * 2.6);
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(poleX, poleTop, Math.max(1, Math.round(u * 0.4)), Math.round(u * 3));
          ctx.fillStyle = kColor;
          ctx.fillRect(poleX + 1, poleTop, Math.max(2, Math.round(u * 1.8)), Math.max(2, Math.round(u * 1.2)));
        }
      }

      // Tiny HP bar if damaged
      if (h.hp < h.maxHp) {
        const ratio = Math.max(0, h.hp / h.maxHp);
        ctx.fillStyle = '#090d14';
        ctx.fillRect(barLeft, topMostY - 5, barW, 3);
        ctx.fillStyle = ratio > 0.45 ? '#22c55e' : '#ef4444';
        ctx.fillRect(barLeft + 1, topMostY - 4, Math.round((barW - 2) * ratio), 1.5);
      }
    }
  }

  private drawUnits(ctx: CanvasRenderingContext2D, originX: number, originY: number): void {
    const z = this.camera.zoom;
    const kingdomColors = new Map<number, string>();
    for (let i = 0; i < this.world.kingdoms.length; i++) {
      kingdomColors.set(this.world.kingdoms[i].id, this.world.kingdoms[i].color);
    }

    // Crisp pixel unit scale so each character is an unmistakable 3x4 pixel sprite
    const px = Math.max(1, Math.round(z * 0.34));
    const units = this.world.entities;

    for (let i = 0; i < units.length; i++) {
      const u: WorldEntity = units[i];
      const sx = Math.round(originX + u.x * z);
      const sy = Math.round(originY + u.y * z);

      if (sx < -20 || sx > this.viewW + 20 || sy < -20 || sy > this.viewH + 20) continue;

      const kColor = kingdomColors.get(u.kingdomId) ?? '#e2e8f0';
      const stepOsc = Math.sin(u.walkPhase);
      const bob = Math.abs(stepOsc) > 0.55 ? -Math.max(1, Math.round(px * 0.45)) : 0;

      // 3x4 pixel sprite anchored at bottom center (Dwarves are stockier & slightly shorter!)
      const isDwarf = u.race === 'dwarf';
      const bodyW = isDwarf ? px * 3 + Math.max(1, Math.floor(px * 0.5)) : px * 3;
      const left = sx - Math.floor(bodyW / 2);
      const top = sy - (isDwarf ? Math.round(px * 3.5) : px * 4) + bob;

      // Inspected highlight ring
      if (this.inspectedTarget?.kind === 'unit' && this.inspectedTarget.id === u.id) {
        ctx.strokeStyle = '#f8d264';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(left - 2, top - 2, bodyW + 4, px * 4 + 4);
      }

      // Ground shadow
      ctx.fillStyle = 'rgba(6, 10, 16, 0.45)';
      ctx.fillRect(left, sy - Math.max(1, Math.floor(px * 0.4)), bodyW, Math.max(1, Math.floor(px * 0.7)));

      if (u.hitFlash > 0.2) {
        // White combat hit flash
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(left, top, bodyW, px * 4);
        continue;
      }

      // Row 0: Head
      const skinColor =
        u.race === 'orc' ? '#7cb342' : u.race === 'elf' ? '#fde4c8' : '#f2c59b';
      ctx.fillStyle = skinColor;
      ctx.fillRect(left + px, top, px, px);

      // Race & Role Headgear / Hair
      if (isDwarf) {
        // Bronze/iron helmet crest for all Dwarves (horned steel for soldiers)
        ctx.fillStyle = u.role === 'soldier' ? '#cbd5e1' : '#94a3b8';
        ctx.fillRect(left + Math.floor(px * 0.7), top - Math.max(1, Math.floor(px * 0.45)), Math.round(px * 1.6), Math.max(1, Math.floor(px * 0.6)));
        if (u.role === 'soldier') {
          ctx.fillStyle = '#f59e0b';
          ctx.fillRect(left + px, top - Math.max(1, Math.floor(px * 0.55)), px, Math.max(1, Math.floor(px * 0.4)));
        }
      } else if (u.role === 'soldier') {
        ctx.fillStyle = u.race === 'elf' ? '#34d399' : '#dce6f2';
        ctx.fillRect(left + px, top - Math.max(1, Math.floor(px * 0.4)), px, Math.max(1, Math.floor(px * 0.55)));
      } else if (u.race === 'elf') {
        ctx.fillStyle = '#f7d86c';
        ctx.fillRect(left + px, top, px, Math.max(1, Math.floor(px * 0.45)));
      }

      // Rows 1 & 2: Torso & Tunic (in Kingdom color)
      ctx.fillStyle = kColor;
      ctx.fillRect(left, top + px, bodyW, Math.round(px * (isDwarf ? 1.7 : 2)));
      // Subtle center highlight pixel on chest
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(left + px, top + px, px, px);

      // Signature thick Dwarf beard cascading over chest!
      if (isDwarf) {
        ctx.fillStyle = (u.id & 1) === 0 ? '#d97706' : '#b45309';
        ctx.fillRect(left + Math.floor(px * 0.6), top + Math.round(px * 0.75), Math.round(px * 1.8), Math.round(px * 1.15));
      }

      // Soldier Weapons: Elf Bow vs Dwarf Battleaxe vs Human/Orc Sword
      if (u.role === 'soldier') {
        const wepX = u.facing > 0 ? left + bodyW : left - px;
        if (u.race === 'elf') {
          // Curved wooden archer bow!
          ctx.fillStyle = '#d97706';
          ctx.fillRect(wepX, top + Math.floor(px * 0.5), Math.max(1, Math.floor(px * 0.7)), Math.round(px * 2.1));
          ctx.fillStyle = '#fde047';
          ctx.fillRect(wepX + (u.facing > 0 ? -Math.floor(px * 0.3) : Math.floor(px * 0.5)), top + px, Math.max(1, Math.floor(px * 0.5)), Math.max(1, Math.floor(px * 0.6)));
        } else if (isDwarf) {
          // Heavy bronze/iron battleaxe!
          ctx.fillStyle = '#78350f';
          ctx.fillRect(wepX, top + px, Math.max(1, Math.floor(px * 0.6)), Math.round(px * 1.8));
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(wepX - Math.floor(px * 0.25), top + Math.floor(px * 0.5), Math.max(2, Math.round(px * 1.1)), Math.max(1, Math.round(px * 0.9)));
        } else {
          // Silver sword
          ctx.fillStyle = '#e8f1fa';
          ctx.fillRect(wepX, top + px, px, px + Math.max(1, Math.floor(px * 0.5)));
        }
      }

      // Row 3: Animated walking legs (alternating pixel feet)
      const legY = top + (isDwarf ? Math.round(px * 2.65) : px * 3);
      ctx.fillStyle = '#1b222e';
      if (stepOsc > 0.25) {
        ctx.fillRect(left, legY, px, px);
        ctx.fillRect(left + bodyW - px, legY - Math.max(1, Math.floor(px * 0.35)), px, px);
      } else if (stepOsc < -0.25) {
        ctx.fillRect(left, legY - Math.max(1, Math.floor(px * 0.35)), px, px);
        ctx.fillRect(left + bodyW - px, legY, px, px);
      } else {
        ctx.fillRect(left, legY, px, px);
        ctx.fillRect(left + bodyW - px, legY, px, px);
      }
    }
  }

  private updateClouds(dt: number): void {
    const w = this.world.width;
    const h = this.world.height;
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      c.x += c.speed * dt;
      if (c.x > w + 26) {
        c.x = -26;
        c.y = 6 + Math.random() * Math.max(16, h - 18);
      }
    }
  }

  private drawClouds(ctx: CanvasRenderingContext2D, originX: number, originY: number): void {
    const z = this.camera.zoom;
    const mapW = Math.round(this.world.width * z);
    const mapH = Math.round(this.world.height * z);

    ctx.save();
    // Clip clouds cleanly to the map rectangle
    ctx.beginPath();
    ctx.rect(originX, originY, mapW, mapH);
    ctx.clip();

    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      // Subtle cast shadow offset down-right
      ctx.fillStyle = 'rgba(8, 16, 28, 0.14)';
      for (let j = 0; j < c.puffs.length; j++) {
        const p = c.puffs[j];
        const sx = Math.round(originX + (c.x + p.dx + 2.5) * z);
        const sy = Math.round(originY + (c.y + p.dy + 3.2) * z);
        ctx.fillRect(sx, sy, Math.round(p.w * z), Math.round(p.h * z));
      }

      // Soft semi-transparent crisp white pixel cloud
      ctx.fillStyle = 'rgba(244, 250, 255, 0.36)';
      for (let j = 0; j < c.puffs.length; j++) {
        const p = c.puffs[j];
        const sx = Math.round(originX + (c.x + p.dx) * z);
        const sy = Math.round(originY + (c.y + p.dy) * z);
        ctx.fillRect(sx, sy, Math.round(p.w * z), Math.round(p.h * z));
      }

      // Bright top highlight strip
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      const topPuff = c.puffs[1] ?? c.puffs[0];
      ctx.fillRect(
        Math.round(originX + (c.x + topPuff.dx) * z),
        Math.round(originY + (c.y + topPuff.dy) * z),
        Math.round(topPuff.w * z),
        Math.max(1, Math.round(z))
      );
    }

    ctx.restore();
  }

  private drawKingdomLabels(ctx: CanvasRenderingContext2D, originX: number, originY: number): void {
    const z = this.camera.zoom;
    ctx.save();
    ctx.font = '700 11px Silkscreen, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < this.world.kingdoms.length; i++) {
      const k: Kingdom = this.world.kingdoms[i];
      const sx = Math.round(originX + (k.centerX + 0.5) * z);
      const sy = Math.round(originY + (k.centerY - 3.5) * z);

      if (sx < -120 || sx > this.viewW + 120 || sy < -40 || sy > this.viewH + 40) continue;

      const atWar = k.enemies.length > 0;
      const label = `${k.name} · ${k.population}`;
      const metrics = ctx.measureText(label);
      const boxW = Math.ceil(metrics.width) + (atWar ? 24 : 14);
      const boxH = 19;
      const bx = Math.round(sx - boxW / 2);
      const by = Math.round(sy - boxH / 2);

      const isInspected =
        this.inspectedTarget?.kind === 'kingdom' && this.inspectedTarget.id === k.id;

      ctx.fillStyle = 'rgba(12, 17, 26, 0.88)';
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeStyle = isInspected ? '#f8d264' : k.color;
      ctx.lineWidth = isInspected ? 2 : 1.5;
      ctx.strokeRect(bx + 0.5, by + 0.5, boxW - 1, boxH - 1);

      // Color swatch pip on left
      ctx.fillStyle = k.color;
      ctx.fillRect(bx + 3, by + 4, 4, boxH - 8);

      ctx.fillStyle = '#f1f5f9';
      ctx.fillText(label, sx + (atWar ? -2 : 2), sy + 0.5);

      // Tiny crimson war indicator square on right
      if (atWar) {
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(bx + boxW - 11, by + 5, 7, 9);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(bx + boxW - 8, by + 6, 1.5, 6);
        ctx.fillRect(bx + boxW - 10, by + 9, 5, 1.5);
      }
    }

    ctx.restore();
  }

  private drawGroundCreatures(
    ctx: CanvasRenderingContext2D,
    originX: number,
    originY: number
  ): void {
    const z = this.camera.zoom;
    const px = Math.max(1, Math.round(z * 0.34));
    const creatures = this.world.creatures;

    for (let i = 0; i < creatures.length; i++) {
      const c: Creature = creatures[i];
      if (c.kind === 'dragon') continue;

      const sx = Math.round(originX + c.x * z);
      const sy = Math.round(originY + c.y * z);
      if (sx < -24 || sx > this.viewW + 24 || sy < -24 || sy > this.viewH + 24) continue;

      const stepOsc = Math.sin(c.animPhase);
      const bob = Math.abs(stepOsc) > 0.55 ? -Math.max(1, Math.round(px * 0.4)) : 0;

      if (c.kind === 'zombie') {
        const left = sx - Math.floor((px * 3) / 2);
        const top = sy - px * 4 + bob;

        // Shadow
        ctx.fillStyle = 'rgba(6, 12, 10, 0.45)';
        ctx.fillRect(left, sy - Math.max(1, Math.floor(px * 0.4)), px * 3, Math.max(1, Math.floor(px * 0.7)));

        if (c.hitFlash > 0.2) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(left, top, px * 3, px * 4);
          continue;
        }

        // Greenish rotting head + dark hollow eye
        ctx.fillStyle = '#7cb342';
        ctx.fillRect(left + px, top, px, px);
        ctx.fillStyle = '#1b2e0e';
        ctx.fillRect(left + px + (c.facing > 0 ? Math.floor(px * 0.5) : 0), top + Math.floor(px * 0.35), Math.max(1, Math.floor(px * 0.5)), Math.max(1, Math.floor(px * 0.45)));

        // Tattered dark slate/olive torso
        ctx.fillStyle = '#3a4a3a';
        ctx.fillRect(left, top + px, px * 3, px * 2);
        ctx.fillStyle = '#558b2f';
        ctx.fillRect(left + px, top + px, px, px);

        // Outstretched shambling zombie arm
        ctx.fillStyle = '#8bc34a';
        const armX = c.facing > 0 ? left + px * 3 : left - px;
        ctx.fillRect(armX, top + px, px, Math.max(1, Math.floor(px * 0.9)));

        // Lumbering legs
        ctx.fillStyle = '#243022';
        if (stepOsc > 0.25) {
          ctx.fillRect(left, top + px * 3, px, px);
          ctx.fillRect(left + px * 2, top + px * 3 - Math.max(1, Math.floor(px * 0.35)), px, px);
        } else {
          ctx.fillRect(left, top + px * 3 - Math.max(1, Math.floor(px * 0.35)), px, px);
          ctx.fillRect(left + px * 2, top + px * 3, px, px);
        }
      } else if (c.kind === 'sheep') {
        const w = px * 4;
        const h = px * 3;
        const left = sx - Math.floor(w / 2);
        const top = sy - h + bob;

        // Shadow
        ctx.fillStyle = 'rgba(6, 12, 18, 0.38)';
        ctx.fillRect(left, sy - Math.max(1, Math.floor(px * 0.4)), w, Math.max(1, Math.floor(px * 0.7)));

        if (c.hitFlash > 0.2) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(left, top, w, h);
          continue;
        }

        // Fluffy white wool body
        ctx.fillStyle = '#dbe4ee';
        ctx.fillRect(left, top, w, px * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(left + Math.floor(px * 0.5), top - Math.max(1, Math.floor(px * 0.35)), w - px, px * 2);

        // Cute dark sheep head on facing side
        const headX = c.facing > 0 ? left + w - px : left - Math.floor(px * 0.4);
        ctx.fillStyle = '#262b34';
        ctx.fillRect(headX, top + Math.floor(px * 0.35), Math.max(2, Math.round(px * 1.3)), Math.max(2, Math.round(px * 1.2)));

        // Tiny trotting dark hooves
        ctx.fillStyle = '#1e242d';
        ctx.fillRect(left + Math.floor(px * 0.5), top + px * 2, Math.max(1, Math.floor(px * 0.85)), px);
        ctx.fillRect(left + w - Math.floor(px * 1.4), top + px * 2, Math.max(1, Math.floor(px * 0.85)), px);
      } else if (c.kind === 'wolf') {
        const w = px * 5;
        const h = px * 3;
        const left = sx - Math.floor(w / 2);
        const top = sy - h + bob;

        // Shadow
        ctx.fillStyle = 'rgba(6, 12, 18, 0.42)';
        ctx.fillRect(left, sy - Math.max(1, Math.floor(px * 0.4)), w, Math.max(1, Math.floor(px * 0.7)));

        if (c.hitFlash > 0.2) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(left, top, w, h);
          continue;
        }

        // Sleek grey wolf body
        ctx.fillStyle = '#64748b';
        ctx.fillRect(left + px, top + Math.floor(px * 0.5), px * 3, Math.max(2, Math.round(px * 1.5)));
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(left + px, top + Math.floor(px * 0.5), px * 3, Math.max(1, Math.floor(px * 0.7)));

        // Head, snout, pointed ear & amber eye
        const headX = c.facing > 0 ? left + px * 4 : left;
        const tailX = c.facing > 0 ? left : left + px * 4;
        ctx.fillStyle = '#475569';
        ctx.fillRect(headX, top, Math.max(2, Math.round(px * 1.35)), Math.max(2, Math.round(px * 1.45)));
        // Pointed ear
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(headX, top - Math.max(1, Math.floor(px * 0.5)), Math.max(1, Math.floor(px * 0.65)), Math.max(1, Math.floor(px * 0.6)));
        // Amber eye
        ctx.fillStyle = '#facc15';
        ctx.fillRect(headX + (c.facing > 0 ? Math.floor(px * 0.55) : 0), top + Math.floor(px * 0.35), Math.max(1, Math.floor(px * 0.45)), Math.max(1, Math.floor(px * 0.45)));
        // Bounding tail
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(tailX, top + (stepOsc > 0 ? 0 : Math.floor(px * 0.4)), px, Math.max(1, Math.floor(px * 0.85)));

        // Running legs
        ctx.fillStyle = '#334155';
        const legOff = stepOsc > 0 ? 1 : -1;
        ctx.fillRect(left + px + legOff, top + px * 2, Math.max(1, Math.floor(px * 0.85)), px);
        ctx.fillRect(left + px * 3 - legOff, top + px * 2, Math.max(1, Math.floor(px * 0.85)), px);
      }
    }
  }

  private drawFlyingDragons(
    ctx: CanvasRenderingContext2D,
    originX: number,
    originY: number
  ): void {
    const z = this.camera.zoom;
    const px = Math.max(2, Math.round(z * 0.42));
    const creatures = this.world.creatures;

    for (let i = 0; i < creatures.length; i++) {
      const d: Creature = creatures[i];
      if (d.kind !== 'dragon') continue;

      const sx = Math.round(originX + d.x * z);
      const sy = Math.round(originY + d.y * z);
      if (sx < -90 || sx > this.viewW + 90 || sy < -90 || sy > this.viewH + 90) continue;

      const dir = d.facing;
      const flap = Math.sin(d.animPhase); // -1..1 wing beat
      const hoverY = Math.round(Math.cos(d.animPhase) * px * 0.7);
      const altitudeOffset = Math.round(z * 3.1);
      const bodyY = sy - altitudeOffset + hoverY;

      // 1. Dark ground shadow directly underneath at ground level (sells flying altitude!)
      ctx.fillStyle = 'rgba(5, 9, 16, 0.38)';
      const shW = Math.round(px * (8 + Math.abs(flap) * 2.5));
      const shH = Math.max(3, Math.round(px * 2.2));
      ctx.fillRect(sx - Math.floor(shW / 2), sy - Math.floor(shH / 2), shW, shH);

      // 2. Active pixel fire-breath stream toward ground target!
      if (d.breathTimer > 0) {
        const mouthX = sx + dir * px * 5;
        const mouthY = bodyY;
        const btx = Math.round(originX + d.breathTargetX * z);
        const bty = Math.round(originY + d.breathTargetY * z);
        const steps = 10;
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          const bx = Math.round(mouthX + (btx - mouthX) * t);
          const by = Math.round(mouthY + (bty - mouthY) * t);
          const spread = Math.round(px * (1.2 + t * 2.4));
          ctx.fillStyle = s % 2 === 0 ? '#ff6a1a' : '#ff9f1c';
          ctx.fillRect(bx - Math.floor(spread / 2), by - Math.floor(spread / 2), spread, spread);
          const core = Math.max(2, Math.floor(spread * 0.5));
          ctx.fillStyle = '#fff085';
          ctx.fillRect(bx - Math.floor(core / 2), by - Math.floor(core / 2), core, core);
        }
      }

      // 3. Back wing (dark crimson) animated up/down
      const wingLift = Math.round(flap * px * 3.2);
      const wingW = px * 5;
      const wingH = px * 3;
      const backWingX = sx - Math.floor(wingW / 2) - dir * px;
      const backWingY = bodyY - px * 2 - wingLift;

      ctx.fillStyle = d.hitFlash > 0.2 ? '#ffffff' : '#7f1d1d';
      ctx.fillRect(backWingX, backWingY, wingW, wingH);
      ctx.fillStyle = d.hitFlash > 0.2 ? '#ffffff' : '#b91c1c';
      ctx.fillRect(backWingX + px, backWingY + (flap > 0 ? 0 : px), wingW - px, px * 2);

      // 4. Long spiked dragon tail trailing behind
      const tailDir = -dir;
      ctx.fillStyle = d.hitFlash > 0.2 ? '#ffffff' : '#991b1b';
      ctx.fillRect(sx + tailDir * px * 3, bodyY - Math.floor(px * 0.5), px * 3, px * 2);
      ctx.fillRect(sx + tailDir * px * 5, bodyY - px + Math.round(flap * px * 0.6), px * 2, px);
      // Golden tail spike
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(sx + tailDir * px * 6, bodyY - px + Math.round(flap * px * 0.6), px, px);

      // 5. Armored Crimson Body & Golden Belly Scales
      const bodyLeft = sx - px * 3;
      ctx.fillStyle = '#1a0a0a';
      ctx.fillRect(bodyLeft - 1, bodyY - px * 2 - 1, px * 6 + 2, px * 3 + 2);
      ctx.fillStyle = d.hitFlash > 0.2 ? '#ffffff' : '#dc2626';
      ctx.fillRect(bodyLeft, bodyY - px * 2, px * 6, px * 3);
      ctx.fillStyle = d.hitFlash > 0.2 ? '#ffffff' : '#f59e0b';
      ctx.fillRect(bodyLeft + px, bodyY, px * 4, px);

      // 6. Horned Dragon Head, Glowing Eye & Fiery Snout
      const headX = dir > 0 ? sx + px * 2 : sx - px * 5;
      const headY = bodyY - px * 3;
      ctx.fillStyle = '#1a0a0a';
      ctx.fillRect(headX - 1, headY - 1, px * 3 + 2, px * 2 + 2);
      ctx.fillStyle = d.hitFlash > 0.2 ? '#ffffff' : '#ef4444';
      ctx.fillRect(headX, headY, px * 3, px * 2);
      // Curved golden horns
      ctx.fillStyle = '#fde047';
      const hornX = dir > 0 ? headX : headX + px * 2;
      ctx.fillRect(hornX, headY - px, px, px);
      // Fierce glowing yellow eye
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(dir > 0 ? headX + px * 2 : headX, headY + Math.floor(px * 0.35), Math.max(2, Math.floor(px * 0.8)), Math.max(2, Math.floor(px * 0.7)));

      // 7. Front Wing (bright red + orange membrane edge) flapping dynamically!
      const frontWingY = bodyY - px - Math.round(wingLift * 1.15);
      ctx.fillStyle = '#1a0a0a';
      ctx.fillRect(sx - px * 2 - 1, frontWingY - 1, px * 5 + 2, px * 2 + 2);
      ctx.fillStyle = d.hitFlash > 0.2 ? '#ffffff' : '#ef4444';
      ctx.fillRect(sx - px * 2, frontWingY, px * 5, px * 2);
      ctx.fillStyle = d.hitFlash > 0.2 ? '#ffffff' : '#f97316';
      ctx.fillRect(sx - px, frontWingY + px, px * 3, Math.max(1, Math.floor(px * 0.8)));

      // 8. Boss Health Bar when wounded
      if (d.hp < d.maxHp) {
        const barW = px * 8;
        const ratio = Math.max(0, d.hp / d.maxHp);
        const bx = sx - Math.floor(barW / 2);
        const by = bodyY - px * 6;
        ctx.fillStyle = '#090d14';
        ctx.fillRect(bx - 1, by - 1, barW + 2, 5);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(bx, by, Math.round(barW * ratio), 3);
      }
    }
  }

  private drawQuakeCracks(
    ctx: CanvasRenderingContext2D,
    originX: number,
    originY: number
  ): void {
    const z = this.camera.zoom;
    for (let i = 0; i < this.quakeCracks.length; i++) {
      const qc = this.quakeCracks[i];
      const alpha = Math.max(0, 1 - qc.life / qc.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.9;
      ctx.lineCap = 'square';

      // Dark chasm crack outline
      ctx.strokeStyle = '#1c140e';
      ctx.lineWidth = Math.max(3, Math.round(z * 0.85));
      ctx.beginPath();
      for (let s = 0; s < qc.segments.length; s++) {
        const seg = qc.segments[s];
        ctx.moveTo(originX + seg.x0 * z, originY + seg.y0 * z);
        ctx.lineTo(originX + seg.x1 * z, originY + seg.y1 * z);
      }
      ctx.stroke();

      // Glowing amber tectonic stress core
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = Math.max(1.5, Math.round(z * 0.34));
      ctx.beginPath();
      for (let s = 0; s < qc.segments.length; s++) {
        const seg = qc.segments[s];
        ctx.moveTo(originX + seg.x0 * z, originY + seg.y0 * z);
        ctx.lineTo(originX + seg.x1 * z, originY + seg.y1 * z);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawTornadoes(
    ctx: CanvasRenderingContext2D,
    originX: number,
    originY: number
  ): void {
    const z = this.camera.zoom;
    const px = Math.max(2, Math.round(z * 0.45));

    for (let i = 0; i < this.tornadoes.length; i++) {
      const t = this.tornadoes[i];
      const sx = Math.round(originX + t.x * z);
      const sy = Math.round(originY + t.y * z);
      if (sx < -120 || sx > this.viewW + 120 || sy < -160 || sy > this.viewH + 120) continue;

      const fadeIn = Math.min(1, t.age / 0.7);
      const fadeOut = Math.min(1, (t.maxAge - t.age) / 1.4);
      const alpha = Math.max(0.1, Math.min(fadeIn, fadeOut));

      ctx.save();
      ctx.globalAlpha = alpha;

      // Ground swirling dust shadow
      const dustW = Math.round(t.radius * 2.1 * z);
      const dustH = Math.max(4, Math.round(t.radius * 0.9 * z));
      ctx.fillStyle = 'rgba(30, 36, 46, 0.46)';
      ctx.fillRect(sx - Math.floor(dustW / 2), sy - Math.floor(dustH / 2), dustW, dustH);

      // Stacked animated grey pixel vortex slices from ground tip up into storm cloud
      const layers = 11;
      const totalH = Math.round(z * (t.radius * 3.8));
      const sliceH = Math.max(2, Math.ceil(totalH / layers));

      for (let l = 0; l < layers; l++) {
        const frac = l / (layers - 1); // 0 = bottom tip, 1 = wide top storm collar
        const sway = Math.sin(t.spinPhase + frac * 5.2) * (px * (1.2 + frac * 1.8));
        const w = Math.max(px * 2, Math.round(z * (0.9 + frac * frac * (t.radius * 2.2))));
        const ly = sy - Math.round(frac * totalH) - sliceH;
        const lx = Math.round(sx + sway - w / 2);

        // Dark outer rim
        ctx.fillStyle = l < 3 ? '#334155' : l < 7 ? '#475569' : '#64748b';
        ctx.fillRect(lx, ly, w, sliceH);

        // Inner swirling highlight band shifting horizontally with spin phase
        const bandShift = Math.sin(t.spinPhase * 1.4 + l * 1.3) * (w * 0.2);
        const hiW = Math.max(2, Math.round(w * 0.52));
        ctx.fillStyle = l > 7 ? '#cbd5e1' : '#94a3b8';
        ctx.fillRect(Math.round(lx + (w - hiW) / 2 + bandShift), ly, hiW, Math.max(1, sliceH - 1));
      }

      // Orbiting flying pixel debris chunks spinning around the funnel
      for (let d = 0; d < 5; d++) {
        const ang = t.spinPhase * 1.35 + d * 1.25;
        const frac = 0.18 + (d / 5) * 0.65;
        const orbitR = z * (0.8 + frac * t.radius * 1.35);
        const dx = Math.round(sx + Math.cos(ang) * orbitR);
        const dy = Math.round(sy - frac * totalH + Math.sin(ang) * orbitR * 0.25);
        ctx.fillStyle = d % 2 === 0 ? '#1e293b' : '#cbd5e1';
        ctx.fillRect(dx, dy, Math.max(2, px), Math.max(2, px));
      }

      ctx.restore();
    }
  }

  private drawTsarBombs(
    ctx: CanvasRenderingContext2D,
    originX: number,
    originY: number
  ): void {
    const z = this.camera.zoom;
    const px = Math.max(2, Math.round(z * 0.52));

    for (let i = 0; i < this.tsarBombs.length; i++) {
      const b = this.tsarBombs[i];
      const prog = Math.min(1, b.elapsed / b.duration);

      // Growing ground-zero target shadow
      const tx = Math.round(originX + b.targetX * z);
      const ty = Math.round(originY + b.targetY * z);
      const shadowR = Math.max(4, Math.round((1.2 + prog * 4.5) * z));
      ctx.fillStyle = 'rgba(8, 12, 18, 0.55)';
      ctx.beginPath();
      ctx.ellipse(tx, ty, shadowR, shadowR * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();

      // Pixel-art fat Tsar Bomb casing with tail fins & yellow radiation band
      const bx = Math.round(originX + b.x * z);
      const by = Math.round(originY + b.y * z);

      // Tail fins
      ctx.fillStyle = '#475569';
      ctx.fillRect(bx - px * 2, by - px * 5, px * 4, px * 2);
      // Main dark steel warhead body
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(bx - px * 2 - 1, by - px * 3 - 1, px * 4 + 2, px * 5 + 2);
      ctx.fillStyle = '#334155';
      ctx.fillRect(bx - px * 2, by - px * 3, px * 4, px * 4);
      // Iconic yellow nuclear hazard band
      ctx.fillStyle = '#facc15';
      ctx.fillRect(bx - px * 2, by - px, px * 4, px);
      // Rounded nose cone
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(bx - px, by + px, px * 2, px);
    }
  }

  private drawMushroomClouds(
    ctx: CanvasRenderingContext2D,
    originX: number,
    originY: number
  ): void {
    const z = this.camera.zoom;

    for (let i = 0; i < this.mushroomClouds.length; i++) {
      const mc = this.mushroomClouds[i];
      const t = mc.life / mc.maxLife; // 0..1
      const sx = Math.round(originX + mc.x * z);
      const sy = Math.round(originY + mc.y * z);
      const u = Math.max(2, z * mc.scale);

      const riseEase = 1 - Math.pow(1 - Math.min(1, t * 1.85), 2.5);
      const alpha = t < 0.72 ? 1 : Math.max(0, (1 - t) / 0.28);
      const hotFactor = Math.max(0, 1 - t * 2.1); // glows orange-yellow early, cools to grey ash

      const stemH = Math.round(u * (3 + riseEase * 24));
      const stemW = Math.round(u * (3.2 + riseEase * 2.4));
      const capW = Math.round(u * (8 + riseEase * 17));
      const capH = Math.round(u * (5 + riseEase * 9.5));
      const capY = sy - stemH;

      ctx.save();
      ctx.globalAlpha = alpha;

      // 1. Base ground dust skirt
      const baseW = Math.round(u * (10 + riseEase * 14));
      const baseH = Math.max(3, Math.round(u * 2.4));
      ctx.fillStyle = hotFactor > 0.35 ? '#d97706' : '#52525b';
      ctx.fillRect(sx - Math.floor(baseW / 2), sy - Math.floor(baseH / 2), baseW, baseH);

      // 2. Towering pixel-art stem
      ctx.fillStyle = '#3f3f46';
      ctx.fillRect(sx - Math.floor(stemW / 2), capY, stemW, stemH);
      ctx.fillStyle = hotFactor > 0.25 ? '#f97316' : '#71717a';
      ctx.fillRect(
        sx - Math.floor(stemW * 0.32),
        capY,
        Math.max(2, Math.round(stemW * 0.64)),
        stemH
      );
      if (hotFactor > 0.35) {
        ctx.fillStyle = '#fde047';
        ctx.fillRect(
          sx - Math.floor(stemW * 0.16),
          capY + Math.round(stemH * 0.1),
          Math.max(2, Math.round(stemW * 0.32)),
          Math.round(stemH * 0.8)
        );
      }

      // 3. Crisp white Wilson condensation collar ring around mid-stem
      if (t > 0.08 && t < 0.78) {
        const ringW = Math.round(stemW * 2.25);
        const ringH = Math.max(2, Math.round(u * 1.2));
        const ringY = sy - Math.round(stemH * 0.56);
        ctx.fillStyle = 'rgba(241, 245, 249, 0.88)';
        ctx.fillRect(sx - Math.floor(ringW / 2), ringY, ringW, ringH);
      }

      // 4. Stepped pixel-art Mushroom Cap (outer dark billow -> mid ash/fire -> bright crown)
      const capLeft = sx - Math.floor(capW / 2);
      const capTop = capY - Math.floor(capH * 0.75);

      // Dark outer smoke silhouette
      ctx.fillStyle = hotFactor > 0.45 ? '#b45309' : '#3f3f46';
      ctx.fillRect(capLeft, capTop + Math.round(capH * 0.22), capW, Math.round(capH * 0.78));
      ctx.fillRect(
        capLeft + Math.round(capW * 0.12),
        capTop,
        Math.round(capW * 0.76),
        Math.round(capH * 0.35)
      );

      // Mid mushroom billow lobes
      ctx.fillStyle = hotFactor > 0.3 ? '#f97316' : '#71717a';
      ctx.fillRect(
        capLeft + Math.round(capW * 0.08),
        capTop + Math.round(capH * 0.2),
        Math.round(capW * 0.84),
        Math.round(capH * 0.56)
      );
      ctx.fillRect(
        capLeft + Math.round(capW * 0.2),
        capTop + Math.round(capH * 0.06),
        Math.round(capW * 0.6),
        Math.round(capH * 0.25)
      );

      // Bright glowing crown / top highlight
      ctx.fillStyle = hotFactor > 0.2 ? '#fef08a' : '#cbd5e1';
      ctx.fillRect(
        capLeft + Math.round(capW * 0.24),
        capTop + Math.round(capH * 0.12),
        Math.round(capW * 0.52),
        Math.round(capH * 0.24)
      );

      // Glowing incandescent cap underside
      if (hotFactor > 0.15) {
        ctx.fillStyle = '#ff7b1c';
        ctx.fillRect(
          capLeft + Math.round(capW * 0.18),
          capTop + Math.round(capH * 0.72),
          Math.round(capW * 0.64),
          Math.max(2, Math.round(capH * 0.22))
        );
      }

      ctx.restore();
    }
  }

  private drawBrushPreview(ctx: CanvasRenderingContext2D, originX: number, originY: number): void {
    const z = this.camera.zoom;
    const cx = this.hoverTileX;
    const cy = this.hoverTileY;
    const centerScreenX = originX + (cx + 0.5) * z;
    const centerScreenY = originY + (cy + 0.5) * z;

    if (this.activeTool === 'inspect') {
      // Crisp magnifying target box
      const r = Math.max(8, Math.round(z * 1.4));
      ctx.save();
      ctx.strokeStyle = '#090d14';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(centerScreenX, centerScreenY, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#a5b4fc';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(centerScreenX, centerScreenY, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (this.isClickStrikeTool(this.activeTool)) {
      const targetR =
        this.activeTool === 'tsar_bomb'
          ? (this.activeBrushSize === 'large'
              ? 35
              : this.activeBrushSize === 'medium'
              ? 28
              : this.activeBrushSize === 'small'
              ? 23
              : 18) * z
          : this.activeTool === 'meteor'
          ? (this.activeBrushSize === 'large'
              ? 11.8
              : this.activeBrushSize === 'medium'
              ? 8.5
              : this.activeBrushSize === 'small'
              ? 6.4
              : 4.8) * z
          : this.activeTool === 'volcano'
          ? (this.activeBrushSize === 'large'
              ? 7.5
              : this.activeBrushSize === 'pixel'
              ? 4.2
              : 5.6) * z
          : this.activeTool === 'tornado'
          ? (this.activeBrushSize === 'large'
              ? 4.2
              : this.activeBrushSize === 'pixel'
              ? 2.4
              : 3.3) * z
          : this.activeTool === 'earthquake'
          ? (this.activeBrushSize === 'large'
              ? 14
              : this.activeBrushSize === 'medium'
              ? 10.5
              : this.activeBrushSize === 'small'
              ? 8
              : 6) * z
          : this.activeTool === 'spawn_human' ||
            this.activeTool === 'spawn_orc' ||
            this.activeTool === 'spawn_elf' ||
            this.activeTool === 'spawn_dwarf' ||
            this.activeTool === 'spawn_zombie' ||
            this.activeTool === 'spawn_sheep' ||
            this.activeTool === 'spawn_wolf'
          ? Math.max(1.2, Math.min(5.5, this.getBrushRadius() || 1.2)) * z
          : this.activeTool === 'spawn_dragon'
          ? 4.2 * z
          : 3.6 * z;

      const accent =
        this.activeTool === 'lightning'
          ? '#7ce8ff'
          : this.activeTool === 'volcano'
          ? '#ff6b2b'
          : this.activeTool === 'meteor'
          ? '#ffbe3d'
          : this.activeTool === 'tsar_bomb' || this.activeTool === 'spawn_zombie'
          ? '#a3e635'
          : this.activeTool === 'tornado'
          ? '#cbd5e1'
          : this.activeTool === 'earthquake'
          ? '#f59e0b'
          : this.activeTool === 'provoke_war' || this.activeTool === 'spawn_dragon'
          ? '#ef4444'
          : this.activeTool === 'spawn_sheep'
          ? '#f8fafc'
          : this.activeTool === 'spawn_wolf'
          ? '#94a3b8'
          : this.activeTool === 'make_peace'
          ? '#f8d264'
          : '#7dd3fc';

      ctx.save();
      ctx.beginPath();
      ctx.arc(centerScreenX, centerScreenY, targetR, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(9, 13, 20, 0.85)';
      ctx.lineWidth = 3.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(centerScreenX, centerScreenY, targetR, 0, Math.PI * 2);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      ctx.stroke();

      ctx.setLineDash([]);
      const arm = Math.max(5, Math.min(14, targetR * 0.35));
      ctx.strokeStyle = '#090d14';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(centerScreenX - arm, centerScreenY);
      ctx.lineTo(centerScreenX + arm, centerScreenY);
      ctx.moveTo(centerScreenX, centerScreenY - arm);
      ctx.lineTo(centerScreenX, centerScreenY + arm);
      ctx.stroke();

      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(centerScreenX - arm, centerScreenY);
      ctx.lineTo(centerScreenX + arm, centerScreenY);
      ctx.moveTo(centerScreenX, centerScreenY - arm);
      ctx.lineTo(centerScreenX, centerScreenY + arm);
      ctx.stroke();
      ctx.restore();
      return;
    }

    const radius = this.getBrushRadius();
    const ringColor =
      this.activeTool === 'rain'
        ? '#7cd8ff'
        : this.activeTool === 'fire' || this.activeTool === 'lava'
        ? '#ff8c38'
        : '#f8d264';

    if (radius === 0) {
      const px = Math.round(originX + cx * z);
      const py = Math.round(originY + cy * z);
      const size = Math.max(2, Math.round(z));
      ctx.strokeStyle = '#090d14';
      ctx.lineWidth = 3;
      ctx.strokeRect(px - 0.5, py - 0.5, size + 1, size + 1);
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px - 0.5, py - 0.5, size + 1, size + 1);
      return;
    }

    const screenR = (radius + 0.35) * z;

    ctx.save();
    ctx.beginPath();
    ctx.arc(centerScreenX, centerScreenY, screenR, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(9, 13, 20, 0.85)';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(centerScreenX, centerScreenY, screenR, 0, Math.PI * 2);
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.restore();

    if (z >= 5) {
      const px = Math.round(originX + cx * z);
      const py = Math.round(originY + cy * z);
      ctx.strokeStyle = 'rgba(248, 210, 100, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px, py, Math.round(z), Math.round(z));
    }
  }
}
