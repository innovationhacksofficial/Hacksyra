"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Globe,
  RefreshCw,
  Save,
  Search,
  Send,
  Trash2,
} from "lucide-react";
import { api } from "@/lib/api-client";
import { Button, Input, PageHeader, StatCard, Tabs, Textarea, useToast } from "@/components/ui";

type SeoOverride = {
  id: string;
  entityType: "page" | "hackathon";
  path: string;
  metaTitle?: string;
  metaDescription?: string;
  ogImage?: string;
  canonicalUrl?: string;
  noIndex?: boolean;
  keywords?: string[];
};

type SeoHackathon = {
  id: string;
  name: string;
  slug: string;
  status: string;
  mode: string;
  organizerName: string;
  summary: string;
  coverImage: string;
  score: number;
  missing: string[];
  override: SeoOverride | null;
};

type SeoStaticPage = {
  path: string;
  label: string;
  override: SeoOverride | null;
};

type SeoRedirect = {
  id: string;
  source: string;
  destination: string;
  permanent: boolean;
  note?: string;
};

type SeoPayload = {
  siteUrl: string;
  healthScore: number;
  totalHackathons: number;
  sitemapEstimate: number;
  duplicateSlugs: string[];
  duplicateTitles: string[];
  missingMetadataCount: number;
  staticPages: SeoStaticPage[];
  hackathons: SeoHackathon[];
  redirects: SeoRedirect[];
  keywords: string[];
  analytics: {
    ga4: boolean;
    gtm: boolean;
    clarity: boolean;
    metaPixel: boolean;
    gscVerification: boolean;
    bingVerification: boolean;
    indexNow: boolean;
    aiTrainingAllowed: boolean;
  };
};

export default function AdminSeoPage() {
  const toast = useToast();
  const [data, setData] = useState<SeoPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("overview");
  const [saving, setSaving] = useState(false);
  const [pinging, setPinging] = useState(false);
  const [editing, setEditing] = useState<{
    entityType: "page" | "hackathon";
    target: string;
    path: string;
    defaultTitle: string;
    defaultDesc: string;
    defaultImg: string;
    metaTitle: string;
    metaDescription: string;
    ogImage: string;
    canonicalUrl: string;
    noIndex: boolean;
    keywordsText: string;
  } | null>(null);
  const [redSource, setRedSource] = useState("");
  const [redDest, setRedDest] = useState("");
  const [redNote, setRedNote] = useState("");

  async function load() {
    setLoading(true);
    try {
      const res = await api<SeoPayload>("/api/admin/seo");
      setData(res);
    } catch (e) {
      toast.error("Couldn't load SEO audit", e instanceof Error ? e.message : undefined);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function saveOverride() {
    if (!editing) return;
    setSaving(true);
    try {
      await api("/api/admin/seo", {
        method: "PUT",
        body: {
          entityType: editing.entityType,
          target: editing.target,
          path: editing.path,
          metaTitle: editing.metaTitle,
          metaDescription: editing.metaDescription,
          ogImage: editing.ogImage,
          canonicalUrl: editing.canonicalUrl,
          noIndex: editing.noIndex,
          keywords: editing.keywordsText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        },
      });
      toast.success("SEO metadata saved", editing.path);
      setEditing(null);
      await load();
    } catch (e) {
      toast.error("Save failed", e instanceof Error ? e.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  async function addRedirect(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/api/admin/seo", {
        method: "POST",
        body: { action: "add", source: redSource, destination: redDest, permanent: true, note: redNote },
      });
      setRedSource("");
      setRedDest("");
      setRedNote("");
      toast.success("Redirect rule added");
      await load();
    } catch (err) {
      toast.error("Couldn't add redirect", err instanceof Error ? err.message : undefined);
    }
  }

  async function removeRedirect(id: string) {
    try {
      await api("/api/admin/seo", { method: "POST", body: { action: "delete", id } });
      toast.success("Redirect removed");
      await load();
    } catch (err) {
      toast.error("Delete failed", err instanceof Error ? err.message : undefined);
    }
  }

  async function pingSitemapIndexNow() {
    setPinging(true);
    try {
      const paths = ["/", "/hackathons", "/resources", "/host", "/pricing", ...(data?.hackathons ?? []).slice(0, 20).map((h) => `/hackathons/${h.slug}`)];
      const res = await api<{ configured: boolean; sent: boolean; count: number }>("/api/indexnow", {
        method: "POST",
        body: { paths },
      });
      if (!res.configured) {
        toast.info("IndexNow key not set", "Add INDEXNOW_KEY in environment variables to enable instant search engine pings.");
      } else if (res.sent) {
        toast.success(`Submitted ${res.count} URLs to IndexNow`);
      } else {
        toast.error("IndexNow ping did not succeed", "Verify your key file at /<INDEXNOW_KEY>.txt.");
      }
    } catch (err) {
      toast.error("IndexNow failed", err instanceof Error ? err.message : undefined);
    } finally {
      setPinging(false);
    }
  }

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="SEO, AEO & Growth Console"
        description="Manage meta overrides, structured data health, sitemaps, IndexNow pings, redirects, and analytics readiness."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => void load()} leftIcon={<RefreshCw size={14} />}>
              Refresh Audit
            </Button>
            <Button size="sm" loading={pinging} onClick={() => void pingSitemapIndexNow()} leftIcon={<Send size={14} />}>
              Ping IndexNow
            </Button>
          </div>
        }
      />

      {loading && !data ? (
        <div className="card p-10 text-center text-sm text-slate-500">Running live SEO audit...</div>
      ) : data ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              label="Avg SEO Health Score"
              value={`${data.healthScore}/100`}
              icon={<Globe size={18} />}
              hint="Transparent 8-check rubric"
            />
            <StatCard
              label="Sitemap URLs (Est.)"
              value={String(data.sitemapEstimate)}
              icon={<Search size={18} />}
              hint="/sitemap.xml"
            />
            <StatCard
              label="Events Needing Attention"
              value={String(data.missingMetadataCount)}
              icon={<AlertTriangle size={18} />}
              hint="Score below 80/100"
            />
            <StatCard
              label="Duplicate Slugs / Titles"
              value={`${data.duplicateSlugs.length} / ${data.duplicateTitles.length}`}
              icon={<CheckCircle2 size={18} />}
              hint="Lower is better"
            />
          </div>

          <Tabs
            variant="pill"
            value={tab}
            onChange={setTab}
            items={[
              { id: "overview", label: "Overview & Integrations" },
              { id: "hackathons", label: "Hackathons SEO", badge: data.totalHackathons },
              { id: "pages", label: "Static Pages" },
              { id: "redirects", label: "Redirects", badge: data.redirects.length },
              { id: "keywords", label: "Target Keywords" },
            ]}
          />

          {tab === "overview" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="card p-6 space-y-4">
                <h2 className="font-display font-bold text-lg text-slate-900">Machine-Readable Endpoints</h2>
                <div className="space-y-2 text-sm">
                  {[
                    { label: "Dynamic XML Sitemap", href: "/sitemap.xml" },
                    { label: "Robots.txt Policy", href: "/robots.txt" },
                    { label: "AI Summary (llms.txt)", href: "/llms.txt" },
                    { label: "Full AI Reference (llms-full.txt)", href: "/llms-full.txt" },
                    { label: "Web App Manifest", href: "/manifest.webmanifest" },
                  ].map((item) => (
                    <a
                      key={item.href}
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200 hover:border-[#1565D8] transition-colors"
                    >
                      <span className="font-semibold text-slate-800">{item.label}</span>
                      <span className="inline-flex items-center gap-1 text-xs font-mono text-[#1565D8]">
                        {item.href} <ExternalLink size={12} />
                      </span>
                    </a>
                  ))}
                </div>
              </div>

              <div className="card p-6 space-y-4">
                <h2 className="font-display font-bold text-lg text-slate-900">Analytics &amp; Verification Status</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {[
                    ["Google Search Console", data.analytics.gscVerification],
                    ["Bing Webmaster", data.analytics.bingVerification],
                    ["Google Analytics 4", data.analytics.ga4],
                    ["Google Tag Manager", data.analytics.gtm],
                    ["Microsoft Clarity", data.analytics.clarity],
                    ["Meta Pixel", data.analytics.metaPixel],
                    ["IndexNow API", data.analytics.indexNow],
                    ["AI Training Allowed", data.analytics.aiTrainingAllowed],
                  ].map(([label, enabled]) => (
                    <div
                      key={String(label)}
                      className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-white"
                    >
                      <span className="font-semibold text-slate-700">{label}</span>
                      <span className={enabled ? "badge-green" : "badge-gray"}>
                        {enabled ? "Active" : "Not Set"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "hackathons" && (
            <div className="space-y-3">
              {data.hackathons.map((h) => (
                <div key={h.id} className="card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={h.score >= 80 ? "badge-green" : h.score >= 60 ? "badge-amber" : "badge-red"}>
                        {h.score}/100
                      </span>
                      <h3 className="font-display font-bold text-base text-slate-900 truncate">{h.name}</h3>
                      {h.override?.noIndex && <span className="badge-red">noindex</span>}
                    </div>
                    <p className="text-xs font-mono text-slate-500">/hackathons/{h.slug}</p>
                    {h.missing.length > 0 && (
                      <p className="text-xs text-amber-700">Needs: {h.missing.slice(0, 3).join(" · ")}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Link href={`/hackathons/${h.slug}`} target="_blank" className="btn-secondary btn-sm">
                      <ExternalLink size={13} /> View
                    </Link>
                    <Button
                      size="sm"
                      onClick={() =>
                        setEditing({
                          entityType: "hackathon",
                          target: h.id,
                          path: `/hackathons/${h.slug}`,
                          defaultTitle: h.name,
                          defaultDesc: h.summary,
                          defaultImg: h.coverImage,
                          metaTitle: h.override?.metaTitle || "",
                          metaDescription: h.override?.metaDescription || "",
                          ogImage: h.override?.ogImage || "",
                          canonicalUrl: h.override?.canonicalUrl || "",
                          noIndex: Boolean(h.override?.noIndex),
                          keywordsText: (h.override?.keywords ?? []).join(", "),
                        })
                      }
                    >
                      Edit SEO
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === "pages" && (
            <div className="space-y-3">
              {data.staticPages.map((p) => (
                <div key={p.path} className="card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="font-display font-bold text-base text-slate-900">{p.label}</h3>
                    <p className="text-xs font-mono text-slate-500">{p.path}</p>
                    {p.override?.metaTitle && (
                      <p className="text-xs text-[#1565D8] mt-1">Override: {p.override.metaTitle}</p>
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setEditing({
                        entityType: "page",
                        target: p.path,
                        path: p.path,
                        defaultTitle: p.label,
                        defaultDesc: "Managed default metadata",
                        defaultImg: `${data.siteUrl}/opengraph-image`,
                        metaTitle: p.override?.metaTitle || "",
                        metaDescription: p.override?.metaDescription || "",
                        ogImage: p.override?.ogImage || "",
                        canonicalUrl: p.override?.canonicalUrl || "",
                        noIndex: Boolean(p.override?.noIndex),
                        keywordsText: (p.override?.keywords ?? []).join(", "),
                      })
                    }
                  >
                    Edit Metadata
                  </Button>
                </div>
              ))}
            </div>
          )}

          {tab === "redirects" && (
            <div className="space-y-5">
              <form onSubmit={addRedirect} className="card p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <Input label="Source Path" placeholder="/old-slug" value={redSource} onChange={(e) => setRedSource(e.target.value)} required />
                <Input label="Destination" placeholder="/hackathons/new-slug" value={redDest} onChange={(e) => setRedDest(e.target.value)} required />
                <Input label="Note (optional)" placeholder="Slug rename" value={redNote} onChange={(e) => setRedNote(e.target.value)} />
                <Button type="submit">Add Redirect</Button>
              </form>
              <div className="space-y-2">
                {data.redirects.length === 0 ? (
                  <div className="card p-6 text-center text-sm text-slate-500">No redirect rules configured yet.</div>
                ) : (
                  data.redirects.map((r) => (
                    <div key={r.id} className="card p-4 flex items-center justify-between gap-3 text-sm">
                      <div className="min-w-0">
                        <p className="font-mono text-xs text-slate-800 truncate">
                          {r.source} → {r.destination}
                        </p>
                        {r.note && <p className="text-xs text-slate-500">{r.note}</p>}
                      </div>
                      <button
                        type="button"
                        onClick={() => void removeRedirect(r.id)}
                        className="text-red-600 hover:bg-red-50 p-2 rounded-lg"
                        aria-label="Delete redirect"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === "keywords" && (
            <div className="card p-6 space-y-4">
              <h2 className="font-display font-bold text-lg text-slate-900">Active Platform Keyword Clusters</h2>
              <div className="flex flex-wrap gap-2">
                {data.keywords.map((kw) => (
                  <span key={kw} className="px-3 py-1 rounded-full bg-[#EEF4FF] border border-[#B3D1FF] text-[#1565D8] text-xs font-semibold">
                    {kw}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Inline SEO Override Editor & Live SERP Preview */}
          {editing && (
            <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display font-bold text-xl text-slate-900">Edit SEO Metadata</h2>
                    <p className="text-xs font-mono text-slate-500">{editing.path}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    className="text-xs font-bold text-slate-500 hover:text-slate-800 px-2 py-1"
                  >
                    Close
                  </button>
                </div>

                {/* Live Google SERP Preview */}
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">SERP Preview</p>
                  <p className="text-xs text-slate-600 truncate">{data.siteUrl}{editing.path}</p>
                  <p className="text-base font-semibold text-[#1a0dab] truncate">
                    {editing.metaTitle || editing.defaultTitle} | HACKSYRA
                  </p>
                  <p className="text-xs text-slate-600 line-clamp-2">
                    {editing.metaDescription || editing.defaultDesc}
                  </p>
                </div>

                <div className="space-y-3">
                  <Input
                    label="Meta Title Override (optional)"
                    placeholder={editing.defaultTitle}
                    value={editing.metaTitle}
                    onChange={(e) => setEditing({ ...editing, metaTitle: e.target.value })}
                  />
                  <Textarea
                    label="Meta Description Override (optional)"
                    placeholder={editing.defaultDesc}
                    rows={3}
                    value={editing.metaDescription}
                    onChange={(e) => setEditing({ ...editing, metaDescription: e.target.value })}
                  />
                  <Input
                    label="Social / OG Image URL (optional)"
                    placeholder={editing.defaultImg}
                    value={editing.ogImage}
                    onChange={(e) => setEditing({ ...editing, ogImage: e.target.value })}
                  />
                  <Input
                    label="Canonical URL Override (optional)"
                    placeholder={`${data.siteUrl}${editing.path}`}
                    value={editing.canonicalUrl}
                    onChange={(e) => setEditing({ ...editing, canonicalUrl: e.target.value })}
                  />
                  <Input
                    label="Extra Keywords (comma-separated)"
                    placeholder="AI hackathon, coding contest"
                    value={editing.keywordsText}
                    onChange={(e) => setEditing({ ...editing, keywordsText: e.target.value })}
                  />
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={editing.noIndex}
                      onChange={(e) => setEditing({ ...editing, noIndex: e.target.checked })}
                    />
                    <span>Exclude from search engines (noindex)</span>
                  </label>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
                  <Button loading={saving} leftIcon={<Save size={14} />} onClick={() => void saveOverride()}>
                    Save Metadata
                  </Button>
                </div>
              </div>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
