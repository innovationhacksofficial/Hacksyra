import type { Metadata } from "next";
import { adminDb, isAdminConfigured } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const { username } = await params;
  const fallback = pageMetadata({
    title: `@${username} — Builder Profile`,
    description: `Explore @${username}'s hackathon portfolio, shipped projects, certificates, and skills on HACKSYRA.`,
    path: `/u/${username}`,
  });

  if (!isAdminConfigured()) return fallback;
  try {
    const snap = await adminDb()
      .collection(COLLECTIONS.USER_PROFILES)
      .where("username", "==", username)
      .limit(1)
      .get();
    if (snap.empty) return fallback;
    const prof = snap.docs[0].data() as {
      displayName?: string;
      bio?: string;
      skills?: string[];
      photoURL?: string;
      isPublic?: boolean;
    };
    if (prof.isPublic === false) {
      return { ...fallback, robots: { index: false, follow: false } };
    }
    const name = prof.displayName || `@${username}`;
    return pageMetadata({
      title: `${name} (@${username})`,
      description: prof.bio || `${name}'s hackathon projects, wins, and verified certificates on HACKSYRA.`,
      path: `/u/${username}`,
      image: prof.photoURL || undefined,
      keywords: [name, username, ...(prof.skills ?? [])],
    });
  } catch {
    return fallback;
  }
}

export default function PublicProfileLayout({ children }: { children: React.ReactNode }) {
  return children;
}
