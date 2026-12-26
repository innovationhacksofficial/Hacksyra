"use client";

import { useMemo, useState } from "react";
import { Calendar, Edit3, Eye, Gavel, Megaphone, Plus, Rocket, Trash2, Trophy, Users } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useMyHackathons } from "@/lib/data/hooks";
import type { WithId } from "@/lib/data/live";
import { api } from "@/lib/api-client";
import { formatInZone, toDate } from "@/lib/domain/dates";
import { EDITABLE_STATUSES, isLive, isUntitledDraftHackathon } from "@/lib/domain/status";
import { Button, CardSkeleton, ConfirmDialog, EmptyState, NotConfigured, PageHeader, StatusBadge, Tabs, useToast } from "@/components/ui";
import type { Hackathon } from "@/types";

export default function OrganizerEventsPage() {
  const { firebaseUser, notConfigured } = useAuth();
  const { data: events, isLoading } = useMyHackathons(firebaseUser?.uid);
  const toast = useToast();
  const [tab, setTab] = useState("all");
  const [deleteTarget, setDeleteTarget] = useState<WithId<Hackathon> | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmBulkOpen, setConfirmBulkOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const filtered = useMemo(() => {
    const all = events ?? [];
    if (tab === "live") return all.filter((e) => isLive(e.status));
    if (tab === "pending") return all.filter((e) => e.status === "pending_review" || e.status === "more_info_required");
    if (tab === "drafts") return all.filter((e) => EDITABLE_STATUSES.includes(e.status));
    return all;
  }, [events, tab]);

  if (notConfigured) return <NotConfigured service="Firestore" />;

  const all = events ?? [];
  const ownedUntitledCount = all.filter((e) => isUntitledDraftHackathon(e) && e.organizerId === firebaseUser?.uid).length;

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

  async function handleDeleteAllUntitled() {
    setBulkDeleting(true);
    try {
      const res = await api<{ ok: true; deletedCount: number }>("/api/hackathons/draft", { method: "DELETE" });
      toast.success(`Deleted ${res.deletedCount} untitled draft${res.deletedCount === 1 ? "" : "s"}`);
      setConfirmBulkOpen(false);
    } catch (err) {
      toast.error("Couldn't delete untitled drafts", err instanceof Error ? err.message : undefined);
    } finally {
      setBulkDeleting(false);
    }
  }

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        title="My Hackathons"
        description="Every hackathon you host — live status updates, review notes, participants, and quick actions."
        actions={
          <Button
            href="/organizer/create"
            leftIcon={<Rocket size={16} />}
            className="!rounded-full !bg-gradient-to-r !from-[#1565D8] !via-[#0EA5E9] !to-[#0284C7] !text-white !font-extrabold !border-0 !shadow-[0_12px_28px_-6px_rgba(21,101,216,0.55)] hover:!shadow-[0_16px_34px_-6px_rgba(21,101,216,0.7)] hover:!-translate-y-0.5 active:!scale-[0.97] !transition-all ring-1 ring-inset ring-white/25"
          >
            Host a Hackathon
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: "all", label: "All", badge: all.length },
            { id: "live", label: "Live", badge: all.filter((e) => isLive(e.status)).length },
            { id: "pending", label: "In Review", badge: all.filter((e) => e.status === "pending_review" || e.status === "more_info_required").length },
            { id: "drafts", label: "Drafts / Action", badge: all.filter((e) => EDITABLE_STATUSES.includes(e.status)).length },
          ]}
        />
        {ownedUntitledCount > 1 && (
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Trash2 size={14} />}
            onClick={() => setConfirmBulkOpen(true)}
            className="!rounded-full !border-rose-200 !bg-rose-50 !text-rose-700 !font-bold hover:!bg-rose-600 hover:!text-white hover:!border-rose-600 hover:!-translate-y-0.5 !transition-all"
          >
            Delete All Untitled ({ownedUntitledCount})
          </Button>
        )}
      </div>

      {isLoading ? (
        <CardSkeleton label="Loading Hackathons..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Calendar size={22} />}
          title="No hackathons match this filter"
          description="Start building your next hackathon event with our step-by-step launcher."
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
        <div className="space-y-4">
          {filtered.map((h) => {
            const feedback = h.rejectionReason || h.review?.message;
            return (
              <div key={h.id} className="card p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="font-display font-bold text-lg text-slate-900">{h.name || "Untitled Draft"}</h2>
                      <StatusBadge status={h.status} />
                      <span className="text-xs font-mono text-slate-400">{h.completionPercentage ?? 0}% setup</span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-600 line-clamp-2">{h.tagline || "No tagline added yet."}</p>
                    <p className="text-xs text-slate-500">
                      {h.startDate ? `Starts ${formatInZone(toDate(h.startDate), h.eventTimezone)}` : "Dates not set"} ·{" "}
                      <strong>{h.registrationCount ?? 0}</strong> registrants · <strong>{h.teamCount ?? 0}</strong> teams ·{" "}
                      <strong>{h.submissionCount ?? 0}</strong> submissions
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2 shrink-0">
                    {h.status !== "pending_review" && (
                      <Button
                        variant="secondary"
                        size="sm"
                        href={`/organizer/create?id=${h.id}`}
                        leftIcon={<Edit3 size={14} />}
                        className="!rounded-full !border-[#DCE9FF] !bg-[#F8FBFF] !text-slate-800 !font-bold hover:!border-[#1565D8] hover:!bg-[#EEF4FF] hover:!text-[#1565D8] hover:!-translate-y-0.5 !transition-all"
                      >
                        {h.status === "payment_pending" ? "Pay Fee" : isLive(h.status) ? "Edit Event" : "Resume Setup"}
                      </Button>
                    )}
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
                        leftIcon={<Eye size={14} />}
                        className="!rounded-full !bg-gradient-to-r !from-[#1565D8] !to-[#0284C7] !text-white !font-bold !border-0 !shadow-[0_8px_20px_-6px_rgba(21,101,216,0.5)] hover:!shadow-[0_12px_24px_-6px_rgba(21,101,216,0.65)] hover:!-translate-y-0.5 !transition-all"
                      >
                        View Live
                      </Button>
                    )}
                  </div>
                </div>

                {(h.status === "rejected" || h.status === "more_info_required") && feedback && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900">
                    <strong>Admin review note:</strong> {feedback}
                  </div>
                )}

                {isLive(h.status) && (
                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                    <Button
                      variant="secondary"
                      size="sm"
                      href={`/organizer/participants?hackathonId=${h.id}`}
                      leftIcon={<Users size={14} />}
                      className="!rounded-full !border-[#DCE9FF] !bg-[#F8FBFF] !text-slate-800 !font-bold hover:!border-[#1565D8] hover:!bg-[#EEF4FF] hover:!text-[#1565D8] hover:!-translate-y-0.5 !transition-all"
                    >
                      Participants
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      href={`/organizer/judging?hackathonId=${h.id}`}
                      leftIcon={<Gavel size={14} />}
                      className="!rounded-full !border-[#DCE9FF] !bg-[#F8FBFF] !text-[#1565D8] !font-bold hover:!bg-gradient-to-r hover:!from-[#1565D8] hover:!to-[#0284C7] hover:!text-white hover:!border-transparent hover:!-translate-y-0.5 !transition-all"
                    >
                      Judging &amp; Winners
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      href={`/organizer/judging?hackathonId=${h.id}&tab=scores`}
                      leftIcon={<Trophy size={14} />}
                      className="!rounded-full !border-amber-200 !bg-amber-50 !text-amber-800 !font-bold hover:!bg-gradient-to-r hover:!from-amber-500 hover:!to-orange-500 hover:!text-white hover:!border-transparent hover:!-translate-y-0.5 !transition-all"
                    >
                      Announce Winners
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      href={`/organizer/announcements?hackathonId=${h.id}`}
                      leftIcon={<Megaphone size={14} />}
                      className="!rounded-full !border-emerald-200 !bg-emerald-50 !text-emerald-800 !font-bold hover:!bg-gradient-to-r hover:!from-emerald-600 hover:!to-teal-600 hover:!text-white hover:!border-transparent hover:!-translate-y-0.5 !transition-all"
                    >
                      Announce Update
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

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

      <ConfirmDialog
        open={confirmBulkOpen}
        onClose={() => !bulkDeleting && setConfirmBulkOpen(false)}
        onConfirm={handleDeleteAllUntitled}
        title={`Delete all ${ownedUntitledCount} untitled drafts?`}
        message="This permanently removes all of your untitled draft hackathons with zero registrations. Named drafts and live hackathons will not be affected."
        confirmLabel={`Delete ${ownedUntitledCount} Drafts`}
        danger
        loading={bulkDeleting}
      />
    </div>
  );
}
