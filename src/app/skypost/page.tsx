import { redirect } from "next/navigation";

// /skypost has one screen, the game: send a bare /skypost there.
export default function SkypostIndex() {
  redirect("/skypost/app");
}
