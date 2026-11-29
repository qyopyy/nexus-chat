"use client";

import { NexusPet } from "@/components/pet/NexusPet";

export default function PetClient({ invite }: { invite: string | null }) {
  return (
    <div className="fixed inset-0 bg-[#0e1226]">
      <NexusPet invite={invite} onBack={() => (window.history.length > 1 ? window.history.back() : (window.location.href = "/"))} />
    </div>
  );
}
