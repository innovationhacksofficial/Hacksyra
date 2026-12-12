"use client";

import { useMemo, useState } from "react";
import { collection, limit, orderBy, query } from "firebase/firestore";
import {
  CheckCircle2,
  CreditCard,
  Edit3,
  Landmark,
  Phone,
  RotateCcw,
  Send,
  Users,
  Wallet,
} from "lucide-react";
import { clientDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useLiveQuery } from "@/lib/data/live";
import { api } from "@/lib/api-client";
import { formatMoney } from "@/lib/domain/money";
import { formatInZone, toDate, toMillis } from "@/lib/domain/dates";
import {
  Button,
  ConfirmDialog,
  DataList,
  EmptyState,
  Input,
  ListSkeleton,
  PageHeader,
  StatCard,
  StatusBadge,
  Tabs,
  useToast,
} from "@/components/ui";
import type { Hackathon, Organization, User } from "@/types";
import type { OrderDoc, PaymentDoc } from "@/types/commerce";

type PayoutDoc = {
  id: string;
  organizerId?: string;
  settledInPaise?: number;
  lastSettlementRef?: string;
};

type HackathonSettlementRow = {
  hackathon: Hackathon;
  organizer?: User;
  organization?: Organization;
  paidCount: number;
  grossCollectedPaise: number;
  gstPaise: number;
  platformFeePaise: number;
  netPayablePaise: number;
  settledPaise: number;
  pendingPaise: number;
  readyToTransfer: boolean;
};

export default function AdminPaymentsPage() {
  const toast = useToast();
  const [tab, setTab] = useState("settlements");
  const [search, setSearch] = useState("");

  const { data: payments, isLoading } = useLiveQuery<PaymentDoc>(["admin", "payments"], () =>
    query(collection(clientDb(), COLLECTIONS.PAYMENTS), orderBy("createdAt", "desc"), limit(200))
  );
  const { data: orders } = useLiveQuery<OrderDoc>(["admin", "reg-orders"], () =>
    query(collection(clientDb(), COLLECTIONS.ORDERS), orderBy("createdAt", "desc"), limit(400))
  );
  const { data: hackathons } = useLiveQuery<Hackathon>(["admin", "payout-hackathons"], () =>
    query(collection(clientDb(), COLLECTIONS.HACKATHONS), orderBy("updatedAt", "desc"), limit(200))
  );
  const { data: organizations } = useLiveQuery<Organization>(["admin", "payout-orgs"], () =>
    query(collection(clientDb(), COLLECTIONS.ORGANIZATIONS), limit(200))
  );
  const { data: users } = useLiveQuery<User>(["admin", "payout-users"], () =>
    query(collection(clientDb(), COLLECTIONS.USERS), limit(300))
  );
  const { data: payouts } = useLiveQuery<PayoutDoc>(["admin", "payout-ledgers"], () =>
    query(collection(clientDb(), COLLECTIONS.PAYOUTS), limit(200))
  );

  const [refundTarget, setRefundTarget] = useState<PaymentDoc | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const [settleTarget, setSettleTarget] = useState<HackathonSettlementRow | null>(null);
  const [settleAmountRupees, setSettleAmountRupees] = useState("");
  const [settleRef, setSettleRef] = useState("");
  const [settleNote, setSettleNote] = useState("");
  const [settling, setSettling] = useState(false);

  const captured = (payments ?? []).filter((p) => p.status === "captured");
  const paidRegOrders = useMemo(
    () => (orders ?? []).filter((o) => o.kind === "registration" && o.status === "paid"),
    [orders]
  );

  const settlements = useMemo(() => {
    const userMap = new Map<string, User>();
    for (const u of users ?? []) userMap.set(u.id || u.uid, u);

    const orgByOwner = new Map<string, Organization>();
    for (const o of organizations ?? []) orgByOwner.set(o.ownerId, o);

    const ledgerByOrg = new Map<string, PayoutDoc>();
    for (const p of payouts ?? []) ledgerByOrg.set(p.organizerId || p.id, p);

    const ordersByHack = new Map<string, OrderDoc[]>();
    for (const o of paidRegOrders) {
      const list = ordersByHack.get(o.hackathonId) ?? [];
      list.push(o);
      ordersByHack.set(o.hackathonId, list);
    }

    const now = Date.now();
    const rows: HackathonSettlementRow[] = [];

    for (const h of hackathons ?? []) {
      const hOrders = ordersByHack.get(h.id) ?? [];
      if (hOrders.length === 0 && h.isFree) continue;

      let grossCollectedPaise = 0;
      let gstPaise = 0;
      let platformFeePaise = 0;
      let netPayablePaise = 0;

      for (const o of hOrders) {
        const gross = Number(o.baseInrPaise ?? o.total ?? 0);
        const gst = Number(o.gstAmount ?? 0);
        const ticketBase = Math.max(0, gross - gst);
        const fee =
          typeof o.platformFeeAmount === "number" ? o.platformFeeAmount : Math.round(ticketBase * 0.02);
        const net =
          typeof o.organizerNetAmount === "number" ? o.organizerNetAmount : Math.max(0, ticketBase - fee);

        grossCollectedPaise += gross;
        gstPaise += gst;
        platformFeePaise += fee;
        netPayablePaise += net;
      }

      const settledOnHack = Number((h as unknown as { payoutSettledInPaise?: number }).payoutSettledInPaise ?? 0);
      const pendingPaise = Math.max(0, netPayablePaise - settledOnHack);
      const regCloseMs = toMillis(h.registrationCloseDate);
      const endMs = toMillis(h.endDate);
      const readyToTransfer =
        netPayablePaise > 0 &&
        pendingPaise > 0 &&
        ((regCloseMs != null && now >= regCloseMs) || (endMs != null && now >= endMs));

      const org = orgByOwner.get(h.organizerId);
      const ledger = ledgerByOrg.get(h.organizerId);
      void ledger;

      rows.push({
        hackathon: h,
        organizer: userMap.get(h.organizerId),
        organization: org,
        paidCount: hOrders.length,
        grossCollectedPaise,
        gstPaise,
        platformFeePaise,
        netPayablePaise,
        settledPaise: settledOnHack,
        pendingPaise,
        readyToTransfer,
      });
    }

    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (!q) return true;
        return `${r.hackathon.name} ${r.hackathon.organizerName} ${r.organizer?.email ?? ""} ${r.organization?.payoutDetails?.bankName ?? ""}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => Number(b.readyToTransfer) - Number(a.readyToTransfer) || b.pendingPaise - a.pendingPaise);
  }, [hackathons, paidRegOrders, organizations, users, payouts, search]);

  const totalGrossPaise = settlements.reduce((s, r) => s + r.grossCollectedPaise, 0);
  const totalPlatformFeePaise = settlements.reduce((s, r) => s + r.platformFeePaise, 0);
  const totalGstPaise = settlements.reduce((s, r) => s + r.gstPaise, 0);
  const totalNetPayablePaise = settlements.reduce((s, r) => s + r.netPayablePaise, 0);

  async function doRefund() {
    if (!refundTarget || !reason.trim()) return;
    setBusy(true);
    try {
      await api("/api/payments/refund", { method: "POST", body: { paymentId: refundTarget.id, reason } });
      toast.success("Refund initiated");
      setRefundTarget(null);
      setReason("");
    } catch (e) {
      toast.error("Refund failed", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  async function doSettle() {
    if (!settleTarget || !settleRef.trim()) return;
    const amountPaise = Math.round(Number(settleAmountRupees) * 100);
    if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
      toast.error("Enter a valid transfer amount (in ₹)");
      return;
    }
    setSettling(true);
    try {
      await api("/api/admin/payouts/settle", {
        method: "POST",
        body: {
          organizerId: settleTarget.hackathon.organizerId,
          hackathonId: settleTarget.hackathon.id,
          hackathonName: settleTarget.hackathon.name,
          amountPaise,
          referenceNumber: settleRef.trim(),
          note: settleNote.trim() || undefined,
        },
      });
      toast.success("Settlement recorded & organizer notified!");
      setSettleTarget(null);
      setSettleAmountRupees("");
      setSettleRef("");
      setSettleNote("");
    } catch (e) {
      toast.error("Settlement failed", e instanceof Error ? e.message : undefined);
    } finally {
      setSettling(false);
    }
  }

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Super Admin Payments & Organizer Payouts"
        description="Inspect every paid hackathon, organizer bank account details, 2% platform fee, ₹3 GST, and settle 98% ticket payouts after event end."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Ticket Volume (Incl. GST)"
          value={formatMoney(totalGrossPaise)}
          hint={`${paidRegOrders.length} paid registration(s)`}
          tone="blue"
        />
        <StatCard
          label="Net Payable to Organizers"
          value={formatMoney(totalNetPayablePaise)}
          hint="98% of ticket fee · Ready after event/reg ends"
          tone="green"
        />
        <StatCard
          label="2% Platform Fee"
          value={formatMoney(totalPlatformFeePaise)}
          hint="Innovation Hacks share"
          tone="violet"
        />
        <StatCard
          label="GST Collected (₹3 / Ticket)"
          value={formatMoney(totalGstPaise)}
          hint={`${captured.length} captured Razorpay txns`}
          tone="amber"
        />
      </div>

      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: "settlements", label: "Organizer Payouts & Hackathon Settlements", badge: settlements.length },
          { id: "transactions", label: "Razorpay Transactions & Refunds", badge: payments?.length ?? 0 },
        ]}
      />

      {tab === "settlements" ? (
        <div className="space-y-4">
          <Input
            placeholder="Search by hackathon, organizer name, email, or bank..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-md"
          />

          {settlements.length === 0 ? (
            <EmptyState icon={<Wallet size={22} />} title="No paid hackathons or ticket settlements yet" />
          ) : (
            <div className="space-y-4">
              {settlements.map((row) => {
                const { hackathon: h, organizer, organization } = row;
                const p = organization?.payoutDetails;
                return (
                  <div key={h.id} className="card p-5 sm:p-6 space-y-4 border-[#DCE9FF]">
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-display font-extrabold text-lg text-slate-900">{h.name}</h3>
                          <StatusBadge status={h.status} />
                          {row.readyToTransfer && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-300">
                              <CheckCircle2 size={12} /> Ready to Share Money
                            </span>
                          )}
                          {row.pendingPaise === 0 && row.settledPaise > 0 && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-blue-50 text-[#1565D8] border border-[#B3D1FF]">
                              Fully Settled
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600">
                          Organizer: <strong>{organizer?.displayName || h.organizerName}</strong> ·{" "}
                          <span>{organizer?.email || h.contactEmail || "—"}</span> ·{" "}
                          {row.paidCount} paid ticket(s)
                        </p>
                        {(h.registrationCloseDate || h.endDate) && (
                          <p className="text-[11px] text-slate-500">
                            Reg Closes: {formatInZone(toDate(h.registrationCloseDate), h.eventTimezone)} · Ends:{" "}
                            {formatInZone(toDate(h.endDate), h.eventTimezone)}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2 shrink-0">
                        {row.pendingPaise > 0 && (
                          <Button
                            size="sm"
                            leftIcon={<Send size={14} />}
                            onClick={() => {
                              setSettleTarget(row);
                              setSettleAmountRupees((row.pendingPaise / 100).toFixed(2));
                            }}
                            className="!rounded-full !bg-gradient-to-r !from-emerald-600 !to-teal-600 !text-white !font-bold !border-0 !shadow-[0_8px_18px_-5px_rgba(5,150,105,0.45)] hover:!shadow-md"
                          >
                            Transfer / Mark Settled ({formatMoney(row.pendingPaise)})
                          </Button>
                        )}
                        <Button
                          variant="secondary"
                          size="sm"
                          href={`/organizer/payments?hackathonId=${h.id}`}
                          leftIcon={<Wallet size={14} />}
                          className="!rounded-full !border-[#DCE9FF] !bg-[#F8FBFF] !text-[#1565D8] !font-bold"
                        >
                          Orders
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          href={`/organizer/participants?hackathonId=${h.id}`}
                          leftIcon={<Users size={14} />}
                          className="!rounded-full"
                        >
                          Participants
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          href={`/organizer/create?id=${h.id}`}
                          leftIcon={<Edit3 size={14} />}
                          className="!rounded-full"
                        >
                          Edit Event
                        </Button>
                      </div>
                    </div>

                    {/* Bank Payout Account + Fee Split */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-slate-100">
                      <div className="lg:col-span-6 p-3.5 rounded-2xl bg-[#F8FBFF] border border-[#DCE9FF] space-y-1 text-xs">
                        <p className="font-bold uppercase tracking-wider text-[#1565D8] flex items-center gap-1.5">
                          <Landmark size={13} /> Organizer Bank Account Details
                        </p>
                        {p?.accountNumber || p?.upiId ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 text-slate-700">
                            <p>
                              Holder: <strong className="text-slate-900">{p?.accountHolderName || "—"}</strong>
                            </p>
                            <p>
                              Bank: <strong className="text-slate-900">{p?.bankName || "—"}</strong>
                            </p>
                            <p className="font-mono">
                              A/C: <strong className="text-slate-900">{p?.accountNumber || "—"}</strong>
                            </p>
                            {p?.ifscCode && (
                              <p className="font-mono">
                                IFSC: <strong className="text-slate-900">{p.ifscCode}</strong>
                              </p>
                            )}
                            {p?.phone && (
                              <p className="flex items-center gap-1">
                                <Phone size={11} className="text-[#1565D8]" />{" "}
                                <strong className="text-slate-900">{p.phone}</strong>
                              </p>
                            )}
                            {(p?.email || organization?.contactEmail) && (
                              <p className="sm:col-span-2 truncate">
                                Email: <strong className="text-slate-900">{p?.email || organization?.contactEmail}</strong>
                              </p>
                            )}
                            {p?.upiId && (
                              <p>
                                UPI: <strong className="text-slate-900">{p.upiId}</strong>
                              </p>
                            )}
                          </div>
                        ) : (
                          <p className="text-amber-700 font-semibold pt-1">
                            No bank payout details added by organizer yet.
                          </p>
                        )}
                      </div>

                      <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                          <span className="text-slate-500 block">Gross + GST</span>
                          <strong className="text-sm text-slate-900 tabular-nums">{formatMoney(row.grossCollectedPaise)}</strong>
                        </div>
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                          <span className="text-slate-500 block">GST + 2% Fee</span>
                          <strong className="text-sm text-[#1565D8] tabular-nums">
                            {formatMoney(row.gstPaise + row.platformFeePaise)}
                          </strong>
                        </div>
                        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                          <span className="text-emerald-700 block">98% Organizer Net</span>
                          <strong className="text-sm text-emerald-800 tabular-nums">{formatMoney(row.netPayablePaise)}</strong>
                        </div>
                        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                          <span className="text-amber-800 block">Pending Transfer</span>
                          <strong className="text-sm text-amber-900 tabular-nums">{formatMoney(row.pendingPaise)}</strong>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : isLoading ? (
        <ListSkeleton rows={5} />
      ) : !payments || payments.length === 0 ? (
        <EmptyState icon={<CreditCard size={22} />} title="No payment records yet" />
      ) : (
        <DataList
          items={payments}
          keyExtractor={(p) => p.id}
          columns={[
            {
              key: "id",
              header: "Payment",
              cell: (p) => (
                <div>
                  <p className="font-mono text-xs font-bold text-slate-900">{p.providerPaymentId || p.providerOrderId}</p>
                  <p className="text-xs text-slate-500 capitalize">
                    {p.kind.replace("_", " ")} · {p.provider}
                  </p>
                </div>
              ),
            },
            { key: "amount", header: "Amount", cell: (p) => <span className="font-bold tabular-nums">{formatMoney(p.amount, p.currency)}</span> },
            { key: "status", header: "Status", cell: (p) => <StatusBadge status={p.status} /> },
            { key: "date", header: "Created", cell: (p) => <span className="text-xs text-slate-500">{formatInZone(toDate(p.createdAt))}</span> },
            {
              key: "act",
              header: "Actions",
              cell: (p) =>
                p.status === "captured" ? (
                  <Button variant="secondary" size="sm" onClick={() => setRefundTarget(p)} leftIcon={<RotateCcw size={13} />}>
                    Refund
                  </Button>
                ) : (
                  <span className="text-xs text-slate-400">—</span>
                ),
            },
          ]}
        />
      )}

      <ConfirmDialog
        open={!!settleTarget}
        onClose={() => setSettleTarget(null)}
        onConfirm={doSettle}
        loading={settling}
        title={`Record Payout Transfer for "${settleTarget?.hackathon.name}"`}
        message={`Organizer: ${settleTarget?.organizer?.displayName || settleTarget?.hackathon.organizerName} (${settleTarget?.organization?.payoutDetails?.bankName || "Bank"} · A/C ${settleTarget?.organization?.payoutDetails?.accountNumber || "—"})`}
        confirmLabel="Confirm & Notify Organizer"
      >
        <div className="space-y-3">
          <Input
            label="Transfer Amount (INR ₹)"
            type="number"
            min={1}
            required
            value={settleAmountRupees}
            onChange={(e) => setSettleAmountRupees(e.target.value)}
          />
          <Input
            label="Bank UTR / Razorpay Payout Reference *"
            required
            placeholder="e.g. UTR32918471928"
            value={settleRef}
            onChange={(e) => setSettleRef(e.target.value)}
          />
          <Input
            label="Note (optional)"
            placeholder="98% net settlement after 2% platform fee"
            value={settleNote}
            onChange={(e) => setSettleNote(e.target.value)}
          />
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={!!refundTarget}
        onClose={() => setRefundTarget(null)}
        onConfirm={doRefund}
        loading={busy}
        danger
        title={`Refund ${refundTarget ? formatMoney(refundTarget.amount) : ""}?`}
        confirmLabel="Issue Refund"
      >
        <Input label="Reason" required value={reason} onChange={(e) => setReason(e.target.value)} />
      </ConfirmDialog>
    </div>
  );
}
