import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "HACKSYRA — Global Innovation & Hackathon Platform",
    short_name: "HACKSYRA",
    description:
      "Global innovation platform by INNOVATION HACKS GLOBAL ECOSYSTEM PRIVATE LIMITED to discover hackathons worldwide, form teams, showcase projects, and host events at zero cost.",
    start_url: "/",
    display: "standalone",
    background_color: "#FFFFFF",
    theme_color: "#1565D8",
    categories: ["education", "developer", "productivity", "social"],
    icons: [
      { src: "/logos/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
      { src: "/logos/ih_logo.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
