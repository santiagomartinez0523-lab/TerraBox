import { CivCallbacks, CivSimulation } from './civSim';
import { CreatureCallbacks, CreatureSimulation } from './creatureSim';
import { RenderParticle, WorldPixelRenderer } from './renderer';
import { soundEngine } from './sound';
import {
  ALL_TOOLS,
  BRUSH_SIZES,
  Boat,
  BrushSizeId,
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
  WORLD_H,
  WORLD_W,
  WorldBannerEvent,
  WorldData,
  WorldEntity,
  WorldPreset,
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

  // Offscreen cached territory borders canvas (200x140 ImageData, rebaked only when dirty)
  private borderCanvas: HTMLCanvasElement;
  private borderCtx: CanvasRenderingContext2D;
  private borderImgData: ImageData;
  private borderPixels: Uint32Array;
  private territoryDirty = true;
  private showBorders = true;
  private showClouds = true;
  private clouds: PixelCloud[] = [];
  private lastLightningLogTime = 0;

  private camera: CameraState = {
    x: WORLD_W / 2,
    y: WORLD_H / 2,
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

  // Reusable scratch buffers
  private fireNext = new Uint8Array(WORLD_W * WORLD_H);
  private civCallbacks: CivCallbacks;
  private creatureCallbacks: CreatureCallbacks;

  constructor(
    canvas: HTMLCanvasElement,
    initialPreset: WorldPreset,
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
    this.borderCanvas.width = WORLD_W;
    this.borderCanvas.height = WORLD_H;
    const bCtx = this.borderCanvas.getContext('2d');
    if (!bCtx) throw new Error('Could not initialize border overlay context');
    bCtx.imageSmoothingEnabled = false;
    this.borderCtx = bCtx;
    this.borderImgData = bCtx.createImageData(WORLD_W, WORLD_H);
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
    };

    this.creatureCallbacks = {
      onIgniteArea: (cx, cy, radius) => {
        const rCeil = Math.ceil(radius);
        const minX = Math.max(1, cx - rCeil);
        const maxX = Math.min(WORLD_W - 2, cx + rCeil);
        const minY = Math.max(1, cy - rCeil);
        const maxY = Math.min(WORLD_H - 2, cy + rCeil);
        const { tiles } = this.world;
        for (let y = minY; y <= maxY; y++) {
          for (let x = minX; x <= maxX; x++) {
            const d = Math.hypot(x - cx, y - cy);
            if (d > radius) continue;
            const idx = y * WORLD_W + x;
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

    this.initClouds();
    this.world = generateWorld(initialPreset);
    this.renderer.bakeFullWorld(this.world);
    this.refreshWorldStats();

    this.resize();
    this.fitCameraToWorld(true);
    this.attachEvents();
    this.startLoop();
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

  public loadFromLocalStorage(): { preset: WorldPreset; year: number; chronicle: ChronicleEntry[] } | null {
    const loaded = loadWorldFromStorage();
    if (!loaded) return null;

    this.world = loaded.world;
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
      year: Math.floor(this.yearFloat),
      chronicle: loaded.chronicle,
    };
  }

  public exportMapPng(): { dataUrl: string; year: number } {
    const scale = 6; // Crisp 1200x840 pixel-art postcard of the 200x140 world
    const expCanvas = document.createElement('canvas');
    expCanvas.width = WORLD_W * scale;
    expCanvas.height = WORLD_H * scale;
    const eCtx = expCanvas.getContext('2d');
    if (!eCtx) {
      return { dataUrl: this.canvas.toDataURL('image/png'), year: Math.floor(this.yearFloat) };
    }
    eCtx.imageSmoothingEnabled = false;

    this.renderer.renderAnimatedFrame(this.world, this.waterTime, this.fxTime);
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
      eCtx.drawImage(this.borderCanvas, 0, 0, WORLD_W, WORLD_H, 0, 0, expCanvas.width, expCanvas.height);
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

    for (let i = 0; i < 11; i++) {
      this.clouds.push({
        x: (i / 11) * (WORLD_W + 40) - 20 + Math.random() * 14,
        y: 6 + (i * 13 + Math.random() * 12) % (WORLD_H - 18),
        speed: 1.1 + Math.random() * 1.4,
        puffs: shapes[i % shapes.length],
      });
    }
  }

  public regenerateWorld(preset: WorldPreset): void {
    this.world = generateWorld(preset);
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
    this.shakeIntensity = 0;
    this.flashAlpha = 0;
    this.refreshWorldStats();
    this.fitCameraToWorld(this.phase === 'TITLE');
    soundEngine.playWorldGenerated();
    this.emitHudSnapshot();
  }

  public fitCameraToWorld(instant = false): void {
    const padX = 56;
    const padY = 148;
    const availW = Math.max(200, this.viewW - padX);
    const availH = Math.max(200, this.viewH - padY);
    const fitZoom = Math.min(availW / WORLD_W, availH / WORLD_H);
    const clampedZoom = Math.max(1.5, Math.min(18, fitZoom));

    this.camera.x = WORLD_W / 2;
    this.camera.y = WORLD_H / 2;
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
    const fit = Math.min((this.viewW * 0.88) / WORLD_W, (this.viewH * 0.84) / WORLD_H);
    return Math.max(1.2, Math.min(fit * 0.72, 4));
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
    const marginX = Math.max(16, WORLD_W * 0.12);
    const marginY = Math.max(16, WORLD_H * 0.12);
    this.camera.x = Math.max(-marginX, Math.min(WORLD_W + marginX, this.camera.x));
    this.camera.y = Math.max(-marginY, Math.min(WORLD_H + marginY, this.camera.y));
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

      if (tx < 0 || tx >= WORLD_W || ty < 0 || ty >= WORLD_H) return;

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
    } else if (tool === 'spawn_human' || tool === 'spawn_orc' || tool === 'spawn_elf') {
      const race: RaceId =
        tool === 'spawn_human' ? 'human' : tool === 'spawn_orc' ? 'orc' : 'elf';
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

    const minX = Math.max(0, cx - maxR);
    const maxX = Math.min(WORLD_W - 1, cx + maxR);
    const minY = Math.max(0, cy - maxR);
    const maxY = Math.min(WORLD_H - 1, cy + maxR);

    const { tiles, elevation, trees, lavaTemp } = this.world;
    const centerTile = tiles[cy * WORLD_W + cx] as TileType;
    const hitWater = centerTile === TileType.DEEP_WATER || centerTile === TileType.SHALLOW_WATER;

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const d = Math.hypot(x - cx, y - cy);
        const idx = y * WORLD_W + x;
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
    const minX = Math.max(0, cx - maxR);
    const maxX = Math.min(WORLD_W - 1, cx + maxR);
    const minY = Math.max(0, cy - maxR);
    const maxY = Math.min(WORLD_H - 1, cy + maxR);

    const { tiles, elevation, trees, fire, lavaTemp } = this.world;

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d > coneR) continue;
        const idx = y * WORLD_W + x;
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

    const minX = Math.max(0, cx - maxR);
    const maxX = Math.min(WORLD_W - 1, cx + maxR);
    const minY = Math.max(0, cy - maxR);
    const maxY = Math.min(WORLD_H - 1, cy + maxR);

    const { tiles, elevation, trees, fire, lavaTemp } = this.world;
    const centerIdx = Math.max(0, Math.min(WORLD_W * WORLD_H - 1, cy * WORLD_W + cx));
    const impactInOcean =
      tiles[centerIdx] === TileType.DEEP_WATER || tiles[centerIdx] === TileType.SHALLOW_WATER;

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const jitter = ((x * 41 + y * 83) & 7) * 0.12;
        const d = Math.hypot(dx, dy) + jitter - 0.4;
        if (d > outerR) continue;

        const idx = y * WORLD_W + x;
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
    const radius = this.getBrushRadius();
    const rCeil = Math.ceil(radius);
    const minX = Math.max(0, cx - rCeil);
    const maxX = Math.min(WORLD_W - 1, cx + rCeil);
    const minY = Math.max(0, cy - rCeil);
    const maxY = Math.min(WORLD_H - 1, cy + rCeil);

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
      const row = y * WORLD_W;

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

    const { tiles, trees, fire } = this.world;
    const next = this.fireNext;
    next.set(fire);

    let dirtyMinX = WORLD_W;
    let dirtyMinY = WORLD_H;
    let dirtyMaxX = -1;
    let dirtyMaxY = -1;
    let count = 0;
    let particleBudget = 16;

    const dirs = [-1, 1, -WORLD_W, WORLD_W, -WORLD_W - 1, -WORLD_W + 1, WORLD_W - 1, WORLD_W + 1];

    for (let y = 1; y < WORLD_H - 1; y++) {
      const row = y * WORLD_W;
      for (let x = 1; x < WORLD_W - 1; x++) {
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
            } else if (nt === TileType.GRASS) {
              if (Math.random() < 0.36) {
                next[dIdx] = 160 + Math.floor(Math.random() * 45);
              }
            } else if (nt === TileType.SOIL && Math.random() < 0.1) {
              next[dIdx] = 95;
            }
          }
        }

        const decay = tile === TileType.FOREST ? 11 : tile === TileType.GRASS ? 15 : 24;
        const rem = f - (decay + Math.floor(Math.random() * 9));
        if (rem <= 0) {
          next[idx] = 0;
          if (tile === TileType.FOREST || tile === TileType.GRASS || tile === TileType.SOIL) {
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
    const { tiles, elevation, trees, lavaTemp } = this.world;
    let dirtyMinX = WORLD_W;
    let dirtyMinY = WORLD_H;
    let dirtyMaxX = -1;
    let dirtyMaxY = -1;
    let steamBudget = 12;
    let playedSteam = false;

    for (let i = 0; i < this.world.volcanoes.length; i++) {
      const v = this.world.volcanoes[i];
      v.cooldown -= 0.22;
      if (v.cooldown <= 0) {
        v.cooldown = 1.6 + Math.random() * 1.4;
        const vIdx = v.y * WORLD_W + v.x;
        tiles[vIdx] = TileType.LAVA;
        lavaTemp[vIdx] = 255;
        this.activeLavaCount++;

        const a = Math.random() * Math.PI * 2;
        const ex = Math.max(1, Math.min(WORLD_W - 2, Math.round(v.x + Math.cos(a) * 2)));
        const ey = Math.max(1, Math.min(WORLD_H - 2, Math.round(v.y + Math.sin(a) * 2)));
        const eIdx = ey * WORLD_W + ex;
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

    const ortho = [-1, 1, -WORLD_W, WORLD_W];
    let lavaCount = 0;
    const flowTargets: Array<{ idx: number; temp: number; x: number; y: number }> = [];

    for (let y = 1; y < WORLD_H - 1; y++) {
      const row = y * WORLD_W;
      for (let x = 1; x < WORLD_W - 1; x++) {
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
          const nx = nIdx % WORLD_W;
          const ny = Math.floor(nIdx / WORLD_W);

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
    const { tiles, trees, fire } = this.world;
    let dirtyMinX = WORLD_W;
    let dirtyMinY = WORLD_H;
    let dirtyMaxX = -1;
    let dirtyMaxY = -1;

    for (let s = 0; s < 14; s++) {
      const x = 1 + Math.floor(Math.random() * (WORLD_W - 2));
      const y = 1 + Math.floor(Math.random() * (WORLD_H - 2));
      const idx = y * WORLD_W + x;
      if (fire[idx] > 0) continue;
      const tile = tiles[idx];

      if (tile === TileType.ASH) {
        if (
          tiles[idx - 1] === TileType.GRASS ||
          tiles[idx + 1] === TileType.GRASS ||
          tiles[idx - WORLD_W] === TileType.GRASS ||
          tiles[idx + WORLD_W] === TileType.GRASS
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
          tiles[idx - WORLD_W] === TileType.GRASS ||
          tiles[idx + WORLD_W] === TileType.GRASS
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
          trees[idx - WORLD_W] > 0 ||
          trees[idx + WORLD_W] > 0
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

    for (let y = 0; y < WORLD_H; y++) {
      const row = y * WORLD_W;
      for (let x = 0; x < WORLD_W; x++) {
        const idx = row + x;
        const id = terr[idx];
        if (id === 0) continue;

        const isEdge =
          x === 0 ||
          x === WORLD_W - 1 ||
          y === 0 ||
          y === WORLD_H - 1 ||
          terr[idx - 1] !== id ||
          terr[idx + 1] !== id ||
          terr[idx - WORLD_W] !== id ||
          terr[idx + WORLD_W] !== id;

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
      this.titlePanTime += dt;
      this.waterTime += dt;
      this.updateClouds(dt);
      const baseFit = Math.max((this.viewW * 0.96) / WORLD_W, (this.viewH * 0.96) / WORLD_H);
      this.camera.targetZoom = Math.max(baseFit * 1.18, 5.2);
      this.camera.x = WORLD_W * 0.5 + Math.sin(this.titlePanTime * 0.16) * 26;
      this.camera.y = WORLD_H * 0.5 + Math.cos(this.titlePanTime * 0.11) * 14;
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
        this.hoverTileX < WORLD_W &&
        this.hoverTileY >= 0 &&
        this.hoverTileY < WORLD_H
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

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.1) {
      this.hudEmitAccum = 0;
      this.emitHudSnapshot();
    }
  }

  private emitHudSnapshot(): void {
    let hoverTile: TileType | null = null;
    let hoverKingdomName: string | null = null;
    if (
      this.hoverTileX >= 0 &&
      this.hoverTileX < WORLD_W &&
      this.hoverTileY >= 0 &&
      this.hoverTileY < WORLD_H
    ) {
      const idx = this.hoverTileY * WORLD_W + this.hoverTileX;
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
      inspection,
    });
  }

  // ---- Rendering ----

  private draw(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.imageSmoothingEnabled = false;

    ctx.fillStyle = '#0b192c';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // 1. Animated pixel world terrain
    this.renderer.renderAnimatedFrame(this.world, this.waterTime, this.fxTime);

    const shakeX =
      this.shakeIntensity > 0.1 ? (Math.random() - 0.5) * this.shakeIntensity * 2 : 0;
    const shakeY =
      this.shakeIntensity > 0.1 ? (Math.random() - 0.5) * this.shakeIntensity * 2 : 0;

    const drawW = WORLD_W * this.camera.zoom;
    const drawH = WORLD_H * this.camera.zoom;
    const originX = Math.round(this.viewW / 2 - this.camera.x * this.camera.zoom + shakeX);
    const originY = Math.round(this.viewH / 2 - this.camera.y * this.camera.zoom + shakeY);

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
    if (this.showBorders && this.world.kingdoms.length > 0) {
      if (this.territoryDirty) {
        this.rebakeTerritoryBorders();
      }
      ctx.drawImage(
        this.borderCanvas,
        0,
        0,
        WORLD_W,
        WORLD_H,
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

    // 4c. Atmospheric Pixel-Art Clouds drifting across the world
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
      this.hoverTileX < WORLD_W &&
      this.hoverTileY >= 0 &&
      this.hoverTileY < WORLD_H
    ) {
      this.drawBrushPreview(ctx, originX, originY);
    }

    ctx.restore();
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

  private drawHouses(ctx: CanvasRenderingContext2D, originX: number, originY: number): void {
    const z = this.camera.zoom;
    const kingdomColors = new Map<number, string>();
    for (let i = 0; i < this.world.kingdoms.length; i++) {
      kingdomColors.set(this.world.kingdoms[i].id, this.world.kingdoms[i].color);
    }

    const houses = this.world.houses;
    for (let i = 0; i < houses.length; i++) {
      const h: House = houses[i];
      const sx = Math.round(originX + (h.x + 0.5) * z);
      const sy = Math.round(originY + (h.y + 0.5) * z);

      // Cull off-screen houses
      if (sx < -32 || sx > this.viewW + 32 || sy < -32 || sy > this.viewH + 32) continue;

      const kColor = kingdomColors.get(h.kingdomId) ?? '#e2e8f0';
      const u = Math.max(1.5, z * (h.level === 2 ? 0.42 : 0.34));
      const w = Math.round(u * 5);
      const bodyH = Math.round(u * 3);
      const roofH = Math.round(u * 2);
      const x0 = Math.round(sx - w / 2);
      const yBase = Math.round(sy + u * 1.4);

      // Ground shadow
      ctx.fillStyle = 'rgba(8, 12, 18, 0.42)';
      ctx.fillRect(x0 - 1, yBase - 1, w + 2, Math.max(2, Math.round(u * 0.9)));

      // Wall styling per race
      if (h.race === 'human') {
        // Stone base + timber walls
        ctx.fillStyle = '#8b95a5';
        ctx.fillRect(x0, yBase - Math.round(bodyH * 0.4), w, Math.round(bodyH * 0.4));
        ctx.fillStyle = '#c4925a';
        ctx.fillRect(x0, yBase - bodyH, w, Math.round(bodyH * 0.65));
        // Pitched roof in kingdom color
        ctx.fillStyle = '#0c111a';
        ctx.fillRect(x0 - 1, yBase - bodyH - roofH - 1, w + 2, roofH + 1);
        ctx.fillStyle = kColor;
        ctx.fillRect(x0 - 1, yBase - bodyH - roofH, w + 2, roofH);
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(x0, yBase - bodyH - roofH, w, Math.max(1, Math.round(u * 0.6)));
        // Warm window pixel
        ctx.fillStyle = '#ffe066';
        ctx.fillRect(sx - Math.round(u * 0.6), yBase - Math.round(bodyH * 0.72), Math.max(1, Math.round(u * 1.2)), Math.max(1, Math.round(u * 1.1)));
      } else if (h.race === 'orc') {
        // Rugged dark timber & tusk hut
        ctx.fillStyle = '#5c4028';
        ctx.fillRect(x0, yBase - bodyH, w, bodyH);
        ctx.fillStyle = '#3d2a1b';
        ctx.fillRect(x0 - 1, yBase - bodyH - roofH, w + 2, roofH);
        // Kingdom war stripe
        ctx.fillStyle = kColor;
        ctx.fillRect(x0, yBase - bodyH - Math.round(roofH * 0.65), w, Math.max(1, Math.round(u * 0.9)));
        // Bone tusks on roof corners
        ctx.fillStyle = '#efe5cf';
        const tusk = Math.max(1, Math.round(u * 0.85));
        ctx.fillRect(x0 - 1, yBase - bodyH - roofH - tusk, tusk, tusk);
        ctx.fillRect(x0 + w - tusk + 1, yBase - bodyH - roofH - tusk, tusk, tusk);
        // Orange hearth doorway
        ctx.fillStyle = '#ff7b24';
        ctx.fillRect(sx - Math.round(u * 0.5), yBase - Math.round(bodyH * 0.55), Math.max(1, Math.round(u)), Math.max(1, Math.round(bodyH * 0.55)));
      } else {
        // Elf pale-gold wood + leafy emerald dome accented with kingdom color
        ctx.fillStyle = '#d9c58e';
        ctx.fillRect(x0, yBase - bodyH, w, bodyH);
        ctx.fillStyle = '#2d8a4e';
        ctx.fillRect(x0 - 1, yBase - bodyH - roofH, w + 2, roofH);
        ctx.fillStyle = kColor;
        ctx.fillRect(x0 + 1, yBase - bodyH - roofH - Math.max(1, Math.round(u * 0.6)), Math.max(2, w - 2), Math.max(1, Math.round(u * 0.9)));
        // Mint elf lantern window
        ctx.fillStyle = '#a7f3d0';
        ctx.fillRect(sx - Math.round(u * 0.5), yBase - Math.round(bodyH * 0.7), Math.max(1, Math.round(u * 1.1)), Math.max(1, Math.round(u * 1.1)));
      }

      // Level 2 Town Hall flag pole
      if (h.level === 2) {
        const poleX = x0 + w;
        const poleTop = yBase - bodyH - roofH - Math.round(u * 2.6);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(poleX, poleTop, Math.max(1, Math.round(u * 0.4)), Math.round(u * 3));
        ctx.fillStyle = kColor;
        ctx.fillRect(poleX + 1, poleTop, Math.max(2, Math.round(u * 1.8)), Math.max(2, Math.round(u * 1.2)));
      }

      // Tiny HP bar if damaged
      if (h.hp < h.maxHp) {
        const barW = w + 2;
        const ratio = Math.max(0, h.hp / h.maxHp);
        ctx.fillStyle = '#090d14';
        ctx.fillRect(x0 - 1, yBase - bodyH - roofH - 5, barW, 3);
        ctx.fillStyle = ratio > 0.45 ? '#22c55e' : '#ef4444';
        ctx.fillRect(x0, yBase - bodyH - roofH - 4, Math.round((barW - 2) * ratio), 1.5);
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

      // 3x4 pixel sprite anchored at bottom center
      const left = sx - Math.floor((px * 3) / 2);
      const top = sy - px * 4 + bob;

      // Inspected highlight ring
      if (this.inspectedTarget?.kind === 'unit' && this.inspectedTarget.id === u.id) {
        ctx.strokeStyle = '#f8d264';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(left - 2, top - 2, px * 3 + 4, px * 4 + 4);
      }

      // Ground shadow
      ctx.fillStyle = 'rgba(6, 10, 16, 0.45)';
      ctx.fillRect(left, sy - Math.max(1, Math.floor(px * 0.4)), px * 3, Math.max(1, Math.floor(px * 0.7)));

      if (u.hitFlash > 0.2) {
        // White combat hit flash (3x4 block)
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(left, top, px * 3, px * 4);
        continue;
      }

      // Row 0: Head (center pixel or 2px wide on orc)
      const skinColor =
        u.race === 'orc' ? '#7cb342' : u.race === 'elf' ? '#fde4c8' : '#f2c59b';
      ctx.fillStyle = skinColor;
      ctx.fillRect(left + px, top, px, px);

      // Soldier helmet pixel / Elf hair crest
      if (u.role === 'soldier') {
        ctx.fillStyle = '#dce6f2';
        ctx.fillRect(left + px, top - Math.max(1, Math.floor(px * 0.4)), px, Math.max(1, Math.floor(px * 0.55)));
      } else if (u.race === 'elf') {
        ctx.fillStyle = '#f7d86c';
        ctx.fillRect(left + px, top, px, Math.max(1, Math.floor(px * 0.45)));
      }

      // Rows 1 & 2: Torso & Tunic (3x2 pixels in Kingdom color with subtle outline)
      ctx.fillStyle = kColor;
      ctx.fillRect(left, top + px, px * 3, px * 2);
      // Subtle center highlight pixel on chest
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(left + px, top + px, px, px);

      // Soldier weapon pixel (tiny silver sword sticking out in facing direction)
      if (u.role === 'soldier') {
        ctx.fillStyle = '#e8f1fa';
        const wepX = u.facing > 0 ? left + px * 3 : left - px;
        ctx.fillRect(wepX, top + px, px, px + Math.max(1, Math.floor(px * 0.5)));
      }

      // Row 3: Animated walking legs (alternating pixel feet)
      ctx.fillStyle = '#1b222e';
      if (stepOsc > 0.25) {
        ctx.fillRect(left, top + px * 3, px, px);
        ctx.fillRect(left + px * 2, top + px * 3 - Math.max(1, Math.floor(px * 0.35)), px, px);
      } else if (stepOsc < -0.25) {
        ctx.fillRect(left, top + px * 3 - Math.max(1, Math.floor(px * 0.35)), px, px);
        ctx.fillRect(left + px * 2, top + px * 3, px, px);
      } else {
        ctx.fillRect(left, top + px * 3, px, px);
        ctx.fillRect(left + px * 2, top + px * 3, px, px);
      }
    }
  }

  private updateClouds(dt: number): void {
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      c.x += c.speed * dt;
      if (c.x > WORLD_W + 26) {
        c.x = -26;
        c.y = 6 + Math.random() * (WORLD_H - 18);
      }
    }
  }

  private drawClouds(ctx: CanvasRenderingContext2D, originX: number, originY: number): void {
    const z = this.camera.zoom;
    const mapW = Math.round(WORLD_W * z);
    const mapH = Math.round(WORLD_H * z);

    ctx.save();
    // Clip clouds cleanly to the 200x140 map rectangle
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
        this.activeTool === 'meteor'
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
          : this.activeTool === 'spawn_human' ||
            this.activeTool === 'spawn_orc' ||
            this.activeTool === 'spawn_elf' ||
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
          : this.activeTool === 'provoke_war' || this.activeTool === 'spawn_dragon'
          ? '#ef4444'
          : this.activeTool === 'spawn_zombie'
          ? '#84cc16'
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
