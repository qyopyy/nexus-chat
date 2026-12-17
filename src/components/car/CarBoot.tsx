import { CAR_BOOT_SOURCE } from "@/lib/carMode";

/** Applies car layout before first paint so the Tesla browser does not flash the desktop theme. */
export default function CarBoot() {
  return <script dangerouslySetInnerHTML={{ __html: CAR_BOOT_SOURCE }} />;
}
