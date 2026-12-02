"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/store/app";
import {
  BANNERS, CHARACTERS, DIFFICULTIES, GAME_ROLES, MAPS, PASS_FREE_LEVELS, PASS_PRICE, QUESTS, SKINS, UPGRADE_COST, UPGRADE_MAX, WEAPONS,
  buyPremium, claimPassLevel, claimQuest, creatorCodeOk, dailyDeals, passCap, passLevelOf, passReward, purchase, purchaseDeal, questStatus, upgradeWeapon,
  type Account, type Difficulty, type MapId,
} from "@/lib/riftforge/rules";
import { giveItems, grantAccount, modFeed, moderatePlayer, saveAccount, sendHelp, setCreatorCode, setGameRole, setVerified, supportCreator, type ModRow } from "@/lib/riftforge/account";
import VoiceChat from "./VoiceChat";
import RoleTip from "@/components/ui/RoleTip";
import { newRoomCode } from "@/lib/room";
import { setPref, usePrefs } from "@/lib/prefs";
import RoomInvite from "../RoomInvite";
import SpotifyPanel from "@/components/nexusmap/SpotifyPanel";
import { ChampionCollection, SkinCollection } from "./Client";
import LanguagePicker from "@/components/LanguagePicker";

export type Zoom = "close" | "normal" | "wide";
export type Sharpness = "battery" | "balanced" | "sharp";
export type Settings = { fps: boolean; ping: boolean; shake: boolean; leftHand: boolean; zoom: Zoom; sharpness: Sharpness; controls: boolean };

const SET_KEY = "nx.riftforge.settings";
const ZOOMS: Zoom[] = ["close", "normal", "wide"];
const SHARPS: Sharpness[] = ["battery", "balanced", "sharp"];
export function loadSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(SET_KEY) ?? "{}") as Partial<Settings>;
    return {
      fps: raw.fps !== false,
      ping: raw.ping !== false,
      shake: raw.shake !== false,
      leftHand: raw.leftHand === true,
      zoom: ZOOMS.includes(raw.zoom as Zoom) ? (raw.zoom as Zoom) : "normal",
      sharpness: SHARPS.includes(raw.sharpness as Sharpness) ? (raw.sharpness as Sharpness) : "balanced",
      controls: raw.controls !== false,
    };
  } catch {
    return { fps: true, ping: true, shake: true, leftHand: false, zoom: "normal", sharpness: "balanced", controls: true };
  }
}
export function saveSettings(next: Settings) {
  try {
    localStorage.setItem(SET_KEY, JSON.stringify(next));
  } catch {
    /* private mode */
  }
}

type Tab = "home" | "play" | "modes" | "skins" | "shop" | "quests" | "pass" | "music" | "help" | "invite" | "settings" | "admin";

const TABS: { id: Tab; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "play", label: "Play" },
  { id: "modes", label: "Modes" },
  { id: "skins", label: "Skins" },
  { id: "shop", label: "Shop" },
  { id: "quests", label: "Quests" },
  { id: "pass", label: "Pass" },
  { id: "music", label: "Music" },
  { id: "help", label: "Help" },
  { id: "invite", label: "Invite" },
  { id: "settings", label: "Settings" },
  { id: "admin", label: "Admin" },
];

export default function Lobby({
  account,
  setAccount,
  staff,
  rank,
  signedIn,
  code,
  setCode,
  map,
  setMap,
  difficulty,
  setDifficulty,
  ping,
  onPlay,
}: {
  account: Account;
  setAccount: (a: Account) => void;
  staff: boolean;
  rank: number;
  signedIn: boolean;
  code: string;
  setCode: (c: string) => void;
  map: MapId;
  setMap: (m: MapId) => void;
  difficulty: Difficulty;
  setDifficulty: (d: Difficulty) => void;
  ping: number | null;
  onPlay: () => void;
}) {
  const [tab, setTab] = useState<Tab>(() => {
    try {
      return sessionStorage.getItem("nx.riftforge.tab") === "music" ? "music" : "home";
    } catch {
      return "home";
    }
  });
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [note, setNote] = useState("");
  const [who, setWho] = useState("");
  const [money, setMoney] = useState(0);
  const [elixir, setElixir] = useState(0);
  const [level, setLevel] = useState("");
  const [creator, setCreator] = useState("");
  const [support, setSupport] = useState(account.supporting ?? "");
  const [minutes, setMinutes] = useState(10);
  const [shopQuery, setShopQuery] = useState("");
  const [itemId, setItemId] = useState("");
  const [ready, setReady] = useState(false);
  const [loadout, setLoadout] = useState("spark");
  const [ban, setBan] = useState("");
  const [helpText, setHelpText] = useState("");
  const [feed, setFeed] = useState<ModRow[]>([]);
  useEffect(() => {
    if (tab !== "admin" || !staff) return;
    void modFeed().then(setFeed);
  }, [tab, staff]);
  const me = useApp((s) => (s.userId ? s.profiles[s.userId] : undefined));
  const colorBlind = usePrefs((s) => s.colorBlind);
  const captions = usePrefs((s) => s.captions);
  const highContrast = usePrefs((s) => s.highContrast);
  const reduceMotion = usePrefs((s) => s.reduceMotion);
  const autoReconnect = usePrefs((s) => s.autoReconnect);
  const vip = rank >= 1;
  const crown = rank >= 4;
  const meId = useApp((s) => s.userId ?? "");

  useEffect(() => {
    try {
      localStorage.setItem(SET_KEY, JSON.stringify(settings));
    } catch {
      /* private mode */
    }
  }, [settings]);
  useEffect(() => {
    try {
      if (tab === "music") sessionStorage.setItem("nx.riftforge.tab", "music");
      else sessionStorage.removeItem("nx.riftforge.tab");
    } catch {
      /* private mode */
    }
  }, [tab]);
  useEffect(() => {
    try {
      localStorage.setItem("nx.riftforge.loadout", loadout);
      localStorage.setItem("nx.riftforge.ban", ban);
    } catch {
      /* private mode */
    }
  }, [loadout, ban]);

  const grantSkins = async (characters: string[], weapons: string[]) => {
    const err = await giveItems(who, characters, weapons);
    setNote(err ?? `Inventory updated for @${who.replace(/^@/, "")}.`);
    setFeed(await modFeed());
  };
  const grantOne = () => {
    const id = itemId.trim();
    if (CHARACTERS.some((c) => c.id === id)) return void grantSkins([id], []);
    if (WEAPONS.some((c) => c.id === id)) return void grantSkins([], [id]);
    setNote("That item id is not in the catalog.");
  };
  const buyDeal = (deal: { kind: "character" | "weapon"; id: string; cost: number }) => {
    const next = purchaseDeal(account, deal);
    if (next) void commit(next);
    else setNote("Not enough for today’s deal, or you already own it.");
  };
  const act = async (kind: "timeout" | "tempban" | "ban" | "unban") => {
    const err = await moderatePlayer(who, kind, minutes);
    setNote(err ?? `${kind} saved for @${who.replace(/^@/, "")}.`);
    setFeed(await modFeed());
  };
  const commit = async (next: Account) => {
    setAccount(next);
    if (signedIn) {
      const err = await saveAccount(next);
      if (err) setNote(err);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#010a13] text-[#f0e6d2]">
      <div className="flex items-center gap-3 border-b border-[#785a28]/80 px-3 py-2">
        <div className="text-xs font-black tracking-[0.2em] text-[#c8aa6e]">RIFTFORGE</div>
        <div className="ml-auto flex gap-3 text-[11px] font-bold">
          <span className="text-[#c8aa6e]">{account.money.toLocaleString()}</span>
          <span className="text-[#0ac8b9]">{account.elixir.toLocaleString()}</span>
          <span className={`inline-flex items-center gap-1 ${account.passPremium ? "rift-premium-name" : ""}`}>{me?.display_name ?? "Summoner"}{account.verified && <BlueCheck />}</span>
        </div>
      </div>
      <div className="flex gap-1 overflow-x-auto border-b border-[#463714] px-2 py-2">
        {TABS.map((item) => (
          <button key={item.id} type="button" onClick={() => setTab(item.id)} className={`shrink-0 px-3 py-1.5 text-[11px] font-bold tracking-wide ${tab === item.id ? "border-b-2 border-[#c8aa6e] text-[#f0e6d2]" : "text-[#a09b8c]"}`}>
            {item.label.toUpperCase()}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3 pb-24 md:p-4 md:pb-4">
        {tab === "home" && (
          <ChampionCollection
            account={account}
            onPlay={onPlay}
            onEquip={(id) => void commit({ ...account, character: id })}
            onBuy={(id) => { const next = purchase(account, "character", id); if (next) void commit(next); else setNote("Not enough money, or you already own it."); }}
          />
        )}
        {tab === "play" && (
          <div className="mx-auto flex max-w-lg flex-col gap-3">
            <p className="text-sm text-white/70">{MAPS.find((m) => m.id === map)?.name} · {DIFFICULTIES.find((d) => d.id === difficulty)?.name}</p>
            <label className="text-xs text-white/50">Loadout
              <select value={loadout} onChange={(e) => setLoadout(e.target.value)} className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2">
                <option value="spark">Spark — Arc Bolt hits harder</option>
                <option value="bulwark">Bulwark — Aegis shield is thicker</option>
                <option value="stride">Stride — you move faster</option>
              </select>
            </label>
            <label className="text-xs text-white/50">Ban one champion this match
              <select value={ban} onChange={(e) => setBan(e.target.value)} className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2">
                <option value="">No ban</option>
                {CHARACTERS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            {!ready ? (
              <button type="button" onClick={() => setReady(true)} className="rounded-2xl bg-white py-3 font-black text-black">Ready check</button>
            ) : (
              <button type="button" onClick={onPlay} className="rounded-2xl bg-[#c8aa6e] py-3 font-black text-black">Enter match</button>
            )}
            <button type="button" onClick={() => setCode(newRoomCode())} className="rounded-2xl bg-white/10 py-3 font-bold">Create multiplayer room</button>
            <label className="text-xs text-white/50">Join with a code
              <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, "").slice(0, 6))} className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2 font-mono text-lg tracking-[0.3em] text-white" placeholder="ROOM" />
            </label>
          </div>
        )}
        {tab === "modes" && (
          <div className="mx-auto grid max-w-lg gap-3">
            {MAPS.map((item) => (
              <button key={item.id} type="button" onClick={() => setMap(item.id)} className={`rounded-2xl px-4 py-3 text-left ${map === item.id ? "bg-white text-black" : "bg-white/10"}`}>
                <div className="font-black">{item.name}</div>
                <div className="text-xs opacity-70">{item.blurb}</div>
              </button>
            ))}
            <div className="flex gap-2">
              {DIFFICULTIES.map((item) => (
                <button key={item.id} type="button" onClick={() => setDifficulty(item.id)} className={`flex-1 rounded-full py-2 text-xs font-bold ${difficulty === item.id ? "bg-cyan-300 text-black" : "bg-white/10"}`}>{item.name}</button>
              ))}
            </div>
          </div>
        )}
        {tab === "skins" && (
          <SkinCollection account={account} onSkin={(id) => void commit({ ...account, skin: id as Account["skin"] })} onWeapon={(id) => void commit({ ...account, weapon: id })} />
        )}
        {tab === "shop" && (
          <div className="mx-auto flex max-w-lg flex-col gap-3">
            <p className="text-sm text-white/60">Money gathers characters. Elixir buys weapon skins, color skins, and weapon upgrades. Today’s three deals are 20% off.</p>
            <div className="rounded-2xl bg-white/10 p-3">
              <div className="font-bold">Equipped weapon upgrade</div>
              <p className="text-xs text-white/50">Rank {account.weaponRanks[account.weapon] ?? 0} of {UPGRADE_MAX}. Each rank adds 8% ability damage. {UPGRADE_COST} elixir.</p>
              <button type="button" onClick={() => { const next = upgradeWeapon(account); if (next) void commit(next); else setNote("Not enough elixir, or this weapon is fully upgraded."); }} className="mt-2 rounded-full bg-white px-3 py-1 text-xs font-bold text-black">Upgrade for {UPGRADE_COST} elixir</button>
            </div>
            <div className="rounded-2xl bg-white/10 p-3">
              <div className="text-xs font-bold tracking-wide text-white/50 uppercase">Today’s deals</div>
              {dailyDeals().map((deal) => (
                <ShopRow key={deal.id} name={deal.name} price={`${deal.cost} ${deal.kind === "character" ? "money" : "elixir"}`} owned={deal.kind === "character" ? account.unlockedCharacters.includes(deal.id) : account.unlockedWeapons.includes(deal.id)} onBuy={() => buyDeal(deal)} />
              ))}
            </div>
            <input value={shopQuery} onChange={(e) => setShopQuery(e.target.value)} placeholder="Search 100 skins" className="rounded-xl bg-black/40 px-3 py-2" />
            {CHARACTERS.filter((c) => c.cost > 0 && c.name.toLowerCase().includes(shopQuery.trim().toLowerCase())).slice(0, 24).map((item) => (
              <ShopRow key={item.id} name={`${item.name} · ${item.rarity}`} price={`${item.cost} money`} owned={account.unlockedCharacters.includes(item.id)} onBuy={() => { const next = purchase(account, "character", item.id); if (next) void commit(next); else setNote("Not enough money, or you already own it."); }} />
            ))}
            {BANNERS.filter((c) => c.cost > 0).map((item) => (
              <ShopRow key={item.id} name={item.name} price={`${item.cost} money`} owned={account.unlockedBanners.includes(item.id)} onBuy={() => { const next = purchase(account, "banner", item.id); if (next) void commit(next); else setNote("Not enough money, or you already own it."); }} />
            ))}
            {WEAPONS.filter((c) => c.cost > 0 && c.name.toLowerCase().includes(shopQuery.trim().toLowerCase())).slice(0, 24).map((item) => (
              <ShopRow key={item.id} name={item.name} price={`${item.cost} elixir`} owned={account.unlockedWeapons.includes(item.id)} onBuy={() => { const next = purchase(account, "weapon", item.id); if (next) void commit(next); else setNote("Not enough elixir, or you already own it."); }} />
            ))}
            {SKINS.filter((c) => c.locked).map((item) => (
              <ShopRow key={item.id} name={`${item.name} skin`} price="120 elixir" owned={account.unlockedSkins.includes(item.id)} onBuy={() => { const next = purchase(account, "skin", item.id); if (next) void commit(next); else setNote("Not enough elixir, or you already own it."); }} />
            ))}
            <form className="rounded-2xl bg-white/10 p-3" onSubmit={(e) => { e.preventDefault(); void (async () => { if (!creatorCodeOk(support)) return setNote("Creator codes are 3 to 16 letters or numbers."); const res = await supportCreator(support); setNote(res.error ?? `Supporting ${support.toLowerCase()}. +25 elixir.`); if (!res.error) setAccount({ ...account, supporting: support.toLowerCase(), elixir: account.elixir + 25 }); })(); }}>
              <div className="text-xs font-bold tracking-wide text-white/50 uppercase">Support a creator</div>
              <div className="mt-2 flex gap-2">
                <input value={support} onChange={(e) => setSupport(e.target.value.toLowerCase())} placeholder="qyopy" className="min-w-0 flex-1 rounded-xl bg-black/40 px-3 py-2" />
                <button type="submit" className="rounded-full bg-amber-300 px-4 font-bold text-black">Use</button>
              </div>
              <p className="mt-2 text-[11px] text-white/40">qyopy is the founder code.</p>
            </form>
            {vip && (
              <form className="rounded-2xl bg-white/10 p-3" onSubmit={(e) => { e.preventDefault(); void (async () => { const res = await setCreatorCode(creator); setNote(res.error ?? `Your code is ${res.code}.`); })(); }}>
                <div className="text-xs font-bold tracking-wide text-white/50 uppercase">Your creator code</div>
                <p className="mt-1 text-[11px] text-white/40">VIP, moderators, admins and the founder can make one code.</p>
                <div className="mt-2 flex gap-2">
                  <input value={creator} onChange={(e) => setCreator(e.target.value.toLowerCase())} className="min-w-0 flex-1 rounded-xl bg-black/40 px-3 py-2" />
                  <button type="submit" className="rounded-full bg-white px-4 font-bold text-black">Save</button>
                </div>
              </form>
            )}
          </div>
        )}
        {tab === "quests" && (
          <div className="mx-auto flex max-w-lg flex-col gap-4">
            <p className="text-sm text-white/60">Finish a Rift match to move these. Daily and weekly boards reset in UTC. Main quests stay. Pass quests move the Riftforge Pass.</p>
            {(["daily", "weekly", "main", "pass"] as const).map((track) => (
              <section key={track} className="flex flex-col gap-2">
                <h3 className="text-xs font-bold tracking-wide text-white/50 uppercase">{track === "pass" ? "Pass quests" : `${track} quests`}</h3>
                {QUESTS.filter((q) => q.track === track).map((q) => {
                  const status = questStatus(account, q.id);
                  const pay = [q.money ? `${q.money} money` : "", q.elixir ? `${q.elixir} elixir` : "", q.passXp ? `${q.passXp} pass XP` : ""].filter(Boolean).join(" · ");
                  return (
                    <div key={q.id} className="rounded-2xl bg-white/10 px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold">{q.title}</div>
                          <div className="text-xs text-white/50">{q.detail}</div>
                          <div className="text-[11px] text-white/40">{status.progress}/{status.goal} · {pay}</div>
                        </div>
                        <button type="button" disabled={status.claimed || status.locked || status.progress < status.goal} onClick={() => { const next = claimQuest(account, q.id); if (next) void commit(next); }} className="shrink-0 rounded-full bg-white px-3 py-1 text-xs font-bold text-black disabled:opacity-40">{status.claimed ? "Claimed" : status.locked ? "Locked" : "Claim"}</button>
                      </div>
                    </div>
                  );
                })}
              </section>
            ))}
          </div>
        )}
        {tab === "pass" && (
          <div className="mx-auto flex max-w-lg flex-col gap-3">
            <div className="rounded-3xl border border-amber-200/30 bg-gradient-to-br from-amber-900/40 to-black p-4">
              <div className="text-xs font-bold tracking-wide text-amber-200 uppercase">{account.passPremium ? "Riftforge Pass Premium" : "Riftforge Pass"}</div>
              <div className={`mt-1 text-2xl font-black ${account.passPremium ? "rift-premium-name" : ""}`}>Level {passLevelOf(account)}</div>
              <p className="mt-1 text-xs text-white/60">{account.passXp % 100}/100 XP to the next rank. Free pass runs to level {PASS_FREE_LEVELS}. Premium opens {passCap(true) - PASS_FREE_LEVELS} more levels, a gold name, two bonus characters, and two bonus weapons.</p>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-amber-300" style={{ width: `${account.passXp % 100}%` }} /></div>
            </div>
            {!account.passPremium && (
              <button type="button" onClick={() => { const next = buyPremium(account); if (next) void commit(next); else setNote(`Pass Premium costs ${PASS_PRICE} money.`); }} className="rounded-full bg-amber-300 py-3 font-black text-black">Get Pass Premium · {PASS_PRICE} money</button>
            )}
            <p className="text-xs text-white/40">Each rank you reach has one reward. Claim them in order. Money and elixir come from the free ranks. Every fifth rank is a character or a weapon. Premium ranks after {PASS_FREE_LEVELS} are the extra track.</p>
            {Array.from({ length: Math.min(6, passCap(account.passPremium) - account.quest.passClaimed) }, (_, i) => account.quest.passClaimed + 1 + i).map((level) => {
              const reward = passReward(level);
              const open = passLevelOf(account) >= level && (level <= PASS_FREE_LEVELS ? level === account.quest.passClaimed + 1 : account.quest.passClaimed >= PASS_FREE_LEVELS && level === Math.max(PASS_FREE_LEVELS, account.quest.premiumClaimed) + 1);
              return (
                <div key={level} className="flex items-center justify-between gap-2 rounded-2xl bg-white/10 px-3 py-2">
                  <div>
                    <div className="font-bold">Rank {level}{reward.premium ? " · Premium" : ""}</div>
                    <div className="text-xs text-white/50">{reward.label}</div>
                  </div>
                  <button type="button" disabled={!open} onClick={() => { const next = claimPassLevel(account, level); if (next) void commit(next); }} className="rounded-full bg-white px-3 py-1 text-xs font-bold text-black disabled:opacity-40">Claim</button>
                </div>
              );
            })}
          </div>
        )}
        {tab === "music" && (
          <div className="mx-auto h-[70vh] max-w-lg">
            <SpotifyPanel
              embedded
              signedIn={signedIn}
              returnTo="/?game=riftforge"
              deviceName="Riftforge"
              onClose={() => setTab("home")}
              onNeedSignIn={() => setNote("Sign in to Nexus first. Spotify stays on your Nexus account.")}
            />
          </div>
        )}
        {tab === "help" && (
          <div className="mx-auto flex max-w-lg flex-col gap-3 text-sm">
            <h2 className="text-lg font-black">Help</h2>
            <p className="text-white/70">Money gathers characters and banners. Elixir buys weapon skins, color skins, and upgrades the weapon you have equipped. Quests pay both. The pass pays a reward every rank.</p>
            <p className="text-white/70">A Rift match ends when a nexus falls. That is what daily, weekly, main, and pass quests count. Leaving a Forge session does not.</p>
            <p className="text-white/70">The match uses the screen you are on, portrait or landscape, phone or desktop. On a phone the stick moves and a tap on the field shoots. There are no ability buttons on the phone.</p>
            <p className="text-white/70">On a computer, WASD or the arrows move, the mouse aims, and holding click or Space shoots. Q fires a bolt, F raises a shield, E dashes, R is the ultimate, and B is a burst.</p>
            <p className="text-white/70">If the match drops, use Reconnect, then Rejoin. Standing still for 5 minutes leaves the match. Repeated AFK can lead to a ban.</p>
            <div className="rounded-2xl bg-amber-300/10 p-3">
              <div className="font-bold text-amber-200">Enhanced help</div>
              <p className="mt-1 text-xs text-white/60">Pass Premium adds the gold name, 30 extra ranks, and this note. A note is saved in the admin feed so staff can read it. It is not a live person on the other end.</p>
              {account.passPremium ? (
                <form className="mt-2 flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void (async () => { const err = await sendHelp(helpText); setNote(err ?? "Your note is in the admin feed."); if (!err) setHelpText(""); })(); }}>
                  <textarea value={helpText} onChange={(e) => setHelpText(e.target.value.slice(0, 280))} placeholder="What went wrong in a match, a quest, or the pass?" className="min-h-24 rounded-xl bg-black/40 px-3 py-2" />
                  <button type="submit" className="rounded-full bg-amber-300 py-2 font-bold text-black">Send to staff</button>
                </form>
              ) : <p className="mt-2 text-xs text-white/40">The free help above is always here. Sending a note to staff is part of Pass Premium.</p>}
            </div>
          </div>
        )}
        {tab === "invite" && (
          <div className="mx-auto max-w-lg">
            {!code && <button type="button" onClick={() => setCode(newRoomCode())} className="mb-3 rounded-full bg-white px-4 py-2 text-sm font-bold text-black">Create room</button>}
            {code ? <RoomInvite game="riftforge" code={code} /> : <p className="text-sm text-white/60">Create a room, then invite a friend in one tap.</p>}
            {code && meId && <div className="mt-3"><VoiceChat code={code} meId={meId} name={me?.display_name ?? "Player"} /></div>}
          </div>
        )}
        {tab === "settings" && (
          <div className="mx-auto flex max-w-lg flex-col gap-3 text-sm">
            <div className="rounded-2xl bg-white/10 p-3"><LanguagePicker /></div>
            <Toggle label="FPS counter" on={settings.fps} set={(fps) => setSettings({ ...settings, fps })} />
            <Toggle label="Ping in the lobby and in the match" on={settings.ping} set={(pingOn) => setSettings({ ...settings, ping: pingOn })} />
            <Toggle label="Screen shake" on={settings.shake} set={(shake) => setSettings({ ...settings, shake })} />
            <Toggle label="Stick on the right" on={settings.leftHand} set={(leftHand) => setSettings({ ...settings, leftHand })} />
            <Choice label="View" value={settings.zoom} options={[["close", "Close"], ["normal", "Normal"], ["wide", "Wide"]]} set={(zoom) => setSettings({ ...settings, zoom })} />
            <Choice label="Sharpness" value={settings.sharpness} options={[["battery", "Battery"], ["balanced", "Balanced"], ["sharp", "Sharp"]]} set={(sharpness) => setSettings({ ...settings, sharpness })} />
            <Toggle label="PC control bar" on={settings.controls} set={(controls) => setSettings({ ...settings, controls })} />
            <p className="text-xs text-white/40">Close shows more of your fighter. Wide shows more of the lane. Sharp uses a finer picture and more battery. These apply on the next frame of a match, on every screen size.</p>
            <p className="text-xs font-bold tracking-wide text-white/50 uppercase">Color vision</p>
            <div className="flex flex-wrap gap-2">
              {([
                ["off", "Off"],
                ["redgreen", "Red–green"],
                ["blueyellow", "Blue–yellow"],
              ] as const).map(([id, label]) => (
                <button key={id} type="button" onClick={() => setPref("colorBlind", id)} className={`rounded-full px-3 py-1.5 text-xs font-bold ${colorBlind === id ? "bg-white text-black" : "bg-white/10"}`}>{label}</button>
              ))}
            </div>
            <p className="text-xs text-white/40">These apply in every Nexus app. Teams use blue and orange, plus a label, so the match is not color alone.</p>
            <Toggle label="Captions" on={captions} set={(v) => setPref("captions", v)} />
            <Toggle label="High contrast" on={highContrast} set={(v) => setPref("highContrast", v)} />
            <Toggle label="Reduce motion" on={reduceMotion} set={(v) => setPref("reduceMotion", v)} />
            <Toggle label="Reconnect automatically" on={autoReconnect} set={(v) => setPref("autoReconnect", v)} />
            <p className="text-xs text-white/40">If the match drops, the room waits and joins again. It slows down instead of retrying in a burst. The host network still has to stay up. Nexus cannot promise the site never goes offline.</p>
            <p className="text-xs text-white/40">Computer: WASD or arrows move, mouse aims, hold click or Space to shoot, right-click walks, Q bolt, F shield, E dash, R ultimate, B burst. Phone: stick moves, tap the field to shoot. Ability buttons stay on the computer.</p>
          </div>
        )}
        {tab === "admin" && (
          staff ? (
            <form className="mx-auto flex max-w-lg flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void (async () => {
              const all = e.currentTarget.elements.namedItem("all") as HTMLInputElement | null;
              const unlock = crown && !!all?.checked;
              const res = await grantAccount(who, { money: crown ? money : 0, elixir: crown ? elixir : 0, level: level.trim() ? Number(level) : null, unlockAll: unlock });
              const granted = unlock ? await giveItems(who, CHARACTERS.map((c) => c.id), WEAPONS.map((w) => w.id)) : null;
              setNote(res.error ?? granted ?? `Updated @${who.replace(/^@/, "")}.`);
            })(); }}>
              <p className="text-sm text-white/60">Type a username. Money, elixir, and every skin can be changed only by the founder or an owner. Admins can still set a level, a timeout, or a ban.</p>
              <input value={who} onChange={(e) => setWho(e.target.value)} placeholder="username" className="rounded-xl bg-black/40 px-3 py-2" />
              {crown && (
                <div className="grid grid-cols-2 gap-2">
                  <input type="number" value={money} onChange={(e) => setMoney(Number(e.target.value))} className="rounded-xl bg-black/40 px-3 py-2" aria-label="Money change" />
                  <input type="number" value={elixir} onChange={(e) => setElixir(Number(e.target.value))} className="rounded-xl bg-black/40 px-3 py-2" aria-label="Elixir change" />
                </div>
              )}
              <input value={level} onChange={(e) => setLevel(e.target.value)} placeholder="Level" className="rounded-xl bg-black/40 px-3 py-2" />
              {crown && <label className="flex items-center gap-2 text-sm"><input name="all" type="checkbox" /> Unlock every color skin on the account</label>}
              <button type="submit" className="rounded-full bg-amber-300 py-2 font-bold text-black">Apply to this account</button>
              {crown && (
                <>
                  <div className="grid grid-cols-1 gap-2">
                    <button type="button" onClick={() => void grantSkins(CHARACTERS.map((c) => c.id), [])} className="rounded-full bg-white/15 py-2 text-xs font-bold">Add all 50 character skins</button>
                    <button type="button" onClick={() => void grantSkins([], WEAPONS.map((c) => c.id))} className="rounded-full bg-white/15 py-2 text-xs font-bold">Add all 50 weapon skins</button>
                  </div>
                  <div className="flex gap-2">
                    <input value={itemId} onChange={(e) => setItemId(e.target.value.toLowerCase())} placeholder="item id" className="min-w-0 flex-1 rounded-xl bg-black/40 px-3 py-2" />
                    <button type="button" onClick={() => void grantOne()} className="rounded-full bg-white px-3 text-xs font-bold text-black">Add item</button>
                  </div>
                </>
              )}
              <div className="text-xs font-bold tracking-wide text-white/50 uppercase">Blue check</div>
              <p className="text-xs text-white/40">The check sits next to their name in the lobby and in the match.</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => void setVerified(who, true).then((err) => setNote(err ?? `Check added for @${who.replace(/^@/, "")}.`))} className="rounded-full bg-[#1d9bf0] px-3 py-1 text-xs font-bold text-white">Give check</button>
                <button type="button" onClick={() => void setVerified(who, false).then((err) => setNote(err ?? `Check removed for @${who.replace(/^@/, "")}.`))} className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold">Remove check</button>
              </div>
              <div className="text-xs font-bold tracking-wide text-white/50 uppercase">In-game roles</div>
              <p className="text-xs text-white/40">Point at a role, or tap it on a phone, to read what it does. Give sets it on the username above.</p>
              <div className="flex flex-col gap-2">
                {GAME_ROLES.map((g) => {
                  const allowed = crown || (g.id !== "owner" && g.id !== "founder");
                  return (
                    <div key={g.id} className="flex items-center justify-between gap-2">
                      <RoleTip icon={g.icon} label={g.label} text={g.text} />
                      {allowed && <button type="button" onClick={() => void setGameRole(who, g.id).then((err) => setNote(err ?? `${g.label} set for @${who.replace(/^@/, "")}.`))} className="shrink-0 rounded-full bg-white/15 px-3 py-1 text-xs font-bold">Give</button>}
                    </div>
                  );
                })}
              </div>
              <label className="text-xs text-white/50">Minutes for a timeout or a temporary ban
                <input type="number" min={1} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className="mt-1 w-full rounded-xl bg-black/40 px-3 py-2" />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => void act("timeout")} className="rounded-full bg-white/15 py-2 text-xs font-bold">Timeout</button>
                <button type="button" onClick={() => void act("tempban")} className="rounded-full bg-white/15 py-2 text-xs font-bold">Temporary ban</button>
                <button type="button" onClick={() => void act("ban")} className="rounded-full bg-red-500 py-2 text-xs font-bold">Ban</button>
                <button type="button" onClick={() => void act("unban")} className="rounded-full bg-white py-2 text-xs font-bold text-black">Remove ban</button>
              </div>
              <h3 className="pt-2 text-sm font-black">Inactivity and moderation feed</h3>
              <ul className="space-y-2 text-xs">
                {feed.length === 0 && <li className="text-white/40">No kicks or bans yet.</li>}
                {feed.map((row) => (
                  <li key={row.id} className="rounded-xl bg-black/30 px-3 py-2">
                    <span className="font-bold">@{row.username}</span> · {row.kind}
                    <div className="text-white/50">{row.detail} · {new Date(row.created_at).toLocaleString()}</div>
                  </li>
                ))}
              </ul>
            </form>
          ) : <p className="text-sm text-white/60">Only Nexus admins and the founder can edit another player’s money, elixir, level and unlocks.</p>
        )}
        {note && <p className="mx-auto mt-3 max-w-lg text-xs text-amber-200">{note}</p>}
      </div>
    </div>
  );
}

function BlueCheck() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-label="Verified" className="shrink-0">
      <circle cx="8" cy="8" r="8" fill="#1d9bf0" />
      <path d="M4.5 8.2l2.2 2.2 4.8-5" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl bg-white/10 px-2 py-2"><div className="text-[10px] tracking-wide text-white/40 uppercase">{label}</div><div className="font-black">{value}</div></div>;
}
function ShopRow({ name, price, owned, onBuy }: { name: string; price: string; owned: boolean; onBuy: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-white/10 px-3 py-2">
      <div className="min-w-0 flex-1"><div className="truncate font-bold">{name}</div><div className="text-xs text-white/50">{price}</div></div>
      <button type="button" disabled={owned} onClick={onBuy} className="rounded-full bg-white px-3 py-1 text-xs font-bold text-black disabled:opacity-40">{owned ? "Owned" : "Buy"}</button>
    </div>
  );
}
function Toggle({ label, on, set }: { label: string; on: boolean; set: (v: boolean) => void }) {
  return <label className="flex items-center justify-between rounded-2xl bg-white/10 px-3 py-3">{label}<input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /></label>;
}
function Choice<T extends string>({ label, value, options, set }: { label: string; value: T; options: [T, string][]; set: (v: T) => void }) {
  return (
    <div className="rounded-2xl bg-white/10 px-3 py-3">
      <div className="mb-2 text-xs font-bold tracking-wide text-white/50 uppercase">{label}</div>
      <div className="flex flex-wrap gap-2">
        {options.map(([id, name]) => (
          <button key={id} type="button" onClick={() => set(id)} className={`rounded-full px-3 py-1.5 text-xs font-bold ${value === id ? "bg-white text-black" : "bg-black/30"}`}>{name}</button>
        ))}
      </div>
    </div>
  );
}

export type { MapId, Difficulty };
