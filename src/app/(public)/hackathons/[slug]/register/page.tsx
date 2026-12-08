"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { collection, doc, query, where } from "firebase/firestore";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  ShieldCheck,
  Tag,
  Sparkles,
  Calendar,
  AlertCircle,
  UploadCloud,
  User,
  Users,
  Mail,
  KeyRound,
  Plus,
  PartyPopper,
  Bell,
  FileCode2,
  Award,
  Ticket,
} from "lucide-react";
import { clientDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/components/providers/AuthProvider";
import { useHackathonBySlug } from "@/lib/data/hooks";
import { useLiveDoc, useLiveQuery } from "@/lib/data/live";
import { api, ApiClientError } from "@/lib/api-client";
import { openRazorpayCheckout } from "@/lib/payments/checkout";
import { uploadToStorage } from "@/lib/storage/upload";
import { formatMoney } from "@/lib/domain/money";
import { formatInZone, toDate } from "@/lib/domain/dates";
import { isRegistrationOpenAt } from "@/lib/domain/status";
import {
  Button,
  CopyButton,
  Countdown,
  EmptyState,
  Input,
  NotConfigured,
  Select,
  Skeleton,
  StatusBadge,
  Textarea,
  useToast,
} from "@/components/ui";
import { QrDisplay } from "@/components/payments/QrDisplay";
import type { Registration, Team, TicketTier } from "@/types";
import type { TicketDoc } from "@/types/commerce";

type RegApiResponse = {
  requiresPayment: boolean;
  status: string;
  registrationId?: string;
  ticketId?: string;
  orderId?: string;
  razorpayOrderId?: string;
  amount?: number;
  discount?: number;
  subtotal?: number;
  currency?: string;
  keyId?: string;
  devBypass?: boolean;
};

export default function RegisterHackathonPage() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug;
  const toast = useToast();
  const { firebaseUser, user, loading: authLoading, notConfigured } = useAuth();

  const { data: hackRows, isLoading: hackLoading } = useHackathonBySlug(slug);
  const hackathon = hackRows?.[0];

  const { data: rawTiers } = useLiveQuery<TicketTier>(
    ["tiers-public"],
    hackathon?.id ? () => query(collection(clientDb(), COLLECTIONS.TICKET_TIERS), where("isPublic", "==", true)) : null
  );
  const tiers = useMemo(() => {
    if (!rawTiers || !hackathon?.id) return undefined;
    return rawTiers
      .filter((t) => t.hackathonId === hackathon.id)
      .sort((a, b) => ((a as { order?: number }).order ?? 0) - ((b as { order?: number }).order ?? 0));
  }, [rawTiers, hackathon?.id]);

  const regId = hackathon?.id && firebaseUser?.uid ? `${hackathon.id}_${firebaseUser.uid}` : null;
  const { data: existingReg } = useLiveDoc<Registration>(
    ["registration", regId],
    regId ? () => doc(clientDb(), COLLECTIONS.REGISTRATIONS, regId) : null
  );
  const ticketId = existingReg?.ticketId;
  const { data: myTicket } = useLiveDoc<TicketDoc>(
    ["ticket", ticketId ?? null],
    ticketId ? () => doc(clientDb(), COLLECTIONS.TICKETS, ticketId) : null
  );

  // Live team & secret invite code when registered participant is in a team
  const teamId = existingReg?.teamId;
  const { data: myTeam } = useLiveDoc<Team>(
    ["reg-team", teamId ?? null],
    teamId ? () => doc(clientDb(), COLLECTIONS.TEAMS, teamId) : null
  );
  const { data: myTeamMeta } = useLiveDoc<{ inviteCode?: string }>(
    ["reg-team-meta", teamId ?? null],
    teamId ? () => doc(clientDb(), COLLECTIONS.TEAMS, teamId, "private", "meta") : null
  );

  // Registration form fields (pre-filled from user profile)
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [college, setCollege] = useState("");
  const [participationMode, setParticipationMode] = useState<"solo" | "team">("solo");

  const [selectedTierId, setSelectedTierId] = useState<string>("");
  const [selectedTrackId, setSelectedTrackId] = useState<string>("");
  const [inviteCode, setInviteCode] = useState<string>("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [couponInput, setCouponInput] = useState("");
  const [couponState, setCouponState] = useState<{ ok: boolean; discount: number; total: number; reason?: string } | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [devCheckout, setDevCheckout] = useState<RegApiResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Inline post-registration team setup & invite states
  const [quickTeamMode, setQuickTeamMode] = useState<"create" | "join">("create");
  const [newTeamName, setNewTeamName] = useState("");
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [teamBusy, setTeamBusy] = useState(false);

  useEffect(() => {
    if (user || firebaseUser) {
      setFullName((prev) => prev || user?.displayName || firebaseUser?.displayName || "");
      setCollege((prev) => prev || user?.college || user?.organization || "");
    }
  }, [user, firebaseUser]);

  const activeTier = useMemo(() => {
    if (!tiers?.length) return undefined;
    return tiers.find((t) => t.id === selectedTierId) ?? tiers[0];
  }, [tiers, selectedTierId]);

  if (notConfigured) {
    return (
      <div className="w-full max-w-7xl 3xl:max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-10">
        <NotConfigured service="Firebase" />
      </div>
    );
  }

  if (hackLoading || authLoading) {
    return (
      <div className="w-full max-w-7xl 3xl:max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-10 space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    );
  }

  if (!hackathon) {
    return (
      <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-12">
        <EmptyState
          title="Hackathon not found"
          description="This hackathon may not be approved yet or the link might be incorrect."
          action={<Button href="/hackathons">Browse hackathons</Button>}
        />
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-12">
        <div className="card border-2 border-[#1565D8]/45 p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#EEF4FF] text-[#1565D8] flex items-center justify-center mx-auto">
            <Sparkles size={24} />
          </div>
          <h1 className="font-display font-bold text-2xl text-slate-900">Sign in to register</h1>
          <p className="text-sm text-slate-600">
            Log in or create a free account to register for <strong>{hackathon.name}</strong> — you&apos;ll come right back to this registration form immediately after signing in.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Button size="lg" href={`/login?next=${encodeURIComponent(`/hackathons/${slug}/register`)}`}>
              Log in &amp; Register
            </Button>
            <Button size="lg" variant="secondary" href={`/signup?next=${encodeURIComponent(`/hackathons/${slug}/register`)}`}>
              Create Account
            </Button>
          </div>
        </div>
      </div>
    );
  }

  async function handleQuickCreateTeam(e: React.FormEvent) {
    e.preventDefault();
    if (!hackathon || !newTeamName.trim()) return;
    setTeamBusy(true);
    try {
      await api("/api/teams/create", {
        method: "POST",
        body: {
          hackathonId: hackathon.id,
          name: newTeamName.trim(),
          skills: user?.skills ?? [],
          isLookingForMembers: true,
        },
      });
      setNewTeamName("");
      toast.success("Team created!", "Share your invite code or email teammates right below.");
    } catch (err) {
      toast.error("Couldn't create team", err instanceof Error ? err.message : undefined);
    } finally {
      setTeamBusy(false);
    }
  }

  async function handleQuickJoinTeam(e: React.FormEvent) {
    e.preventDefault();
    if (!joinCodeInput.trim()) return;
    setTeamBusy(true);
    try {
      await api("/api/teams/join", {
        method: "POST",
        body: { inviteCode: joinCodeInput.trim().toUpperCase() },
      });
      setJoinCodeInput("");
      toast.success("Joined team!", "Your registration is now synced with your team.");
    } catch (err) {
      toast.error("Couldn't join team", err instanceof Error ? err.message : undefined);
    } finally {
      setTeamBusy(false);
    }
  }

  async function handleSendTeamInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!teamId || !inviteEmail.trim()) return;
    setTeamBusy(true);
    try {
      await api(`/api/teams/${teamId}/invite`, { method: "POST", body: { email: inviteEmail.trim() } });
      toast.success("Teammate invited!", `Invite sent to ${inviteEmail.trim()}`);
      setInviteEmail("");
    } catch (err) {
      toast.error("Couldn't invite teammate", err instanceof Error ? err.message : undefined);
    } finally {
      setTeamBusy(false);
    }
  }

  const regOpen = isRegistrationOpenAt(hackathon);

  // ── CONFIRMED / ALREADY REGISTERED CELEBRATION & NEXT-STEPS VIEW ──
  if (
    existingReg &&
    ["confirmed", "checked_in", "pending_approval", "waitlisted"].includes(existingReg.status)
  ) {
    const isConfirmed = existingReg.status === "confirmed" || existingReg.status === "checked_in";
    const inviteShareUrl =
      typeof window !== "undefined" && myTeamMeta?.inviteCode
        ? `${window.location.origin}/dashboard/teams?code=${encodeURIComponent(myTeamMeta.inviteCode)}`
        : "";

    return (
      <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-8 space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Status + QR Check-in Pass + Navigation */}
          <div className="lg:col-span-5 card border-2 border-[#1565D8]/45 p-6 sm:p-7 space-y-6">
            <div className="text-center space-y-2.5">
              <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                {isConfirmed ? <PartyPopper size={30} /> : <CheckCircle2 size={30} />}
              </div>
              <div>
                <StatusBadge status={existingReg.status} />
              </div>
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-900">
                {isConfirmed ? `Congratulations! You're in!` : hackathon.name}
              </h1>
              <p className="text-sm text-slate-600">
                {isConfirmed
                  ? `You are officially registered for ${hackathon.name}. Confirmation triggered for ${existingReg.userEmail || firebaseUser.email}.`
                  : existingReg.status === "waitlisted"
                    ? "You are on the priority waitlist. We'll notify and email you automatically if a spot opens."
                    : "Your registration application is with the organizer. You'll receive your QR pass once approved."}
              </p>
            </div>

            {myTicket && (
              <div className="p-5 rounded-2xl bg-[#F8FAFC] border border-slate-200 flex flex-col sm:flex-row items-center justify-center gap-5">
                <QrDisplay value={myTicket.qrCode} size={150} />
                <div className="text-center sm:text-left text-xs space-y-1.5">
                  <span className="badge-blue">Official QR Check-In Pass</span>
                  <p className="font-mono font-bold text-base text-[#1565D8]">{myTicket.ticketNumber}</p>
                  <p className="font-semibold text-sm text-slate-900">{myTicket.attendeeName}</p>
                  <p className="text-slate-500">{myTicket.tierName}</p>
                  {existingReg.trackName && <p className="text-slate-600">Track: <strong>{existingReg.trackName}</strong></p>}
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2.5 justify-center pt-1">
              <Button href={`/hackathons/${hackathon.slug}`}>Open Hackathon Page</Button>
              <Button variant="secondary" href="/dashboard/teams">
                Manage Teams
              </Button>
              <Button variant="secondary" href="/dashboard/tickets">
                My Tickets
              </Button>
            </div>
          </div>

          {/* Right Column: Team Setup + Next Steps */}
          <div className="lg:col-span-7 space-y-6">
            {isConfirmed && (hackathon.maxTeamSize ?? 4) > 1 && (
              <div className="card border-2 border-[#DCE9FF] bg-[#EEF4FF]/50 p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
                    <Users size={17} className="text-[#1565D8]" /> Team Setup &amp; Invites
                  </h2>
                  <span className="text-xs font-semibold text-slate-500">
                    Team size: {hackathon.minTeamSize ?? 1}–{hackathon.maxTeamSize ?? 4}
                  </span>
                </div>

                {myTeam ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-3.5 rounded-xl border border-slate-200">
                      <div>
                        <p className="font-display font-bold text-sm text-slate-900">{myTeam.name}</p>
                        <p className="text-xs text-slate-500">
                          {myTeam.memberIds.length}/{myTeam.maxSize} members joined
                        </p>
                      </div>
                      <StatusBadge status={myTeam.status} />
                    </div>

                    {myTeamMeta?.inviteCode && (
                      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-xs">
                        <div>
                          <span className="text-slate-500 mr-1.5">Team Invite Code:</span>
                          <span className="font-mono font-bold text-sm text-[#1565D8] tracking-wider">{myTeamMeta.inviteCode}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <CopyButton value={myTeamMeta.inviteCode} label="Copy Code" />
                          {inviteShareUrl && <CopyButton value={inviteShareUrl} label="Copy Link" />}
                        </div>
                      </div>
                    )}

                    {myTeam.memberIds.length < myTeam.maxSize && (
                      <form onSubmit={handleSendTeamInvite} className="flex flex-col sm:flex-row gap-2">
                        <div className="flex-1">
                          <Input
                            type="email"
                            required
                            placeholder="Invite teammate by email (e.g. friend@college.edu)"
                            leftAdornment={<Mail size={14} />}
                            value={inviteEmail}
                            onChange={(e) => setInviteEmail(e.target.value)}
                          />
                        </div>
                        <Button type="submit" loading={teamBusy}>
                          Send Invite
                        </Button>
                      </form>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setQuickTeamMode("create")}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                          quickTeamMode === "create"
                            ? "bg-[#1565D8] text-white border-[#1565D8]"
                            : "bg-white text-slate-600 border-slate-200"
                        }`}
                      >
                        Create a Team
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuickTeamMode("join")}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                          quickTeamMode === "join"
                            ? "bg-[#1565D8] text-white border-[#1565D8]"
                            : "bg-white text-slate-600 border-slate-200"
                        }`}
                      >
                        Join with Code
                      </button>
                    </div>

                    {quickTeamMode === "create" ? (
                      <form onSubmit={handleQuickCreateTeam} className="flex flex-col sm:flex-row gap-2">
                        <div className="flex-1">
                          <Input
                            required
                            placeholder="Enter your team name (e.g. Neural Ninjas)"
                            value={newTeamName}
                            onChange={(e) => setNewTeamName(e.target.value)}
                          />
                        </div>
                        <Button type="submit" loading={teamBusy} leftIcon={<Plus size={14} />}>
                          Create Team
                        </Button>
                      </form>
                    ) : (
                      <form onSubmit={handleQuickJoinTeam} className="flex flex-col sm:flex-row gap-2">
                        <div className="flex-1">
                          <Input
                            required
                            placeholder="Enter 8-character team invite code"
                            leftAdornment={<KeyRound size={14} />}
                            value={joinCodeInput}
                            onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                          />
                        </div>
                        <Button type="submit" loading={teamBusy}>
                          Join Team
                        </Button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="card border-2 border-slate-200 p-5 sm:p-6 space-y-3">
              <h2 className="font-display font-bold text-base text-slate-900">What Happens Next</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {[
                  {
                    step: "1",
                    title: "Form or Invite Teammates",
                    desc: "Create a team above or manage invites & team chat anytime.",
                    icon: Users,
                    href: "/dashboard/teams",
                  },
                  {
                    step: "2",
                    title: "Follow Live Organizer Updates",
                    desc: "Announcements, rules, and Q&A sync live in real time.",
                    icon: Bell,
                    href: `/hackathons/${hackathon.slug}`,
                  },
                  {
                    step: "3",
                    title: "Build & Submit Your Project",
                    desc: "Upload your GitHub repo, live demo, and pitch before deadline.",
                    icon: FileCode2,
                    href: "/dashboard/submissions",
                  },
                  {
                    step: "4",
                    title: "QR Check-In & Certificate",
                    desc: "Use your QR ticket at check-in and download verified certificates.",
                    icon: Award,
                    href: "/dashboard/certificates",
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.step}
                      href={item.href}
                      className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-[#1565D8]/50 transition-colors flex items-start gap-3"
                    >
                      <div className="w-8 h-8 rounded-lg bg-[#EEF4FF] text-[#1565D8] flex items-center justify-center shrink-0">
                        <Icon size={15} />
                      </div>
                      <div>
                        <p className="font-bold text-slate-900">
                          {item.step}. {item.title}
                        </p>
                        <p className="text-slate-500 mt-0.5 leading-relaxed">{item.desc}</p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  async function validateCoupon() {
    if (!couponInput.trim() || !activeTier || !hackathon) return;
    setCheckingCoupon(true);
    try {
      const r = await api<{ ok: boolean; discount: number; total: number; reason?: string }>(
        `/api/coupons/validate?hackathonId=${encodeURIComponent(hackathon.id)}&code=${encodeURIComponent(
          couponInput.trim()
        )}&tierId=${encodeURIComponent(activeTier.id)}`
      );
      setCouponState(r);
      if (r.ok) toast.success("Coupon applied!", `Saved ${formatMoney(r.discount)}`);
      else toast.error("Invalid coupon", r.reason);
    } catch (e) {
      toast.error("Couldn't validate coupon", e instanceof Error ? e.message : undefined);
    } finally {
      setCheckingCoupon(false);
    }
  }

  async function handleFileAnswer(questionId: string, file: File) {
    if (!hackathon || !firebaseUser) return;
    try {
      const res = await uploadToStorage(
        `registrations/${hackathon.id}/${firebaseUser.uid}/${questionId}_${file.name}`,
        file,
        { maxMb: 10, accept: ["image/", "application/pdf"] }
      );
      setAnswers((a) => ({ ...a, [questionId]: res.url }));
      toast.success("File uploaded");
    } catch (e) {
      toast.error("Upload failed", e instanceof Error ? e.message : undefined);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!hackathon) return;
    setError(null);
    setSubmitting(true);
    try {
      const resp = await api<RegApiResponse>("/api/registrations", {
        method: "POST",
        body: {
          hackathonId: hackathon.id,
          tierId: activeTier?.id,
          couponCode: couponState?.ok ? couponInput.trim() : undefined,
          inviteCode: inviteCode.trim() || undefined,
          trackId: selectedTrackId || undefined,
          fullName: fullName.trim() || undefined,
          phone: phone.trim() || undefined,
          college: college.trim() || undefined,
          participationMode,
          answers,
        },
      });

      if (!resp.requiresPayment) {
        toast.success("🎉 Congratulations! You're registered!");
        return;
      }

      if (resp.devBypass) {
        setDevCheckout(resp);
        return;
      }

      const rzp = await openRazorpayCheckout({
        key: resp.keyId!,
        amount: resp.amount!,
        currency: resp.currency || "INR",
        description: `${hackathon.name} — ${activeTier?.name ?? "Registration"}`,
        orderId: resp.razorpayOrderId!,
        prefill: {
          name: fullName.trim() || user?.displayName || firebaseUser?.displayName || undefined,
          email: firebaseUser?.email || undefined,
          contact: phone.trim() || undefined,
        },
      });

      await api("/api/payments/verify", {
        method: "POST",
        body: {
          orderId: resp.orderId,
          razorpayOrderId: rzp.razorpay_order_id,
          razorpayPaymentId: rzp.razorpay_payment_id,
          razorpaySignature: rzp.razorpay_signature,
        },
      });
      toast.success("🎉 Payment verified & ticket issued!");
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "not_configured") {
        setError("Payments aren't configured yet. Add Razorpay keys or enable PAYMENTS_DEV_BYPASS=true in .env.local.");
      } else {
        setError(err instanceof Error ? err.message : "Could not complete registration.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function completeDevPayment() {
    if (!devCheckout?.orderId) return;
    setSubmitting(true);
    try {
      await api("/api/payments/verify", {
        method: "POST",
        body: { orderId: devCheckout.orderId, devBypass: true },
      });
      setDevCheckout(null);
      toast.success("🎉 Payment verified & registration confirmed!");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Dev verification failed.");
    } finally {
      setSubmitting(false);
    }
  }

  const displaySubtotal = activeTier?.price ?? 0;
  const displayTotal = couponState?.ok ? couponState.total : displaySubtotal;

  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-8 space-y-5">
      <div className="card border-2 border-[#1565D8]/45 px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="space-y-1.5">
          <Link
            href={`/hackathons/${hackathon.slug}`}
            className="btn-secondary btn-sm !min-h-[32px] !px-3 w-fit"
          >
            <ArrowLeft size={14} /> Back to {hackathon.name}
          </Link>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-900">Register for {hackathon.name}</h1>
          <p className="text-xs sm:text-sm font-medium text-slate-500 flex items-center gap-1.5">
            <Calendar size={14} className="text-[#1565D8]" /> Closes {formatInZone(toDate(hackathon.registrationCloseDate), hackathon.eventTimezone)}
          </p>
        </div>
        <Countdown target={hackathon.registrationCloseDate} prefix="Closes in" />
      </div>

      {!regOpen ? (
        <div className="card border-2 border-slate-200 p-8 text-center space-y-2">
          <p className="font-display font-bold text-base text-slate-900">Registration has closed</p>
          <p className="text-xs text-slate-600">The registration deadline for this hackathon has passed.</p>
        </div>
      ) : devCheckout ? (
        <div className="card border-2 border-amber-300 bg-amber-50 p-6 space-y-4">
          <p className="text-base font-bold text-amber-900">Test Payment Checkout (Dev Mode)</p>
          <p className="text-sm text-amber-800">
            Seat reserved for 15 minutes. Amount: <strong>{formatMoney(devCheckout.amount ?? 0)}</strong>.
          </p>
          <div className="flex gap-3">
            <Button onClick={completeDevPayment} loading={submitting} leftIcon={<Sparkles size={15} />}>
              Complete Test Payment
            </Button>
            <Button variant="secondary" onClick={() => setDevCheckout(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: Full Horizontal Multi-Column Participant Form */}
          <div className="lg:col-span-8 card border-2 border-slate-200 p-5 sm:p-7 space-y-6">
            <div className="space-y-4">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#1565D8]">1. Participant Details</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Full Name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                />
                <Input
                  label="Account Email"
                  value={firebaseUser.email || ""}
                  disabled
                />
                <Input
                  label="Phone / WhatsApp"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                />
                <Input
                  label="College / Company"
                  required
                  value={college}
                  onChange={(e) => setCollege(e.target.value)}
                  placeholder="e.g. Anna University / Startup"
                />
              </div>
            </div>

            {(hackathon.maxTeamSize ?? 4) > 1 && (
              <div className="space-y-3 pt-4 border-t border-slate-100">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#1565D8]">2. Participation Mode</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {[
                    { id: "solo" as const, title: "Solo Builder", sub: "Compete solo (or form a team later)", icon: User },
                    { id: "team" as const, title: "With a Team", sub: `Create or invite up to ${hackathon.maxTeamSize ?? 4} members`, icon: Users },
                  ].map((opt) => {
                    const selected = participationMode === opt.id;
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setParticipationMode(opt.id)}
                        className={`p-4 rounded-2xl border-2 text-left transition-all duration-200 cursor-pointer flex items-center justify-between gap-3 active:scale-[0.98] ${
                          selected
                            ? "border-[#1565D8] bg-gradient-to-br from-[#EEF4FF] via-white to-[#E0EDFF] shadow-[0_10px_22px_-8px_rgba(21,101,216,0.35)] -translate-y-0.5"
                            : "border-slate-200 bg-white hover:border-[#1565D8]/60 hover:bg-[#F8FAFF] hover:-translate-y-0.5 hover:shadow-sm"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                              selected
                                ? "bg-gradient-to-br from-[#1565D8] to-[#0284C7] text-white shadow-sm"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            <Icon size={18} />
                          </div>
                          <div className="min-w-0">
                            <p className="font-display font-extrabold text-sm text-slate-900">{opt.title}</p>
                            <p className="text-[11px] font-medium text-slate-500 mt-0.5 truncate">{opt.sub}</p>
                          </div>
                        </div>
                        <span
                          className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-all ${
                            selected ? "bg-[#1565D8] border-[#1565D8] text-white scale-105" : "border-slate-300 bg-white"
                          }`}
                        >
                          {selected && <CheckCircle2 size={13} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {((hackathon.tracks?.length ?? 0) > 0 || (hackathon.registrationQuestions?.length ?? 0) > 0 || hackathon.visibility === "invite_only") && (
              <div className="space-y-4 pt-4 border-t border-slate-100">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#1565D8]">3. Track &amp; Organizer Questions</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {hackathon.visibility === "invite_only" && (
                    <Input
                      label="Event Invite Code"
                      required
                      placeholder="Enter invite code"
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                    />
                  )}
                  {(hackathon.tracks?.length ?? 0) > 0 && (
                    <Select label="Preferred Track (optional)" value={selectedTrackId} onChange={(e) => setSelectedTrackId(e.target.value)}>
                      <option value="">Decide later</option>
                      {hackathon.tracks!.map((tr) => (
                        <option key={tr.id} value={tr.id}>
                          {tr.name}
                        </option>
                      ))}
                    </Select>
                  )}
                  {(hackathon.registrationQuestions ?? []).map((q) => (
                    <div key={q.id} className={q.type === "textarea" ? "sm:col-span-2" : ""}>
                      {q.type === "textarea" ? (
                        <Textarea
                          label={q.label}
                          required={q.required}
                          value={answers[q.id] ?? ""}
                          onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                        />
                      ) : q.type === "select" ? (
                        <Select
                          label={q.label}
                          required={q.required}
                          value={answers[q.id] ?? ""}
                          onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                        >
                          <option value="">Select an option</option>
                          {(q.options ?? []).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </Select>
                      ) : q.type === "file" ? (
                        <div className="form-field">
                          <span className="label">
                            {q.label} {q.required && <span className="text-red-500">*</span>}
                          </span>
                          <label className="flex items-center gap-3 p-3.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 cursor-pointer text-xs font-semibold text-slate-700 hover:border-[#1565D8]">
                            <UploadCloud size={17} className="text-[#1565D8]" />
                            <span>{answers[q.id] ? "File uploaded ✓ (click to replace)" : "Upload PDF or Image (≤ 10 MB)"}</span>
                            <input
                              type="file"
                              accept="image/*,application/pdf"
                              className="sr-only"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) void handleFileAnswer(q.id, f);
                              }}
                            />
                          </label>
                        </div>
                      ) : (
                        <Input
                          label={q.label}
                          type={q.type === "url" ? "url" : "text"}
                          required={q.required}
                          value={answers[q.id] ?? ""}
                          onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT: Sticky Ticket Pass & Confirm Registration Panel */}
          <div className="lg:col-span-4 lg:sticky lg:top-24 card border-2 border-[#1565D8] p-5 sm:p-6 space-y-5 shadow-md">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#1565D8]">Registration Summary</p>
              <h2 className="font-display font-bold text-lg text-slate-900 mt-1">{hackathon.name}</h2>
            </div>

            {!hackathon.isFree && (tiers?.length ?? 0) > 0 && (
              <div className="space-y-2">
                <span className="label">Select Ticket Tier *</span>
                <div className="space-y-2">
                  {tiers!.map((t) => {
                    const selected = activeTier?.id === t.id;
                    const remaining = t.capacity != null ? Math.max(0, t.capacity - (t.sold ?? 0) - (t.reserved ?? 0)) : null;
                    const soldOut = remaining === 0;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        disabled={soldOut}
                        onClick={() => {
                          setSelectedTierId(t.id);
                          setCouponState(null);
                        }}
                        className={`w-full p-4 rounded-2xl border-2 text-left flex items-center justify-between gap-3 transition-all duration-200 cursor-pointer active:scale-[0.98] ${
                          selected
                            ? "border-[#1565D8] bg-gradient-to-r from-[#EEF4FF] via-white to-[#E0EDFF] shadow-[0_8px_20px_-6px_rgba(21,101,216,0.3)]"
                            : "border-slate-200 bg-white hover:border-[#1565D8]/60 hover:bg-[#F8FAFF]"
                        } disabled:opacity-50`}
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                              selected ? "bg-gradient-to-br from-[#1565D8] to-[#0284C7] text-white" : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            <Ticket size={16} />
                          </div>
                          <div>
                            <p className="font-display font-extrabold text-sm text-slate-900">{t.name}</p>
                            {t.description && <p className="text-xs text-slate-500">{t.description}</p>}
                            {remaining !== null && <p className="text-[11px] font-bold text-slate-500 mt-0.5">{soldOut ? "Sold out" : `${remaining} left`}</p>}
                          </div>
                        </div>
                        <span className="font-display font-extrabold text-base px-3 py-1 rounded-xl bg-white border border-[#B3D1FF] text-[#1565D8] tabular-nums shadow-xs">
                          {t.price === 0 ? "Free" : formatMoney(t.price)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {!hackathon.isFree && activeTier && activeTier.price > 0 && (
              <div className="flex gap-2 items-end">
                <div className="flex-1">
                  <Input
                    label="Coupon Code (optional)"
                    placeholder="EARLY20"
                    leftAdornment={<Tag size={15} />}
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  />
                </div>
                <Button variant="secondary" type="button" onClick={validateCoupon} loading={checkingCoupon}>
                  Apply
                </Button>
              </div>
            )}

            {error && (
              <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="p-4 rounded-2xl bg-[#EEF4FF]/60 border border-[#B3D1FF] space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                <span>Total Due</span>
                <span className="font-display text-xl text-[#1565D8]">
                  {hackathon.isFree || displayTotal === 0 ? "Free" : formatMoney(displayTotal)}
                </span>
              </div>
              {couponState?.ok && (
                <p className="text-xs text-emerald-700 font-semibold">Saved {formatMoney(couponState.discount)} with coupon</p>
              )}
              <p className="text-[11px] text-slate-600 flex items-center gap-1.5 pt-1">
                <ShieldCheck size={14} className="text-[#1565D8] shrink-0" />
                <span>Instant QR check-in pass &amp; confirmation email</span>
              </p>
            </div>

            <Button
              type="submit"
              size="lg"
              className="w-full"
              loading={submitting}
              leftIcon={hackathon.isFree || displayTotal === 0 ? <CheckCircle2 size={18} /> : <CreditCard size={18} />}
              rightIcon={<ArrowRight size={17} />}
            >
              {hackathon.isFree || displayTotal === 0 ? "Confirm Registration" : `Pay ${formatMoney(displayTotal)} & Register`}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
