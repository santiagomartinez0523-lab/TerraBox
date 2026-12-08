import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Map as MapIcon } from 'lucide-react';
import { WORLD_SIZE_MAP, WorldSizeId } from '../engine/types';

interface MinimapProps {
  worldWidth: number;
  worldHeight: number;
  worldSizeId: WorldSizeId;
  onAttachCanvas: (canvas: HTMLCanvasElement | null) => void;
  onTeleport: (normX: number, normY: number) => void;
}

export const Minimap: React.FC<MinimapProps> = ({
  worldWidth,
  worldHeight,
  worldSizeId,
  onAttachCanvas,
  onTeleport,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);

  const canvasW = 220;
  const canvasH = Math.max(100, Math.round(canvasW * (worldHeight / Math.max(1, worldWidth))));
  const sizeSpec = WORLD_SIZE_MAP[worldSizeId];

  useEffect(() => {
    if (collapsed) {
      onAttachCanvas(null);
      return;
    }
    const el = canvasRef.current;
    onAttachCanvas(el);
    return () => {
      onAttachCanvas(null);
    };
  }, [collapsed, worldWidth, worldHeight, onAttachCanvas]);

  const teleportFromEvent = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    onTeleport(nx, ny);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    e.preventDefault();
    draggingRef.current = true;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    teleportFromEvent(e);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current) return;
    e.stopPropagation();
    teleportFromEvent(e);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current) return;
    e.stopPropagation();
    draggingRef.current = false;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <div
      className="fixed bottom-[116px] right-3 z-20 select-none"
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="pixel-panel overflow-hidden">
        {/* Compact retro header */}
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="w-full flex items-center justify-between gap-2 px-2 py-1 bg-[#162133] hover:bg-[#1e2d45] border-b border-[#2c415e] text-left cursor-pointer"
          title={collapsed ? 'Mostrar minimapa' : 'Ocultar minimapa'}
        >
          <span className="flex items-center gap-1.5">
            <MapIcon className="w-3.5 h-3.5 text-[#f8d264] shrink-0" />
            <span className="font-pixel text-[8px] text-[#f4f7fc] tracking-wider">MAPA</span>
            <span className="text-[10px] font-mono text-[#8eb4de]">
              {worldWidth}×{worldHeight}
            </span>
          </span>
          <span className="flex items-center gap-1">
            <span className="text-[9px] font-bold uppercase tracking-wide text-[#f8d264]/90 hidden sm:inline">
              {sizeSpec.label}
            </span>
            {collapsed ? (
              <ChevronUp className="w-3.5 h-3.5 text-[#9cb3cf]" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-[#9cb3cf]" />
            )}
          </span>
        </button>

        {/* Interactive minimap viewport */}
        {!collapsed && (
          <div className="p-1.5 bg-[#0a1322]">
            <div className="relative border-2 border-[#050a14] bg-[#0b192c] shadow-[inset_0_0_0_1px_rgba(148,184,228,0.22)]">
              <canvas
                ref={canvasRef}
                width={canvasW}
                height={canvasH}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onContextMenu={(e) => e.preventDefault()}
                title="Clic o arrastra para mover la cámara al instante"
                className={`pixelated block w-[176px] sm:w-[208px] h-auto ${
                  isDragging ? 'cursor-grabbing' : 'cursor-crosshair'
                }`}
              />
            </div>
            <div className="mt-1 flex items-center justify-between text-[9px] text-[#7c94b3] px-0.5">
              <span>Clic o arrastra para navegar</span>
              <span className="inline-flex items-center gap-1 text-[#cfe0f5]">
                <span className="inline-block w-2.5 h-1.5 border border-white/95" />
                Cámara
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
