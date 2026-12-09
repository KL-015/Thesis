import React, { useEffect, useRef, useState } from 'react';
import { militaryTimeToMinutes } from '../../utils/timeConflict';

interface TimeWheelPickerProps {
  isOpen: boolean;
  title?: string;
  value: string;
  onConfirm: (militaryTime: string) => void;
  onCancel: () => void;
}

const ITEM_HEIGHT = 44;
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);

export const TimeWheelPicker: React.FC<TimeWheelPickerProps> = ({
  isOpen,
  title = 'Select Time (24H)',
  value,
  onConfirm,
  onCancel,
}) => {
  const initialTotalMinutes = militaryTimeToMinutes(value || '0900H');
  const [selectedHour, setSelectedHour] = useState<number>(Math.floor(initialTotalMinutes / 60));
  const [selectedMinute, setSelectedMinute] = useState<number>(initialTotalMinutes % 60);

  const hourListRef = useRef<HTMLDivElement | null>(null);
  const minuteListRef = useRef<HTMLDivElement | null>(null);
  const isProgrammaticScrollRef = useRef<boolean>(false);

  // Sync wheel positions whenever picker opens or input value changes
  useEffect(() => {
    if (!isOpen) return;
    const total = militaryTimeToMinutes(value || '0900H');
    const hr = Math.floor(total / 60);
    const min = total % 60;
    setSelectedHour(hr);
    setSelectedMinute(min);

    isProgrammaticScrollRef.current = true;
    const raf = requestAnimationFrame(() => {
      if (hourListRef.current) {
        hourListRef.current.scrollTop = hr * ITEM_HEIGHT;
      }
      if (minuteListRef.current) {
        minuteListRef.current.scrollTop = min * ITEM_HEIGHT;
      }
      window.setTimeout(() => {
        isProgrammaticScrollRef.current = false;
      }, 60);
    });

    return () => cancelAnimationFrame(raf);
  }, [isOpen, value]);

  if (!isOpen) return null;

  const handleHourScroll = () => {
    if (isProgrammaticScrollRef.current || !hourListRef.current) return;
    const idx = Math.round(hourListRef.current.scrollTop / ITEM_HEIGHT);
    const bounded = Math.max(0, Math.min(23, idx));
    if (bounded !== selectedHour) {
      setSelectedHour(bounded);
    }
  };

  const handleMinuteScroll = () => {
    if (isProgrammaticScrollRef.current || !minuteListRef.current) return;
    const idx = Math.round(minuteListRef.current.scrollTop / ITEM_HEIGHT);
    const bounded = Math.max(0, Math.min(59, idx));
    if (bounded !== selectedMinute) {
      setSelectedMinute(bounded);
    }
  };

  const scrollToHour = (hr: number) => {
    const bounded = Math.max(0, Math.min(23, hr));
    setSelectedHour(bounded);
    hourListRef.current?.scrollTo({
      top: bounded * ITEM_HEIGHT,
      behavior: 'smooth',
    });
  };

  const scrollToMinute = (min: number) => {
    const bounded = Math.max(0, Math.min(59, min));
    setSelectedMinute(bounded);
    minuteListRef.current?.scrollTo({
      top: bounded * ITEM_HEIGHT,
      behavior: 'smooth',
    });
  };

  const paddedHour = String(selectedHour).padStart(2, '0');
  const paddedMinute = String(selectedMinute).padStart(2, '0');

  const handleSet = () => {
    onConfirm(`${paddedHour}${paddedMinute}H`);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-[300px] bg-[#f2f4f7] text-[#111827] rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.65)] border border-black/20 overflow-hidden select-none">
        {/* Top Live Preview Header */}
        <div className="px-4 py-3 bg-[#ffffff] border-b border-black/10 flex items-center justify-between">
          <span className="text-xs font-semibold text-[#4b5563]">{title}</span>
          <span className="text-base font-bold font-mono tabular-nums text-[#111827] tracking-wide">
            {paddedHour}:{paddedMinute}
          </span>
        </div>

        {/* Column Labels (24H Hour & Minute — no seconds) */}
        <div className="grid grid-cols-2 bg-[#f3f4f6] border-b border-black/10 text-center text-[11px] font-semibold text-[#6b7280]">
          <div className="py-2 border-r border-black/10">Hour (00–23)</div>
          <div className="py-2">Minute (00–59)</div>
        </div>

        {/* Cylindrical Dark Drum Wheel Area */}
        <div className="p-3 bg-[#e5e7eb]">
          <div className="relative h-[220px] rounded-xl bg-gradient-to-b from-[#050505] via-[#262626] to-[#050505] border border-black shadow-inner overflow-hidden">
            {/* Top & bottom cylindrical depth fade overlays */}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[84px] bg-gradient-to-b from-black/95 via-black/65 to-transparent z-10" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[84px] bg-gradient-to-t from-black/95 via-black/65 to-transparent z-10" />

            {/* Center active row highlight bar */}
            <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-[44px] border-y border-white/25 bg-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] z-10 flex items-center justify-center">
              <span className="text-xl font-bold text-white/80 font-mono pb-0.5">:</span>
            </div>

            {/* Vertical divider between Hour & Minute drums */}
            <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-black/70 z-10" />

            <div className="grid grid-cols-2 h-full">
              {/* Hour Column (00-23) */}
              <div
                ref={hourListRef}
                onScroll={handleHourScroll}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    scrollToHour(selectedHour - 1);
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    scrollToHour(selectedHour + 1);
                  }
                }}
                className="h-full overflow-y-auto snap-y snap-mandatory no-scrollbar py-[88px] focus:outline-none touch-pan-y"
                aria-label="Hour"
              >
                {HOURS.map((hr) => {
                  const isActive = hr === selectedHour;
                  return (
                    <button
                      key={hr}
                      type="button"
                      onClick={() => scrollToHour(hr)}
                      className={`w-full h-[44px] snap-center flex items-center justify-center font-mono tabular-nums transition-colors cursor-pointer ${
                        isActive
                          ? 'text-2xl font-bold text-[#ffffff]'
                          : 'text-lg font-semibold text-[#9ca3af] hover:text-[#e5e7eb]'
                      }`}
                    >
                      {String(hr).padStart(2, '0')}
                    </button>
                  );
                })}
              </div>

              {/* Minute Column (00-59) */}
              <div
                ref={minuteListRef}
                onScroll={handleMinuteScroll}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    scrollToMinute(selectedMinute - 1);
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    scrollToMinute(selectedMinute + 1);
                  }
                }}
                className="h-full overflow-y-auto snap-y snap-mandatory no-scrollbar py-[88px] focus:outline-none touch-pan-y"
                aria-label="Minute"
              >
                {MINUTES.map((min) => {
                  const isActive = min === selectedMinute;
                  return (
                    <button
                      key={min}
                      type="button"
                      onClick={() => scrollToMinute(min)}
                      className={`w-full h-[44px] snap-center flex items-center justify-center font-mono tabular-nums transition-colors cursor-pointer ${
                        isActive
                          ? 'text-2xl font-bold text-[#ffffff]'
                          : 'text-lg font-semibold text-[#9ca3af] hover:text-[#e5e7eb]'
                      }`}
                    >
                      {String(min).padStart(2, '0')}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Set / Cancel Controls */}
        <div className="px-3 pb-3 pt-1 grid grid-cols-2 gap-2.5 bg-[#e5e7eb]">
          <button
            type="button"
            onClick={handleSet}
            className="min-h-[44px] py-2.5 px-4 bg-gradient-to-b from-[#38bdf8] to-[#0284c7] hover:from-[#0ea5e9] hover:to-[#0369a1] active:scale-[0.98] text-[#ffffff] text-xs font-bold rounded-lg border border-[#0369a1] shadow-sm transition-all cursor-pointer"
          >
            Set
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] py-2.5 px-4 bg-gradient-to-b from-[#ffffff] to-[#e5e7eb] hover:to-[#d1d5db] active:scale-[0.98] text-[#1f2937] text-xs font-semibold rounded-lg border border-black/20 shadow-xs transition-all cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
