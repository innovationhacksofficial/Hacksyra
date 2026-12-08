"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Landmark, Save, ShieldCheck } from "lucide-react";
import { Button, Input, useToast } from "@/components/ui";
import { api } from "@/lib/api-client";
import type { Organization, User } from "@/types";

export function hasSavedBankOrUpi(org?: Partial<Organization> | null): boolean {
  const p = org?.payoutDetails;
  if (!p) return false;
  const hasBank = Boolean(p.accountHolderName?.trim() && p.bankName?.trim() && p.accountNumber?.trim() && p.ifscCode?.trim());
  return hasBank || Boolean(p.upiId?.trim());
}

type BankPayoutFormProps = {
  org?: Organization | null;
  user?: User | null;
  /** Compact variant omits extra verification CTA when rendered inline inside the wizard. */
  compact?: boolean;
  /** Optional right-side header action (e.g. link to Organizer Console). */
  headerAction?: React.ReactNode;
};

/** Shared Bank Account / UPI payout form used in both Step 7 (Pricing) and Organizer Console Settings. */
export function BankPayoutForm({ org, user, compact = false, headerAction }: BankPayoutFormProps) {
  const toast = useToast();
  const [accountHolderName, setAccountHolderName] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [ifscCode, setIfscCode] = useState("");
  const [upiId, setUpiId] = useState("");
  const [razorpayAccountId, setRazorpayAccountId] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (org?.payoutDetails) {
      setAccountHolderName(org.payoutDetails.accountHolderName || "");
      setBankName(org.payoutDetails.bankName || "");
      setAccountNumber(org.payoutDetails.accountNumber || "");
      setIfscCode(org.payoutDetails.ifscCode || "");
      setUpiId(org.payoutDetails.upiId || "");
      setRazorpayAccountId(org.payoutDetails.razorpayAccountId || "");
    } else if (user?.displayName) {
      setAccountHolderName((prev) => prev || user.displayName);
    }
  }, [org, user?.displayName]);

  const isVerified = org?.verificationStatus === "verified";
  const isPending = org?.verificationStatus === "pending";
  const configured = hasSavedBankOrUpi(org);

  async function save(submitForVerification = false) {
    const hasBank = Boolean(
      accountHolderName.trim() && bankName.trim() && accountNumber.trim() && ifscCode.trim()
    );
    const hasUpi = Boolean(upiId.trim());
    if (!hasBank && !hasUpi) {
      toast.error(
        "Bank account or UPI ID required",
        "Enter Account Holder Name, Bank Name, Account Number & IFSC (or a UPI ID) for paid ticket settlements."
      );
      return;
    }

    const fallbackName = (org?.name || user?.organization || user?.displayName || "Organizer").trim();
    const safeName = fallbackName.length >= 2 ? fallbackName.slice(0, 100) : "Organizer";
    const safeEmail = (org?.contactEmail || user?.email || "").trim();
    if (!safeEmail || !safeEmail.includes("@")) {
      toast.error("Account email missing", "Please sign in with an email address first.");
      return;
    }

    setSaving(true);
    try {
      await api("/api/organizer/organization", {
        method: "POST",
        body: {
          name: safeName,
          type: org?.type || "community",
          website: org?.website || "",
          contactEmail: safeEmail,
          country: (org?.country || user?.country || "India").trim() || "India",
          description: org?.description || "",
          payoutDetails: {
            payoutMode: "paid",
            phone: org?.payoutDetails?.phone || "",
            accountHolderName: accountHolderName.trim(),
            bankName: bankName.trim(),
            accountNumber: accountNumber.trim(),
            ifscCode: ifscCode.trim().toUpperCase(),
            upiId: upiId.trim(),
            upiQrUrl: "",
            razorpayAccountId: razorpayAccountId.trim(),
          },
          submitForVerification,
        },
      });
      toast.success(
        submitForVerification ? "Bank details saved & verification requested!" : "Bank account details saved",
        submitForVerification
          ? "Admins will review your payout profile shortly."
          : "Synced with Organizer Console → Settings for ticket settlements."
      );
    } catch (e) {
      toast.error("Couldn't save bank details", e instanceof Error ? e.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className={
        compact
          ? "rounded-2xl border-2 border-[#1565D8] bg-white p-5 sm:p-6 space-y-5"
          : "bg-white rounded-3xl border-2 border-[#1565D8] p-6 sm:p-8 lg:p-10 space-y-6 shadow-sm"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b-2 border-[#1565D8]/20">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#EEF4FF] border-2 border-[#1565D8] text-[#1565D8] flex items-center justify-center shrink-0">
            <Landmark size={19} />
          </div>
          <div>
            <h3 className="font-display font-extrabold text-base sm:text-lg text-slate-900">
              Bank Account &amp; UPI Payout Details
            </h3>
            <p className="text-xs font-bold text-slate-600">
              Saved payout details apply across your Paid Mode hackathons and Organizer Console.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {configured && (
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full border-2 border-emerald-600 bg-emerald-50 text-xs font-extrabold text-emerald-700">
              <CheckCircle2 size={13} /> Saved
            </span>
          )}
          {headerAction}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
        <Input
          label="Account Holder Name *"
          placeholder="e.g. Innovation Hacks Club"
          value={accountHolderName}
          onChange={(e) => setAccountHolderName(e.target.value)}
          className="border-2 border-[#1565D8]/50 focus:border-[#1565D8] font-bold text-slate-900"
        />
        <Input
          label="Bank Name *"
          placeholder="e.g. HDFC Bank / SBI"
          value={bankName}
          onChange={(e) => setBankName(e.target.value)}
          className="border-2 border-[#1565D8]/50 focus:border-[#1565D8] font-bold text-slate-900"
        />
        <Input
          label="Bank Account Number *"
          placeholder="Enter account number"
          value={accountNumber}
          onChange={(e) => setAccountNumber(e.target.value)}
          className="border-2 border-[#1565D8]/50 focus:border-[#1565D8] font-bold text-slate-900"
        />
        <Input
          label="IFSC Code *"
          placeholder="e.g. HDFC0001234"
          value={ifscCode}
          onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
          className="border-2 border-[#1565D8]/50 focus:border-[#1565D8] font-bold text-slate-900"
        />
        <Input
          label="UPI ID (optional if Bank entered)"
          placeholder="e.g. innovationhacks@okhdfcbank"
          value={upiId}
          onChange={(e) => setUpiId(e.target.value)}
          className="border-2 border-[#1565D8]/50 focus:border-[#1565D8] font-bold text-slate-900"
        />
        <Input
          label="Razorpay Linked Account ID (optional)"
          placeholder="e.g. acc_XXXXXXXXXXXXXX"
          value={razorpayAccountId}
          onChange={(e) => setRazorpayAccountId(e.target.value)}
          className="border-2 border-[#1565D8]/50 focus:border-[#1565D8] font-bold text-slate-900"
        />
      </div>

      <div className="p-4 rounded-2xl bg-[#EEF4FF]/70 border-2 border-[#1565D8]/40 flex items-start gap-3 text-xs text-slate-800">
        <ShieldCheck size={18} className="text-[#1565D8] shrink-0 mt-0.5" />
        <div>
          <p className="font-extrabold text-slate-900">Verified Razorpay + Direct Settlement Tracking</p>
          <p className="mt-0.5 font-bold leading-relaxed">
            Every paid participant ticket is verified through Razorpay and automatically logged to your settlement ledger in{" "}
            <strong className="text-[#1565D8]">Organizer → Payments</strong> using these saved Bank / UPI details.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t-2 border-[#1565D8]/15">
        {!compact && !isVerified && (
          <Button
            type="button"
            size="lg"
            variant="outline"
            loading={saving}
            onClick={() => void save(true)}
            leftIcon={<CheckCircle2 size={16} />}
            className="font-bold border-2 border-[#1565D8]"
          >
            {isPending ? "Update & Keep Verification Request" : "Save & Request Verified Badge"}
          </Button>
        )}
        <Button
          type="button"
          size={compact ? "md" : "lg"}
          loading={saving}
          onClick={() => void save(false)}
          leftIcon={<Save size={16} />}
          className="ml-auto font-bold"
        >
          Save Bank Details
        </Button>
      </div>
    </div>
  );
}
