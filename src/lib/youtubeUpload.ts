"use client";

import { clipField, ytPrivacy, type YtPrivacy } from "./originalsCore";
import { linkYouTubeChannel, type YtChannel } from "./youtube";

const SESSION = "nexus.yt.session";

export type YtUploadSession = { token: string; exp: number; channel: YtChannel };

export function youtubeUploadAuthUrl() {
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  if (!clientId || typeof window === "undefined") return null;
  const redirect = `${window.location.origin}/api/youtube/oauth`;
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.searchParams.set("client_id", clientId);
  u.searchParams.set("redirect_uri", redirect);
  u.searchParams.set("response_type", "token");
  u.searchParams.set("scope", "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly");
  u.searchParams.set("include_granted_scopes", "true");
  u.searchParams.set("prompt", "consent");
  u.searchParams.set("state", "originals");
  return u.toString();
}

export function readYouTubeSession(): YtUploadSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(SESSION);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as YtUploadSession;
    if (!parsed?.token || !parsed.channel?.id || parsed.exp < Date.now() + 30_000) {
      sessionStorage.removeItem(SESSION);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearYouTubeSession() {
  try {
    sessionStorage.removeItem(SESSION);
  } catch {
    /* private mode */
  }
}

export async function uploadArtTrackToYouTube(file: Blob, fields: { title: string; description: string; privacy: string }, onProgress?: (ratio: number) => void) {
  const session = readYouTubeSession();
  if (!session) throw new Error("Sign in with Google again — the YouTube login expired.");
  const title = clipField(fields.title, 100);
  if (!title) throw new Error("Add a title.");
  const body = JSON.stringify({
    snippet: { title, description: clipField(fields.description, 2000), categoryId: "10" },
    status: { privacyStatus: ytPrivacy(fields.privacy) satisfies YtPrivacy, selfDeclaredMadeForKids: false },
  });
  const init = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.token}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Length": String(file.size),
      "X-Upload-Content-Type": "video/mp4",
    },
    body,
  });
  if (!init.ok) {
    const err = (await init.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(err?.error?.message || "YouTube didn't start the upload. Sign in again with a channel that can upload.");
  }
  const location = init.headers.get("Location");
  if (!location) throw new Error("YouTube didn't return an upload link.");
  const video = await putVideo(location, file, onProgress);
  const id = String(video.id || "");
  if (!id) throw new Error("YouTube didn't return a video id.");
  linkYouTubeChannel(session.channel);
  return { id, url: `https://www.youtube.com/watch?v=${id}` };
}

function putVideo(url: string, file: Blob, onProgress?: (ratio: number) => void) {
  return new Promise<{ id?: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", "video/mp4");
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as { id?: string });
        } catch {
          reject(new Error("YouTube returned an unreadable response."));
        }
        return;
      }
      reject(new Error(`YouTube upload failed (${xhr.status}).`));
    };
    xhr.onerror = () => reject(new Error("The upload to YouTube was blocked by the network."));
    xhr.send(file);
  });
}
