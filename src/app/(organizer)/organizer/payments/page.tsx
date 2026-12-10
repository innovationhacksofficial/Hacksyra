"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { collection, doc, limit, query, where } from "firebase/firestore";
import { ArrowLeft, Calendar, ChevronRight, CreditCard, Download, Landmark, Receipt, RotateCcw, Search, Trophy, Wallet } from "lucide-react";
import { clientDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/components/providers/AuthProvider";
import { useLiveDoc, useLiveQuery } from "@/lib/data/live";
import { sortByTime, useMyHackathons } from "@/lib/data/hooks";
import { api } from "@/lib/api-client";
import { formatMoney } from "@/lib/domain/money";
import { formatInZone, toDate } from "@/lib/domain/dates";
import {
  Button,
  CardSkeleton,
  ConfirmDialog,
  DataList,
  EmptyState,
  ErrorState,
  Input,
  ListSkeleton,
  PageHeader,
  StatCard,
  StatusBadge,
  useToast,
} from "@/components/ui";
import type { Organization } from "@/types";
import type { OrderDoc } from "@/types/commerce";

type PayoutSummaryDoc = {
  grossRevenueInPaise?: number;
  ticketsSold?: number;
};

function OrganizerPaymentsInner() {
  const { firebaseUser, role } = useAuth();
  const isSuperAdmin = role === "super_admin";
  const params = useSearchParams();
  const toast = useToast();

  const [selectedEventId, setSelectedEventId] = useState<string | null>(() => params.get("hackathonId"));
  const [eventSearch, setEventSearch] = useState("");
  const [refundTarget, setRefundTarget] = useState<OrderDoc | null>(null);
  const [refundReason, setRefundReason] = useState("");
  const [refunding, setRefunding] = useState(false);

  const { data: myEvents, isLoading: eventsLoading, error: eventsError } = useMyHackathons(firebaseUser?.uid);

  const { data: rawOrders, isLoading: ordersLoading, error: ordersError } = useLiveQuery<OrderDoc>(
    ["orders", "organizer", firebaseUser?.uid ?? null, isSuperAdmin],
    firebaseUser?.uid
      ? () =>
          isSuperAdmin
            ? query(collection(clientDb(), COLLECTIONS.ORDERS), limit(300))
            : query(collection(clientDb(), COLLECTIONS.ORDERS), where("organizerId", "==", firebaseUser.uid))
      : null
  );

  const selectedOrganizerUid = useMemo(() => {
    const selected = myEvents?.find((e) => e.id === selectedEventId);
    return selected?.organizerId || firebaseUser?.uid || null;
  }, [myEvents, selectedEventId, firebaseUser?.uid]);

  const { data: myOrgs } = useLiveQuery<Organization>(
    ["payments-org", selectedOrganizerUid],
    selectedOrganizerUid
      ? () => query(collection(clientDb(), COLLECTIONS.ORGANIZATIONS), where("ownerId", "==", selectedOrganizerUid), limit(1))
      : null
  );
  const org = myOrgs?.[0];

  const { data: payoutSummary } = useLiveDoc<PayoutSummaryDoc>(
    ["payout-summary", selectedOrganizerUid],
    selectedOrganizerUid ? () => doc(clientDb(), COLLECTIONS.PAYOUTS, selectedOrganizerUid) : null
  );

  // Only participant ticket orders belong in Organizer Event Payments
  const participantOrders = useMemo(
    () => (sortByTime(rawOrders, (o) => o.paidAt ?? o.createdAt, "desc") ?? []).filter((o) => o.kind === "registration"),
    [rawOrders]
  );

  const ordersByEvent = useMemo(() => {
    const map = new Map<string, OrderDoc[]>();
    for (const o of participantOrders) {
      const list = map.get(o.hackathonId) ?? [];
      list.push(o);
      map.set(o.hackathonId, list);
    }
    return map;
  }, [participantOrders]);

  const eventsList = useMemo(() => myEvents ?? [], [myEvents]);
  const selectedEvent = useMemo(
    () => (selectedEventId ? eventsList.find((e) => e.id === selectedEventId) ?? null : null),
    [eventsList, selectedEventId]
  );

  const selectedEventOrders = useMemo(
    () => (selectedEvent ? ordersByEvent.get(selectedEvent.id) ?? [] : []),
    [ordersByEvent, selectedEvent]
  );

  const filteredEvents = useMemo(() => {
    const q = eventSearch.trim().toLowerCase();
    if (!q) return eventsList;
    return eventsList.filter((e) => `${e.name ?? ""} ${e.slug ?? ""}`.toLowerCase().includes(q));
  }, [eventsList, eventSearch]);

  const paidOrders = participantOrders.filter((o) => o.status === "paid");
  const grossParticipantRevenue = paidOrders.reduce((sum, o) => sum + (o.baseInrPaise ?? o.total), 0);
  const totalGstCollected = paidOrders.reduce((sum, o) => sum + (o.gstAmount ?? 0), 0);
  const totalPlatformFee = paidOrders.reduce((sum, o) => {
    if (typeof o.platformFeeAmount === "number") return sum + o.platformFeeAmount;
    const ticketBase = Math.max(0, (o.baseInrPaise ?? o.total) - (o.gstAmount ?? 0));
    return sum + Math.round(ticketBase * 0.02);
  }, 0);
  const organizerNetSettlement = paidOrders.reduce((sum, o) => {
    if (typeof o.organizerNetAmount === "number") return sum + o.organizerNetAmount;
    const ticketBase = Math.max(0, (o.baseInrPaise ?? o.total) - (o.gstAmount ?? 0));
    return sum + Math.max(0, ticketBase - Math.round(ticketBase * 0.02));
  }, 0);
  const totalPaidCount = paidOrders.length;

  function exportSelectedCsv() {
    if (!selectedEvent || !selectedEventOrders.length) return;
    const tz = selectedEvent.eventTimezone || "Asia/Kolkata";
    const rows = [
      ["Participant Name", "Participant Email", "Amount (INR)", "Date & Time", "Status", "Order Number"].join(","),
      ...selectedEventOrders.map((o) =>
        [
          JSON.stringify(o.userName ?? ""),
          o.userEmail ?? "",
          (o.total / 100).toFixed(2),
          JSON.stringify(formatInZone(toDate(o.paidAt ?? o.createdAt), tz)),
          o.status,
          o.orderNumber,
        ].join(",")
      ),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `hacksyra-${selectedEvent.slug || selectedEvent.id}-participant-payments.csv`;
    a.click();
  }

  async function handleRefund() {
    if (!refundTarget || !refundReason.trim()) return;
    setRefunding(true);
    try {
      const { getDocs, limit: qLimit, where: qWhere, query: qFn } = await import("firebase/firestore");
      const pSnap = await getDocs(
        qFn(collection(clientDb(), COLLECTIONS.PAYMENTS), qWhere("orderId", "==", refundTarget.id), qLimit(1))
      );
      if (pSnap.empty) throw new Error("Payment record not found.");
      await api("/api/payments/refund", {
        method: "POST",
        body: { paymentId: pSnap.docs[0].id, reason: refundReason.trim() },
      });
      toast.success("Refund initiated");
      setRefundTarget(null);
      setRefundReason("");
    } catch (e) {
      toast.error("Refund failed", e instanceof Error ? e.message : undefined);
    } finally {
      setRefunding(false);
    }
  }

  const error = eventsError ?? ordersError;

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        title={selectedEvent ? selectedEvent.name || "Event Payments" : "Event Payments"}
        description={
          selectedEvent
            ? "Participant ticket payments for this event with paid amount, date, and time."
            : "Select an event below to view all participant payments with amount, date, and time."
        }
        actions={
          selectedEvent ? (
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSelectedEventId(null)}
                leftIcon={<ArrowLeft size={14} />}
                className="!rounded-full !border-[#DCE9FF] !bg-white !font-bold hover:!border-[#1565D8] hover:!bg-[#EEF4FF] hover:!text-[#1565D8] hover:!-translate-y-0.5 !transition-all"
              >
                All Events
              </Button>
              {selectedEventOrders.length > 0 && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={exportSelectedCsv}
                  leftIcon={<Download size={14} />}
                  className="!rounded-full !bg-gradient-to-r !from-[#1565D8] !to-[#0284C7] !text-white !font-bold !border-0 !shadow-[0_8px_20px_-6px_rgba(21,101,216,0.5)] hover:!shadow-[0_12px_24px_-6px_rgba(21,101,216,0.62)] hover:!-translate-y-0.5 !transition-all"
                >
                  Export CSV
                </Button>
              )}
            </div>
          ) : undefined
        }
      />

      {!selectedEvent ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              label="Total Collected (Incl. GST)"
              value={formatMoney(grossParticipantRevenue)}
              icon={<Wallet size={18} />}
              tone="blue"
              hint={`${totalPaidCount} paid participant(s)`}
            />
            <StatCard
              label="Organizer Net Payout"
              value={formatMoney(organizerNetSettlement)}
              icon={<Landmark size={18} />}
              tone="green"
              hint={`After 2% platform fee (${formatMoney(totalPlatformFee)}) · Settled within 7 days`}
            />
            <StatCard
              label="GST Collected (₹3 / Ticket)"
              value={formatMoney(totalGstCollected)}
              icon={<Receipt size={18} />}
              tone="violet"
              hint="₹3 flat GST per paid ticket · 2% platform fee"
            />
            <StatCard
              label="Your Hosted Events"
              value={eventsList.length}
              icon={<Trophy size={18} />}
              tone="blue"
              hint="Click any event below to open its participant payments"
            />
          </div>

          {/* Saved Organizer Payout Destination */}
          <div className="card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#EEF4FF] text-[#1565D8] flex items-center justify-center shrink-0">
                <Landmark size={18} />
              </div>
              <div className="text-xs space-y-1">
                <p className="font-display font-bold text-sm text-slate-900">Payout Settlement Destination</p>
                {org?.payoutDetails?.bankName || org?.payoutDetails?.upiId ? (
                  <p className="text-slate-600">
                    {org.payoutDetails.accountHolderName ? <strong>{org.payoutDetails.accountHolderName} · </strong> : null}
                    {org.payoutDetails.bankName ? `${org.payoutDetails.bankName}` : null}
                    {org.payoutDetails.accountNumber ? ` · A/C ••••${org.payoutDetails.accountNumber.slice(-4)}` : null}
                    {org.payoutDetails.phone ? ` · Ph: ${org.payoutDetails.phone}` : null}
                  </p>
                ) : (
                  <p className="text-amber-700 font-medium">
                    Add your Bank Account &amp; Phone Number in Organizer Settings to receive ticket payouts.
                  </p>
                )}
                <p className="text-[11px] font-semibold text-[#1565D8]">
                  Your registration payout (98% after 2% platform fee; +₹3 flat GST collected at checkout) will be delivered within 7 days once registration has ended.
                </p>
                {payoutSummary?.ticketsSold ? (
                  <p className="text-emerald-700 font-semibold">
                    Ledger tracked: {formatMoney(payoutSummary.grossRevenueInPaise ?? 0)} across {payoutSummary.ticketsSold} paid ticket(s)
                  </p>
                ) : null}
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              href="/organizer/settings"
              className="!rounded-full !border-[#B3D1FF] !bg-[#EEF4FF] !text-[#1565D8] !font-bold hover:!bg-gradient-to-r hover:!from-[#1565D8] hover:!to-[#0284C7] hover:!text-white hover:!border-transparent hover:!shadow-md hover:!-translate-y-0.5 !transition-all"
            >
              Update Bank Details
            </Button>
          </div>

          {eventsList.length > 3 && (
            <div className="relative max-w-sm">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                value={eventSearch}
                onChange={(e) => setEventSearch(e.target.value)}
                placeholder="Search your events..."
                className="pl-9"
              />
            </div>
          )}

          {error ? (
            <ErrorState message={error.message} />
          ) : eventsLoading || ordersLoading ? (
            <div className="space-y-3">
              <CardSkeleton />
              <CardSkeleton />
            </div>
          ) : filteredEvents.length === 0 ? (
            <EmptyState
              icon={<CreditCard size={22} />}
              title={eventsList.length === 0 ? "No events created yet" : "No matching events"}
              description={
                eventsList.length === 0
                  ? "Create a hackathon first; all your events and their participant payments will appear here."
                  : "Try a different event name."
              }
              action={eventsList.length === 0 ? <Button href="/organizer/create">Create Hackathon</Button> : undefined}
            />
          ) : (
            <div className="space-y-3">
              {filteredEvents.map((ev) => {
                const evOrders = ordersByEvent.get(ev.id) ?? [];
                const paidOrders = evOrders.filter((o) => o.status === "paid");
                const evRevenue = paidOrders.reduce((sum, o) => sum + o.total, 0);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => setSelectedEventId(ev.id)}
                    className="w-full text-left card p-5 hover:border-[#1565D8]/60 hover:bg-[#F8FAFF] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-display font-bold text-base text-slate-900">
                          {ev.name || "Untitled Hackathon"}
                        </span>
                        <StatusBadge status={ev.status} />
                        <span className={ev.isFree ? "badge-green" : "badge-blue"}>
                          {ev.isFree ? "Free Event" : "Paid Tickets"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 flex items-center gap-2 flex-wrap">
                        <Calendar size={12} />
                        <span>
                          {ev.registrationOpenDate
                            ? formatInZone(toDate(ev.registrationOpenDate), ev.eventTimezone || "Asia/Kolkata")
                            : "Dates not set"}
                        </span>
                        <span>·</span>
                        <span>{evOrders.length} participant payment record(s)</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <div className="text-right">
                        <p className="font-display font-bold text-lg text-[#1565D8] tabular-nums">
                          {formatMoney(evRevenue, ev.currency || "INR")}
                        </p>
                        <p className="text-[11px] text-slate-500">{paidOrders.length} paid</p>
                      </div>
                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#EEF4FF] text-[#1565D8] text-xs font-bold">
                        View Payments <ChevronRight size={14} />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <>
          {selectedEventOrders.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <StatCard
                label="Collected for This Event"
                value={formatMoney(
                  selectedEventOrders.filter((o) => o.status === "paid").reduce((s, o) => s + o.total, 0),
                  selectedEvent.currency || "INR"
                )}
                icon={<Wallet size={18} />}
                tone="green"
                hint={`${selectedEventOrders.filter((o) => o.status === "paid").length} paid participant(s)`}
              />
              <StatCard
                label="Total Participant Payment Entries"
                value={selectedEventOrders.length}
                icon={<CreditCard size={18} />}
                tone="blue"
              />
            </div>
          )}

          {ordersError ? (
            <ErrorState message={ordersError.message} />
          ) : ordersLoading ? (
            <ListSkeleton rows={4} />
          ) : selectedEventOrders.length === 0 ? (
            <EmptyState
              icon={<CreditCard size={22} />}
              title="No participant payments for this event yet"
              description="Once participants pay for tickets in this hackathon, their name, amount, and payment date & time will appear here."
              action={
                <Button variant="secondary" onClick={() => setSelectedEventId(null)} leftIcon={<ArrowLeft size={14} />}>
                  Back to All Events
                </Button>
              }
            />
          ) : (
            <DataList
              items={selectedEventOrders}
              keyExtractor={(o) => o.id}
              columns={[
                {
                  key: "participant",
                  header: "Participant",
                  cell: (o) => (
                    <div className="text-xs">
                      <p className="font-semibold text-sm text-slate-900">{o.userName || "Participant"}</p>
                      <p className="text-slate-500">{o.userEmail || "—"}</p>
                      {o.tierName && <p className="text-[11px] text-slate-400 mt-0.5">{o.tierName} · {o.orderNumber}</p>}
                    </div>
                  ),
                },
                {
                  key: "amount",
                  header: "Amount",
                  cell: (o) => (
                    <span className="font-display font-bold text-sm text-slate-900 tabular-nums">
                      {formatMoney(o.total, o.currency)}
                    </span>
                  ),
                },
                {
                  key: "datetime",
                  header: "Date & Time",
                  cell: (o) => (
                    <span className="text-xs font-medium text-slate-700">
                      {formatInZone(toDate(o.paidAt ?? o.createdAt), selectedEvent.eventTimezone || "Asia/Kolkata")}
                    </span>
                  ),
                },
                { key: "status", header: "Status", cell: (o) => <StatusBadge status={o.status} /> },
                {
                  key: "actions",
                  header: "Actions",
                  cell: (o) =>
                    o.status === "paid" ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setRefundTarget(o)}
                        leftIcon={<RotateCcw size={13} />}
                      >
                        Refund
                      </Button>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    ),
                },
              ]}
            />
          )}
        </>
      )}

      <ConfirmDialog
        open={!!refundTarget}
        onClose={() => setRefundTarget(null)}
        onConfirm={handleRefund}
        title={`Refund ${refundTarget ? formatMoney(refundTarget.total) : ""}?`}
        message={`This issues a full Razorpay refund to ${refundTarget?.userEmail} and cancels their ticket.`}
        confirmLabel="Issue Refund"
        danger
        loading={refunding}
      >
        <Input
          label="Refund Reason"
          required
          placeholder="e.g. Participant requested cancellation"
          value={refundReason}
          onChange={(e) => setRefundReason(e.target.value)}
        />
      </ConfirmDialog>
    </div>
  );
}

export default function OrganizerPaymentsPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={4} />}>
      <OrganizerPaymentsInner />
    </Suspense>
  );
}
