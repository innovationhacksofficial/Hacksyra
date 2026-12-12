"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Landmark, Save, ShieldCheck } from "lucide-react";
import { Button, Input, useToast } from "@/components/ui";
import { api } from "@/lib/api-client";
import type { Organization, User } from "@/types";

export function hasSavedBankOrUpi(org?: Partial<Organization> | null): boolean {
  const p = org?.payoutDetails;
  if (!p) return false;
  const hasBankWithContact = Boolean(
    p.accountHolderName?.trim() &&
      p.bankName?.trim() &&
      p.accountNumber?.trim() &&
      (p.ifscCode?.trim() || p.phone?.trim())
  );
  return hasBankWithContact || Boolean(p.upiId?.trim());
}

type BankPayoutFormProps = {
  org?: Organization | null;
  user?: User | null;
  /** Compact variant omits extra verification CTA when rendered inline inside the wizard. */
  compact?: boolean;
  /** Optional right-side header action (e.g. link to Organizer Console). */
  headerAction?: React.ReactNode;
};

/** Shared Bank Account payout form used in both Step 7 (Pricing) and Organizer Console Settings. */
export function BankPayoutForm({ org, user, compact = false, headerAction }: BankPayoutFormProps) {
  const toast = useToast();
  const [accountHolderName, setAccountHolderName] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [confirmAccountNumber, setConfirmAccountNumber] = useState("");
  const [ifscCode, setIfscCode] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (org?.payoutDetails) {
      setAccountHolderName(org.payoutDetails.accountHolderName || "");
      setBankName(org.payoutDetails.bankName || "");
      const savedAcc = org.payoutDetails.accountNumber || "";
      setAccountNumber(savedAcc);
      setConfirmAccountNumber(savedAcc);
      setIfscCode(org.payoutDetails.ifscCode || "");
      setPhone(org.payoutDetails.phone || "");
      setEmail(org.payoutDetails.email || org.contactEmail || user?.email || "");
    } else {
      if (user?.displayName) {
        setAccountHolderName((prev) => prev || user.displayName);
      }
      const fallbackEmail = org?.contactEmail || user?.email || "";
      if (fallbackEmail) {
        setEmail((prev) => prev || fallbackEmail);
      }
    }
  }, [org, user?.displayName, user?.email]);

  const isVerified = org?.verificationStatus === "verified";
  const isPending = org?.verificationStatus === "pending";
  const configured = hasSavedBankOrUpi(org);

  const accMismatch =
    confirmAccountNumber.trim().length > 0 &&
    accountNumber.trim().length > 0 &&
    confirmAccountNumber.trim() !== accountNumber.trim();

  async function save(submitForVerification = false) {
    const cleanIfsc = ifscCode.trim().toUpperCase();
    const cleanEmail = email.trim();

    if (
      !accountHolderName.trim() ||
      !bankName.trim() ||
      !accountNumber.trim() ||
      !confirmAccountNumber.trim() ||
      !cleanIfsc ||
      !phone.trim() ||
      !cleanEmail
    ) {
      toast.error(
        "All bank details required",
        "Enter Account Holder Name, Bank Name, Account Number twice, IFSC Code, Phone Number, and Email ID."
      );
      return;
    }

    if (accountNumber.trim() !== confirmAccountNumber.trim()) {
      toast.error("Account numbers do not match", "Please enter the exact same bank account number twice.");
      return;
    }

    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(cleanIfsc)) {
      toast.error("Invalid IFSC code", "Enter a valid 11-character IFSC code (e.g. KKBK0000123).");
      return;
    }

    const digits = phone.replace(/\D/g, "");
    if (digits.length < 10) {
      toast.error("Invalid phone number", "Enter a valid 10+ digit phone number.");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      toast.error("Invalid email ID", "Enter a valid email address for payout updates.");
      return;
    }

    const fallbackName = (org?.name || user?.organization || user?.displayName || "Organizer").trim();
    const safeName = fallbackName.length >= 2 ? fallbackName.slice(0, 100) : "Organizer";

    setSaving(true);
    try {
      await api("/api/organizer/organization", {
        method: "POST",
        body: {
          name: safeName,
          type: org?.type || "community",
          website: org?.website || "",
          contactEmail: org?.contactEmail || cleanEmail,
          country: (org?.country || user?.country || "India").trim() || "India",
          description: org?.description || "",
          payoutDetails: {
            payoutMode: "paid",
            phone: phone.trim(),
            email: cleanEmail,
            accountHolderName: accountHolderName.trim(),
            bankName: bankName.trim(),
            accountNumber: accountNumber.trim(),
            ifscCode: cleanIfsc,
            upiId: "",
            upiQrUrl: "",
            razorpayAccountId: "",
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
    <div className="space-y-4">
      <div className="p-4 rounded-2xl bg-gradient-to-r from-[#EEF4FF] via-[#F5F9FF] to-[#EEF4FF] border-2 border-[#1565D8]/45 flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-[#1565D8] text-white flex items-center justify-center shrink-0">
          <Clock size={18} />
        </div>
        <p className="text-xs sm:text-sm font-extrabold text-slate-900">
          Your registration payout (98% after 2% platform fee; +₹3 flat GST collected at checkout) will be delivered within 7 days once registration has ended.
        </p>
      </div>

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
                Bank Account Payout Details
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
            label="Confirm Bank Account Number *"
            placeholder="Re-enter account number"
            value={confirmAccountNumber}
            onChange={(e) => setConfirmAccountNumber(e.target.value)}
            error={accMismatch ? "Account numbers do not match." : undefined}
            className="border-2 border-[#1565D8]/50 focus:border-[#1565D8] font-bold text-slate-900"
          />
          <Input
            label="IFSC Code *"
            placeholder="e.g. KKBK0000123"
            maxLength={11}
            value={ifscCode}
            onChange={(e) => setIfscCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
            className="border-2 border-[#1565D8]/50 focus:border-[#1565D8] font-mono font-bold uppercase text-slate-900"
          />
          <Input
            label="Phone Number *"
            type="tel"
            placeholder="e.g. +91 98765 43210"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="border-2 border-[#1565D8]/50 focus:border-[#1565D8] font-bold text-slate-900"
          />
          <Input
            label="Email ID *"
            type="email"
            placeholder="e.g. finance@organization.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="border-2 border-[#1565D8]/50 focus:border-[#1565D8] font-bold text-slate-900"
          />
        </div>

        <div className="p-4 rounded-2xl bg-[#EEF4FF]/70 border-2 border-[#1565D8]/40 flex items-start gap-3 text-xs text-slate-800">
          <ShieldCheck size={18} className="text-[#1565D8] shrink-0 mt-0.5" />
          <div>
            <p className="font-extrabold text-slate-900">Verified Razorpay + Direct Settlement Tracking</p>
            <p className="mt-0.5 font-bold leading-relaxed">
              Every paid participant ticket adds ₹3 flat GST at checkout and logs 100% of your ticket fee to your settlement ledger in{" "}
              <strong className="text-[#1565D8]">Organizer → Payments</strong> using these saved Bank, IFSC, Email &amp; Phone details.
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
    </div>
  );
}
