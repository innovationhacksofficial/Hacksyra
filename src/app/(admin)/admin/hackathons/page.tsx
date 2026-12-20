"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { collection, limit, orderBy, query } from "firebase/firestore";
import { Trophy, Search, Star, Ban, RotateCcw, Edit3, Users, Wallet, Gavel, FileCode2, Trash2 } from "lucide-react";
import { clientDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useLiveQuery } from "@/lib/data/live";
import { useAuth } from "@/components/providers/AuthProvider";
import { api } from "@/lib/api-client";
import { Button, ConfirmDialog, DataList, EmptyState, Input, ListSkeleton, PageHeader, StatusBadge, useToast } from "@/components/ui";
import type { Hackathon } from "@/types";

export default function AdminHackathonsPage() {
  const toast = useToast();
  const { role } = useAuth();
  const isSuperAdmin = role === "super_admin";
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [suspendTarget, setSuspendTarget] = useState<Hackathon | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Hackathon | null>(null);
  const [reason, setReason] = useState("");
  const [deleteReason, setDeleteReason] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: list, isLoading } = useLiveQuery<Hackathon>(["admin", "all-hackathons"], () =>
    query(collection(clientDb(), COLLECTIONS.HACKATHONS), orderBy("updatedAt", "desc"), limit(100))
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (list ?? []).filter((h) => {
      // Hide empty auto-created "Untitled draft" shells from Super Admin view
      if (h.status === "draft" && !(h.name || "").trim()) return false;
      if (statusFilter !== "all" && h.status !== statusFilter) return false;
      if (q && !`${h.name} ${h.slug} ${h.organizerName}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [list, search, statusFilter]);

  async function toggleFeature(h: Hackathon) {
    try {
      await api(`/api/admin/hackathons/${h.id}/feature`, { method: "POST", body: { isFeatured: !h.isFeatured } });
      toast.success(h.isFeatured ? "Removed from featured" : "Marked featured");
    } catch (e) {
      toast.error("Failed", e instanceof Error ? e.message : undefined);
    }
  }

  async function handleSuspend() {
    if (!suspendTarget || !reason.trim()) return;
    setBusy(true);
    try {
      await api(`/api/admin/hackathons/${suspendTarget.id}/suspend`, { method: "POST", body: { reason } });
      toast.success("Hackathon suspended");
      setSuspendTarget(null);
      setReason("");
    } catch (e) {
      toast.error("Failed", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  async function handleUnsuspend(h: Hackathon) {
    try {
      await api(`/api/admin/hackathons/${h.id}/unsuspend`, { method: "POST", body: {} });
      toast.success("Hackathon restored");
    } catch (e) {
      toast.error("Failed", e instanceof Error ? e.message : undefined);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await api(`/api/admin/hackathons/${deleteTarget.id}/delete`, {
        method: "POST",
        body: { reason: deleteReason.trim() || undefined },
      });
      toast.success("Hackathon permanently deleted");
      setDeleteTarget(null);
      setDeleteReason("");
    } catch (e) {
      toast.error("Delete failed", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="All Hackathons" description="Manage every hackathon across drafts, pending reviews, live events, and suspensions." />

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1">
          <Input placeholder="Search by name, slug, or organizer..." leftAdornment={<Search size={15} />} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="input sm:w-52">
          <option value="all">All statuses</option>
          <option value="pending_review">Pending review</option>
          <option value="registration_open">Registration open</option>
          <option value="ongoing">Live now</option>
          <option value="draft">Draft</option>
          <option value="rejected">Rejected</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>

      {isLoading ? (
        <ListSkeleton rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Trophy size={22} />} title="No matching hackathons" />
      ) : (
        <DataList
          items={filtered}
          keyExtractor={(h) => h.id}
          columns={[
            {
              key: "name",
              header: "Hackathon",
              cell: (h) => (
                <Link href={`/admin/reviews/${h.id}`} className="font-semibold text-slate-900 hover:text-[#1565D8]">
                  {h.name || "Untitled draft"}
                </Link>
              ),
            },
            { key: "org", header: "Organizer", cell: (h) => <span className="text-xs text-slate-600">{h.organizerName}</span> },
            { key: "status", header: "Status", cell: (h) => <StatusBadge status={h.status} /> },
            { key: "regs", header: "Registrations", cell: (h) => <span className="tabular-nums">{h.registrationCount ?? 0}</span> },
            {
              key: "actions",
              header: "Actions",
              cell: (h) => (
                <div className="flex flex-wrap items-center gap-1.5">
                  {isSuperAdmin && (
                    <>
                      <Button variant="secondary" size="sm" href={`/organizer/create?id=${h.id}`} leftIcon={<Edit3 size={12} />} className="!rounded-full">
                        Edit
                      </Button>
                      <Button variant="secondary" size="sm" href={`/organizer/participants?hackathonId=${h.id}`} leftIcon={<Users size={12} />} className="!rounded-full">
                        People
                      </Button>
                      <Button variant="secondary" size="sm" href={`/organizer/submissions?hackathonId=${h.id}`} leftIcon={<FileCode2 size={12} />} className="!rounded-full">
                        Subs
                      </Button>
                      <Button variant="secondary" size="sm" href={`/organizer/judging?hackathonId=${h.id}`} leftIcon={<Gavel size={12} />} className="!rounded-full">
                        Judging
                      </Button>
                      <Button variant="secondary" size="sm" href={`/organizer/payments?hackathonId=${h.id}`} leftIcon={<Wallet size={12} />} className="!rounded-full">
                        Payouts
                      </Button>
                    </>
                  )}
                  <Button variant={h.isFeatured ? "primary" : "secondary"} size="sm" onClick={() => toggleFeature(h)} className="!rounded-full" title="Toggle Featured">
                    <Star size={13} />
                  </Button>
                  {h.status === "suspended" ? (
                    <Button variant="secondary" size="sm" onClick={() => handleUnsuspend(h)} leftIcon={<RotateCcw size={13} />} className="!rounded-full">
                      Restore
                    </Button>
                  ) : (
                    <Button variant="ghost" size="sm" onClick={() => setSuspendTarget(h)} leftIcon={<Ban size={13} className="text-amber-600" />} className="!rounded-full">
                      Suspend
                    </Button>
                  )}
                  {isSuperAdmin && (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => {
                        setDeleteReason("");
                        setDeleteTarget(h);
                      }}
                      leftIcon={<Trash2 size={13} />}
                      className="!rounded-full"
                    >
                      Delete
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      <ConfirmDialog
        open={!!suspendTarget}
        onClose={() => setSuspendTarget(null)}
        onConfirm={handleSuspend}
        loading={busy}
        danger
        title={`Suspend "${suspendTarget?.name}"?`}
        message="This removes it from public listings immediately."
        confirmLabel="Suspend"
      >
        <Input label="Reason" required value={reason} onChange={(e) => setReason(e.target.value)} />
      </ConfirmDialog>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => {
          setDeleteTarget(null);
          setDeleteReason("");
        }}
        onConfirm={handleDelete}
        loading={busy}
        danger
        title={`Permanently delete "${deleteTarget?.name || "Untitled hackathon"}"?`}
        message="This permanently removes the hackathon, its URL slug, registrations, teams, judging scores, and submissions. This cannot be undone."
        confirmLabel="Delete Permanently"
      >
        <Input
          label="Deletion reason (optional)"
          placeholder="e.g. Duplicate event or requested by organizer"
          value={deleteReason}
          onChange={(e) => setDeleteReason(e.target.value)}
        />
      </ConfirmDialog>
    </div>
  );
}

