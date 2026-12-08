"use client";

import { collection, limit, query, where } from "firebase/firestore";
import { CheckCircle2, Clock, AlertTriangle } from "lucide-react";
import { clientDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/components/providers/AuthProvider";
import { useLiveQuery } from "@/lib/data/live";
import { BankPayoutForm } from "@/components/payments/BankPayoutForm";
import { PageHeader, Skeleton, StatusBadge } from "@/components/ui";
import type { Organization } from "@/types";

export default function OrganizerSettingsPage() {
  const { firebaseUser, user } = useAuth();

  const { data: orgs, isLoading } = useLiveQuery<Organization>(
    ["my-org", firebaseUser?.uid ?? null],
    firebaseUser?.uid
      ? () => query(collection(clientDb(), COLLECTIONS.ORGANIZATIONS), where("ownerId", "==", firebaseUser.uid), limit(1))
      : null
  );
  const org = orgs?.[0];

  const isVerified = org?.verificationStatus === "verified";
  const isPending = org?.verificationStatus === "pending";

  return (
    <div className="w-full space-y-8 pb-12">
      <div className="rounded-3xl bg-white border-2 border-[#1565D8] p-6 sm:p-8 shadow-sm">
        <PageHeader
          title="Organizer Payouts & Bank Details"
          description="Configure the bank account or UPI details used for Paid Mode hackathon ticket settlements."
          badge={org ? <StatusBadge status={org.verificationStatus} /> : undefined}
        />
      </div>

      {/* Live Verification Status Banner */}
      {isVerified && (
        <div className="p-5 sm:p-6 rounded-3xl bg-emerald-50 border-2 border-emerald-500 flex items-start gap-3.5">
          <CheckCircle2 size={22} className="text-emerald-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-display font-extrabold text-base text-emerald-950">
              Verified Organizer — Approval Complete ✓
            </p>
            <p className="text-xs sm:text-sm font-bold text-emerald-800 mt-0.5">
              Your organization profile is verified. Ticket settlements route to your saved bank or UPI account below.
            </p>
          </div>
        </div>
      )}

      {isPending && (
        <div className="p-5 sm:p-6 rounded-3xl bg-[#EEF4FF] border-2 border-[#1565D8] flex items-start gap-3.5">
          <Clock size={22} className="text-[#1565D8] shrink-0 mt-0.5" />
          <div>
            <p className="font-display font-extrabold text-base text-slate-900">Verification Request Under Admin Review</p>
            <p className="text-xs sm:text-sm font-bold text-slate-700 mt-0.5">
              Admins are reviewing your payout profile. Meanwhile, you can continue creating hackathons anytime.
            </p>
          </div>
        </div>
      )}

      {(org?.verificationStatus === "more_info_required" || org?.verificationStatus === "rejected") && (
        <div className="p-5 sm:p-6 rounded-3xl bg-amber-50 border-2 border-amber-500 flex items-start gap-3.5">
          <AlertTriangle size={22} className="text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-display font-extrabold text-base text-amber-950">
              {org.verificationStatus === "rejected" ? "Verification Rejected" : "Admin Requested Additional Details"}
            </p>
            {org.verificationNote && <p className="text-xs sm:text-sm text-amber-900 mt-1 font-bold">Note: {org.verificationNote}</p>}
            <p className="text-xs sm:text-sm font-bold text-amber-800 mt-1">
              Update your details below and click &ldquo;Save &amp; Request Verified Badge&rdquo;.
            </p>
          </div>
        </div>
      )}

      {isLoading ? (
        <Skeleton className="h-80 rounded-3xl" />
      ) : (
        <BankPayoutForm org={org} user={user} />
      )}
    </div>
  );
}
