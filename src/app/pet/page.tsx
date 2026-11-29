import type { Metadata } from "next";
import PetClient from "./PetClient";

export const metadata: Metadata = {
  title: "Nexus Pet",
  description: "Scan your cat or dog, name it, feed it, play with it and see it in AR.",
};

export default async function Page({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const sp = await searchParams;
  const invite = typeof sp.invite === "string" ? sp.invite.replace(/[<>"'&\\]/g, "").slice(0, 16) : null;
  return <PetClient invite={invite || null} />;
}
