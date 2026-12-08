"use client";

import { useMemo, useState } from "react";
import { collection, limit, orderBy, query } from "firebase/firestore";
import { Users, Search, ShieldAlert, Ban, GraduationCap, ShieldCheck, Trophy } from "lucide-react";
import { clientDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/components/providers/AuthProvider";
import { useLiveQuery } from "@/lib/data/live";
import { api } from "@/lib/api-client";
import { isAdminRole } from "@/lib/auth/roles";
import { canGrantRole } from "@/lib/domain/admin-logic";
import { Avatar, Button, ConfirmDialog, DataList, EmptyState, Input, ListSkeleton, PageHeader, Select, StatusBadge, useToast } from "@/components/ui";
import type { AdminUserDoc } from "@/types/admin";
import type { UserRole } from "@/types";

const ALL_ROLES: UserRole[] = ["participant", "organizer", "judge", "mentor", "moderator", "admin", "super_admin"];
type AccountFilter = "all" | "student" | "user" | "organizer" | "admin";

export default function AdminUsersPage() {
  const { role: actorRole } = useAuth();
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<AccountFilter>("all");
  const [banTarget, setBanTarget] = useState<AdminUserDoc | null>(null);
  const [banReason, setBanReason] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: users, isLoading } = useLiveQuery<AdminUserDoc>(["admin", "users"], () =>
    query(collection(clientDb(), COLLECTIONS.USERS), orderBy("createdAt", "desc"), limit(150))
  );

  const counts = useMemo(() => {
    const list = users ?? [];
    const isAdminAcc = (u: AdminUserDoc) => (u.roles ?? []).some((r) => isAdminRole(r));
    return {
      all: list.length,
      student: list.filter((u) => !isAdminAcc(u) && u.userType === "student").length,
      user: list.filter((u) => !isAdminAcc(u) && (u.userType ?? "user") === "user" && !(u.roles ?? []).includes("organizer")).length,
      organizer: list.filter((u) => !isAdminAcc(u) && (u.userType === "organizer" || (u.roles ?? []).includes("organizer"))).length,
      admin: list.filter((u) => isAdminAcc(u)).length,
    };
  }, [users]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (users ?? []).filter((u) => {
      const topRole = (u.roles?.[u.roles.length - 1] ?? "participant") as UserRole;
      const adminAcc = (u.roles ?? []).some((r) => isAdminRole(r)) || isAdminRole(topRole);
      if (filter === "admin" && !adminAcc) return false;
      if (filter === "student" && (adminAcc || u.userType !== "student")) return false;
      if (filter === "organizer" && (adminAcc || (u.userType !== "organizer" && !(u.roles ?? []).includes("organizer")))) return false;
      if (filter === "user" && (adminAcc || (u.userType ?? "user") !== "user" || (u.roles ?? []).includes("organizer"))) return false;
      if (!q) return true;
      return `${u.displayName ?? ""} ${u.email ?? ""} ${u.username ?? ""} ${u.college ?? ""} ${u.degree ?? ""}`.toLowerCase().includes(q);
    });
  }, [users, search, filter]);

  async function changeRole(uid: string, nextRole: UserRole) {
    try {
      await api(`/api/admin/users/${uid}/role`, { method: "POST", body: { role: nextRole } });
      toast.success("Role updated", `Granted "${nextRole}" (takes effect on user's next login).`);
    } catch (e) {
      toast.error("Couldn't change role", e instanceof Error ? e.message : undefined);
    }
  }

  async function toggleBan() {
    if (!banTarget) return;
    setBusy(true);
    try {
      const next = !banTarget.isBanned;
      await api(`/api/admin/users/${banTarget.id}/ban`, { method: "POST", body: { banned: next, reason: banReason || undefined } });
      toast.success(next ? "User banned" : "User unbanned");
      setBanTarget(null);
      setBanReason("");
    } catch (e) {
      toast.error("Failed", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Users & Students Management" description="Filter users and students, assign roles (claims), or suspend abusive accounts." />

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: "all", label: `All (${counts.all})`, icon: Users },
            { id: "student", label: `Students (${counts.student})`, icon: GraduationCap },
            { id: "user", label: `Users (${counts.user})`, icon: Users },
            { id: "organizer", label: `Organizers (${counts.organizer})`, icon: Trophy },
            { id: "admin", label: `Admins (${counts.admin})`, icon: ShieldCheck },
          ] as const
        ).map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition-all ${
                active
                  ? "bg-[#1565D8] text-white border-[#1565D8] shadow-xs"
                  : "bg-white text-slate-700 border-slate-200 hover:border-[#1565D8]/50"
              }`}
            >
              <tab.icon size={14} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <Input placeholder="Search by email, username, name, college, or degree..." leftAdornment={<Search size={15} />} value={search} onChange={(e) => setSearch(e.target.value)} />

      {isLoading ? (
        <ListSkeleton rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Users size={22} />} title="No matching users or students" />
      ) : (
        <DataList
          items={filtered}
          keyExtractor={(u) => u.id}
          columns={[
            {
              key: "user",
              header: "User / Student",
              cell: (u) => {
                const adminAcc = (u.roles ?? []).some((r) => isAdminRole(r));
                return (
                  <div className="flex items-center gap-3">
                    <Avatar name={u.displayName || u.email} src={u.photoURL} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="font-semibold text-slate-900 truncate">{u.displayName || "Builder"}</p>
                        <span className={adminAcc ? "badge-violet text-[10px]" : u.userType === "student" ? "badge-blue text-[10px]" : "badge-gray text-[10px]"}>
                          {adminAcc ? "Admin" : u.userType === "student" ? "Student" : u.userType === "organizer" ? "Organizer" : "User"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 truncate">
                        @{u.username} · {u.email}
                        {u.college ? ` · ${u.college}` : ""}
                      </p>
                    </div>
                  </div>
                );
              },
            },
            {
              key: "roles",
              header: "Role",
              cell: (u) => {
                const topRole = (u.roles?.[u.roles.length - 1] ?? "participant") as UserRole;
                return (
                  <Select
                    aria-label={`Role for ${u.email}`}
                    value={topRole}
                    onChange={(e) => changeRole(u.id, e.target.value as UserRole)}
                    className="!min-h-[36px] text-xs w-36"
                  >
                    {ALL_ROLES.map((r) => (
                      <option key={r} value={r} disabled={!canGrantRole(actorRole, r)}>
                        {r}
                      </option>
                    ))}
                  </Select>
                );
              },
            },
            {
              key: "status",
              header: "Account",
              cell: (u) => (u.isBanned ? <StatusBadge status="suspended" label="Banned" /> : <StatusBadge status="active" label="Active" />),
            },
            {
              key: "ban",
              header: "Actions",
              cell: (u) => (
                <Button
                  variant={u.isBanned ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setBanTarget(u)}
                  leftIcon={u.isBanned ? <ShieldAlert size={13} /> : <Ban size={13} className="text-red-600" />}
                >
                  {u.isBanned ? "Unban" : "Ban"}
                </Button>
              ),
            },
          ]}
        />
      )}

      <ConfirmDialog
        open={!!banTarget}
        onClose={() => setBanTarget(null)}
        onConfirm={toggleBan}
        loading={busy}
        danger={!banTarget?.isBanned}
        title={banTarget?.isBanned ? `Unban ${banTarget.email}?` : `Ban ${banTarget?.email}?`}
        confirmLabel={banTarget?.isBanned ? "Unban" : "Ban Account"}
      >
        {!banTarget?.isBanned && <Input label="Ban Reason" value={banReason} onChange={(e) => setBanReason(e.target.value)} />}
      </ConfirmDialog>
    </div>
  );
}

