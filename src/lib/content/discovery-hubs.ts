import type { Hackathon } from "@/types";

export type DiscoveryHub = {
  slug: string;
  title: string;
  shortLabel: string;
  eyebrow: string;
  description: string;
  intro: string;
  kind: "topic" | "country" | "city";
  keywords: string[];
  faqs: Array<{ q: string; a: string }>;
  match: (h: Partial<Hackathon>) => boolean;
  /** Whether to include in primary sitemap & footer quick links. */
  indexable?: boolean;
};

function norm(v?: string | null): string {
  return (v || "").trim().toLowerCase();
}

function matchesText(h: Partial<Hackathon>, needles: string[]): boolean {
  const hay = [
    h.name,
    h.tagline,
    h.summary,
    h.category,
    ...(h.themes ?? []),
    ...(h.technologies ?? []),
    ...(h.searchKeywords ?? []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return needles.some((n) => hay.includes(n));
}

function matchesCountry(h: Partial<Hackathon>, codesAndNames: string[]): boolean {
  const country = norm(h.country);
  const city = norm(h.city);
  const venue = norm(h.venueName);
  return codesAndNames.some((c) => country === c || country.includes(c) || city.includes(c) || venue.includes(c));
}

export const DISCOVERY_HUBS: DiscoveryHub[] = [
  // ── Topics ─────────────────────────────────────────────────────────────────
  {
    slug: "online-hackathons",
    title: "Online Hackathons 2026 & 2027 — Global Virtual Coding Challenges",
    shortLabel: "Online Hackathons",
    eyebrow: "Virtual & Global",
    description:
      "Discover upcoming online hackathons open worldwide on HACKSYRA. Join free or paid virtual coding sprints from anywhere, form teams, and win cash prizes and verified certificates.",
    intro:
      "Online hackathons let students, developers, and designers compete from anywhere with zero travel overhead. Every event below lists accurate timezone-converted deadlines, team size limits, and transparent entry fees.",
    kind: "topic",
    keywords: ["online hackathons", "virtual hackathon platform", "online hackathons 2026", "online hackathons 2027", "remote coding competitions"],
    faqs: [
      {
        q: "Can I join online hackathons from any country?",
        a: "Yes. Most online hackathons on HACKSYRA accept global participation unless an organizer explicitly restricts eligibility.",
      },
      {
        q: "Do online hackathons issue certificates?",
        a: "Yes. When official winners are announced, permanent QR-verified participation and winner certificates are issued automatically to confirmed participants.",
      },
    ],
    match: (h) => h.mode === "online" || h.mode === "hybrid",
    indexable: true,
  },
  {
    slug: "ai-hackathons",
    title: "AI Hackathons 2026 & 2027 — ML, GenAI & Agentic Challenges",
    shortLabel: "AI Hackathons",
    eyebrow: "AI & Machine Learning",
    description:
      "Browse live and upcoming AI, machine learning, generative AI, LLM, and agentic coding hackathons on HACKSYRA. Build real-world AI prototypes and compete globally.",
    intro:
      "Explore AI and ML hackathons focused on practical retrieval systems, multimodal models, developer copilots, automation agents, and applied data science.",
    kind: "topic",
    keywords: ["AI hackathons", "machine learning hackathons", "generative AI hackathon", "LLM coding competitions", "AI hackathons 2026"],
    faqs: [
      {
        q: "Do I need prior ML research experience for AI hackathons?",
        a: "No. Many AI hackathons welcome full-stack developers, product designers, and students using modern APIs, open-weight models, and clear workflow engineering.",
      },
    ],
    match: (h) => h.category === "ai_ml" || matchesText(h, ["ai", "ml", "machine learning", "llm", "genai", "artificial intelligence", "agent"]),
    indexable: true,
  },
  {
    slug: "free-hackathons",
    title: "Free Hackathons — Join Coding Competitions at ₹0 Entry Fee",
    shortLabel: "Free Hackathons",
    eyebrow: "Zero Entry Fee",
    description:
      "Explore free-to-join online, campus, and hybrid hackathons on HACKSYRA with ₹0 registration fee, team formation tools, cash & swag prizes, and verified certificates.",
    intro:
      "Every hackathon listed here charges ₹0 for participant registration. Register in seconds, join solo or with a team, build your project, and showcase it publicly.",
    kind: "topic",
    keywords: ["free hackathons", "free online hackathons", "free student hackathons", "free coding competitions"],
    faqs: [
      {
        q: "Are free hackathons really ₹0 to join?",
        a: "Yes. Events listed in Free Mode have zero registration or checkout fees for students and builders.",
      },
    ],
    match: (h) => h.isFree === true || (h.lowestTicketPriceInPaise ?? 0) === 0,
    indexable: true,
  },
  {
    slug: "student-hackathons",
    title: "Student Hackathons — College & University Innovation Sprints",
    shortLabel: "Student Hackathons",
    eyebrow: "Students & Campuses",
    description:
      "Find beginner-friendly student and inter-college hackathons on HACKSYRA. Learn by shipping real projects, teaming up globally, and earning verifiable certificates.",
    intro:
      "Built for undergraduate, postgraduate, and high-school innovators looking to build portfolios, collaborate across campuses, and win scholarships, hardware, or cash awards.",
    kind: "topic",
    keywords: ["student hackathons", "college hackathons", "university hackathons", "hackathon platform for colleges"],
    faqs: [
      {
        q: "Can colleges host student hackathons on HACKSYRA?",
        a: "Yes. Colleges, clubs, and faculty coordinators can publish and manage hackathons using the 8-step builder.",
      },
    ],
    match: (h) => h.studentsOnly === true || h.difficulty === "beginner" || h.difficulty === "open" || matchesText(h, ["student", "college", "university", "campus"]),
    indexable: true,
  },
  {
    slug: "cash-prize-hackathons",
    title: "Hackathons with Cash Prizes & High-Value Rewards",
    shortLabel: "Cash Prize Hackathons",
    eyebrow: "Prizes & Rewards",
    description:
      "Compete in verified global and Indian hackathons offering cash prizes, hardware awards, cloud credits, and official winner certificates on HACKSYRA.",
    intro:
      "Discover active hackathons with published prize pools—covering both cash awards and non-cash hardware, internship, or credit rewards with transparent estimated worth.",
    kind: "topic",
    keywords: ["hackathons with cash prizes", "paid prize hackathons", "coding competitions with prizes"],
    faqs: [
      {
        q: "How are hackathon prize totals displayed on HACKSYRA?",
        a: "Total prize pools combine published cash amounts and organizer-declared estimated worth for non-cash items like laptops, phones, or cloud credits.",
      },
    ],
    match: (h) => (h.totalPrizeInPaise ?? 0) > 0 || (h.prizes?.length ?? 0) > 0,
    indexable: true,
  },
  {
    slug: "web3-hackathons",
    title: "Web3 & Blockchain Hackathons — Build Decentralized Apps",
    shortLabel: "Web3 Hackathons",
    eyebrow: "Web3 & Blockchain",
    description:
      "Join Web3, blockchain, smart-contract, DeFi, and decentralized identity hackathons hosted on HACKSYRA.",
    intro:
      "Discover hackathons spanning smart contracts, privacy protocols, on-chain developer tooling, and decentralized finance.",
    kind: "topic",
    keywords: ["Web3 hackathons", "blockchain hackathons", "smart contract competitions"],
    faqs: [
      {
        q: "Can beginners join Web3 hackathons?",
        a: "Yes. Teams regularly pair frontend and product builders with protocol documentation and starter templates.",
      },
    ],
    match: (h) => h.category === "web3" || matchesText(h, ["web3", "blockchain", "defi", "solidity", "ethereum", "solana", "crypto"]),
    indexable: true,
  },

  // ── Countries (Global & Regional SEO) ──────────────────────────────────────
  {
    slug: "india",
    title: "Hackathons in India 2026 & 2027 — Online, College & City Events",
    shortLabel: "India",
    eyebrow: "Country Hub · India",
    description:
      "Explore upcoming hackathons in India including inter-college sprints, AI challenges, national coding competitions, and global online events open to Indian builders.",
    intro:
      "HACKSYRA connects student developers, universities, startups, and enterprises across India with both national in-person events and global online hackathons supporting INR registration and UPI/Razorpay checkout.",
    kind: "country",
    keywords: ["hackathons in India", "Indian hackathons 2026", "online hackathons India", "college hackathons India"],
    faqs: [
      {
        q: "Does HACKSYRA support Indian payments and UPI?",
        a: "Yes. Paid hackathons hosted on HACKSYRA process INR registrations via Razorpay, supporting UPI, cards, and netbanking.",
      },
    ],
    match: (h) => h.mode === "online" || matchesCountry(h, ["in", "india", "bengaluru", "bangalore", "hyderabad", "chennai", "mumbai", "delhi", "pune", "kolkata"]),
    indexable: true,
  },
  {
    slug: "united-states",
    title: "Hackathons in the USA — Online & Hybrid Global Challenges",
    shortLabel: "United States",
    eyebrow: "Country Hub · USA",
    description:
      "Discover upcoming hackathons open to builders and students in the United States, including global online AI, FinTech, and open-innovation events on HACKSYRA.",
    intro:
      "Join international online hackathons and US-accessible innovation sprints with automatic local timezone conversion and shareable verified certificates.",
    kind: "country",
    keywords: ["hackathons in USA", "US student hackathons", "online hackathons USA"],
    faqs: [
      {
        q: "Are deadlines automatically converted to US timezones?",
        a: "Yes. HACKSYRA displays both the organizer's official timezone and your browser's local timezone automatically.",
      },
    ],
    match: (h) => h.mode === "online" || matchesCountry(h, ["us", "usa", "united states", "san francisco", "new york", "seattle", "austin"]),
    indexable: true,
  },
  {
    slug: "united-kingdom",
    title: "Hackathons in the UK — Online & International Coding Events",
    shortLabel: "United Kingdom",
    eyebrow: "Country Hub · UK",
    description:
      "Find online and hybrid hackathons open to UK students, universities, and developers on HACKSYRA.",
    intro:
      "Explore global virtual hackathons and UK-friendly coding challenges with transparent deadlines, judging criteria, and verified certificates.",
    kind: "country",
    keywords: ["hackathons in UK", "UK student hackathons", "London hackathons"],
    faqs: [
      {
        q: "Can UK universities host events on HACKSYRA?",
        a: "Yes. Any university society or organization can launch and manage hackathons online or hybrid.",
      },
    ],
    match: (h) => h.mode === "online" || matchesCountry(h, ["gb", "uk", "united kingdom", "london", "manchester"]),
    indexable: true,
  },
  {
    slug: "canada",
    title: "Hackathons in Canada — Student & Global Online Hackathons",
    shortLabel: "Canada",
    eyebrow: "Country Hub · Canada",
    description:
      "Browse upcoming hackathons accessible from Canada covering AI, developer tools, FinTech, and open innovation on HACKSYRA.",
    intro:
      "Participate in global coding sprints and hybrid challenges with local timezone scheduling and instant team matching.",
    kind: "country",
    keywords: ["hackathons in Canada", "Canadian student hackathons", "Toronto hackathons"],
    faqs: [
      {
        q: "Are global online hackathons open to Canadian students?",
        a: "Yes. Online hackathons marked global welcome participants from Canada and worldwide.",
      },
    ],
    match: (h) => h.mode === "online" || matchesCountry(h, ["ca", "canada", "toronto", "vancouver", "montreal"]),
    indexable: true,
  },
  {
    slug: "germany",
    title: "Hackathons in Germany — Online & European Innovation Sprints",
    shortLabel: "Germany",
    eyebrow: "Country Hub · Germany",
    description:
      "Discover online and international hackathons open to developers and students across Germany on HACKSYRA.",
    intro:
      "Connect with builders across Europe and worldwide in AI, sustainability, Web3, and engineering hackathons.",
    kind: "country",
    keywords: ["hackathons in Germany", "Berlin hackathons", "online hackathons Germany"],
    faqs: [
      {
        q: "Can European teams collaborate asynchronously?",
        a: "Yes. HACKSYRA includes built-in team invite links, real-time team chat, and timezone-aware submission windows.",
      },
    ],
    match: (h) => h.mode === "online" || matchesCountry(h, ["de", "germany", "berlin", "munich"]),
    indexable: true,
  },
  {
    slug: "uae",
    title: "Hackathons in the UAE — Dubai, Abu Dhabi & Global Online Events",
    shortLabel: "UAE",
    eyebrow: "Country Hub · UAE",
    description:
      "Explore upcoming hackathons open to students, startups, and developers in the UAE and globally on HACKSYRA.",
    intro:
      "Join AI, FinTech, smart-city, and global online coding challenges with timezone-aware schedules and QR-verified credentials.",
    kind: "country",
    keywords: ["hackathons in UAE", "Dubai hackathons", "Abu Dhabi hackathons"],
    faqs: [
      {
        q: "Can UAE startups and colleges host hackathons on HACKSYRA?",
        a: "Yes. Organizers worldwide can configure online, hybrid, or in-person hackathons using the 8-step builder.",
      },
    ],
    match: (h) => h.mode === "online" || matchesCountry(h, ["ae", "uae", "united arab emirates", "dubai", "abu dhabi"]),
    indexable: true,
  },
  {
    slug: "singapore",
    title: "Hackathons in Singapore — APAC & Global Online Coding Events",
    shortLabel: "Singapore",
    eyebrow: "Country Hub · Singapore",
    description:
      "Find online and international hackathons open to developers, universities, and startups in Singapore on HACKSYRA.",
    intro:
      "Discover APAC-friendly and global online hackathons spanning AI, Web3, FinTech, and cloud engineering.",
    kind: "country",
    keywords: ["hackathons in Singapore", "Singapore coding competitions", "APAC hackathons"],
    faqs: [
      {
        q: "Are Singapore students eligible for online global prizes?",
        a: "Yes, for all events marked open to global participation; check each event's official rules tab for eligibility details.",
      },
    ],
    match: (h) => h.mode === "online" || matchesCountry(h, ["sg", "singapore"]),
    indexable: true,
  },
  {
    slug: "australia",
    title: "Hackathons in Australia — Online & Global Innovation Challenges",
    shortLabel: "Australia",
    eyebrow: "Country Hub · Australia",
    description:
      "Browse live and upcoming hackathons open to Australian students, developers, and startups on HACKSYRA.",
    intro:
      "Compete in online global sprints and APAC-accessible challenges with automatic AEST/AEDT deadline conversion.",
    kind: "country",
    keywords: ["hackathons in Australia", "Sydney hackathons", "Melbourne hackathons"],
    faqs: [
      {
        q: "How do hackathon submission windows work for Australia?",
        a: "HACKSYRA converts every start, close, and judging deadline to your browser's local timezone automatically.",
      },
    ],
    match: (h) => h.mode === "online" || matchesCountry(h, ["au", "australia", "sydney", "melbourne", "brisbane"]),
    indexable: true,
  },

  // ── Major Indian Tech City Hubs ────────────────────────────────────────────
  {
    slug: "bengaluru",
    title: "Hackathons in Bengaluru — In-Person, Hybrid & Online Events",
    shortLabel: "Bengaluru",
    eyebrow: "City Hub · Bengaluru",
    description:
      "Explore upcoming hackathons hosted in Bengaluru and global online hackathons open to Bengaluru developers and students.",
    intro:
      "Discover AI, startup, and college hackathons open to Bengaluru's builder community, including virtual global sprints with zero entry fee.",
    kind: "city",
    keywords: ["hackathons in Bengaluru", "Bangalore hackathons", "Bengaluru coding competitions"],
    faqs: [
      {
        q: "Can Bengaluru colleges host events on HACKSYRA?",
        a: "Yes. Colleges and developer communities can host in-person, hybrid, or online hackathons with built-in QR check-in.",
      },
    ],
    match: (h) => h.mode === "online" || matchesCountry(h, ["bengaluru", "bangalore"]),
    indexable: true,
  },
  {
    slug: "hyderabad",
    title: "Hackathons in Hyderabad — Campus, Hybrid & Online Challenges",
    shortLabel: "Hyderabad",
    eyebrow: "City Hub · Hyderabad",
    description:
      "Browse hackathons hosted in Hyderabad and global online competitions open to Hyderabad students and engineers.",
    intro:
      "Find live AI, cloud, FinTech, and student innovation sprints accessible from Hyderabad.",
    kind: "city",
    keywords: ["hackathons in Hyderabad", "Hyderabad college hackathons"],
    faqs: [
      {
        q: "Are there online hackathons open right now for Hyderabad students?",
        a: "Yes. All online global events shown below are open to Hyderabad builders alongside local in-person events.",
      },
    ],
    match: (h) => h.mode === "online" || matchesCountry(h, ["hyderabad"]),
    indexable: true,
  },
  {
    slug: "chennai",
    title: "Hackathons in Chennai — College, Hybrid & Online Competitions",
    shortLabel: "Chennai",
    eyebrow: "City Hub · Chennai",
    description:
      "Discover upcoming hackathons in Chennai and global virtual hackathons open to Chennai student and developer communities.",
    intro:
      "Explore coding sprints, AI hackathons, and university challenges welcoming builders from Chennai.",
    kind: "city",
    keywords: ["hackathons in Chennai", "Chennai student hackathons"],
    faqs: [
      {
        q: "Can student teams from Chennai register together?",
        a: "Yes. Create a team after registering and invite classmates using your team's invite link.",
      },
    ],
    match: (h) => h.mode === "online" || matchesCountry(h, ["chennai"]),
    indexable: true,
  },
  {
    slug: "mumbai",
    title: "Hackathons in Mumbai — FinTech, AI & Global Online Events",
    shortLabel: "Mumbai",
    eyebrow: "City Hub · Mumbai",
    description:
      "Find hackathons in Mumbai and online global hackathons open to Mumbai developers, designers, and students.",
    intro:
      "Browse active FinTech, AI, Web3, and student hackathons welcoming participants from Mumbai.",
    kind: "city",
    keywords: ["hackathons in Mumbai", "Mumbai hackathons 2026"],
    faqs: [
      {
        q: "Are free hackathons available for Mumbai students?",
        a: "Yes. Filter by Free Entry or visit the Free Hackathons hub to join at ₹0.",
      },
    ],
    match: (h) => h.mode === "online" || matchesCountry(h, ["mumbai"]),
    indexable: true,
  },
  {
    slug: "delhi",
    title: "Hackathons in Delhi NCR — Campus, Hybrid & Online Events",
    shortLabel: "Delhi NCR",
    eyebrow: "City Hub · Delhi NCR",
    description:
      "Explore upcoming hackathons in Delhi NCR and global online coding sprints open to students and developers across the region.",
    intro:
      "Connect with builders across Delhi, Noida, and Gurugram through live campus and online hackathons.",
    kind: "city",
    keywords: ["hackathons in Delhi", "Delhi NCR hackathons", "Noida hackathons"],
    faqs: [
      {
        q: "Can Delhi NCR organizers manage QR check-ins on HACKSYRA?",
        a: "Yes. Every confirmed attendee receives a tamper-proof QR ticket scannable from any phone browser.",
      },
    ],
    match: (h) => h.mode === "online" || matchesCountry(h, ["delhi", "noida", "gurugram", "gurgaon"]),
    indexable: true,
  },
  // ── High-Intent Competitor-Gap Hubs ────────────────────────────────────────
  {
    slug: "hackathons-with-certificates",
    title: "Hackathons with Free Verified Certificates (2026 & 2027) — QR Verifiable",
    shortLabel: "Verified Certificates",
    eyebrow: "QR-Verified Credentials",
    description:
      "Join online, campus, and global hackathons on HACKSYRA that automatically issue permanent QR-verified participation and winner certificates.",
    intro:
      "Every confirmed or checked-in participant on HACKSYRA receives a permanent, QR-verifiable certificate tied to a unique serial URL—ready for LinkedIn, resumes, and college credits.",
    kind: "topic",
    keywords: [
      "hackathons with certificates",
      "free hackathon certificates",
      "verified hackathon certificate",
      "online hackathon with certificate",
      "QR verified participation certificate",
    ],
    faqs: [
      {
        q: "Are HACKSYRA participation certificates free and verifiable?",
        a: "Yes. Participation certificates are issued automatically at zero extra fee on the Winners Announcement date and include a permanent QR verification link at /verify/{serial}.",
      },
      {
        q: "Can employers or colleges verify my hackathon certificate?",
        a: "Yes. Anyone can scan the QR code or open the verification link to confirm the participant name, event name, organizer, and issue date.",
      },
    ],
    match: () => true,
    indexable: true,
  },
  {
    slug: "hackathons-with-cash-prizes",
    title: "Hackathons with Cash Prizes 2026 & 2027 — Global & India Prize Pools",
    shortLabel: "Cash Prizes",
    eyebrow: "Rewards & Grants",
    description:
      "Discover live and upcoming hackathons featuring transparent cash prizes, internships, hardware awards, and sponsored developer grants on HACKSYRA.",
    intro:
      "Compare prize pools transparently before you register. Every hackathon listed here publishes verified prize slots and award breakdowns upfront.",
    kind: "topic",
    keywords: [
      "hackathons with cash prizes",
      "coding competitions with prizes",
      "global hackathons prize pool",
      "hackathons with internships",
    ],
    faqs: [
      {
        q: "How are hackathon cash prizes announced and verified?",
        a: "Organizers list cash and non-cash prizes publicly on the hackathon page. Winners are published manually by the organizer after judging concludes.",
      },
    ],
    match: (h) => (h.totalPrizeInPaise ?? 0) > 0 || (h.prizes?.length ?? 0) > 0,
    indexable: true,
  },
  {
    slug: "beginner-friendly-hackathons",
    title: "Beginner-Friendly Hackathons — First-Time Coders & Solo Builders",
    shortLabel: "Beginner Friendly",
    eyebrow: "Start Building",
    description:
      "Find beginner-friendly hackathons on HACKSYRA welcoming first-time hackers, solo builders, designers, and students with guided timelines and team matching.",
    intro:
      "You don't need prior wins to compete. Filter solo-allowed and beginner-welcoming coding sprints below to ship your first portfolio project and earn verified credentials.",
    kind: "topic",
    keywords: [
      "beginner friendly hackathons",
      "first time hackathon",
      "solo hackathons",
      "hackathons for beginners 2026",
    ],
    faqs: [
      {
        q: "Can I join a hackathon alone as a beginner?",
        a: "Yes. Many HACKSYRA events allow solo participation, and you can also browse open public teams looking for teammates.",
      },
    ],
    match: (h) => h.allowSolo === true || matchesText(h, ["beginner", "starter", "student", "all skill", "open innovation"]),
    indexable: true,
  },
  {
    slug: "college-hackathons-india",
    title: "College & University Hackathons in India (2026 & 2027)",
    shortLabel: "College Hackathons India",
    eyebrow: "India Campus Ecosystem",
    description:
      "Browse inter-college, university, and national hackathons across India on HACKSYRA—plus launch your own campus event with QR check-in passes and weighted judging.",
    intro:
      "Built for Indian engineering colleges, student chapters, and national innovators. Discover active campus and online events or run your college's hackathon end-to-end.",
    kind: "country",
    keywords: [
      "college hackathons India",
      "inter college hackathon 2026",
      "engineering student hackathons India",
      "national hackathon India",
    ],
    faqs: [
      {
        q: "Can Indian colleges run paid or free hackathons on HACKSYRA?",
        a: "Yes. Colleges can host free events or collect paid ticket registrations through Razorpay with automated GST invoices, QR check-in passes, and 98% payout on paid tiers.",
      },
    ],
    match: (h) => Boolean(h.studentsOnly) || h.mode === "online" || matchesCountry(h, ["india", "in", "chennai", "bengaluru", "bangalore", "mumbai", "delhi", "hyderabad", "pune"]),
    indexable: true,
  },
  {
    slug: "web-development-hackathons",
    title: "Web Development & Full-Stack Hackathons (2026 & 2027)",
    shortLabel: "Web Dev Hackathons",
    eyebrow: "Full-Stack & SaaS",
    description:
      "Explore web development, Next.js, React, SaaS, API, and cloud hackathons on HACKSYRA. Ship live products, collect likes in the showcase, and compete globally.",
    intro:
      "Build full-stack web apps, developer tools, dashboards, and real-time collaborative products with modern frameworks.",
    kind: "topic",
    keywords: [
      "web development hackathons",
      "full stack hackathon",
      "React Next.js hackathon",
      "SaaS buildathon",
    ],
    faqs: [
      {
        q: "What should I submit for a web development hackathon?",
        a: "Submit a live deployed demo link, a public GitHub repository, a clear architecture summary, and a short demo video before the submission deadline.",
      },
    ],
    match: (h) => h.category === "developer_tools" || h.category === "open_innovation" || matchesText(h, ["web", "full stack", "fullstack", "react", "next", "saas", "app", "frontend", "backend"]),
    indexable: true,
  },
];

export function getDiscoveryHubBySlug(slug: string): DiscoveryHub | undefined {
  return DISCOVERY_HUBS.find((h) => h.slug === slug);
}

export function getAllDiscoveryHubSlugs(): string[] {
  return DISCOVERY_HUBS.filter((h) => h.indexable !== false).map((h) => h.slug);
}
