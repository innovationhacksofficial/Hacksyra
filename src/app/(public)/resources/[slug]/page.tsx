import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Calendar, Clock, User } from "lucide-react";
import { Breadcrumbs } from "@/components/common/Breadcrumbs";
import {
  RESOURCE_ARTICLES,
  getAllResourceSlugs,
  getResourceBySlug,
} from "@/lib/content/resources";
import {
  buildArticleJsonLd,
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
  pageMetadata,
  serializeJsonLd,
} from "@/lib/seo";

export function generateStaticParams() {
  return getAllResourceSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const article = getResourceBySlug(slug);
  if (!article) {
    return pageMetadata({
      title: "Resource Not Found",
      description: "The requested hackathon guide could not be found.",
      path: `/resources/${slug}`,
      noIndex: true,
    });
  }
  return pageMetadata({
    title: article.title,
    description: article.description,
    path: `/resources/${article.slug}`,
    keywords: article.keywords,
    ogType: "article",
    publishedTime: article.publishedAt,
    modifiedTime: article.updatedAt,
    authors: [article.author],
  });
}

export default async function ResourceArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const article = getResourceBySlug(slug);
  if (!article) notFound();

  const related = article.relatedSlugs
    .map((s) => RESOURCE_ARTICLES.find((a) => a.slug === s))
    .filter((a): a is NonNullable<typeof a> => Boolean(a));

  const schemas: unknown[] = [
    buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Resources", path: "/resources" },
      { name: article.title, path: `/resources/${article.slug}` },
    ]),
    buildArticleJsonLd({
      type: "BlogPosting",
      title: article.title,
      description: article.description,
      path: `/resources/${article.slug}`,
      authorName: article.author,
      publishedAt: article.publishedAt,
      updatedAt: article.updatedAt,
      keywords: article.keywords,
    }),
  ];
  if (article.faqs.length > 0) {
    schemas.push(buildFaqJsonLd(article.faqs));
  }

  return (
    <article className="container-app py-10 sm:py-14 max-w-4xl space-y-10">
      {schemas.map((s, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(s) }} />
      ))}

      <div className="space-y-4">
        <Breadcrumbs
          items={[
            { name: "Home", path: "/" },
            { name: "Resources", path: "/resources" },
            { name: article.title },
          ]}
        />
        <span className="badge-blue">{article.category}</span>
        <h1 className="font-display font-bold text-3xl sm:text-4xl text-slate-900 leading-tight">
          {article.title}
        </h1>
        <p className="text-base sm:text-lg text-slate-600 leading-relaxed">{article.intro}</p>
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 pt-2 border-t border-slate-200">
          <span className="inline-flex items-center gap-1.5">
            <User size={13} /> {article.author}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Calendar size={13} /> Updated {article.updatedAt}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock size={13} /> {article.readingTime}
          </span>
        </div>
      </div>

      <div className="card p-6 sm:p-9 space-y-8">
        {article.sections.map((section) => (
          <section key={section.heading} className="space-y-3">
            <h2 className="font-display font-bold text-xl sm:text-2xl text-slate-900">{section.heading}</h2>
            {section.paragraphs.map((p, idx) => (
              <p key={idx} className="text-sm sm:text-base text-slate-700 leading-[1.75]">
                {p}
              </p>
            ))}
            {section.bullets && (
              <ul className="list-disc pl-6 space-y-2 text-sm sm:text-base text-slate-700 leading-relaxed">
                {section.bullets.map((b, idx) => (
                  <li key={idx}>{b}</li>
                ))}
              </ul>
            )}
          </section>
        ))}

        {article.faqs.length > 0 && (
          <section className="space-y-4 pt-6 border-t border-slate-200">
            <h2 className="font-display font-bold text-xl text-slate-900">Frequently Asked Questions</h2>
            <div className="space-y-4">
              {article.faqs.map((faq) => (
                <div key={faq.q} className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-1.5">
                  <h3 className="font-display font-bold text-sm sm:text-base text-slate-900">{faq.q}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{faq.a}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {article.tags.map((tag) => (
              <span key={tag} className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-medium">
                #{tag}
              </span>
            ))}
          </div>
          <Link href={article.ctaHref} className="btn-primary btn-sm rounded-full inline-flex items-center gap-1.5">
            {article.ctaLabel} <ArrowRight size={14} />
          </Link>
        </div>
      </div>

      {related.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display font-bold text-xl text-slate-900">Related Guides</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {related.map((rel) => (
              <Link
                key={rel.slug}
                href={`/resources/${rel.slug}`}
                className="card p-4 hover:border-[#1565D8]/60 transition-colors space-y-1.5"
              >
                <span className="text-[11px] font-bold text-[#1565D8] uppercase">{rel.category}</span>
                <p className="font-display font-bold text-sm text-slate-900 line-clamp-2">{rel.title}</p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
