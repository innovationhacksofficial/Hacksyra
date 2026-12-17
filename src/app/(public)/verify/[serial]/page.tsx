"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { doc } from "firebase/firestore";
import { Award, Building2, Calendar, CheckCircle2, ShieldAlert, ShieldCheck, Trophy } from "lucide-react";
import { clientDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useLiveDoc } from "@/lib/data/live";
import { formatInZone, toDate } from "@/lib/domain/dates";
import { Button, EmptyState, Skeleton } from "@/components/ui";
import type { Certificate } from "@/types";

export default function VerifyCertificatePage() {
  const { serial } = useParams<{ serial: string }>();
  const { data: cert, isLoading } = useLiveDoc<Certificate>(
    ["verify-cert", serial],
    serial ? () => doc(clientDb(), COLLECTIONS.CERTIFICATES, serial) : null
  );

  if (isLoading) {
    return (
      <div className="container-app py-12 max-w-xl">
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    );
  }

  if (!cert) {
    return (
      <div className="container-app py-14 max-w-xl">
        <EmptyState
          icon={<ShieldAlert size={24} />}
          title="Certificate not found"
          description={`We couldn't verify serial number "${serial}".`}
          action={<Button href="/">Return home</Button>}
        />
      </div>
    );
  }

  return (
    <div className="container-app py-10 max-w-2xl">
      <div className="card p-7 sm:p-10 space-y-6 border-2 border-[#B3D1FF] shadow-[0_14px_40px_-14px_rgba(21,101,216,0.18)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className={cert.isRevoked ? "badge-red" : "badge-green"}>
            {cert.isRevoked ? <ShieldAlert size={13} /> : <CheckCircle2 size={13} />}
            {cert.isRevoked ? "Revoked Certificate" : "Permanent Verified Certificate"}
          </span>
          <span className="font-mono text-xs font-bold text-slate-500">{cert.serialNumber}</span>
        </div>

        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#EEF4FF] to-[#E0F2FE] border border-[#B3D1FF] text-[#1565D8] flex items-center justify-center shrink-0">
            <Award size={24} />
          </div>
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Participant Name</p>
            <h1 className="font-display font-bold text-2xl sm:text-3xl text-slate-900 break-words">
              {cert.recipientName}
            </h1>
            <p className="text-sm sm:text-base text-slate-700 font-semibold flex items-center gap-1.5 flex-wrap pt-0.5">
              <Trophy size={15} className="text-amber-500 shrink-0" />
              <span>{cert.hackathonName}</span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs sm:text-sm">
          <div>
            <span className="text-slate-400 block text-xs">Credential</span>
            <span className="font-bold text-[#1565D8] capitalize">{cert.type.replace(/_/g, " ")}</span>
          </div>
          <div>
            <span className="text-slate-400 flex items-center gap-1 text-xs">
              <Building2 size={12} /> Organized By
            </span>
            <span className="font-semibold text-slate-900">{cert.issuedBy}</span>
          </div>
          <div>
            <span className="text-slate-400 flex items-center gap-1 text-xs">
              <Calendar size={12} /> Announced / Issued
            </span>
            <span className="font-semibold text-slate-900">{formatInZone(toDate(cert.issuedAt))}</span>
          </div>
        </div>

        {/* Permanent Issuer Verification Seal (no public certificate document rendered to save storage) */}
        <div className="rounded-2xl border border-[#B3D1FF] bg-gradient-to-r from-[#EEF4FF]/70 via-white to-[#E0F2FE]/60 p-4 flex items-start gap-3">
          <ShieldCheck size={20} className="text-[#1565D8] shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-slate-700 leading-relaxed">
            <p className="font-bold text-slate-900">
              Permanently Verified Certificate by{" "}
              <a
                href="https://innovationhacks.in"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#1565D8] hover:underline"
              >
                INNOVATION HACKS GLOBAL ECOSYSTEM PRIVATE LIMITED
              </a>
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              Powered by <strong className="text-slate-800">HACKSYRA</strong> · Verified credential record stored permanently without binary files.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link href="/hackathons" className="btn-primary rounded-full">
            Explore Hackathons
          </Link>
          <Link href="/" className="btn-secondary rounded-full">
            Back to HACKSYRA
          </Link>
        </div>
      </div>
    </div>
  );
}
