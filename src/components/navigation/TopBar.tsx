import React, { useState, useEffect } from 'react';
import { useFleet, AppPage } from '../../context/FleetContext';
import {
  RotateCcw,
  LogIn,
  LogOut,
  Clock,
  Calendar,
  Layers,
  FileText,
  Users,
  Bell,
  Compass,
  Shield,
  Menu,
  X,
  UserPlus,
} from 'lucide-react';
import { getCurrentMilitaryTime } from '../../utils/timeConflict';
import { PWAInstallButton } from '../pwa/PWAInstallButton';

interface TopBarProps {
  onOpenLogin: () => void;
  onOpenAddUser?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({ onOpenLogin, onOpenAddUser }) => {
  const {
    activePage,
    setActivePage,
    unreadTabs,
    hasAnyUnreadTab,
    currentUser,
    logout,
    isAdmin,
    triggerDailyReset,
  } = useFleet();

  const [militaryTime, setMilitaryTime] = useState<string>(() => getCurrentMilitaryTime());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => {
      const next = getCurrentMilitaryTime();
      setMilitaryTime((prev) => (prev === next ? prev : next));
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  const navLinks: { id: AppPage; label: string; icon: React.ReactNode; adminOnly?: boolean }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'calendar', label: 'Fleet Calendar', icon: <Calendar className="w-3.5 h-3.5" /> },
    { id: 'daily', label: 'Daily Activities', icon: <Clock className="w-3.5 h-3.5" /> },
    { id: 'memos', label: 'Memos', icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'announcements', label: 'Announcements', icon: <Bell className="w-3.5 h-3.5" /> },
    { id: 'duties', label: 'Duties', icon: <Compass className="w-3.5 h-3.5" /> },
    { id: 'mustering', label: 'Mustering', icon: <Users className="w-3.5 h-3.5" /> },
    ...(isAdmin ? [{ id: 'accounts' as AppPage, label: 'Accounts', icon: <Shield className="w-3.5 h-3.5" />, adminOnly: true }] : []),
  ];

  const handleNavClick = (page: AppPage) => {
    setActivePage(page);
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-2 sm:top-4 z-40 max-w-6xl mx-auto px-3 sm:px-6 w-full text-white">
      <div className="bg-white/12 backdrop-blur-2xl border border-white/25 rounded-3xl shadow-[0_15px_40px_rgba(0,0,0,0.25)] px-3.5 sm:px-7 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4 transition-all duration-300">
        {/* Brand */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={() => handleNavClick('dashboard')}
            className="flex items-center gap-2.5 sm:gap-3 text-left group cursor-pointer min-w-0"
          >
            <img
              src="https://raw.githubusercontent.com/KL-015/Portfolio/b98d410b2ccfe1ae296e45db7b223c23b8cf00c4/schoold.png"
              alt="FleetSync Logo"
              className="w-9 h-9 sm:w-10 sm:h-10 object-contain rounded-xl shrink-0 group-hover:scale-105 transition-transform duration-200 drop-shadow-[0_2px_8px_rgba(0,0,0,0.35)]"
            />
            <div className="min-w-0">
              <span className="text-sm sm:text-base font-bold text-white tracking-tight group-hover:text-blue-300 transition-colors block truncate">
                FleetSync
              </span>
              <span className="hidden sm:block text-[11px] text-white/60 font-medium">
                Fleet Operations &amp; Scheduling
              </span>
            </div>
          </button>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Live Military Time - Pill Glass */}
          <div className="hidden sm:flex items-center gap-1.5 text-xs font-mono px-3.5 py-1.5 bg-white/10 border border-white/20 rounded-full text-white shadow-2xs backdrop-blur-md">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
            <span className="font-semibold">{militaryTime}</span>
          </div>

          {/* PWA Home Screen Install Prompt */}
          <PWAInstallButton compact />

          {/* Admin-only Daily Reset Button */}
          {isAdmin && (
            <button
              onClick={triggerDailyReset}
              title="Admin: Daily Reset"
              className="hidden md:flex items-center gap-1.5 px-3.5 py-1.5 text-xs text-white/90 hover:text-white bg-white/10 hover:bg-white/20 border border-white/20 rounded-full transition-colors duration-200 shadow-2xs cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-blue-300" />
              <span className="font-medium">Daily Reset</span>
            </button>
          )}

          {/* User Account / Login State */}
          {currentUser ? (
            <div className="flex items-center gap-1.5 sm:gap-2 pl-1.5 sm:pl-2 border-l border-white/20">
              {isAdmin && onOpenAddUser && (
                <button
                  onClick={onOpenAddUser}
                  className="flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-full text-xs font-semibold shadow-[0_4px_12px_rgba(37,99,235,0.35)] border border-blue-400/30 transition-all cursor-pointer"
                  title="Add a new authorized officer (Title and Email)"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">+ Add User</span>
                </button>
              )}
              <div className="hidden sm:block text-right">
                <span className="block text-xs font-semibold text-white truncate max-w-[120px]">
                  {currentUser.fullName}
                </span>
                <span className="block text-[10px] text-blue-300 font-semibold uppercase font-mono tracking-wider">
                  {currentUser.role.replace('_', ' ')}
                </span>
              </div>
              <button
                onClick={logout}
                title="Sign out to Cadet View"
                className="p-2 text-white/80 hover:text-red-300 bg-white/10 hover:bg-red-500/20 rounded-full border border-white/20 transition-colors shadow-2xs cursor-pointer"
                aria-label="Sign out"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              onClick={onOpenLogin}
              className="flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-full transition-all duration-200 shadow-[0_4px_16px_rgba(37,99,235,0.45)] border border-blue-400/30 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Officer Login</span>
            </button>
          )}

          {/* Mobile Menu Toggle */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="relative lg:hidden p-2 text-white hover:text-white rounded-full bg-white/10 border border-white/20 shadow-2xs cursor-pointer"
            aria-label="Toggle navigation"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            {!mobileMenuOpen && hasAnyUnreadTab && (
              <span
                aria-label="Unread updates"
                className="pointer-events-none absolute top-0.5 right-0.5 w-2.5 h-2.5 rounded-full bg-[#FF3B30] shadow-[0_1px_4px_rgba(0,0,0,0.45)]"
              />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Menu Dropdown - Lightweight Glass Card */}
      {mobileMenuOpen && (
        <div className="lg:hidden mx-2 sm:mx-4 my-2 p-3 bg-slate-900/95 rounded-3xl border border-white/20 shadow-2xl space-y-1 text-white">
          {navLinks.map((item) => {
            const isActive = activePage === item.id;
            const hasUnread = !!unreadTabs[item.id];
            return (
              <button
                key={item.id}
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-xs font-medium rounded-2xl transition-all cursor-pointer ${
                  isActive
                    ? 'bg-blue-600 text-white font-semibold border border-blue-400/30 shadow-md'
                    : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
              >
                <span className="relative inline-flex shrink-0">
                  {item.icon}
                  {hasUnread && (
                    <span
                      aria-label="New update"
                      className="pointer-events-none absolute -top-1 -right-1 w-2 h-2 rounded-full bg-[#FF3B30] shadow-[0_1px_3px_rgba(0,0,0,0.45)]"
                    />
                  )}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
          {isAdmin && onOpenAddUser && (
            <button
              onClick={() => {
                onOpenAddUser();
                setMobileMenuOpen(false);
              }}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 text-xs font-semibold rounded-2xl bg-blue-600 hover:bg-blue-700 text-white shadow-md border border-blue-400/30"
            >
              <UserPlus className="w-4 h-4" />
              <span>+ Add User (Title &amp; Email)</span>
            </button>
          )}
          <PWAInstallButton className="w-full justify-center py-2.5 mt-1" />
          <div className="pt-2.5 mt-2 border-t border-white/15 flex items-center justify-between text-xs px-2">
            {isAdmin ? (
              <button
                onClick={() => {
                  triggerDailyReset();
                  setMobileMenuOpen(false);
                }}
                className="text-white/80 hover:text-blue-300 flex items-center gap-1.5 py-1 font-medium cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-blue-300" />
                <span>Daily Reset (Admin)</span>
              </button>
            ) : (
              <span className="text-white/55 text-[11px] font-medium">Auto Midnight Reset Active</span>
            )}
            <span className="font-mono text-blue-300 font-bold bg-white/10 px-2 py-0.5 rounded-full border border-white/15">{militaryTime}</span>
          </div>
        </div>
      )}
    </header>
  );
};
