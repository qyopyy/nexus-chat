"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { Check, MessageCircle, Phone, UserMinus, UserPlus, Users, X } from "lucide-react";
import { ActivityText } from "@/components/profile/NowPlaying";
import EmptyState from "@/components/ui/EmptyState";
import { useApp } from "@/store/app";
import { prepareCallCapture, releaseCallCapture, startCall } from "@/lib/call";
import { openDM, removeFriend, respondFriendRequest, sendFriendRequest } from "@/lib/data";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import Avatar, { statusLabel } from "@/components/ui/Avatar";
import NameTag from "@/components/ui/NameTag";

const CallRooms = dynamic(() => import("../call/CallRooms"), { ssr: false });

type Tab = "online" | "all" | "pending" | "add";

export default function FriendsView() {
  const [rooms, setRooms] = useState(false);
  const [tab, setTab] = useState<Tab>("online");
  const friendships = useApp((s) => s.friendships);
  const presence = useApp((s) => s.presence);
  const profiles = useApp((s) => s.profiles);
  const me = useApp((s) => s.userId);
  const [filter, setFilter] = useState("");

  const friends = useMemo(
    () =>
      friendships
        .filter((f) => f.status === "accepted")
        .map((f) => (f.requester_id === me ? f.addressee_id : f.requester_id))
        .sort((a, b) => (profiles[a]?.display_name ?? "").localeCompare(profiles[b]?.display_name ?? "")),
    [friendships, me, profiles],
  );
  const pending = friendships.filter((f) => f.status === "pending");
  const incoming = pending.filter((f) => f.addressee_id === me).length;

  const list = tab === "online" ? friends.filter((id) => presence[id]) : friends;
  const q = filter.toLowerCase();
  const shown = list.filter((id) => !q || `${profiles[id]?.display_name} ${profiles[id]?.username}`.toLowerCase().includes(q));

  const activeNow = friends.filter((id) => presence[id]?.voice);

  async function callFriend(id: string) {
    prepareCallCapture(false);
    const { data, error } = await supabase.rpc("get_or_create_dm", { p_user: id });
    if (error || !data) {
      await releaseCallCapture();
      return;
    }
    await openDM(id);
    void startCall(data as string);
  }

  return (
    <div className="flex h-full min-h-0">
      {rooms && <CallRooms source={null} onClose={() => setRooms(false)} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="shrink-0 border-b border-black/25 md:flex md:h-14 md:items-center md:gap-2 md:px-3 md:shadow-sm">
          <div className="flex items-center gap-2 px-4 pt-2 pb-2 md:p-0">
            <Users className="hidden size-5 shrink-0 text-sub md:block" />
            <span className="text-[34px] leading-tight font-extrabold tracking-tight md:mr-2 md:text-base md:font-semibold md:tracking-normal">Friends</span>
            <button
              onClick={() => setTab("add")}
              className="ml-auto flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-sm font-semibold text-white active:scale-95 md:hidden"
            >
              <UserPlus className="size-4" /> Add
            </button>
          </div>
          <div className="mx-1 hidden h-6 w-px bg-line md:block" />
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto px-4 pb-3 md:gap-2 md:p-0">
            <button type="button" className="shrink-0 rounded-full bg-side px-3 py-1 text-sm font-semibold" onClick={() => setRooms(true)}>Call rooms</button>
            {(["online", "all", "pending"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap capitalize transition md:rounded-md md:px-2.5 md:py-1 md:font-medium",
                  tab === t ? "bg-accent text-white md:bg-active" : "bg-white/[.07] text-sub hover:text-txt md:bg-transparent md:hover:bg-hover",
                )}
              >
                {t}
                {t === "pending" && incoming > 0 && <span className="rounded-full bg-dnd px-1.5 text-xs font-bold text-white">{incoming}</span>}
              </button>
            ))}
            <button
              onClick={() => setTab("add")}
              className={cn("hidden rounded-md px-2.5 py-1 text-sm font-semibold whitespace-nowrap transition md:block", tab === "add" ? "bg-transparent text-ok" : "bg-ok text-white hover:bg-ok/85")}
            >
              Add Friend
            </button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-8">
          {tab === "add" ? (
            <AddFriend />
          ) : tab === "pending" ? (
            <PendingList />
          ) : (
            <>
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search"
                className="mb-4 w-full rounded-md bg-rail px-3 py-2 text-sm outline-none placeholder:text-sub"
              />
              <p className="mb-2 text-xs font-bold tracking-wide text-sub uppercase">
                {tab === "online" ? "Online" : "All friends"} — {shown.length}
              </p>
              {shown.length === 0 && (
                <EmptyState
                  icon="🫂"
                  title={friends.length === 0 ? "No friends yet" : "Nobody here right now"}
                  body={friends.length === 0 ? "Hit Add Friend and send a request by username." : "Friends who are online will show up here."}
                />
              )}
              {shown.map((id) => {
                const p = profiles[id];
                const pr = presence[id];
                return (
                  <div key={id} className="group flex items-center gap-3 border-t border-line/50 py-2.5 hover:-mx-2 hover:rounded-lg hover:border-transparent hover:bg-hover hover:px-2">
                    <Avatar userId={id} size={40} showStatus ringClass="ring-chat group-hover:ring-hover" />
                    <button onClick={() => void openDM(id)} className="min-w-0 flex-1 text-left">
                      <div className="flex items-center gap-1.5">
                        <NameTag userId={id} className="font-semibold" />
                        <span className="hidden truncate text-sm text-sub group-hover:inline">@{p?.username}</span>
                      </div>
                      <div className="truncate text-xs text-sub">{pr?.voice ? "In a voice call" : <ActivityText userId={id} fallback={p?.custom_status || statusLabel(pr?.status)} />}</div>
                    </button>
                    <RoundBtn label="Message" onClick={() => void openDM(id)}>
                      <MessageCircle className="size-[18px]" />
                    </RoundBtn>
                    <RoundBtn label="Call" onClick={() => void callFriend(id)}>
                      <Phone className="size-[18px]" />
                    </RoundBtn>
                    <RoundBtn label="Remove friend" danger className="hidden sm:grid" onClick={() => confirm(`Remove ${p?.display_name} from friends?`) && void removeFriend(id)}>
                      <UserMinus className="size-[18px]" />
                    </RoundBtn>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>

      {/* Active now (Discord) */}
      <aside className="hidden w-[340px] shrink-0 border-l border-black/20 p-4 xl:block">
        <h3 className="mb-4 text-xl font-bold">Active Now</h3>
        {activeNow.length === 0 ? (
          <div className="text-center">
            <p className="font-semibold">It&apos;s quiet for now…</p>
            <p className="mt-1 text-sm text-sub">When a friend jumps into a call, it&apos;ll show up here.</p>
          </div>
        ) : (
          activeNow.map((id) => (
            <div key={id} className="mb-2 flex items-center gap-3 rounded-lg border border-line/60 bg-side p-3">
              <Avatar userId={id} size={36} showStatus />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{profiles[id]?.display_name}</div>
                <div className="text-xs text-ok">{presence[id]?.screen ? "🔴 Streaming" : "🔊 In voice"}</div>
              </div>
            </div>
          ))
        )}
      </aside>
    </div>
  );
}

function RoundBtn({ children, label, onClick, danger, className }: { children: React.ReactNode; label: string; onClick: () => void; danger?: boolean; className?: string }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className={cn("grid size-10 place-items-center rounded-full bg-side text-sub transition active:scale-90 md:size-9", danger ? "hover:text-dnd" : "hover:text-txt", className)}
    >
      {children}
    </button>
  );
}

function PendingList() {
  const friendships = useApp((s) => s.friendships);
  const profiles = useApp((s) => s.profiles);
  const me = useApp((s) => s.userId);
  const pending = friendships.filter((f) => f.status === "pending");
  if (pending.length === 0) return <EmptyState icon="📭" title="No pending requests" body="Incoming and outgoing friend requests will land here." />;
  return (
    <>
      <p className="mb-2 text-xs font-bold tracking-wide text-sub uppercase">Pending — {pending.length}</p>
      {pending.map((f) => {
        const incoming = f.addressee_id === me;
        const other = incoming ? f.requester_id : f.addressee_id;
        const p = profiles[other];
        return (
          <div key={f.id} className="flex items-center gap-3 border-t border-line/50 py-2.5">
            <Avatar userId={other} size={40} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{p?.display_name}</div>
              <div className="text-xs text-sub">{incoming ? "Incoming friend request" : "Outgoing friend request"}</div>
            </div>
            {incoming && (
              <RoundBtn label="Accept" onClick={() => void respondFriendRequest(f.id, true)}>
                <Check className="size-[18px] text-ok" />
              </RoundBtn>
            )}
            <RoundBtn label={incoming ? "Ignore" : "Cancel"} danger onClick={() => void respondFriendRequest(f.id, false)}>
              <X className="size-[18px]" />
            </RoundBtn>
          </div>
        );
      })}
    </>
  );
}

function AddFriend() {
  const me = useApp((s) => (s.userId ? s.profiles[s.userId] : undefined));
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="max-w-2xl">
      <h2 className="text-lg font-bold">Add Friend</h2>
      <p className="mb-4 text-sm text-sub">
        You can add friends with their username. Yours is <b className="text-txt">@{me?.username}</b>.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          setBusy(true);
          const error = await sendFriendRequest(name.replace(/^@/, ""));
          setBusy(false);
          setErr(error);
          if (!error) setName("");
        }}
        className={cn("flex items-center gap-2 rounded-lg border bg-rail p-2", err ? "border-dnd" : "border-black/40 focus-within:border-accent")}
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="You can add friends with their username."
          className="flex-1 bg-transparent px-2 py-1.5 outline-none placeholder:text-sub"
          autoFocus
        />
        <button disabled={!name.trim() || busy} className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-2 disabled:opacity-50">
          Send Friend Request
        </button>
      </form>
      {err && <p className="mt-2 text-sm text-dnd">{err}</p>}
    </div>
  );
}
