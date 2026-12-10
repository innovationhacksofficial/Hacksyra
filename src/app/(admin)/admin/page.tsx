"use client";

import { useMemo } from "react";
import Link from "next/link";
import { collection, limit, orderBy, query, where } from "firebase/firestore";
import { ClipboardCheck, Trophy, Users, Wallet, Flag, ArrowRight, ScrollText, Building2, Gavel, FileCode2, Landmark } from "lucide-react";
import { clientDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { sortByTime, usePlatformStats } from "@/lib/data/hooks";
import { useLiveQuery } from "@/lib/data/live";
import { formatMoney } from "@/lib/domain/money";
import { formatInZone, toDate } from "@/lib/domain/dates";
import { AnimatedNumber, Button, EmptyState, ListSkeleton, PageHeader, StatCard, StatSkeleton, StatusBadge } from "@/components/ui";
import type { AuditLog, Hackathon, Organization } from "@/types";
import type { ModerationReport } from "@/types/admin";

export default function AdminDashboardPage() {
  const { data: stats, isLoading: statsLoading } = usePlatformStats();

  const { data: rawPendingReviews } = useLiveQuery<Hackathon>(["admin", "pending-reviews"], () =>
    query(
      collection(clientDb(), COLLECTIONS.HACKATHONS),
      where("status", "in", ["pending_review", "more_info_required"])
    )
  );
  const pendingReviews = useMemo(
    () => sortByTime(rawPendingReviews, (h) => h.updatedAt, "desc")?.slice(0, 20),
    [rawPendingReviews]
  );

  const { data: rawPendingOrgs } = useLiveQuery<Organization>(["admin", "pending-orgs"], () =>
    query(collection(clientDb(), COLLECTIONS.ORGANIZATIONS), where("verificationStatus", "in", ["pending", "more_info_required"]))
  );
  const pendingOrgs = useMemo(() => sortByTime(rawPendingOrgs, (o) => o.updatedAt, "desc"), [rawPendingOrgs]);

  const { data: openReports } = useLiveQuery<ModerationReport>(["admin", "open-reports"], () =>
    query(collection(clientDb(), COLLECTIONS.MODERATION_REPORTS), where("status", "==", "open"), limit(20))
  );

  const { data: logs, isLoading: logsLoading } = useLiveQuery<AuditLog>(["admin", "recent-audit"], () =>
    query(collection(clientDb(), COLLECTIONS.AUDIT_LOGS), orderBy("createdAt", "desc"), limit(12))
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Admin Overview"
        description="Real-time governance, hackathon management, organizer payouts, and audit logs."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              href="/admin/payments"
              leftIcon={<Landmark size={15} />}
              className="!rounded-full !bg-gradient-to-r !from-emerald-600 !to-teal-600 !text-white !font-bold !border-0 !shadow-sm hover:!shadow-md"
            >
              Payouts &amp; Settlements
            </Button>
            <Button
              href="/organizer"
              variant="secondary"
              leftIcon={<Trophy size={15} />}
              className="!rounded-full !border-[#B3D1FF] !bg-[#EEF4FF] !text-[#1565D8] !font-bold"
            >
              Open Organizer Console
            </Button>
            <Button href="/admin/reviews" leftIcon={<ClipboardCheck size={16} />} className="!rounded-full">
              Review Queue ({pendingReviews?.length ?? 0})
            </Button>
          </div>
        }
      />

      {/* Super Admin Full Organizer & Payout Access Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: "All Hackathons", href: "/admin/hackathons", icon: Trophy },
          { label: "Organizer Submissions", href: "/organizer/submissions", icon: FileCode2 },
          { label: "Judging & Winners", href: "/organizer/judging", icon: Gavel },
          { label: "Organizer Payouts", href: "/organizer/payments", icon: Wallet },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.href} href={item.href} className="card-hover p-3.5 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#EEF4FF] text-[#1565D8] flex items-center justify-center shrink-0">
                <Icon size={17} />
              </div>
              <span className="font-bold text-xs sm:text-sm text-slate-900">{item.label}</span>
            </Link>
          );
        })}
      </div>

      {statsLoading ? (
        <StatSkeleton count={5} />
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <StatCard
            label="Pending Reviews"
            value={<AnimatedNumber value={pendingReviews?.length ?? 0} />}
            icon={<ClipboardCheck size={18} />}
            tone="amber"
          />
          <StatCard
            label="Live Hackathons"
            value={<AnimatedNumber value={stats?.liveHackathons ?? 0} />}
            icon={<Trophy size={18} />}
            tone="green"
          />
          <StatCard
            label="Total Users"
            value={<AnimatedNumber value={stats?.users ?? 0} />}
            icon={<Users size={18} />}
            tone="blue"
          />
          <StatCard
            label="Listing Revenue"
            value={formatMoney(stats?.listingFeeRevenueInPaise ?? 0)}
            icon={<Wallet size={18} />}
            tone="violet"
          />
          <StatCard
            label="Open Reports"
            value={<AnimatedNumber value={openReports?.length ?? 0} />}
            icon={<Flag size={18} />}
            tone="red"
          />
        </div>
      )}

      {pendingOrgs && pendingOrgs.length > 0 && (
        <div className="rounded-2xl border border-[#B3D1FF] bg-[#EEF4FF] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Building2 size={20} className="text-[#1565D8] shrink-0 mt-0.5" />
            <div>
              <p className="font-display font-bold text-sm text-slate-900">
                {pendingOrgs.length} Organizer Verification Request{pendingOrgs.length > 1 ? "s" : ""} Awaiting Review
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                {pendingOrgs.slice(0, 3).map((o) => o.name).join(", ")}
                {pendingOrgs.length > 3 ? ` +${pendingOrgs.length - 3} more` : ""}
              </p>
            </div>
          </div>
          <Button size="sm" href="/admin/organizations" leftIcon={<Building2 size={14} />}>
            Review Organizers
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Pending Reviews Preview */}
        <div className="lg:col-span-6 card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-slate-900">Awaiting Approval</h2>
            <Link href="/admin/reviews" className="text-xs font-semibold text-[#1565D8] hover:underline flex items-center gap-1">
              Open queue <ArrowRight size={13} />
            </Link>
          </div>
          {!pendingReviews || pendingReviews.length === 0 ? (
            <EmptyState title="Review queue clear" description="No hackathons awaiting review right now." />
          ) : (
            <div className="divide-y divide-slate-100">
              {pendingReviews.slice(0, 6).map((h) => (
                <Link
                  key={h.id}
                  href={`/admin/reviews/${h.id}`}
                  className="py-3 flex items-center justify-between gap-3 hover:bg-slate-50 px-2 rounded-xl transition-colors"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-slate-900 truncate">{h.name || "Untitled"}</p>
                    <p className="text-xs text-slate-500">
                      {h.organizerName} · Fee {h.listingFee?.paid ? "Paid ✓" : "Unpaid"}
                    </p>
                  </div>
                  <StatusBadge status={h.status} />
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Recent Audit Feed */}
        <div className="lg:col-span-6 card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-slate-900">Recent Audit Events</h2>
            <Link href="/admin/audit" className="text-xs font-semibold text-[#1565D8] hover:underline flex items-center gap-1">
              Full log <ArrowRight size={13} />
            </Link>
          </div>
          {logsLoading ? (
            <ListSkeleton rows={4} />
          ) : !logs || logs.length === 0 ? (
            <EmptyState icon={<ScrollText size={20} />} title="No audit events yet" />
          ) : (
            <div className="divide-y divide-slate-100">
              {logs.map((l) => (
                <div key={l.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-mono font-bold text-slate-800 truncate">{l.action}</p>
                    <p className="text-slate-500 truncate">
                      {l.actorEmail || l.actorId} · {l.resource}
                      {l.resourceId ? `/${l.resourceId}` : ""}
                    </p>
                  </div>
                  <span className="text-slate-400 shrink-0">{formatInZone(toDate(l.createdAt))}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
