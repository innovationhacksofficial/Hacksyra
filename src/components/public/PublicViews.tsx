"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Award,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  Code2,
  CreditCard,
  Gavel,
  Globe,
  HelpCircle,
  Mail,
  QrCode,
  Search,
  Send,
  Shield,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import { api } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AuthProvider";
import { DEFAULT_LISTING_FEE_PAISE, usePlatformSettings, usePlatformStats } from "@/lib/data/hooks";
import { formatMoney } from "@/lib/domain/money";
import { AnimatedNumber, Button, Input, Select, Textarea, useToast } from "@/components/ui";

const SUPPORT_EMAIL = "support@innovationhacks.in";

function ContactFormInner() {
  const { user, firebaseUser } = useAuth();
  const params = useSearchParams();
  const toast = useToast();

  const isEnterprise = params.get("intent") === "enterprise";
  const initialTopic = (isEnterprise ? "enterprise" : "general") as
    | "general"
    | "organizer"
    | "enterprise"
    | "billing"
    | "report";

  const [name, setName] = useState(user?.displayName || firebaseUser?.displayName || "");
  const [email, setEmail] = useState(user?.email || firebaseUser?.email || "");
  const [topic, setTopic] = useState(initialTopic);
  const [subject, setSubject] = useState(isEnterprise ? "University & Enterprise Partnership Inquiry" : "");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sentResult, setSentResult] = useState<{ id: string; delivered?: boolean; mailtoHref: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();
    setSending(true);
    try {
      const res = await api<{ id: string; routedTo?: string; delivered?: boolean }>("/api/contact", {
        method: "POST",
        body: { name: name.trim(), email: email.trim(), topic, subject: cleanSubject, message: cleanMessage },
      });
      const mailtoHref = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`[${topic}] ${cleanSubject}`)}&body=${encodeURIComponent(`From: ${name.trim()} (${email.trim()})\n\n${cleanMessage}`)}`;
      setSentResult({ id: res.id, delivered: res.delivered, mailtoHref });
      toast.success("Message sent to support@innovationhacks.in", "Our team will reply by email.");
      setSubject("");
      setMessage("");
    } catch (err) {
      toast.error("Couldn't send message", err instanceof Error ? err.message : undefined);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="container-app py-10 sm:py-14 max-w-5xl space-y-10">
      <div className="max-w-2xl space-y-3">
        <span className="section-tag">Support &amp; Partnerships</span>
        <h1 className="font-display font-bold text-3xl sm:text-4xl text-slate-900">Contact HACKSYRA</h1>
        <p className="text-slate-600 text-sm sm:text-base">
          Questions about hosting a hackathon, Razorpay verification, college partnerships, or reporting an issue? Reach the Innovation Hacks team directly.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 card p-6 sm:p-8">
          {sentResult ? (
            <div className="py-8 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 size={28} />
              </div>
              <h2 className="font-display font-bold text-xl text-slate-900">Message sent to {SUPPORT_EMAIL}!</h2>
              <p className="text-sm text-slate-600">
                Reference ID <span className="font-mono font-semibold text-slate-900">{sentResult.id}</span>. Your message has been routed to{" "}
                <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-[#1565D8] hover:underline">
                  {SUPPORT_EMAIL}
                </a>
                .
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                {!sentResult.delivered && (
                  <a href={sentResult.mailtoHref} className="btn-primary btn-sm">
                    <Mail size={14} /> Also send via Email App
                  </a>
                )}
                <Button variant="secondary" onClick={() => setSentResult(null)}>
                  Send another message
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input label="Your Name *" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Priya Nair" />
                <Input label="Email Address *" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@college.edu" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Select label="Topic" value={topic} onChange={(e) => setTopic(e.target.value as typeof topic)}>
                  <option value="general">General Support</option>
                  <option value="organizer">Hosting &amp; Event Approval</option>
                  <option value="billing">Payments &amp; Refunds</option>
                  <option value="enterprise">Campus / Enterprise Partnership</option>
                  <option value="report">Safety or Moderation Report</option>
                </Select>
                <Input label="Subject *" required minLength={3} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="How can we help?" />
              </div>
              <Textarea label="Message *" required minLength={10} rows={5} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Share full details, hackathon slug, or order ID if applicable..." />
              <div className="flex justify-end">
                <Button type="submit" loading={sending} leftIcon={<Send size={15} />}>
                  Send Message
                </Button>
              </div>
            </form>
          )}
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="card p-6 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-[#EEF4FF] text-[#1565D8] flex items-center justify-center">
              <Mail size={18} />
            </div>
            <h2 className="font-display font-bold text-base text-slate-900">Direct Support</h2>
            <p className="text-xs sm:text-sm text-slate-600">
              All inquiries go straight to{" "}
              <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-[#1565D8] hover:underline">
                {SUPPORT_EMAIL}
              </a>
              . Looking for setup docs or judging guides? Check the Help Center first.
            </p>
            <Button variant="secondary" size="sm" href="/help" rightIcon={<ArrowRight size={14} />}>
              Browse Help Center
            </Button>
          </div>

          <div className="card p-6 space-y-3 bg-[#EEF4FF]/60 border-[#B3D1FF]">
            <h2 className="font-display font-bold text-base text-slate-900">Want to host right now?</h2>
            <p className="text-xs sm:text-sm text-slate-600">
              Any organizer or builder can launch a hackathon live at ₹0 listing cost through our 8-step organizer wizard.
            </p>
            <Button size="sm" href="/organizer/create">
              Launch a Hackathon
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ContactClient() {
  return (
    <Suspense fallback={<div className="container-app py-12" />}>
      <ContactFormInner />
    </Suspense>
  );
}

export function PricingClient() {
  const { firebaseUser } = useAuth();
  const { data: settings } = usePlatformSettings();
  const feePaise = settings?.listingFeeInPaise ?? DEFAULT_LISTING_FEE_PAISE;
  const isFreeListing = feePaise === 0;
  const hostHref = firebaseUser ? "/organizer/create" : "/signup?role=organizer&next=/organizer/create";

  return (
    <div className="container-app py-10 sm:py-14 space-y-12">
      <div className="text-center max-w-3xl mx-auto space-y-3">
        <span className="section-tag">Transparent Pricing</span>
        <h1 className="font-display font-bold text-3xl sm:text-5xl text-slate-900 tracking-tight">
          {isFreeListing
            ? "Free for builders. Zero cost to host."
            : "Free for builders. Simple listing for organizers."}
        </h1>
        <p className="text-slate-600 text-sm sm:text-base">
          {isFreeListing
            ? "Participants join hackathons, build teams, submit projects, and earn verifiable certificates for ₹0. Organizers host and publish hackathons live immediately at zero listing cost."
            : `Participants join hackathons, build teams, submit projects, and earn verifiable certificates for ₹0. Organizers pay a one-time ${formatMoney(feePaise)} listing fee per event.`}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-6xl mx-auto">
        <div className="card p-7 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <span className="badge-green">Builders &amp; Teams</span>
            <div>
              <h2 className="font-display font-bold text-xl text-slate-900">Participant Pass</h2>
              <p className="font-display font-extrabold text-3xl text-slate-900 mt-2">₹0 <span className="text-sm font-normal text-slate-500">forever</span></p>
            </div>
            <ul className="space-y-2.5 text-sm text-slate-600">
              {[
                "Join unlimited free hackathons",
                "Form teams with live chat channels",
                "Publish Devpost-style project portfolios",
                "QR check-in passes & verifiable PDF certificates",
              ].map((f) => (
                <li key={f} className="flex items-start gap-2">
                  <Check size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </div>
          <Button
            variant="secondary"
            href="/hackathons"
            className="w-full !rounded-full !border-[#B3D1FF] !bg-[#F8FBFF] !text-[#1565D8] !font-bold hover:!bg-[#EEF4FF] hover:!border-[#1565D8]"
            rightIcon={<ArrowRight size={15} />}
          >
            Browse Live Hackathons
          </Button>
        </div>

        <div className="card p-7 border-2 border-[#1565D8] bg-gradient-to-b from-[#EEF4FF]/50 to-white flex flex-col justify-between space-y-6 relative shadow-[0_14px_34px_-14px_rgba(21,101,216,0.24)]">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="badge-blue">Most Popular</span>
              <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                {isFreeListing ? "Instant Live Publish" : "Live Platform Rate"}
              </span>
            </div>
            <div>
              <h2 className="font-display font-bold text-xl text-slate-900">Standard Event Listing</h2>
              <p className="font-display font-extrabold text-3xl text-[#1565D8] mt-2">
                {isFreeListing ? "₹0" : formatMoney(feePaise)}{" "}
                <span className="text-sm font-normal text-slate-500">one-time / event</span>
              </p>
            </div>
            <ul className="space-y-2.5 text-sm text-slate-600">
              {[
                "8-step autosaved hackathon wizard",
                "Instant live publishing to public directory",
                "Auto team formation, LFT & WhatsApp group blasts",
                "Paid ticket tiers & promo coupons via Razorpay (2% fee)",
                "0% extra fee on free event registrations",
                "Weighted judge portal, leaderboards & bulk certificates",
              ].map((f) => (
                <li key={f} className="flex items-start gap-2">
                  <Check size={16} className="text-[#1565D8] shrink-0 mt-0.5" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </div>
          <Button
            href={hostHref}
            className="w-full !rounded-full !bg-gradient-to-r !from-[#0B3FD9] !via-[#1565D8] !to-[#0EA5E9] !text-white !font-bold !border-0 !shadow-[0_10px_24px_-6px_rgba(21,101,216,0.5)] hover:!shadow-[0_14px_28px_-6px_rgba(21,101,216,0.65)] hover:!-translate-y-0.5"
            rightIcon={<ArrowRight size={15} />}
          >
            Host a Hackathon
          </Button>
        </div>

        <div className="card p-7 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <span className="badge-gray">Campus &amp; Corporate</span>
            <div>
              <h2 className="font-display font-bold text-xl text-slate-900">University &amp; Enterprise</h2>
              <p className="font-display font-extrabold text-3xl text-slate-900 mt-2">Custom</p>
            </div>
            <ul className="space-y-2.5 text-sm text-slate-600">
              {[
                "Verified organization badge on all events",
                "Multi-event season leaderboards & sponsor tracks",
                "Dedicated moderation & custom SLA support",
                "Bulk institutional judge & mentor onboarding",
              ].map((f) => (
                <li key={f} className="flex items-start gap-2">
                  <Check size={16} className="text-slate-700 shrink-0 mt-0.5" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </div>
          <Button
            variant="secondary"
            href="/contact?intent=enterprise"
            className="w-full !rounded-full !border-slate-200 !font-bold hover:!border-[#1565D8]/60 hover:!bg-[#EEF4FF]/60 hover:!text-[#1565D8]"
          >
            Talk to Us
          </Button>
        </div>
      </div>
    </div>
  );
}

const FAQS = [
  {
    q: "What is HACKSYRA?",
    a: "HACKSYRA is a global hackathon discovery, team collaboration, judging, and event hosting platform operated by INNOVATION HACKS GLOBAL ECOSYSTEM PRIVATE LIMITED.",
  },
  {
    q: "How do I participate in a hackathon?",
    a: "Create a free account, browse live events on /hackathons, register solo or with a team, submit your project before the submission deadline, and access your verified certificate after winners are announced.",
  },
  {
    q: "Where can I find upcoming online hackathons?",
    a: "Browse /hackathons with the Online filter or visit /hackathons/discover/online-hackathons to view active virtual events worldwide.",
  },
  {
    q: "How can I organize a hackathon?",
    a: "Open /host and use the 8-step autosaved wizard covering basics, rules, location, timeline, judging panel, prizes, starter kit emails, and publish settings. Events go live immediately at ₹0 listing cost.",
  },
  {
    q: "Can colleges host hackathons on HACKSYRA?",
    a: "Yes. Colleges, student clubs, and faculty coordinators can host online, hybrid, or in-person hackathons with zero listing fees, QR check-in passes, weighted rubrics, and verifiable certificates.",
  },
  {
    q: "How do hackathon prizes and payouts work?",
    a: "Free hackathons have zero fees. For paid tickets processed via Razorpay, ₹3 flat GST is added at checkout and a 2% platform fee applies—settling 98% of ticket revenue to the organizer.",
  },
  {
    q: "Can beginners participate in hackathons?",
    a: "Yes. Many events welcome beginners and solo participants. Teams benefit from designers, researchers, writers, and developers alike.",
  },
  {
    q: "How do hackathon certificates work?",
    a: "When winners are announced, HACKSYRA automatically issues permanent lightweight verification records for confirmed/checked-in participants and winners. Recipients download PDFs dynamically with a QR code pointing to /verify/[serial].",
  },
  {
    q: "How do judges score projects without bias?",
    a: "Organizers configure weighted rubrics totaling 100% and can enable Blind Judging to hide team names and member details during evaluation.",
  },
];

export function HelpClient() {
  const [query, setQuery] = useState("");
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  const items = FAQS.filter(
    (f) => !query.trim() || `${f.q} ${f.a}`.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div className="container-app py-10 sm:py-14 max-w-4xl space-y-8">
      <div className="space-y-3">
        <span className="section-tag">Help Center</span>
        <h1 className="font-display font-bold text-3xl sm:text-4xl text-slate-900">Frequently Asked Questions</h1>
        <p className="text-sm sm:text-base text-slate-600">Answers for hackers, organizers, and judges using HACKSYRA.</p>
      </div>

      <Input
        placeholder="Search questions (e.g. Razorpay, QR, team, certificates)..."
        leftAdornment={<Search size={16} />}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      <div className="space-y-3">
        {items.length === 0 ? (
          <div className="card p-8 text-center text-sm text-slate-500">
            No matching questions found.{" "}
            <Link href="/contact" className="text-[#1565D8] font-semibold hover:underline">
              Ask our support team
            </Link>
            .
          </div>
        ) : (
          items.map((item, idx) => {
            const open = openIdx === idx;
            return (
              <div key={item.q} className="card overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenIdx(open ? null : idx)}
                  className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 min-h-[52px]"
                >
                  <span className="font-display font-bold text-sm sm:text-base text-slate-900">{item.q}</span>
                  <ChevronDown size={18} className={`text-slate-400 shrink-0 transition-transform ${open ? "rotate-180 text-[#1565D8]" : ""}`} />
                </button>
                {open && <div className="px-5 pb-4 text-sm text-slate-600 leading-relaxed border-t border-slate-100 pt-3">{item.a}</div>}
              </div>
            );
          })
        )}
      </div>

      <div className="card p-6 bg-[#EEF4FF]/60 border-[#B3D1FF] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <HelpCircle size={22} className="text-[#1565D8] shrink-0 mt-0.5" />
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">Still need assistance?</h2>
            <p className="text-xs sm:text-sm text-slate-600">Send a message directly to the Innovation Hacks team.</p>
          </div>
        </div>
        <Button href="/contact">Contact Support</Button>
      </div>
    </div>
  );
}

export function AboutClient() {
  const { data: stats } = usePlatformStats();

  return (
    <div className="container-app py-10 sm:py-16 space-y-14">
      <div className="text-center max-w-3xl mx-auto space-y-4">
        <span className="section-tag">
          <Zap size={13} /> An Innovation Hacks Product
        </span>
        <h1 className="font-display font-bold text-3xl sm:text-5xl text-slate-900 tracking-tight leading-tight">
          Where Builders Compete, Ship Real Code, and Get Recognized
        </h1>
        <p className="text-slate-600 text-base sm:text-lg leading-relaxed">
          HACKSYRA combines structured event operations, real-time team collaboration, verifiable judging, and authentic builder portfolios into one unified platform.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[
          {
            icon: Globe,
            title: "Open Discovery",
            text: "Every public hackathon is admin-verified before going live so deadlines, eligibility, tracks, and prize pools stay transparent.",
          },
          {
            icon: Code2,
            title: "Immutable Submissions",
            text: "Deadline-locked submission snapshots, GitHub repos, demos, and weighted rubric evaluations build provable proof of work.",
          },
          {
            icon: Award,
            title: "Verifiable Credentials",
            text: "Tamper-resistant certificates and live leaderboards ensure achievements can be verified by recruiters anywhere.",
          },
        ].map((p) => {
          const Icon = p.icon;
          return (
            <div key={p.title} className="card p-6 sm:p-7 space-y-3">
              <div className="w-11 h-11 rounded-xl bg-[#EEF4FF] text-[#1565D8] flex items-center justify-center">
                <Icon size={22} />
              </div>
              <h2 className="font-display font-bold text-lg text-slate-900">{p.title}</h2>
              <p className="text-sm text-slate-600 leading-relaxed">{p.text}</p>
            </div>
          );
        })}
      </div>

      {/* Live Firestore Platform Stats */}
      <div className="card p-7 sm:p-10 bg-gradient-to-br from-[#EEF4FF] via-white to-white border-[#B3D1FF] space-y-6">
        <div className="max-w-2xl space-y-2">
          <span className="badge-blue">Live Platform Telemetry</span>
          <h2 className="font-display font-bold text-2xl sm:text-3xl text-slate-900">Built by Innovation Hacks</h2>
          <p className="text-sm text-slate-600">
            Real-time numbers synced directly from live platform activity — zero inflated vanity counters.
          </p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 pt-2">
          <div className="p-4 rounded-2xl bg-white border border-slate-200">
            <span className="font-display font-bold text-2xl sm:text-3xl text-[#1565D8] block">
              <AnimatedNumber value={stats?.liveHackathons ?? 0} />
            </span>
            <span className="text-xs font-medium text-slate-500">Live Hackathons</span>
          </div>
          <div className="p-4 rounded-2xl bg-white border border-slate-200">
            <span className="font-display font-bold text-2xl sm:text-3xl text-slate-900 block">
              <AnimatedNumber value={stats?.users ?? 0} />
            </span>
            <span className="text-xs font-medium text-slate-500">Registered Builders</span>
          </div>
          <div className="p-4 rounded-2xl bg-white border border-slate-200">
            <span className="font-display font-bold text-2xl sm:text-3xl text-emerald-700 block">
              <AnimatedNumber value={stats?.totalRegistrations ?? 0} />
            </span>
            <span className="text-xs font-medium text-slate-500">Event Registrations</span>
          </div>
          <div className="p-4 rounded-2xl bg-white border border-slate-200">
            <span className="font-display font-bold text-2xl sm:text-3xl text-indigo-700 block">
              <AnimatedNumber value={stats?.totalProjects ?? 0} />
            </span>
            <span className="text-xs font-medium text-slate-500">Shipped Projects</span>
          </div>
        </div>
      </div>

      <div className="text-center flex flex-wrap justify-center gap-3">
        <Button size="lg" href="/hackathons">
          Explore Hackathons
        </Button>
        <Button size="lg" variant="secondary" href="/host">
          Host an Event
        </Button>
      </div>
    </div>
  );
}

export function HostClient() {
  const { firebaseUser } = useAuth();
  const { data: settings } = usePlatformSettings();
  const feePaise = settings?.listingFeeInPaise ?? DEFAULT_LISTING_FEE_PAISE;
  const isFreeListing = feePaise === 0;
  const hostHref = firebaseUser ? "/organizer/create" : "/signup?role=organizer&next=/organizer/create";

  const features = [
    { icon: Zap, title: "8-Step Autosaved Wizard", description: "Configure tracks, cash/swag prizes, schedules, eligibility, and custom forms without losing progress." },
    { icon: CreditCard, title: "Razorpay Checkout & Coupons", description: "Launch free or paid ticket tiers with 15-minute seat reservations, percentage/flat coupons, and GST invoices." },
    { icon: QrCode, title: "Built-in QR Check-In", description: "Scan attendee passes from any phone camera right inside the Organizer Console." },
    { icon: Users, title: "Team Formation & Real-Time Chat", description: "Invite-code teams, captain transfer, open recruitment, and synced Firestore team channels." },
    { icon: Gavel, title: "Weighted & Blind Judging", description: "Custom percentage rubrics, conflict-of-interest handling, and instant rank computation." },
    { icon: BarChart3, title: "Live Analytics & Certificates", description: "Real-time registration charts, one-click winner blasts, and verifiable PDF certificates." },
  ];

  return (
    <div className="container-app py-10 sm:py-16 space-y-16">
      <div className="text-center max-w-3xl mx-auto space-y-5">
        <span className="section-tag">
          <Trophy size={13} /> For Organizers
        </span>
        <h1 className="font-display font-bold text-3xl sm:text-5xl text-slate-900 tracking-tight leading-tight">
          Host a Hackathon from Draft to Certificates in Minutes
        </h1>
        <p className="text-slate-600 text-base sm:text-lg leading-relaxed">
          {isFreeListing
            ? "Build your hackathon step by step, publish live immediately at zero listing cost, and unlock registrations, QR check-in, judging, and payouts."
            : `Build your hackathon step by step, publish with a one-time ${formatMoney(feePaise)} listing fee via Razorpay, and unlock registrations, QR check-in, judging, and payouts.`}
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Button size="lg" href={hostHref} rightIcon={<ArrowRight size={17} />}>
            Start Building Your Event
          </Button>
          <Button size="lg" variant="secondary" href="/pricing">
            See Pricing Details
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {features.map((f) => {
          const Icon = f.icon;
          return (
            <div key={f.title} className="card p-6 space-y-3">
              <div className="w-11 h-11 rounded-xl bg-[#EEF4FF] text-[#1565D8] flex items-center justify-center">
                <Icon size={20} />
              </div>
              <h2 className="font-display font-bold text-base sm:text-lg text-slate-900">{f.title}</h2>
              <p className="text-sm text-slate-600 leading-relaxed">{f.description}</p>
            </div>
          );
        })}
      </div>

      <div className="card p-7 sm:p-10 bg-gradient-to-r from-[#1565D8] to-[#0B4EB0] text-white flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-xl">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-100">
            <Shield size={14} /> Instant Live Launch
          </div>
          <h2 className="font-display font-bold text-2xl sm:text-3xl">Ready to launch your next hackathon?</h2>
          <p className="text-sm text-blue-100">
            {isFreeListing
              ? "Launch at zero cost and reach developers, students, and innovators across India and globally."
              : `One-time ${formatMoney(feePaise)} listing fee — reach developers, students, and innovators across India and globally.`}
          </p>
        </div>
        <div className="flex flex-wrap gap-3 shrink-0">
          <Link href={hostHref} className="btn bg-white text-[#1565D8] hover:bg-blue-50 btn-lg font-bold">
            <Trophy size={16} /> Launch Hackathon
          </Link>
        </div>
      </div>
    </div>
  );
}
