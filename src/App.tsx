import { useCallback, useEffect, useRef, useState } from 'react';
import { Eye } from 'lucide-react';
import { BottomToolbar } from './components/BottomToolbar';
import { InspectorCard } from './components/InspectorCard';
import { Minimap } from './components/Minimap';
import { TitleOverlay } from './components/TitleOverlay';
import { TopHud, TopPopoverId } from './components/TopHud';
import { NewWorldPopover, SaveLoadPopover } from './components/TopPopovers';
import { WorldChronicle } from './components/WorldChronicle';
import { WorldLawsPopover } from './components/WorldLawsPopover';
import { soundEngine } from './engine/sound';
import {
  BIOME_TOOLS,
  BRUSH_SIZES,
  BrushSizeId,
  CIV_TOOLS,
  CREATURE_TOOLS,
  DEFAULT_WORLD_LAWS,
  DISASTER_TOOLS,
  GamePhase,
  HudSnapshot,
  POWER_TOOLS,
  SimSpeed,
  TERRAIN_TOOLS,
  ToolbarTab,
  ToolId,
  WORLD_SIZE_MAP,
  WorldBannerEvent,
  WorldLaws,
  WorldPreset,
  WorldSizeId,
} from './engine/types';
import { WorldEngine } from './engine/WorldEngine';
import { ChronicleEntry, hasSavedWorld } from './engine/worldStorage';

const INITIAL_HUD: HudSnapshot = {
  fps: 60,
  year: 1,
  zoomPercent: 100,
  hoverX: -1,
  hoverY: -1,
  hoverTile: null,
  hoverKingdomName: null,
  landPercent: 50,
  treeCount: 0,
  fireCount: 0,
  totalPopulation: 0,
  kingdomCount: 0,
  worldWidth: 200,
  worldHeight: 140,
  worldSizeId: 'normal',
  inspection: null,
};

const TAB_ORDER: ToolbarTab[] = [
  'terrain',
  'biomes',
  'civ',
  'creatures',
  'powers',
  'disasters',
];

const PRESET_NAMES: Record<WorldPreset, string> = {
  continent: 'Continente',
  archipelago: 'Archipiélago',
  ring: 'Anillo',
};

function getToolsForTab(tab: ToolbarTab) {
  switch (tab) {
    case 'terrain':
      return TERRAIN_TOOLS;
    case 'biomes':
      return BIOME_TOOLS;
    case 'civ':
      return CIV_TOOLS;
    case 'creatures':
      return CREATURE_TOOLS;
    case 'powers':
      return POWER_TOOLS;
    case 'disasters':
      return DISASTER_TOOLS;
  }
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<WorldEngine | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const chronicleRef = useRef<ChronicleEntry[]>([]);
  const activePopoverRef = useRef<TopPopoverId>('none');
  const localLogIdRef = useRef(100000);

  const [phase, setPhase] = useState<GamePhase>('TITLE');
  const [preset, setPreset] = useState<WorldPreset>('continent');
  const [worldSize, setWorldSize] = useState<WorldSizeId>('normal');
  const [activeTab, setActiveTab] = useState<ToolbarTab>('biomes');
  const [activeTool, setActiveTool] = useState<ToolId>('grass');
  const [activeBrushSize, setActiveBrushSize] = useState<BrushSizeId>('medium');
  const [speed, setSpeed] = useState<SimSpeed>(1);
  const [muted, setMuted] = useState(false);
  const [showBorders, setShowBorders] = useState(true);
  const [showClouds, setShowClouds] = useState(true);
  const [activePopover, setActivePopover] = useState<TopPopoverId>('none');
  const [bottomBarMinimized, setBottomBarMinimized] = useState(false);
  const [cinemaMode, setCinemaMode] = useState(false);
  const [unreadChronicleCount, setUnreadChronicleCount] = useState(0);
  const [worldLaws, setWorldLaws] = useState<WorldLaws>(() => ({ ...DEFAULT_WORLD_LAWS }));
  const [hasSave, setHasSave] = useState(() => hasSavedWorld());
  const [bannerEvent, setBannerEvent] = useState<WorldBannerEvent | null>(null);
  const [chronicle, setChronicle] = useState<ChronicleEntry[]>([
    {
      id: 1,
      year: 1,
      text: 'Nació un nuevo mundo (Continente)',
      accent: '#63b33b',
    },
  ]);
  const [cursorMode, setCursorMode] = useState<'paint' | 'grab' | 'grabbing' | 'inspect'>(
    'paint'
  );
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    chronicleRef.current = chronicle;
  }, [chronicle]);

  useEffect(() => {
    activePopoverRef.current = activePopover;
  }, [activePopover]);

  const showTransientBanner = useCallback((evt: WorldBannerEvent) => {
    setBannerEvent(evt);
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    const durationMs = evt.isDisaster ? 6200 : 3600;
    bannerTimerRef.current = window.setTimeout(() => {
      setBannerEvent((prev) => (prev?.id === evt.id ? null : prev));
    }, durationMs);
  }, []);

  const handleHudSnapshot = useCallback(
    (snapshot: HudSnapshot) => {
      setHud(snapshot);
      const events = snapshot.newEvents;
      if (events && events.length > 0) {
        const latestDisaster = [...events].reverse().find((ev) => ev.isDisaster);
        const bannerTarget = latestDisaster ?? events[events.length - 1];
        showTransientBanner(bannerTarget);

        setChronicle((prev) => {
          const fresh: ChronicleEntry[] = events
            .slice()
            .reverse()
            .map((evt) => ({
              id: evt.id,
              year: evt.year,
              text: evt.text,
              accent: evt.accent,
              x: evt.x,
              y: evt.y,
              isDisaster: evt.isDisaster,
            }));
          return [...fresh, ...prev].slice(0, 45);
        });

        if (activePopoverRef.current !== 'chronicle') {
          setUnreadChronicleCount((c) => Math.min(99, c + events.length));
        }
      }
    },
    [showTransientBanner]
  );

  const handleCanvasPointerDown = useCallback(() => {
    setActivePopover((prev) => (prev === 'none' ? prev : 'none'));
  }, []);

  // Mount isolated 60fps canvas engine once; React HUD syncs at <= 2 Hz (every 500ms)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new WorldEngine(
      canvas,
      'continent',
      'normal',
      handleHudSnapshot,
      (mode) => setCursorMode(mode),
      handleCanvasPointerDown
    );
    engineRef.current = engine;

    return () => {
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      engine.destroy();
      engineRef.current = null;
    };
  }, [handleHudSnapshot, handleCanvasPointerDown]);

  const handleStartGame = useCallback(() => {
    soundEngine.playUiClick(580);
    setPhase('PLAYING');
    engineRef.current?.setPhase('PLAYING');
  }, []);

  const handleSelectTool = useCallback((tool: ToolId) => {
    soundEngine.playUiClick(480);
    setActiveTool(tool);
    engineRef.current?.setTool(tool);
  }, []);

  const handleSelectTab = useCallback((tab: ToolbarTab) => {
    const pitch =
      tab === 'disasters'
        ? 520
        : tab === 'powers'
        ? 620
        : tab === 'creatures'
        ? 640
        : tab === 'civ'
        ? 590
        : tab === 'biomes'
        ? 500
        : 450;
    soundEngine.playUiClick(pitch);
    setActiveTab(tab);
    const defaultTool = getToolsForTab(tab)[0].id;
    setActiveTool(defaultTool);
    engineRef.current?.setTool(defaultTool);
  }, []);

  const handleSelectBrushSize = useCallback((size: BrushSizeId) => {
    soundEngine.playUiClick(420);
    setActiveBrushSize(size);
    engineRef.current?.setBrushSize(size);
  }, []);

  const handleChangeSpeed = useCallback((nextSpeed: SimSpeed) => {
    soundEngine.playUiClick(nextSpeed === 0 ? 310 : 460 + nextSpeed * 40);
    setSpeed(nextSpeed);
    engineRef.current?.setSpeed(nextSpeed);
  }, []);

  const handleTogglePopover = useCallback((popover: Exclude<TopPopoverId, 'none'>) => {
    soundEngine.playUiClick(550);
    setActivePopover((prev) => {
      const next = prev === popover ? 'none' : popover;
      if (next === 'chronicle') {
        setUnreadChronicleCount(0);
      }
      return next;
    });
  }, []);

  const handleClosePopover = useCallback(() => {
    setActivePopover('none');
  }, []);

  const handleToggleCinemaMode = useCallback(() => {
    soundEngine.playUiClick(520);
    setActivePopover('none');
    setCinemaMode((prev) => !prev);
  }, []);

  const handleToggleBottomMinimized = useCallback(() => {
    soundEngine.playUiClick(460);
    setBottomBarMinimized((prev) => !prev);
  }, []);

  const handleGenerateWorld = useCallback(
    (nextPreset: WorldPreset, nextSize?: WorldSizeId) => {
      const sizeToUse = nextSize ?? worldSize;
      setPreset(nextPreset);
      setWorldSize(sizeToUse);
      setBannerEvent(null);
      setUnreadChronicleCount(0);
      const id = localLogIdRef.current++;
      setChronicle([
        {
          id,
          year: 1,
          text: `Nació un nuevo mundo (${PRESET_NAMES[nextPreset]} · ${WORLD_SIZE_MAP[sizeToUse].label})`,
          accent: '#63b33b',
        },
      ]);
      engineRef.current?.regenerateWorld(nextPreset, sizeToUse);
    },
    [worldSize]
  );

  const handleSelectTitleSize = useCallback(
    (nextSize: WorldSizeId) => {
      soundEngine.playUiClick(520);
      handleGenerateWorld(preset, nextSize);
    },
    [preset, handleGenerateWorld]
  );

  const handleToggleBorders = useCallback(() => {
    soundEngine.playUiClick(500);
    setShowBorders((prev) => {
      const next = !prev;
      engineRef.current?.setShowBorders(next);
      return next;
    });
  }, []);

  const handleToggleClouds = useCallback(() => {
    soundEngine.playUiClick(520);
    setShowClouds((prev) => {
      const next = !prev;
      engineRef.current?.setShowClouds(next);
      return next;
    });
  }, []);

  const handleChangeWorldLaws = useCallback((next: WorldLaws) => {
    soundEngine.playUiClick(510);
    setWorldLaws(next);
    engineRef.current?.setWorldLaws(next);
  }, []);

  const handleFocusEvent = useCallback((x: number, y: number, accent: string) => {
    soundEngine.playUiClick(640);
    engineRef.current?.focusCameraOnTile(x, y, accent);
  }, []);

  const handleSaveWorld = useCallback(() => {
    const ok = engineRef.current?.saveToLocalStorage(chronicleRef.current);
    if (ok) {
      setHasSave(true);
      showTransientBanner({
        id: localLogIdRef.current++,
        year: hud.year,
        text: 'Mundo guardado en el navegador',
        accent: '#86efac',
      });
    } else {
      showTransientBanner({
        id: localLogIdRef.current++,
        year: hud.year,
        text: 'No se pudo guardar el mundo',
        accent: '#ef4444',
      });
    }
  }, [hud.year, showTransientBanner]);

  const handleLoadWorld = useCallback(() => {
    const loaded = engineRef.current?.loadFromLocalStorage();
    if (loaded) {
      setPreset(loaded.preset);
      setWorldSize(loaded.sizeId);
      setWorldLaws(loaded.worldLaws);
      setUnreadChronicleCount(0);
      if (loaded.chronicle.length > 0) {
        setChronicle(loaded.chronicle);
      }
      showTransientBanner({
        id: localLogIdRef.current++,
        year: loaded.year,
        text: `Mundo ${WORLD_SIZE_MAP[loaded.sizeId].label} cargado`,
        accent: '#f8d264',
      });
    }
  }, [showTransientBanner]);

  const handleScreenshot = useCallback(() => {
    const res = engineRef.current?.exportMapPng();
    if (!res) return;
    const link = document.createElement('a');
    link.href = res.dataUrl;
    link.download = `terrabox-anio-${res.year}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    showTransientBanner({
      id: localLogIdRef.current++,
      year: res.year,
      text: 'Captura PNG descargada',
      accent: '#7dd3fc',
    });
  }, [showTransientBanner]);

  const handleToggleMute = useCallback(() => {
    const nowMuted = soundEngine.toggleMute();
    setMuted(nowMuted);
  }, []);

  const handleRecenter = useCallback(() => {
    soundEngine.playUiClick(500);
    engineRef.current?.fitCameraToWorld(false);
  }, []);

  const handleCloseInspector = useCallback(() => {
    soundEngine.playUiClick(360);
    engineRef.current?.clearInspection();
  }, []);

  const handleInspectKingdom = useCallback((kingdomId: number) => {
    soundEngine.playUiClick(520);
    engineRef.current?.inspectKingdom(kingdomId);
  }, []);

  const handleInspectUnit = useCallback((unitId: number) => {
    soundEngine.playUiClick(560);
    engineRef.current?.inspectUnit(unitId);
  }, []);

  const handleAttachMinimap = useCallback((canvas: HTMLCanvasElement | null) => {
    engineRef.current?.attachMinimapCanvas(canvas);
  }, []);

  const handleTeleportMinimap = useCallback((nx: number, ny: number) => {
    engineRef.current?.panCameraToNormalized(nx, ny);
  }, []);

  // Keyboard shortcuts during active play
  useEffect(() => {
    if (phase !== 'PLAYING') return;

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'KeyH') {
        e.preventDefault();
        handleToggleCinemaMode();
        return;
      }

      if (e.code === 'Escape') {
        if (cinemaMode) {
          setCinemaMode(false);
        } else if (activePopover !== 'none') {
          setActivePopover('none');
        } else {
          handleCloseInspector();
        }
        return;
      }

      if (e.code === 'Tab') {
        e.preventDefault();
        const nextIdx = (TAB_ORDER.indexOf(activeTab) + 1) % TAB_ORDER.length;
        handleSelectTab(TAB_ORDER[nextIdx]);
        return;
      }

      const activeList = getToolsForTab(activeTab);
      const toolIdx = Number(e.key) - 1;
      if (toolIdx >= 0 && toolIdx < activeList.length) {
        handleSelectTool(activeList[toolIdx].id);
        return;
      }

      if (e.code === 'KeyP') {
        handleChangeSpeed(speed === 0 ? 1 : 0);
      } else if (e.code === 'KeyR') {
        handleRecenter();
      } else if (e.code === 'KeyB') {
        handleToggleBorders();
      } else if (e.code === 'KeyC') {
        handleToggleClouds();
      } else if (e.code === 'KeyL') {
        handleTogglePopover('laws');
      } else if (e.key === '[' || e.key === '-') {
        const curIdx = BRUSH_SIZES.findIndex((b) => b.id === activeBrushSize);
        if (curIdx > 0) handleSelectBrushSize(BRUSH_SIZES[curIdx - 1].id);
      } else if (e.key === ']' || e.key === '+') {
        const curIdx = BRUSH_SIZES.findIndex((b) => b.id === activeBrushSize);
        if (curIdx >= 0 && curIdx < BRUSH_SIZES.length - 1) {
          handleSelectBrushSize(BRUSH_SIZES[curIdx + 1].id);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    phase,
    activeTab,
    speed,
    activeBrushSize,
    activePopover,
    cinemaMode,
    handleSelectTab,
    handleSelectTool,
    handleChangeSpeed,
    handleRecenter,
    handleToggleBorders,
    handleToggleClouds,
    handleTogglePopover,
    handleToggleCinemaMode,
    handleSelectBrushSize,
    handleCloseInspector,
  ]);

  const cursorClass =
    phase === 'TITLE'
      ? 'cursor-default'
      : cursorMode === 'grabbing'
      ? 'cursor-grabbing'
      : cursorMode === 'grab'
      ? 'cursor-grab'
      : cursorMode === 'inspect'
      ? 'cursor-pointer'
      : 'cursor-crosshair';

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0b192c]">
      {/* Isolated 100% full-viewport pixel-art Canvas */}
      <canvas
        ref={canvasRef}
        className={`pixelated block h-full w-full touch-none ${cursorClass}`}
      />

      {phase === 'TITLE' ? (
        <TitleOverlay
          selectedPreset={preset}
          selectedSize={worldSize}
          onSelectPreset={(p) => handleGenerateWorld(p, worldSize)}
          onSelectSize={handleSelectTitleSize}
          onStart={handleStartGame}
        />
      ) : cinemaMode ? (
        /* 100% clean Cinema Mode with a single discrete corner button to restore the HUD */
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={handleToggleCinemaMode}
          title="Mostrar interfaz (H)"
          aria-label="Mostrar interfaz (H)"
          className="fixed top-2.5 right-2.5 z-30 flex h-8 w-8 items-center justify-center border-2 border-[#090d14]/80 bg-[#121824]/55 text-[#c8d5e6]/80 hover:bg-[#1a2333]/95 hover:text-[#f8d264] transition-colors cursor-pointer"
        >
          <Eye className="h-4 w-4" />
        </button>
      ) : (
        <>
          <TopHud
            hud={hud}
            speed={speed}
            muted={muted}
            activePopover={activePopover}
            unreadChronicleCount={unreadChronicleCount}
            bannerEvent={bannerEvent}
            onChangeSpeed={handleChangeSpeed}
            onTogglePopover={handleTogglePopover}
            onFocusEvent={handleFocusEvent}
            onToggleMute={handleToggleMute}
            onToggleCinemaMode={handleToggleCinemaMode}
          />

          {/* Single-active floating popovers anchored to the top bar */}
          {activePopover === 'new_world' && (
            <NewWorldPopover
              currentPreset={preset}
              currentSize={worldSize}
              onGenerateWorld={handleGenerateWorld}
              onClose={handleClosePopover}
            />
          )}
          {activePopover === 'laws' && (
            <WorldLawsPopover
              laws={worldLaws}
              currentYear={hud.year}
              onChangeLaws={handleChangeWorldLaws}
              onClose={handleClosePopover}
            />
          )}
          {activePopover === 'chronicle' && (
            <WorldChronicle
              entries={chronicle}
              onFocusEvent={handleFocusEvent}
              onClose={handleClosePopover}
            />
          )}
          {activePopover === 'save_load' && (
            <SaveLoadPopover
              hasSave={hasSave}
              showBorders={showBorders}
              showClouds={showClouds}
              onSaveWorld={handleSaveWorld}
              onLoadWorld={handleLoadWorld}
              onScreenshot={handleScreenshot}
              onToggleBorders={handleToggleBorders}
              onToggleClouds={handleToggleClouds}
              onRecenter={handleRecenter}
              onClose={handleClosePopover}
            />
          )}

          {hud.inspection && (
            <InspectorCard
              data={hud.inspection}
              onClose={handleCloseInspector}
              onInspectKingdom={handleInspectKingdom}
              onInspectUnit={handleInspectUnit}
            />
          )}

          <Minimap
            worldWidth={hud.worldWidth}
            worldHeight={hud.worldHeight}
            onAttachCanvas={handleAttachMinimap}
            onTeleport={handleTeleportMinimap}
          />

          <BottomToolbar
            activeTab={activeTab}
            activeTool={activeTool}
            activeBrushSize={activeBrushSize}
            minimized={bottomBarMinimized}
            onSelectTab={handleSelectTab}
            onSelectTool={handleSelectTool}
            onSelectBrushSize={handleSelectBrushSize}
            onToggleMinimized={handleToggleBottomMinimized}
          />
        </>
      )}
    </main>
  );
}
