import { useCallback, useEffect, useRef, useState } from 'react';
import { BottomToolbar } from './components/BottomToolbar';
import { InspectorCard } from './components/InspectorCard';
import { Minimap } from './components/Minimap';
import { TitleOverlay } from './components/TitleOverlay';
import { TopHud } from './components/TopHud';
import { WorldChronicle } from './components/WorldChronicle';
import { soundEngine } from './engine/sound';
import {
  BRUSH_SIZES,
  BrushSizeId,
  CIV_TOOLS,
  CREATURE_TOOLS,
  GamePhase,
  HudSnapshot,
  NATURE_TOOLS,
  SimSpeed,
  TERRAIN_TOOLS,
  ToolbarTab,
  ToolId,
  WORLD_SIZE_MAP,
  WorldBannerEvent,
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

const TAB_ORDER: ToolbarTab[] = ['terrain', 'nature', 'civ', 'creatures'];

const PRESET_NAMES: Record<WorldPreset, string> = {
  continent: 'Continente',
  archipelago: 'Archipiélago',
  ring: 'Anillo',
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<WorldEngine | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const chronicleRef = useRef<ChronicleEntry[]>([]);
  const localLogIdRef = useRef(100000);

  const [phase, setPhase] = useState<GamePhase>('TITLE');
  const [preset, setPreset] = useState<WorldPreset>('continent');
  const [worldSize, setWorldSize] = useState<WorldSizeId>('normal');
  const [activeTab, setActiveTab] = useState<ToolbarTab>('terrain');
  const [activeTool, setActiveTool] = useState<ToolId>('grass');
  const [activeBrushSize, setActiveBrushSize] = useState<BrushSizeId>('medium');
  const [speed, setSpeed] = useState<SimSpeed>(1);
  const [muted, setMuted] = useState(false);
  const [showBorders, setShowBorders] = useState(true);
  const [showClouds, setShowClouds] = useState(true);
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
  const [cursorMode, setCursorMode] = useState<'paint' | 'grab' | 'grabbing' | 'inspect'>('paint');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    chronicleRef.current = chronicle;
  }, [chronicle]);

  const showTransientBanner = useCallback((evt: WorldBannerEvent) => {
    setBannerEvent(evt);
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(() => {
      setBannerEvent((prev) => (prev?.id === evt.id ? null : prev));
    }, 3400);
  }, []);

  const handleWorldEvent = useCallback(
    (evt: WorldBannerEvent) => {
      showTransientBanner(evt);
      setChronicle((prev) => {
        const entry: ChronicleEntry = {
          id: evt.id,
          year: evt.year,
          text: evt.text,
          accent: evt.accent,
        };
        return [entry, ...prev].slice(0, 45);
      });
    },
    [showTransientBanner]
  );

  // Mount isolated 60fps canvas engine once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new WorldEngine(
      canvas,
      'continent',
      'normal',
      (snapshot) => setHud(snapshot),
      (mode) => setCursorMode(mode),
      handleWorldEvent
    );
    engineRef.current = engine;

    return () => {
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      engine.destroy();
      engineRef.current = null;
    };
  }, [handleWorldEvent]);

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
    soundEngine.playUiClick(
      tab === 'creatures' ? 640 : tab === 'civ' ? 600 : tab === 'nature' ? 540 : 450
    );
    setActiveTab(tab);
    const defaultTool =
      tab === 'terrain'
        ? TERRAIN_TOOLS[3].id
        : tab === 'nature'
        ? NATURE_TOOLS[0].id
        : tab === 'civ'
        ? CIV_TOOLS[0].id
        : CREATURE_TOOLS[0].id;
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

  const handleGenerateWorld = useCallback(
    (nextPreset: WorldPreset, nextSize?: WorldSizeId) => {
      const sizeToUse = nextSize ?? worldSize;
      setPreset(nextPreset);
      setWorldSize(sizeToUse);
      setBannerEvent(null);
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

  const handleZoomIn = useCallback(() => {
    soundEngine.playUiClick(540);
    engineRef.current?.zoomByStep(1.3);
  }, []);

  const handleZoomOut = useCallback(() => {
    soundEngine.playUiClick(380);
    engineRef.current?.zoomByStep(1 / 1.3);
  }, []);

  const handleCloseInspector = useCallback(() => {
    soundEngine.playUiClick(360);
    engineRef.current?.clearInspection();
  }, []);

  const handleInspectKingdom = useCallback((kingdomId: number) => {
    soundEngine.playUiClick(520);
    engineRef.current?.inspectKingdom(kingdomId);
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

      if (e.code === 'Tab') {
        e.preventDefault();
        const nextIdx = (TAB_ORDER.indexOf(activeTab) + 1) % TAB_ORDER.length;
        handleSelectTab(TAB_ORDER[nextIdx]);
        return;
      }

      if (e.code === 'Escape') {
        handleCloseInspector();
        return;
      }

      const activeList =
        activeTab === 'terrain'
          ? TERRAIN_TOOLS
          : activeTab === 'nature'
          ? NATURE_TOOLS
          : activeTab === 'civ'
          ? CIV_TOOLS
          : CREATURE_TOOLS;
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
    handleSelectTab,
    handleSelectTool,
    handleChangeSpeed,
    handleRecenter,
    handleToggleBorders,
    handleToggleClouds,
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
      {/* Isolated full-viewport pixel-art Canvas */}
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
      ) : (
        <>
          <TopHud
            hud={hud}
            speed={speed}
            muted={muted}
            showBorders={showBorders}
            showClouds={showClouds}
            hasSave={hasSave}
            bannerEvent={bannerEvent}
            onChangeSpeed={handleChangeSpeed}
            onToggleBorders={handleToggleBorders}
            onToggleClouds={handleToggleClouds}
            onSaveWorld={handleSaveWorld}
            onLoadWorld={handleLoadWorld}
            onScreenshot={handleScreenshot}
            onToggleMute={handleToggleMute}
            onRecenter={handleRecenter}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
          />
          <WorldChronicle entries={chronicle} />
          {hud.inspection && (
            <InspectorCard
              data={hud.inspection}
              onClose={handleCloseInspector}
              onInspectKingdom={handleInspectKingdom}
            />
          )}
          <Minimap
            worldWidth={hud.worldWidth}
            worldHeight={hud.worldHeight}
            worldSizeId={hud.worldSizeId}
            onAttachCanvas={handleAttachMinimap}
            onTeleport={handleTeleportMinimap}
          />
          <BottomToolbar
            activeTab={activeTab}
            activeTool={activeTool}
            activeBrushSize={activeBrushSize}
            currentPreset={preset}
            currentSize={worldSize}
            onSelectTab={handleSelectTab}
            onSelectTool={handleSelectTool}
            onSelectBrushSize={handleSelectBrushSize}
            onGenerateWorld={handleGenerateWorld}
          />
        </>
      )}
    </main>
  );
}
