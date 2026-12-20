"use client";

import { useMemo, useState } from "react";
import { collection, orderBy, query } from "firebase/firestore";
import { Building2, CheckCircle2, Eye, Landmark, QrCode, XCircle } from "lucide-react";
import { clientDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useLiveQuery } from "@/lib/data/live";
import { safeExternalHref } from "@/lib/security";
import { api } from "@/lib/api-client";
import { QrDisplay } from "@/components/payments/QrDisplay";
import { Button, ConfirmDialog, DataList, EmptyState, Input, ListSkeleton, Modal, PageHeader, StatusBadge, useToast } from "@/components/ui";
import type { Organization } from "@/types";

export default function AdminOrganizationsPage() {
  const toast = useToast();
  const { data: rawOrgs, isLoading } = useLiveQuery<Organization>(["admin", "orgs"], () =>
    query(collection(clientDb(), COLLECTIONS.ORGANIZATIONS), orderBy("updatedAt", "desc"))
  );

  // Show pending requests first so admins immediately see organizers awaiting approval
  const orgs = useMemo(() => {
    if (!rawOrgs) return undefined;
    const rank = (s: string) => (s === "pending" ? 0 : s === "more_info_required" ? 1 : s === "verified" ? 2 : 3);
    return [...rawOrgs].sort((a, b) => rank(a.verificationStatus) - rank(b.verificationStatus));
  }, [rawOrgs]);

  const [inspectOrg, setInspectOrg] = useState<Organization | null>(null);
  const [target, setTarget] = useState<{ org: Organization; status: "verified" | "rejected" | "more_info_required" | "suspended" } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function decide() {
    if (!target) return;
    setBusy(true);
    try {
      await api(`/api/admin/organizations/${target.org.id}/verify`, {
        method: "POST",
        body: { status: target.status, note: note || undefined },
      });
      toast.success(
        target.status === "verified" ? "Organizer approved & unlocked!" : "Organization status updated",
        target.status === "verified" ? `${target.org.name} can now create hackathons anytime.` : undefined
      );
      setTarget(null);
      setInspectOrg(null);
      setNote("");
    } catch (e) {
      toast.error("Failed", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Organizer Verification Requests"
        description="Inspect one-time organizer & bank/UPI payout details. Once verified, organizers can create hackathons without re-verifying."
      />

      {isLoading ? (
        <ListSkeleton rows={4} />
      ) : !orgs || orgs.length === 0 ? (
        <EmptyState icon={<Building2 size={22} />} title="No organizer requests yet" description="When organizers submit verification requests, they appear here in real time." />
      ) : (
        <DataList
          items={orgs}
          keyExtractor={(o) => o.id}
          columns={[
            {
              key: "name",
              header: "Organization",
              cell: (o) => (
                <div>
                  <p className="font-semibold text-slate-900">{o.name}</p>
                  <p className="text-xs text-slate-500 capitalize">
                    {o.type} · {o.country} · {o.contactEmail}
                  </p>
                  {o.payoutDetails?.upiId || o.payoutDetails?.bankName ? (
                    <p className="text-[11px] text-[#1565D8] mt-0.5 font-medium">
                      Payout: {o.payoutDetails.upiId || `${o.payoutDetails.bankName} (${o.payoutDetails.ifscCode || "IFSC"})`}
                    </p>
                  ) : null}
                </div>
              ),
            },
            { key: "status", header: "Status", cell: (o) => <StatusBadge status={o.verificationStatus} /> },
            {
              key: "actions",
              header: "Actions",
              cell: (o) => (
                <div className="flex flex-wrap gap-1.5">
                  <Button variant="secondary" size="sm" onClick={() => setInspectOrg(o)} leftIcon={<Eye size={13} />}>
                    Details
                  </Button>
                  {o.verificationStatus !== "verified" && (
                    <Button size="sm" onClick={() => setTarget({ org: o, status: "verified" })} leftIcon={<CheckCircle2 size={13} />}>
                      Approve
                    </Button>
                  )}
                  <Button variant="secondary" size="sm" onClick={() => setTarget({ org: o, status: "more_info_required" })}>
                    Ask Info
                  </Button>
                  <Button variant="danger" size="sm" onClick={() => setTarget({ org: o, status: "rejected" })} leftIcon={<XCircle size={13} />}>
                    Reject
                  </Button>
                </div>
              ),
            },
          ]}
        />
      )}

      {/* Full Organizer & Payout Inspection Modal */}
      <Modal open={!!inspectOrg} onClose={() => setInspectOrg(null)} title={inspectOrg?.name} maxWidth="max-w-xl">
        {inspectOrg && (
          <div className="space-y-5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs uppercase font-bold text-slate-500 capitalize">
                {inspectOrg.type} · {inspectOrg.country}
              </span>
              <StatusBadge status={inspectOrg.verificationStatus} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
              <div>
                <span className="text-slate-400 font-bold uppercase block">Contact Email</span>
                <span className="font-semibold text-slate-900">{inspectOrg.contactEmail}</span>
              </div>
              <div>
                <span className="text-slate-400 font-bold uppercase block">Phone / WhatsApp</span>
                <span className="font-semibold text-slate-900">{inspectOrg.payoutDetails?.phone || "Not provided"}</span>
              </div>
              {inspectOrg.website && safeExternalHref(inspectOrg.website) && (
                <div className="sm:col-span-2">
                  <span className="text-slate-400 font-bold uppercase block">Website</span>
                  <a href={safeExternalHref(inspectOrg.website)} target="_blank" rel="noopener noreferrer" className="text-[#1565D8] hover:underline break-all">
                    {inspectOrg.website}
                  </a>
                </div>
              )}
              {inspectOrg.description && (
                <div className="sm:col-span-2">
                  <span className="text-slate-400 font-bold uppercase block">About</span>
                  <p className="text-slate-700 mt-0.5">{inspectOrg.description}</p>
                </div>
              )}
            </div>

            <div className="p-4 rounded-2xl bg-[#EEF4FF]/50 border border-[#DCE9FF] space-y-3 text-xs">
              <p className="font-display font-bold text-sm text-slate-900 flex items-center gap-1.5">
                <Landmark size={15} className="text-[#1565D8]" /> Bank, UPI &amp; Razorpay Payout Details
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <span className="text-slate-400 uppercase font-bold block">Account Holder</span>
                  <span className="font-semibold text-slate-900">{inspectOrg.payoutDetails?.accountHolderName || "—"}</span>
                </div>
                <div>
                  <span className="text-slate-400 uppercase font-bold block">Bank Name</span>
                  <span className="font-semibold text-slate-900">{inspectOrg.payoutDetails?.bankName || "—"}</span>
                </div>
                <div>
                  <span className="text-slate-400 uppercase font-bold block">Account Number</span>
                  <span className="font-mono font-semibold text-slate-900">{inspectOrg.payoutDetails?.accountNumber || "—"}</span>
                </div>
                <div>
                  <span className="text-slate-400 uppercase font-bold block">IFSC Code</span>
                  <span className="font-mono font-semibold text-slate-900">{inspectOrg.payoutDetails?.ifscCode || "—"}</span>
                </div>
                <div>
                  <span className="text-slate-400 uppercase font-bold block">Payout Email ID</span>
                  <span className="font-semibold text-slate-900">{inspectOrg.payoutDetails?.email || inspectOrg.contactEmail || "—"}</span>
                </div>
                <div>
                  <span className="text-slate-400 uppercase font-bold block">UPI ID</span>
                  <span className="font-mono font-semibold text-slate-900">{inspectOrg.payoutDetails?.upiId || "—"}</span>
                </div>
                <div>
                  <span className="text-slate-400 uppercase font-bold block">Razorpay Account ID</span>
                  <span className="font-mono font-semibold text-slate-900">{inspectOrg.payoutDetails?.razorpayAccountId || "—"}</span>
                </div>
              </div>

              {(inspectOrg.payoutDetails?.upiQrUrl || inspectOrg.payoutDetails?.upiId) && (
                <div className="pt-2 border-t border-[#DCE9FF] flex items-center gap-4">
                  <div className="shrink-0">
                    {inspectOrg.payoutDetails.upiQrUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={inspectOrg.payoutDetails.upiQrUrl} alt="Organizer QR" className="w-24 h-24 object-contain rounded-lg bg-white p-1 border" />
                    ) : (
                      <QrDisplay
                        value={`upi://pay?pa=${encodeURIComponent(inspectOrg.payoutDetails.upiId!)}&pn=${encodeURIComponent(inspectOrg.name)}&cu=INR`}
                        size={96}
                      />
                    )}
                  </div>
                  <div className="text-xs text-slate-600">
                    <p className="font-semibold text-slate-800 flex items-center gap-1">
                      <QrCode size={13} className="text-[#1565D8]" /> Verified Payout QR
                    </p>
                    <p className="mt-0.5">Saved permanently once approved for ticket revenue payouts.</p>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
              <Button variant="secondary" size="sm" onClick={() => setTarget({ org: inspectOrg, status: "more_info_required" })}>
                Ask More Info
              </Button>
              <Button variant="danger" size="sm" onClick={() => setTarget({ org: inspectOrg, status: "rejected" })}>
                Reject
              </Button>
              {inspectOrg.verificationStatus !== "verified" && (
                <Button size="sm" onClick={() => setTarget({ org: inspectOrg, status: "verified" })} leftIcon={<CheckCircle2 size={14} />}>
                  Approve &amp; Verify Organizer
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!target}
        onClose={() => setTarget(null)}
        onConfirm={decide}
        loading={busy}
        danger={target?.status === "rejected"}
        title={`Mark "${target?.org.name}" as ${target?.status.replace(/_/g, " ")}?`}
        confirmLabel="Confirm"
      >
        <Input label="Note to Organizer (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      </ConfirmDialog>
    </div>
  );
}
