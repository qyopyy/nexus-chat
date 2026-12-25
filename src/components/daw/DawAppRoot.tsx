"use client";

// 999 Studio — app root for /daw/app (1.97.0).
// Gates on the existing Nexus Supabase session: the same account as
// Nexus Chat. Signed out → themed sign-in; signed in → projects home.

import { useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, isConfigured } from "@/lib/supabase";
import { createDemoProject, type DawProject } from "@/lib/daw";
import { loadProjects, saveProjects, saveLastProjectId } from "@/lib/dawStore";
import { DawEngine } from "@/lib/dawEngine";
import DawProjects from "./DawProjects";
import DawStudio from "./DawStudio";

export default function DawAppRoot() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [projects, setProjects] = useState<DawProject[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const engineRef = useRef<DawEngine | null>(null);
  if (!engineRef.current) engineRef.current = new DawEngine();

  useEffect(() => {
    if (!isConfigured) {
      setSession(null);
      return;
    }
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) return;
    let list = loadProjects();
    if (list.length === 0) {
      const demo = createDemoProject();
      list = [demo];
      saveProjects(list);
    }
    setProjects(list);
  }, [session]);

  const openProject = useMemo(() => projects.find((p) => p.id === openId) ?? null, [projects, openId]);

  const persist = (updated: DawProject) => {
    setProjects((prev) => {
      const next = prev.map((p) => (p.id === updated.id ? updated : p));
      saveProjects(next);
      return next;
    });
  };

  const addProject = (p: DawProject) => {
    setProjects((prev) => {
      const next = [p, ...prev];
      saveProjects(next);
      return next;
    });
    saveLastProjectId(p.id);
    setOpenId(p.id);
  };

  const replaceProjects = (next: DawProject[]) => {
    setProjects(next);
    saveProjects(next);
  };

  return (
    <div className="daw-scope" data-daw-theme="999">
      {session === undefined ? (
        <div className="daw-splash">
          <div className="daw-logo-lockup">
            <span className="daw-logo-999">999</span>
            <span className="daw-logo-word">STUDIO</span>
          </div>
          <p className="daw-dim">Loading your studio…</p>
        </div>
      ) : !session ? (
        <DawSignIn />
      ) : openProject ? (
        <DawStudio
          key={openProject.id}
          project={openProject}
          engine={engineRef.current}
          onSave={persist}
          onExit={() => setOpenId(null)}
          userEmail={session.user.email ?? ""}
          onSignOut={() => void supabase.auth.signOut()}
        />
      ) : (
        <DawProjects
          projects={projects}
          userEmail={session.user.email ?? ""}
          onOpen={(id) => {
            saveLastProjectId(id);
            setOpenId(id);
          }}
          onCreate={addProject}
          onReplace={replaceProjects}
          onSignOut={() => void supabase.auth.signOut()}
        />
      )}
    </div>
  );
}

function DawSignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (err) setError(err.message);
    // success: the auth listener in DawAppRoot swaps the screen
  };

  return (
    <div className="daw-signin">
      <div className="daw-signin-card">
        <div className="daw-logo-lockup">
          <span className="daw-logo-999">999</span>
          <span className="daw-logo-word">STUDIO</span>
        </div>
        <p className="daw-signin-sub">Make it in the dark. Finish it in the red.</p>
        <form onSubmit={submit} className="daw-signin-form">
          <label className="daw-field">
            <span>Email</span>
            <input
              className="daw-input"
              type="email"
              autoComplete="email"
              placeholder="you@nexusproject.cc"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label className="daw-field">
            <span>Password</span>
            <input
              className="daw-input"
              type="password"
              autoComplete="current-password"
              placeholder="Your Nexus password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          {error ? <p className="daw-error">{error}</p> : null}
          <button className="daw-btn daw-btn-red daw-btn-big" type="submit" disabled={busy}>
            {busy ? "Signing in…" : "Sign in with Nexus"}
          </button>
        </form>
        <p className="daw-dim daw-signin-note">
          Use the same account as Nexus Chat — one login for chat, Gram, Drive and the studio.
          New here? Create your account in Nexus Chat first, then come back.
        </p>
        <p className="daw-credit">Made with love by Nexus Project Team</p>
      </div>
    </div>
  );
}
