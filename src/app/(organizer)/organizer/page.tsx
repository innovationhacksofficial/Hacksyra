"use client";

import { useState } from "react";
import Link from "next/link";
import { collection, limit, query, where } from "firebase/firestore";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Calendar,
  Eye,
  FileCode2,
  Gavel,
  IndianRupee,
  Megaphone,
  Plus,
  QrCode,
  Rocket,
  Trash2,
  Trophy,
  Users,
} from "lucide-react";
import { clientDb, firebaseReady } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/components/providers/AuthProvider";
import { useLiveQuery, type WithId } from "@/lib/data/live";
import { useMyHackathons } from "@/lib/data/hooks";
import { api } from "@/lib/api-client";
import { formatMoney, getHackathonPrizeSummary } from "@/lib/domain/money";
import { isLive, isUntitledDraftHackathon } from "@/lib/domain/status";
import {
  AnimatedNumber,
  Button,
  CardSkeleton,
  ConfirmDialog,
  EmptyState,
  NotConfigured,
  PageHeader,
  StatCard,
  StatSkeleton,
  StatusBadge,
  useToast,
} from "@/components/ui";
import type { Hackathon, Registration, Submission } from "@/types";
import type { OrderDoc } from "@/types/commerce";

export default function OrganizerOverviewPage() {
  const { firebaseUser, user, role, notConfigured } = useAuth();
  const toast = useToast();
  const [deleteTarget, setDeleteTarget] = useState<WithId<Hackathon> | null>(null);
  const [deleting, setDeleting] = useState(false);
  const isSuperAdmin = role === "super_admin";
  const uid = firebaseUser?.uid;
  const ready = Boolean(uid && firebaseReady());

  const { data: events, isLoading } = useMyHackathons(uid);

  const { data: regs } = useLiveQuery<Registration>(
    ["org-overview-regs", uid ?? null, isSuperAdmin],
    ready
      ? () =>
          isSuperAdmin
            ? query(collection(clientDb(), COLLECTIONS.REGISTRATIONS))
            : query(collection(clientDb(), COLLECTIONS.REGISTRATIONS), where("organizerId", "==", uid))
      : null
  );

  const { data: orders } = useLiveQuery<OrderDoc>(
    ["org-overview-orders", uid ?? null, isSuperAdmin],
    ready
      ? () =>
          isSuperAdmin
            ? query(collection(clientDb(), COLLECTIONS.ORDERS))
            : query(collection(clientDb(), COLLECTIONS.ORDERS), where("organizerId", "==", uid))
      : null
  );

  const { data: subs } = useLiveQuery<Submission>(
    ["org-overview-subs", uid ?? null, isSuperAdmin],
    ready
      ? () =>
          isSuperAdmin
            ? query(collection(clientDb(), COLLECTIONS.SUBMISSIONS), limit(100))
            : query(collection(clientDb(), COLLECTIONS.SUBMISSIONS), where("organizerId", "==", uid), limit(100))
      : null
  );

  if (notConfigured) return <NotConfigured service="Firebase" />;

  async function handleDeleteSingle() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api(`/api/hackathons/${deleteTarget.id}`, { method: "DELETE" });
      toast.success("Untitled draft deleted");
      setDeleteTarget(null);
    } catch (err) {
      toast.error("Couldn't delete draft", err instanceof Error ? err.message : undefined);
    } finally {
      setDeleting(false);
    }
  }

  const allEvents = events ?? [];
  const liveCount = allEvents.filter((e) => isLive(e.status)).length;
  const draftCount = allEvents.filter((e) => e.status === "draft").length;
  const actionNeeded = allEvents.filter((e) => ["more_info_required", "rejected", "payment_pending"].includes(e.status));

  const paidOrders = (orders ?? []).filter((o) => o.kind === "registration" && o.status === "paid");
  const ticketRevenuePaise = paidOrders.reduce((sum, o) => sum + (o.total ?? 0), 0);
  const paidEventsCount = allEvents.filter((e) => !e.isFree).length;

  const allRegs = regs ?? [];
  const confirmedRegs = allRegs.filter((r) => r.status === "confirmed" || r.status === "checked_in").length;
  const checkedInRegs = allRegs.filter((r) => Boolean(r.checkedInAt) || r.status === "checked_in").length;

  const activeSubs = (subs ?? []).filter((s) => s.status !== "withdrawn");
  const submittedSubs = activeSubs.filter((s) => s.status === "submitted" || s.status === "winner" || s.status === "finalist").length;
  const draftSubs = activeSubs.filter((s) => s.status === "draft").length;

  const totalViews = allEvents.reduce((sum, e) => sum + (e.viewCount ?? 0), 0);
  const totalPrizePoolInPaise = allEvents.reduce((sum, e) => sum + (e.totalPrizeInPaise ?? 0), 0);
  const totalPrizeSlots = allEvents.reduce((sum, e) => sum + (e.prizes?.length ?? 0), 0);

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        title={`Organizer Console`}
        description={`Manage your hackathons, check-ins, judging, and payouts, ${user?.displayName || "Organizer"}.`}
        actions={
          <Button
            href="/organizer/create"
            leftIcon={<Rocket size={16} />}
            className="!rounded-full !bg-gradient-to-r !from-[#0B3FD9] !via-[#1A5CFF] !to-[#0EA5E9] !text-white !font-extrabold !border-0 !shadow-[0_12px_28px_-6px_rgba(21,101,216,0.55)] hover:!shadow-[0_16px_34px_-6px_rgba(21,101,216,0.7)] hover:!-translate-y-0.5 active:!scale-[0.97] !transition-all !duration-200 ring-1 ring-inset ring-white/25"
          >
            Host a Hackathon
          </Button>
        }
      />

      {actionNeeded.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle size={20} className="text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-amber-900">
                {actionNeeded.length} hackathon{actionNeeded.length > 1 ? "s need" : " needs"} your attention
              </p>
              <p className="text-xs text-amber-800">
                Complete listing fee payment or respond to admin review feedback so your event can go live.
              </p>
            </div>
          </div>
          <Button size="sm" variant="secondary" href={`/organizer/create?id=${actionNeeded[0].id}`}>
            Open Event
          </Button>
        </div>
      )}

      {isLoading ? (
        <StatSkeleton label="Loading Console..." />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <StatCard
            label="My Hackathons"
            value={<AnimatedNumber value={allEvents.length} />}
            hint={`${liveCount} live · ${draftCount} draft(s)`}
            icon={<Calendar size={18} />}
            tone="blue"
          />
          <StatCard
            label="Total Registrations"
            value={<AnimatedNumber value={allRegs.length} />}
            hint={`${confirmedRegs} confirmed · ${checkedInRegs} checked in`}
            icon={<Users size={18} />}
            tone="green"
          />
          <StatCard
            label="Total Revenue"
            value={formatMoney(ticketRevenuePaise)}
            hint={`${paidOrders.length} paid ticket(s) · ${paidEventsCount} paid event(s)`}
            icon={<IndianRupee size={18} />}
            tone="amber"
          />
          <StatCard
            label="Total Submissions"
            value={<AnimatedNumber value={activeSubs.length} />}
            hint={`${submittedSubs} submitted · ${draftSubs} draft`}
            icon={<FileCode2 size={18} />}
            tone="violet"
          />
          <StatCard
            label="Total Page Views"
            value={<AnimatedNumber value={totalViews} />}
            hint={`Across ${allEvents.length} hosted event(s)`}
            icon={<Eye size={18} />}
            tone="blue"
          />
          <StatCard
            label="Total Prize Pool"
            value={formatMoney(totalPrizePoolInPaise)}
            hint={`${totalPrizeSlots} prize tier(s) offered`}
            icon={<Trophy size={18} />}
            tone="green"
          />
        </div>
      )}

      {/* Quick Console Actions */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        {[
          {
            label: "Check-in QR",
            sub: "Registrations & CSV",
            href: "/organizer/participants",
            icon: QrCode,
            grad: "from-[#1565D8] to-[#0284C7]",
          },
          {
            label: "Announcements",
            sub: "Instant email blasts",
            href: "/organizer/announcements",
            icon: Megaphone,
            grad: "from-sky-500 to-cyan-600",
          },
          {
            label: "Judging & Winners",
            sub: "Scores & early publish",
            href: "/organizer/judging",
            icon: Gavel,
            grad: "from-amber-500 to-orange-500",
          },
          {
            label: "Live Analytics",
            sub: "Revenue & growth",
            href: "/organizer/analytics",
            icon: BarChart3,
            grad: "from-emerald-500 to-teal-600",
          },
        ].map((q) => {
          const Icon = q.icon;
          return (
            <Link
              key={q.href}
              href={q.href}
              className="group rounded-2xl border border-[#DCE9FF] bg-gradient-to-br from-white via-[#F8FBFF] to-[#EEF4FF]/60 p-4 flex items-center justify-between gap-2.5 shadow-[0_6px_18px_-10px_rgba(21,101,216,0.22)] hover:border-[#1565D8]/50 hover:shadow-[0_14px_28px_-10px_rgba(21,101,216,0.38)] hover:-translate-y-0.5 active:scale-[0.98] transition-all duration-200"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${q.grad} text-white flex items-center justify-center shrink-0 shadow-sm group-hover:scale-105 transition-transform`}>
                  <Icon size={18} />
                </div>
                <div className="min-w-0">
                  <span className="block font-bold text-xs sm:text-sm text-slate-900 group-hover:text-[#1565D8] transition-colors truncate">
                    {q.label}
                  </span>
                  <span className="block text-[11px] text-slate-500 truncate">{q.sub}</span>
                </div>
              </div>
              <ArrowUpRight size={15} className="text-slate-400 group-hover:text-[#1565D8] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0" />
            </Link>
          );
        })}
      </div>

      {/* Recent Events */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-bold text-lg text-slate-900">Your Hackathons</h2>
          <Button
            variant="secondary"
            size="sm"
            href="/organizer/events"
            className="!rounded-full !border-[#DCE9FF] !bg-[#F8FBFF] !text-[#1565D8] !font-bold hover:!bg-gradient-to-r hover:!from-[#1565D8] hover:!to-[#0284C7] hover:!text-white hover:!border-transparent hover:!shadow-md hover:!-translate-y-0.5 !transition-all"
          >
            View all
          </Button>
        </div>

        {isLoading ? (
          <CardSkeleton />
        ) : allEvents.length === 0 ? (
          <EmptyState
            icon={<Calendar size={22} />}
            title="Launch your first hackathon"
            description="Use our 8-step builder with judging panel, prizes, starter kit, registration tiers, and instant live publishing."
            action={
              <Button
                href="/organizer/create"
                leftIcon={<Plus size={15} />}
                className="!rounded-full !bg-gradient-to-r !from-[#1565D8] !to-[#0284C7] !text-white !font-bold !border-0 !shadow-md hover:!shadow-lg"
              >
                Create Hackathon
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {allEvents.slice(0, 6).map((h) => (
              <div key={h.id} className="card p-5 space-y-3 flex flex-col justify-between">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge status={h.status} />
                    <span className="text-xs text-slate-500 capitalize">{h.mode}</span>
                  </div>
                  <h3 className="font-display font-bold text-base sm:text-lg text-slate-900 truncate">{h.name || "Untitled draft"}</h3>
                  <p className="text-xs text-slate-500">
                    {h.registrationCount ?? 0} registered · {h.submissionCount ?? 0} submissions · {getHackathonPrizeSummary(h).fullLabel} prize pool
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 pt-2.5 border-t border-slate-100">
                  <Button
                    variant="secondary"
                    size="sm"
                    href={`/organizer/create?id=${h.id}`}
                    className="!rounded-full !border-[#DCE9FF] !bg-[#F8FBFF] !text-slate-800 !font-bold hover:!border-[#1565D8] hover:!bg-[#EEF4FF] hover:!text-[#1565D8] hover:!-translate-y-0.5 !transition-all"
                  >
                    {isLive(h.status) ? "Edit Event" : "Continue Setup"}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    href={`/organizer/participants?hackathonId=${h.id}`}
                    className="!rounded-full !border-[#DCE9FF] !bg-[#F8FBFF] !text-slate-800 !font-bold hover:!border-[#1565D8] hover:!bg-[#EEF4FF] hover:!text-[#1565D8] hover:!-translate-y-0.5 !transition-all"
                  >
                    Participants
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    href={`/organizer/judging?hackathonId=${h.id}`}
                    className="!rounded-full !border-amber-200 !bg-amber-50/70 !text-amber-800 !font-bold hover:!bg-gradient-to-r hover:!from-amber-500 hover:!to-orange-500 hover:!text-white hover:!border-transparent hover:!-translate-y-0.5 !transition-all"
                  >
                    Judging &amp; Winners
                  </Button>
                  {isUntitledDraftHackathon(h) && (
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<Trash2 size={14} />}
                      onClick={() => setDeleteTarget(h)}
                      className="!rounded-full !border-rose-200 !bg-rose-50 !text-rose-700 !font-bold hover:!bg-rose-600 hover:!text-white hover:!border-rose-600 hover:!-translate-y-0.5 !transition-all"
                    >
                      Delete
                    </Button>
                  )}
                  {h.isListed && h.slug && (
                    <Button
                      size="sm"
                      href={`/hackathons/${h.slug}`}
                      className="ml-auto !rounded-full !bg-gradient-to-r !from-[#1565D8] !to-[#0284C7] !text-white !font-bold !border-0 !shadow-[0_8px_18px_-5px_rgba(21,101,216,0.45)] hover:!shadow-[0_12px_22px_-5px_rgba(21,101,216,0.6)] hover:!-translate-y-0.5 !transition-all"
                    >
                      View Live
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleDeleteSingle}
        title="Delete untitled draft?"
        message="This permanently removes this untitled draft hackathon. This action cannot be undone."
        confirmLabel="Delete Draft"
        danger
        loading={deleting}
      />
    </div>
  );
}
