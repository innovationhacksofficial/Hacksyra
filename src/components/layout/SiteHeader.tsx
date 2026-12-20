"use client";

import Link from "next/link";
import Image from "next/image";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Search,
  Plus,
  ChevronDown,
  LayoutDashboard,
  Trophy,
  ShieldCheck,
  Gavel,
  Settings,
  LogOut,
  UserCircle,
  UserPlus,
  ClipboardCheck,
  Users,
  SlidersHorizontal,
  ArrowLeftRight,
} from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { PUBLIC_NAV } from "@/components/layout/nav-config";
import { NotificationBell } from "@/components/ui/NotificationBell";
import { Avatar } from "@/components/ui/Primitives";
import { OrbLoader } from "@/components/ui/OrbLoader";

const CommandSearch = dynamic(
  () => import("@/components/layout/CommandSearch").then((m) => m.CommandSearch),
  { ssr: false }
);

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { firebaseUser, user, role, isAdmin, loading, signOut } = useAuth();
  const isSuperAdmin = role === "super_admin";
  const isJudge =
    role === "judge" ||
    Boolean(user?.roles?.includes("judge")) ||
    user?.userType === "judge" ||
    isSuperAdmin;

  const [scrolled, setScrolled] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [switchOpen, setSwitchOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const switchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const next = window.scrollY > 8;
        setScrolled((prev) => (prev === next ? prev : next));
        ticking = false;
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
    setSwitchOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [menuOpen]);

  useEffect(() => {
    if (!switchOpen) return;
    const onDown = (e: MouseEvent) => {
      if (switchRef.current && !switchRef.current.contains(e.target as Node)) setSwitchOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [switchOpen]);

  const hostHref = firebaseUser ? "/organizer/create" : "/signup?role=organizer&next=/organizer/create";
  const displayName = user?.displayName || firebaseUser?.displayName || "Builder";

  async function handleSignOut() {
    setMenuOpen(false);
    await signOut();
    router.replace("/");
  }

  return (
    <>
      <header
        className={`fixed top-0 inset-x-0 z-nav font-jakarta transition-[background-color,box-shadow,border-color] duration-200 safe-top ${
          scrolled
            ? "bg-white/[0.97] backdrop-blur-md border-b border-[#E3EEFF] shadow-[0_6px_24px_-12px_rgba(5,11,44,0.12)]"
            : "bg-white/[0.96] backdrop-blur-sm border-b border-slate-100 shadow-[0_2px_16px_-10px_rgba(5,11,44,0.08)]"
        }`}
      >
        <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 xl:px-10 h-[58px] md:h-[64px] flex items-center justify-between gap-1.5 sm:gap-3">
          {/* Brand — unmodified spherical HACKSYRA logo */}
          <Link href="/" className="flex items-center gap-2 sm:gap-2.5 group shrink-0">
            <div className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
              <Image
                src="/logos/ih_logo.png"
                alt="HACKSYRA — Innovation Hacks"
                width={40}
                height={40}
                priority
                className="w-full h-full object-contain"
              />
            </div>
            <div className="flex flex-col leading-none">
              <span className="font-jakarta font-black text-[16px] sm:text-[21px] tracking-[-0.03em] text-[#050B2C]">
                HACK<span className="text-[#0047FF]">SYRA</span>
              </span>
              <span className="text-[9px] sm:text-[9.5px] font-semibold text-[#475569] uppercase tracking-[0.18em] mt-[3px] hidden sm:block">
                Innovation Hacks
              </span>
            </div>
          </Link>

          {/* Desktop nav links */}
          <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-0.5 xl:gap-1.5">
            {PUBLIC_NAV.filter((item) => !(isAdmin && item.href === "/host")).map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={true}
                  className={`relative px-2.5 xl:px-3.5 py-2 rounded-full text-[13.5px] xl:text-[14.5px] font-bold transition-colors duration-150 whitespace-nowrap ${
                    active
                      ? "text-[#0047FF] bg-[#E3EEFF]/80"
                      : "text-[#050B2C] hover:text-[#0047FF] hover:bg-[#F5F8FF]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 xl:gap-2.5 shrink-0">
            {/* Rounded Search bar with Ctrl K shortcut (compact at 390px & 1024px, expanded at md & xl+) */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Open global search"
              className="flex items-center justify-center sm:justify-start gap-2 h-9 sm:h-10 w-9 sm:w-auto px-0 sm:px-3.5 lg:px-3 xl:px-4 xl:min-w-[235px] rounded-full bg-[#F5F8FF] hover:bg-white border border-slate-300/80 hover:border-[#0066FF] text-[#475569] hover:text-[#0047FF] shadow-[inset_0_1px_2px_rgba(5,11,44,0.03)] hover:shadow-[0_6px_18px_-8px_rgba(0,71,255,0.28)] transition-[background-color,border-color,color,box-shadow] duration-200 shrink-0 cursor-pointer"
            >
              <Search size={15} className="text-[#475569] shrink-0" />
              <span className="hidden md:inline lg:hidden xl:inline text-[13px] font-medium text-[#475569] truncate flex-1 text-left">
                Search hackathons, projects...
              </span>
              <kbd className="hidden xl:inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10.5px] font-medium text-[#475569] shadow-[0_1px_1px_rgba(5,11,44,0.05)]">
                Ctrl K
              </kbd>
            </button>

            {/* Desktop primary CTA: Admin Panel for admins, Host CTA for users/guests */}
            {isAdmin ? (
              <Link
                href="/admin"
                className="relative overflow-hidden hidden lg:inline-flex items-center justify-center gap-1.5 h-10 px-5 rounded-full bg-white text-[#0047FF] hover:bg-[#0047FF] hover:text-white border-[1.5px] border-[#0047FF] text-[13.5px] font-bold whitespace-nowrap shrink-0 shadow-[0_4px_14px_-6px_rgba(0,71,255,0.22)] hover:-translate-y-0.5 active:scale-[0.98] transition-[transform,background-color,color,box-shadow] duration-200"
              >
                <ShieldCheck size={15} className="shrink-0" />
                <span>Admin Panel</span>
              </Link>
            ) : (
              <Link
                href={hostHref}
                prefetch={firebaseUser ? undefined : false}
                className="relative overflow-hidden hidden lg:inline-flex items-center justify-center gap-1.5 h-10 px-5 rounded-full bg-white text-[#0047FF] hover:bg-[#E3EEFF]/60 border-[1.5px] border-[#0066FF] hover:border-[#0047FF] text-[13.5px] font-bold whitespace-nowrap shrink-0 shadow-[0_4px_14px_-8px_rgba(0,71,255,0.28)] hover:shadow-[0_8px_20px_-6px_rgba(0,71,255,0.32)] hover:-translate-y-0.5 active:scale-[0.98] transition-[transform,background-color,border-color,box-shadow] duration-200"
              >
                <Plus size={15} strokeWidth={2.5} className="shrink-0" />
                <span>Host a Hackathon</span>
              </Link>
            )}

            {loading ? (
              <div className="px-2">
                <OrbLoader size="xs" />
              </div>
            ) : firebaseUser ? (
              <div className="flex items-center gap-1.5">
                {(!isAdmin || isSuperAdmin) && (
                  <div ref={switchRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setSwitchOpen((v) => !v)}
                      aria-expanded={switchOpen}
                      aria-label="Switch workspace"
                      className="h-9 sm:h-10 px-2.5 sm:px-3 rounded-full border-2 border-[#1565D8]/45 hover:border-[#1565D8] bg-white hover:bg-[#EEF4FF]/60 flex items-center gap-1.5 text-[11px] sm:text-xs font-bold text-slate-900 transition-colors shrink-0"
                    >
                      <ArrowLeftRight size={13} className="text-[#1565D8] shrink-0" />
                      <span className="whitespace-nowrap">
                        {isSuperAdmin ? "All" : role === "judge" ? "Judge" : role === "organizer" ? "Organizer" : "Student"}
                      </span>
                    </button>

                    {switchOpen && (
                      <div
                        className="ui-fade-in absolute right-0 top-full mt-2 w-56 bg-white rounded-2xl border-2 border-slate-200 shadow-2xl p-1.5 z-modal"
                      >
                          <p className="px-3 py-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                            Switch workspace
                          </p>
                          {[
                            ...(isAdmin ? [{ label: "Platform Admin", href: "/admin", icon: ShieldCheck }] : []),
                            { label: "Student", href: "/dashboard", icon: LayoutDashboard },
                            { label: "Organizer Console", href: "/organizer", icon: Trophy },
                            ...(isJudge ? [{ label: "Judge Portal", href: "/judge", icon: Gavel }] : []),
                          ].map((ws) => (
                            <Link
                              key={ws.href}
                              href={ws.href}
                              prefetch={true}
                              onClick={() => setSwitchOpen(false)}
                              className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 hover:bg-[#EEF4FF] hover:text-[#1565D8] transition-colors"
                            >
                              <ws.icon size={15} /> {ws.label}
                            </Link>
                          ))}
                      </div>
                    )}
                  </div>
                )}
                <NotificationBell />
                <div ref={menuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setMenuOpen((v) => !v)}
                    aria-expanded={menuOpen}
                    aria-label="Account menu"
                    className="flex items-center gap-2 h-10 pl-1.5 pr-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 transition-colors"
                  >
                    <Avatar name={displayName} src={user?.photoURL || firebaseUser.photoURL} size="sm" />
                    <span className="hidden xl:inline text-xs font-semibold text-slate-800 max-w-[110px] truncate">
                      {displayName}
                    </span>
                    <ChevronDown size={14} className={`text-slate-400 transition-transform ${menuOpen ? "rotate-180" : ""}`} />
                  </button>

                  {menuOpen && (
                    <div
                      className="ui-fade-in absolute right-0 top-full mt-2 w-60 bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden z-modal"
                      >
                        <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/60">
                          <p className="text-sm font-bold text-slate-900 truncate">{displayName}</p>
                          <p className="text-xs text-slate-500 truncate">
                            {isSuperAdmin
                              ? `Super Admin · ${firebaseUser.email}`
                              : isAdmin
                                ? `Admin · ${firebaseUser.email}`
                                : user?.username
                                  ? `@${user.username}`
                                  : firebaseUser.email}
                          </p>
                        </div>
                        <div className="p-1.5 space-y-0.5">
                          {isAdmin ? (
                            <>
                              <Link
                                href="/admin"
                                className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-semibold text-[#1565D8] bg-[#EEF4FF]/60 hover:bg-[#EEF4FF]"
                              >
                                <ShieldCheck size={15} /> Admin Panel
                              </Link>
                              <Link
                                href="/admin/reviews"
                                className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-[#EEF4FF] hover:text-[#1565D8]"
                              >
                                <ClipboardCheck size={15} /> Review Queue
                              </Link>
                              <Link
                                href="/admin/users"
                                className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-[#EEF4FF] hover:text-[#1565D8]"
                              >
                                <Users size={15} /> Users &amp; Students
                              </Link>
                              <Link
                                href="/admin/settings"
                                className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100"
                              >
                                <SlidersHorizontal size={15} /> Platform Settings
                              </Link>
                              {isSuperAdmin && (
                                <div className="pt-1.5 mt-1.5 border-t border-slate-100 space-y-0.5">
                                  <Link
                                    href="/dashboard"
                                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-[#EEF4FF] hover:text-[#1565D8]"
                                  >
                                    <LayoutDashboard size={15} /> Student Dashboard
                                  </Link>
                                  <Link
                                    href="/organizer"
                                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-[#EEF4FF] hover:text-[#1565D8]"
                                  >
                                    <Trophy size={15} /> Organizer Console
                                  </Link>
                                  <Link
                                    href="/judge"
                                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-[#EEF4FF] hover:text-[#1565D8]"
                                  >
                                    <Gavel size={15} /> Judge Portal
                                  </Link>
                                </div>
                              )}
                            </>
                          ) : (
                            <>
                              <Link
                                href="/dashboard"
                                className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-[#EEF4FF] hover:text-[#1565D8]"
                              >
                                <LayoutDashboard size={15} /> Student Dashboard
                              </Link>
                              <Link
                                href="/organizer"
                                className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-[#EEF4FF] hover:text-[#1565D8]"
                              >
                                <Trophy size={15} /> Organizer Console
                              </Link>
                              {isJudge && (
                                <Link
                                  href="/judge"
                                  className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-[#EEF4FF] hover:text-[#1565D8]"
                                >
                                  <Gavel size={15} /> Judge Portal
                                </Link>
                              )}
                              {user?.username && (
                                <Link
                                  href={`/u/${user.username}`}
                                  className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100"
                                >
                                  <UserCircle size={15} /> Public Profile
                                </Link>
                              )}
                              <Link
                                href="/dashboard/settings"
                                className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100"
                              >
                                <Settings size={15} /> Settings
                              </Link>
                            </>
                          )}
                        </div>
                        <div className="p-1.5 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={handleSignOut}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-red-600 hover:bg-red-50 transition-colors"
                          >
                            <LogOut size={15} /> Sign out
                          </button>
                        </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-1 sm:gap-2">
                <Link
                  href="/login"
                  prefetch={false}
                  className="inline-flex items-center px-2 sm:px-3.5 h-9 sm:h-10 rounded-full text-[12.5px] sm:text-[14px] font-bold text-[#050B2C] hover:text-[#0047FF] hover:bg-[#F5F8FF] transition-colors duration-150 whitespace-nowrap"
                >
                  Log in
                </Link>
                <Link
                  href="/signup"
                  prefetch={false}
                  className="relative overflow-hidden inline-flex items-center gap-1.5 px-3 sm:px-5 h-9 sm:h-10 rounded-full bg-gradient-to-r from-[#0047FF] via-[#0066FF] to-[#009DFF] hover:from-[#003BE0] hover:via-[#0055EE] hover:to-[#008CE6] text-white text-[12.5px] sm:text-[14px] font-bold shadow-[0_8px_20px_-6px_rgba(0,71,255,0.55),inset_0_1px_0_rgba(255,255,255,0.3)] hover:shadow-[0_12px_26px_-6px_rgba(0,71,255,0.7)] hover:-translate-y-0.5 active:scale-[0.97] transition-[transform,box-shadow] duration-200 whitespace-nowrap before:content-[''] before:pointer-events-none before:absolute before:inset-y-0 before:-left-1/3 before:w-1/3 before:-skew-x-12 before:bg-gradient-to-r before:from-transparent before:via-white/30 before:to-transparent before:transition-transform before:duration-500 hover:before:translate-x-[420%]"
                >
                  <UserPlus size={14} className="hidden xs:inline" />
                  <span>Sign up</span>
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Mobile & Tablet stylish navigation pills row */}
        <div className="lg:hidden border-t border-[#E3EEFF]/80 bg-white/95">
          <nav
            aria-label="Mobile quick links"
            className="w-full max-w-[1440px] mx-auto px-4 py-1.5 flex items-center gap-1.5 overflow-x-auto scrollbar-none"
          >
            {PUBLIC_NAV.filter((item) => !(isAdmin && item.href === "/host")).map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={true}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                    active
                      ? "bg-[#0047FF] text-white border-[#0047FF] shadow-xs"
                      : "bg-[#F5F8FF] text-[#050B2C] border-[#E3EEFF] hover:border-[#0066FF]/50 hover:text-[#0047FF]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            {isAdmin ? (
              <Link
                href="/admin"
                className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#EEF4FF] text-[#1565D8] border border-[#B3D1FF] text-xs font-bold"
              >
                <ShieldCheck size={12} />
                <span>Admin Panel</span>
              </Link>
            ) : (
              <Link
                href={hostHref}
                prefetch={firebaseUser ? undefined : false}
                className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-gradient-to-r from-[#EEF4FF] to-[#E0F2FE] text-[#1565D8] border border-[#B3D1FF] text-xs font-bold"
              >
                <Plus size={12} />
                <span>Host a Hackathon</span>
              </Link>
            )}
          </nav>
        </div>
      </header>

      {searchOpen && <CommandSearch open={searchOpen} onClose={() => setSearchOpen(false)} />}
    </>
  );
}

