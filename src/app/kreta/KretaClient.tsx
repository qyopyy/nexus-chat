"use client";

import { useEffect, useState } from "react";
import KretaApp from "@/components/kreta/KretaApp";

export default function KretaClient() {
  // inside the standalone phone app there is nothing to go back to
  const [standalone, setStandalone] = useState(false);
  useEffect(() => setStandalone(/NexusKreta/.test(navigator.userAgent)), []);
  return (
    <div className="fixed inset-0 flex bg-[#050506]">
      <KretaApp onBack={standalone ? undefined : () => (window.history.length > 1 ? window.history.back() : (window.location.href = "/"))} />
    </div>
  );
}
