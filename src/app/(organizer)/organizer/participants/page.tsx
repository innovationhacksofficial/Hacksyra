"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { collection, query, where } from "firebase/firestore";
import jsQR from "jsqr";
import { Check, Clock, Crown, Download, Eye, ExternalLink, FileCode2, Github, Presentation, QrCode, Search, Users, X, Youtube } from "lucide-react";
import { clientDb, firebaseReady } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/components/providers/AuthProvider";
import { useLiveQuery } from "@/lib/data/live";
import { sortByTime, useMyHackathons } from "@/lib/data/hooks";
import { api } from "@/lib/api-client";
import { csvCell, safeExternalHref } from "@/lib/security";
import { formatInZone, toDate } from "@/lib/domain/dates";
import { formatMoney } from "@/lib/domain/money";
import { Markdown } from "@/components/common/Markdown";
import { YouTubePreviewPlayer } from "@/components/hackathons/ProjectSubmissionPreview";
import {
  Button,
  CardSkeleton,
  DataList,
  EmptyState,
  Input,
  Modal,
  NotConfigured,
  PageHeader,
  StatusBadge,
  useToast,
} from "@/components/ui";
import type { Project, Registration, Submission, Team } from "@/types";

type ParticipantDetailsPayload = {
  team: Team | null;
  participantUser?: {
    degree: string | null;
    graduationYear: string | null;
    country: string | null;
    bio: string | null;
    experienceLevel: string | null;
    githubUrl: string | null;
    linkedinUrl: string | null;
    websiteUrl: string | null;
  } | null;
  order?: {
    orderNumber: string | null;
    status: string | null;
    total: number;
    currency: string;
    tierName: string | null;
    gstAmount: number;
  } | null;
  members: { uid: string; displayName: string; photoURL: string | null; email: string | null; isCaptain: boolean }[];
  project: Project | null;
  submission: Submission | null;
};

function ParticipantsInner() {
  const { firebaseUser, role, notConfigured } = useAuth();
  const isSuperAdmin = role === "super_admin";
  const params = useSearchParams();
  const toast = useToast();
  const uid = firebaseUser?.uid;
  const ready = Boolean(uid && firebaseReady());

  const { data: events } = useMyHackathons(uid);
  const [hackathonId, setHackathonId] = useState(params.get("hackathonId") ?? "all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedReg, setSelectedReg] = useState<Registration | null>(null);
  const [regDetails, setRegDetails] = useState<ParticipantDetailsPayload | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  useEffect(() => {
    const nextHid = params.get("hackathonId");
    if (nextHid) setHackathonId(nextHid);
  }, [params]);

  useEffect(() => {
    if (!selectedReg) {
      setRegDetails(null);
      return;
    }
    let active = true;
    setLoadingDetails(true);
    api<ParticipantDetailsPayload>(
      `/api/organizer/participant-details?hackathonId=${encodeURIComponent(selectedReg.hackathonId)}&userId=${encodeURIComponent(selectedReg.userId)}`
    )
      .then((res) => {
        if (active) setRegDetails(res);
      })
      .catch(() => {
        if (active) setRegDetails(null);
      })
      .finally(() => {
        if (active) setLoadingDetails(false);
      });
    return () => {
      active = false;
    };
  }, [selectedReg]);

  // Check-in Modal + QR Camera Scanner state
  const [scanOpen, setScanOpen] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [lastCheckIn, setLastCheckIn] = useState<{ attendeeName: string; ticketNumber: string; alreadyCheckedIn: boolean } | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lockRef = useRef(false);

  const { data: rawRegs, isLoading } = useLiveQuery<Registration>(
    ["org-participants", uid ?? null, isSuperAdmin],
    ready
      ? () =>
          isSuperAdmin
            ? query(collection(clientDb(), COLLECTIONS.REGISTRATIONS))
            : query(collection(clientDb(), COLLECTIONS.REGISTRATIONS), where("organizerId", "==", uid))
      : null
  );
  const regs = useMemo(() => sortByTime(rawRegs, (r) => r.createdAt, "desc"), [rawRegs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (regs ?? []).filter((r) => {
      if (hackathonId !== "all" && r.hackathonId !== hackathonId) return false;
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (
        q &&
        !`${r.userName ?? ""} ${r.userEmail ?? ""} ${r.userPhone ?? ""} ${r.college ?? ""} ${r.teamName ?? ""} ${r.hackathonName ?? ""}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [regs, hackathonId, statusFilter, search]);

  async function decide(regId: string, decision: "approve" | "reject"): Promise<boolean> {
    setBusyId(regId);
    try {
      await api(`/api/registrations/${regId}/decision`, { method: "POST", body: { decision } });
      toast.success(decision === "approve" ? "Participant approved" : "Registration rejected");
      return true;
    } catch (e) {
      toast.error("Action failed", e instanceof Error ? e.message : undefined);
      return false;
    } finally {
      setBusyId(null);
    }
  }

  function exportCsv() {
    const headers = [
      "Name",
      "Email",
      "Phone",
      "College / Organization",
      "Skills",
      "Portfolio",
      "Hackathon",
      "Track",
      "Team",
      "Mode",
      "Registration Type",
      "Ticket ID",
      "Order ID",
      "Status",
      "Checked-In At",
      "Registered At",
      "Custom Answers",
    ];
    const escape = (v: string) => csvCell(v);
    const rows = filtered.map((r) =>
      [
        r.userName ?? "",
        r.userEmail ?? "",
        r.userPhone ?? "",
        r.college ?? "",
        (r.skills ?? []).join("; "),
        r.portfolioUrl ?? "",
        r.hackathonName ?? "",
        r.trackName ?? r.trackId ?? "",
        r.teamName ?? (r.teamId ? "In Team" : "Solo"),
        r.participationMode ?? "",
        r.registrationType,
        r.ticketId ?? "",
        r.orderId ?? "",
        r.status,
        r.checkedInAt ? formatInZone(toDate(r.checkedInAt)) : "",
        formatInZone(toDate(r.createdAt)),
        r.answers ? Object.entries(r.answers).map(([k, v]) => `${k}: ${v}`).join(" | ") : "",
      ]
        .map(escape)
        .join(",")
    );
    const blob = new Blob([[headers.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `participants-${hackathonId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function submitCheckIn(code: string) {
    if (!code.trim() || lockRef.current) return;
    lockRef.current = true;
    setScanning(true);
    try {
      const res = await api<{ attendeeName: string; ticketNumber: string; alreadyCheckedIn: boolean }>("/api/tickets/check-in", {
        method: "POST",
        body: { code: code.trim() },
      });
      setLastCheckIn(res);
      setManualCode("");
      toast.success(res.alreadyCheckedIn ? "Already checked in" : "Checked in!", res.attendeeName);
    } catch (e) {
      toast.error("Check-in failed", e instanceof Error ? e.message : undefined);
    } finally {
      setScanning(false);
      window.setTimeout(() => {
        lockRef.current = false;
      }, 1500);
    }
  }

  useEffect(() => {
    if (!scanOpen) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      return;
    }

    let cancelled = false;
    let raf = 0;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    async function startCamera() {
      setCameraError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("Camera not available — enter ticket code manually below.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        let lastScanAt = 0;
        const tick = (ts: number) => {
          if (cancelled) return;
          const v = videoRef.current;
          // Downscale & throttle QR decoding (~5 fps at max 480px width) to avoid 60fps CPU/battery drain.
          if (v && v.readyState === v.HAVE_ENOUGH_DATA && ctx && !lockRef.current && ts - lastScanAt >= 200) {
            lastScanAt = ts;
            const scale = Math.min(1, 480 / Math.max(1, v.videoWidth));
            canvas.width = Math.max(1, Math.round(v.videoWidth * scale));
            canvas.height = Math.max(1, Math.round(v.videoHeight * scale));
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const found = jsQR(img.data, img.width, img.height);
            if (found?.data && found.data.length <= 512) {
              void submitCheckIn(found.data);
            }
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      } catch {
        setCameraError("Camera permission denied or unavailable — enter ticket number manually below.");
      }
    }

    void startCamera();
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanOpen]);

  if (notConfigured) return <NotConfigured service="Firestore" />;

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        title="Participants & Check-In"
        description="Manage attendees in real time, approve pending applications, export CSVs, and scan QR passes."
        actions={
          <div className="flex items-center gap-2.5 flex-wrap">
            <Button variant="secondary" onClick={exportCsv} disabled={filtered.length === 0} leftIcon={<Download size={15} />}>
              Export CSV ({filtered.length})
            </Button>
            <Button onClick={() => setScanOpen(true)} leftIcon={<QrCode size={16} />}>
              Scan / Check-In QR
            </Button>
          </div>
        }
      />

      {/* Retention notice */}
      {(() => {
        const activeEvent = hackathonId !== "all" ? (events ?? []).find((e) => e.id === hackathonId) : null;
        return (
          <div className="p-3.5 rounded-2xl bg-[#EEF4FF]/70 border border-[#DCE9FF] flex items-start gap-2.5 text-xs text-slate-700">
            <Clock size={15} className="text-[#1565D8] shrink-0 mt-0.5" />
            <span>
              {activeEvent?.dataPurgedAt ? (
                <strong>Retention notice: Registration &amp; submission data for this hackathon was auto-deleted 3 days after winner announcement.</strong>
              ) : activeEvent?.dataRetentionDeleteAt ? (
                <>
                  <strong>Auto-delete scheduled:</strong> Winners announced — all registration &amp; submission data will be automatically deleted on{" "}
                  <strong className="text-[#1565D8]">{formatInZone(toDate(activeEvent.dataRetentionDeleteAt))}</strong> (3 days after announcement). Export CSV now to keep a copy.
                </>
              ) : (
                <>
                  <strong>Data retention policy:</strong> Registration and submission details are automatically deleted <strong>3 days after winners are announced</strong>. Click any participant for full details or Export CSV above.
                </>
              )}
            </span>
          </div>
        );
      })()}

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Input placeholder="Search name or email..." leftAdornment={<Search size={15} />} value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="input" value={hackathonId} onChange={(e) => setHackathonId(e.target.value)}>
          <option value="all">All my hackathons</option>
          {(events ?? []).map((h) => (
            <option key={h.id} value={h.id}>
              {h.name || "Untitled"}
            </option>
          ))}
        </select>
        <select className="input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">All statuses</option>
          <option value="confirmed">Confirmed</option>
          <option value="checked_in">Checked in</option>
          <option value="pending_approval">Pending approval</option>
          <option value="waitlisted">Waitlisted</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      {isLoading ? (
        <CardSkeleton />
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Users size={22} />} title="No participants found" description="Registrations update live as builders join your hackathons." />
      ) : (
        <DataList
          items={filtered}
          keyExtractor={(r) => r.id}
          onRowClick={(r) => setSelectedReg(r)}
          columns={[
            {
              key: "user",
              header: "Participant",
              cell: (r) => (
                <div>
                  <p className="font-semibold text-slate-900">{r.userName || "Builder"}</p>
                  <p className="text-xs text-slate-500">{r.userEmail}</p>
                  {(r.college || r.userPhone) && (
                    <p className="text-[11px] text-slate-400">
                      {[r.college, r.userPhone].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </div>
              ),
            },
            {
              key: "event",
              header: "Hackathon & Track",
              cell: (r) => (
                <div>
                  <span className="text-xs sm:text-sm font-medium text-slate-700 block">{r.hackathonName}</span>
                  {(r.trackName || r.teamName) && (
                    <span className="text-[11px] text-slate-500">
                      {[r.trackName, r.teamName ? `Team: ${r.teamName}` : null].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </div>
              ),
            },
            {
              key: "status",
              header: "Status",
              cell: (r) => <StatusBadge status={r.status} />,
            },
            {
              key: "date",
              header: "Registered",
              cell: (r) => <span className="text-xs text-slate-500">{formatInZone(toDate(r.createdAt))}</span>,
            },
            {
              key: "actions",
              header: "Actions",
              cell: (r) => (
                <div className="flex items-center gap-1.5 flex-wrap" onClick={(e) => e.stopPropagation()}>
                  <Button size="sm" variant="secondary" onClick={() => setSelectedReg(r)} leftIcon={<Eye size={13} />}>
                    Details
                  </Button>
                  {r.status === "pending_approval" && (
                    <>
                      <Button size="sm" loading={busyId === r.id} onClick={() => void decide(r.id, "approve")} leftIcon={<Check size={13} />}>
                        Approve
                      </Button>
                      <Button size="sm" variant="danger" loading={busyId === r.id} onClick={() => void decide(r.id, "reject")} leftIcon={<X size={13} />}>
                        Reject
                      </Button>
                    </>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      {/* Full Participant Registration, Team & Project Details Modal */}
      <Modal open={!!selectedReg} onClose={() => setSelectedReg(null)} title={selectedReg?.userName || "Participant Details"} maxWidth="max-w-3xl">
        {selectedReg && (
          <div className="space-y-4 text-xs sm:text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <p className="font-semibold text-slate-900">{selectedReg.hackathonName}</p>
                <p className="text-xs text-slate-500">Registered {formatInZone(toDate(selectedReg.createdAt))}</p>
              </div>
              <StatusBadge status={selectedReg.status} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
              <div>
                <span className="text-slate-400 uppercase font-bold block">Email</span>
                <span className="font-semibold text-slate-900 break-all">{selectedReg.userEmail || "—"}</span>
              </div>
              <div>
                <span className="text-slate-400 uppercase font-bold block">Phone / WhatsApp</span>
                <span className="font-semibold text-slate-900">{selectedReg.userPhone || "Not provided"}</span>
              </div>
              <div>
                <span className="text-slate-400 uppercase font-bold block">College / Organization</span>
                <span className="font-semibold text-slate-900">{selectedReg.college || "Not provided"}</span>
              </div>
              <div>
                <span className="text-slate-400 uppercase font-bold block">Team / Mode</span>
                <span className="font-semibold text-slate-900">
                  {selectedReg.teamName
                    ? `${selectedReg.teamName} (${selectedReg.registrationType.replace(/_/g, " ")})`
                    : selectedReg.teamId
                      ? `In Team (${selectedReg.registrationType.replace(/_/g, " ")})`
                      : selectedReg.participationMode === "team"
                        ? "Looking for Team"
                        : "Solo Participant"}
                </span>
              </div>
              <div>
                <span className="text-slate-400 uppercase font-bold block">Preferred Track</span>
                <span className="font-semibold text-slate-900">{selectedReg.trackName || selectedReg.trackId || "Not selected"}</span>
              </div>
              <div>
                <span className="text-slate-400 uppercase font-bold block">Ticket ID</span>
                <span className="font-mono font-semibold text-[#1565D8]">{selectedReg.ticketId || "—"}</span>
              </div>
              {selectedReg.checkedInAt && (
                <div>
                  <span className="text-slate-400 uppercase font-bold block">Checked-In At</span>
                  <span className="font-semibold text-emerald-700">{formatInZone(toDate(selectedReg.checkedInAt))}</span>
                </div>
              )}
              {regDetails?.participantUser?.country && (
                <div>
                  <span className="text-slate-400 uppercase font-bold block">Country</span>
                  <span className="font-semibold text-slate-900">{regDetails.participantUser.country}</span>
                </div>
              )}
              {regDetails?.participantUser?.degree && (
                <div>
                  <span className="text-slate-400 uppercase font-bold block">Degree / Year</span>
                  <span className="font-semibold text-slate-900">
                    {[regDetails.participantUser.degree, regDetails.participantUser.graduationYear].filter(Boolean).join(" · ")}
                  </span>
                </div>
              )}
              {regDetails?.order && (
                <div className="sm:col-span-2">
                  <span className="text-slate-400 uppercase font-bold block">Payment Order</span>
                  <span className="font-semibold text-slate-900">
                    {regDetails.order.tierName ? `${regDetails.order.tierName} · ` : ""}
                    {formatMoney(regDetails.order.total, regDetails.order.currency)}
                    {regDetails.order.gstAmount ? ` (incl. ${formatMoney(regDetails.order.gstAmount, regDetails.order.currency)} GST)` : ""} ·{" "}
                    <span className="font-mono text-xs">{regDetails.order.orderNumber}</span> ({regDetails.order.status})
                  </span>
                </div>
              )}
              {selectedReg.portfolioUrl && (
                <div className="sm:col-span-2">
                  <span className="text-slate-400 uppercase font-bold block">GitHub / Portfolio</span>
                  <a
                    href={selectedReg.portfolioUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#1565D8] font-semibold hover:underline break-all"
                  >
                    {selectedReg.portfolioUrl} <ExternalLink size={12} />
                  </a>
                </div>
              )}
              {(selectedReg.skills?.length ?? 0) > 0 && (
                <div className="sm:col-span-2">
                  <span className="text-slate-400 uppercase font-bold block mb-1">Skills</span>
                  <div className="flex flex-wrap gap-1">
                    {selectedReg.skills!.map((sk) => (
                      <span key={sk} className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 text-[11px] font-medium">
                        {sk}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {selectedReg.answers && Object.keys(selectedReg.answers).length > 0 && (
              <div className="p-4 rounded-2xl bg-[#EEF4FF]/50 border border-[#DCE9FF] space-y-2 text-xs">
                <p className="font-display font-bold text-sm text-slate-900">Registration Form Answers</p>
                {Object.entries(selectedReg.answers).map(([qid, val]) => {
                  const eventObj = (events ?? []).find((e) => e.id === selectedReg.hackathonId);
                  const qLabel = eventObj?.registrationQuestions?.find((q) => q.id === qid)?.label || qid;
                  return (
                    <div key={qid} className="pt-1.5 border-t border-[#DCE9FF]/70 first:border-0 first:pt-0">
                      <span className="text-slate-500 font-semibold block">{qLabel}</span>
                      <span className="text-slate-900 break-words">{val || "—"}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Team Members & Project Submission Details */}
            {loadingDetails ? (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                Loading team and project details...
              </div>
            ) : regDetails && (
              <div className="space-y-4 pt-2 border-t border-slate-200">
                {/* Team & Teammates */}
                <div className="p-4 rounded-2xl bg-[#EEF4FF]/50 border border-[#DCE9FF] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
                      <Users size={15} className="text-[#1565D8]" />
                      {regDetails.team ? `Team: ${regDetails.team.name}` : "Solo Participant"}
                    </p>
                    {regDetails.team && <StatusBadge status={regDetails.team.status} />}
                  </div>
                  {regDetails.members.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {regDetails.members.map((m) => {
                        const initials = (m.displayName || "B")
                          .split(" ")
                          .map((p) => p[0])
                          .join("")
                          .slice(0, 2)
                          .toUpperCase();
                        return (
                          <div key={m.uid} className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white border border-slate-200">
                            {m.photoURL ? (
                              <img
                                src={m.photoURL}
                                alt={m.displayName}
                                referrerPolicy="no-referrer"
                                className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-[#1565D8] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                                {initials}
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1">
                                <span className="font-semibold text-xs text-slate-900 truncate">{m.displayName}</span>
                                {m.isCaptain && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[9px] font-bold shrink-0">
                                    <Crown size={9} /> Lead
                                  </span>
                                )}
                              </div>
                              {m.email && <p className="text-[11px] text-slate-500 truncate">{m.email}</p>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Project Overview, Details, Media & Links */}
                {regDetails.project ? (
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#1565D8] flex items-center gap-1.5">
                          <FileCode2 size={13} /> Project &amp; Submission Details
                        </p>
                        <h3 className="font-display font-bold text-base sm:text-lg text-slate-900 mt-0.5">
                          {regDetails.project.title || "Untitled Project"}
                        </h3>
                        {regDetails.project.tagline && (
                          <p className="text-xs text-slate-600 mt-0.5">{regDetails.project.tagline}</p>
                        )}
                      </div>
                      <StatusBadge status={regDetails.submission?.status || regDetails.project.status || "draft"} />
                    </div>

                    {regDetails.project.demoVideoUrl && (
                      <YouTubePreviewPlayer url={regDetails.project.demoVideoUrl} title={regDetails.project.title} />
                    )}

                    {(regDetails.project.repositoryUrl || regDetails.project.liveUrl || regDetails.project.demoVideoUrl || regDetails.project.documentationUrl) && (
                      <div className="flex flex-wrap gap-2">
                        {safeExternalHref(regDetails.project.liveUrl) && (
                          <a
                            href={safeExternalHref(regDetails.project.liveUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                          >
                            <ExternalLink size={13} /> Live Deployment
                          </a>
                        )}
                        {safeExternalHref(regDetails.project.repositoryUrl) && (
                          <a
                            href={safeExternalHref(regDetails.project.repositoryUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                          >
                            <Github size={13} /> GitHub Repo <ExternalLink size={11} />
                          </a>
                        )}
                        {safeExternalHref(regDetails.project.demoVideoUrl) && (
                          <a
                            href={safeExternalHref(regDetails.project.demoVideoUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                          >
                            <Youtube size={13} /> Watch on YouTube <ExternalLink size={11} />
                          </a>
                        )}
                        {safeExternalHref(regDetails.project.documentationUrl) && (
                          <a
                            href={safeExternalHref(regDetails.project.documentationUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1565D8] text-white text-xs font-semibold hover:bg-[#1254B8]"
                          >
                            <Presentation size={13} /> PPTX Link <ExternalLink size={11} />
                          </a>
                        )}
                      </div>
                    )}

                    {(regDetails.project.technologies?.length ?? 0) > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-xs font-bold text-slate-700 flex items-center gap-1">
                          <FileCode2 size={12} className="text-[#1565D8]" /> Technologies Used
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {regDetails.project.technologies.map((tech) => (
                            <span key={tech} className="px-2.5 py-0.5 rounded-lg bg-white border border-[#B3D1FF] text-[#1565D8] text-[11px] font-semibold">
                              {tech}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {regDetails.project.description && (
                      <div className="rounded-xl bg-white border border-slate-200 p-3.5 text-xs">
                        <Markdown content={regDetails.project.description} />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                    Participant has not started a project draft for this hackathon yet.
                  </div>
                )}
              </div>
            )}

            {selectedReg.status === "pending_approval" && (
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <Button
                  size="sm"
                  variant="danger"
                  loading={busyId === selectedReg.id}
                  onClick={() => void decide(selectedReg.id, "reject").then((ok) => { if (ok) setSelectedReg(null); })}
                  leftIcon={<X size={13} />}
                >
                  Reject
                </Button>
                <Button
                  size="sm"
                  loading={busyId === selectedReg.id}
                  onClick={() => void decide(selectedReg.id, "approve").then((ok) => { if (ok) setSelectedReg(null); })}
                  leftIcon={<Check size={13} />}
                >
                  Approve Participant
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* QR Scanner & Check-In Modal */}
      <Modal open={scanOpen} onClose={() => setScanOpen(false)} title="Attendee QR Check-In" maxWidth="max-w-md">
        <div className="space-y-4">
          <div className="relative rounded-2xl overflow-hidden bg-slate-900 aspect-video flex items-center justify-center">
            <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            {cameraError && (
              <p className="absolute inset-0 flex items-center justify-center p-4 text-center text-xs text-slate-200 bg-slate-900/80">
                {cameraError}
              </p>
            )}
          </div>

          {lastCheckIn && (
            <div className="rounded-xl p-3.5 bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-0.5">
              <p className="font-bold">
                {lastCheckIn.alreadyCheckedIn ? "Already Checked In" : "Successfully Checked In ✓"}
              </p>
              <p>
                <strong>{lastCheckIn.attendeeName}</strong> · <span className="font-mono">{lastCheckIn.ticketNumber}</span>
              </p>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitCheckIn(manualCode);
            }}
            className="flex items-end gap-2"
          >
            <div className="flex-1">
              <Input
                label="Or enter Ticket Number / Code"
                placeholder="e.g. TKT-..."
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
              />
            </div>
            <Button type="submit" loading={scanning}>
              Verify
            </Button>
          </form>
        </div>
      </Modal>
    </div>
  );
}

export default function OrganizerParticipantsPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <ParticipantsInner />
    </Suspense>
  );
}
