"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  Calendar,
  AlertCircle,
  UploadCloud,
  User,
  Users,
  Mail,
  Plus,
  PartyPopper,
  Bell,
  FileCode2,
  Award,
  Crown,
  Clock,
  Check,
  Ticket,
  Github,
  Youtube,
  Presentation,
  X,
  ExternalLink,
  Eye,
  Rocket,
  Send,
  Globe,
  Lock,
  KeyRound,
} from "lucide-react";
import { clientDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/components/providers/AuthProvider";
import { useHackathonBySlug } from "@/lib/data/hooks";
import { useLiveDoc, useLiveQuery } from "@/lib/data/live";
import { api, ApiClientError } from "@/lib/api-client";
import { openRazorpayCheckout } from "@/lib/payments/checkout";
import { computeRegistrationFeeBreakdown } from "@/lib/payments/pricing";
import {
  CURRENCY_MAP,
  SUPPORTED_CURRENCIES,
  convertInrPaiseToCurrency,
  type SupportedCurrency,
} from "@/lib/payments/currencies";
import { uploadToStorage } from "@/lib/storage/upload";
import { formatMoney } from "@/lib/domain/money";
import { formatInZone, toDate, toMillis } from "@/lib/domain/dates";
import { isRegistrationOpenAt, isSubmissionOpenAt } from "@/lib/domain/status";
import { MarkdownEditor } from "@/components/common/MarkdownEditor";
import { ProjectShowcaseView } from "@/components/hackathons/ProjectSubmissionPreview";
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
import type { Project, Registration, SubmissionWithMeta, Team, TicketTier } from "@/types";

const PRIMARY_BTN_CLS =
  "!rounded-2xl !bg-gradient-to-r !from-[#1565D8] !via-[#0284C7] !to-[#2563EB] !text-white !font-bold !border-0 !shadow-[0_10px_24px_-6px_rgba(21,101,216,0.45)] hover:!shadow-[0_14px_28px_-6px_rgba(21,101,216,0.58)] hover:!-translate-y-0.5 active:!scale-[0.98] !transition-all !duration-200";
const PREVIEW_BTN_CLS =
  "!rounded-2xl !bg-gradient-to-r !from-emerald-600 !via-teal-600 !to-sky-600 !text-white !font-bold !border-0 !shadow-[0_10px_24px_-6px_rgba(5,150,105,0.45)] hover:!shadow-[0_14px_28px_-6px_rgba(5,150,105,0.58)] hover:!-translate-y-0.5 active:!scale-[0.98] !transition-all !duration-200";
const SECONDARY_BTN_CLS =
  "!rounded-2xl !border-slate-200 !font-semibold hover:!border-[#1565D8]/45 hover:!bg-[#EEF4FF]/60 hover:!-translate-y-0.5 active:!scale-[0.98] !transition-all !duration-200";

function extractStorySection(markdown: string, heading: string): string {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`^##\\s+${escaped}\\s*\\n([\\s\\S]*?)(?=^##\\s+|(?![\\s\\S]))`, "im");
  const m = markdown.match(re);
  return m?.[1]?.trim() ?? "";
}

const SUGGESTED_TECHS = [
  "React",
  "Next.js",
  "TypeScript",
  "Python",
  "Firebase",
  "Tailwind CSS",
  "Node.js",
  "AI / ML",
  "OpenAI",
  "PostgreSQL",
  "MongoDB",
  "Flutter",
  "Docker",
];

type TeamMemberSummary = {
  uid: string;
  displayName: string;
  photoURL: string | null;
  email: string | null;
  isCaptain: boolean;
};

type TeamInviteSummary = {
  id: string;
  inviteeEmail: string;
  status: string;
};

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
    ["tiers-public", hackathon?.id ?? null],
    hackathon?.id
      ? () =>
          query(
            collection(clientDb(), COLLECTIONS.TICKET_TIERS),
            where("hackathonId", "==", hackathon.id),
            where("isPublic", "==", true)
          )
      : null
  );
  const tiers = useMemo(() => {
    if (!rawTiers || !hackathon?.id) return undefined;
    return rawTiers
      .filter((t) => t.hackathonId === hackathon.id)
      .sort((a, b) => ((a as { order?: number }).order ?? 0) - ((b as { order?: number }).order ?? 0));
  }, [rawTiers, hackathon?.id]);

  const regId = hackathon?.id && firebaseUser?.uid ? `${hackathon.id}_${firebaseUser.uid}` : null;
  const { data: myRegs } = useLiveQuery<Registration>(
    ["my-regs", firebaseUser?.uid ?? null],
    firebaseUser?.uid
      ? () => query(collection(clientDb(), COLLECTIONS.REGISTRATIONS), where("userId", "==", firebaseUser.uid))
      : null
  );
  const [confirmedFallback, setConfirmedFallback] = useState<Partial<Registration> | null>(null);
  const liveReg = useMemo(
    () => (hackathon?.id ? myRegs?.find((r) => r.hackathonId === hackathon.id) ?? null : null),
    [myRegs, hackathon?.id]
  );
  const existingReg = liveReg ?? (confirmedFallback as Registration | null);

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
  const { data: myProjects } = useLiveQuery<Project>(
    ["my-projects", firebaseUser?.uid ?? null],
    firebaseUser?.uid
      ? () => query(collection(clientDb(), COLLECTIONS.PROJECTS), where("memberIds", "array-contains", firebaseUser.uid))
      : null
  );
  const existingProject = useMemo(() => {
    if (!myProjects?.length) return null;
    if (myTeam?.projectId) {
      const byTeam = myProjects.find((p) => p.id === myTeam.projectId);
      if (byTeam) return byTeam;
    }
    if (hackathon?.id) {
      return myProjects.find((p) => (p.linkedHackathons ?? []).includes(hackathon.id)) ?? null;
    }
    return null;
  }, [myProjects, myTeam?.projectId, hackathon?.id]);
  const { data: mySubmissions } = useLiveQuery<SubmissionWithMeta>(
    ["my-submissions", firebaseUser?.uid ?? null],
    firebaseUser?.uid
      ? () => query(collection(clientDb(), COLLECTIONS.SUBMISSIONS), where("memberIds", "array-contains", firebaseUser.uid))
      : null
  );
  const existingSubmission = useMemo(
    () => (hackathon?.id ? mySubmissions?.find((s) => s.hackathonId === hackathon.id) ?? null : null),
    [mySubmissions, hackathon?.id]
  );

  // Registration form fields (pre-filled from user profile)
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [college, setCollege] = useState("");
  const [participationMode, setParticipationMode] = useState<"solo" | "team">("solo");

  const [selectedTierId, setSelectedTierId] = useState<string>("");
  const [paymentCurrency, setPaymentCurrency] = useState<SupportedCurrency>("INR");
  const [selectedTrackId, setSelectedTrackId] = useState<string>("");
  const [inviteCode, setInviteCode] = useState<string>("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [couponInput, setCouponInput] = useState("");
  const [couponState, setCouponState] = useState<{ ok: boolean; discount: number; total: number; reason?: string } | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [devCheckout, setDevCheckout] = useState<RegApiResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Inline post-registration team setup, roster & project submission stepper states
  const [submissionStep, setSubmissionStep] = useState<"team" | "overview" | "details" | "submit">("team");
  const [showTeamSetup, setShowTeamSetup] = useState(false);
  const [directJoining, setDirectJoining] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [newTeamName, setNewTeamName] = useState("");
  const [joinTeamCode, setJoinTeamCode] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [resendingInviteEmail, setResendingInviteEmail] = useState<string | null>(null);
  const [teamBusy, setTeamBusy] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const codeParam = new URLSearchParams(window.location.search).get("code");
    if (codeParam && codeParam.trim()) {
      setJoinTeamCode(codeParam.trim().toUpperCase());
      setParticipationMode("team");
      setShowTeamSetup(true);
    }
  }, []);
  const [teamMembers, setTeamMembers] = useState<TeamMemberSummary[]>([]);
  const [teamInvites, setTeamInvites] = useState<TeamInviteSummary[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);

  // Step 2: Project overview states
  const [projectId, setProjectId] = useState("");
  const [projectName, setProjectName] = useState("");
  const [shortDescription, setShortDescription] = useState("");
  const [savingOverview, setSavingOverview] = useState(false);
  const [overviewSaved, setOverviewSaved] = useState(false);
  const overviewHydratedRef = useRef<string | null>(null);

  // Step 3: Project details states (one-by-one story sections)
  const [ourIdea, setOurIdea] = useState("");
  const [keyFeatures, setKeyFeatures] = useState("");
  const [howWeDeveloped, setHowWeDeveloped] = useState("");
  const [challengesFaced, setChallengesFaced] = useState("");
  const [keyLearnings, setKeyLearnings] = useState("");
  const [futurePlans, setFuturePlans] = useState("");
  const [technologies, setTechnologies] = useState<string[]>([]);
  const [techInput, setTechInput] = useState("");
  const [githubUrl, setGithubUrl] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [pptxUrl, setPptxUrl] = useState("");
  const [liveUrl, setLiveUrl] = useState("");
  const [savingDetails, setSavingDetails] = useState(false);
  const [detailsSaved, setDetailsSaved] = useState(false);

  // Step 4: Submit & preview states
  const [submissionTrackIds, setSubmissionTrackIds] = useState<string[]>([]);
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [submittingProject, setSubmittingProject] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const memberKey = myTeam?.memberIds?.join(",") ?? "";

  const refreshTeamMembers = useCallback(async () => {
    if (!teamId) {
      setTeamMembers([]);
      setTeamInvites([]);
      return;
    }
    setLoadingMembers(true);
    try {
      const res = await api<{ members: TeamMemberSummary[]; invitations: TeamInviteSummary[] }>(
        `/api/teams/${teamId}/members`
      );
      setTeamMembers(res.members ?? []);
      setTeamInvites(res.invitations ?? []);
    } catch {
      /* ignore transient fetch errors */
    } finally {
      setLoadingMembers(false);
    }
  }, [teamId]);

  useEffect(() => {
    void refreshTeamMembers();
  }, [refreshTeamMembers, memberKey]);

  useEffect(() => {
    if (!teamId) return;
    const onFocus = () => void refreshTeamMembers();
    window.addEventListener("focus", onFocus);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshTeamMembers();
    }, 10000);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(timer);
    };
  }, [teamId, refreshTeamMembers]);

  useEffect(() => {
    if (!existingProject || overviewHydratedRef.current === existingProject.id) return;
    overviewHydratedRef.current = existingProject.id;
    setProjectId(existingProject.id);
    setProjectName(existingProject.title ?? "");
    setShortDescription(existingProject.tagline ?? "");
    if (existingProject.title && existingProject.tagline) {
      setOverviewSaved(true);
    }
    const existingStory = existingProject.description?.trim() ?? "";
    const existingTagline = existingProject.tagline?.trim() ?? "";
    const parsedIdea = existingProject.inspiration?.trim() || extractStorySection(existingStory, "Our Idea");
    const parsedFeatures = existingProject.achievements?.trim() || extractStorySection(existingStory, "Key Features");
    const parsedHow = existingProject.howItWorks?.trim() || extractStorySection(existingStory, "How we developed");
    const parsedChallenges = existingProject.challenges?.trim() || extractStorySection(existingStory, "Challenges Faced");
    const parsedLearnings = existingProject.lessonsLearned?.trim() || extractStorySection(existingStory, "Key Learnings");
    const parsedFuture = existingProject.futurePlans?.trim() || extractStorySection(existingStory, "Future Plans");

    const norm = (s: string) => s.trim().replace(/[.!?\s]+$/g, "").toLowerCase();
    const isStorySameAsTagline = Boolean(existingStory && existingTagline && norm(existingStory) === norm(existingTagline));
    const hasOtherSections = Boolean(parsedFeatures || parsedHow || parsedChallenges || parsedLearnings || parsedFuture);
    const isParsedIdeaSameAsTagline = Boolean(parsedIdea && existingTagline && norm(parsedIdea) === norm(existingTagline));
    const cleanInitialIdea = isParsedIdeaSameAsTagline && !hasOtherSections ? "" : parsedIdea;

    if (cleanInitialIdea || hasOtherSections) {
      setOurIdea(cleanInitialIdea);
      setKeyFeatures(parsedFeatures);
      setHowWeDeveloped(parsedHow);
      setChallengesFaced(parsedChallenges);
      setKeyLearnings(parsedLearnings);
      setFuturePlans(parsedFuture);
      setDetailsSaved(true);
    } else if (existingStory && !isStorySameAsTagline && !isParsedIdeaSameAsTagline) {
      setOurIdea(existingStory);
      setDetailsSaved(true);
    }
    if (existingProject.technologies?.length) {
      setTechnologies(existingProject.technologies);
    }
    if (existingProject.repositoryUrl) setGithubUrl(existingProject.repositoryUrl);
    if (existingProject.demoVideoUrl) setYoutubeUrl(existingProject.demoVideoUrl);
    if (existingProject.documentationUrl) setPptxUrl(existingProject.documentationUrl);
    if (existingProject.liveUrl) setLiveUrl(existingProject.liveUrl);
  }, [existingProject]);

  useEffect(() => {
    if (!hackathon) return;
    setSubmissionTrackIds((prev) => {
      if (prev.length > 0) return prev;
      if (existingSubmission?.trackIds?.length) return existingSubmission.trackIds;
      if (existingReg?.trackId) return [existingReg.trackId];
      if (hackathon.tracks?.length) return [hackathon.tracks[0].id];
      return ["general"];
    });
  }, [hackathon, existingSubmission?.trackIds, existingReg?.trackId]);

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
    const nextPath = joinTeamCode
      ? `/hackathons/${slug}/register?code=${encodeURIComponent(joinTeamCode)}`
      : `/hackathons/${slug}/register`;
    return (
      <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-12">
        <div className="card border-2 border-[#1565D8]/45 p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#EEF4FF] text-[#1565D8] flex items-center justify-center mx-auto">
            <Rocket size={24} />
          </div>
          <h1 className="font-display font-bold text-2xl text-slate-900">
            {joinTeamCode ? "Sign in to join your team" : "Sign in to register"}
          </h1>
          <p className="text-sm text-slate-600">
            {joinTeamCode
              ? `Log in or create a free account to accept invite code ${joinTeamCode} for ${hackathon.name} — no separate registration needed.`
              : (
                <>
                  Log in or create a free account to register for <strong>{hackathon.name}</strong> — you&apos;ll come right back to this registration form immediately after signing in.
                </>
              )}
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Button size="lg" href={`/login?next=${encodeURIComponent(nextPath)}`}>
              Log in &amp; Continue
            </Button>
            <Button size="lg" variant="secondary" href={`/signup?next=${encodeURIComponent(nextPath)}`}>
              Create Account
            </Button>
          </div>
        </div>
      </div>
    );
  }

  async function handleDirectJoinTeam(codeRaw: string) {
    const cleanCode = codeRaw.trim().toUpperCase();
    if (!cleanCode || !hackathon) return;
    setDirectJoining(true);
    setError(null);
    try {
      const res = await api<{ ok: boolean; teamId?: string; autoRegistered?: boolean }>(
        "/api/teams/join",
        { method: "POST", body: { inviteCode: cleanCode } }
      );
      setConfirmedFallback({
        id: regId ?? `${hackathon.id}_${firebaseUser!.uid}`,
        hackathonId: hackathon.id,
        userId: firebaseUser!.uid,
        userEmail: firebaseUser!.email ?? undefined,
        status: "confirmed",
        participationMode: "team",
        registrationType: "team_member",
        teamId: res.teamId,
      });
      setShowTeamSetup(true);
      setJoinTeamCode("");
      toast.success(
        "Joined team!",
        res.autoRegistered
          ? "Your hackathon pass was issued automatically via your team leader's invite."
          : "Your team roster is now synced."
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not join team.";
      setError(msg);
      toast.error("Couldn't join team", msg);
    } finally {
      setDirectJoining(false);
    }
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
    const cleanCode = joinTeamCode.trim().toUpperCase();
    if (!cleanCode) return;
    setTeamBusy(true);
    try {
      await api("/api/teams/join", {
        method: "POST",
        body: { inviteCode: cleanCode },
      });
      setJoinTeamCode("");
      toast.success("Joined team!", "Your team roster is now synced.");
    } catch (err) {
      toast.error("Couldn't join team", err instanceof Error ? err.message : undefined);
    } finally {
      setTeamBusy(false);
    }
  }

  async function sendTeamInviteEmail(targetEmail: string, isResend = false) {
    if (!teamId || !targetEmail.trim()) return;
    const clean = targetEmail.trim();
    if (isResend) setResendingInviteEmail(clean);
    else setTeamBusy(true);
    try {
      const res = await api<{
        ok: boolean;
        id: string;
        emailSent?: boolean;
        emailProvider?: string;
        emailError?: string;
      }>(`/api/teams/${teamId}/invite`, {
        method: "POST",
        body: { email: clean },
      });
      if (!isResend) setInviteEmail("");
      await refreshTeamMembers();
      if (res.emailSent) {
        toast.success(
          isResend ? "Invite email resent via Brevo!" : "Teammate invited via Brevo!",
          `Email invitation sent to ${clean}`
        );
      } else {
        toast.error(
          "Invite saved, but email delivery failed",
          res.emailError || `Share the invite link or have ${clean} accept it in Dashboard → Teams.`
        );
      }
    } catch (err) {
      toast.error("Couldn't invite teammate", err instanceof Error ? err.message : undefined);
    } finally {
      setTeamBusy(false);
      setResendingInviteEmail(null);
    }
  }

  async function handleSendTeamInvite(e: React.FormEvent) {
    e.preventDefault();
    await sendTeamInviteEmail(inviteEmail, false);
  }

  async function handleSaveProjectOverview(e: React.FormEvent) {
    e.preventDefault();
    if (!hackathon) return;
    if (!isSubmissionOpenAt(hackathon)) {
      toast.error("Submissions are locked", "You can edit and submit only while the submission window is open.");
      setSubmissionStep("team");
      return;
    }
    const cleanTitle = projectName.trim();
    const cleanTagline = shortDescription.trim();
    if (cleanTitle.length < 2) {
      toast.error("Project name is required", "Enter at least 2 characters.");
      return;
    }
    if (cleanTagline.length < 2) {
      toast.error("Short description is required", "Provide a short tagline for your project.");
      return;
    }
    setSavingOverview(true);
    try {
      const saved = await api<{ id: string; title: string; tagline: string }>(
        "/api/projects/overview",
        {
          method: "POST",
          body: {
            hackathonId: hackathon.id,
            teamId: teamId || undefined,
            projectId: projectId || undefined,
            title: cleanTitle,
            tagline: cleanTagline,
          },
        }
      );
      setProjectId(saved.id);
      overviewHydratedRef.current = saved.id;
      setOverviewSaved(true);
      toast.success("Project overview saved!", "Now fill in your project details.");
      setSubmissionStep("details");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      toast.error("Couldn't save project overview", err instanceof Error ? err.message : undefined);
    } finally {
      setSavingOverview(false);
    }
  }

  function addTechnology(raw: string) {
    const items = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!items.length) return;
    setTechnologies((prev) => Array.from(new Set([...prev, ...items])));
    setTechInput("");
    setDetailsSaved(false);
  }

  function removeTechnology(tech: string) {
    setTechnologies((prev) => prev.filter((t) => t !== tech));
    setDetailsSaved(false);
  }

  async function handleSaveProjectDetails(e: React.FormEvent) {
    e.preventDefault();
    if (!hackathon) return;
    if (!isSubmissionOpenAt(hackathon)) {
      toast.error("Submissions are locked", "You can edit and submit only while the submission window is open.");
      setSubmissionStep("team");
      return;
    }
    if (!projectId) {
      toast.error("Save Project overview first");
      setSubmissionStep("overview");
      return;
    }
    const sections = [
      { title: "Our Idea", body: ourIdea.trim() },
      { title: "Key Features", body: keyFeatures.trim() },
      { title: "How we developed", body: howWeDeveloped.trim() },
      { title: "Challenges Faced", body: challengesFaced.trim() },
      { title: "Key Learnings", body: keyLearnings.trim() },
      { title: "Future Plans", body: futurePlans.trim() },
    ];
    const missingSection = sections.find((s) => !s.body);
    if (missingSection) {
      toast.error(`${missingSection.title} is required`, `Please fill in "${missingSection.title}" before continuing.`);
      return;
    }
    const cleanStory = sections.map((s) => `## ${s.title}\n${s.body}`).join("\n\n");
    const pendingItems = techInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const nextTechs = Array.from(new Set([...technologies, ...pendingItems]));
    if (pendingItems.length) {
      setTechnologies(nextTechs);
      setTechInput("");
    }
    if (!nextTechs.length) {
      toast.error("Technologies Used is required", "Enter at least one technology (press Enter or Add).");
      return;
    }
    if (!githubUrl.trim()) {
      toast.error("GitHub Repo Link is required", "Enter your project's GitHub repository URL.");
      return;
    }
    if (!youtubeUrl.trim()) {
      toast.error("YouTube Video Link is required", "Enter your demo video YouTube link.");
      return;
    }
    if (!pptxUrl.trim()) {
      toast.error("PPTX Link is required", "Enter your presentation / PPTX link.");
      return;
    }

    setSavingDetails(true);
    try {
      await api("/api/projects/details", {
        method: "POST",
        body: {
          hackathonId: hackathon.id,
          projectId,
          teamId: teamId || undefined,
          description: cleanStory,
          technologies: nextTechs,
          repositoryUrl: githubUrl.trim(),
          demoVideoUrl: youtubeUrl.trim(),
          documentationUrl: pptxUrl.trim(),
          liveUrl: liveUrl.trim(),
        },
      });
      setDetailsSaved(true);
      toast.success("Project details saved!", "Review and submit your project.");
      setSubmissionStep("submit");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      toast.error("Couldn't save project details", err instanceof Error ? err.message : undefined);
    } finally {
      setSavingDetails(false);
    }
  }

  function toggleSubmissionTrack(tid: string) {
    if (!hackathon?.allowMultipleTracks) {
      setSubmissionTrackIds([tid]);
      return;
    }
    setSubmissionTrackIds((prev) =>
      prev.includes(tid) ? (prev.length > 1 ? prev.filter((x) => x !== tid) : prev) : [...prev, tid]
    );
  }

  async function handleFinalSubmitProject(e: React.FormEvent) {
    e.preventDefault();
    if (!hackathon) return;
    if (!isSubmissionOpenAt(hackathon)) {
      toast.error("Submissions are locked", "Submissions are only accepted during the active submission window.");
      setSubmissionStep("team");
      return;
    }
    if (!projectId) {
      toast.error("Complete Project overview & details first");
      setSubmissionStep("overview");
      return;
    }
    if (!agreedTerms) {
      toast.error("Please accept the Official Rules and Terms of Service");
      return;
    }
    setSubmittingProject(true);
    try {
      const chosenTracks = submissionTrackIds.length > 0 ? submissionTrackIds : ["general"];
      await api("/api/submissions/submit", {
        method: "POST",
        body: {
          hackathonId: hackathon.id,
          projectId,
          trackIds: chosenTracks,
        },
      });
      toast.success("🎉 Project submitted!", "Your project has been submitted for judging.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      toast.error("Couldn't submit project", err instanceof Error ? err.message : undefined);
    } finally {
      setSubmittingProject(false);
    }
  }

  const regOpen = isRegistrationOpenAt(hackathon);

  // ── CONFIRMED / ALREADY REGISTERED CELEBRATION & NEXT-STEPS VIEW ──
  if (
    existingReg &&
    ["confirmed", "checked_in", "pending_approval", "waitlisted"].includes(existingReg.status)
  ) {
    const isConfirmed = existingReg.status === "confirmed" || existingReg.status === "checked_in";
    const allowsTeams = (hackathon.maxTeamSize ?? 4) > 1;
    const isTeamParticipant =
      allowsTeams &&
      (Boolean(teamId) ||
        existingReg.participationMode === "team" ||
        showTeamSetup ||
        Boolean(hackathon.requiresTeam) ||
        hackathon.allowSolo === false);
    const inviteShareUrl =
      typeof window !== "undefined" && myTeamMeta?.inviteCode
        ? `${window.location.origin}/hackathons/${hackathon.slug}/register?code=${encodeURIComponent(myTeamMeta.inviteCode)}`
        : "";

    const filteredTechSuggestions = SUGGESTED_TECHS.filter(
      (t) =>
        !technologies.includes(t) &&
        (!techInput.trim() || t.toLowerCase().includes(techInput.trim().toLowerCase()))
    ).slice(0, 8);
    const subOpenMs = toMillis(hackathon.submissionOpenDate) ?? toMillis(hackathon.startDate);
    const subCloseMs = toMillis(hackathon.submissionCloseDate) ?? toMillis(hackathon.endDate);
    const submissionNotStarted = Boolean(subOpenMs && nowMs < subOpenMs);
    const submissionClosed = Boolean(subCloseMs && nowMs >= subCloseMs);
    const submissionDeadlineOpen = isSubmissionOpenAt(hackathon, nowMs);

    const stepperItems = [
      { id: "team" as const, label: isTeamParticipant ? "Manage team" : "Registration", unlocked: true },
      { id: "overview" as const, label: "Project overview", unlocked: isConfirmed && submissionDeadlineOpen },
      {
        id: "details" as const,
        label: "Project details",
        unlocked: isConfirmed && submissionDeadlineOpen && (overviewSaved || Boolean(projectId)),
      },
      {
        id: "submit" as const,
        label: "Submit",
        unlocked: isConfirmed && submissionDeadlineOpen && (detailsSaved || existingSubmission?.status === "submitted"),
      },
    ];

    const submissionLockedMessage = submissionNotStarted && subOpenMs
      ? `Submissions open on ${formatInZone(new Date(subOpenMs), hackathon.eventTimezone)}. You can open Project overview, details, and submit once the submission window begins.`
      : submissionClosed && subCloseMs
        ? `Submissions closed on ${formatInZone(new Date(subCloseMs), hackathon.eventTimezone)}. The submission deadline has passed and forms are locked.`
        : "Project submissions are currently locked outside the submission window.";

    if (previewOpen && isConfirmed) {
      return (
        <ProjectShowcaseView
          projectName={projectName || existingProject?.title || ""}
          shortDescription={shortDescription || existingProject?.tagline || ""}
          heroBanner={hackathon.coverImage || hackathon.bannerImages?.[0]}
          sections={[
            { title: "Our Idea", body: ourIdea },
            { title: "Key Features", body: keyFeatures },
            { title: "How we developed", body: howWeDeveloped },
            { title: "Challenges Faced", body: challengesFaced },
            { title: "Key Learnings", body: keyLearnings },
            { title: "Future Plans", body: futurePlans },
          ]}
          fallbackMarkdown={existingProject?.description}
          technologies={technologies}
          githubUrl={githubUrl}
          youtubeUrl={youtubeUrl}
          pptxUrl={pptxUrl}
          liveUrl={liveUrl}
          teamName={myTeam?.name}
          teamMembers={teamMembers}
          submittedHackathons={[
            {
              hackathonId: hackathon.id,
              hackathonName: hackathon.name,
              hackathonSlug: hackathon.slug,
              hackathonLogo: hackathon.logoImage,
              status: existingSubmission?.status || "submitted",
              trackNames: submissionTrackIds.map(
                (id) => hackathon.tracks?.find((t) => t.id === id)?.name ?? (id === "general" ? "General" : id)
              ),
              submittedAtLabel:
                existingSubmission?.submittedAt || existingSubmission?.updatedAt
                  ? formatInZone(toDate(existingSubmission.submittedAt ?? existingSubmission.updatedAt), hackathon.eventTimezone)
                  : undefined,
            },
          ]}
          onBack={() => {
            setPreviewOpen(false);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          backLabel="Back to Submission"
          onEditProject={
            submissionDeadlineOpen
              ? () => {
                  setPreviewOpen(false);
                  setSubmissionStep("overview");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }
              : undefined
          }
        />
      );
    }

    const deadlineLabel = (() => {
      if (submissionNotStarted && subOpenMs) {
        return `Opens ${formatInZone(new Date(subOpenMs), hackathon.eventTimezone)}`;
      }
      if (!subCloseMs) return "Submissions open";
      const diff = subCloseMs - nowMs;
      if (diff <= 0) return "Submission closed";
      const days = Math.ceil(diff / 86_400_000);
      if (days >= 1) return `${days} ${days === 1 ? "day" : "days"} to deadline`;
      const hours = Math.max(1, Math.ceil(diff / 3_600_000));
      return `${hours} ${hours === 1 ? "hour" : "hours"} to deadline`;
    })();

    return (
      <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-8 space-y-6">
        {/* Top Hackathon Title + Deadline Pill + Preview Button (like Image 2) */}
        {isConfirmed && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Link
                href={`/hackathons/${hackathon.slug}`}
                className="font-display font-bold text-sm sm:text-base text-slate-900 hover:text-[#1565D8] truncate"
              >
                {hackathon.name}
              </Link>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className="inline-flex items-center px-3.5 py-1.5 rounded-full bg-[#1D6FB8] text-white text-xs font-semibold shadow-xs">
                {deadlineLabel}
              </span>
              <button
                type="button"
                onClick={() => {
                  setPreviewOpen(true);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md border border-slate-400 bg-white hover:bg-slate-50 text-slate-900 text-xs sm:text-sm font-semibold shadow-2xs transition-colors cursor-pointer"
              >
                <span>Preview</span>
                <ExternalLink size={14} className="text-slate-700" />
              </button>
            </div>
          </div>
        )}

        {/* Devpost-style 4-Step Submission Stepper */}
        {isConfirmed && (
          <nav aria-label="Submission steps" className="card border border-slate-200 p-2 overflow-x-auto">
            <ol className="flex items-center min-w-max gap-1 sm:gap-2">
              {stepperItems.map((item, idx) => {
                const isActive = submissionStep === item.id;
                const isDone =
                  (item.id === "team" && submissionStep !== "team") ||
                  (item.id === "overview" && overviewSaved && submissionStep !== "overview") ||
                  (item.id === "details" && detailsSaved && submissionStep !== "details") ||
                  (item.id === "submit" && existingSubmission?.status === "submitted" && submissionStep !== "submit");
                const canClick = item.unlocked;
                return (
                  <li key={item.id} className="flex items-center gap-1 sm:gap-2 flex-1">
                    <button
                      type="button"
                      disabled={!canClick}
                      onClick={() => {
                        if (canClick) {
                          setSubmissionStep(item.id);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }
                      }}
                      className={`w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                        isActive
                          ? "bg-[#E2E8F0]/80 text-slate-900 border border-slate-300 shadow-xs"
                          : isDone
                            ? "bg-emerald-50/70 text-emerald-800 border border-emerald-200 hover:bg-emerald-50 cursor-pointer"
                            : canClick
                              ? "text-slate-700 hover:bg-slate-50 cursor-pointer"
                              : "text-slate-400 cursor-not-allowed"
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                          isDone
                            ? "bg-emerald-600 text-white"
                            : isActive
                              ? "border-2 border-slate-700 text-slate-900"
                              : "border border-slate-300 text-slate-400"
                        }`}
                      >
                        {isDone ? <Check size={12} /> : idx + 1}
                      </span>
                      <span>{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
        )}

        {submissionStep !== "team" && isConfirmed && !submissionDeadlineOpen ? (
          <div className="max-w-2xl mx-auto card border-2 border-amber-200 bg-gradient-to-br from-amber-50 via-white to-orange-50/40 p-7 sm:p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-100 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
              <Lock size={26} />
            </div>
            <h1 className="font-display font-extrabold text-xl sm:text-2xl text-slate-900">
              {submissionNotStarted ? "Submissions Haven't Opened Yet" : "Submissions Have Closed"}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">{submissionLockedMessage}</p>
            {submissionNotStarted && subOpenMs && (
              <div className="flex justify-center pt-1">
                <Countdown target={new Date(subOpenMs)} prefix="Submissions open in" />
              </div>
            )}
            <div className="pt-2 flex justify-center gap-3">
              <Button
                type="button"
                className={PRIMARY_BTN_CLS}
                leftIcon={<ArrowLeft size={15} />}
                onClick={() => {
                  setSubmissionStep("team");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                Back to {isTeamParticipant ? "Manage Team" : "Registration"}
              </Button>
            </div>
          </div>
        ) : submissionStep === "details" && isConfirmed ? (
          <form onSubmit={handleSaveProjectDetails} className="space-y-6">
            <div className="space-y-1">
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-900">Project details</h1>
              <p className="text-sm text-slate-600">
                Tell the story of your build, list the technologies used, and attach your GitHub, YouTube, and PPTX links.
              </p>
            </div>

            <div className="card border border-slate-200 p-6 sm:p-8 space-y-6">
              {/* Project Story Sections (One by One) + Markdown & LaTeX Tips */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-8 space-y-5">
                  {[
                    {
                      label: "1. Our Idea",
                      required: true,
                      value: ourIdea,
                      onChange: setOurIdea,
                      placeholder: "What problem are you solving and what inspired your idea?",
                    },
                    {
                      label: "2. Key Features",
                      required: true,
                      value: keyFeatures,
                      onChange: setKeyFeatures,
                      placeholder: "List the core capabilities and highlights of your solution...",
                    },
                    {
                      label: "3. How we developed",
                      required: true,
                      value: howWeDeveloped,
                      onChange: setHowWeDeveloped,
                      placeholder: "Explain the architecture, workflow, and how you built it...",
                    },
                    {
                      label: "4. Challenges Faced",
                      required: true,
                      value: challengesFaced,
                      onChange: setChallengesFaced,
                      placeholder: "What technical or product hurdles did your team run into?",
                    },
                    {
                      label: "5. Key Learnings",
                      required: true,
                      value: keyLearnings,
                      onChange: setKeyLearnings,
                      placeholder: "What new skills, insights, or lessons did you take away?",
                    },
                    {
                      label: "6. Future Plans",
                      required: true,
                      value: futurePlans,
                      onChange: setFuturePlans,
                      placeholder: "What are your next milestones or roadmap after this hackathon?",
                    },
                  ].map((sec) => (
                    <MarkdownEditor
                      key={sec.label}
                      label={sec.label}
                      required={sec.required}
                      rows={4}
                      value={sec.value}
                      onChange={(next) => {
                        sec.onChange(next);
                        setDetailsSaved(false);
                      }}
                      placeholder={sec.placeholder}
                    />
                  ))}
                </div>

                {/* Markdown & LaTeX Tips Card */}
                <aside className="lg:col-span-4 lg:sticky lg:top-24 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 space-y-4 text-xs text-slate-700">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display font-bold text-sm text-slate-900">Markdown tips</h3>
                      <a
                        href="https://help.devpost.com/article/193-markdown-tips#Adding-Markdown-to-your-project-description-jpj7m"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#1565D8] font-semibold hover:underline inline-flex items-center gap-1"
                      >
                        learn more <ExternalLink size={11} />
                      </a>
                    </div>
                    <p className="font-semibold text-slate-800">Text formatting</p>
                    <ul className="space-y-1 font-mono text-[11px] text-slate-600 bg-white border border-slate-200 rounded-lg p-2.5">
                      <li>## Headline</li>
                      <li>**bold**</li>
                      <li>_ italics _</li>
                      <li>[link](http://foo.bar)</li>
                      <li>![Alt text](/path/to/img.jpg)</li>
                    </ul>
                    <p className="font-semibold text-slate-800 pt-1">Code block example</p>
                    <pre className="font-mono text-[11px] text-slate-700 bg-white border border-slate-200 rounded-lg p-2.5 overflow-x-auto">
                      {`\`\`\`ruby\nputs "Hello World!"\n\`\`\``}
                    </pre>
                  </div>

                  <div className="space-y-2 pt-3 border-t border-slate-200">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display font-bold text-sm text-slate-900">LaTeX math tips</h3>
                      <a
                        href="https://help.devpost.com/article/193-markdown-tips#Adding-LaTeX-math-to-your-project-description-W0VQC"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#1565D8] font-semibold hover:underline inline-flex items-center gap-1"
                      >
                        learn more <ExternalLink size={11} />
                      </a>
                    </div>
                    <ul className="space-y-1.5 text-[11px] text-slate-600 bg-white border border-slate-200 rounded-lg p-2.5">
                      <li>
                        <code className="font-mono text-slate-800">\( ... \)</code> for in-line math
                      </li>
                      <li>
                        <code className="font-mono text-slate-800">$$ ... $$</code> for displayed equations
                      </li>
                    </ul>
                  </div>
                </aside>
              </div>

              {/* Technologies Used (Tag-chip input matching Image 1) */}
              <div className="space-y-2.5 pt-5 border-t border-slate-200">
                <label htmlFor="tech-input" className="block text-sm font-bold text-slate-900">
                  Technologies Used <span className="text-red-500">*</span>
                </label>
                <div className="rounded-xl border border-slate-200 bg-white p-2.5 focus-within:border-[#1565D8] focus-within:ring-2 focus-within:ring-[#1565D8]/15 transition-all">
                  {technologies.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {technologies.map((tech) => (
                        <span
                          key={tech}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#EEF4FF] border border-[#B3D1FF] text-[#1565D8] text-xs font-semibold"
                        >
                          <span>{tech}</span>
                          <button
                            type="button"
                            onClick={() => removeTechnology(tech)}
                            aria-label={`Remove ${tech}`}
                            className="hover:text-red-600 transition-colors"
                          >
                            <X size={12} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <input
                      id="tech-input"
                      type="text"
                      value={techInput}
                      onChange={(e) => setTechInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === ",") {
                          e.preventDefault();
                          if (techInput.trim()) addTechnology(techInput);
                        }
                      }}
                      placeholder="Languages, frameworks, platforms, cloud services, databases, APIs, etc."
                      className="w-full text-sm text-slate-900 placeholder:text-slate-400 outline-none bg-transparent py-1 px-1"
                    />
                    {techInput.trim() && (
                      <Button type="button" size="sm" variant="secondary" onClick={() => addTechnology(techInput)}>
                        Add
                      </Button>
                    )}
                  </div>
                </div>
                {techInput.trim().length > 0 && filteredTechSuggestions.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-500 mr-1">Suggestions:</span>
                    {filteredTechSuggestions.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => addTechnology(t)}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-[#EEF4FF] hover:text-[#1565D8] text-xs font-medium text-slate-700 transition-colors"
                      >
                        + {t}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Project Links */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-5 border-t border-slate-200">
                <Input
                  label="GitHub Repo Link"
                  type="url"
                  required
                  placeholder="https://github.com/username/repo"
                  leftAdornment={<Github size={15} />}
                  value={githubUrl}
                  onChange={(e) => {
                    setGithubUrl(e.target.value);
                    setDetailsSaved(false);
                  }}
                />
                <Input
                  label="YouTube Video Link"
                  type="url"
                  required
                  placeholder="https://youtube.com/watch?v=..."
                  leftAdornment={<Youtube size={15} />}
                  value={youtubeUrl}
                  onChange={(e) => {
                    setYoutubeUrl(e.target.value);
                    setDetailsSaved(false);
                  }}
                />
                <Input
                  label="PPTX Link"
                  type="url"
                  required
                  placeholder="https://docs.google.com/presentation/..."
                  leftAdornment={<Presentation size={15} />}
                  value={pptxUrl}
                  onChange={(e) => {
                    setPptxUrl(e.target.value);
                    setDetailsSaved(false);
                  }}
                />
                <Input
                  label="Live Deployment Link (optional)"
                  type="url"
                  placeholder="https://your-project.vercel.app"
                  leftAdornment={<Globe size={15} />}
                  value={liveUrl}
                  onChange={(e) => {
                    setLiveUrl(e.target.value);
                    setDetailsSaved(false);
                  }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" size="lg" className={PRIMARY_BTN_CLS} loading={savingDetails} rightIcon={<ArrowRight size={16} />}>
                Save &amp; Next
              </Button>
              <Button
                type="button"
                size="lg"
                variant="secondary"
                className={SECONDARY_BTN_CLS}
                leftIcon={<ArrowLeft size={15} />}
                onClick={() => {
                  setSubmissionStep("overview");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                Back to Project Overview
              </Button>
            </div>
          </form>
        ) : submissionStep === "submit" && isConfirmed ? (
          <form onSubmit={handleFinalSubmitProject} className="max-w-3xl space-y-6">
            <div className="space-y-1.5">
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-900">Submit project</h1>
              <p className="text-sm text-slate-600">
                After submitting, you can still edit your project until the submission deadline.
              </p>
            </div>

            {existingSubmission?.status === "submitted" && (
              <div className="card border-2 border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-teal-50/60 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <CheckCircle2 size={22} />
                  </div>
                  <div className="space-y-1">
                    <p className="font-display font-bold text-base text-emerald-950">
                      Project submitted! ({existingSubmission.projectTitle || projectName})
                    </p>
                    <p className="text-xs text-emerald-800">
                      Submitted {formatInZone(toDate(existingSubmission.submittedAt ?? existingSubmission.updatedAt), hackathon.eventTimezone)}. Click Preview Project to inspect your submission and YouTube demo.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    className={PREVIEW_BTN_CLS}
                    leftIcon={<Eye size={14} />}
                    onClick={() => setPreviewOpen(true)}
                  >
                    Preview Project
                  </Button>
                  <Button variant="secondary" size="sm" className={SECONDARY_BTN_CLS} href="/dashboard/submissions">
                    My Submissions
                  </Button>
                </div>
              </div>
            )}

            {(hackathon.tracks ?? []).length > 0 && (
              <div className="card border border-slate-200 p-5 space-y-3">
                <p className="font-display font-bold text-sm text-slate-900">
                  Select Track{hackathon.allowMultipleTracks ? "s" : ""}
                </p>
                <div className="flex flex-wrap gap-2">
                  {(hackathon.tracks ?? []).map((tr) => {
                    const active = submissionTrackIds.includes(tr.id);
                    return (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => toggleSubmissionTrack(tr.id)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all ${
                          active
                            ? "bg-gradient-to-r from-[#1565D8] to-[#0284C7] text-white border-[#1565D8] shadow-xs"
                            : "bg-white text-slate-700 border-slate-200 hover:border-[#1565D8]/40"
                        }`}
                      >
                        {tr.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-3">
              <h2 className="font-display font-bold text-xl text-slate-900">Terms &amp; conditions</h2>
              <label className="flex items-start gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={agreedTerms}
                  onChange={(e) => setAgreedTerms(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#1565D8] focus:ring-[#1565D8]"
                />
                <span className="text-sm text-slate-700 leading-relaxed">
                  <span className="text-red-500 mr-1">*</span>
                  I, and all of my team members, have read and agree to be bound by the{" "}
                  <Link
                    href={`/hackathons/${hackathon.slug}?tab=rules`}
                    target="_blank"
                    className="text-[#1565D8] font-semibold hover:underline"
                  >
                    Official Rules
                  </Link>{" "}
                  and the HACKSYRA{" "}
                  <Link
                    href="/terms"
                    target="_blank"
                    className="text-[#1565D8] font-semibold hover:underline"
                  >
                    Terms of Service
                  </Link>
                  .
                </span>
              </label>
            </div>

            {!submissionDeadlineOpen && (
              <p className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
                {submissionNotStarted && subOpenMs
                  ? `Submissions open on ${formatInZone(new Date(subOpenMs), hackathon.eventTimezone)}.`
                  : submissionClosed
                    ? "The submission deadline for this hackathon has closed."
                    : "Project submissions are currently unavailable."}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button
                type="submit"
                size="lg"
                className={PRIMARY_BTN_CLS}
                loading={submittingProject}
                disabled={!agreedTerms || !submissionDeadlineOpen}
                leftIcon={<Send size={16} />}
              >
                {existingSubmission?.status === "submitted" ? "Update submission" : "Submit project"}
              </Button>
              {existingSubmission?.status === "submitted" && (
                <Button
                  type="button"
                  size="lg"
                  className={PREVIEW_BTN_CLS}
                  leftIcon={<Eye size={16} />}
                  onClick={() => setPreviewOpen(true)}
                >
                  Preview Project
                </Button>
              )}
              <Button
                type="button"
                size="lg"
                variant="secondary"
                className={SECONDARY_BTN_CLS}
                onClick={() => {
                  setSubmissionStep("details");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        ) : submissionStep === "overview" && isConfirmed ? (
          <form onSubmit={handleSaveProjectOverview} className="space-y-6">
            <div className="space-y-1">
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-900">Project overview</h1>
              <p className="text-sm text-slate-600">
                Enter your project name and short description for <strong>{hackathon.name}</strong>.
              </p>
            </div>

            <div className="card border border-slate-200 p-6 sm:p-8 space-y-6">
              <h2 className="font-display font-bold text-xl text-slate-900">General info</h2>

              <div className="max-w-3xl space-y-6">
                <div className="space-y-1.5">
                  <label htmlFor="project-name-input" className="block text-sm font-bold text-slate-900">
                    <span className="text-red-500 mr-1">*</span>Project name
                  </label>
                  <p className="text-xs text-slate-500">You can change this at any time.</p>
                  <input
                    id="project-name-input"
                    type="text"
                    required
                    maxLength={60}
                    value={projectName}
                    onChange={(e) => {
                      setProjectName(e.target.value);
                      setOverviewSaved(false);
                    }}
                    placeholder="Enter your project name"
                    className="input w-full"
                  />
                  <p className="text-xs text-slate-500 text-right tabular-nums">
                    {Math.max(0, 60 - projectName.length)} characters left
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="short-desc-input" className="block text-sm font-bold text-slate-900">
                    <span className="text-red-500 mr-1">*</span>Short Description
                  </label>
                  <p className="text-xs text-slate-500">
                    Provide a short tagline for the project. You can change this later.
                  </p>
                  <textarea
                    id="short-desc-input"
                    required
                    maxLength={200}
                    rows={5}
                    value={shortDescription}
                    onChange={(e) => {
                      setShortDescription(e.target.value);
                      setOverviewSaved(false);
                    }}
                    placeholder="Provide a short tagline or elevator pitch..."
                    className="input w-full min-h-[120px] resize-y"
                  />
                  <p className="text-xs text-slate-500 text-right tabular-nums">
                    {Math.max(0, 200 - shortDescription.length)} characters left
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="submit"
                size="lg"
                className={PRIMARY_BTN_CLS}
                loading={savingOverview}
                rightIcon={<ArrowRight size={16} />}
              >
                Save &amp; Next
              </Button>
              <Button
                type="button"
                size="lg"
                variant="secondary"
                className={SECONDARY_BTN_CLS}
                leftIcon={<ArrowLeft size={15} />}
                onClick={() => setSubmissionStep("team")}
              >
                Back to Manage Team
              </Button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Registration Confirmation (no QR code, no My Tickets) */}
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
                      : "Your registration application is with the organizer. You'll be notified once approved."}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200 text-xs space-y-1.5">
                <p className="font-semibold text-sm text-slate-900">
                  {existingReg.userName || fullName || user?.displayName || firebaseUser.displayName || "Builder"}
                </p>
                <p className="text-slate-500">{existingReg.userEmail || firebaseUser.email}</p>
                {existingReg.trackName && (
                  <p className="text-slate-600">
                    Track: <strong>{existingReg.trackName}</strong>
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2.5 justify-center pt-1">
                <Button className={PRIMARY_BTN_CLS} href={`/hackathons/${hackathon.slug}`}>
                  Open Hackathon Page
                </Button>
                {isTeamParticipant && (
                  <Button variant="secondary" className={SECONDARY_BTN_CLS} href="/dashboard/teams">
                    Manage Teams
                  </Button>
                )}
              </div>
            </div>

            {/* Right Column: Team Setup (only if Team mode selected) or Solo Card & Continue */}
            <div className="lg:col-span-7 space-y-6">
              {isConfirmed && isTeamParticipant && (
                <div className="card border-2 border-[#DCE9FF] bg-[#EEF4FF]/50 p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
                      <Users size={17} className="text-[#1565D8]" /> Team Setup &amp; Invites
                    </h2>
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-semibold text-slate-500">
                        Team size: {hackathon.minTeamSize ?? 1}–{hackathon.maxTeamSize ?? 4}
                      </span>
                      {!teamId && existingReg.participationMode !== "team" && (
                        <button
                          type="button"
                          onClick={() => setShowTeamSetup(false)}
                          className="text-xs font-semibold text-[#1565D8] hover:underline cursor-pointer"
                        >
                          Continue Solo
                        </button>
                      )}
                    </div>
                  </div>

                  {myTeam ? (
                    <div className="space-y-4">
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
                              placeholder="Enter teammate's email ID (e.g. friend@college.edu)"
                              leftAdornment={<Mail size={14} />}
                              value={inviteEmail}
                              onChange={(e) => setInviteEmail(e.target.value)}
                            />
                          </div>
                          <Button type="submit" className={PRIMARY_BTN_CLS} loading={teamBusy}>
                            Send Invite
                          </Button>
                        </form>
                      )}

                      {/* Live Team Members (Photo & Name) + Pending Email Invites */}
                      <div className="space-y-2.5 pt-2 border-t border-[#DCE9FF]">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                            Team Members ({teamMembers.length || myTeam.memberIds.length}/{myTeam.maxSize})
                          </p>
                          {loadingMembers && <span className="text-[11px] text-slate-400">Syncing...</span>}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {teamMembers.map((m) => {
                            const initials = (m.displayName || "B")
                              .split(" ")
                              .map((part) => part[0])
                              .join("")
                              .slice(0, 2)
                              .toUpperCase();
                            return (
                              <div
                                key={m.uid}
                                className="flex items-center gap-3 p-3 rounded-xl bg-white border border-slate-200 shadow-xs"
                              >
                                {m.photoURL ? (
                                  <img
                                    src={m.photoURL}
                                    alt={m.displayName}
                                    referrerPolicy="no-referrer"
                                    className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                                  />
                                ) : (
                                  <div className="w-10 h-10 rounded-full bg-[#1565D8] text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
                                    {initials}
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <p className="font-display font-bold text-sm text-slate-900 truncate">
                                      {m.displayName}
                                    </p>
                                    {m.isCaptain && (
                                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold shrink-0">
                                        <Crown size={10} /> Lead
                                      </span>
                                    )}
                                  </div>
                                  {m.email && (
                                    <p className="text-[11px] text-slate-500 truncate">{m.email}</p>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {teamInvites.length > 0 && (
                          <div className="space-y-1.5 pt-1">
                            <p className="text-[11px] font-semibold text-slate-500">
                              Waiting for teammate acceptance via email:
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {teamInvites.map((inv) => (
                                <span
                                  key={inv.id}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-amber-200 text-xs text-slate-700"
                                >
                                  <Clock size={12} className="text-amber-500" />
                                  <span>{inv.inviteeEmail}</span>
                                  <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">
                                    Pending
                                  </span>
                                  <button
                                    type="button"
                                    disabled={resendingInviteEmail === inv.inviteeEmail}
                                    onClick={() => void sendTeamInviteEmail(inv.inviteeEmail, true)}
                                    className="ml-1 px-2 py-0.5 rounded-md bg-[#EEF4FF] hover:bg-[#1565D8] hover:text-white text-[#1565D8] text-[10px] font-bold transition-colors disabled:opacity-50"
                                  >
                                    {resendingInviteEmail === inv.inviteeEmail ? "Sending..." : "Resend"}
                                  </button>
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <form onSubmit={handleQuickCreateTeam} className="flex flex-col sm:flex-row gap-2">
                        <div className="flex-1">
                          <Input
                            required
                            placeholder="Create a new team (e.g. Neural Ninjas)"
                            value={newTeamName}
                            onChange={(e) => setNewTeamName(e.target.value)}
                          />
                        </div>
                        <Button type="submit" className={PRIMARY_BTN_CLS} loading={teamBusy} leftIcon={<Plus size={14} />}>
                          Create Team
                        </Button>
                      </form>
                      <form onSubmit={handleQuickJoinTeam} className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[#DCE9FF]">
                        <div className="flex-1">
                          <Input
                            required
                            placeholder="Or enter 8-char teammate invite code (e.g. NYJJ8BJL)"
                            value={joinTeamCode}
                            onChange={(e) => setJoinTeamCode(e.target.value.toUpperCase())}
                          />
                        </div>
                        <Button type="submit" variant="secondary" className={SECONDARY_BTN_CLS} loading={teamBusy} leftIcon={<Users size={14} />}>
                          Join with Code
                        </Button>
                      </form>
                    </div>
                  )}

                  {!submissionDeadlineOpen && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs font-semibold text-amber-900 flex items-start gap-2.5">
                      <Lock size={15} className="text-amber-700 shrink-0 mt-0.5" />
                      <span>{submissionLockedMessage}</span>
                    </div>
                  )}

                  <div className="flex justify-end pt-3 border-t border-[#DCE9FF]">
                    <Button
                      type="button"
                      size="lg"
                      disabled={!submissionDeadlineOpen}
                      className={PRIMARY_BTN_CLS}
                      onClick={() => {
                        if (!submissionDeadlineOpen) return;
                        setSubmissionStep("overview");
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      rightIcon={submissionDeadlineOpen ? <ArrowRight size={16} /> : <Lock size={15} />}
                    >
                      {submissionDeadlineOpen ? "Save & Next" : submissionNotStarted ? "Submissions Locked Until Open" : "Submissions Closed"}
                    </Button>
                  </div>
                </div>
              )}

              {isConfirmed && !isTeamParticipant && (
                <div className="card border-2 border-[#DCE9FF] bg-[#EEF4FF]/50 p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-[#B3D1FF] text-[11px] font-bold text-[#1565D8]">
                        <User size={12} /> Solo Builder
                      </span>
                      <p className="font-display font-bold text-base text-slate-900 pt-1">
                        Ready to submit your project?
                      </p>
                      <p className="text-xs text-slate-600">
                        {submissionDeadlineOpen
                          ? "Continue to Project overview when you are ready to build and submit your project."
                          : submissionLockedMessage}
                      </p>
                    </div>
                    {allowsTeams && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className={SECONDARY_BTN_CLS}
                        leftIcon={<Users size={14} />}
                        onClick={() => setShowTeamSetup(true)}
                      >
                        Form / Join a Team Instead
                      </Button>
                    )}
                  </div>
                  <div className="flex justify-end pt-3 border-t border-[#DCE9FF]">
                    <Button
                      type="button"
                      size="lg"
                      disabled={!submissionDeadlineOpen}
                      className={PRIMARY_BTN_CLS}
                      onClick={() => {
                        if (!submissionDeadlineOpen) return;
                        setSubmissionStep("overview");
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      rightIcon={submissionDeadlineOpen ? <ArrowRight size={16} /> : <Lock size={15} />}
                    >
                      {submissionDeadlineOpen ? "Save & Next" : submissionNotStarted ? "Submissions Locked Until Open" : "Submissions Closed"}
                    </Button>
                  </div>
                </div>
              )}

              <div className="card border-2 border-slate-200 p-5 sm:p-6 space-y-3">
                <h2 className="font-display font-bold text-base text-slate-900">What Happens Next</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {[
                    isTeamParticipant
                      ? {
                          step: "1",
                          title: "Form or Invite Teammates",
                          desc: "Create a team above or share your link so teammates join directly without registering again.",
                          icon: Users,
                          href: "/dashboard/teams",
                        }
                      : {
                          step: "1",
                          title: "Solo Registration Confirmed",
                          desc: "Your solo builder pass is active. You can submit directly once submissions open.",
                          icon: User,
                          href: `/hackathons/${hackathon.slug}`,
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
                      title: "Demo Day & Certificates",
                      desc: "Present your build to judges and download verified certificates.",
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
        )}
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
          currency: paymentCurrency,
          answers,
        },
      });

      if (!resp.requiresPayment) {
        const selectedTrackName = selectedTrackId
          ? hackathon.tracks?.find((t) => t.id === selectedTrackId)?.name
          : undefined;
        setConfirmedFallback({
          id: resp.registrationId ?? regId ?? `${hackathon.id}_${firebaseUser!.uid}`,
          hackathonId: hackathon.id,
          userId: firebaseUser!.uid,
          userEmail: firebaseUser!.email ?? undefined,
          status: (resp.status as Registration["status"]) || "confirmed",
          ticketId: resp.ticketId,
          trackId: selectedTrackId || undefined,
          trackName: selectedTrackName,
          participationMode,
          registrationType: "individual",
        });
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

      const verifyResp = await api<{ status?: string; ticketId?: string; registrationId?: string }>("/api/payments/verify", {
        method: "POST",
        body: {
          orderId: resp.orderId,
          razorpayOrderId: rzp.razorpay_order_id,
          razorpayPaymentId: rzp.razorpay_payment_id,
          razorpaySignature: rzp.razorpay_signature,
        },
      });
      setConfirmedFallback({
        id: verifyResp.registrationId ?? resp.registrationId ?? regId ?? `${hackathon.id}_${firebaseUser!.uid}`,
        hackathonId: hackathon.id,
        userId: firebaseUser!.uid,
        userEmail: firebaseUser!.email ?? undefined,
        status: (verifyResp.status as Registration["status"]) || "confirmed",
        ticketId: verifyResp.ticketId ?? resp.ticketId,
        participationMode,
        registrationType: "individual",
      });
      toast.success("🎉 Payment verified & ticket issued!");
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        const existingStatus = (err.details as { status?: Registration["status"] } | undefined)?.status ?? "confirmed";
        if (["confirmed", "checked_in", "pending_approval", "waitlisted"].includes(existingStatus)) {
          setConfirmedFallback({
            id: regId ?? `${hackathon.id}_${firebaseUser!.uid}`,
            hackathonId: hackathon.id,
            userId: firebaseUser!.uid,
            userEmail: firebaseUser!.email ?? undefined,
            status: existingStatus,
            registrationType: "individual",
          });
          toast.info("Already registered", "Loading your registration details.");
          return;
        }
      }
      if (err instanceof ApiClientError && err.code === "not_configured") {
        setError("Payments aren't configured yet. Add Razorpay keys or enable PAYMENTS_DEV_BYPASS=true in .env.local.");
      } else {
        const msg = err instanceof Error ? err.message : "Could not complete registration.";
        setError(msg);
        toast.error("Registration failed", msg);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function completeDevPayment() {
    if (!devCheckout?.orderId || !hackathon) return;
    setSubmitting(true);
    try {
      const verifyResp = await api<{ status?: string; ticketId?: string; registrationId?: string }>("/api/payments/verify", {
        method: "POST",
        body: { orderId: devCheckout.orderId, devBypass: true },
      });
      setConfirmedFallback({
        id: verifyResp.registrationId ?? devCheckout.registrationId ?? regId ?? `${hackathon.id}_${firebaseUser!.uid}`,
        hackathonId: hackathon.id,
        userId: firebaseUser!.uid,
        userEmail: firebaseUser!.email ?? undefined,
        status: (verifyResp.status as Registration["status"]) || "confirmed",
        ticketId: verifyResp.ticketId ?? devCheckout.ticketId,
        participationMode,
        registrationType: "individual",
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
  const displayTicketAfterCoupon = couponState?.ok ? couponState.total : displaySubtotal;
  const feeBreakdown = computeRegistrationFeeBreakdown(hackathon?.isFree ? 0 : displayTicketAfterCoupon);
  const displayTotal = feeBreakdown.total;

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

      {devCheckout ? (
        <div className="card border-2 border-amber-300 bg-amber-50 p-6 space-y-4">
          <p className="text-base font-bold text-amber-900">Test Payment Checkout (Dev Mode)</p>
          <p className="text-sm text-amber-800">
            Seat reserved for 15 minutes. Amount: <strong>{formatMoney(devCheckout.amount ?? 0)}</strong>.
          </p>
          <div className="flex gap-3">
            <Button onClick={completeDevPayment} loading={submitting} leftIcon={<CheckCircle2 size={15} />}>
              Complete Test Payment
            </Button>
            <Button variant="secondary" onClick={() => setDevCheckout(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {joinTeamCode && (
            <div className="card border-2 border-[#1565D8] bg-gradient-to-br from-[#EEF4FF] via-white to-[#E0EDFF] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
              <div className="space-y-1">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#1565D8] flex items-center gap-1.5">
                  <KeyRound size={14} /> Team Leader Invite Code
                </p>
                <p className="font-display font-bold text-base sm:text-lg text-slate-900">
                  Join directly with code <span className="font-mono text-[#1565D8]">{joinTeamCode}</span>
                </p>
                <p className="text-xs text-slate-600">
                  Your team leader has already registered and created the team — no separate registration is needed.
                </p>
              </div>
              <Button
                type="button"
                size="lg"
                className={PRIMARY_BTN_CLS}
                loading={directJoining}
                onClick={() => void handleDirectJoinTeam(joinTeamCode)}
                rightIcon={<ArrowRight size={16} />}
              >
                Accept Invite &amp; Join Team
              </Button>
            </div>
          )}

          {!regOpen ? (
            <div className="card border-2 border-slate-200 p-8 text-center space-y-2">
              <p className="font-display font-bold text-base text-slate-900">Registration has closed</p>
              <p className="text-xs text-slate-600">The registration deadline for this hackathon has passed.</p>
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

              {participationMode === "team" && (
                <div className="rounded-2xl border border-[#DCE9FF] bg-[#EEF4FF]/60 p-4 space-y-2.5">
                  <p className="text-xs font-bold text-slate-900">
                    Already invited by a registered Team Leader?
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Paste your 8-character team invite code below to join directly without filling out registration again. (Or continue below if you are the Team Leader registering first.)
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="flex-1">
                      <Input
                        placeholder="Enter 8-char invite code (e.g. NYJJ8BJL)"
                        leftAdornment={<KeyRound size={14} />}
                        value={joinTeamCode}
                        onChange={(e) => setJoinTeamCode(e.target.value.toUpperCase())}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      className={SECONDARY_BTN_CLS}
                      loading={directJoining}
                      disabled={!joinTeamCode.trim()}
                      onClick={() => void handleDirectJoinTeam(joinTeamCode)}
                      leftIcon={<Users size={14} />}
                    >
                      Join Team Directly
                    </Button>
                  </div>
                </div>
              )}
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

            <div className="p-4 rounded-2xl bg-[#EEF4FF]/60 border border-[#B3D1FF] space-y-2.5">
              {!hackathon.isFree && displayTotal > 0 && (
                <div className="space-y-1 text-xs text-slate-600 pb-2 border-b border-[#B3D1FF]/60">
                  <div className="flex items-center justify-between">
                    <span>Registration Fee</span>
                    <span className="font-semibold text-slate-900 tabular-nums">{formatMoney(feeBreakdown.ticketTotal)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>GST (Flat Tax)</span>
                    <span className="font-semibold text-slate-900 tabular-nums">+ {formatMoney(feeBreakdown.gstAmount)}</span>
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                <span>Total Due</span>
                <span className="font-display text-xl text-[#1565D8]">
                  {hackathon.isFree || displayTotal === 0
                    ? "Free"
                    : formatMoney(convertInrPaiseToCurrency(displayTotal, paymentCurrency).amountMinor, paymentCurrency)}
                </span>
              </div>
              {!hackathon.isFree && displayTotal > 0 && paymentCurrency !== "INR" && (
                <p className="text-[11px] font-medium text-slate-500 text-right">
                  Equivalent to {formatMoney(displayTotal, "INR")} INR
                </p>
              )}
              {!hackathon.isFree && displayTotal > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#B3D1FF]/60">
                  <label htmlFor="reg-currency" className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
                    <Globe size={13} className="text-[#1565D8]" /> Pay Worldwide (Select Currency)
                  </label>
                  <select
                    id="reg-currency"
                    value={paymentCurrency}
                    onChange={(e) => setPaymentCurrency(e.target.value as SupportedCurrency)}
                    className="text-xs font-bold text-slate-900 bg-white border border-[#B3D1FF] rounded-lg px-2 py-1 outline-none focus:border-[#1565D8]"
                  >
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c} ({CURRENCY_MAP[c].symbol})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {couponState?.ok && (
                <p className="text-xs text-emerald-700 font-semibold">Saved {formatMoney(couponState.discount)} with coupon</p>
              )}
              <p className="text-[11px] text-slate-600 flex items-center gap-1.5 pt-1">
                <ShieldCheck size={14} className="text-[#1565D8] shrink-0" />
                <span>Worldwide cards, UPI &amp; wallets · Instant QR check-in pass &amp; email</span>
              </p>
            </div>

            <Button
              type="submit"
              size="lg"
              className={`w-full ${PRIMARY_BTN_CLS}`}
              loading={submitting}
              leftIcon={hackathon.isFree || displayTotal === 0 ? <Rocket size={18} /> : <CreditCard size={18} />}
              rightIcon={<ArrowRight size={17} />}
            >
              {hackathon.isFree || displayTotal === 0
                ? "Confirm Registration"
                : `Pay ${formatMoney(convertInrPaiseToCurrency(displayTotal, paymentCurrency).amountMinor, paymentCurrency)} & Register`}
            </Button>
          </div>
        </form>
          )}
        </div>
      )}
    </div>
  );
}
