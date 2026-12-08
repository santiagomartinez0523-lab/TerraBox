import React, { useEffect, useRef } from 'react';
import { Crosshair, ScrollText, X } from 'lucide-react';
import { ChronicleEntry } from '../engine/worldStorage';

interface WorldChronicleProps {
  entries: ChronicleEntry[];
  onFocusEvent: (x: number, y: number, accent: string) => void;
  onClose: () => void;
}

export const WorldChronicle: React.FC<WorldChronicleProps> = React.memo(
  ({ entries, onFocusEvent, onClose }) => {
    const panelRef = useRef<HTMLElement | null>(null);

    useEffect(() => {
      const handlePointerDown = (e: PointerEvent) => {
        const target = e.target as HTMLElement | null;
        if (!target) return;
        if (target.closest('[data-popover-trigger="true"]')) return;
        if (panelRef.current && !panelRef.current.contains(target)) {
          onClose();
        }
      };
      window.addEventListener('pointerdown', handlePointerDown);
      return () => window.removeEventListener('pointerdown', handlePointerDown);
    }, [onClose]);

    return (
      <aside
        ref={panelRef}
        role="dialog"
        aria-label="Crónica del Mundo"
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto pixel-panel fixed top-14 right-3 z-30 w-[308px] sm:w-[336px] text-[#e6edf5]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b-2 border-[#090d14] bg-[#1a2333] px-3 py-2">
          <div className="flex items-center gap-2 min-w-0">
            <ScrollText className="h-3.5 w-3.5 shrink-0 text-[#f8d264]" />
            <h2 className="font-pixel text-xs text-[#f8d264] whitespace-nowrap">
              Crónica del Mundo
            </h2>
            <span className="font-mono-num text-[10px] text-[#8095b0]">
              ({entries.length})
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar Crónica del Mundo"
            title="Cerrar (Esc)"
            className="pixel-btn flex h-6 w-6 items-center justify-center text-[#9db0c9] hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Scrollable Chronicle Entries */}
        <div className="max-h-[280px] overflow-y-auto px-1.5 py-1">
          {entries.length === 0 ? (
            <p className="px-2 py-2 text-[11px] text-[#8396b0]">
              El mundo espera sus primeros hitos históricos...
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-[#202b3d]/80">
              {entries.map((entry) => {
                const hasLocation = entry.x !== undefined && entry.y !== undefined;
                if (hasLocation) {
                  return (
                    <li key={entry.id}>
                      <button
                        type="button"
                        onClick={() => onFocusEvent(entry.x!, entry.y!, entry.accent)}
                        title="Ir al lugar de este evento"
                        className="group flex w-full items-start justify-between gap-2 px-1.5 py-1.5 text-left text-[11px] leading-snug text-[#d6e1ee] hover:bg-[#1e293d]/95 transition-colors cursor-pointer"
                      >
                        <span className="flex items-start gap-2 min-w-0">
                          <span
                            className="mt-1 h-2 w-2 shrink-0 border border-[#090d14]"
                            style={{ backgroundColor: entry.accent }}
                            aria-hidden="true"
                          />
                          <span className="min-w-0">
                            <strong className="font-mono-num text-[#f8d264] font-semibold mr-1">
                              Año {entry.year}:
                            </strong>
                            <span>{entry.text}</span>
                          </span>
                        </span>
                        <Crosshair
                          className="mt-0.5 h-3 w-3 shrink-0 text-[#647b99] opacity-65 group-hover:text-[#7dd3fc] group-hover:opacity-100 transition-opacity"
                          aria-hidden="true"
                        />
                      </button>
                    </li>
                  );
                }

                return (
                  <li
                    key={entry.id}
                    className="flex items-start gap-2 px-1.5 py-1.5 text-[11px] leading-snug text-[#d6e1ee]"
                  >
                    <span
                      className="mt-1 h-2 w-2 shrink-0 border border-[#090d14]"
                      style={{ backgroundColor: entry.accent }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <strong className="font-mono-num text-[#f8d264] font-semibold mr-1">
                        Año {entry.year}:
                      </strong>
                      <span>{entry.text}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    );
  }
);

WorldChronicle.displayName = 'WorldChronicle';
