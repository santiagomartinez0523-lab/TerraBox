import React, { useState } from 'react';
import { ChevronDown, ChevronUp, ScrollText } from 'lucide-react';
import { ChronicleEntry } from '../engine/worldStorage';

interface WorldChronicleProps {
  entries: ChronicleEntry[];
}

export const WorldChronicle: React.FC<WorldChronicleProps> = ({ entries }) => {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <section
      aria-label="Crónica del Mundo"
      className="pointer-events-auto fixed top-16 left-3 z-20 w-[268px] sm:w-[292px] border-2 border-[#090d14] bg-[#121824]/88 shadow-[inset_0_2px_0_0_#263247,0_4px_0_0_rgba(5,9,15,0.65)]"
    >
      {/* Collapsible Header */}
      <button
        type="button"
        onClick={() => setCollapsed((c) => !c)}
        aria-expanded={!collapsed}
        className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left hover:bg-[#1b2436]/90 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <ScrollText className="h-3.5 w-3.5 shrink-0 text-[#f8d264]" />
          <span className="font-pixel text-[11px] text-[#f0f5fa] whitespace-nowrap">
            Crónica del Mundo
          </span>
          <span className="font-mono-num text-[10px] text-[#8095b0]">
            ({entries.length})
          </span>
        </div>
        {collapsed ? (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#9ab0cb]" />
        ) : (
          <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#9ab0cb]" />
        )}
      </button>

      {/* Scrollable Chronicle Entries */}
      {!collapsed && (
        <div className="max-h-[158px] overflow-y-auto border-t-2 border-[#090d14] px-2.5 py-1.5">
          {entries.length === 0 ? (
            <p className="py-1.5 text-[11px] text-[#8396b0]">
              El mundo espera sus primeros hitos históricos...
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-[#202b3d]/80">
              {entries.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-start gap-2 py-1.5 text-[11px] leading-snug text-[#d6e1ee]"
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
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};
