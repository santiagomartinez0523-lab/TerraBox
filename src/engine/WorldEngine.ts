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
  DEFAULT_WORLD_LAWS,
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
  WorldLaws,
  WorldPreset,
  WorldSizeId,
} from './types';
import { computeWorldStats, generateWorld } from './worldGen';
import { ChronicleEntry, loadWorldFromStorage, saveWorldToStorage } from './worldStorage';

type CloudKind = 'fair' | 'rain' | 'storm';

interface PixelCloud {
  x: number; // world tile coords
  y: number;
  speed: number; // tiles per second
  kind: CloudKind;
  rainAccum: number;
  lightningTimer: number;
  flashTimer: number;
  puffs: Array<{ dx: number; dy: number; w: number; h: number }>;
}

interface EventPingEffect {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  color: string;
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
  isNatural?: boolean;
  regionLabel?: string;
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
  biome_enchanted: ['#2dd4bf', '#5eead4', '#fde047'],
  biome_corrupt: ['#6b21a8', '#9333ea', '#3b1557'],
  biome_infernal: ['#dc2626', '#f97316', '#3b1819'],
  biome_desert: ['#e5b962', '#f2cf7e', '#57ad4c'],
  biome_swamp: ['#3d5c32', '#4d3d28', '#5d8573'],
  divine_magnet: ['#38bdf8', '#7dd3fc', '#e0f2fe'],
  madness: ['#c084fc', '#e879f9', '#7e22ce'],
  blessing_shield: ['#fde047', '#fef08a', '#ffffff'],
  destiny_scale: ['#fbbf24', '#fde047', '#f59e0b'],
  grey_goo: ['#94a3b8', '#cbd5e1', '#475569'],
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

  // World Laws & autonomous disaster scheduler
  private worldLaws: WorldLaws = { ...DEFAULT_WORLD_LAWS };
  private nextDisasterYear = 19;
  private cameraFocusTarget: { x: number; y: number } | null = null;
  private eventPing: EventPingEffect | null = null;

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
  private panMode = false;
  private activePointers = new Map<number, { x: number; y: number }>();
  private isPinching = false;
  private pinchPrevDist = 0;
  private pinchPrevMidX = 0;
  private pinchPrevMidY = 0;
  private isSpaceHeld = false;
  private isPainting = false;
  private isPanning = false;
  private panLastClientX = 0;
  private panLastClientY = 0;
  private lastPaintTileX = -1;
  private lastPaintTileY = -1;
  private hoverTileX = -1;
  private hoverTileY = -1;
  private hoverWorldX = 100;
  private hoverWorldY = 70;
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
  private minimapAccum = 0;
  private lastHudKey = '';
  private pendingEvents: WorldBannerEvent[] = [];
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onCursorModeChange?: (mode: 'paint' | 'grab' | 'grabbing' | 'inspect') => void;
  private onCanvasPointerDown?: () => void;

  // Reusable scratch buffers (resized dynamically with world dimensions)
  private fireNext = new Uint8Array(200 * 140);
  private greyGooNext = new Uint8Array(200 * 140);
  private activeGreyGooCount = 0;
  private greyGooTickAccum = 0;
  private civCallbacks: CivCallbacks;
  private creatureCallbacks: CreatureCallbacks;

  // Special biome live simulation state (kept strictly outside React)
  private corruptRevivals: Array<{ x: number; y: number; timer: number }> = [];
  private infernalSpawnAccum = 0;
  private demonBannerCooldown = 0;
  private biomeAmbientAccum = 0;

  // Classic WorldBox powers state (Divine Magnet, Infinity Coin, Crashing UFOs, Controllable Crabzilla)
  private magnetUnitIds = new Set<number>();
  private magnetCreatureIds = new Set<number>();
  private magnetActive = false;
  private magnetSoundAccum = 0;
  private coinFlashTimer = 0;
  private crashingUfos: Array<{
    x: number;
    y: number;
    vx: number;
    vy: number;
    alt: number;
    spin: number;
  }> = [];
  private crabzilla: {
    x: number;
    y: number;
    facing: 1 | -1;
    legPhase: number;
    laserActive: boolean;
    laserTargetX: number;
    laserTargetY: number;
    laserDamageAccum: number;
    stompAccum: number;
  } | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    initialPreset: WorldPreset,
    initialSize: WorldSizeId,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onCursorModeChange?: (mode: 'paint' | 'grab' | 'grabbing' | 'inspect') => void,
    onCanvasPointerDown?: () => void
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Could not initialize main 2D canvas context');
    ctx.imageSmoothingEnabled = false;
    this.ctx = ctx;

    this.onHudUpdate = onHudUpdate;
    this.onCursorModeChange = onCursorModeChange;
    this.onCanvasPointerDown = onCanvasPointerDown;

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
      onBannerEvent: (text, accent, x, y, isDisaster) => {
        this.emitWorldEvent(text, accent, x, y, isDisaster);
      },
      onFireArrow: (
        sx,
        sy,
        tx,
        ty,
        color,
        damage,
        attackerKingdomId,
        targetKind,
        targetId,
        attackerEntityId
      ) => {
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
          attackerEntityId,
          targetKind,
          targetId,
        });
      },
      onIgniteTile: (tx, ty) => {
        if (tx < 0 || tx >= this.world.width || ty < 0 || ty >= this.world.height) return;
        const idx = ty * this.world.width + tx;
        const tile = this.world.tiles[idx] as TileType;
        if (
          tile === TileType.DEEP_WATER ||
          tile === TileType.SHALLOW_WATER ||
          tile === TileType.MOUNTAIN ||
          tile === TileType.SNOW ||
          tile === TileType.LAVA
        ) {
          return;
        }
        if (this.world.fire[idx] === 0) {
          this.world.fire[idx] = 1;
          this.activeFireCount++;
        }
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
      onUnitDied: (x, y) => this.handleUnitDiedAt(x, y),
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
      onBannerEvent: (text, accent, x, y, isDisaster) =>
        this.emitWorldEvent(text, accent, x, y, isDisaster),
      onCivChanged: () => {
        this.territoryDirty = true;
        this.civSim.recomputeKingdomMetrics(this.world);
      },
      onUnitDied: (x, y) => this.handleUnitDiedAt(x, y),
      onUfoCrash: (x, y) => this.spawnCrashingUfo(x, y),
      onUfoLaser: (sx, sy, tx, ty) => {
        for (let i = 0; i < 3; i++) {
          const t = Math.random();
          this.pushParticle({
            kind: 'spark',
            x: sx + (tx - sx) * t + (Math.random() - 0.5) * 0.6,
            y: sy + (ty - sy) * t + (Math.random() - 0.5) * 0.6,
            vx: (Math.random() - 0.5) * 6,
            vy: -2 - Math.random() * 5,
            gravity: 6,
            life: 0,
            maxLife: 0.22 + Math.random() * 0.16,
            color: i === 0 ? '#bbf7d0' : '#4ade80',
            size: 1.0,
          });
        }
      },
    };

    this.world = generateWorld(initialPreset, initialSize);
    this.syncWorldBuffers();
    this.initClouds();
    this.scheduleNextDisasterYear(1, true);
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
    if (this.greyGooNext.length !== w * h) {
      this.greyGooNext = new Uint8Array(w * h);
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
    this.cameraFocusTarget = null;
    this.camera.x = clampedNx * this.world.width;
    this.camera.y = clampedNy * this.world.height;
    this.clampCamera();
    this.drawMinimap();
  }

  public focusCameraOnTile(tx: number, ty: number, accent = '#f8d264'): void {
    const clampedX = Math.max(2, Math.min(this.world.width - 2, tx));
    const clampedY = Math.max(2, Math.min(this.world.height - 2, ty));
    this.cameraFocusTarget = { x: clampedX, y: clampedY };
    const comfortableZoom = this.world.width > 350 ? 6.5 : this.world.width > 250 ? 7.5 : 8.5;
    if (this.camera.targetZoom < comfortableZoom) {
      this.camera.targetZoom = Math.min(36, comfortableZoom);
    }
    this.eventPing = {
      x: clampedX,
      y: clampedY,
      life: 0,
      maxLife: 1.75,
      color: accent,
    };
  }

  public setWorldLaws(laws: WorldLaws): void {
    const prevWeather = this.worldLaws.dynamicWeather;
    const prevIntensity = this.worldLaws.disasterIntensity;
    const prevAuto = this.worldLaws.autoDisasters;
    this.worldLaws = { ...laws };

    if (!laws.dynamicWeather && prevWeather) {
      for (let i = 0; i < this.clouds.length; i++) {
        this.clouds[i].kind = 'fair';
        this.clouds[i].flashTimer = 0;
      }
    } else if (laws.dynamicWeather && !prevWeather) {
      // Seed a couple of rain/storm clouds right away when dynamic weather is turned back on
      let seeded = 0;
      for (let i = 0; i < this.clouds.length && seeded < 3; i++) {
        if (i % 3 === 0) {
          this.clouds[i].kind = seeded === 0 ? 'storm' : 'rain';
          this.clouds[i].lightningTimer = 3.5 + Math.random() * 4;
          seeded++;
        }
      }
    }

    if (
      laws.autoDisasters &&
      (!prevAuto || laws.disasterIntensity !== prevIntensity)
    ) {
      this.scheduleNextDisasterYear(this.yearFloat, this.yearFloat < 15);
    }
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
    if (this.activeTool === 'divine_magnet' && tool !== 'divine_magnet') {
      this.releaseDivineMagnet();
    }
    this.activeTool = tool;
    this.updateCursorMode();
  }

  public setPanMode(enabled: boolean): void {
    this.panMode = enabled;
    if (enabled && this.isPainting) {
      this.isPainting = false;
      this.lastPaintTileX = -1;
      this.lastPaintTileY = -1;
    }
    if (enabled && this.magnetActive) {
      this.releaseDivineMagnet();
    }
    this.updateCursorMode();
  }

  public setVirtualKey(code: string, pressed: boolean): void {
    if (pressed) {
      this.heldKeys.add(code);
    } else {
      this.heldKeys.delete(code);
    }
  }

  public setTitanLaserActive(active: boolean): void {
    if (!this.crabzilla) return;
    this.crabzilla.laserActive = active;
    if (active) {
      // Aim ahead of the titan if no pointer target was explicitly moved recently
      this.crabzilla.laserTargetX = Math.max(
        2,
        Math.min(this.world.width - 3, this.crabzilla.x + this.crabzilla.facing * 18)
      );
      this.crabzilla.laserTargetY = Math.max(
        2,
        Math.min(this.world.height - 3, this.crabzilla.y + 4)
      );
    }
  }

  public exitCrabzilla(): void {
    if (!this.crabzilla) return;
    const { x, y } = this.crabzilla;
    this.crabzilla = null;
    this.isPainting = false;
    soundEngine.playMagmaTitanRoar();
    this.shockwaves.push({
      x,
      y,
      radius: 1,
      maxRadius: 11,
      life: 0,
      maxLife: 0.55,
      color: '#ef4444',
    });
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 4 + Math.random() * 10;
      this.pushParticle({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 3,
        gravity: 12,
        life: 0,
        maxLife: 0.4 + Math.random() * 0.25,
        color: i % 2 === 0 ? '#ef4444' : '#fde047',
        size: 1.3,
      });
    }
    this.emitHudSnapshot(true);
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
    this.emitHudSnapshot(true);
  }

  public inspectKingdom(kingdomId: number): void {
    this.inspectedTarget = { kind: 'kingdom', id: kingdomId };
    this.emitHudSnapshot(true);
  }

  public inspectUnit(unitId: number): void {
    this.inspectedTarget = { kind: 'unit', id: unitId };
    const unit = this.world.entities.find((e) => e.id === unitId);
    if (unit) {
      this.focusCameraOnTile(unit.x, unit.y, '#f8d264');
    }
    this.emitHudSnapshot(true);
  }

  public saveToLocalStorage(chronicle: ChronicleEntry[]): boolean {
    const ok = saveWorldToStorage(this.world, this.yearFloat, chronicle, this.worldLaws);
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
    worldLaws: WorldLaws;
  } | null {
    const loaded = loadWorldFromStorage();
    if (!loaded) return null;

    this.world = loaded.world;
    this.worldLaws = { ...loaded.worldLaws };
    this.syncWorldBuffers();
    this.initClouds();
    this.yearFloat = loaded.year;
    this.scheduleNextDisasterYear(this.yearFloat, this.yearFloat < 15);
    this.civSim.syncIdsFromWorld(this.world);
    this.creatureSim.syncIdsFromWorld(this.world);

    let fireCnt = 0;
    let lavaCnt = 0;
    let gooCnt = 0;
    for (let i = 0; i < this.world.tiles.length; i++) {
      if (this.world.fire[i] > 0) fireCnt++;
      if (this.world.tiles[i] === TileType.LAVA) lavaCnt++;
      if (this.world.greyGoo && this.world.greyGoo[i] > 0) gooCnt++;
    }
    this.activeFireCount = fireCnt;
    this.activeLavaCount = lavaCnt;
    this.activeGreyGooCount = gooCnt;

    this.particles.length = 0;
    this.lightningBolts.length = 0;
    this.meteors.length = 0;
    this.shockwaves.length = 0;
    this.tsarBombs.length = 0;
    this.mushroomClouds.length = 0;
    this.tornadoes.length = 0;
    this.quakeCracks.length = 0;
    this.arrows.length = 0;
    this.corruptRevivals.length = 0;
    this.crashingUfos.length = 0;
    this.crabzilla = null;
    this.magnetActive = false;
    this.magnetUnitIds.clear();
    this.magnetCreatureIds.clear();
    this.coinFlashTimer = 0;
    this.infernalSpawnAccum = 0;
    this.demonBannerCooldown = 0;
    this.biomeAmbientAccum = 0;
    this.cameraFocusTarget = null;
    this.eventPing = null;
    this.inspectedTarget = null;
    this.territoryDirty = true;

    this.pendingEvents.length = 0;
    this.lastHudKey = '';
    this.renderer.bakeFullWorld(this.world);
    this.civSim.recomputeKingdomMetrics(this.world);
    this.refreshWorldStats();
    this.fitCameraToWorld(false);
    soundEngine.playSaveLoadChime(true);
    this.emitHudSnapshot(true);

    return {
      preset: this.world.preset,
      sizeId: this.world.sizeId,
      year: Math.floor(this.yearFloat),
      chronicle: loaded.chronicle,
      worldLaws: { ...this.worldLaws },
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

  private emitWorldEvent(
    text: string,
    accent: string,
    x?: number,
    y?: number,
    isDisaster?: boolean
  ): void {
    if (this.pendingEvents.length >= 20) {
      this.pendingEvents.shift();
    }
    this.pendingEvents.push({
      text,
      accent,
      year: Math.floor(this.yearFloat),
      id: this.nextEventId++,
      x,
      y,
      isDisaster,
    });
  }

  private pickCloudKind(): CloudKind {
    if (!this.worldLaws.dynamicWeather) return 'fair';
    const r = Math.random();
    if (r < 0.11) return 'storm';
    if (r < 0.35) return 'rain';
    return 'fair';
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
      const kind = this.pickCloudKind();
      this.clouds.push({
        x: (i / cloudCount) * (w + 40) - 20 + Math.random() * 14,
        y: 6 + ((i * 19 + Math.random() * 16) % Math.max(16, h - 18)),
        speed: (kind === 'storm' ? 1.65 : 1.1) + Math.random() * 1.35,
        kind,
        rainAccum: Math.random() * 0.25,
        lightningTimer: 3.5 + Math.random() * 5.5,
        flashTimer: 0,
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
    this.scheduleNextDisasterYear(1, true);
    this.cameraFocusTarget = null;
    this.eventPing = null;
    this.activeFireCount = 0;
    this.activeLavaCount = 0;
    this.activeGreyGooCount = 0;
    this.particles.length = 0;
    this.lightningBolts.length = 0;
    this.meteors.length = 0;
    this.shockwaves.length = 0;
    this.tsarBombs.length = 0;
    this.mushroomClouds.length = 0;
    this.tornadoes.length = 0;
    this.quakeCracks.length = 0;
    this.arrows.length = 0;
    this.corruptRevivals.length = 0;
    this.crashingUfos.length = 0;
    this.crabzilla = null;
    this.magnetActive = false;
    this.magnetUnitIds.clear();
    this.magnetCreatureIds.clear();
    this.coinFlashTimer = 0;
    this.infernalSpawnAccum = 0;
    this.demonBannerCooldown = 0;
    this.biomeAmbientAccum = 0;
    this.shakeIntensity = 0;
    this.flashAlpha = 0;
    this.pendingEvents.length = 0;
    this.lastHudKey = '';
    this.refreshWorldStats();
    this.fitCameraToWorld(this.phase === 'TITLE');
    soundEngine.playWorldGenerated();
    this.emitHudSnapshot(true);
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

    this.cameraFocusTarget = null;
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
    } else if (this.isSpaceHeld || this.panMode) {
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
    this.onCanvasPointerDown?.();

    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Multi-touch (2 fingers): pinch-to-zoom + pan smoothly, cancelling any active stroke
    if (this.activePointers.size >= 2) {
      e.preventDefault();
      if (this.isPainting) {
        this.isPainting = false;
        this.lastPaintTileX = -1;
        this.lastPaintTileY = -1;
      }
      if (this.magnetActive) {
        this.releaseDivineMagnet();
      }
      this.isPanning = false;
      this.isPinching = true;
      const pts = Array.from(this.activePointers.values());
      this.pinchPrevDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      this.pinchPrevMidX = (pts[0].x + pts[1].x) * 0.5;
      this.pinchPrevMidY = (pts[0].y + pts[1].y) * 0.5;
      this.canvas.setPointerCapture(e.pointerId);
      this.updateCursorMode();
      return;
    }

    if (
      e.button === 2 ||
      e.button === 1 ||
      (e.button === 0 && (this.isSpaceHeld || (this.panMode && !this.crabzilla)))
    ) {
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
      this.hoverWorldX = wx;
      this.hoverWorldY = wy;
      this.hoverTileX = tx;
      this.hoverTileY = ty;

      // When piloting the Magma Titan, holding left-click / touch fires twin converging lava beams!
      if (this.crabzilla) {
        this.isPainting = true;
        this.crabzilla.laserActive = true;
        this.crabzilla.laserTargetX = wx;
        this.crabzilla.laserTargetY = wy;
        this.canvas.setPointerCapture(e.pointerId);
        return;
      }

      if (tx < 0 || tx >= this.world.width || ty < 0 || ty >= this.world.height) return;

      if (this.isClickStrikeTool(this.activeTool)) {
        this.triggerClickStrike(this.activeTool, tx, ty, wx, wy);
        return;
      }

      if (this.activeTool === 'divine_magnet') {
        this.isPainting = true;
        this.magnetActive = true;
        this.magnetSoundAccum = 0;
        this.canvas.setPointerCapture(e.pointerId);
        soundEngine.playMagnetHum();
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

    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (this.isPinching && this.activePointers.size >= 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;

      const rect = this.canvas.getBoundingClientRect();
      const sx = midX - rect.left;
      const sy = midY - rect.top;

      const dx = midX - this.pinchPrevMidX;
      const dy = midY - this.pinchPrevMidY;
      this.cameraFocusTarget = null;
      this.camera.x -= dx / this.camera.zoom;
      this.camera.y -= dy / this.camera.zoom;

      const scale = dist / Math.max(10, this.pinchPrevDist);
      const beforeWx = (sx - this.viewW / 2) / this.camera.zoom + this.camera.x;
      const beforeWy = (sy - this.viewH / 2) / this.camera.zoom + this.camera.y;
      const minZoom = this.getMinZoom();
      const newZoom = Math.max(minZoom, Math.min(36, this.camera.zoom * scale));
      this.camera.zoom = newZoom;
      this.camera.targetZoom = newZoom;
      this.camera.x = beforeWx - (sx - this.viewW / 2) / newZoom;
      this.camera.y = beforeWy - (sy - this.viewH / 2) / newZoom;
      this.clampCamera();

      this.pinchPrevDist = dist;
      this.pinchPrevMidX = midX;
      this.pinchPrevMidY = midY;
      return;
    }

    if (this.isPanning) {
      const dx = e.clientX - this.panLastClientX;
      const dy = e.clientY - this.panLastClientY;
      this.panLastClientX = e.clientX;
      this.panLastClientY = e.clientY;

      this.cameraFocusTarget = null;
      this.camera.x -= dx / this.camera.zoom;
      this.camera.y -= dy / this.camera.zoom;
      this.clampCamera();
      return;
    }

    const { wx, wy } = this.screenToWorld(e.clientX, e.clientY);
    const tx = Math.floor(wx);
    const ty = Math.floor(wy);
    this.hoverWorldX = wx;
    this.hoverWorldY = wy;
    this.hoverTileX = tx;
    this.hoverTileY = ty;

    if (this.crabzilla) {
      this.crabzilla.laserTargetX = wx;
      this.crabzilla.laserTargetY = wy;
      return;
    }

    if (this.activeTool === 'divine_magnet') {
      return;
    }

    if (this.isPainting && this.phase === 'PLAYING') {
      this.paintStrokeLine(this.lastPaintTileX, this.lastPaintTileY, tx, ty);
      this.lastPaintTileX = tx;
      this.lastPaintTileY = ty;
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    if (this.isPinching && this.activePointers.size < 2) {
      this.isPinching = false;
    }
    if (this.isPanning) {
      this.isPanning = false;
      this.updateCursorMode();
    }
    if (this.magnetActive) {
      this.releaseDivineMagnet();
    }
    if (this.crabzilla) {
      this.crabzilla.laserActive = false;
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
    this.activePointers.clear();
    this.isPinching = false;
    this.isSpaceHeld = false;
    this.isPanning = false;
    this.isPainting = false;
    if (this.magnetActive) {
      this.releaseDivineMagnet();
    }
    if (this.crabzilla) {
      this.crabzilla.laserActive = false;
    }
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
      tool === 'spawn_wolf' ||
      tool === 'spawn_ufo'
    ) {
      const kind: CreatureKind =
        tool === 'spawn_zombie'
          ? 'zombie'
          : tool === 'spawn_dragon'
          ? 'dragon'
          : tool === 'spawn_ufo'
          ? 'ufo'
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
    } else if (tool === 'spawn_magma_titan') {
      this.spawnCrabzillaAt(wx, wy);
    } else if (tool === 'destiny_scale') {
      this.triggerInfinityCoin();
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
            this.emitWorldEvent('¡Un Dragón ha sido derrotado!', '#f8d264', cr.x, cr.y);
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

  private strikeLightning(cx: number, cy: number, fromStorm = false): void {
    if (!fromStorm || this.isNearCamera(cx, cy, 80)) {
      soundEngine.playLightning();
    }

    const topY = fromStorm ? cy - 22 : Math.min(-18, cy - 58);
    const segments = fromStorm ? 7 : 11;
    const points: Array<{ x: number; y: number }> = [];
    let curX = cx + (Math.random() - 0.5) * (fromStorm ? 6 : 14);
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const py = topY + (cy + 0.5 - topY) * t;
      const px =
        i === segments
          ? cx + 0.5
          : curX + (cx + 0.5 - curX) * (t * 0.55) + (Math.random() - 0.5) * (fromStorm ? 3.2 : 5.2);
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
    this.flashAlpha = Math.max(this.flashAlpha, fromStorm ? 0.16 : 0.42);
    this.shakeIntensity = Math.max(this.shakeIntensity, fromStorm ? 2.2 : 6.5);

    const brushScale = fromStorm
      ? 0.78
      : this.activeBrushSize === 'pixel'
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

    if (!fromStorm) {
      const nowMs = performance.now();
      if (nowMs - this.lastLightningLogTime > 3200) {
        this.lastLightningLogTime = nowMs;
        this.emitWorldEvent('Un rayo golpeó la tierra', '#7ce8ff', cx + 0.5, cy + 0.5, true);
      }
    }
  }

  private createVolcano(
    cx: number,
    cy: number,
    isNatural = false,
    regionLabel?: string
  ): void {
    soundEngine.playVolcanoSpawn();
    this.shakeIntensity = Math.max(this.shakeIntensity, isNatural ? 3.5 : 4.5);

    const coneR = isNatural
      ? 5.2
      : this.activeBrushSize === 'large'
      ? 7.5
      : this.activeBrushSize === 'pixel'
      ? 4.2
      : 5.6;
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
      this.world.volcanoes.push({
        x: cx,
        y: cy,
        cooldown: 0.35,
        remainingLife: isNatural ? 15 + Math.random() * 3.5 : undefined,
      });
    }

    this.renderer.bakeRegion(this.world, minX, minY, maxX, maxY);
    this.spawnVolcanoEruptionBurst(cx, cy);
    this.refreshWorldStats();
    this.emitWorldEvent(
      isNatural && regionLabel
        ? `¡Una montaña entró en erupción ${regionLabel}!`
        : 'Un volcán entró en erupción',
      '#f04e18',
      cx + 0.5,
      cy + 0.5,
      true
    );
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

  private launchMeteor(
    tx: number,
    ty: number,
    isNatural = false,
    regionLabel?: string
  ): void {
    soundEngine.playMeteorLaunch();

    const craterRadius = isNatural
      ? 7.2
      : this.activeBrushSize === 'pixel'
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
      duration: isNatural ? 0.72 : 0.56,
      craterRadius,
      isNatural,
      regionLabel,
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
    this.emitWorldEvent(
      m.isNatural && m.regionLabel
        ? `¡Un meteorito cayó ${m.regionLabel}!`
        : 'Un meteorito impactó el mundo',
      '#ffaa2b',
      m.targetX,
      m.targetY,
      true
    );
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
    this.emitWorldEvent('¡Una Bomba Zar devastó el mundo!', '#a3e635', bomb.targetX, bomb.targetY, true);
  }

  private spawnTornado(
    cx: number,
    cy: number,
    isNatural = false,
    regionLabel?: string
  ): void {
    soundEngine.playTornadoWind(true);

    const radius = isNatural
      ? 2.8
      : this.activeBrushSize === 'pixel'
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

    this.emitWorldEvent(
      isNatural && regionLabel
        ? `¡Un tornado se ha formado ${regionLabel}!`
        : '¡Un Tornado arrasa el territorio!',
      '#cbd5e1',
      cx + 0.5,
      cy + 0.5,
      true
    );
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

  private triggerEarthquake(
    cx: number,
    cy: number,
    isNatural = false,
    regionLabel?: string
  ): void {
    soundEngine.playEarthquakeRumble();

    // Heavy sustained screen shake (slightly softer for distant natural quakes)
    this.shakeIntensity = Math.max(this.shakeIntensity, isNatural ? 11.5 : 17.5);
    this.flashColor = '#fde68a';
    this.flashAlpha = isNatural ? 0.14 : 0.22;

    const faultLength = isNatural
      ? 48
      : this.activeBrushSize === 'pixel'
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
    this.emitWorldEvent(
      isNatural && regionLabel
        ? `¡Un terremoto sacudió la tierra ${regionLabel}!`
        : '¡Un fuerte Terremoto fracturó la tierra!',
      '#f59e0b',
      cx + 0.5,
      cy + 0.5,
      true
    );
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

    const { tiles, elevation, trees, lavaTemp, territory, greyGoo } = this.world;
    const rSq = radius * radius;
    const tool = this.activeTool;
    let changed = false;
    let steamSpawned = 0;

    if (tool === 'madness') {
      this.applyMadnessPowderAt(cx + 0.5, cy + 0.5, Math.max(2.6, radius));
      return;
    }
    if (tool === 'blessing_shield') {
      this.applyBlessingShieldAt(cx + 0.5, cy + 0.5, Math.max(2.8, radius));
      return;
    }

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
            if (greyGoo && greyGoo[idx] > 0) {
              greyGoo[idx] = 0;
              this.activeGreyGooCount = Math.max(0, this.activeGreyGooCount - 1);
              if (steamSpawned < 14) {
                this.spawnSteamBurst(x + 0.5, y + 0.5, 2);
                this.pushParticle({
                  kind: 'spark',
                  x: x + 0.5,
                  y: y + 0.5,
                  vx: (Math.random() - 0.5) * 7,
                  vy: -3 - Math.random() * 5,
                  gravity: 10,
                  life: 0,
                  maxLife: 0.25,
                  color: '#7dd3fc',
                  size: 0.9,
                });
                steamSpawned++;
              }
              soundEngine.playSteamHiss();
              changed = true;
            }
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
            } else if (prevTile === TileType.ENCHANTED && trees[idx] === 0) {
              if (Math.random() < (radius === 0 ? 0.45 : 0.06)) {
                trees[idx] = 1 + Math.floor(Math.random() * 3);
                changed = true;
              }
            } else if (prevTile === TileType.SWAMP && trees[idx] === 0) {
              if (Math.random() < (radius === 0 ? 0.45 : 0.05)) {
                trees[idx] = 1 + Math.floor(Math.random() * 2);
                changed = true;
              }
            }
            break;
          }

          case 'biome_enchanted': {
            if (
              prevTile === TileType.DEEP_WATER ||
              prevTile === TileType.SHALLOW_WATER ||
              prevTile === TileType.LAVA
            ) {
              break;
            }
            this.extinguishTile(idx);
            if (prevTile !== TileType.ENCHANTED) {
              tiles[idx] = TileType.ENCHANTED;
              if (elevation[idx] < 126) elevation[idx] = 138;
              trees[idx] = Math.random() < 0.34 ? 1 + Math.floor(Math.random() * 3) : 0;
              changed = true;
            } else if (trees[idx] === 0 && Math.random() < (radius === 0 ? 0.5 : 0.08)) {
              trees[idx] = 1 + Math.floor(Math.random() * 3);
              changed = true;
            }
            break;
          }

          case 'biome_corrupt': {
            if (
              prevTile === TileType.DEEP_WATER ||
              prevTile === TileType.SHALLOW_WATER ||
              prevTile === TileType.LAVA
            ) {
              break;
            }
            this.extinguishTile(idx);
            if (territory[idx] > 0) {
              territory[idx] = 0;
              this.territoryDirty = true;
            }
            if (prevTile !== TileType.CORRUPT) {
              tiles[idx] = TileType.CORRUPT;
              if (elevation[idx] < 126) elevation[idx] = 136;
              trees[idx] = Math.random() < 0.22 ? 1 + Math.floor(Math.random() * 2) : 0;
              changed = true;
            }
            break;
          }

          case 'biome_infernal': {
            if (
              prevTile === TileType.DEEP_WATER ||
              prevTile === TileType.SHALLOW_WATER ||
              prevTile === TileType.LAVA
            ) {
              break;
            }
            this.extinguishTile(idx);
            if (territory[idx] > 0) {
              territory[idx] = 0;
              this.territoryDirty = true;
            }
            if (prevTile !== TileType.INFERNAL) {
              tiles[idx] = TileType.INFERNAL;
              if (elevation[idx] < 126) elevation[idx] = 140;
              trees[idx] = Math.random() < 0.18 ? 1 + Math.floor(Math.random() * 2) : 0;
              changed = true;
            }
            break;
          }

          case 'biome_desert': {
            if (
              prevTile === TileType.DEEP_WATER ||
              prevTile === TileType.SHALLOW_WATER ||
              prevTile === TileType.LAVA
            ) {
              break;
            }
            this.extinguishTile(idx);
            // Check if adjacent to shallow water so oasis palms naturally grow around water!
            const nearShallowWater =
              (y > 0 && tiles[idx - w] === TileType.SHALLOW_WATER) ||
              (y < h - 1 && tiles[idx + w] === TileType.SHALLOW_WATER) ||
              (x > 0 && tiles[idx - 1] === TileType.SHALLOW_WATER) ||
              (x < w - 1 && tiles[idx + 1] === TileType.SHALLOW_WATER);
            if (prevTile !== TileType.DESERT) {
              tiles[idx] = TileType.DESERT;
              if (elevation[idx] < 118) elevation[idx] = 128;
              if (nearShallowWater && Math.random() < 0.55) {
                trees[idx] = 3; // Oasis palm
              } else if (Math.random() < 0.085) {
                trees[idx] = 1 + Math.floor(Math.random() * 2); // Desert cactus
              } else {
                trees[idx] = 0;
              }
              changed = true;
            } else if (nearShallowWater && trees[idx] !== 3 && Math.random() < 0.25) {
              trees[idx] = 3;
              changed = true;
            }
            break;
          }

          case 'biome_swamp': {
            if (
              prevTile === TileType.DEEP_WATER ||
              prevTile === TileType.SHALLOW_WATER ||
              prevTile === TileType.LAVA
            ) {
              break;
            }
            this.extinguishTile(idx);
            if (prevTile !== TileType.SWAMP) {
              tiles[idx] = TileType.SWAMP;
              if (elevation[idx] < 122) elevation[idx] = 130;
              trees[idx] = Math.random() < 0.24 ? 1 + Math.floor(Math.random() * 2) : 0;
              changed = true;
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

          case 'grey_goo': {
            if (
              prevTile >= TileType.SAND &&
              prevTile !== TileType.LAVA &&
              greyGoo &&
              greyGoo[idx] === 0
            ) {
              greyGoo[idx] = 2;
              this.activeGreyGooCount++;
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
      if (tool === 'grey_goo') {
        soundEngine.playNanobotPulse();
        this.spawnBrushParticles(cx + 0.5, cy + 0.5, radius, tool);
      } else if (tool !== 'rain') {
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

    for (let i = this.world.volcanoes.length - 1; i >= 0; i--) {
      const v = this.world.volcanoes[i];
      if (v.remainingLife !== undefined) {
        v.remainingLife -= 0.24;
        if (v.remainingLife <= 0) {
          // Temporary natural volcano cools back into stone mountain with white steam!
          for (let dy = -2; dy <= 2; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              const vx = v.x + dx;
              const vy = v.y + dy;
              if (vx < 1 || vx >= w - 1 || vy < 1 || vy >= h - 1) continue;
              const cIdx = vy * w + vx;
              if (tiles[cIdx] === TileType.LAVA) {
                tiles[cIdx] = TileType.MOUNTAIN;
                elevation[cIdx] = 205;
                lavaTemp[cIdx] = 0;
                dirtyMinX = Math.min(dirtyMinX, vx);
                dirtyMaxX = Math.max(dirtyMaxX, vx);
                dirtyMinY = Math.min(dirtyMinY, vy);
                dirtyMaxY = Math.max(dirtyMaxY, vy);
              }
            }
          }
          this.spawnSteamBurst(v.x + 0.5, v.y + 0.5, 8);
          if (this.isNearCamera(v.x, v.y, 90)) {
            soundEngine.playSteamHiss();
          }
          this.world.volcanoes.splice(i, 1);
          continue;
        }
      }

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
      if (this.crabzilla) {
        this.updateCrabzilla(dt);
      } else {
        let moveX = 0;
        let moveY = 0;
        if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) moveY -= 1;
        if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) moveY += 1;
        if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) moveX -= 1;
        if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) moveX += 1;

        if (moveX !== 0 || moveY !== 0) {
          this.cameraFocusTarget = null;
          const len = Math.hypot(moveX, moveY);
          const speedTilesPerSec = Math.max(18, 420 / this.camera.zoom);
          this.camera.x += (moveX / len) * speedTilesPerSec * dt;
          this.camera.y += (moveY / len) * speedTilesPerSec * dt;
          this.clampCamera();
        } else if (this.cameraFocusTarget) {
          const dx = this.cameraFocusTarget.x - this.camera.x;
          const dy = this.cameraFocusTarget.y - this.camera.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 0.25) {
            this.camera.x = this.cameraFocusTarget.x;
            this.camera.y = this.cameraFocusTarget.y;
            this.cameraFocusTarget = null;
          } else {
            const blend = 1 - Math.exp(-9.5 * dt);
            this.camera.x += dx * blend;
            this.camera.y += dy * blend;
          }
          this.clampCamera();
        }
      }

      if (this.coinFlashTimer > 0) {
        this.coinFlashTimer = Math.max(0, this.coinFlashTimer - dt);
      }

      if (this.magnetActive && this.isPainting && this.activeTool === 'divine_magnet') {
        this.updateDivineMagnet(dt);
      }

      if (this.eventPing) {
        this.eventPing.life += dt;
        if (this.eventPing.life >= this.eventPing.maxLife) {
          this.eventPing = null;
        }
      }

      if (
        !this.crabzilla &&
        this.isPainting &&
        (this.activeTool === 'rain' ||
          this.activeTool === 'fire' ||
          this.activeTool === 'madness' ||
          this.activeTool === 'blessing_shield' ||
          this.activeTool === 'grey_goo') &&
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

      // Update civilizations & creatures/monsters (respects autoWars & rebellions World Laws)
      this.civSim.update(
        this.world,
        dt,
        this.simSpeed,
        this.yearFloat,
        this.civCallbacks,
        this.worldLaws.autoWars,
        this.worldLaws.rebellions
      );
      this.creatureSim.update(this.world, dt, this.simSpeed, this.creatureCallbacks);
      if (this.crashingUfos.length > 0) {
        this.updateCrashingUfos(dt);
      }

      if (this.simSpeed > 0) {
        const waterRate = this.simSpeed === 1 ? 1 : this.simSpeed === 2 ? 1.45 : 2.15;
        this.waterTime += dt * waterRate;
        this.updateClouds(dt * waterRate, true);
        this.yearFloat += dt * 0.42 * this.simSpeed;

        // Automatic Natural Disasters & Wild Threats scheduler
        this.updateNaturalDisasters();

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

        if (this.activeGreyGooCount > 0) {
          this.greyGooTickAccum += dt * simScale;
          if (this.greyGooTickAccum >= 0.17) {
            this.greyGooTickAccum = 0;
            this.stepGreyGooSimulation();
          }
        }

        // Special biomes live simulation (Corrupt skeleton revivals, Infernal Demons, Enchanted spores)
        this.updateSpecialBiomes(dt, simScale);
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

    this.minimapAccum += dt;
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.5) {
      this.hudEmitAccum = 0;
      this.emitHudSnapshot(false);
    }
  }

  private emitHudSnapshot(force = false): void {
    const w = this.world.width;
    const h = this.world.height;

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

    const year = Math.floor(this.yearFloat);
    const totalPopulation = this.world.entities.length + embarkedPop;
    const kingdomCount = this.world.kingdoms.length;
    const hasNewEvents = this.pendingEvents.length > 0;
    const crabzillaActive = Boolean(this.crabzilla);
    const inspKey = inspection
      ? `${inspection.kind}:${inspection.id}:${inspection.hp}:${inspection.population}:${inspection.wood}:${inspection.enemyNames.length}:${inspection.kills ?? 0}:${inspection.isKing ? 1 : 0}:${inspection.traits?.length ?? 0}:${inspection.loyalty ?? 100}:${inspection.allianceName ?? ''}:${inspection.kingId ?? 0}`
      : 'none';
    const nextKey = `${year}|${totalPopulation}|${kingdomCount}|${w}x${h}|${this.world.worldAge}|${this.world.ageLocked ? 1 : 0}|${crabzillaActive ? 1 : 0}|${inspKey}`;

    if (!force && !hasNewEvents && nextKey === this.lastHudKey) {
      return;
    }
    this.lastHudKey = nextKey;

    const newEvents = hasNewEvents ? this.pendingEvents.splice(0, this.pendingEvents.length) : undefined;

    this.onHudUpdate({
      fps: this.currentFps,
      year,
      zoomPercent: Math.round((this.camera.zoom / 6) * 100),
      hoverX: -1,
      hoverY: -1,
      hoverTile: null,
      hoverKingdomName: null,
      landPercent: this.landPercent,
      treeCount: this.treeCount,
      fireCount: this.activeFireCount,
      totalPopulation,
      kingdomCount,
      worldWidth: w,
      worldHeight: h,
      worldSizeId: this.world.sizeId,
      worldAge: this.world.worldAge,
      ageLocked: this.world.ageLocked,
      inspection,
      newEvents,
      titanActive: crabzillaActive,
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

    // 4b. Flying Dragons & Alien UFOs (soaring above trees, houses, and mountains) + Controllable Crabzilla
    if (this.crabzilla) {
      this.drawCrabzilla(ctx, originX, originY);
    }
    if (this.world.creatures.length > 0) {
      this.drawFlyingDragons(ctx, originX, originY);
    }
    if (this.world.creatures.length > 0 || this.crashingUfos.length > 0) {
      this.drawFlyingUfos(ctx, originX, originY);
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

    // 6. Shockwaves & Event Focus Ping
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

    if (this.eventPing) {
      const ep = this.eventPing;
      const t = ep.life / ep.maxLife;
      const pulse = (t * 2.2) % 1;
      const fade = Math.max(0, 1 - t);
      const sx = Math.round(originX + ep.x * this.camera.zoom);
      const sy = Math.round(originY + ep.y * this.camera.zoom);
      const r = Math.max(10, Math.round((2 + pulse * 8.5) * this.camera.zoom));

      ctx.save();
      ctx.globalAlpha = fade * (1 - pulse * 0.65);
      ctx.strokeStyle = '#090d14';
      ctx.lineWidth = 4;
      ctx.strokeRect(sx - r, sy - r, r * 2, r * 2);
      ctx.strokeStyle = ep.color;
      ctx.lineWidth = 2;
      ctx.strokeRect(sx - r, sy - r, r * 2, r * 2);

      // Center crisp crosshair
      ctx.globalAlpha = fade;
      ctx.fillStyle = ep.color;
      ctx.fillRect(sx - 6, sy - 1, 12, 2);
      ctx.fillRect(sx - 1, sy - 6, 2, 12);
      ctx.restore();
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

    // 10. Screen Impact Flash & Infinity Coin Overlay
    if (this.flashAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
      ctx.restore();
    }

    if (this.coinFlashTimer > 0) {
      this.drawInfinityCoinOverlay(ctx);
    }

    // 10b. Active Divine Magnet Vortex Ring
    if (this.magnetActive && this.isPainting && this.activeTool === 'divine_magnet') {
      const mx = Math.round(originX + this.hoverWorldX * this.camera.zoom);
      const my = Math.round(originY + this.hoverWorldY * this.camera.zoom);
      const mr = Math.max(5.5, this.getBrushRadius() * 1.15) * this.camera.zoom;
      const pulse = 0.88 + Math.sin(this.fxTime * 10) * 0.12;
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.85;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(mx, my, mr * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.beginPath();
      ctx.arc(mx, my, mr * 0.65, 0, Math.PI * 2);
      ctx.fill();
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

    // 12. Interactive Minimap (throttled ~15 FPS when visible, 0 cost when hidden)
    if (this.phase === 'PLAYING' && this.minimapCanvas && this.minimapAccum >= 0.066) {
      this.minimapAccum = 0;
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

    // Highlight active bosses/disasters (dragons, UFOs, Crabzilla, tornadoes) as crisp pulsing pips
    const sx = cw / w;
    const sy = ch / h;
    for (let i = 0; i < this.world.creatures.length; i++) {
      const cr = this.world.creatures[i];
      if (cr.kind === 'dragon' || cr.kind === 'ufo') {
        const px = Math.round(cr.x * sx);
        const py = Math.round(cr.y * sy);
        mCtx.fillStyle = '#090d14';
        mCtx.fillRect(px - 2, py - 2, 5, 5);
        mCtx.fillStyle = cr.kind === 'ufo' ? '#4ade80' : '#ff7b1c';
        mCtx.fillRect(px - 1, py - 1, 3, 3);
      }
    }
    if (this.crabzilla) {
      const px = Math.round(this.crabzilla.x * sx);
      const py = Math.round(this.crabzilla.y * sy);
      mCtx.fillStyle = '#090d14';
      mCtx.fillRect(px - 3, py - 3, 7, 7);
      mCtx.fillStyle = '#ef4444';
      mCtx.fillRect(px - 2, py - 2, 5, 5);
      mCtx.fillStyle = '#fde047';
      mCtx.fillRect(px - 1, py - 1, 3, 3);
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
            const shieldScale = target.shieldTimer && target.shieldTimer > 0 ? 0.5 : 1.0;
            target.hp -= a.damage * armorScale * shieldScale;
            target.hitFlash = 1;
            const len = Math.hypot(a.vx, a.vy) || 1;
            target.vx += (a.vx / len) * 2.4;
            target.vy += (a.vy / len) * 2.4;
            this.civCallbacks.onCombatSparks(target.x, target.y, a.color, '#ffffff');
            if (target.hp <= 0) {
              this.civSim.recordKillByEntityId(this.world, a.attackerEntityId, this.civCallbacks);
              this.handleUnitDiedAt(target.x, target.y);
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
              cr.kind === 'dragon' || cr.kind === 'ufo' ? cr.y - 1.5 : cr.y,
              a.color,
              '#ffffff'
            );
            if (cr.hp <= 0) {
              this.civSim.recordKillByEntityId(this.world, a.attackerEntityId, this.civCallbacks);
              if (cr.kind === 'dragon') {
                this.emitWorldEvent('¡Un Dragón ha sido derrotado!', '#f8d264', cr.x, cr.y);
              } else if (cr.kind === 'ufo') {
                this.spawnCrashingUfo(cr.x, cr.y);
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
      const isLifted = this.magnetUnitIds.has(u.id);
      const liftPx = isLifted
        ? Math.round(z * (1.25 + Math.sin(this.fxTime * 8 + u.id) * 0.22))
        : 0;
      const bob =
        (Math.abs(stepOsc) > 0.55 && !isLifted ? -Math.max(1, Math.round(px * 0.45)) : 0) - liftPx;

      // 3x4 pixel sprite anchored at bottom center (Dwarves stockier; Giants 1px taller!)
      const isDwarf = u.race === 'dwarf';
      const isGiant = Boolean(u.traits && u.traits.includes('giant'));
      const isBlessed = Boolean(u.traits && u.traits.includes('blessed'));
      const isKing = Boolean(u.isKing);
      const hasShield = Boolean(u.shieldTimer && u.shieldTimer > 0);
      const isMad = Boolean(u.madness);
      const giantExtraH = isGiant ? px : 0;
      const bodyW = isDwarf
        ? px * 3 + Math.max(1, Math.floor(px * 0.5))
        : isGiant
        ? px * 3 + Math.max(1, Math.floor(px * 0.45))
        : px * 3;
      const spriteH = (isDwarf ? Math.round(px * 3.5) : px * 4) + giantExtraH;
      const left = sx - Math.floor(bodyW / 2);
      const top = sy - spriteH + bob;

      // Inspected highlight ring
      if (this.inspectedTarget?.kind === 'unit' && this.inspectedTarget.id === u.id) {
        ctx.strokeStyle = '#f8d264';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(left - 2, top - (isKing ? px + 2 : 2), bodyW + 4, spriteH + (isKing ? px + 4 : 4));
      }

      // Ground shadow (stays on the ground even when lifted by Divine Magnet!)
      ctx.fillStyle = isLifted ? 'rgba(56, 189, 248, 0.35)' : 'rgba(6, 10, 16, 0.45)';
      ctx.fillRect(left, sy - Math.max(1, Math.floor(px * 0.4)), bodyW, Math.max(1, Math.floor(px * 0.7)));

      if (u.hitFlash > 0.2) {
        // White combat hit flash
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(left, top, bodyW, spriteH);
        continue;
      }

      // Row 0: Head
      const skinColor =
        u.race === 'orc' ? '#7cb342' : u.race === 'elf' ? '#fde4c8' : '#f2c59b';
      const headX = left + Math.floor((bodyW - px) / 2);
      ctx.fillStyle = skinColor;
      ctx.fillRect(headX, top, px, px);

      // Race & Role Headgear / Hair
      if (isDwarf) {
        ctx.fillStyle = u.role === 'soldier' ? '#cbd5e1' : '#94a3b8';
        ctx.fillRect(left + Math.floor(px * 0.7), top - Math.max(1, Math.floor(px * 0.45)), Math.round(px * 1.6), Math.max(1, Math.floor(px * 0.6)));
        if (u.role === 'soldier') {
          ctx.fillStyle = '#f59e0b';
          ctx.fillRect(headX, top - Math.max(1, Math.floor(px * 0.55)), px, Math.max(1, Math.floor(px * 0.4)));
        }
      } else if (u.role === 'soldier') {
        ctx.fillStyle = u.race === 'elf' ? '#34d399' : '#dce6f2';
        ctx.fillRect(headX, top - Math.max(1, Math.floor(px * 0.4)), px, Math.max(1, Math.floor(px * 0.55)));
      } else if (u.race === 'elf') {
        ctx.fillStyle = '#f7d86c';
        ctx.fillRect(headX, top, px, Math.max(1, Math.floor(px * 0.45)));
      }

      // Royal 2-pixel Golden Crown above the King's head!
      if (isKing) {
        const crownW = Math.max(2, px * 2);
        const crownH = Math.max(2, px);
        const crownX = sx - Math.floor(crownW / 2);
        const crownY = top - crownH - Math.max(1, Math.floor(px * 0.35));
        // Subtle dark base contrast line
        ctx.fillStyle = '#090d14';
        ctx.fillRect(crownX - 1, crownY + crownH - 1, crownW + 2, 2);
        // 2-pixel golden crown base & twin prongs
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(crownX, crownY + Math.floor(crownH * 0.45), crownW, Math.max(1, Math.ceil(crownH * 0.55)));
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(crownX, crownY, Math.max(1, Math.floor(crownW * 0.4)), Math.max(1, Math.floor(crownH * 0.6)));
        ctx.fillRect(crownX + crownW - Math.max(1, Math.floor(crownW * 0.4)), crownY, Math.max(1, Math.floor(crownW * 0.4)), Math.max(1, Math.floor(crownH * 0.6)));
      }

      // Rows 1 & 2: Torso & Tunic (in Kingdom color; Giants have +1px taller torso)
      const torsoH = Math.round(px * (isDwarf ? 1.7 : 2)) + giantExtraH;
      ctx.fillStyle = kColor;
      ctx.fillRect(left, top + px, bodyW, torsoH);
      // Subtle center highlight pixel on chest
      ctx.fillStyle = isBlessed ? 'rgba(248,210,100,0.48)' : 'rgba(255,255,255,0.22)';
      ctx.fillRect(headX, top + px, px, px);

      // Signature thick Dwarf beard cascading over chest!
      if (isDwarf) {
        ctx.fillStyle = (u.id & 1) === 0 ? '#d97706' : '#b45309';
        ctx.fillRect(left + Math.floor(px * 0.6), top + Math.round(px * 0.75), Math.round(px * 1.8), Math.round(px * 1.15));
      }

      // Soldier Weapons: Elf Bow vs Dwarf Battleaxe vs Human/Orc Sword
      if (u.role === 'soldier') {
        const wepX = u.facing > 0 ? left + bodyW : left - px;
        if (u.race === 'elf') {
          ctx.fillStyle = '#d97706';
          ctx.fillRect(wepX, top + Math.floor(px * 0.5), Math.max(1, Math.floor(px * 0.7)), Math.round(px * 2.1) + giantExtraH);
          ctx.fillStyle = '#fde047';
          ctx.fillRect(wepX + (u.facing > 0 ? -Math.floor(px * 0.3) : Math.floor(px * 0.5)), top + px, Math.max(1, Math.floor(px * 0.5)), Math.max(1, Math.floor(px * 0.6)));
        } else if (isDwarf) {
          ctx.fillStyle = '#78350f';
          ctx.fillRect(wepX, top + px, Math.max(1, Math.floor(px * 0.6)), Math.round(px * 1.8) + giantExtraH);
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(wepX - Math.floor(px * 0.25), top + Math.floor(px * 0.5), Math.max(2, Math.round(px * 1.1)), Math.max(1, Math.round(px * 0.9)));
        } else {
          ctx.fillStyle = '#e8f1fa';
          ctx.fillRect(wepX, top + px, px, px + Math.max(1, Math.floor(px * 0.5)) + giantExtraH);
        }
      }

      // Row 3: Animated walking legs (alternating pixel feet)
      const legY = top + px + torsoH;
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

      // Temporary Divine Shield golden protective halo
      if (hasShield) {
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
        ctx.lineWidth = Math.max(1, Math.floor(px * 0.45));
        ctx.strokeRect(left - 1, top - 1, bodyW + 2, spriteH + 2);
      }

      // Madness Powder floating purple pixels above head!
      if (isMad) {
        const flick = Math.floor(this.fxTime * 10 + u.id) & 1;
        const madY = top - Math.max(2, px * (isKing ? 2 : 1)) - Math.max(1, Math.floor(px * 0.6));
        const dotS = Math.max(1, Math.round(px * 0.75));
        ctx.fillStyle = flick === 0 ? '#e879f9' : '#a855f7';
        ctx.fillRect(sx - dotS - 1, madY, dotS, dotS);
        ctx.fillStyle = flick === 0 ? '#a855f7' : '#f0abfc';
        ctx.fillRect(sx + 1, madY - (flick === 0 ? 1 : 0), dotS, dotS);
      }
    }
  }

  private isNearCamera(tx: number, ty: number, maxDist: number): boolean {
    return Math.hypot(tx - this.camera.x, ty - this.camera.y) <= maxDist;
  }

  private getRegionLabel(x: number, y: number): string {
    const nx = x / Math.max(1, this.world.width);
    const ny = y / Math.max(1, this.world.height);
    const vert = ny < 0.34 ? 'norte' : ny > 0.66 ? 'sur' : '';
    const horiz = nx < 0.34 ? 'oeste' : nx > 0.66 ? 'este' : '';
    if (vert && horiz) {
      if (vert === 'norte' && horiz === 'este') return 'en el noreste';
      if (vert === 'norte' && horiz === 'oeste') return 'en el noroeste';
      if (vert === 'sur' && horiz === 'este') return 'en el sureste';
      return 'en el suroeste';
    }
    if (vert) return `en el ${vert}`;
    if (horiz) return `en el ${horiz}`;
    return 'en el centro del mundo';
  }

  private scheduleNextDisasterYear(fromYear: number, respectGrace = false): void {
    const base = respectGrace ? Math.max(15, fromYear) : fromYear;
    const intensity = this.worldLaws.disasterIntensity;
    if (intensity === 'rare') {
      this.nextDisasterYear =
        base + (respectGrace && fromYear < 15 ? 12 + Math.random() * 14 : 38 + Math.random() * 17);
    } else if (intensity === 'chaos') {
      this.nextDisasterYear =
        base + (respectGrace && fromYear < 15 ? 1.5 + Math.random() * 3.5 : 6 + Math.random() * 5);
    } else {
      // Normal: balanced pacing so civilizations have time to thrive & rebuild
      this.nextDisasterYear =
        base + (respectGrace && fromYear < 15 ? 3 + Math.random() * 8 : 18 + Math.random() * 10);
    }
  }

  private pickNaturalDisasterSite(
    mode: 'any_land' | 'mountain' | 'isolated_land'
  ): { x: number; y: number } | null {
    const w = this.world.width;
    const h = this.world.height;
    const marginX = Math.max(8, Math.floor(w * 0.06));
    const marginY = Math.max(8, Math.floor(h * 0.06));
    const { tiles, territory } = this.world;

    let fallback: { x: number; y: number } | null = null;
    for (let attempt = 0; attempt < 150; attempt++) {
      const tx = marginX + Math.floor(Math.random() * Math.max(1, w - marginX * 2));
      const ty = marginY + Math.floor(Math.random() * Math.max(1, h - marginY * 2));
      const t = tiles[ty * w + tx] as TileType;
      const isWater = t === TileType.DEEP_WATER || t === TileType.SHALLOW_WATER || t === TileType.LAVA;
      if (isWater) continue;

      if (!fallback) fallback = { x: tx, y: ty };

      if (mode === 'mountain') {
        if (t === TileType.MOUNTAIN || t === TileType.SNOW) {
          return { x: tx, y: ty };
        }
      } else if (mode === 'isolated_land') {
        const isHabitable =
          t === TileType.GRASS ||
          t === TileType.FOREST ||
          t === TileType.SOIL ||
          t === TileType.SAND ||
          t === TileType.ROAD;
        if (!isHabitable) continue;
        // Prefer unclaimed or border zone away from kingdom capitals so outbreaks build naturally
        if (territory[ty * w + tx] === 0) {
          return { x: tx, y: ty };
        }
      } else {
        return { x: tx, y: ty };
      }
    }
    return fallback;
  }

  private updateNaturalDisasters(): void {
    if (!this.worldLaws.autoDisasters) return;
    // Enforce confirmed 15-year grace period on new worlds
    if (this.yearFloat < 15) return;
    if (this.yearFloat < this.nextDisasterYear) return;

    this.scheduleNextDisasterYear(this.yearFloat, false);
    this.triggerNaturalDisaster();
  }

  private triggerNaturalDisaster(): void {
    type NaturalEventKind = 'meteor' | 'tornado' | 'earthquake' | 'volcano' | 'dragon' | 'zombie';
    const pool: Array<{ kind: NaturalEventKind; weight: number }> = [
      { kind: 'meteor', weight: 22 },
      { kind: 'tornado', weight: 24 },
      { kind: 'earthquake', weight: 20 },
      { kind: 'volcano', weight: 18 },
    ];

    if (this.worldLaws.naturalMonsters) {
      let dragonCount = 0;
      let zombieCount = 0;
      for (let i = 0; i < this.world.creatures.length; i++) {
        const k = this.world.creatures[i].kind;
        if (k === 'dragon') dragonCount++;
        else if (k === 'zombie') zombieCount++;
      }
      if (dragonCount < 2) {
        pool.push({ kind: 'dragon', weight: 14 });
      }
      if (zombieCount < 10) {
        pool.push({ kind: 'zombie', weight: 14 });
      }
    }

    let totalW = 0;
    for (let i = 0; i < pool.length; i++) totalW += pool[i].weight;
    let roll = Math.random() * totalW;
    let chosen: NaturalEventKind = 'tornado';
    for (let i = 0; i < pool.length; i++) {
      roll -= pool[i].weight;
      if (roll <= 0) {
        chosen = pool[i].kind;
        break;
      }
    }

    if (chosen === 'meteor') {
      const site = this.pickNaturalDisasterSite('any_land');
      if (!site) return;
      this.launchMeteor(site.x, site.y, true, this.getRegionLabel(site.x, site.y));
    } else if (chosen === 'tornado') {
      const site = this.pickNaturalDisasterSite('any_land');
      if (!site) return;
      this.spawnTornado(site.x, site.y, true, this.getRegionLabel(site.x, site.y));
    } else if (chosen === 'earthquake') {
      const site = this.pickNaturalDisasterSite('any_land');
      if (!site) return;
      this.triggerEarthquake(site.x, site.y, true, this.getRegionLabel(site.x, site.y));
    } else if (chosen === 'volcano') {
      const site = this.pickNaturalDisasterSite('mountain');
      if (!site) return;
      this.createVolcano(site.x, site.y, true, this.getRegionLabel(site.x, site.y));
    } else if (chosen === 'dragon') {
      const site = this.pickNaturalDisasterSite('mountain');
      if (!site) return;
      const spawned = this.creatureSim.spawnCreatureAt(
        this.world,
        'dragon',
        site.x,
        site.y,
        1,
        1,
        this.creatureCallbacks,
        true
      );
      if (spawned > 0) {
        const region = this.getRegionLabel(site.x, site.y);
        this.emitWorldEvent(
          `¡Un Dragón errante descendió desde las montañas ${region}!`,
          '#f97316',
          site.x + 0.5,
          site.y + 0.5,
          true
        );
      }
    } else if (chosen === 'zombie') {
      const site = this.pickNaturalDisasterSite('isolated_land');
      if (!site) return;
      const count = 2 + Math.floor(Math.random() * 2); // 2-3 zombies
      const spawned = this.creatureSim.spawnCreatureAt(
        this.world,
        'zombie',
        site.x,
        site.y,
        count,
        3.5,
        this.creatureCallbacks,
        true
      );
      if (spawned > 0) {
        const region = this.getRegionLabel(site.x, site.y);
        this.emitWorldEvent(
          `¡Un brote de Zombis surgió ${region}!`,
          '#84cc16',
          site.x + 0.5,
          site.y + 0.5,
          true
        );
      }
    }
  }

  /** Queues a delayed Skeleton revival whenever a living unit perishes on Corrupt ground. */
  private handleUnitDiedAt(x: number, y: number): void {
    const tx = Math.max(0, Math.min(this.world.width - 1, Math.floor(x)));
    const ty = Math.max(0, Math.min(this.world.height - 1, Math.floor(y)));
    const tile = this.world.tiles[ty * this.world.width + tx] as TileType;
    if (tile !== TileType.CORRUPT) return;
    if (this.corruptRevivals.length >= 24) return;

    this.corruptRevivals.push({
      x,
      y,
      timer: 2.3 + Math.random() * 1.1,
    });

    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2;
      this.pushParticle({
        kind: 'paint',
        x,
        y,
        vx: Math.cos(a) * (1.2 + Math.random() * 2.4),
        vy: -1.8 - Math.random() * 2.6,
        gravity: 3,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.25,
        color: i % 2 === 0 ? '#a855f7' : '#d8b4fe',
        size: 0.85,
      });
    }
  }

  /**
   * Drives special biome behaviors outside React:
   * - Corrupt soil revives fallen units into hostile Skeletons after ~2.5s
   * - Infernal biome occasionally spawns fire-wielding Demons (low cap, respects naturalMonsters)
   * - Enchanted biome drifts floating golden spores; Infernal rises warm embers
   */
  private updateSpecialBiomes(dt: number, simScale: number): void {
    const effDt = dt * simScale;

    if (this.demonBannerCooldown > 0) {
      this.demonBannerCooldown = Math.max(0, this.demonBannerCooldown - effDt);
    }

    // 1. Tick Corrupt biome skeleton revivals
    for (let i = this.corruptRevivals.length - 1; i >= 0; i--) {
      const rev = this.corruptRevivals[i];
      rev.timer -= effDt;
      if (rev.timer <= 0) {
        this.corruptRevivals.splice(i, 1);
        const sx = Math.max(2, Math.min(this.world.width - 3, Math.floor(rev.x)));
        const sy = Math.max(2, Math.min(this.world.height - 3, Math.floor(rev.y)));
        if (this.world.tiles[sy * this.world.width + sx] === TileType.CORRUPT) {
          this.creatureSim.spawnCreatureAt(
            this.world,
            'skeleton',
            sx,
            sy,
            1,
            0,
            this.creatureCallbacks,
            true
          );
        }
      }
    }

    // 2. Balanced Demon spawning from Infernal biome (low simultaneous cap, respects World Law)
    this.infernalSpawnAccum += effDt;
    if (this.infernalSpawnAccum >= 10.5) {
      this.infernalSpawnAccum = 0;
      if (this.worldLaws.naturalMonsters) {
        let demonCount = 0;
        for (let i = 0; i < this.world.creatures.length; i++) {
          if (this.world.creatures[i].kind === 'demon') demonCount++;
        }
        if (demonCount < 8) {
          const w = this.world.width;
          const h = this.world.height;
          const tiles = this.world.tiles;
          for (let attempt = 0; attempt < 42; attempt++) {
            const rx = 3 + Math.floor(Math.random() * (w - 6));
            const ry = 3 + Math.floor(Math.random() * (h - 6));
            if (tiles[ry * w + rx] === TileType.INFERNAL) {
              const showBanner = this.demonBannerCooldown <= 0;
              const spawned = this.creatureSim.spawnCreatureAt(
                this.world,
                'demon',
                rx,
                ry,
                1,
                0,
                this.creatureCallbacks,
                !showBanner
              );
              if (spawned > 0 && showBanner) {
                this.demonBannerCooldown = 48;
              }
              break;
            }
          }
        }
      }
    }

    // 3. Ambient floating golden spores on Enchanted tiles & warm embers on Infernal tiles (viewport-scoped)
    this.biomeAmbientAccum += dt;
    if (this.biomeAmbientAccum >= 0.22) {
      this.biomeAmbientAccum = 0;
      const w = this.world.width;
      const h = this.world.height;
      const halfW = this.viewW / (2 * Math.max(0.5, this.camera.zoom));
      const halfH = this.viewH / (2 * Math.max(0.5, this.camera.zoom));
      const minX = Math.max(1, Math.floor(this.camera.x - halfW));
      const maxX = Math.min(w - 2, Math.ceil(this.camera.x + halfW));
      const minY = Math.max(1, Math.floor(this.camera.y - halfH));
      const maxY = Math.min(h - 2, Math.ceil(this.camera.y + halfH));
      const spanX = Math.max(1, maxX - minX);
      const spanY = Math.max(1, maxY - minY);
      const tiles = this.world.tiles;

      let emitted = 0;
      for (let s = 0; s < 16 && emitted < 3; s++) {
        const tx = minX + Math.floor(Math.random() * spanX);
        const ty = minY + Math.floor(Math.random() * spanY);
        const t = tiles[ty * w + tx] as TileType;
        if (t === TileType.ENCHANTED) {
          this.pushParticle({
            kind: 'spark',
            x: tx + Math.random(),
            y: ty + Math.random(),
            vx: (Math.random() - 0.5) * 1.1,
            vy: -1.1 - Math.random() * 1.4,
            gravity: -0.6,
            life: 0,
            maxLife: 0.95 + Math.random() * 0.75,
            color: Math.random() > 0.35 ? '#fde047' : '#fef08a',
            size: 0.75,
          });
          emitted++;
        } else if (t === TileType.INFERNAL && Math.random() < 0.45) {
          this.pushParticle({
            kind: 'ember',
            x: tx + Math.random(),
            y: ty + Math.random(),
            vx: (Math.random() - 0.5) * 1.5,
            vy: -1.8 - Math.random() * 2.2,
            gravity: -1.2,
            life: 0,
            maxLife: 0.55 + Math.random() * 0.45,
            color: Math.random() > 0.4 ? '#f97316' : '#fde047',
            size: 0.7,
          });
          emitted++;
        }
      }
    }
  }

  private applyCloudRainAt(cx: number, cy: number, radius: number): void {
    const w = this.world.width;
    const h = this.world.height;
    const rCeil = Math.ceil(radius);
    const minX = Math.max(0, cx - rCeil);
    const maxX = Math.min(w - 1, cx + rCeil);
    const minY = Math.max(0, cy - rCeil);
    const maxY = Math.min(h - 1, cy + rCeil);
    if (minX > maxX || minY > maxY) return;

    const { tiles, elevation, trees } = this.world;
    let changed = false;
    let steamSpawned = 0;

    for (let y = minY; y <= maxY; y++) {
      const row = y * w;
      for (let x = minX; x <= maxX; x++) {
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > radius * radius) continue;
        const idx = row + x;
        const t = tiles[idx] as TileType;

        if (this.world.greyGoo && this.world.greyGoo[idx] > 0) {
          this.world.greyGoo[idx] = 0;
          this.activeGreyGooCount = Math.max(0, this.activeGreyGooCount - 1);
          changed = true;
        }

        if (this.extinguishTile(idx)) {
          if (steamSpawned < 3) {
            this.spawnSteamBurst(x + 0.5, y + 0.5, 1);
            steamSpawned++;
          }
          changed = true;
        }

        if (t === TileType.WASTELAND && Math.random() < 0.08) {
          tiles[idx] = TileType.SOIL;
          if (elevation[idx] < 126) elevation[idx] = 136;
          changed = true;
        } else if (
          (t === TileType.SAND || t === TileType.SOIL || t === TileType.ASH) &&
          Math.random() < 0.055
        ) {
          tiles[idx] = TileType.GRASS;
          if (elevation[idx] < 126) elevation[idx] = 136;
          changed = true;
        } else if (
          (t === TileType.GRASS || (t === TileType.FOREST && trees[idx] === 0)) &&
          Math.random() < 0.012
        ) {
          tiles[idx] = TileType.FOREST;
          trees[idx] = 1 + Math.floor(Math.random() * 3);
          changed = true;
        }
      }
    }

    if (changed) {
      this.renderer.bakeRegion(this.world, minX, minY, maxX, maxY);
    }
  }

  private updateClouds(dt: number, allowWeatherEffects = false): void {
    const w = this.world.width;
    const h = this.world.height;
    const weatherOn = allowWeatherEffects && this.worldLaws.dynamicWeather;

    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      c.x += c.speed * dt;
      if (c.flashTimer > 0) c.flashTimer = Math.max(0, c.flashTimer - dt);

      if (c.x > w + 26) {
        c.x = -26;
        c.y = 6 + Math.random() * Math.max(16, h - 18);
        c.kind = this.pickCloudKind();
        c.speed = (c.kind === 'storm' ? 1.65 : 1.1) + Math.random() * 1.35;
        c.lightningTimer = 3.5 + Math.random() * 5.5;
        c.flashTimer = 0;
        continue;
      }

      if (!weatherOn || c.kind === 'fair') continue;

      const basePuff = c.puffs[0];
      const centerX = Math.floor(c.x + basePuff.dx + basePuff.w * 0.5);
      const centerY = Math.floor(c.y + basePuff.dy + basePuff.h + 2.5);
      if (centerX < 2 || centerX >= w - 2 || centerY < 2 || centerY >= h - 2) continue;

      // Animated pixel raindrops falling beneath rain/storm clouds
      if (this.particles.length < MAX_PARTICLES - 25 && Math.random() < (c.kind === 'storm' ? 0.55 : 0.34)) {
        const rx = c.x + basePuff.dx + Math.random() * basePuff.w;
        const ry = c.y + basePuff.dy + basePuff.h * 0.7;
        this.pushParticle({
          kind: 'rain',
          x: rx,
          y: ry,
          vx: -1.8,
          vy: c.kind === 'storm' ? 24 : 18,
          gravity: 16,
          life: 0,
          maxLife: 0.32 + Math.random() * 0.14,
          color: c.kind === 'storm' ? '#7dd3fc' : '#bae6fd',
          size: 0.9,
        });
      }

      // Periodically water terrain under the cloud
      c.rainAccum += dt;
      const rainInterval = c.kind === 'storm' ? 0.28 : 0.42;
      if (c.rainAccum >= rainInterval) {
        c.rainAccum = 0;
        const dropX = Math.max(1, Math.min(w - 2, Math.floor(c.x + basePuff.dx + Math.random() * basePuff.w)));
        const dropY = Math.max(1, Math.min(h - 2, centerY + Math.floor((Math.random() - 0.5) * 4)));
        this.applyCloudRainAt(dropX, dropY, c.kind === 'storm' ? 3.2 : 2.6);
      }

      // Storm clouds occasionally discharge natural lightning onto land below!
      if (c.kind === 'storm') {
        c.lightningTimer -= dt;
        if (c.lightningTimer <= 0) {
          c.lightningTimer = 4.5 + Math.random() * 6.0;
          const strikeX = Math.max(
            2,
            Math.min(w - 3, Math.floor(c.x + basePuff.dx + (0.2 + Math.random() * 0.6) * basePuff.w))
          );
          const strikeY = Math.max(2, Math.min(h - 3, centerY + Math.floor(Math.random() * 4)));
          const tile = this.world.tiles[strikeY * w + strikeX] as TileType;
          if (tile !== TileType.DEEP_WATER && tile !== TileType.SHALLOW_WATER) {
            c.flashTimer = 0.24;
            this.strikeLightning(strikeX, strikeY, true);
          }
        }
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
      const isStorm = c.kind === 'storm';
      const isRain = c.kind === 'rain';

      // Subtle cast shadow offset down-right
      ctx.fillStyle = isStorm
        ? 'rgba(6, 10, 18, 0.30)'
        : isRain
        ? 'rgba(8, 16, 28, 0.22)'
        : 'rgba(8, 16, 28, 0.14)';
      for (let j = 0; j < c.puffs.length; j++) {
        const p = c.puffs[j];
        const sx = Math.round(originX + (c.x + p.dx + 2.5) * z);
        const sy = Math.round(originY + (c.y + p.dy + 3.2) * z);
        ctx.fillRect(sx, sy, Math.round(p.w * z), Math.round(p.h * z));
      }

      // Main cloud body by weather type
      if (isStorm) {
        ctx.fillStyle =
          c.flashTimer > 0 ? 'rgba(186, 230, 253, 0.78)' : 'rgba(54, 66, 86, 0.74)';
      } else if (isRain) {
        ctx.fillStyle = 'rgba(132, 150, 174, 0.58)';
      } else {
        ctx.fillStyle = 'rgba(244, 250, 255, 0.36)';
      }

      for (let j = 0; j < c.puffs.length; j++) {
        const p = c.puffs[j];
        const sx = Math.round(originX + (c.x + p.dx) * z);
        const sy = Math.round(originY + (c.y + p.dy) * z);
        ctx.fillRect(sx, sy, Math.round(p.w * z), Math.round(p.h * z));
      }

      // Dark bottom underbelly for rain & storm clouds
      if (isRain || isStorm) {
        const basePuff = c.puffs[0];
        ctx.fillStyle = isStorm ? 'rgba(24, 32, 46, 0.56)' : 'rgba(71, 85, 105, 0.42)';
        ctx.fillRect(
          Math.round(originX + (c.x + basePuff.dx + 1) * z),
          Math.round(originY + (c.y + basePuff.dy + basePuff.h - 1) * z),
          Math.round((basePuff.w - 2) * z),
          Math.max(1, Math.round(z))
        );
      }

      // Top highlight strip
      ctx.fillStyle = isStorm
        ? c.flashTimer > 0
          ? 'rgba(240, 249, 255, 0.85)'
          : 'rgba(118, 136, 162, 0.35)'
        : isRain
        ? 'rgba(203, 213, 225, 0.35)'
        : 'rgba(255, 255, 255, 0.28)';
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

      // Color swatch pip on left (plus subtle alliance diamond dot when allied)
      ctx.fillStyle = k.color;
      ctx.fillRect(bx + 3, by + 4, 4, boxH - 8);
      if (k.allianceId !== undefined) {
        const alliance = this.civSim.getAlliance(this.world, k.allianceId);
        if (alliance) {
          ctx.fillStyle = alliance.color;
          ctx.fillRect(bx + 3, by + 2, 4, 2);
        }
      }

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
      if (c.kind === 'dragon' || c.kind === 'ufo') continue;

      const sx = Math.round(originX + c.x * z);
      const sy = Math.round(originY + c.y * z);
      if (sx < -24 || sx > this.viewW + 24 || sy < -24 || sy > this.viewH + 24) continue;

      const stepOsc = Math.sin(c.animPhase);
      const isLifted = this.magnetCreatureIds.has(c.id);
      const liftPx = isLifted
        ? Math.round(z * (1.25 + Math.sin(this.fxTime * 8 + c.id) * 0.22))
        : 0;
      const bob =
        (Math.abs(stepOsc) > 0.55 && !isLifted ? -Math.max(1, Math.round(px * 0.4)) : 0) - liftPx;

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
      } else if (c.kind === 'skeleton') {
        const left = sx - Math.floor((px * 3) / 2);
        const top = sy - px * 4 + bob;

        // Shadow
        ctx.fillStyle = 'rgba(12, 6, 20, 0.45)';
        ctx.fillRect(left, sy - Math.max(1, Math.floor(px * 0.4)), px * 3, Math.max(1, Math.floor(px * 0.7)));

        if (c.hitFlash > 0.2) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(left, top, px * 3, px * 4);
          continue;
        }

        // Ivory pixel skull + dark eye sockets
        ctx.fillStyle = '#f1f5f9';
        ctx.fillRect(left + Math.floor(px * 0.5), top, px * 2, Math.max(2, Math.round(px * 1.15)));
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(left + Math.floor(px * 0.7), top + Math.floor(px * 0.35), Math.max(1, Math.floor(px * 0.45)), Math.max(1, Math.floor(px * 0.45)));
        ctx.fillRect(left + Math.floor(px * 1.75), top + Math.floor(px * 0.35), Math.max(1, Math.floor(px * 0.45)), Math.max(1, Math.floor(px * 0.45)));

        // Slender ribcage torso
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(left + Math.floor(px * 0.5), top + px, px * 2, px * 2);
        ctx.fillStyle = '#334155';
        ctx.fillRect(left + px, top + px + Math.max(1, Math.floor(px * 0.45)), px, Math.max(1, Math.floor(px * 0.4)));
        ctx.fillRect(left + px, top + px * 2 + Math.max(1, Math.floor(px * 0.15)), px, Math.max(1, Math.floor(px * 0.4)));

        // Rusty iron sword held on facing side
        const swordX = c.facing > 0 ? left + px * 3 : left - px;
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(swordX, top + Math.floor(px * 0.5), Math.max(1, Math.floor(px * 0.75)), px * 2);
        ctx.fillStyle = '#475569';
        ctx.fillRect(swordX, top + px * 2, Math.max(1, Math.floor(px * 0.85)), Math.max(1, Math.floor(px * 0.55)));

        // Marching bone legs
        ctx.fillStyle = '#e2e8f0';
        if (stepOsc > 0.25) {
          ctx.fillRect(left + Math.floor(px * 0.5), top + px * 3, Math.max(1, Math.floor(px * 0.8)), px);
          ctx.fillRect(left + Math.floor(px * 1.8), top + px * 3 - Math.max(1, Math.floor(px * 0.35)), Math.max(1, Math.floor(px * 0.8)), px);
        } else {
          ctx.fillRect(left + Math.floor(px * 0.5), top + px * 3 - Math.max(1, Math.floor(px * 0.35)), Math.max(1, Math.floor(px * 0.8)), px);
          ctx.fillRect(left + Math.floor(px * 1.8), top + px * 3, Math.max(1, Math.floor(px * 0.8)), px);
        }
      } else if (c.kind === 'demon') {
        const w = px * 4;
        const h = px * 5;
        const left = sx - Math.floor(w / 2);
        const top = sy - h + bob;
        const flameFlick = (Math.floor(this.fxTime * 14) + c.id) & 1;

        // Fiery ground shadow
        ctx.fillStyle = 'rgba(30, 8, 8, 0.55)';
        ctx.fillRect(left, sy - Math.max(1, Math.floor(px * 0.45)), w, Math.max(2, Math.floor(px * 0.85)));

        if (c.hitFlash > 0.2) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(left, top, w, h);
          continue;
        }

        // Dark curved horns above head
        ctx.fillStyle = '#1e141c';
        ctx.fillRect(left + Math.floor(px * 0.4), top - Math.max(1, Math.floor(px * 0.7)), Math.max(1, Math.floor(px * 0.85)), px);
        ctx.fillRect(left + w - Math.floor(px * 1.25), top - Math.max(1, Math.floor(px * 0.7)), Math.max(1, Math.floor(px * 0.85)), px);

        // Crimson head + glowing yellow eyes
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(left + px, top, px * 2, Math.max(2, Math.round(px * 1.3)));
        ctx.fillStyle = '#fde047';
        ctx.fillRect(left + px + Math.floor(px * 0.25), top + Math.floor(px * 0.45), Math.max(1, Math.floor(px * 0.45)), Math.max(1, Math.floor(px * 0.45)));
        ctx.fillRect(left + px * 2 + Math.floor(px * 0.25), top + Math.floor(px * 0.45), Math.max(1, Math.floor(px * 0.45)), Math.max(1, Math.floor(px * 0.45)));

        // Broad red demon torso & dark pauldrons
        ctx.fillStyle = '#991b1b';
        ctx.fillRect(left, top + px, w, Math.round(px * 2.4));
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(left + px, top + px, px * 2, px * 2);
        ctx.fillStyle = '#2b1216';
        ctx.fillRect(left, top + px * 3, w, Math.max(1, Math.floor(px * 0.65)));

        // Blazing pixel fire sword!
        const swordX = c.facing > 0 ? left + w : left - Math.max(2, Math.round(px * 1.2));
        ctx.fillStyle = '#f97316';
        ctx.fillRect(swordX, top - Math.floor(px * 0.4), Math.max(2, Math.round(px * 1.1)), Math.round(px * 3.1));
        ctx.fillStyle = flameFlick === 0 ? '#fde047' : '#fff7aa';
        ctx.fillRect(
          swordX + (flameFlick === 0 ? 0 : Math.max(1, Math.floor(px * 0.35))),
          top - Math.floor(px * 0.7),
          Math.max(1, Math.floor(px * 0.65)),
          Math.round(px * 2.3)
        );
        ctx.fillStyle = '#1e141c';
        ctx.fillRect(swordX, top + Math.round(px * 2.5), Math.max(2, Math.round(px * 1.1)), Math.max(1, Math.floor(px * 0.55)));

        // Marching dark cloven legs
        ctx.fillStyle = '#450a0a';
        if (stepOsc > 0.25) {
          ctx.fillRect(left + Math.floor(px * 0.5), top + Math.round(px * 3.6), px, Math.round(px * 1.4));
          ctx.fillRect(left + w - Math.floor(px * 1.5), top + Math.round(px * 3.2), px, Math.round(px * 1.4));
        } else {
          ctx.fillRect(left + Math.floor(px * 0.5), top + Math.round(px * 3.2), px, Math.round(px * 1.4));
          ctx.fillRect(left + w - Math.floor(px * 1.5), top + Math.round(px * 3.6), px, Math.round(px * 1.4));
        }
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

    if (this.crabzilla) {
      const arm = Math.max(8, Math.round(z * 1.4));
      ctx.save();
      ctx.strokeStyle = '#090d14';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(centerScreenX, centerScreenY, arm * 0.7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = this.crabzilla.laserActive ? '#fde047' : '#ef4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(centerScreenX, centerScreenY, arm * 0.7, 0, Math.PI * 2);
      ctx.moveTo(centerScreenX - arm, centerScreenY);
      ctx.lineTo(centerScreenX + arm, centerScreenY);
      ctx.moveTo(centerScreenX, centerScreenY - arm);
      ctx.lineTo(centerScreenX, centerScreenY + arm);
      ctx.stroke();
      ctx.restore();
      return;
    }

    const radius =
      this.activeTool === 'divine_magnet'
        ? Math.max(5.5, this.getBrushRadius() * 1.15)
        : this.getBrushRadius();
    const ringColor =
      this.activeTool === 'rain'
        ? '#7cd8ff'
        : this.activeTool === 'divine_magnet'
        ? '#38bdf8'
        : this.activeTool === 'madness'
        ? '#c084fc'
        : this.activeTool === 'blessing_shield'
        ? '#fde047'
        : this.activeTool === 'grey_goo'
        ? '#cbd5e1'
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

  // ---- Classic WorldBox Powers: Magnet, Madness, Blessing/Shield, Infinity Coin, Grey Goo, UFO, Crabzilla ----

  private updateDivineMagnet(dt: number): void {
    const cx = Math.max(2, Math.min(this.world.width - 3, this.hoverWorldX));
    const cy = Math.max(2, Math.min(this.world.height - 3, this.hoverWorldY));
    const captureR = Math.max(5.5, this.getBrushRadius() * 1.15);
    const captureRSq = captureR * captureR;

    // 1. Capture nearby civilization units and ground creatures (excluding flying dragons & UFOs)
    for (let i = 0; i < this.world.entities.length; i++) {
      const u = this.world.entities[i];
      if (u.hp <= 0) continue;
      const dx = u.x - cx;
      const dy = u.y - cy;
      if (dx * dx + dy * dy <= captureRSq) {
        this.magnetUnitIds.add(u.id);
      }
    }
    for (let i = 0; i < this.world.creatures.length; i++) {
      const c = this.world.creatures[i];
      if (c.hp <= 0 || c.kind === 'dragon' || c.kind === 'ufo') continue;
      const dx = c.x - cx;
      const dy = c.y - cy;
      if (dx * dx + dy * dy <= captureRSq) {
        this.magnetCreatureIds.add(c.id);
      }
    }

    // 2. Smoothly lift and swirl all captured entities beneath the cursor
    const pull = 1 - Math.exp(-13 * dt);
    const swirlR = Math.min(2.8, Math.max(1.1, captureR * 0.28));

    if (this.magnetUnitIds.size > 0) {
      for (let i = 0; i < this.world.entities.length; i++) {
        const u = this.world.entities[i];
        if (!this.magnetUnitIds.has(u.id)) continue;
        const angle = this.fxTime * 3.8 + u.id * 1.618;
        const r = swirlR * (0.35 + ((u.id * 31) % 65) / 100);
        const tx = Math.max(2, Math.min(this.world.width - 3, cx + Math.cos(angle) * r));
        const ty = Math.max(2, Math.min(this.world.height - 3, cy + Math.sin(angle) * r));
        u.x += (tx - u.x) * pull;
        u.y += (ty - u.y) * pull;
        u.vx = 0;
        u.vy = 0;
      }
    }

    if (this.magnetCreatureIds.size > 0) {
      for (let i = 0; i < this.world.creatures.length; i++) {
        const c = this.world.creatures[i];
        if (!this.magnetCreatureIds.has(c.id)) continue;
        const angle = -this.fxTime * 3.4 + c.id * 2.13;
        const r = swirlR * (0.4 + ((c.id * 29) % 60) / 100);
        const tx = Math.max(2, Math.min(this.world.width - 3, cx + Math.cos(angle) * r));
        const ty = Math.max(2, Math.min(this.world.height - 3, cy + Math.sin(angle) * r));
        c.x += (tx - c.x) * pull;
        c.y += (ty - c.y) * pull;
        c.vx = 0;
        c.vy = 0;
      }
    }

    this.magnetSoundAccum += dt;
    if (this.magnetSoundAccum >= 0.24) {
      this.magnetSoundAccum = 0;
      soundEngine.playMagnetHum();
      this.pushParticle({
        kind: 'spark',
        x: cx + (Math.random() - 0.5) * captureR * 0.9,
        y: cy + (Math.random() - 0.5) * captureR * 0.9,
        vx: (Math.random() - 0.5) * 3,
        vy: -3 - Math.random() * 3,
        gravity: -1,
        life: 0,
        maxLife: 0.35,
        color: '#7dd3fc',
        size: 0.9,
      });
    }
  }

  private releaseDivineMagnet(): void {
    const hadEntities = this.magnetUnitIds.size > 0 || this.magnetCreatureIds.size > 0;
    const cx = Math.max(2, Math.min(this.world.width - 3, this.hoverWorldX));
    const cy = Math.max(2, Math.min(this.world.height - 3, this.hoverWorldY));

    if (hadEntities) {
      const scatterR = Math.min(3.4, Math.max(1.2, Math.sqrt(this.magnetUnitIds.size + this.magnetCreatureIds.size) * 0.55));
      for (let i = 0; i < this.world.entities.length; i++) {
        const u = this.world.entities[i];
        if (!this.magnetUnitIds.has(u.id)) continue;
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * scatterR;
        u.x = Math.max(2, Math.min(this.world.width - 3, cx + Math.cos(a) * r));
        u.y = Math.max(2, Math.min(this.world.height - 3, cy + Math.sin(a) * r));
        u.targetX = u.x;
        u.targetY = u.y;
      }
      for (let i = 0; i < this.world.creatures.length; i++) {
        const c = this.world.creatures[i];
        if (!this.magnetCreatureIds.has(c.id)) continue;
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * scatterR;
        c.x = Math.max(2, Math.min(this.world.width - 3, cx + Math.cos(a) * r));
        c.y = Math.max(2, Math.min(this.world.height - 3, cy + Math.sin(a) * r));
        c.targetX = c.x;
        c.targetY = c.y;
      }
      this.shockwaves.push({
        x: cx,
        y: cy,
        radius: 0.6,
        maxRadius: Math.max(3.5, scatterR + 1.5),
        life: 0,
        maxLife: 0.32,
        color: '#38bdf8',
      });
      this.civSim.recomputeKingdomMetrics(this.world);
      this.territoryDirty = true;
      soundEngine.playUiClick(440);
    }

    this.magnetUnitIds.clear();
    this.magnetCreatureIds.clear();
    this.magnetActive = false;
  }

  private applyMadnessPowderAt(cx: number, cy: number, radius: number): void {
    const rSq = radius * radius;
    let affected = 0;
    for (let i = 0; i < this.world.entities.length; i++) {
      const u = this.world.entities[i];
      if (u.hp <= 0) continue;
      const dx = u.x - cx;
      const dy = u.y - cy;
      if (dx * dx + dy * dy <= rSq) {
        u.madness = true;
        affected++;
      }
    }

    const burstCount = Math.min(10, Math.max(4, Math.round(radius * 1.4)));
    for (let i = 0; i < burstCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * radius;
      this.pushParticle({
        kind: 'spark',
        x: cx + Math.cos(a) * r,
        y: cy + Math.sin(a) * r,
        vx: (Math.random() - 0.5) * 4,
        vy: -2.5 - Math.random() * 4.5,
        gravity: 3,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.25,
        color: i % 2 === 0 ? '#e879f9' : '#9333ea',
        size: 1.0,
      });
    }

    if (affected > 0 || Math.random() < 0.45) {
      soundEngine.playMadnessSpark();
    }
  }

  private applyBlessingShieldAt(cx: number, cy: number, radius: number): void {
    const rSq = radius * radius;
    let curedAny = false;

    for (let i = 0; i < this.world.entities.length; i++) {
      const u = this.world.entities[i];
      if (u.hp <= 0) continue;
      const dx = u.x - cx;
      const dy = u.y - cy;
      if (dx * dx + dy * dy <= rSq) {
        this.civSim.blessUnit(u);
        curedAny = true;
      }
    }

    // Purify zombies within the golden blessing light!
    let zombieCured = false;
    for (let i = this.world.creatures.length - 1; i >= 0; i--) {
      const c = this.world.creatures[i];
      if (c.kind !== 'zombie') continue;
      const dx = c.x - cx;
      const dy = c.y - cy;
      if (dx * dx + dy * dy <= rSq) {
        const zx = c.x;
        const zy = c.y;
        this.world.creatures.splice(i, 1);
        this.civSim.cureZombieAt(this.world, zx, zy, this.yearFloat, this.civCallbacks);
        zombieCured = true;
        curedAny = true;
        for (let p = 0; p < 5; p++) {
          this.pushParticle({
            kind: 'spark',
            x: zx,
            y: zy,
            vx: (Math.random() - 0.5) * 6,
            vy: -3 - Math.random() * 5,
            gravity: 5,
            life: 0,
            maxLife: 0.4,
            color: p % 2 === 0 ? '#fde047' : '#ffffff',
            size: 1.1,
          });
        }
      }
    }

    if (zombieCured) {
      this.territoryDirty = true;
    }

    const sparkCount = Math.min(10, Math.max(4, Math.round(radius * 1.4)));
    for (let i = 0; i < sparkCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * radius;
      this.pushParticle({
        kind: 'spark',
        x: cx + Math.cos(a) * r,
        y: cy + Math.sin(a) * r,
        vx: (Math.random() - 0.5) * 3,
        vy: -3 - Math.random() * 4.5,
        gravity: 2,
        life: 0,
        maxLife: 0.36 + Math.random() * 0.25,
        color: i % 3 === 0 ? '#ffffff' : '#fde047',
        size: 1.0,
      });
    }

    if (curedAny || Math.random() < 0.45) {
      soundEngine.playBlessingChime();
    }
  }

  private triggerInfinityCoin(): void {
    type LivingRef = { kind: 'unit' | 'creature'; id: number };
    const living: LivingRef[] = [];
    for (let i = 0; i < this.world.entities.length; i++) {
      if (this.world.entities[i].hp > 0) {
        living.push({ kind: 'unit', id: this.world.entities[i].id });
      }
    }
    for (let i = 0; i < this.world.creatures.length; i++) {
      if (this.world.creatures[i].hp > 0) {
        living.push({ kind: 'creature', id: this.world.creatures[i].id });
      }
    }

    // Fisher-Yates shuffle to select exact 50% at random
    for (let i = living.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = living[i];
      living[i] = living[j];
      living[j] = tmp;
    }

    const total = living.length;
    const removeCount = total === 1 ? 1 : Math.floor(total / 2);
    const removedUnits = new Set<number>();
    const removedCreatures = new Set<number>();

    for (let i = 0; i < removeCount; i++) {
      if (living[i].kind === 'unit') {
        removedUnits.add(living[i].id);
      } else {
        removedCreatures.add(living[i].id);
      }
    }

    let dustBudget = 110;
    const spawnDust = (x: number, y: number) => {
      if (dustBudget <= 0) return;
      dustBudget--;
      for (let k = 0; k < 2; k++) {
        this.pushParticle({
          kind: 'spark',
          x,
          y,
          vx: (Math.random() - 0.5) * 6,
          vy: -3 - Math.random() * 6,
          gravity: -1.5,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.35,
          color: k === 0 ? '#fde047' : '#94a3b8',
          size: 1.05,
        });
      }
    };

    for (let i = this.world.entities.length - 1; i >= 0; i--) {
      const u = this.world.entities[i];
      if (removedUnits.has(u.id)) {
        spawnDust(u.x, u.y);
        this.world.entities.splice(i, 1);
      }
    }
    for (let i = this.world.creatures.length - 1; i >= 0; i--) {
      const c = this.world.creatures[i];
      if (removedCreatures.has(c.id)) {
        spawnDust(c.x, c.y);
        this.world.creatures.splice(i, 1);
      }
    }

    this.coinFlashTimer = 1.45;
    this.flashColor = '#fde047';
    this.flashAlpha = 0.72;
    this.shakeIntensity = Math.max(this.shakeIntensity, 7.5);
    soundEngine.playDestinyScale();

    this.civSim.recomputeKingdomMetrics(this.world);
    this.territoryDirty = true;

    const msg =
      removeCount > 0
        ? `La Balanza del Destino desintegró al 50% de la vida (${removeCount} seres)`
        : 'La Balanza del Destino brilló sobre un mundo sin criaturas vivas';
    this.emitWorldEvent(msg, '#fbbf24', this.camera.x, this.camera.y, true);
    this.emitHudSnapshot(true);
  }

  private stepGreyGooSimulation(): void {
    const w = this.world.width;
    const h = this.world.height;
    const { tiles, elevation, trees, territory, fire, lavaTemp, greyGoo } = this.world;
    if (!greyGoo) return;

    const next = this.greyGooNext;
    next.fill(0);

    let minX = w;
    let maxX = -1;
    let minY = h;
    let maxY = -1;
    let nextCount = 0;
    let terrainChanged = false;
    let civChanged = false;

    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];

    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        const state = greyGoo[idx];
        if (state === 0) continue;

        if (state === 1) {
          // Fading nanobot shimmer on freshly devoured water: vanishes unless adjacent land exists
          let hasAdjLand = false;
          for (let d = 0; d < 4; d++) {
            const nIdx = idx + dirs[d][1] * w + dirs[d][0];
            const nt = tiles[nIdx] as TileType;
            if (nt >= TileType.SAND && nt !== TileType.LAVA) {
              hasAdjLand = true;
              if (next[nIdx] < 2) next[nIdx] = 2;
            }
          }
          if (hasAdjLand) {
            if (x - 1 < minX) minX = x - 1;
            if (x + 1 > maxX) maxX = x + 1;
            if (y - 1 < minY) minY = y - 1;
            if (y + 1 > maxY) maxY = y + 1;
          } else {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
          terrainChanged = true;
          continue;
        }

        // State >= 2: active nanobot cell devours this tile into DEEP_WATER and replicates onto adjacent land!
        if (tiles[idx] !== TileType.DEEP_WATER) {
          tiles[idx] = TileType.DEEP_WATER;
          elevation[idx] = 38;
          trees[idx] = 0;
          lavaTemp[idx] = 0;
          this.extinguishTile(idx);
          if (territory[idx] > 0) {
            territory[idx] = 0;
            this.territoryDirty = true;
          }
          terrainChanged = true;
        }

        let spreadAny = false;
        for (let d = 0; d < 4; d++) {
          const nx = x + dirs[d][0];
          const ny = y + dirs[d][1];
          const nIdx = ny * w + nx;
          const nt = tiles[nIdx] as TileType;
          if (nt >= TileType.SAND && nt !== TileType.LAVA) {
            if (Math.random() < 0.74) {
              next[nIdx] = 2;
              spreadAny = true;
            } else {
              // Keep this cell alive one more tick so it finishes eating remaining land neighbors
              next[idx] = 2;
              spreadAny = true;
            }
          }
        }

        // Leave a 1-tick metallic shimmer on the newly devoured cell if it just spread
        if (spreadAny && next[idx] === 0) {
          next[idx] = 1;
        }

        if (x - 1 < minX) minX = x - 1;
        if (x + 1 > maxX) maxX = x + 1;
        if (y - 1 < minY) minY = y - 1;
        if (y + 1 > maxY) maxY = y + 1;
      }
    }

    // Copy next buffer into world.greyGoo and recount active cells
    for (let i = 0; i < greyGoo.length; i++) {
      const v = next[i];
      greyGoo[i] = v;
      if (v > 0) nextCount++;
    }
    this.activeGreyGooCount = nextCount;

    if (terrainChanged && maxX >= minX && maxY >= minY) {
      // Devour houses, ports, units, and ground creatures standing on devoured/goo tiles
      for (let i = this.world.houses.length - 1; i >= 0; i--) {
        const house = this.world.houses[i];
        const hIdx = house.y * w + house.x;
        if (tiles[hIdx] === TileType.DEEP_WATER || greyGoo[hIdx] > 0) {
          this.world.houses.splice(i, 1);
          civChanged = true;
        }
      }
      for (let i = this.world.ports.length - 1; i >= 0; i--) {
        const p = this.world.ports[i];
        const lIdx = p.landY * w + p.landX;
        if (tiles[lIdx] === TileType.DEEP_WATER || greyGoo[lIdx] > 0) {
          this.world.ports.splice(i, 1);
          civChanged = true;
        }
      }
      for (let i = this.world.entities.length - 1; i >= 0; i--) {
        const u = this.world.entities[i];
        const uIdx = Math.floor(u.y) * w + Math.floor(u.x);
        if (greyGoo[uIdx] > 0) {
          this.world.entities.splice(i, 1);
          civChanged = true;
        }
      }
      for (let i = this.world.creatures.length - 1; i >= 0; i--) {
        const c = this.world.creatures[i];
        if (c.kind === 'dragon' || c.kind === 'ufo') continue;
        const cIdx = Math.floor(c.y) * w + Math.floor(c.x);
        if (greyGoo[cIdx] > 0) {
          this.world.creatures.splice(i, 1);
        }
      }

      this.renderer.bakeRegion(
        this.world,
        Math.max(0, minX),
        Math.max(0, minY),
        Math.min(w - 1, maxX),
        Math.min(h - 1, maxY)
      );
      this.civSim.markIslandsDirty();
      if (civChanged) {
        this.civSim.recomputeKingdomMetrics(this.world);
        this.territoryDirty = true;
      }
      if (nextCount > 0 && Math.random() < 0.35) {
        soundEngine.playNanobotPulse();
      }
    }
  }

  private spawnCrashingUfo(x: number, y: number): void {
    const angle = Math.random() * Math.PI * 2;
    this.crashingUfos.push({
      x,
      y,
      vx: Math.cos(angle) * 6.5,
      vy: Math.sin(angle) * 4.5,
      alt: 3.1,
      spin: 0,
    });
    soundEngine.playUfoLaser();
  }

  private updateCrashingUfos(dt: number): void {
    for (let i = this.crashingUfos.length - 1; i >= 0; i--) {
      const u = this.crashingUfos[i];
      u.x = Math.max(3, Math.min(this.world.width - 4, u.x + u.vx * dt));
      u.y = Math.max(3, Math.min(this.world.height - 4, u.y + u.vy * dt));
      u.alt -= dt * 5.4;
      u.spin += dt * 18;

      this.pushParticle({
        kind: 'smoke',
        x: u.x + (Math.random() - 0.5) * 0.8,
        y: u.y - Math.max(0, u.alt),
        vx: (Math.random() - 0.5) * 3,
        vy: -2 - Math.random() * 3,
        gravity: -1,
        life: 0,
        maxLife: 0.35,
        color: Math.random() < 0.45 ? '#4ade80' : '#334155',
        size: 1.25,
      });

      if (u.alt <= 0) {
        this.crashingUfos.splice(i, 1);
        this.detonateUfoCrash(u.x, u.y);
      }
    }
  }

  private detonateUfoCrash(wx: number, wy: number): void {
    const cx = Math.floor(wx);
    const cy = Math.floor(wy);
    const w = this.world.width;
    const h = this.world.height;
    const radius = 4.2;
    const rCeil = Math.ceil(radius);
    const minX = Math.max(1, cx - rCeil);
    const maxX = Math.min(w - 2, cx + rCeil);
    const minY = Math.max(1, cy - rCeil);
    const maxY = Math.min(h - 2, cy + rCeil);

    const { tiles, elevation, trees, territory } = this.world;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d > radius) continue;
        const idx = y * w + x;
        const t = tiles[idx] as TileType;
        if (d < radius * 0.45) {
          tiles[idx] = TileType.ASH;
          trees[idx] = 0;
          elevation[idx] = Math.max(108, elevation[idx] - 18);
          territory[idx] = 0;
          this.igniteTile(idx, 200);
        } else if (t >= TileType.SAND && t !== TileType.LAVA) {
          tiles[idx] = TileType.ASH;
          trees[idx] = 0;
          if (Math.random() < 0.7) this.igniteTile(idx, 160);
        }
      }
    }

    // Damage houses, units, and creatures in crash blast
    for (let i = this.world.houses.length - 1; i >= 0; i--) {
      const hs = this.world.houses[i];
      if (Math.hypot(hs.x + 0.5 - wx, hs.y + 0.5 - wy) <= 5.2) {
        this.world.houses.splice(i, 1);
      }
    }
    this.applyRadialKnockback(wx, wy, 6.2, 18, 85);
    this.civSim.destroyNavalInRadius(this.world, wx, wy, 5.2, 95, this.civCallbacks);
    this.civSim.recomputeKingdomMetrics(this.world);
    this.civSim.markIslandsDirty();
    this.territoryDirty = true;

    this.renderer.bakeRegion(this.world, minX, minY, maxX, maxY);
    this.shockwaves.push({
      x: wx,
      y: wy,
      radius: 0.8,
      maxRadius: 9.5,
      life: 0,
      maxLife: 0.55,
      color: '#4ade80',
    });
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 4 + Math.random() * 14;
      this.pushParticle({
        kind: i % 3 === 0 ? 'smoke' : 'ember',
        x: wx,
        y: wy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 3,
        gravity: i % 3 === 0 ? -2 : 12,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.35,
        color: i % 3 === 0 ? '#4ade80' : i % 2 === 0 ? '#ff6a1a' : '#fde047',
        size: 1.4,
      });
    }

    this.shakeIntensity = Math.max(this.shakeIntensity, 8.5);
    this.flashColor = '#4ade80';
    this.flashAlpha = 0.28;
    soundEngine.playMeteorImpact();
    this.emitWorldEvent('¡Un OVNI fue derribado y explotó al estrellarse!', '#4ade80', wx, wy, true);
  }

  private spawnCrabzillaAt(wx: number, wy: number): void {
    const cx = Math.max(5, Math.min(this.world.width - 6, wx));
    const cy = Math.max(5, Math.min(this.world.height - 6, wy));
    this.crabzilla = {
      x: cx,
      y: cy,
      facing: 1,
      legPhase: 0,
      laserActive: false,
      laserTargetX: cx + 8,
      laserTargetY: cy,
      laserDamageAccum: 0,
      stompAccum: 0,
    };
    this.isPainting = false;
    this.cameraFocusTarget = null;
    if (this.camera.targetZoom < 7.5) {
      this.camera.targetZoom = 8.5;
    }
    this.shockwaves.push({
      x: cx,
      y: cy,
      radius: 1,
      maxRadius: 13,
      life: 0,
      maxLife: 0.6,
      color: '#ef4444',
    });
    this.shakeIntensity = Math.max(this.shakeIntensity, 9);
    soundEngine.playMagmaTitanRoar();
    this.emitWorldEvent('¡El Titán de Magma ha emergido de las profundidades!', '#f97316', cx, cy, true);
    this.emitHudSnapshot(true);
  }

  private updateCrabzilla(dt: number): void {
    const crab = this.crabzilla;
    if (!crab) return;

    let moveX = 0;
    let moveY = 0;
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) moveY -= 1;
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) moveY += 1;
    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) moveX -= 1;
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) moveX += 1;

    const isMoving = moveX !== 0 || moveY !== 0;
    if (isMoving) {
      const len = Math.hypot(moveX, moveY);
      const speed = 14.5;
      crab.x = Math.max(4, Math.min(this.world.width - 5, crab.x + (moveX / len) * speed * dt));
      crab.y = Math.max(4, Math.min(this.world.height - 5, crab.y + (moveY / len) * speed * dt));
      if (moveX !== 0) crab.facing = moveX > 0 ? 1 : -1;
      crab.legPhase += dt * 15;

      // Stomp splashes on water or dust/crushed houses on land as Crabzilla walks!
      crab.stompAccum += dt;
      if (crab.stompAccum >= 0.14) {
        crab.stompAccum = 0;
        const tx = Math.floor(crab.x);
        const ty = Math.floor(crab.y);
        const t = this.world.tiles[ty * this.world.width + tx] as TileType;
        if (t === TileType.DEEP_WATER || t === TileType.SHALLOW_WATER) {
          this.civCallbacks.onWaterSplash(crab.x, crab.y + 1.2, 4);
        } else {
          this.pushParticle({
            kind: 'debris',
            x: crab.x + (Math.random() - 0.5) * 3.2,
            y: crab.y + 1.2,
            vx: (Math.random() - 0.5) * 5,
            vy: -2 - Math.random() * 3,
            gravity: 12,
            life: 0,
            maxLife: 0.35,
            color: '#a8a29e',
            size: 1.1,
          });
        }
        // Crush houses right underneath Crabzilla's giant legs
        let crushed = false;
        for (let i = this.world.houses.length - 1; i >= 0; i--) {
          const hs = this.world.houses[i];
          if (Math.hypot(hs.x + 0.5 - crab.x, hs.y + 0.5 - crab.y) <= 2.6) {
            this.world.houses.splice(i, 1);
            crushed = true;
          }
        }
        if (crushed) {
          this.civSim.recomputeKingdomMetrics(this.world);
          this.territoryDirty = true;
        }
      }
    } else {
      crab.legPhase += dt * 2.5;
    }

    // Smooth camera follow locked to Crabzilla
    const blend = 1 - Math.exp(-7.5 * dt);
    this.camera.x += (crab.x - this.camera.x) * blend;
    this.camera.y += (crab.y - this.camera.y) * blend;
    this.clampCamera();

    // Twin converging laser beams while holding left-click!
    if (this.isPainting && crab.laserActive) {
      crab.laserTargetX = Math.max(1, Math.min(this.world.width - 2, this.hoverWorldX));
      crab.laserTargetY = Math.max(1, Math.min(this.world.height - 2, this.hoverWorldY));
      if (Math.abs(crab.laserTargetX - crab.x) > 0.5) {
        crab.facing = crab.laserTargetX >= crab.x ? 1 : -1;
      }

      crab.laserDamageAccum += dt;
      if (crab.laserDamageAccum >= 0.075) {
        crab.laserDamageAccum = 0;
        this.applyCrabzillaLaserAt(crab.laserTargetX, crab.laserTargetY);
      }
    } else {
      crab.laserDamageAccum = 0;
    }
  }

  private applyCrabzillaLaserAt(wx: number, wy: number): void {
    const cx = Math.floor(wx);
    const cy = Math.floor(wy);
    const w = this.world.width;
    const h = this.world.height;
    const radius = 3.2;
    const rCeil = Math.ceil(radius);
    const minX = Math.max(1, cx - rCeil);
    const maxX = Math.min(w - 2, cx + rCeil);
    const minY = Math.max(1, cy - rCeil);
    const maxY = Math.min(h - 2, cy + rCeil);

    const { tiles, trees, territory, greyGoo } = this.world;
    let changed = false;

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d > radius) continue;
        const idx = y * w + x;
        const t = tiles[idx] as TileType;

        if (greyGoo && greyGoo[idx] > 0) {
          greyGoo[idx] = 0;
          this.activeGreyGooCount = Math.max(0, this.activeGreyGooCount - 1);
          changed = true;
        }

        if (t === TileType.DEEP_WATER || t === TileType.SHALLOW_WATER) {
          if (Math.random() < 0.28) this.spawnSteamBurst(x + 0.5, y + 0.5, 1);
          continue;
        }
        if (t === TileType.SNOW) {
          tiles[idx] = TileType.MOUNTAIN;
          changed = true;
        } else if (t !== TileType.LAVA && t !== TileType.ASH) {
          if (d < radius * 0.65 || Math.random() < 0.45) {
            tiles[idx] = TileType.ASH;
            trees[idx] = 0;
            territory[idx] = 0;
            changed = true;
          }
        }
        if (t !== TileType.LAVA && Math.random() < 0.72) {
          this.igniteTile(idx, 190);
        }
      }
    }

    if (changed) {
      this.renderer.bakeRegion(this.world, minX, minY, maxX, maxY);
      this.territoryDirty = true;
    }

    // Obliterate houses, ports, boats, units, and creatures at impact!
    let civMutated = false;
    for (let i = this.world.houses.length - 1; i >= 0; i--) {
      const hs = this.world.houses[i];
      if (Math.hypot(hs.x + 0.5 - wx, hs.y + 0.5 - wy) <= 3.8) {
        this.world.houses.splice(i, 1);
        civMutated = true;
      }
    }
    this.civSim.destroyNavalInRadius(this.world, wx, wy, 4.0, 90, this.civCallbacks);

    for (let i = this.world.entities.length - 1; i >= 0; i--) {
      const u = this.world.entities[i];
      if (Math.hypot(u.x - wx, u.y - wy) <= 3.8) {
        u.hp -= 120;
        u.hitFlash = 1;
        if (u.hp <= 0) {
          this.handleUnitDiedAt(u.x, u.y);
          this.world.entities.splice(i, 1);
          civMutated = true;
        }
      }
    }
    for (let i = this.world.creatures.length - 1; i >= 0; i--) {
      const c = this.world.creatures[i];
      if (Math.hypot(c.x - wx, c.y - wy) <= 4.0) {
        c.hp -= 110;
        c.hitFlash = 1;
        if (c.hp <= 0) {
          if (c.kind === 'ufo') {
            this.spawnCrashingUfo(c.x, c.y);
          }
          this.world.creatures.splice(i, 1);
        }
      }
    }

    if (civMutated) {
      this.civSim.recomputeKingdomMetrics(this.world);
      this.territoryDirty = true;
    }

    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 3 + Math.random() * 10;
      this.pushParticle({
        kind: 'ember',
        x: wx + (Math.random() - 0.5) * 1.4,
        y: wy + (Math.random() - 0.5) * 1.4,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 3,
        gravity: 8,
        life: 0,
        maxLife: 0.25 + Math.random() * 0.2,
        color: i % 2 === 0 ? '#ef4444' : '#fde047',
        size: 1.25,
      });
    }

    this.shakeIntensity = Math.max(this.shakeIntensity, 2.4);
    soundEngine.playMagmaTitanLaser();
  }

  private drawFlyingUfos(
    ctx: CanvasRenderingContext2D,
    originX: number,
    originY: number
  ): void {
    const z = this.camera.zoom;
    const px = Math.max(2, Math.round(z * 0.42));
    const creatures = this.world.creatures;

    const drawSaucer = (
      sx: number,
      sy: number,
      bodyY: number,
      phase: number,
      hitFlash: number,
      hpRatio: number,
      laserTarget?: { x: number; y: number }
    ) => {
      // Ground shadow
      ctx.fillStyle = 'rgba(5, 16, 12, 0.4)';
      ctx.fillRect(sx - px * 4, sy - px, px * 8, px * 2);

      // Green alien laser beam when firing!
      if (laserTarget) {
        const tx = Math.round(originX + laserTarget.x * z);
        const ty = Math.round(originY + laserTarget.y * z);
        ctx.save();
        ctx.strokeStyle = 'rgba(34, 197, 94, 0.55)';
        ctx.lineWidth = Math.max(4, px * 2.4);
        ctx.beginPath();
        ctx.moveTo(sx, bodyY + px);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.strokeStyle = '#86efac';
        ctx.lineWidth = Math.max(2, px);
        ctx.beginPath();
        ctx.moveTo(sx, bodyY + px);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.fillStyle = '#dcfce7';
        ctx.fillRect(tx - px, ty - px, px * 2, px * 2);
        ctx.restore();
      }

      // Outer dark silhouette outline
      ctx.fillStyle = '#090d14';
      ctx.fillRect(sx - px * 4 - 1, bodyY - px - 1, px * 8 + 2, px * 2 + 2);

      // Metallic silver saucer hull
      ctx.fillStyle = hitFlash > 0.2 ? '#ffffff' : '#64748b';
      ctx.fillRect(sx - px * 4, bodyY - px, px * 8, px * 2);
      ctx.fillStyle = hitFlash > 0.2 ? '#ffffff' : '#cbd5e1';
      ctx.fillRect(sx - px * 3, bodyY - px, px * 6, px);

      // Translucent cyan glass dome with tiny green alien silhouette
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(sx - px * 2, bodyY - px * 3, px * 4, px * 2);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(sx - px, bodyY - px * 3, px, px);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(sx - Math.floor(px * 0.5), bodyY - px * 2, px, px);

      // Rotating glowing neon-green rim lights
      const lightStep = Math.floor(phase * 2) % 3;
      for (let l = -3; l <= 2; l += 2) {
        const active = ((l + 3) / 2) % 3 === lightStep;
        ctx.fillStyle = active ? '#bbf7d0' : '#22c55e';
        ctx.fillRect(sx + l * px, bodyY, px, Math.max(2, Math.floor(px * 0.7)));
      }

      // Boss HP bar when wounded
      if (hpRatio < 1 && hpRatio > 0) {
        const barW = px * 8;
        const bx = sx - Math.floor(barW / 2);
        const by = bodyY - px * 5;
        ctx.fillStyle = '#090d14';
        ctx.fillRect(bx - 1, by - 1, barW + 2, 5);
        ctx.fillStyle = '#4ade80';
        ctx.fillRect(bx, by, Math.round(barW * hpRatio), 3);
      }
    };

    for (let i = 0; i < creatures.length; i++) {
      const c = creatures[i];
      if (c.kind !== 'ufo') continue;
      const sx = Math.round(originX + c.x * z);
      const sy = Math.round(originY + c.y * z);
      if (sx < -90 || sx > this.viewW + 90 || sy < -90 || sy > this.viewH + 90) continue;

      const hoverY = Math.round(Math.sin(c.animPhase) * px * 0.7);
      const bodyY = sy - Math.round(z * 3.1) + hoverY;
      drawSaucer(
        sx,
        sy,
        bodyY,
        c.animPhase,
        c.hitFlash,
        c.hp / c.maxHp,
        c.breathTimer > 0 ? { x: c.breathTargetX, y: c.breathTargetY } : undefined
      );
    }

    // Crashing spinning UFOs descending to impact!
    for (let i = 0; i < this.crashingUfos.length; i++) {
      const u = this.crashingUfos[i];
      const sx = Math.round(originX + u.x * z + Math.sin(u.spin) * px);
      const sy = Math.round(originY + u.y * z);
      const bodyY = sy - Math.round(Math.max(0, u.alt) * z);
      drawSaucer(sx, sy, bodyY, u.spin, 0.5, 0);
    }
  }

  private drawCrabzilla(
    ctx: CanvasRenderingContext2D,
    originX: number,
    originY: number
  ): void {
    const crab = this.crabzilla;
    if (!crab) return;

    const z = this.camera.zoom;
    const px = Math.max(2, Math.round(z * 0.52));
    const sx = Math.round(originX + crab.x * z);
    const sy = Math.round(originY + crab.y * z);
    const bob = Math.round(Math.sin(crab.legPhase) * px * 0.35);

    // Massive shadow on land/water
    ctx.fillStyle = 'rgba(8, 12, 20, 0.48)';
    ctx.fillRect(sx - px * 6, sy + px, px * 12, px * 3);

    // Colossal obsidian & magma golem legs (left & right)
    const stride = Math.round(Math.sin(crab.legPhase) * px * 1.1);
    const drawTitanLeg = (lx: number, ly: number) => {
      ctx.fillStyle = '#090d14';
      ctx.fillRect(lx - 1, ly - 1, px * 3 + 2, px * 3 + 2);
      ctx.fillStyle = '#292524';
      ctx.fillRect(lx, ly, px * 3, px * 3);
      ctx.fillStyle = '#44403c';
      ctx.fillRect(lx, ly, px * 2, px);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(lx + px, ly + px, px, px);
    };
    drawTitanLeg(sx - px * 4, sy - px + stride);
    drawTitanLeg(sx + px, sy - px - stride);

    // Colossal Armored Obsidian Torso with Glowing Magma Fissures
    const bodyY = sy - px * 5 + bob;
    ctx.fillStyle = '#090d14';
    ctx.fillRect(sx - px * 5 - 2, bodyY - px - 2, px * 10 + 4, px * 6 + 4);
    ctx.fillStyle = '#1c1917';
    ctx.fillRect(sx - px * 5, bodyY - px, px * 10, px * 6);
    ctx.fillStyle = '#292524';
    ctx.fillRect(sx - px * 4, bodyY - px * 2, px * 8, px * 5);
    // Volcanic stone shoulders & highlights
    ctx.fillStyle = '#44403c';
    ctx.fillRect(sx - px * 4, bodyY - px * 2, px * 3, px * 2);
    ctx.fillRect(sx + px, bodyY - px * 2, px * 3, px * 2);
    // Glowing magma core & fissures across chest
    ctx.fillStyle = '#ea580c';
    ctx.fillRect(sx - px * 2, bodyY, px * 4, px * 2);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(sx - px, bodyY - px, px * 2, px * 3);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(sx - px, bodyY, px * 2, px);

    // Horned Obsidian Head & Blazing Molten Eyes
    ctx.fillStyle = '#090d14';
    ctx.fillRect(sx - px * 3 - 1, bodyY - px * 5 - 1, px * 6 + 2, px * 3 + 2);
    ctx.fillStyle = '#292524';
    ctx.fillRect(sx - px * 3, bodyY - px * 5, px * 6, px * 3);
    // Magma crown horns
    ctx.fillStyle = '#f97316';
    ctx.fillRect(sx - px * 3, bodyY - px * 6, px, px);
    ctx.fillRect(sx + px * 2, bodyY - px * 6, px, px);
    // Molten eyes
    ctx.fillStyle = '#fde047';
    ctx.fillRect(sx - px * 2, bodyY - px * 4, px, px);
    ctx.fillRect(sx + px, bodyY - px * 4, px, px);

    // Twin Colossal Magma Gauntlets (left & right fists)
    const clawL = { x: sx - px * 6, y: bodyY - px };
    const clawR = { x: sx + px * 5, y: bodyY - px };

    const drawGauntlet = (cx: number, cy: number) => {
      ctx.fillStyle = '#090d14';
      ctx.fillRect(cx - px - 1, cy - px * 2 - 1, px * 3 + 2, px * 4 + 2);
      ctx.fillStyle = '#292524';
      ctx.fillRect(cx - px, cy - px * 2, px * 3, px * 4);
      ctx.fillStyle = '#ea580c';
      ctx.fillRect(cx - px, cy, px * 3, px);
      // Glowing lava emitter core inside gauntlet
      ctx.fillStyle = crab.laserActive ? '#fef08a' : '#f97316';
      ctx.fillRect(cx, cy - px, px, px);
    };
    drawGauntlet(clawL.x, clawL.y);
    drawGauntlet(clawR.x, clawR.y);

    // Twin Converging Crimson-Gold Laser Beams!
    if (crab.laserActive) {
      const tx = Math.round(originX + crab.laserTargetX * z);
      const ty = Math.round(originY + crab.laserTargetY * z);
      const beams = [
        { x: clawL.x + Math.floor(px * 0.5), y: clawL.y - Math.floor(px * 0.5) },
        { x: clawR.x + Math.floor(px * 0.5), y: clawR.y - Math.floor(px * 0.5) },
      ];
      ctx.save();
      for (const b of beams) {
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.72)';
        ctx.lineWidth = Math.max(5, px * 2.2);
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = Math.max(2, Math.round(px * 0.85));
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }
      // Blazing impact fireball where the two lasers converge!
      const glowR = Math.max(6, Math.round(px * (2.6 + Math.sin(this.fxTime * 30) * 0.5)));
      ctx.fillStyle = 'rgba(239, 68, 68, 0.65)';
      ctx.fillRect(tx - glowR, ty - glowR, glowR * 2, glowR * 2);
      const coreR = Math.max(3, Math.floor(glowR * 0.55));
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(tx - coreR, ty - coreR, coreR * 2, coreR * 2);
      ctx.restore();
    }
  }

  private drawInfinityCoinOverlay(ctx: CanvasRenderingContext2D): void {
    const t = Math.max(0, Math.min(1, this.coinFlashTimer / 1.45));
    const cx = Math.round(this.viewW / 2);
    const cy = Math.round(this.viewH * 0.42);
    const spinScaleX = Math.max(0.14, Math.abs(Math.cos((1 - t) * Math.PI * 5)));
    const r = Math.round(34 * (0.85 + (1 - t) * 0.35));

    ctx.save();
    ctx.globalAlpha = Math.min(1, t * 1.6);
    ctx.translate(cx, cy);
    ctx.scale(spinScaleX, 1);

    // Outer dark pixel coin frame
    ctx.fillStyle = '#1c1917';
    ctx.fillRect(-r - 4, -r - 4, (r + 4) * 2, (r + 4) * 2);
    // Golden rim
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-r, -r, r * 2, r * 2);
    // Bright gold face
    const inner = Math.round(r * 0.76);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(-inner, -inner, inner * 2, inner * 2);
    // Crisp dark emblem (half-moon / infinity balance mark)
    ctx.fillStyle = '#92400e';
    ctx.fillRect(-Math.round(r * 0.32), -Math.round(r * 0.42), Math.round(r * 0.64), Math.round(r * 0.84));
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-Math.round(r * 0.16), -Math.round(r * 0.24), Math.round(r * 0.32), Math.round(r * 0.48));
    ctx.restore();
  }
}
