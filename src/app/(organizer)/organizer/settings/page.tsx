"use client";

import { useEffect, useState } from "react";
import { collection, doc, limit, query, serverTimestamp, updateDoc, where } from "firebase/firestore";
import {
  Building2,
  ShieldCheck,
  Save,
  CheckCircle2,
  Landmark,
  QrCode,
  Clock,
  AlertTriangle,
  UploadCloud,
  Rocket,
} from "lucide-react";
import { clientDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/components/providers/AuthProvider";
import { useLiveQuery } from "@/lib/data/live";
import { api } from "@/lib/api-client";
import { uploadToStorage } from "@/lib/storage/upload";
import { QrDisplay } from "@/components/payments/QrDisplay";
import { Button, Input, PageHeader, Select, Skeleton, StatusBadge, Textarea, useToast } from "@/components/ui";
import type { Organization, OrgType } from "@/types";

export default function OrganizerSettingsPage() {
  const { firebaseUser, user } = useAuth();
  const toast = useToast();

  const { data: orgs, isLoading } = useLiveQuery<Organization>(
    ["my-org", firebaseUser?.uid ?? null],
    firebaseUser?.uid
      ? () => query(collection(clientDb(), COLLECTIONS.ORGANIZATIONS), where("ownerId", "==", firebaseUser.uid), limit(1))
      : null
  );
  const org = orgs?.[0];

  const [name, setName] = useState("");
  const [type, setType] = useState<OrgType>("community");
  const [website, setWebsite] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("India");
  const [description, setDescription] = useState("");

  // Bank / UPI / Razorpay payout details (saved once & reused across all hackathons)
  const [accountHolderName, setAccountHolderName] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [ifscCode, setIfscCode] = useState("");
  const [upiId, setUpiId] = useState("");
  const [upiQrUrl, setUpiQrUrl] = useState("");
  const [razorpayAccountId, setRazorpayAccountId] = useState("");
  const [uploadingQr, setUploadingQr] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (org) {
      setName(org.name || "");
      setType(org.type || "community");
      setWebsite(org.website || "");
      setContactEmail(org.contactEmail || "");
      setCountry(org.country || "India");
      setDescription(org.description || "");
      setPhone(org.payoutDetails?.phone || "");
      setAccountHolderName(org.payoutDetails?.accountHolderName || "");
      setBankName(org.payoutDetails?.bankName || "");
      setAccountNumber(org.payoutDetails?.accountNumber || "");
      setIfscCode(org.payoutDetails?.ifscCode || "");
      setUpiId(org.payoutDetails?.upiId || "");
      setUpiQrUrl(org.payoutDetails?.upiQrUrl || "");
      setRazorpayAccountId(org.payoutDetails?.razorpayAccountId || "");
    } else if (user) {
      setName(user.organization || user.displayName || "");
      setContactEmail(user.email || "");
      setCountry(user.country || "India");
      setAccountHolderName(user.displayName || "");
    }
  }, [org, user]);

  async function handleQrUpload(file: File) {
    if (!firebaseUser) return;
    setUploadingQr(true);
    try {
      const res = await uploadToStorage(`organizations/${firebaseUser.uid}/upi_qr_${Date.now()}_${file.name}`, file, {
        maxMb: 5,
        accept: ["image/"],
      });
      setUpiQrUrl(res.url);
      toast.success("Payment QR image uploaded");
    } catch (e) {
      toast.error("Couldn't upload QR image", e instanceof Error ? e.message : undefined);
    } finally {
      setUploadingQr(false);
    }
  }

  async function save(submitForVerification = false) {
    if (!firebaseUser) return;
    if (!name.trim() || !contactEmail.trim()) {
      toast.error("Organization name and contact email are required.");
      return;
    }
    setSaving(true);
    try {
      await Promise.all([
        api("/api/organizer/organization", {
          method: "POST",
          body: {
            name: name.trim(),
            type,
            website: website.trim() || "",
            contactEmail: contactEmail.trim(),
            country: country.trim() || "India",
            description: description.trim(),
            payoutDetails: {
              phone: phone.trim(),
              accountHolderName: accountHolderName.trim(),
              bankName: bankName.trim(),
              accountNumber: accountNumber.trim(),
              ifscCode: ifscCode.trim().toUpperCase(),
              upiId: upiId.trim(),
              upiQrUrl: upiQrUrl.trim(),
              razorpayAccountId: razorpayAccountId.trim(),
            },
            submitForVerification,
          },
        }),
        updateDoc(doc(clientDb(), COLLECTIONS.USERS, firebaseUser.uid), {
          organization: name.trim(),
          updatedAt: serverTimestamp(),
        }).catch(() => {}),
      ]);
      toast.success(
        submitForVerification ? "Organizer verification request sent to Admin!" : "Organizer & payout settings saved",
        submitForVerification
          ? "Once approved by an admin, you can create hackathons anytime without verifying again."
          : undefined
      );
    } catch (e) {
      toast.error("Couldn't save settings", e instanceof Error ? e.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  const upiUri = upiId.trim()
    ? `upi://pay?pa=${encodeURIComponent(upiId.trim())}&pn=${encodeURIComponent(name.trim() || "HACKSYRA Organizer")}&cu=INR`
    : "";

  const isVerified = org?.verificationStatus === "verified";
  const isPending = org?.verificationStatus === "pending";

  return (
    <div className="space-y-6 max-w-3xl pb-12">
      <PageHeader
        title="Organizer Profile & Payouts"
        description="Complete one-time organizer verification and save your Bank, UPI QR, and Razorpay settlement details once for all your hackathons."
        badge={org ? <StatusBadge status={org.verificationStatus} /> : undefined}
        actions={
          isVerified ? (
            <Button href="/organizer/create" leftIcon={<Rocket size={15} />}>
              Host a Hackathon
            </Button>
          ) : undefined
        }
      />

      {/* Live Verification Status Banner */}
      {isVerified && (
        <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 size={20} className="text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-display font-bold text-sm text-emerald-900">
                Verified Organizer — One-Time Approval Complete ✓
              </p>
              <p className="text-xs text-emerald-800 mt-0.5">
                You won&apos;t be asked to verify your organization again. Create and manage unlimited hackathons anytime.
              </p>
            </div>
          </div>
          <Button size="sm" href="/organizer/create">
            Create Hackathon
          </Button>
        </div>
      )}

      {isPending && (
        <div className="p-4 sm:p-5 rounded-2xl bg-[#EEF4FF] border border-[#B3D1FF] flex items-start gap-3">
          <Clock size={20} className="text-[#1565D8] shrink-0 mt-0.5" />
          <div>
            <p className="font-display font-bold text-sm text-slate-900">Verification Request Under Admin Review</p>
            <p className="text-xs text-slate-600 mt-0.5">
              Our admin team is reviewing your organizer and payout details. As soon as it&apos;s approved, your console unlocks automatically in real time and you&apos;ll get an email notification.
            </p>
          </div>
        </div>
      )}

      {(org?.verificationStatus === "more_info_required" || org?.verificationStatus === "rejected") && (
        <div className="p-4 sm:p-5 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3">
          <AlertTriangle size={20} className="text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-display font-bold text-sm text-amber-900">
              {org.verificationStatus === "rejected" ? "Verification Rejected" : "Admin Requested Additional Details"}
            </p>
            {org.verificationNote && <p className="text-xs text-amber-900 mt-1 font-medium">Note: {org.verificationNote}</p>}
            <p className="text-xs text-amber-800 mt-1">Update your details below and click &ldquo;Submit One-Time Verification Request&rdquo;.</p>
          </div>
        </div>
      )}

      {isLoading ? (
        <Skeleton className="h-96 rounded-2xl" />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save(false);
          }}
          className="space-y-6"
        >
          {/* Section 1: Organization Identity */}
          <div className="card p-6 sm:p-7 space-y-5">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
              <Building2 size={18} className="text-[#1565D8]" />
              <h2 className="font-display font-bold text-base text-slate-900">1. Organization Identity</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label="Organization / Host Name *" required value={name} onChange={(e) => setName(e.target.value)} />
              <Select label="Organization Type" value={type} onChange={(e) => setType(e.target.value as OrgType)}>
                <option value="college">College / Student Club</option>
                <option value="university">University</option>
                <option value="company">Company</option>
                <option value="startup">Startup</option>
                <option value="community">Developer Community</option>
                <option value="nonprofit">Non-profit</option>
                <option value="individual">Individual Host</option>
              </Select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label="Official Contact Email *" type="email" required value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
              <Input label="Phone / WhatsApp Number *" type="tel" placeholder="+91 98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label="Website / LinkedIn (optional)" type="url" placeholder="https://..." value={website} onChange={(e) => setWebsite(e.target.value)} />
              <Input label="Country *" required value={country} onChange={(e) => setCountry(e.target.value)} />
            </div>

            <Textarea
              label="About Your Organization"
              rows={3}
              placeholder="Tell admins & participants about your college, startup, or developer community..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          {/* Section 2: Bank Account, UPI QR & Razorpay Settlement Details */}
          <div className="card p-6 sm:p-7 space-y-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Landmark size={18} className="text-[#1565D8]" />
                <h2 className="font-display font-bold text-base text-slate-900">2. Bank Account, UPI QR &amp; Razorpay Payouts</h2>
              </div>
              <span className="badge-blue">Saved Once</span>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Ticket revenue collected via Razorpay for your paid hackathons is settled directly to the Bank Account, UPI ID, or Razorpay Linked Account you configure here.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Account Holder Name"
                placeholder="e.g. Innovation Hacks Club"
                value={accountHolderName}
                onChange={(e) => setAccountHolderName(e.target.value)}
              />
              <Input
                label="Bank Name"
                placeholder="e.g. HDFC Bank / SBI"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Bank Account Number"
                placeholder="Enter account number"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
              />
              <Input
                label="IFSC Code"
                placeholder="e.g. HDFC0001234"
                value={ifscCode}
                onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="UPI ID (for instant QR & payouts)"
                placeholder="e.g. innovationhacks@okhdfcbank"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
              />
              <Input
                label="Razorpay Linked Account ID (optional)"
                placeholder="e.g. acc_XXXXXXXXXXXXXX"
                value={razorpayAccountId}
                onChange={(e) => setRazorpayAccountId(e.target.value)}
              />
            </div>

            {/* Live UPI QR Preview + Optional Custom QR Upload */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <QrCode size={14} className="text-[#1565D8]" /> Payment QR Code
                </p>
                <p className="text-xs text-slate-500">
                  Enter a UPI ID to auto-generate your verified UPI QR code, or upload your bank/merchant QR image.
                </p>
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:border-[#1565D8] cursor-pointer">
                  <UploadCloud size={14} className="text-[#1565D8]" />
                  <span>{uploadingQr ? "Uploading..." : upiQrUrl ? "Replace QR Image" : "Upload Custom QR Image"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleQrUpload(f);
                    }}
                  />
                </label>
              </div>
              <div className="flex justify-center">
                {upiQrUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={upiQrUrl} alt="Organizer Payment QR" className="w-36 h-36 object-contain rounded-xl border border-slate-200 bg-white p-1.5" />
                ) : upiUri ? (
                  <div className="flex flex-col items-center gap-1">
                    <QrDisplay value={upiUri} size={132} />
                    <span className="text-[11px] font-mono text-slate-500">{upiId}</span>
                  </div>
                ) : (
                  <div className="w-32 h-32 rounded-xl border border-dashed border-slate-300 flex items-center justify-center text-[11px] text-slate-400 text-center px-3">
                    Enter UPI ID or upload QR
                  </div>
                )}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[#EEF4FF]/60 border border-[#DCE9FF] flex items-start gap-3 text-xs text-slate-700">
              <ShieldCheck size={18} className="text-[#1565D8] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-slate-900">Verified Razorpay + Direct Settlement Tracking</p>
                <p className="mt-0.5 leading-relaxed">
                  Every paid participant ticket is verified through Razorpay and automatically logged to your settlement ledger in{" "}
                  <strong className="text-[#1565D8]">Organizer → Payments</strong> with your saved Bank/UPI/Razorpay destination.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
              {!isVerified && (
                <Button
                  type="button"
                  size="lg"
                  loading={saving}
                  onClick={() => void save(true)}
                  leftIcon={<CheckCircle2 size={16} />}
                >
                  {isPending ? "Update & Keep Pending Request" : "Submit One-Time Verification Request"}
                </Button>
              )}
              <Button
                type="submit"
                variant={isVerified ? "primary" : "secondary"}
                loading={saving}
                leftIcon={<Save size={15} />}
                className="ml-auto"
              >
                Save Settings
              </Button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
