"use client";

import { supabase } from "./supabase";

export type DeveloperStatus = "none" | "pending" | "accepted" | "denied";

export type DeveloperApplication = {
  user_id: string;
  note: string;
  status: DeveloperStatus;
  created_at: string;
  reviewed_at: string | null;
};

export async function myDeveloperStatus(): Promise<DeveloperStatus> {
  const { data, error } = await supabase.rpc("developer_status");
  if (error || typeof data !== "string") return "none";
  if (data === "pending" || data === "accepted" || data === "denied") return data;
  return "none";
}

export async function applyDeveloper(note: string) {
  const { data, error } = await supabase.rpc("apply_developer", { p_note: note });
  if (error) throw new Error(error.message);
  return (data as DeveloperStatus) || "pending";
}

export async function listDeveloperApplications() {
  const { data, error } = await supabase
    .from("developer_applications")
    .select("user_id, note, status, created_at, reviewed_at")
    .order("created_at", { ascending: false })
    .limit(80);
  if (error) throw new Error(error.message);
  return (data ?? []) as DeveloperApplication[];
}

export async function reviewDeveloper(userId: string, accept: boolean) {
  const { data, error } = await supabase.rpc("review_developer", { p_user: userId, p_accept: accept });
  if (error) throw new Error(error.message);
  return data as string;
}
