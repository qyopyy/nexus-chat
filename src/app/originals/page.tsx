import type { Metadata } from "next";
import OriginalsStudio from "@/components/originals/OriginalsStudio";
import { originalsTab } from "@/lib/originalsCore";

export const metadata: Metadata = {
  title: "Originals",
  description: "Upload audio and cover art to YouTube or SoundCloud, and listen with Spotify Premium.",
  robots: { index: false, follow: false },
};

export default async function OriginalsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string") query.set(key, value);
  }
  return <OriginalsStudio initialTab={originalsTab(`?${query.toString()}`)} />;
}
