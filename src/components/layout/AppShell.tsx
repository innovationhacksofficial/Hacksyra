"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { collection, query, where } from "firebase/firestore";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { sendEmailVerification } from "firebase/auth";
import {
  Search,
  MoreHorizontal,
  ExternalLink,
  LogOut,
  MailWarning,
  ArrowLeftRight,
  Check,
  LayoutDashboard,
  Trophy,
  ShieldCheck,
  Gavel,
} from "lucide-react";
import { clientDb, firebaseReady } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useLiveQuery } from "@/lib/data/live";
import { api } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AuthProvider";
import { AREA_META, AREA_NAV, PUBLIC_NAV, type AppArea } from "@/components/layout/nav-config";
import { Avatar, Button, OrbLoader } from "@/components/ui";
import { NotificationBell } from "@/components/ui/NotificationBell";
import { Sheet } from "@/components/ui/Modal";
import { CommandSearch } from "@/components/layout/CommandSearch";
import { useToast } from "@/components/ui/Toaster";

export function AppShell({ area, children }: { area: AppArea; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { firebaseUser, user, userLoaded, role, isAdmin, loading, signOut } = useAuth();
  const isSuperAdmin = role === "super_admin";
  const isJudge =
    role === "judge" ||
    Boolean(user?.roles?.includes("judge")) ||
    user?.userType === "judge" ||
    isSuperAdmin;
  const reduced = useReducedMotion();
  const toast = useToast();

  const [moreOpen, setMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const switchRef = useRef<HTMLDivElement>(null);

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
    setMoreOpen(false);
    setSwitchOpen(false);
    setPendingHref(null);
  }, [pathname]);

  useEffect(() => {
    if (!switchOpen) return;
    const onDown = (e: MouseEvent) => {
      if (switchRef.current && !switchRef.current.contains(e.target as Node)) setSwitchOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [switchOpen]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = window.setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [resendCooldown]);

  // Client-side guard fallback (middleware protects routes on navigation, this catches expired sessions).
  useEffect(() => {
    if (!loading && !firebaseUser) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    } else if (!loading && isAdmin && !isSuperAdmin && area !== "admin") {
      router.replace("/admin");
    } else if (!loading && userLoaded && area === "judge" && !isJudge && !(pathname.startsWith("/judge") && typeof window !== "undefined" && window.location.search.includes("hackathonId="))) {
      router.replace(role === "organizer" ? "/organizer?denied=judge" : "/dashboard?denied=judge");
    }
  }, [loading, userLoaded, firebaseUser, isAdmin, isSuperAdmin, isJudge, role, area, pathname, router]);

  const uid = firebaseUser?.uid;
  const { data: judgeData } = useQuery({
    queryKey: ["judge-portal-data", uid ?? null],
    enabled: Boolean(uid && area === "judge"),
    staleTime: 30_000,
    queryFn: () =>
      api<{
        hackathons: { id: string; submissions?: { id: string }[] }[];
        discoverHackathons?: { id: string }[];
      }>("/api/judge/assignments"),
  });
  const { data: judgeEvals } = useLiveQuery<{ id: string; submissionId: string; isDraft?: boolean }>(
    ["judge-my-evals", uid ?? null],
    uid && area === "judge" && firebaseReady()
      ? () => query(collection(clientDb(), COLLECTIONS.EVALUATIONS), where("judgeId", "==", uid))
      : null
  );

  const judgeBadgeByHref = useMemo(() => {
    if (area !== "judge") return null;
    const evalMap = new Map<string, boolean>();
    let completed = 0;
    (judgeEvals ?? []).forEach((e) => {
      if (!e.isDraft) {
        completed += 1;
        evalMap.set(e.submissionId, true);
      }
    });
    const assigned = judgeData?.hackathons ?? [];
    const current = assigned.reduce((sum, h) => {
      const subs = h.submissions ?? [];
      if (subs.length === 0) return sum + 1;
      const pendingInH = subs.filter((s) => !evalMap.get(s.id)).length;
      return sum + pendingInH;
    }, 0);
    const request = judgeData?.discoverHackathons?.length ?? 0;
    return {
      "/judge": String(current),
      "/judge/history": String(completed),
      "/judge/request": String(request),
    } as Record<string, string>;
  }, [area, judgeData, judgeEvals]);

  const items = AREA_NAV[area].map((item) =>
    judgeBadgeByHref && judgeBadgeByHref[item.href] !== undefined
      ? { ...item, badge: judgeBadgeByHref[item.href] }
      : item
  );
  const meta = AREA_META[area];
  const primaryMobile = items.filter((i) => i.primaryMobile).slice(0, 4);

  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  const activeItem = items.find((i) => isActive(i.href, i.exact)) ?? items[0];
  const displayName = user?.displayName || firebaseUser?.displayName || "Builder";

  async function handleResendVerification() {
    if (!firebaseUser || resending || resendCooldown > 0) return;
    setResending(true);
    try {
      await sendEmailVerification(firebaseUser);
      toast.success("Verification email sent", "Check your inbox and click the verification link.");
      setResendCooldown(60);
    } catch {
      toast.error("Couldn't send email", "Please wait a moment and try again.");
    } finally {
      setResending(false);
    }
  }

  async function handleSignOut() {
    await signOut();
    router.replace("/");
  }

  const areas: { id: AppArea; label: string; href: string; icon: React.ElementType; show: boolean }[] = [
    { id: "admin", label: "Platform Admin", href: "/admin", icon: ShieldCheck, show: isAdmin },
    { id: "organizer", label: "Organizer Console", href: "/organizer", icon: Trophy, show: !isAdmin || isSuperAdmin },
    { id: "participant", label: "Student", href: "/dashboard", icon: LayoutDashboard, show: !isAdmin || isSuperAdmin },
    { id: "judge", label: "Judge Portal", href: "/judge", icon: Gavel, show: isJudge },
  ];
  const visibleAreas = areas.filter((a) => a.show);

  if (loading) {
    return <OrbLoader fullScreen size="md" label="Loading HACKSYRA..." />;
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Top Utility Header */}
      <header className="sticky top-0 z-nav bg-white/95 backdrop-blur-xl border-b border-slate-200">
        <div className="w-full max-w-7xl 3xl:max-w-[1600px] mx-auto h-[60px] md:h-[64px] px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-3">
          {/* Brand + Public Links */}
          <div className="flex items-center gap-4 min-w-0">
            <Link href="/" className="flex items-center gap-2.5 shrink-0 group">
              <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 p-1 shadow-xs group-hover:border-[#1565D8]/40 transition-colors">
                <Image src="/logos/ih_logo.png" alt="HACKSYRA" width={32} height={32} className="w-full h-full object-contain" />
              </div>
              <div className="min-w-0">
                <span className="font-display font-bold text-base sm:text-lg text-slate-900 tracking-tight block leading-none">
                  HACK<span className="text-[#1565D8]">SYRA</span>
                </span>
                <span className="md:hidden text-[10px] font-bold text-[#1565D8] uppercase tracking-wider mt-0.5 block truncate">
                  {activeItem?.label ?? meta.title}
                </span>
              </div>
            </Link>

            <nav aria-label="Quick public links" className="hidden lg:flex items-center gap-1 pl-2 border-l border-slate-200">
              {PUBLIC_NAV.filter((item) => !(((isAdmin && !isSuperAdmin) || area === "participant" || area === "judge") && item.href === "/host")).map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={true}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-700 hover:text-[#1565D8] hover:bg-[#EEF4FF]/80 transition-colors"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {/* Global search */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search"
              className="w-10 h-10 md:w-auto md:px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200/70 border border-slate-200/80 flex items-center justify-center gap-2 text-slate-600 text-xs font-medium"
            >
              <Search size={16} className="text-[#1565D8]" />
              <span className="hidden lg:inline text-slate-500">Search...</span>
              <kbd className="hidden xl:inline px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono text-slate-400">
                ⌘K
              </kbd>
            </button>

            {/* Area switcher (hidden when admin has only Platform Admin workspace) */}
            {visibleAreas.length > 1 ? (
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
                    {area === "organizer" ? "Organizer" : area === "participant" ? "Student" : area === "judge" ? "Judge" : "Admin"}
                  </span>
                </button>

                <AnimatePresence>
                  {switchOpen && (
                    <motion.div
                      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={reduced ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.97 }}
                      transition={{ duration: reduced ? 0.01 : 0.15 }}
                      className="absolute right-0 top-full mt-2 w-56 bg-white rounded-2xl border-2 border-slate-200 shadow-2xl p-1.5 z-modal"
                    >
                      <p className="px-3 py-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider">Switch workspace</p>
                      {visibleAreas.map((a) => (
                        <Link
                          key={a.id}
                          href={a.href}
                          prefetch={true}
                          onClick={() => setSwitchOpen(false)}
                          className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold ${
                            a.id === area ? "bg-[#EEF4FF] text-[#1565D8]" : "text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <a.icon size={15} /> {a.label}
                          </span>
                          {a.id === area && <Check size={14} />}
                        </Link>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ) : (
              <span className="hidden sm:inline-flex items-center gap-1.5 h-10 px-3 rounded-xl border border-[#B3D1FF] bg-[#EEF4FF] text-xs font-semibold text-[#1565D8]">
                <ShieldCheck size={14} />
                <span className="hidden lg:inline">Super Admin</span>
              </span>
            )}

            <NotificationBell />

            <Link
              href={isAdmin ? "/admin/settings" : user?.username ? `/u/${user.username}` : "/dashboard/settings"}
              className="hidden sm:flex items-center gap-2 pl-1 pr-2 py-1 rounded-xl hover:bg-slate-100 transition-colors"
            >
              <Avatar name={displayName} src={user?.photoURL || firebaseUser?.photoURL} size="sm" />
              <span className="hidden xl:inline text-xs font-semibold text-slate-800 max-w-[110px] truncate">{displayName}</span>
            </Link>

            <button
              type="button"
              onClick={handleSignOut}
              title="Sign out"
              aria-label="Sign out"
              className="hidden md:inline-flex items-center gap-1.5 h-9 px-2.5 rounded-xl text-xs font-semibold text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors"
            >
              <LogOut size={15} />
              <span className="hidden xl:inline">Sign out</span>
            </button>
          </div>
        </div>

        {/* Mobile & Tablet quick public navigation pills */}
        <div className="lg:hidden border-t border-slate-100/90 bg-white/95">
          <nav
            aria-label="Mobile quick public links"
            className="w-full px-3 sm:px-6 py-1.5 flex items-center gap-1.5 overflow-x-auto scrollbar-none"
          >
            {PUBLIC_NAV.filter((item) => !(((isAdmin && !isSuperAdmin) || area === "participant" || area === "judge") && item.href === "/host")).map((item) => (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                className="shrink-0 px-3 py-1 rounded-full border border-slate-200 bg-slate-50 hover:border-[#1565D8]/50 hover:bg-[#EEF4FF] hover:text-[#1565D8] text-xs font-bold text-slate-700 transition-colors"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      {/* Top Workspace Banner + Evenly-Spaced Horizontal Navigation Tabs (Desktop/Tablet) */}
      <div className="hidden md:block bg-slate-700 border-b border-slate-200">
        <div className="w-full max-w-7xl 3xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display font-bold text-xl lg:text-2xl text-white tracking-tight truncate">
              {meta.title}
            </h1>
            <p className="text-xs text-slate-300 mt-0.5 truncate">{meta.subtitle}</p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#1565D8] hover:bg-[#1976D2] text-white text-xs font-semibold shadow-sm transition-colors shrink-0"
          >
            <span>Live site</span>
            <ExternalLink size={13} />
          </Link>
        </div>

        <div className="w-full max-w-7xl 3xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8">
          <nav aria-label={meta.title} className="w-full overflow-x-auto scrollbar-none">
            <div className="flex w-full items-stretch gap-1.5">
              {items.map((item) => {
                const active = pendingHref ? pendingHref === item.href : isActive(item.href, item.exact);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={true}
                    onClick={() => {
                      if (pathname !== item.href) setPendingHref(item.href);
                    }}
                    title={item.label}
                    className={`flex-1 min-w-fit flex items-center justify-center px-3 py-2.5 rounded-t-lg text-xs xl:text-[13px] font-bold whitespace-nowrap transition-colors ${
                      active
                        ? "bg-[#F8FAFC] text-[#1565D8] shadow-xs"
                        : "bg-slate-900/75 text-slate-100 hover:bg-slate-900 hover:text-white"
                    }`}
                  >
                    <span className="xl:hidden">{item.compactLabel ?? item.shortLabel ?? item.label}</span>
                    <span className="hidden xl:inline">{item.label}</span>
                    {item.badge !== undefined && (
                      <span
                        className={`ml-1.5 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-extrabold tabular-nums ${
                          active
                            ? "bg-[#1565D8] text-white"
                            : "bg-white/15 text-white"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </nav>
        </div>
      </div>

      {/* Unverified email slim banner */}
      {firebaseUser && !firebaseUser.emailVerified && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MailWarning size={15} className="text-amber-600 shrink-0" />
            <span>Verify your email address ({firebaseUser.email}) to unlock all organizer &amp; team invites.</span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              loading={resending}
              disabled={resendCooldown > 0}
              onClick={handleResendVerification}
            >
              {resendCooldown > 0 ? `Resent (${resendCooldown}s)` : "Resend verification"}
            </Button>
            <Link href="/verify-email" className="font-semibold text-[#1565D8] hover:underline">
              Check status
            </Link>
          </div>
        </div>
      )}

      {/* Content */}
      <main className="flex-1 w-full max-w-7xl 3xl:max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-10">
        {children}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label={`${meta.title} mobile navigation`}
        className="md:hidden fixed bottom-0 inset-x-0 z-nav bg-white/95 backdrop-blur-xl border-t border-slate-200 shadow-bar-top safe-bottom"
      >
        <div className="grid grid-cols-5 h-[62px] px-1">
          {primaryMobile.map((item) => {
            const active = isActive(item.href, item.exact);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex flex-col items-center justify-center min-h-[44px] transition-colors ${
                  active ? "text-[#1565D8]" : "text-slate-500"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={`mobile-tab-${area}`}
                    transition={{ duration: reduced ? 0.01 : 0.2 }}
                    className="absolute top-0.5 w-8 h-1 rounded-full bg-[#1565D8]"
                  />
                )}
                <div className="relative">
                  <item.icon size={19} strokeWidth={active ? 2.4 : 2} />
                  {item.badge !== undefined && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#1565D8] text-white text-[9px] font-extrabold flex items-center justify-center">
                      {item.badge}
                    </span>
                  )}
                </div>
                <span className={`text-[10px] mt-1 truncate max-w-[64px] ${active ? "font-bold" : "font-medium"}`}>
                  {item.shortLabel ?? item.label}
                </span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className="flex flex-col items-center justify-center min-h-[44px] text-slate-600"
          >
            <MoreHorizontal size={20} />
            <span className="text-[10px] font-medium mt-1">More</span>
          </button>
        </div>
      </nav>

      {/* Mobile "More" Sheet */}
      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title={meta.title}>
        <div className="space-y-5">
          <div className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200">
            <Avatar name={displayName} src={user?.photoURL || firebaseUser?.photoURL} size="md" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-slate-900 truncate">{displayName}</p>
              <p className="text-xs text-slate-500 truncate">{firebaseUser?.email}</p>
            </div>
          </div>

          <div>
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">All sections</p>
            <div className="grid grid-cols-2 gap-1.5">
              {items.map((item) => {
                const active = isActive(item.href, item.exact);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMoreOpen(false)}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl text-xs font-semibold min-h-[44px] ${
                      active ? "bg-[#EEF4FF] text-[#1565D8]" : "bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <item.icon size={16} />
                    <span className="truncate flex-1">{item.label}</span>
                    {item.badge !== undefined && (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#1565D8] text-white text-[10px] font-extrabold">
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>

          {visibleAreas.length > 1 && (
            <div>
              <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">Switch workspace</p>
              <div className="grid grid-cols-2 gap-1.5">
                {visibleAreas.map((a) => (
                  <Link
                    key={a.id}
                    href={a.href}
                    onClick={() => setMoreOpen(false)}
                    className={`flex items-center gap-2 p-2.5 rounded-xl text-xs font-semibold border min-h-[44px] ${
                      a.id === area ? "bg-[#EEF4FF] border-[#B3D1FF] text-[#1565D8]" : "bg-white border-slate-200 text-slate-700"
                    }`}
                  >
                    <a.icon size={15} /> {a.label}
                  </Link>
                ))}
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
            <Link href="/" onClick={() => setMoreOpen(false)} className="btn-secondary btn-sm flex-1">
              <ExternalLink size={14} /> Public Site
            </Link>
            <Button variant="danger" size="sm" onClick={handleSignOut} leftIcon={<LogOut size={14} />} className="flex-1">
              Sign out
            </Button>
          </div>
        </div>
      </Sheet>

      <CommandSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
