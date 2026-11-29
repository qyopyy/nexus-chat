"use client";

import KretaApp from "@/components/kreta/KretaApp";

export default function KretaClient() {
  return (
    <div className="fixed inset-0 flex bg-[#0b0b0c]">
      <KretaApp onBack={() => (window.history.length > 1 ? window.history.back() : (window.location.href = "/"))} />
    </div>
  );
}
