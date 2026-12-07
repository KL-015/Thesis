import React, { useState, useMemo, useEffect } from 'react';
import { useFleet } from '../../context/FleetContext';
import { FleetEvent } from '../../types';
import {
  formatMilitaryRange,
  toISODateString,
} from '../../utils/timeConflict';
import {
  Calendar as CalendarIcon,
  Plus,
  AlertTriangle,
  AlertOctagon,
  MapPin,
  Trash2,
  Edit2,
  X,
  ChevronLeft,
  ChevronRight,
  Sparkles,
} from 'lucide-react';

export const FleetCalendarView: React.FC<{ onOpenLogin: () => void }> = ({ onOpenLogin }) => {
  const {
    events,
    addFleetEvent,
    updateFleetEvent,
    deleteFleetEvent,
    checkConflicts,
    hasSchedulingPermission,
  } = useFleet();

  // Always open on the user's current month and current date
  const [todayStr, setTodayStr] = useState<string>(() => toISODateString(new Date()));
  const [viewYear, setViewYear] = useState<number>(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => new Date().getMonth());
  const [selectedDate, setSelectedDate] = useState<string>(() => toISODateString(new Date()));
  const [highlightEventDates, setHighlightEventDates] = useState<boolean>(true);

  // Keep today highlight accurate if date changes while calendar stays open
  useEffect(() => {
    const syncToday = () => {
      const latest = toISODateString(new Date());
      setTodayStr((prev) => (prev === latest ? prev : latest));
    };
    const timer = window.setInterval(syncToday, 60000);
    window.addEventListener('focus', syncToday);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', syncToday);
    };
  }, []);

  // Modal states
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<FleetEvent | null>(null);

  // Form fields
  const [eventName, setEventName] = useState('');
  const [eventDate, setEventDate] = useState(selectedDate);
  const [startTime, setStartTime] = useState('0900H');
  const [endTime, setEndTime] = useState('1100H');
  const [location, setLocation] = useState('');
  const [details, setDetails] = useState('');

  // Conflict Dialog States
  const [calendarAlarmActive, setCalendarAlarmActive] = useState(false);
  const [dailyWarningActive, setDailyWarningActive] = useState(false);
  const [detectedCalendarConflicts, setDetectedCalendarConflicts] = useState<FleetEvent[]>([]);
  const [detectedDailyConflicts, setDetectedDailyConflicts] = useState<any[]>([]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleToday = () => {
    const today = new Date();
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setSelectedDate(toISODateString(today));
  };

  const monthName = useMemo(() => {
    return new Date(viewYear, viewMonth, 1).toLocaleString('en-US', {
      month: 'long',
      year: 'numeric',
    });
  }, [viewYear, viewMonth]);

  // Formatted date string for the right panel: "Mon, Oct 19, 2026"
  const formattedSelectedDate = useMemo(() => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    if (!y || !m || !d) return selectedDate;
    const dateObj = new Date(y, m - 1, d);
    return dateObj.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }, [selectedDate]);

  // Map of events grouped by date
  const eventsByDate = useMemo(() => {
    const map = new Map<string, FleetEvent[]>();
    events.forEach((ev) => {
      const list = map.get(ev.date) || [];
      list.push(ev);
      map.set(ev.date, list);
    });
    return map;
  }, [events]);

  // Generate 7-column calendar matrix
  const calendarCells = useMemo(() => {
    const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay(); // 0 = Sun, 1 = Mon ...
    const daysInCurrentMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

    const cells: {
      dayNumber: number;
      dateStr: string;
      isCurrentMonth: boolean;
      isPrevMonth: boolean;
      isNextMonth: boolean;
    }[] = [];

    // Previous month filler days
    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const day = daysInPrevMonth - i;
      const prevM = viewMonth === 0 ? 11 : viewMonth - 1;
      const prevY = viewMonth === 0 ? viewYear - 1 : viewYear;
      const dateStr = `${prevY}-${String(prevM + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      cells.push({
        dayNumber: day,
        dateStr,
        isCurrentMonth: false,
        isPrevMonth: true,
        isNextMonth: false,
      });
    }

    // Current month days
    for (let day = 1; day <= daysInCurrentMonth; day++) {
      const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      cells.push({
        dayNumber: day,
        dateStr,
        isCurrentMonth: true,
        isPrevMonth: false,
        isNextMonth: false,
      });
    }

    // Next month filler days to complete grid rows
    const remaining = (7 - (cells.length % 7)) % 7;
    for (let day = 1; day <= remaining; day++) {
      const nextM = viewMonth === 11 ? 0 : viewMonth + 1;
      const nextY = viewMonth === 11 ? viewYear + 1 : viewYear;
      const dateStr = `${nextY}-${String(nextM + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      cells.push({
        dayNumber: day,
        dateStr,
        isCurrentMonth: false,
        isPrevMonth: false,
        isNextMonth: true,
      });
    }

    return cells;
  }, [viewYear, viewMonth]);

  // Events for currently selected date
  const selectedDayEvents = useMemo(() => {
    return events.filter((ev) => ev.date === selectedDate);
  }, [events, selectedDate]);

  const openCreateModal = () => {
    setEditingEvent(null);
    setEventName('');
    setEventDate(selectedDate);
    setStartTime('0900H');
    setEndTime('1100H');
    setLocation('');
    setDetails('');
    setCalendarAlarmActive(false);
    setDailyWarningActive(false);
    setIsFormOpen(true);
  };

  const openEditModal = (event: FleetEvent) => {
    setEditingEvent(event);
    setEventName(event.name);
    setEventDate(event.date);
    setStartTime(event.startTime);
    setEndTime(event.endTime);
    setLocation(event.location);
    setDetails(event.details || '');
    setCalendarAlarmActive(false);
    setDailyWarningActive(false);
    setIsFormOpen(true);
  };

  const liveConflictResult = useMemo(() => {
    if (!isFormOpen) return null;
    return checkConflicts({
      id: editingEvent?.id,
      date: eventDate,
      startTime,
      endTime,
    });
  }, [isFormOpen, editingEvent, eventDate, startTime, endTime, checkConflicts]);

  const handleScheduleSubmit = async (e?: React.FormEvent, forceBypassAlarm = false) => {
    if (e) e.preventDefault();
    if (!eventName.trim() || !eventDate || !startTime || !endTime) return;

    const conflictResult = checkConflicts({
      id: editingEvent?.id,
      date: eventDate,
      startTime,
      endTime,
    });

    // 1. Direct Calendar-to-Calendar conflict blocks double-booking ("already a schedule on that time")
    if (conflictResult.hasCalendarConflict) {
      setDetectedCalendarConflicts(conflictResult.calendarConflicts);
      setDetectedDailyConflicts(conflictResult.dailyConflicts);
      setCalendarAlarmActive(true);
      return;
    }

    // 2. Daily Activity overlap triggers WARNING only
    if (conflictResult.hasDailyConflict && !dailyWarningActive && !forceBypassAlarm) {
      setDetectedDailyConflicts(conflictResult.dailyConflicts);
      setDailyWarningActive(true);
      return;
    }

    if (editingEvent) {
      await updateFleetEvent(editingEvent.id, {
        name: eventName.trim(),
        date: eventDate,
        startTime,
        endTime,
        location: location.trim(),
        details: details.trim(),
      });
    } else {
      await addFleetEvent({
        name: eventName.trim(),
        date: eventDate,
        startTime,
        endTime,
        location: location.trim(),
        details: details.trim(),
      });
    }

    setIsFormOpen(false);
    setCalendarAlarmActive(false);
    setDailyWarningActive(false);
    setEditingEvent(null);
  };

  return (
    <div className="max-w-6xl mx-auto py-2 text-white">
      {/* Top Header Glass Banner */}
      <div className="p-6 sm:p-7 bg-white/12 backdrop-blur-2xl rounded-3xl border border-white/25 shadow-[0_15px_40px_rgba(0,0,0,0.25)] flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">Fleet Calendar</h1>
          <p className="text-xs sm:text-sm text-white/75 mt-1">
            Acad Talks, Sports Meets, meetings, training &amp; scheduled activities.
          </p>
        </div>

        {hasSchedulingPermission && (
          <button
            onClick={openCreateModal}
            className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-full flex items-center gap-2 transition-all duration-200 shadow-[0_4px_16px_rgba(37,99,235,0.45)] border border-blue-400/40 shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Event</span>
          </button>
        )}
      </div>

      {/* Two-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Calendar Month Grid */}
        <div className="lg:col-span-8">
          <div className="bg-white/12 backdrop-blur-2xl rounded-3xl border border-white/25 p-3.5 sm:p-6 shadow-[0_15px_40px_rgba(0,0,0,0.25)]">
            {/* Calendar Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4 sm:mb-6">
              <h2 className="font-bold text-base sm:text-lg text-white">
                {monthName}
              </h2>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setHighlightEventDates((prev) => !prev)}
                  className={`font-semibold px-3 py-1 rounded-full border transition-all cursor-pointer flex items-center gap-1.5 ${
                    highlightEventDates
                      ? 'bg-cyan-500/25 border-cyan-400/70 text-cyan-200 shadow-[0_0_14px_rgba(34,211,238,0.3)]'
                      : 'bg-white/10 hover:bg-white/20 border-white/20 text-white/80'
                  }`}
                  title="Toggle highlighting for all dates with scheduled events"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Highlight Events</span>
                </button>
                <button
                  onClick={handlePrevMonth}
                  className="p-1.5 hover:bg-white/20 bg-white/10 border border-white/20 text-white rounded-full transition-colors cursor-pointer"
                  title="Previous Month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={handleToday}
                  className="font-semibold text-white px-3 py-1 bg-white/10 hover:bg-white/20 border border-white/20 rounded-full transition-colors cursor-pointer"
                >
                  Today
                </button>
                <button
                  onClick={handleNextMonth}
                  className="p-1.5 hover:bg-white/20 bg-white/10 border border-white/20 text-white rounded-full transition-colors cursor-pointer"
                  title="Next Month"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Weekdays Row */}
            <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-2 text-center text-[10px] sm:text-xs font-bold text-white/70 uppercase tracking-wider">
              <div>Sun</div>
              <div>Mon</div>
              <div>Tue</div>
              <div>Wed</div>
              <div>Thu</div>
              <div>Fri</div>
              <div>Sat</div>
            </div>

            {/* Calendar Day Cells */}
            <div className="grid grid-cols-7 gap-1 sm:gap-2">
              {calendarCells.map((cell, idx) => {
                const isSelected = cell.dateStr === selectedDate;
                const isToday = cell.dateStr === todayStr;
                const dayEvents = eventsByDate.get(cell.dateStr) || [];
                const hasCalConflict = dayEvents.some((e) => e.hasCalendarConflict);
                const hasDailyOverlap = dayEvents.some((e) => e.hasDailyActivityOverlap);
                const hasAnyEvent = dayEvents.length > 0;
                const isEventHighlighted = highlightEventDates && hasAnyEvent;

                // Previous or next month days
                if (!cell.isCurrentMonth) {
                  return (
                    <div
                      key={idx}
                      onClick={() => setSelectedDate(cell.dateStr)}
                      className={`rounded-xl sm:rounded-2xl min-h-[48px] sm:min-h-[82px] p-1.5 sm:p-2.5 flex flex-col justify-between cursor-pointer transition-all ${
                        isSelected
                          ? 'bg-blue-600/80 border border-blue-400/70 shadow-[0_4px_14px_rgba(37,99,235,0.45)]'
                          : isToday
                          ? 'bg-emerald-500/20 border-2 border-emerald-400/80 shadow-[0_0_16px_rgba(16,185,129,0.3)]'
                          : isEventHighlighted
                          ? hasCalConflict
                            ? 'bg-red-500/18 border border-red-400/60 hover:bg-red-500/25'
                            : hasDailyOverlap
                            ? 'bg-amber-500/18 border border-amber-400/60 hover:bg-amber-500/25'
                            : 'bg-cyan-500/18 border border-cyan-400/60 hover:bg-cyan-500/25'
                          : 'bg-white/5 border border-white/10 hover:bg-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        {isToday ? (
                          <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-emerald-400 text-slate-950 flex items-center justify-center text-[11px] sm:text-xs font-black">
                            {cell.dayNumber}
                          </span>
                        ) : (
                          <span className={`text-[11px] sm:text-xs font-medium ${isEventHighlighted ? 'text-white/80' : 'text-white/35'}`}>
                            {cell.dayNumber}
                          </span>
                        )}
                      </div>
                      {hasAnyEvent ? (
                        <div className="flex items-center justify-between gap-1 mt-1">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              hasCalConflict
                                ? 'bg-red-400'
                                : hasDailyOverlap
                                ? 'bg-amber-400'
                                : 'bg-cyan-300'
                            }`}
                          />
                          {isEventHighlighted && (
                            <span className="hidden sm:inline-block text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-white/15 text-white/90">
                              {dayEvents.length}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div />
                      )}
                    </div>
                  );
                }

                const cellHighlightClass = isSelected
                  ? isToday
                    ? 'bg-blue-600 border-2 border-emerald-400 ring-2 ring-emerald-400/50 shadow-[0_4px_20px_rgba(37,99,235,0.55)] text-white'
                    : 'bg-blue-600 border border-blue-400/70 shadow-[0_4px_16px_rgba(37,99,235,0.5)] text-white'
                  : isToday && isEventHighlighted
                  ? 'bg-gradient-to-br from-emerald-500/30 to-cyan-500/25 border-2 border-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.4)] hover:from-emerald-500/40 hover:to-cyan-500/35 text-white'
                  : isToday
                  ? 'bg-emerald-500/22 border-2 border-emerald-400/85 shadow-[0_0_18px_rgba(16,185,129,0.35)] hover:bg-emerald-500/30 text-white'
                  : isEventHighlighted
                  ? hasCalConflict
                    ? 'bg-red-500/22 border border-red-400/75 shadow-[0_0_16px_rgba(248,113,113,0.3)] hover:bg-red-500/30 text-white'
                    : hasDailyOverlap
                    ? 'bg-amber-500/22 border border-amber-400/75 shadow-[0_0_16px_rgba(251,191,36,0.3)] hover:bg-amber-500/30 text-white'
                    : 'bg-cyan-500/22 border border-cyan-400/75 shadow-[0_0_16px_rgba(34,211,238,0.28)] hover:bg-cyan-500/30 text-white'
                  : hasAnyEvent
                  ? 'bg-white/15 border border-blue-400/40 hover:bg-white/25 text-white'
                  : highlightEventDates
                  ? 'bg-white/6 border border-white/10 hover:bg-white/15 text-white/80'
                  : 'bg-white/10 border border-white/15 hover:bg-white/20 text-white';

                return (
                  <div
                    key={idx}
                    onClick={() => setSelectedDate(cell.dateStr)}
                    className={`rounded-xl sm:rounded-2xl min-h-[48px] sm:min-h-[82px] p-1.5 sm:p-2.5 flex flex-col justify-between cursor-pointer transition-all ${cellHighlightClass}`}
                  >
                    <div className="flex items-start justify-between gap-1">
                      {isSelected ? (
                        <div className="w-6 h-6 rounded-full bg-white text-blue-700 flex items-center justify-center text-xs font-black shadow-sm">
                          {cell.dayNumber}
                        </div>
                      ) : isToday ? (
                        <div className="w-6 h-6 rounded-full bg-emerald-400 text-slate-950 flex items-center justify-center text-xs font-black shadow-sm">
                          {cell.dayNumber}
                        </div>
                      ) : (
                        <span className="text-xs font-bold text-white">
                          {cell.dayNumber}
                        </span>
                      )}

                      {isToday && (
                        <span className="hidden sm:inline-block text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-emerald-400/25 text-emerald-200 border border-emerald-400/50">
                          Today
                        </span>
                      )}
                    </div>

                    {/* Event indicators */}
                    {hasAnyEvent && (
                      <div className="flex items-center justify-between gap-1 mt-1">
                        <div className="flex items-center gap-1">
                          {hasCalConflict && (
                            <span
                              className="w-2 h-2 rounded-full bg-red-400 shadow-[0_0_8px_rgba(248,113,113,0.8)]"
                              title="Calendar Collision"
                            />
                          )}
                          {hasDailyOverlap && (
                            <span
                              className="w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]"
                              title="Daily Activity Overlap"
                            />
                          )}
                          {!hasCalConflict && !hasDailyOverlap && (
                            <span
                              className={`w-2 h-2 rounded-full ${
                                isEventHighlighted
                                  ? 'bg-cyan-300 shadow-[0_0_8px_rgba(103,232,249,0.95)]'
                                  : 'bg-blue-300 shadow-[0_0_6px_rgba(147,197,253,0.8)]'
                              }`}
                              title="Fleet Event"
                            />
                          )}
                        </div>
                        {isEventHighlighted && (
                          <span className="hidden sm:inline-block text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-white/15 text-white border border-white/20">
                            {dayEvents.length === 1 ? '1 event' : `${dayEvents.length} events`}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Visual Legend */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 mt-4 text-xs text-white/80 font-medium px-2">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]" />
              <span>Today</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-300 shadow-[0_0_6px_rgba(103,232,249,0.9)]" />
              <span>Scheduled event</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-red-400 shadow-[0_0_6px_rgba(248,113,113,0.8)]" />
              <span>Calendar-to-calendar conflict</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.8)]" />
              <span>Overlaps a daily activity</span>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Selected Day Agenda */}
        <div className="lg:col-span-4">
          <div className="bg-white/12 backdrop-blur-2xl rounded-3xl border border-white/25 p-6 shadow-[0_15px_40px_rgba(0,0,0,0.25)] min-h-[460px] flex flex-col justify-between text-white">
            <div>
              {/* Day Header */}
              <div className="border-b border-white/15 pb-3">
                <h3 className="font-bold text-lg text-white">
                  {formattedSelectedDate}
                </h3>
                <p className="text-xs text-white/70 mt-0.5 font-medium">
                  {selectedDayEvents.length === 1
                    ? '1 event scheduled'
                    : `${selectedDayEvents.length} events scheduled`}
                </p>
              </div>

              {/* Day Events or Empty State */}
              {selectedDayEvents.length === 0 ? (
                <div className="py-24 flex flex-col items-center justify-center text-center">
                  <CalendarIcon className="w-9 h-9 text-white/40 stroke-[1.2] mb-2" />
                  <p className="text-xs text-white/70 font-medium">
                    No events scheduled this day.
                  </p>
                  {hasSchedulingPermission && (
                    <button
                      onClick={openCreateModal}
                      className="mt-3 text-xs font-semibold text-blue-300 hover:text-white underline cursor-pointer"
                    >
                      + Schedule an event
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3 mt-4">
                  {selectedDayEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className={`p-4 rounded-2xl border transition-all text-xs space-y-2 backdrop-blur-xl ${
                        ev.hasCalendarConflict
                          ? 'bg-red-500/20 border-red-400/40 text-white shadow-xs'
                          : ev.hasDailyActivityOverlap
                          ? 'bg-amber-500/20 border-amber-400/40 text-white shadow-xs'
                          : 'bg-white/10 border-white/20 text-white shadow-xs'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-white tracking-wide">
                          {formatMilitaryRange(ev.startTime, ev.endTime)}
                        </span>
                        {ev.hasCalendarConflict && (
                          <span className="text-[10px] text-red-200 bg-red-600/60 px-2.5 py-0.5 rounded-full font-bold flex items-center gap-1 border border-red-400/50">
                            <AlertOctagon className="w-3 h-3 text-red-200" /> Conflict
                          </span>
                        )}
                        {ev.hasDailyActivityOverlap && !ev.hasCalendarConflict && (
                          <span className="text-[10px] text-amber-200 bg-amber-600/60 px-2.5 py-0.5 rounded-full font-bold flex items-center gap-1 border border-amber-400/50">
                            <AlertTriangle className="w-3 h-3 text-amber-200" /> QD Overlap
                          </span>
                        )}
                      </div>

                      <div className="font-bold text-sm text-white">{ev.name}</div>

                      {ev.details && (
                        <p className="text-xs text-white/80 leading-relaxed">{ev.details}</p>
                      )}

                      {/* Conflict explanation notices */}
                      {ev.hasCalendarConflict && ev.conflictingEventNames && (
                        <div className="text-[11px] text-white font-medium p-2.5 bg-red-950/70 rounded-xl border border-red-400/50">
                          <strong className="text-red-200">Conflict:</strong> {ev.conflictingEventNames.join(', ')}
                        </div>
                      )}
                      {ev.hasDailyActivityOverlap && ev.overlappingActivityNames && !ev.hasCalendarConflict && (
                        <div className="text-[11px] text-white font-medium p-2.5 bg-amber-950/70 rounded-xl border border-amber-400/50">
                          <strong className="text-amber-200">Notice:</strong> Overlaps {ev.overlappingActivityNames.join(', ')}
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-1 text-white/70 text-[11px]">
                        <div className="flex items-center gap-1.5 font-medium">
                          <MapPin className="w-3.5 h-3.5 text-blue-300" />
                          <span>{ev.location}</span>
                        </div>

                        {hasSchedulingPermission && (
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => openEditModal(ev)}
                              className="p-1.5 text-white/80 hover:text-white rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
                              title="Edit"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={async () => await deleteFleetEvent(ev.id)}
                              className="p-1.5 text-red-300 hover:text-red-200 rounded-lg hover:bg-red-500/20 transition-colors cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {hasSchedulingPermission && selectedDayEvents.length > 0 && (
              <button
                onClick={openCreateModal}
                className="w-full mt-4 py-2.5 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-xl border border-white/20 transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Event on this date</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* EVENT FORM MODAL */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-md bg-slate-900/90 backdrop-blur-3xl rounded-3xl border border-white/25 shadow-[0_25px_60px_rgba(0,0,0,0.6)] p-6 sm:p-7 text-white">
            <button
              onClick={() => setIsFormOpen(false)}
              className="absolute top-6 right-6 text-white/60 hover:text-white p-1.5 rounded-full hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <h2 className="text-lg font-bold text-white mb-4">
              {editingEvent ? 'Edit Fleet Event' : 'Schedule Fleet Event'}
            </h2>

            {/* Live Conflict Feedback */}
            {liveConflictResult && (
              <div className="space-y-2 mb-4 text-xs">
                {liveConflictResult.hasCalendarConflict && (
                  <div className="p-3 bg-red-500/20 border border-red-400/50 rounded-2xl text-red-100 space-y-1.5">
                    <div className="font-bold text-red-200 flex items-center gap-1.5">
                      <AlertOctagon className="w-4 h-4 text-red-300 shrink-0" />
                      <span>There is already a schedule on that time.</span>
                    </div>
                    <div className="space-y-1 pl-5 text-[11px] font-mono text-red-100/90">
                      {liveConflictResult.calendarConflicts.map((c) => (
                        <div key={c.id}>
                          • {c.name} ({formatMilitaryRange(c.startTime, c.endTime)} · {c.location})
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {liveConflictResult.hasDailyConflict && !liveConflictResult.hasCalendarConflict && (
                  <div className="p-3 bg-amber-500/20 border border-amber-400/40 rounded-2xl text-amber-200">
                    <span className="font-bold">QD Routine Warning:</span> Overlaps with a daily Quarterdeck routine.
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleScheduleSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block text-white/80 font-medium mb-1">Event Name *</label>
                <input
                  type="text"
                  required
                  value={eventName}
                  onChange={(e) => setEventName(e.target.value)}
                  placeholder="e.g. Acad Talk: Maritime Navigation"
                  className="w-full px-3.5 py-2.5 bg-white/12 border border-white/20 rounded-xl text-white placeholder-white/45 text-xs focus:outline-none focus:border-blue-400 transition-all font-medium"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-white/80 font-medium mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full px-2.5 py-2 bg-white/12 border border-white/20 rounded-xl text-white font-mono text-xs focus:outline-none focus:border-blue-400 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-white/80 font-medium mb-1">Start (24H) *</label>
                  <input
                    type="text"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value.toUpperCase())}
                    placeholder="0830H"
                    className="w-full px-2.5 py-2 bg-white/12 border border-white/20 rounded-xl text-white font-mono text-xs focus:outline-none focus:border-blue-400 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-white/80 font-medium mb-1">End (24H) *</label>
                  <input
                    type="text"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value.toUpperCase())}
                    placeholder="1000H"
                    className="w-full px-2.5 py-2 bg-white/12 border border-white/20 rounded-xl text-white font-mono text-xs focus:outline-none focus:border-blue-400 transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-white/80 font-medium mb-1">Location *</label>
                <input
                  type="text"
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. Auditorium, Sports Complex"
                  className="w-full px-3.5 py-2.5 bg-white/12 border border-white/20 rounded-xl text-white placeholder-white/45 text-xs focus:outline-none focus:border-blue-400 transition-all"
                />
              </div>

              <div>
                <label className="block text-white/80 font-medium mb-1">Details (Optional)</label>
                <textarea
                  rows={2}
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder="Notes or instructions..."
                  className="w-full px-3.5 py-2.5 bg-white/12 border border-white/20 rounded-xl text-white placeholder-white/45 text-xs focus:outline-none focus:border-blue-400 transition-all resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/15">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 text-white/70 hover:text-white rounded-full font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!!liveConflictResult?.hasCalendarConflict}
                  className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:bg-red-500/35 disabled:border-red-400/40 disabled:text-red-200 disabled:cursor-not-allowed text-white font-semibold rounded-full shadow-[0_4px_16px_rgba(37,99,235,0.45)] border border-blue-400/40 transition-all cursor-pointer"
                >
                  {liveConflictResult?.hasCalendarConflict ? 'Time Already Scheduled' : 'Save Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CALENDAR-TO-CALENDAR CONFLICT DIALOG */}
      {calendarAlarmActive && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-slate-900/90 backdrop-blur-3xl border border-red-500/40 rounded-3xl p-6 text-white space-y-4 shadow-[0_25px_60px_rgba(0,0,0,0.6)]">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-red-500/20 text-red-300 border border-red-400/30 flex items-center justify-center shrink-0">
                <AlertOctagon className="w-5 h-5 text-red-300" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">
                  Schedule Conflict
                </h3>
                <p className="text-xs text-red-300 font-medium">There is already a schedule on that time</p>
              </div>
            </div>
            <p className="text-xs text-white/80">
              You cannot save this event because there is already a schedule on that time:
            </p>
            <div className="space-y-2">
              {detectedCalendarConflicts.map((c) => (
                <div key={c.id} className="p-3 bg-red-500/20 border border-red-400/40 rounded-2xl text-xs font-mono text-white">
                  <div className="font-bold text-white">{c.name}</div>
                  <div className="text-[11px] text-red-200 mt-1">
                    {formatMilitaryRange(c.startTime, c.endTime)} · {c.location}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setCalendarAlarmActive(false)}
                className="px-5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-full shadow-[0_4px_16px_rgba(37,99,235,0.45)] border border-blue-400/40 transition-colors cursor-pointer"
              >
                Adjust Schedule
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DAILY ACTIVITY WARNING DIALOG */}
      {dailyWarningActive && !calendarAlarmActive && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-slate-900/90 backdrop-blur-3xl border border-amber-500/40 rounded-3xl p-6 text-white space-y-4 shadow-[0_25px_60px_rgba(0,0,0,0.6)]">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-500/20 text-amber-300 border border-amber-400/30 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-300" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Daily Activity Warning</h3>
                <p className="text-xs text-amber-300 font-medium">Overlaps with Quarterdeck Routine</p>
              </div>
            </div>
            <p className="text-xs text-white/80 leading-relaxed">
              WARNING: This event overlaps with a Daily Activity scheduled from{' '}
              <strong className="text-white font-mono">
                {detectedDailyConflicts.map((d) => formatMilitaryRange(d.startTime, d.endTime)).join(', ')}
              </strong>
              . Continue scheduling?
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDailyWarningActive(false)}
                className="px-4 py-2 text-xs text-white/70 hover:text-white bg-white/10 hover:bg-white/20 rounded-full font-medium transition-colors cursor-pointer"
              >
                CANCEL
              </button>
              <button
                type="button"
                onClick={() => handleScheduleSubmit(undefined, true)}
                className="px-5 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-500 rounded-full shadow-[0_4px_16px_rgba(245,158,11,0.45)] border border-amber-400/40 transition-all cursor-pointer"
              >
                YES
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
