import type { Metadata } from "next";
import NexusWeather from "@/components/weather/NexusWeather";

export const metadata: Metadata = {
  title: "Nexus Weather",
  description: "Current weather, the next hours, and seven days from Open-Meteo.",
};

export default function WeatherPage() {
  return (
    <div className="h-dvh bg-[#07111f]">
      <NexusWeather />
    </div>
  );
}
