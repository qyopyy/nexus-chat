"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import LiveModeration from "@/components/admin/LiveModeration";
import { supabase } from "@/lib/supabase";

/** Admin desk for Nexus Live: streams, chat, delete messages, ban people. */
export default function AdminLivePage() {
  const [rank, setRank] = useState<number | null>(null);
  useEffect(() => {
    void supabase.rpc("my_rank").then(({ data }) => setRank(Number(data) || 0));
  }, []);
  if (rank == null) return <main className="grid min-h-dvh place-items-center bg-chat text-sub">Checking your role…</main>;
  if (rank < 3) {
    return (
      <main className="grid min-h-dvh place-items-center bg-chat px-6 text-center text-txt">
        <div>
          <h1 className="text-2xl font-bold">Admins only</h1>
          <Link href="/" className="mt-4 inline-block text-accent">Back to Nexus</Link>
        </div>
      </main>
    );
  }
  return (
    <main className="min-h-dvh bg-chat px-4 py-6 pb-24 text-txt">
      <div className="mx-auto max-w-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h1 className="text-xl font-bold">Live moderation</h1>
          <Link href="/admin" className="text-sm text-accent">Admin desk</Link>
        </div>
        <div className="rounded-3xl bg-side p-4">
          <LiveModeration />
        </div>
      </div>
    </main>
  );
}
