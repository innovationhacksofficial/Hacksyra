import type { Metadata } from "next";
import { adminDb, isAdminConfigured } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const fallback = pageMetadata({
    title: "Project Showcase",
    description: "Explore a hackathon project showcase, tech stack, demo video, and team details on HACKSYRA.",
    path: `/projects/${id}`,
  });

  if (!isAdminConfigured()) return fallback;
  try {
    const snap = await adminDb().collection(COLLECTIONS.PROJECTS).doc(id).get();
    if (!snap.exists) return fallback;
    const p = snap.data() as {
      title?: string;
      tagline?: string;
      coverImage?: string;
      technologies?: string[];
      isPublic?: boolean;
    };
    if (!p.title || p.isPublic === false) {
      return { ...fallback, robots: { index: false, follow: false } };
    }
    return pageMetadata({
      title: `${p.title} — Project Showcase`,
      description: p.tagline || `View ${p.title} built for global hackathons on HACKSYRA.`,
      path: `/projects/${id}`,
      image: p.coverImage || undefined,
      keywords: [p.title, ...(p.technologies ?? [])],
    });
  } catch {
    return fallback;
  }
}

export default function ProjectDetailLayout({ children }: { children: React.ReactNode }) {
  return children;
}
