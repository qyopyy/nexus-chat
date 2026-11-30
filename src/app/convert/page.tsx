"use client";

import VideoConvert from "@/components/apps/VideoConvert";

export default function ConvertPage() {
  return (
    <div className="min-h-dvh bg-bg text-txt">
      <VideoConvert onBack={() => { window.location.href = "/"; }} />
    </div>
  );
}
