export type ResourceSection = {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
};

export type ResourceFaq = {
  q: string;
  a: string;
};

export type ResourceArticle = {
  slug: string;
  title: string;
  description: string;
  category: "Builders" | "Organizers" | "AI & Ideas" | "Judging" | "Platform Guides";
  tags: string[];
  author: string;
  publishedAt: string;
  updatedAt: string;
  readingTime: string;
  keywords: string[];
  intro: string;
  sections: ResourceSection[];
  faqs: ResourceFaq[];
  ctaLabel: string;
  ctaHref: string;
  relatedSlugs: string[];
};

export const RESOURCE_CATEGORIES: Array<ResourceArticle["category"]> = [
  "Builders",
  "Organizers",
  "AI & Ideas",
  "Judging",
  "Platform Guides",
];

const EDITORIAL_AUTHOR = "HACKSYRA Editorial Team — Innovation Hacks Global Ecosystem Pvt. Ltd.";

export const RESOURCE_ARTICLES: ResourceArticle[] = [
  {
    slug: "how-to-win-a-hackathon",
    title: "How to Win a Hackathon: Practical Strategy Guide for 2026 & 2027",
    description:
      "A clear, judge-tested playbook on scoping an MVP, validating a problem statement, dividing team roles, and delivering a compelling hackathon demo.",
    category: "Builders",
    tags: ["strategy", "pitching", "mvp", "demo"],
    author: EDITORIAL_AUTHOR,
    publishedAt: "2026-10-12",
    updatedAt: "2026-12-19",
    readingTime: "6 min read",
    keywords: [
      "how to win a hackathon",
      "hackathon winning tips",
      "hackathon demo guide",
      "hackathon strategy 2026",
    ],
    intro:
      "Winning teams rarely build the largest codebase. They pick a sharp problem, ship one working end-to-end user journey, and communicate clearly within the judging rubric.",
    sections: [
      {
        heading: "1. Start With the Judging Rubric",
        paragraphs: [
          "Before writing code, read the official evaluation criteria on the hackathon page. Weighted rubrics typically score innovation, technical execution, real-world impact, UX polish, and presentation clarity.",
        ],
        bullets: [
          "Map your MVP features directly to the highest-weighted criteria.",
          "Decide early which single workflow proves your concept live.",
          "Skip unnecessary authentication or settings screens when a direct demo flow tells the story better.",
        ],
      },
      {
        heading: "2. Scope Small and Freeze Features Early",
        paragraphs: [
          "The most common reason strong ideas lose points is broken demos at the deadline. Divide the build into three phases: foundation, working core, and polish.",
        ],
        bullets: [
          "Phase 1 (first 25%): Agree on architecture, API contracts, and deploy an empty shell.",
          "Phase 2 (middle 55%): Complete one working happy-path flow with real or realistic sample data.",
          "Phase 3 (final 20%): Record a backup demo video, fix UI bugs, write documentation, and submit early.",
        ],
      },
      {
        heading: "3. Build a Memorable 2-Minute Demo",
        paragraphs: [
          "Judges evaluate dozens of submissions in short sessions. Lead with the problem, demonstrate the working product immediately, and close with concrete architecture choices and next steps.",
        ],
      },
    ],
    faqs: [
      {
        q: "Can beginners win a hackathon?",
        a: "Yes. Teams that combine clear problem framing, clean execution, and a working demo often outperform overly complex incomplete builds, especially in beginner-friendly tracks.",
      },
      {
        q: "Should we submit before the final minute?",
        a: "Always aim to submit at least 15–30 minutes before the cutoff so video uploads, repository links, and descriptions are saved cleanly before submissions lock.",
      },
    ],
    ctaLabel: "Browse Upcoming Hackathons",
    ctaHref: "/hackathons",
    relatedSlugs: ["hackathon-judging-criteria-guide", "hackathon-team-formation-guide", "best-hackathon-project-ideas"],
  },
  {
    slug: "best-hackathon-project-ideas",
    title: "Best Hackathon Project Ideas Across AI, FinTech, Health & Open Innovation",
    description:
      "Practical, demo-ready hackathon project ideas designed to be built inside 24–72 hours with clear problem statements and measurable outcomes.",
    category: "AI & Ideas",
    tags: ["ideas", "projects", "students", "innovation"],
    author: EDITORIAL_AUTHOR,
    publishedAt: "2026-10-18",
    updatedAt: "2026-12-19",
    readingTime: "5 min read",
    keywords: [
      "best hackathon project ideas",
      "hackathon ideas for students",
      "coding competition ideas",
      "hackathon problem statements",
    ],
    intro:
      "Strong hackathon project ideas share three traits: anyone understands the problem in 10 seconds, a working prototype fits within a weekend, and real users would actually try it.",
    sections: [
      {
        heading: "Developer Tools & Productivity",
        paragraphs: [
          "Build focused utilities that solve everyday engineering bottlenecks rather than generic dashboards.",
        ],
        bullets: [
          "Automated pull-request risk summarizer highlighting breaking API changes.",
          "Accessible color-contrast and keyboard-navigation auditor with instant code patches.",
          "Interactive SQL query explainer for students learning database indexing.",
        ],
      },
      {
        heading: "Education, Campus & Community",
        paragraphs: [
          "Campus workflows offer immediate user validation during student hackathons.",
        ],
        bullets: [
          "Real-time study-group matcher based on course syllabus and availability.",
          "Smart lab-equipment booking portal with QR check-in and conflict prevention.",
          "Resume-to-role skill gap visualizer powered by verified project portfolios.",
        ],
      },
      {
        heading: "Sustainability & Civic Tech",
        paragraphs: [
          "Tie datasets and sensors to actionable community alerts and transparent reporting.",
        ],
        bullets: [
          "Neighborhood water-leak or streetlight issue tracker with photo verification.",
          "Campus cafeteria food-waste forecaster using weekly attendance patterns.",
          "Public transit accessibility route planner highlighting step-free transfers.",
        ],
      },
    ],
    faqs: [
      {
        q: "What makes a good hackathon idea stand out?",
        a: "A specific target user, a live working demo rather than mockups, and a crisp explanation of why existing tools fall short.",
      },
    ],
    ctaLabel: "Explore Live Hackathons",
    ctaHref: "/hackathons",
    relatedSlugs: ["ai-hackathon-ideas", "how-to-win-a-hackathon", "hackathons-for-beginners"],
  },
  {
    slug: "ai-hackathon-ideas",
    title: "AI Hackathon Ideas: High-Impact Prototypes You Can Ship in 48 Hours",
    description:
      "Actionable generative AI, RAG, agentic workflow, and computer-vision hackathon ideas tailored for modern AI hackathons.",
    category: "AI & Ideas",
    tags: ["ai", "llm", "agents", "ml"],
    author: EDITORIAL_AUTHOR,
    publishedAt: "2026-10-24",
    updatedAt: "2026-12-19",
    readingTime: "6 min read",
    keywords: [
      "AI hackathon ideas",
      "generative AI hackathon projects",
      "AI hackathons 2026",
      "LLM project ideas",
    ],
    intro:
      "Standing out at an AI hackathon requires going beyond a thin chat wrapper. Ground your model in verified data, structured workflows, human-in-the-loop review, or clear evaluation metrics.",
    sections: [
      {
        heading: "Grounded Retrieval & Knowledge Copilots",
        paragraphs: [
          "Pair retrieval-augmented generation (RAG) with source citations so judges can verify accuracy immediately.",
        ],
        bullets: [
          "Medical-record timeline summarizer with page-level PDF source citations.",
          "Contract-clause risk reviewer highlighting renewal, indemnity, and penalty obligations.",
          "Multilingual agricultural advisory assistant answering crop-health questions with local references.",
        ],
      },
      {
        heading: "Agentic & Automation Workflows",
        paragraphs: [
          "Demonstrate bounded tool-calling agents that take safe, verifiable actions.",
        ],
        bullets: [
          "Incident triage assistant correlating error logs, recent deploys, and runbook steps.",
          "Accessibility remediation bot generating alt text and ARIA fixes inside a PR draft.",
          "Automated hackathon starter-kit evaluator that checks README setup instructions.",
        ],
      },
      {
        heading: "Evaluation & Safety Built In",
        paragraphs: [
          "Add a lightweight eval table comparing accuracy, latency, and failure cases. Judges strongly reward teams that test AI behavior honestly.",
        ],
      },
    ],
    faqs: [
      {
        q: "Where can I find upcoming AI hackathons?",
        a: "Visit the AI Hackathons discovery hub on HACKSYRA to browse live and upcoming online, hybrid, and in-person AI challenges worldwide.",
      },
    ],
    ctaLabel: "Browse AI Hackathons",
    ctaHref: "/hackathons/discover/ai-hackathons",
    relatedSlugs: ["best-hackathon-project-ideas", "how-to-win-a-hackathon", "online-hackathon-guide"],
  },
  {
    slug: "hackathons-for-beginners",
    title: "Hackathons for Beginners: Your Complete First-Timer Roadmap",
    description:
      "Everything students and first-time participants need to know before joining their first online or campus hackathon—from registration to final submission.",
    category: "Builders",
    tags: ["beginners", "students", "first-hackathon"],
    author: EDITORIAL_AUTHOR,
    publishedAt: "2026-11-01",
    updatedAt: "2026-12-19",
    readingTime: "5 min read",
    keywords: [
      "hackathons for beginners",
      "first hackathon guide",
      "student hackathons",
      "can beginners join hackathons",
    ],
    intro:
      "You do not need years of experience to attend a hackathon. Many hackathons welcome solo beginners, non-coding designers, and cross-disciplinary student teams.",
    sections: [
      {
        heading: "What Happens During a Hackathon?",
        paragraphs: [
          "A hackathon follows a clear rhythm: registration, kickoff/problem statements, team formation, building sprints, submission cutoff, judging evaluation, and winner announcement.",
        ],
        bullets: [
          "Pick an event marked open to all or beginner-friendly.",
          "Check whether solo participation or teams of 2–4 members are allowed.",
          "Use free credits, starter templates, and open-source libraries to move quickly.",
        ],
      },
      {
        heading: "How to Contribute Even If You Are Learning to Code",
        paragraphs: [
          "Every balanced team needs more than backend code. Problem research, UI/UX wireframing, slide storytelling, QA testing, and demo recording are just as critical.",
        ],
      },
    ],
    faqs: [
      {
        q: "Are beginner hackathons free on HACKSYRA?",
        a: "Yes. Creating a builder account, browsing events, joining free hackathons, forming teams, submitting projects, and earning verified participation certificates costs ₹0.",
      },
      {
        q: "Do I need a team before registering?",
        a: "No. You can participate solo when allowed or find teammates using invite codes and the Teams & LFT tab on hackathon pages.",
      },
    ],
    ctaLabel: "Find Free Beginner Hackathons",
    ctaHref: "/hackathons/discover/free-hackathons",
    relatedSlugs: ["hackathon-team-formation-guide", "best-hackathon-project-ideas", "online-hackathon-guide"],
  },
  {
    slug: "how-to-organize-a-college-hackathon",
    title: "How to Organize a College Hackathon: Zero-Cost Hosting Blueprint",
    description:
      "Step-by-step guide for universities, student clubs, and faculty coordinators to plan, promote, manage check-ins, judge, and certify a college hackathon.",
    category: "Organizers",
    tags: ["colleges", "hosting", "organizers", "management"],
    author: EDITORIAL_AUTHOR,
    publishedAt: "2026-11-05",
    updatedAt: "2026-12-19",
    readingTime: "7 min read",
    keywords: [
      "how to organize a college hackathon",
      "hackathon platform for colleges",
      "organize a hackathon",
      "hackathon management software",
    ],
    intro:
      "Running a university or inter-college hackathon requires coordinating dates, registrations, team rosters, mentors, judges, announcements, and verifiable certificates—all without spreadsheets breaking down mid-event.",
    sections: [
      {
        heading: "1. Set Clear Dates and Eligibility Early",
        paragraphs: [
          "Publish your timeline chronologically in your event timezone: registration open/close, kickoff, submission deadline, judging window, and winner announcement date.",
        ],
        bullets: [
          "Allow 2–4 weeks of promotion before registration closes.",
          "Specify whether the event is Students Only or Open to All.",
          "Document team size limits (for example, 1–4 members) and submission requirements clearly.",
        ],
      },
      {
        heading: "2. Launch Your Event Page in 8 Steps on HACKSYRA",
        paragraphs: [
          "HACKSYRA lets student chapters, colleges, and companies publish live hackathons at ₹0 listing cost with autosaved setup across basics, rules, location, timeline, judging panel, prizes, starter kit emails, and ticket pricing.",
        ],
        bullets: [
          "Free Mode registrations cost ₹0 with instant digital QR tickets.",
          "Paid Mode uses Razorpay checkout (2% platform fee on paid tickets; 98% payout to organizer).",
          "Invite judges directly by email with weighted rubrics summing to 100%.",
        ],
      },
      {
        heading: "3. Post-Event Judging & Automated Certificates",
        paragraphs: [
          "After judging closes, organizers publish official winners manually from Judging & Winners. HACKSYRA automatically issues permanent verifiable participation and winner certificates containing scannable QR verification links.",
        ],
      },
    ],
    faqs: [
      {
        q: "Can colleges host hackathons for free on HACKSYRA?",
        a: "Yes. Hosting and publishing a hackathon on HACKSYRA costs ₹0 in listing fees. Free events incur zero transaction fees.",
      },
    ],
    ctaLabel: "Host a College Hackathon",
    ctaHref: "/host",
    relatedSlugs: ["hackathon-sponsorship-guide", "hackathon-judging-criteria-guide", "hacksyra-platform-tutorial"],
  },
  {
    slug: "online-hackathon-guide",
    title: "Online Hackathon Guide: Participating & Hosting Across Global Time Zones",
    description:
      "Best practices for collaborating remotely, managing submission deadlines across time zones, and running smooth virtual coding sprints.",
    category: "Builders",
    tags: ["online", "virtual", "remote", "global"],
    author: EDITORIAL_AUTHOR,
    publishedAt: "2026-11-10",
    updatedAt: "2026-12-19",
    readingTime: "5 min read",
    keywords: [
      "online hackathon guide",
      "virtual hackathon platform",
      "online hackathons worldwide",
      "international hackathons",
    ],
    intro:
      "Online hackathons connect builders across India, the USA, Europe, Singapore, Australia, and beyond—eliminating travel costs while opening global prize pools and judging panels.",
    sections: [
      {
        heading: "Timezone-Safe Scheduling",
        paragraphs: [
          "Always confirm deadlines in your local timezone. HACKSYRA converts event timelines automatically to the viewer's browser timezone alongside the organizer's official event timezone.",
        ],
      },
      {
        heading: "Async Collaboration Workflow",
        paragraphs: [
          "When teammates sit across different countries, write clear handoffs instead of relying solely on live calls.",
        ],
        bullets: [
          "Pin a shared checklist inside Team Messages covering repo setup, demo script, and tasks.",
          "Commit working branches frequently with clear PR descriptions.",
          "Record a crisp 2-minute video walkthrough so judges understand your app asynchronously.",
        ],
      },
    ],
    faqs: [
      {
        q: "Where can I browse upcoming online hackathons?",
        a: "Browse the Online Hackathons hub or use the Online mode filter on /hackathons to see every currently open and upcoming virtual hackathon.",
      },
    ],
    ctaLabel: "Browse Online Hackathons",
    ctaHref: "/hackathons/discover/online-hackathons",
    relatedSlugs: ["hackathon-team-formation-guide", "how-to-win-a-hackathon", "hackathons-for-beginners"],
  },
  {
    slug: "hackathon-judging-criteria-guide",
    title: "Hackathon Judging Criteria Guide: Fair Rubrics & Blind Evaluation",
    description:
      "How organizers design weighted 100% scoring rubrics and run unbiased evaluations with blind judging and clear judge briefings.",
    category: "Judging",
    tags: ["judging", "rubric", "fairness", "evaluation"],
    author: EDITORIAL_AUTHOR,
    publishedAt: "2026-11-14",
    updatedAt: "2026-12-19",
    readingTime: "5 min read",
    keywords: [
      "hackathon judging criteria",
      "hackathon rubric template",
      "blind judging hackathon",
      "how hackathons are judged",
    ],
    intro:
      "Clear, transparent judging rubrics improve submission quality and keep results credible for sponsors, universities, and participating teams.",
    sections: [
      {
        heading: "Sample Weighted Rubric (Total = 100%)",
        paragraphs: [
          "A balanced rubric gives every judge consistent anchors across submissions.",
        ],
        bullets: [
          "Innovation & Problem Fit (25%): Originality and relevance to the chosen track.",
          "Technical Execution (30%): Code quality, architecture, working demo stability.",
          "Impact & Feasibility (20%): Real-world usefulness and path beyond the prototype.",
          "Design & User Experience (15%): Clarity, accessibility, and polish.",
          "Presentation & Documentation (10%): Clear demo video, README, and pitch.",
        ],
      },
      {
        heading: "Using Blind Judging to Reduce Bias",
        paragraphs: [
          "When Blind Judging is enabled in HACKSYRA, judges evaluate project artifacts without seeing team names or member identities until scoring concludes.",
        ],
      },
    ],
    faqs: [
      {
        q: "Can judges score after the judging deadline closes?",
        a: "No. HACKSYRA locks evaluation inputs once the judging window ends or after the organizer publishes official winners.",
      },
    ],
    ctaLabel: "Open Organizer Console",
    ctaHref: "/host",
    relatedSlugs: ["how-to-organize-a-college-hackathon", "how-to-win-a-hackathon", "hacksyra-platform-tutorial"],
  },
  {
    slug: "hackathon-team-formation-guide",
    title: "Hackathon Team Formation Guide: Roles, Communication & Invite Codes",
    description:
      "How to assemble a complementary 2–4 person hackathon team, prevent duplicate work, and collaborate smoothly from kickoff to submission.",
    category: "Builders",
    tags: ["teams", "collaboration", "roles"],
    author: EDITORIAL_AUTHOR,
    publishedAt: "2026-11-18",
    updatedAt: "2026-12-19",
    readingTime: "4 min read",
    keywords: [
      "hackathon team formation",
      "how to find hackathon teammates",
      "hackathon team roles",
    ],
    intro:
      "A small team with complementary strengths moves significantly faster than a larger group with overlapping roles.",
    sections: [
      {
        heading: "Ideal 4-Person Role Split",
        paragraphs: [
          "Assign one clear owner per domain so decisions happen quickly.",
        ],
        bullets: [
          "Backend / API & Data: Schemas, authentication, external APIs, deployment.",
          "Frontend / UI: Responsive screens, empty/error states, demo polish.",
          "AI / Domain Specialist: Core algorithm, evaluation data, prompt/pipeline tuning.",
          "Product & Pitch Lead: Scope control, copy, slide deck, demo video, final submission.",
        ],
      },
    ],
    faqs: [
      {
        q: "How do teammates join my team on HACKSYRA?",
        a: "The team leader creates a team and shares the invite code or invite link from the dashboard or hackathon page. Teammates join directly via the code.",
      },
    ],
    ctaLabel: "Discover Open Hackathons",
    ctaHref: "/hackathons",
    relatedSlugs: ["how-to-win-a-hackathon", "hackathons-for-beginners", "online-hackathon-guide"],
  },
  {
    slug: "hackathon-sponsorship-guide",
    title: "Hackathon Sponsorship Guide: Pitch Decks, Prize Tiers & Partner Value",
    description:
      "A practical guide for student clubs and organizers on structuring clear sponsor benefits, track prizes, and verified post-event outcomes.",
    category: "Organizers",
    tags: ["sponsorship", "prizes", "funding"],
    author: EDITORIAL_AUTHOR,
    publishedAt: "2026-11-22",
    updatedAt: "2026-12-19",
    readingTime: "5 min read",
    keywords: [
      "hackathon sponsorship guide",
      "how to get sponsors for a hackathon",
      "hackathon sponsor deck",
    ],
    intro:
      "Sponsors invest in hackathons for developer adoption, recruiting pipelines, technical feedback, and authentic brand visibility—not just logos on a banner.",
    sections: [
      {
        heading: "Offer Measurable Sponsor Deliverables",
        paragraphs: [
          "Replace vague exposure claims with clear, verifiable deliverables.",
        ],
        bullets: [
          "Dedicated sponsor problem track and custom prize showcase card.",
          "Judge seat on the official HACKSYRA Judging Panel.",
          "Logo placement on the event page and dynamically embedded on verified participant certificates.",
          "Post-event summary of submission count, tracks, and winning demos.",
        ],
      },
    ],
    faqs: [
      {
        q: "Can organizers display both cash and non-cash prizes like laptops or credits?",
        a: "Yes. HACKSYRA supports both Cash (₹) and Credits / Swag / Non-cash prizes with optional estimated worth so overall prize pools display accurately.",
      },
    ],
    ctaLabel: "Launch Your Hackathon",
    ctaHref: "/host",
    relatedSlugs: ["how-to-organize-a-college-hackathon", "hackathon-judging-criteria-guide", "hacksyra-platform-tutorial"],
  },
  {
    slug: "hacksyra-platform-tutorial",
    title: "HACKSYRA Platform Tutorial: Hosting, Judging & Verified Certificates",
    description:
      "Official end-to-end walkthrough of the HACKSYRA ecosystem by Innovation Hacks Global Ecosystem Private Limited.",
    category: "Platform Guides",
    tags: ["tutorial", "hacksyra", "certificates", "guide"],
    author: EDITORIAL_AUTHOR,
    publishedAt: "2026-11-28",
    updatedAt: "2026-12-19",
    readingTime: "6 min read",
    keywords: [
      "HACKSYRA tutorial",
      "how to use HACKSYRA",
      "Innovation Hacks hackathon platform",
      "verified hackathon certificates",
    ],
    intro:
      "HACKSYRA — built by INNOVATION HACKS GLOBAL ECOSYSTEM PRIVATE LIMITED — unites discovery, registration, team collaboration, judging, and permanent QR-verified certificates in one lightweight platform.",
    sections: [
      {
        heading: "For Participants & Students",
        paragraphs: [
          "Sign up free, complete your builder profile, browse live hackathons, register solo or create/join a team, submit projects while the submission window is open, and download verified PDF certificates once winners are announced.",
        ],
      },
      {
        heading: "For Organizers & Colleges",
        paragraphs: [
          "Use the 8-step autosaved wizard to configure Basics, Details & Rules, Location, Dates & Timeline, Judging Panel, Prizes & Sponsors, Starter Kit email, and Publish settings. Published hackathons go live immediately at ₹0 listing cost.",
        ],
      },
      {
        heading: "Permanent QR-Verified Certificates",
        paragraphs: [
          "When an organizer publishes official winners, HACKSYRA automatically issues permanent lightweight verification records for confirmed/checked-in participants and winners. Recipients download PDFs generated dynamically with their name, organizer logo, winner announcement date, and a scannable QR code pointing to /verify/[serial].",
        ],
      },
    ],
    faqs: [
      {
        q: "How do employers verify a HACKSYRA certificate?",
        a: "Scan the QR code on the certificate PDF or visit the /verify/[serial] URL printed on it. The verification page displays the participant name, hackathon name, credential type, organizer, issue date, and permanent verification status.",
      },
    ],
    ctaLabel: "Open Help Center",
    ctaHref: "/help",
    relatedSlugs: ["how-to-organize-a-college-hackathon", "hackathon-judging-criteria-guide", "hackathons-for-beginners"],
  },
];

export function getResourceBySlug(slug: string): ResourceArticle | undefined {
  return RESOURCE_ARTICLES.find((a) => a.slug === slug);
}

export function getAllResourceSlugs(): string[] {
  return RESOURCE_ARTICLES.map((a) => a.slug);
}
