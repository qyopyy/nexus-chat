"use client";

/**
 * Google and GitHub are built-in account providers.
 * TikTok and Instagram are custom providers (custom:tiktok, custom:instagram).
 * The first successful visit creates the Nexus profile. Later visits sign in.
 * Redirects land on nexusproject.cc when the page is already on that domain.
 */

import { supabase, errorText } from "./supabase";
import { authRedirectTo } from "./authReturn";

export const SOCIAL = [
  { id: "google", label: "Google", provider: "google" },
  { id: "github", label: "GitHub", provider: "github" },
  { id: "apple", label: "Apple", provider: "apple" },
  { id: "x", label: "X", provider: "x" },
  { id: "discord", label: "Discord", provider: "discord" },
  { id: "spotify", label: "Spotify", provider: "spotify" },
  { id: "tiktok", label: "TikTok", provider: "custom:tiktok" },
  { id: "instagram", label: "Instagram", provider: "custom:instagram" },
] as const;

export type SocialId = (typeof SOCIAL)[number]["id"];

export async function signInWithSocial(id: SocialId): Promise<{ ok: true } | { ok: false; error: string }> {
  const row = SOCIAL.find((item) => item.id === id);
  if (!row) return { ok: false, error: "That sign-in is not available." };
  const { error } = await supabase.auth.signInWithOAuth({
    provider: row.provider,
    options: {
      redirectTo: authRedirectTo(),
      skipBrowserRedirect: false,
      scopes:
        id === "google" ? "openid email profile"
        : id === "github" ? "read:user user:email"
        : id === "discord" ? "identify email"
        : id === "spotify" ? "user-read-email"
        : undefined,
    },
  });
  if (error) return { ok: false, error: errorText(error) || error.message };
  return { ok: true };
}
