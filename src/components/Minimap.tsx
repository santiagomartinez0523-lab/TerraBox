import React, { useEffect, useRef, useState } from 'react';
import { Eye, Map as MapIcon, X } from 'lucide-react';

interface MinimapProps {
  worldWidth: number;
  worldHeight: number;
  onAttachCanvas: (canvas: HTMLCanvasElement | null) => void;
  onTeleport: (normX: number, normY: number) => void;
}

export const Minimap: React.FC<MinimapProps> = React.memo(
  ({ worldWidth, worldHeight, onAttachCanvas, onTeleport }) => {
    // Visible by default with quick X button to hide
    const [visible, setVisible] = useState(true);
    const [isDragging, setIsDragging] = useState(false);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const draggingRef = useRef(false);

    const canvasW = 200;
    const canvasH = Math.max(
      92,
      Math.round(canvasW * (worldHeight / Math.max(1, worldWidth)))
    );

    useEffect(() => {
      if (!visible) {
        onAttachCanvas(null);
        return;
      }
      const el = canvasRef.current;
      onAttachCanvas(el);
      return () => {
        onAttachCanvas(null);
      };
    }, [visible, worldWidth, worldHeight, onAttachCanvas]);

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

    if (!visible) {
      return (
        <div
          className="fixed bottom-3 right-3 z-20 select-none"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setVisible(true)}
            title="Mostrar minimapa"
            aria-label="Mostrar minimapa"
            className="pixel-panel flex h-8 items-center gap-1.5 px-2 text-[#c8d5e6] hover:bg-[#1e293d] hover:text-[#f8d264] transition-colors cursor-pointer"
          >
            <MapIcon className="h-3.5 w-3.5 text-[#f8d264]" />
            <Eye className="h-3 w-3 text-[#9eb2cb]" />
          </button>
        </div>
      );
    }

    return (
      <div
        className="fixed bottom-3 right-3 z-20 select-none"
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        <div className="pixel-panel overflow-hidden">
          {/* Ultra-slim header with quick X close button */}
          <div className="flex items-center justify-between gap-2 bg-[#162133] px-2 py-1 border-b border-[#25354f]">
            <span className="flex items-center gap-1.5 min-w-0">
              <MapIcon className="w-3 h-3 text-[#f8d264] shrink-0" />
              <span className="font-pixel text-[8px] text-[#f4f7fc] tracking-wider">
                MAPA
              </span>
              <span className="text-[9px] font-mono-num text-[#8eb4de]">
                {worldWidth}×{worldHeight}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setVisible(false)}
              title="Ocultar minimapa"
              aria-label="Ocultar minimapa"
              className="flex h-4 w-4 items-center justify-center text-[#9cb3cf] hover:text-white hover:bg-[#24344d] cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>

          {/* Interactive minimap canvas */}
          <div className="p-1 bg-[#0a1322]">
            <div className="relative border-2 border-[#050a14] bg-[#0b192c]">
              <canvas
                ref={canvasRef}
                width={canvasW}
                height={canvasH}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onContextMenu={(e) => e.preventDefault()}
                title="Clic o arrastra para mover la cámara"
                className={`pixelated block w-[156px] sm:w-[184px] h-auto ${
                  isDragging ? 'cursor-grabbing' : 'cursor-crosshair'
                }`}
              />
            </div>
          </div>
        </div>
      </div>
    );
  }
);

Minimap.displayName = 'Minimap';
