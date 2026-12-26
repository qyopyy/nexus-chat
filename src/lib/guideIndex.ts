/**
 * Nexus Guide — the built-in assistant's brain. Offline: it knows where everything in Nexus lives,
 * answers "where do I find…", asks a question back when the request is vague, and turns "open…" / "ring my phone"
 * into actions the sheet can run.
 */

export type GuideArea = "Chat" | "Media" | "Phone & devices" | "Create" | "Safety" | "Account" | "Info" | "Project";

export type GuideAction =
  | { kind: "route"; to: string; label: string }
  | { kind: "hub"; hub: string; label: string }
  | { kind: "modal"; modal: string; label: string }
  | { kind: "ring"; label: string; command?: "ring" | "find_stop" | "locate" };

export type GuideMobileTab = "chats" | "spaces" | "videos" | "music" | "games" | "friends" | "me" | "gram" | "apps";

/** Where a guide action should land on a phone. Route and modal actions navigate on their own. */
export function placeForGuide(action: GuideAction): { hub: string | null; mobileTab: GuideMobileTab } | null {
  if (action.kind !== "hub") return null;
  const hub = action.hub || "";
  if (!hub) return { hub: null, mobileTab: "chats" };
  if (hub === "music" || hub === "radio" || hub === "cutroom" || hub === "untitled") return { hub, mobileTab: "music" };
  if (hub === "videos" || hub === "live") return { hub, mobileTab: "videos" };
  if (hub === "games") return { hub, mobileTab: "games" };
  if (hub === "gram" || hub === "pulse") return { hub, mobileTab: "gram" };
  if (hub === "studio" || hub === "staff") return { hub, mobileTab: "me" };
  if (hub === "friends") return { hub: null, mobileTab: "friends" };
  return { hub, mobileTab: "apps" };
}

export type GuideEntry = {
  id: string;
  title: string;
  area: GuideArea;
  /** one line: what it is */
  what: string;
  /** where to find it, in words */
  where: string;
  /** optional steps */
  steps?: string[];
  action?: GuideAction;
  /** extra words people use for it */
  keys: string[];
  /** only shown to staff/owners */
  staff?: boolean;
};

const R = (to: string, label: string): GuideAction => ({ kind: "route", to, label });
const H = (hub: string, label: string): GuideAction => ({ kind: "hub", hub, label });
const M = (modal: string, label: string): GuideAction => ({ kind: "modal", modal, label });

export const GUIDE: GuideEntry[] = [
  // ── Chat
  { id: "chats", title: "Chats & DMs", area: "Chat", what: "Direct messages, groups and the chat list.", where: "Home → left list (Chats tab on phone).", keys: ["message", "dm", "direct", "conversation", "inbox", "text", "talk"], action: H("", "Open chats") },
  { id: "group", title: "New group", area: "Chat", what: "Start a group chat.", where: "Home → the pencil (new group) button above the chat list.", steps: ["Tap the pencil icon", "Pick people", "Name it and create"], keys: ["create group", "make group", "group chat"], action: M("newGroup", "New group") },
  { id: "spaces", title: "Spaces (servers)", area: "Chat", what: "Community servers with channels and members.", where: "Home → the rail on the left (Spaces tab on phone) → + to create.", keys: ["server", "community", "channel", "guild", "create server"], action: M("createSpace", "Create a space") },
  { id: "friends", title: "Friends", area: "Chat", what: "Your friends list and requests.", where: "Home → Friends (Chats list top, or the Friends tab on phone).", keys: ["friend", "add friend", "requests", "contacts"], action: H("", "Open home") },
  { id: "discover", title: "Discover", area: "Chat", what: "Find public spaces and people.", where: "Home → Discover in the space rail.", keys: ["find people", "explore", "public servers", "search servers"], action: M("discover", "Open Discover") },
  { id: "bots", title: "Add a bot", area: "Chat", what: "Add bots to a space.", where: "Inside a space → Add bot.", keys: ["bot", "automation", "integration"], action: M("addBot", "Add a bot") },
  { id: "wump", title: "Wump", area: "Chat", what: "Voice/video rooms, live location and route sharing. The map pans with one finger now, and the Bus & rail panel checks train and bus journeys, remembers recent routes, and keeps your favourite stops' next departures.", where: "/wump — also in the Apps hub.", keys: ["call", "voice", "video call", "live location", "route", "room", "meet", "bus", "train", "rail", "transit", "menetrend", "favourite stops", "recent routes"], action: R("/wump/app", "Open Wump") },
  { id: "map", title: "Nexus Map", area: "Phone & devices", what: "The map, with a desk of local tools for a corner of the map.", where: "Apps → Map, or /map.", keys: ["map", "map desk", "directions", "places"], action: R("/map", "Open the map") },
  { id: "bgo", title: "Budapest GO", area: "Phone & devices", what: "Trip plans, saved stops, pass reminders, and live MÁV delays.", where: "Apps → Budapest GO. The same planner is also the GO button on Nexus Map.", keys: ["budapest go", "bkk", "máv", "mav", "transit", "ticket", "menetrend"], action: H("apps", "Open Apps") },
  { id: "gram", title: "Gram", area: "Media", what: "Photo feed and profiles.", where: "Home → Gram in the rail (or /gram/username).", keys: ["feed", "photos", "instagram", "posts", "reels"], action: H("gram", "Open Gram") },
  { id: "gram-plus", title: "Gram Plus tools", area: "Media", what: "Collections, caption drafts, scheduled-post reminders, watch/search history, feed training, Gram display settings, story sticker presets and creator extras. Stored on this device.", where: "Gram → Stats → Gram Plus tools.", keys: ["collections", "drafts", "scheduled posts", "watch history", "search history", "feed training", "not interested", "sticker presets", "engagement", "best posting hour"], action: H("gram", "Open Gram Stats") },
  { id: "wump-trips", title: "Wump trip tools", area: "Chat", what: "Journey sorting and badges, CO2 and fare-per-km, calendar export, live ETA, voice announcements, trip settings (walk speed, units, alert radius), board mode and a weekday commute planner.", where: "Wump → Bus & rail → Trip tools.", keys: ["commute", "co2", "calendar", "eta", "voice announcement", "board mode", "walk speed", "alert radius", "journey sort"], action: R("/wump/app", "Open Wump") },
  { id: "server-templates", title: "Server templates", area: "Chat", what: "Save a server's channel layout as a shareable text code and apply it to another server.", where: "Servers → your server → Templates tab.", keys: ["template", "clone server", "channel layout", "copy server"], action: H("spaces", "Open servers") },
  { id: "bump", title: "Bump", area: "Chat", what: "Meet people nearby by bumping.", where: "Apps hub → Bump, or /bump/app.", keys: ["nearby", "meet", "tap"], action: R("/bump/app", "Open Bump") },

  // ── Media
  { id: "music", title: "Music", area: "Media", what: "Music player, library and playlists.", where: "Home → Music in the rail.", keys: ["songs", "playlist", "player", "listen", "spotify", "tracks"], action: H("music", "Open Music") },
  { id: "originals", title: "Originals", area: "Create", what: "Upload your audio and cover to YouTube or SoundCloud. Nexus Listen plays Spotify with search, playlists, devices, and copyright lines.", where: "/originals?tab=listen", keys: ["youtube upload", "soundcloud upload", "spotify premium", "copyright", "art track", "cover", "nexus listen"], action: R("/originals?tab=listen", "Open Nexus Listen") },
  { id: "videos", title: "Videos", area: "Media", what: "Video hub.", where: "Home → Videos in the rail.", keys: ["watch", "clips", "youtube", "video"], action: H("videos", "Open Videos") },
  { id: "games", title: "Games", area: "Media", what: "Games hub, including Flappy Happy races that use a room code.", where: "Home → Games in the rail.", keys: ["play", "arcade", "game", "flappy", "room code"], action: H("games", "Open Games") },
  { id: "riftforge", title: "Riftforge", area: "Media", what: "A lane battle and a block world, with powers, skins, and a staff admin panel.", where: "Games → Riftforge.", keys: ["rift", "forge", "mmo", "abilities", "skins"], action: H("games", "Open Games") },
  { id: "booth", title: "Nexus Booth", area: "Create", what: "Fifteen-second vertical clips with a countdown, a sound you already own, effects, caption styles, an optional voice, and a side-by-side duet.", where: "Apps → Nexus Booth, or /muse.", keys: ["short video", "15 seconds", "duet", "caption", "effect", "booth", "clip"], action: R("/muse", "Open Booth") },
  { id: "weather", title: "Nexus Weather", area: "Phone & devices", what: "Current weather, the next hours, and seven days for a city or this device.", where: "Apps → Nexus Weather, or /weather.", keys: ["weather", "forecast", "temperature", "rain", "city"], action: R("/weather", "Open Weather") },
  { id: "radio", title: "Radio & Live", area: "Media", what: "Radio stations and live streams.", where: "Home → Apps hub → Radio / Live.", keys: ["stream", "station", "broadcast", "live"], action: H("radio", "Open Radio") },
  { id: "acetate", title: "Acetate", area: "Media", what: "Listening rooms and the player with the 25 EQ presets (Bass mode, Hip hop, Electronic, Grammy master…).", where: "/acetate/app", steps: ["Open Acetate", "Start the player", "Tune → pick an EQ preset"], keys: ["eq", "equalizer", "bass", "preset", "sound", "audio", "airpods", "listening room", "cut"], action: R("/acetate/app", "Open Acetate") },

  // ── Create
  { id: "studio", title: "Creator studio", area: "Create", what: "Make and manage your own content. The dashboard home now adds quick actions (upload video, new release, Drive, Acetate, export), a recent-activity feed across videos/releases/Drive, Drive storage-by-kind bars, pinnable Acetate projects, on-device session notes, and an EQ preset + headphone-profile quick switch that drives the same player settings as Acetate.", where: "Home → Studio in the rail.", keys: ["creator", "upload video", "studio", "publish", "recent activity", "session notes", "pin project", "storage by kind", "eq switch", "export studio"], action: H("studio", "Open Studio") },
  { id: "cutroom", title: "Cutroom", area: "Create", what: "Edit and cut clips.", where: "Home → Apps hub → Cutroom.", keys: ["edit video", "trim", "cut"], action: H("cutroom", "Open Cutroom") },
  { id: "write", title: "Nexus Write", area: "Create", what: "A professional writing assistant: on-device grammar, spelling and clarity checks with one-tap fixes, tone rewrites (Professional, Formal, Friendly, Casual, Concise, Confident, Simplify) and an AI deep review when the server has Nexus AI configured, readability and tone insights, professional email templates, and a device-local history of your polished texts. The chat composer has the same checker behind its Format → Polish button.", where: "Apps → Nexus Write; in a chat: Format bar → Polish (wand).", steps: ["Open Apps → Nexus Write", "Type or paste your text — checks run as you type", "Apply fixes, or pick a tone rewrite and compare the diff"], keys: ["grammar", "grammarly", "spell check", "spelling", "proofread", "writing assistant", "polish", "rewrite", "tone", "professional email", "fix my writing", "nexus write"], action: H("apps", "Open Apps") },
  { id: "distro", title: "Distro", area: "Create", what: "Music distribution to stores.", where: "/distro (app at /distro/app).", keys: ["distribute", "distribute music", "music distribution", "release music", "upload music", "spotify upload", "apple music", "stores", "label"], action: R("/distro/app", "Open Distro") },
  { id: "panel", title: "Distribution panel", area: "Create", what: "Track releases, claims and statements.", where: "/panel", keys: ["releases", "statements", "royalties", "claims"], action: R("/panel", "Open panel") },
  { id: "bio", title: "Nexus Link (bio)", area: "Create", what: "Invite-only link-in-bio page.", where: "/bio/app to edit; your page lives at /bio/username.", keys: ["link in bio", "linktree", "bio link", "profile link", "badge"], action: R("/bio/app", "Open Nexus Link") },
  { id: "party", title: "Nexus Party", area: "Media", what: "A six-digit party code on every screen. The first person is the leader and can remove someone. Leave or join from the Party button.", where: "Party button in the bottom corner of every app.", keys: ["party", "party code", "invite friend", "kick party"], action: H("games", "Open Games") },
  { id: "harbor", title: "Palm Harbor", area: "Media", what: "Original coastal city. Walk, drive owned cars, open the map, and use the house and garage. Friends in your Nexus Party show up on the street.", where: "Games → Palm Harbor. Yardline and Pier Watch are the extra first-person lanes.", keys: ["palm harbor", "open world", "garage", "yardline", "pier watch"], action: H("games", "Open Games") },
  { id: "snap", title: "Nexus Snap", area: "Create", what: "Photos and videos (phone camera or laptop webcam) saved to your Drive with a share link; recordings upload instantly and wait safely offline.", where: "/snap/app", keys: ["photo link", "snapshot", "vault", "quick share photo", "record video", "webcam", "camera", "offline upload", "record"], action: R("/snap/app", "Open Snap") },
  { id: "snap-pro", title: "Snap Pro tools — histogram, burst, photobooth, QR & more", area: "Create", what: "The wand button in the Snap camera: live histogram with exposure hints, Beauty skin smoothing, simulated Portrait blur, Night boost, burst mode, a 4-frame photobooth strip, draggable stickers baked into the photo, QR code scanning, a voice shutter (say “cheese”), silent shutter, and after the shot: draw & text editor, capture details, post to Gram story/feed, save a copy to Drive → Photos, and a session filmstrip. Gallery adds On this day memories and a 2–4 photo collage maker.", where: "Snap camera → wand (Pro tools). Gallery: Snap → Gallery → Collage.", keys: ["histogram", "burst mode", "photobooth", "photo booth strip", "collage", "qr scan", "qr code", "voice shutter", "beauty filter", "portrait blur", "night mode camera", "silent shutter", "draggable stickers", "draw on photo", "on this day", "memories", "filmstrip", "snap pro"], action: R("/snap/app", "Open Snap") },
  { id: "untitled", title: "Untitled", area: "Create", what: "Your artist/creator page.", where: "/untitled/app", keys: ["artist page", "portfolio", "creator page"], action: R("/untitled/app", "Open Untitled") },
  { id: "browser", title: "Nexus Browser", area: "Create", what: "Built-in browser.", where: "/browser/app", keys: ["web", "internet", "tabs", "browse"], action: R("/browser/app", "Open Browser") },
  { id: "cloud", title: "Nexus Cloud", area: "Create", what: "Your files and albums in the cloud.", where: "/cloud", keys: ["drive", "storage", "files", "albums", "backup", "photos"], action: R("/cloud", "Open Cloud") },
  { id: "share", title: "Share & Link", area: "Create", what: "Share files by link, AirDrop-style send, Phone Link.", where: "/share", steps: ["Open Share & Link", "Pick a file", "Copy the link or send to a device"], keys: ["airdrop", "send file", "link", "transfer", "send"], action: R("/share", "Open Share & Link") },

  // ── Phone & devices
  { id: "devicebar", title: "Device bar", area: "Phone & devices", what: "Phone battery, AirPods L/R/case, place and weather — right on home.", where: "Home → under the header, above the chat tabs. Tap it for Phone / Items / Tools.", keys: ["battery", "airpods", "case", "weather", "temperature", "city", "location"], action: H("", "Open home") },
  { id: "phonelink", title: "Phone Link", area: "Phone & devices", what: "Ring, locate, message and control your linked phone from any browser.", where: "/phone", steps: ["Open Phone Link", "Pick your phone", "Ring / Locate / Message"], keys: ["ring", "ping", "find phone", "control", "vibrate", "torch", "remote"], action: R("/phone", "Open Phone Link") },
  { id: "phonecheck", title: "Phone check", area: "Phone & devices", what: "See which phone modules are installed and play the ring on this phone.", where: "Apps → Phone check.", keys: ["plugin", "plugins", "module", "modules", "haptics", "test ring", "phone check", "not ringing"], action: H("apps", "Open Apps") },
  { id: "locator", title: "Locator", area: "Phone & devices", what: "Exact coordinates and a map of your devices; lost mode.", where: "/locator", keys: ["find my", "coordinates", "map", "lost", "gps", "lat", "where is my"], action: R("/locator", "Open Locator") },
  { id: "items", title: "Items & devices", area: "Phone & devices", what: "Add AirPods, Beats, iPhone, MacBook, keys, wallet — any item — then search and locate them.", where: "Device bar → Items tab → +.", steps: ["Tap the Device bar", "Items tab", "+ Add item", "Pick kind, name, place"], keys: ["add item", "add device", "add airpods", "add beats", "add iphone", "add macbook", "airpods", "beats", "macbook", "keys", "wallet", "tag", "search items"], action: H("", "Open home") },
  { id: "permissions", title: "Phone permissions", area: "Phone & devices", what: "What Nexus may use on your phone (location, notifications…).", where: "/phone/permissions", keys: ["allow", "permission", "access", "location access"], action: R("/phone/permissions", "Open permissions") },
  { id: "iphone", title: "iPhone tools", area: "Phone & devices", what: "100+ iPhone and AirPods tools, guides and checks.", where: "/iphone", keys: ["ios", "apple", "tips", "tools", "airpods pro", "shortcuts"], action: R("/iphone", "Open iPhone tools") },
  { id: "linkdevice", title: "Link a device", area: "Phone & devices", what: "Sign in on a new device by approving on your phone.", where: "/link-device", keys: ["sign in with phone", "qr", "approve login", "pair", "link device"], action: R("/link-device", "Link a device") },
  { id: "download", title: "Download the app", area: "Phone & devices", what: "iPhone, Android and desktop apps.", where: "/download (iPhone beta: /ipa, TestFlight: /testflight).", keys: ["install", "ios app", "apk", "android", "mac", "dmg", "ipa", "testflight", "get app"], action: R("/download", "Open downloads") },
  { id: "beta", title: "Beta", area: "Phone & devices", what: "Join the beta of Nexus apps.", where: "/beta", keys: ["join beta", "early access", "tester"], action: R("/beta", "Open beta") },

  // ── Safety
  { id: "defend", title: "Defend", area: "Safety", what: "Check a file or APK for malware before you open it.", where: "/defend", keys: ["virus", "scan", "malware", "safe", "apk check", "suspicious"], action: R("/defend", "Open Defend") },
  { id: "guard", title: "Guard", area: "Safety", what: "Protect your music and watch for copies/lookalikes.", where: "/guard", keys: ["protect", "copyright", "fingerprint", "claim", "lookalike", "shield"], action: R("/guard", "Open Guard") },
  { id: "safety-guidelines", title: "Safety & guidelines", area: "Safety", what: "Nexus has zero tolerance for abusive content. Report any message, profile, NexusGram post or shared item (spam, harassment, hate, sexual content, violence, self-harm, impersonation, other) and it lands in the staff queue, which works to a 24-hour review target. Block anyone from their profile: their messages and posts hide for you and their calls are declined automatically; manage blocks in Settings → Privacy & Safety. A staff-managed word filter covers messages, usernames, display names, statuses and bios. Terms acceptance is recorded at sign-up; delete your account anytime in Settings → My Account. Support: owner@qyopy.hu.", where: "/guidelines (Privacy Policy: /privacy, Contact: /contact).", keys: ["safety", "guidelines", "terms", "rules", "report", "block", "moderation", "abuse", "harassment", "zero tolerance", "delete account", "privacy policy", "support", "contact"], action: R("/guidelines", "Open the guidelines") },
  { id: "power", title: "Power Desk", area: "Create", what: "Kanban, meetings, events, packing, flashcards, setlists, tap tempo & delay times, Camelot key explorer, release rollout planner, budget, habits, focus timer, gig invoices, password lab, text toolkit, world clock and contrast studio — saved on your device.", where: "/power — also in the home sidebar. Sections: Plan & organise, Create & perform, Money & focus, Everyday.", keys: ["kanban", "board", "meeting", "agenda", "event", "rsvp", "packing", "flashcards", "study", "plan", "power desk", "setlist", "gig", "set list", "budget", "habits", "streak", "pomodoro", "focus timer", "invoice", "tap tempo", "bpm", "delay calculator", "camelot", "key", "chords", "rollout", "release planner", "password generator", "password strength", "text tools", "word count", "world clock", "timezone", "contrast", "palette", "wcag"], action: R("/power", "Open Power Desk") },
  { id: "data-saver", title: "Data Saver & data counter", area: "Account", what: "Data Saver cuts network traffic for roaming/slow connections: profile backgrounds do not load, snow pauses, no hub prefetch, slower background checks. The counter shows session/today/total MB Nexus used on this device.", where: "Settings → Network → Data Saver & usage (quick toggle in user menu / Me tab).", keys: ["data saver", "roaming", "mb used", "data usage", "counter", "save data"], action: M("settings", "Open settings") },
  { id: "connection-center", title: "Connection center, offline outbox & diagnostics", area: "Account", what: "See live connection status, network type, Nexus ping and realtime state. Text messages written offline queue on your device and send themselves on reconnect (Retry/Discard on the bubble). Copy a secrets-free diagnostics report for support from the same page.", where: "Settings → Network → Connection (outbox bar appears above the composer when messages are queued).", keys: ["offline", "queued", "outbox", "connection", "ping", "diagnostics", "support", "reconnect", "no internet", "network status"], action: M("settings", "Open settings") },
  { id: "search-mentions", title: "Global search, mentions & shortcuts", area: "Chat", what: "Search every message across your chats and channels with All/Links/Files filters and a People section. Type @ in a chat to mention someone from the autocomplete list. Right-click an emoji to pin it in Favorites, use the First unread button in long chats, press ? for keyboard shortcuts, and keep your daily streak alive on the Me tab.", where: "Search from the home chat list; @ in any composer; ? anywhere outside a text field.", keys: ["search", "find message", "mention", "tag someone", "emoji favorites", "first unread", "keyboard shortcuts", "streak", "daily streak"], action: M("settings", "Open settings") },
  { id: "teams", title: "Teams", area: "Chat", what: "Small crews with a name, colour and emoji, owner/admin/member roles, a pinned announcement and a profile badge. Every team gets a 4-digit vanity invite code and link (nexusproject.cc/team/CODE) — anyone with the code joins instantly, and staff can invite friends by DM with a Join card. Codes can be regenerated; blocks and DM privacy are always respected.", where: "Apps → Teams.", keys: ["team", "teams", "crew", "clan", "invite code", "vanity", "join team", "team invite"], action: H("apps", "Open Apps") },
  { id: "gifs", title: "GIF library", area: "Chat", what: "Send animated GIFs like on Discord: trending grid, live search and categories, favorites and recents, plus paste-a-GIF-link. Live search uses GIPHY or Google when a provider is connected on the server; otherwise a built-in starter pack is shown. The GIPHY plan allows ~100 provider calls an hour for everyone, so trending is cached 1 hour and searches 30 minutes (shared server + CDN cache, plus a per-session picker cache); past 80% of the budget the picker serves cached results and says “Saving GIF quota”. GIFs start paused as a still poster under Data Saver or Reduce motion.", where: "Any chat → the GIF button in the composer, next to emoji.", keys: ["gif", "gifs", "meme", "animated", "reaction gif", "giphy", "sticker gif"], action: H("", "Open chats") },
  { id: "genius", title: "Genius profile page — song & synced lyrics", area: "Account", what: "Attach your own song (mp3/wav/m4a ≤12 MB) to your profile, paste lyrics or import LRC, and tap-to-sync each line while the song plays in the editor (manual mm:ss works too). The profile Genius panel plays the song with the current lyric line highlighted and auto-scrolling; tapping a line seeks. Styles: Luci4, Neon Karaoke, Typewriter Terminal, VHS Wave, Clean Minimal, Christmas Lights, plus panel frames. Only the owner can edit; only add lyrics you wrote or have rights to. The same editor holds the status song line, about cards (up to 3) and featured badges (pin up to 3).", where: "Settings → My Account → Genius page. View: any profile card → Genius.", keys: ["genius", "lyrics", "synced lyrics", "lrc", "profile song file", "karaoke profile", "luci4", "status song", "about cards", "featured badges", "profile extras"], action: M("settings", "Open settings") },
  { id: "install-pwa", title: "Install Nexus (PWA name & icon)", area: "Phone & devices", what: "Installing Nexus from Chrome adds it as “Nexus - Chat” with the Nexus logo (maskable icon included). Older installs may still show a stale PlayGTA name/controller icon from a leftover manifest — remove that shortcut and install again to get the Nexus name and icon.", where: "Chrome menu → Install app, on nexusproject.cc.", keys: ["install app name", "playgta icon", "wrong name", "controller logo", "pwa", "add to home screen", "shortcut name"], action: R("/download", "Open downloads") },
  { id: "nexus-ai", title: "Nexus AI assistant", area: "Chat", what: "The built-in assistant: a bot-style chat that answers from the Nexus guide knowledge and runs quick commands — open features, start the focus timer, create a poll, search your messages. It also takes bug reports and update suggestions, checks live app status, and hosts the Bot Builder. It runs on your device; no external AI service is connected.", where: "Apps → Nexus AI, or the 'Ask Nexus AI' row in the chat sidebar.", keys: ["nexus ai", "muse", "ai assistant", "assistant", "chatbot", "bot help", "ask ai"], action: H("apps", "Open Apps") },
  { id: "ai-help", title: "Report a bug / send an update", area: "Chat", what: "Inside Nexus AI: “Report an issue” files a real bug ticket (what happened, what you expected, which surface) into the team's support queue; “Send an update” sends a feature idea or suggestion the same way, tagged as a Nexus AI update. “Check issues” shows the live app status from the health check, the latest release notes, and your own submissions with their ticket numbers (the list itself lives on your device).", where: "Apps → Nexus AI → Updates & issues.", keys: ["report a bug", "bug report", "report an issue", "send an update", "suggest an update", "feature request", "known issues", "check issues", "my submissions", "app status", "is nexus down"], action: H("apps", "Open Apps") },
  { id: "ai-bots", title: "Bot Builder (Nexus AI)", area: "Create", what: "Build your own automation bots from safe blocks: a trigger (keyword, !command, every-N-minutes schedule, on-join) plus an action (template reply with {user}/{message}/{time}/{random:a|b}, a poll, a reminder, dice, a coin flip, app info). A script mode shows the same blocks as editable text with a strict validator. Bots are DECLARATIVE AUTOMATIONS, not executable code: there is no JavaScript, no eval and no network access for bots, ever — that's what makes them safe to share. Bots run on your device (playground + your own view), answer at most once every 3 seconds, never reply to other bots or themselves, and wear the BOT badge. Kept on your device; share them with a [bot:…] code like creations — imports arrive switched off in the sandbox.", where: "Apps → Nexus AI → Bots.", keys: ["bot builder", "build a bot", "create a bot", "custom bot", "automation", "auto reply", "custom script", "bot script"], action: H("apps", "Open Apps") },
  { id: "creations", title: "Community Creations", area: "Create", what: "Build your own little add-ons from safe templates — a custom theme, a sound pack, a playable quiz mini-game, a poll pack or a sticker pack — use them instantly and share them into chats for anyone to import (imports carry a report button). Regular accounts create up to 3 a day; founders and moderators are exempt and their creations wear an Official badge. A Suggest an update form sends feature ideas and bug reports to the team (the main home for bug reports and update ideas is now Nexus AI → Updates & issues).", where: "Apps → Community Creations.", keys: ["creations", "community creations", "custom theme", "make a quiz", "quiz maker", "sound pack", "sticker pack", "poll pack", "addons", "add-ons"], action: H("apps", "Open Apps") },
  { id: "badge-icons", title: "Profile badges", area: "Account", what: "Founder, Owner, Admin, Moderator, Verified, Premium and the rest now render as crisp drawn icons with names and descriptions on hover/tap, in name rows, profile cards and member lists.", where: "Next to usernames everywhere; the full set is on any profile card under Roles & badges.", keys: ["badge", "badges", "verified", "founder badge", "crown", "icons"], action: H("", "Open chats") },
  { id: "device-battery", title: "Phone battery — accurate, timestamped", area: "Phone & devices", what: "Every battery reading in Devices & Items carries its own time and source; the freshest reading for your current phone wins, other phones' records are never merged in, and a reading older than 10 minutes is labelled Stale. While Nexus is open on the phone (screen off included, in the app) battery + location refresh about every minute (5 min on Data Saver); a fully closed app is suspended by the OS. “Request fresh reading” on the phone card asks the phone right away.", where: "Chat home → the device bar → Phone tab.", keys: ["battery wrong", "battery stale", "55%", "battery percent", "battery accuracy", "phone battery", "updated ago", "fresh reading"], action: H("", "Open chats") },
  { id: "airpods-link", title: "AirPods battery & Nexus Link", area: "Phone & devices", what: "AirPods track Left, Right and Case separately, each with source + age: Nexus Link phone report, Bluetooth read (desktop Chrome), or typed in — never invented. Nexus Link: generate a code on one device, confirm it on the Nexus phone, and that phone reports for the AirPods (place follows the phone; links expire 1–72 h, revocable). Locate shows the last place from the linked phone; Play sound plays the find-me sound on the linked phone. Nexus does not use Find My/AirTag.", where: "Chat home → device bar → Items → your AirPods.", keys: ["airpods battery", "left right case", "nexus link", "link airpods", "find airpods", "locate airpods", "play sound airpods", "airpods pro link"], action: H("", "Open chats") },
  { id: "device-tools", title: "Device Tools — history, health, alerts", area: "Phone & devices", what: "Battery history chart (24 h / 7 days) with CSV export, drain rate and charge ETA, a battery health snapshot from your own readings (labelled a Nexus estimate, not an Apple diagnostic), location history with clear, an alert-test button, and a separate AirPods case reminder — all in Devices & Items → Tools, computed from real readings only.", where: "Chat home → device bar → Tools tab.", keys: ["battery history", "battery health", "drain rate", "charge eta", "cycles", "location history", "test alerts", "case reminder", "export csv"], action: H("", "Open chats") },
  { id: "home-widgets", title: "Home widgets & the phone widget", area: "Chat", what: "The chat home shows a New Chats widget (newest chats + unread counts) and — founder seat only — a Founder widget with users, online, messages and server uptime from Nexus Health. The Nexus Chats home-screen widget for iPhone shows the same snapshot and arrives with the next phone-app build (shell 1.47.0).", where: "Chat home, under the device bar. Phone widget: long-press the home screen after the next app update.", keys: ["widget", "home screen widget", "new chats widget", "founder widget", "uptime widget", "ios widget"], action: H("", "Open chats") },
  { id: "gentle-updates", title: "Gentle updates — refresh when ready", area: "Account", what: "Nexus never refreshes itself anymore. When a new version is ready, a quiet pill says “Update available — refresh when ready” and nothing happens until you tap Refresh. During calls, screen shares, recordings, uploads or while a message is still sending, the update waits silently and only appears once you're free.", where: "The pill appears at the bottom of the app; manual check in Settings → My Nexus → Check for updates.", keys: ["update", "refresh", "reload", "new version", "restart", "call dropped", "auto update", "update available"], action: M("settings", "Open settings") },
  { id: "updates-tab", title: "Updates — live progress & commits", area: "Project", what: "A public page that shows whether the live site is healthy, the current version and build, the release timeline, and the latest commits from the public Nexus GitHub repo as they land. Everyone can see it — no staff rank needed. It refreshes itself every minute while open (5 minutes on Data Saver).", where: "The rocket icon in the left rail (Updates) — on phone, open it from the rail menu or ask Nexus AI.", keys: ["updates", "changelog", "commits", "github", "progress", "what changed", "release notes", "deploy", "version", "build"], action: H("updates", "Open Updates") },
  { id: "voice-fx-models", title: "Voice FX models in calls", area: "Media", what: "Processing models on your outgoing mic in voice calls: Studio Clean, Radio / Broadcast, Deep / Bass Boost, Bright Pop, Lo-Fi Phone, Echo Room, Robot, Chipmunk Lite, Arena / Reverb and Podcast Warm — real EQ, compression, pitch, echo and reverb, switchable live mid-call. Off by default and remembered per microphone.", where: "The AudioLines button in a call, or Settings → Voice & Video (with a headphone preview).", keys: ["voice fx", "voice model", "radio voice", "deep voice", "robot voice", "reverb", "echo room", "podcast warm", "studio clean", "mic effects"], action: M("settings", "Open settings") },
  { id: "vocal-presets", title: "Vocal presets & mic profiles — Grammy Award Master (SM7B)", area: "Media", what: "Vocal presets tuned per microphone: SM58 Live, Blue Yeti Warm, AirPods Call Clear, iPhone Voice Memo, USB Condenser Bright, Headset Game Chat, SM7B Broadcast — and Grammy Award Master, a mastering-grade EQ + compression + gate + de-ess chain that unlocks ONLY on the Shure SM7B (detected automatically or picked as your mic profile).", where: "Settings → Voice & Video → Microphone profile / Vocal preset.", keys: ["grammy", "award master", "sm7b", "shure", "vocal preset", "mic profile", "sm58", "blue yeti", "airpods clear", "headset game chat"], action: M("settings", "Open settings") },
  { id: "call-persistence", title: "Calls survive browsing", area: "Chat", what: "Switching between Chat, Dashboard, Studio, Apps or any other view never disconnects a voice or video call — a floating call bar with mute / leave / jump-back follows you, on desktop and mobile. Hidden browser tabs keep the call alive too.", where: "The green call bar appears at the bottom whenever you're away from the call's chat.", keys: ["call disconnect", "switch tab", "switch view", "call dropped", "background call", "floating call bar", "minimized call", "studio call"], action: H("", "Open chats") },
  { id: "call-mute-absolute", title: "Mute in calls is absolute", area: "Chat", what: "When you mute in a voice call, your microphone audio is not sent to anyone — no exceptions for any rank (founder listen-in was removed in 1.61.0 at the founder's own request). Deafen also stops your mic, as a full step-away.", where: "Voice calls — the mic button in the call bar.", keys: ["mute", "muted", "listen in", "hear muted", "privacy", "mic off"], action: H("", "Open chats") },
  { id: "background-call-audio", title: "Hearing calls in the background", area: "Chat", what: "With Background call audio on (the default), a call keeps playing while Nexus is in the background: a silent keep-alive loop holds the audio session open, the call registers with your OS media controls (lock screen / headset buttons can mute or hang up where the browser supports it), your iPhone treats Nexus audio as call audio, and if the system interrupts or suspends the sound (Siri, another call, switching apps) Nexus now recovers it by itself instead of staying silent until you tap. Honest limits: this works in the installed app and in backgrounded-but-open browser tabs on most platforms — but a web page in iPhone Safari that you fully close or swipe away can still be paused by iOS itself; no website is allowed to override that. The installed Nexus app keeps background calls audible best, because it carries iOS's background-audio mode. Turn the aids off any time in Voice & Video settings.", where: "Settings → Voice & Video → Background call audio.", keys: ["background call", "call silent", "cant hear", "can't hear", "lock screen call", "app closed call", "safari call", "keep call playing", "media controls", "headset button"], action: M("settings", "Open settings") },
  { id: "ping-tester", title: "High-Ping Tester (Founder)", area: "Chat", what: "A founder-only QA tool (rank 5 — not owners or admins) that simulates a bad connection on the founder's OWN client: +0–2000 ms latency and ±250 ms jitter (presets 150–1500) delay his own health/version pings and call readout, so the quality chip flips to Poor and everyone else sees a “ping test” chip on his tile. Purely local — no extra traffic, nobody else affected — and every run auto-stops after 2 minutes. Includes a one-tap detection check (one /api/health measurement + a pass/fail list, on-device).", where: "Admin → Ops → High-Ping Tester (founder section), or the ⋯ More menu inside a call.", keys: ["ping test", "high ping", "simulate lag", "latency test", "bad connection test", "founder ping", "jitter test", "connection qa"], staff: true, action: H("", "Open chats") },
  { id: "screen-volume", title: "Screen-share (stream) volume", area: "Chat", what: "A screen share's audio has its OWN volume: a Stream slider (0–200%) plus mute on the share tile and in the right-click volume menu while someone shares. It changes only the shared audio (game/tab sound) — the person's voice volume is a separate slider and never moves with it. Set per call session.", where: "Any screen-share tile in a call (hover/focus it), or right-click the sharer → Stream Volume.", keys: ["stream volume", "screen share volume", "share too loud", "game audio volume", "tab audio", "watch volume", "screenshare sound"], action: H("", "Open chats") },
  { id: "call-pro", title: "Pro call controls: More menu, push-to-talk, connection quality", area: "Chat", what: "The call bar's More menu groups raise hand, push-to-talk (hold Space), noise suppression, echo cancellation, auto-gain, whisper, camera flip/mirror and call recording, plus a live mic check (device, detected model, level meter) and the shortcut list (M mute, D deafen, V camera, H hand, G layout, F FX, W whisper, R reaction, Shift+R record). Tiles show each person's connection (ms, jitter, loss), any video/share can pop out picture-in-picture, and the stage has a fullscreen button.", where: "The ⋯ More button in any desktop voice/video call.", keys: ["push to talk", "ptt", "space to talk", "raise hand", "echo cancellation", "auto gain", "connection quality", "packet loss", "jitter", "picture in picture", "pip", "fullscreen call", "call shortcuts", "mic check"], action: H("", "Open chats") },
  { id: "input-detect", title: "Microphone detection & fallback", area: "Account", what: "Nexus identifies your input: audio interfaces (Scarlett, GoXLR, Apollo…), brands/models (Shure SM7B/SM58, Blue Yeti, AirPods, Rode, Elgato Wave…), and the live format (48 kHz · stereo). The device picker tags each mic with its kind and shows a level meter. A mic that goes silent triggers a warning; one that disconnects mid-call automatically falls back to your default input, and the last mic that worked is remembered on the browser.", where: "Settings → Voice & Video → Input device; also the call's More menu mic check.", keys: ["microphone detection", "which mic", "scarlett", "goxlr", "audio interface", "mic disconnected", "mic silent", "no sound from mic", "fallback mic", "sample rate", "48 khz"], action: M("settings", "Open settings") },
  { id: "ping-speed", title: "Ping & speed", area: "Account", what: "Nexus runs its functions in Frankfurt, pre-connects to its database host, keep-alives short requests, pre-warms the Games and Studio hubs on idle, and under Data Saver checks for new versions every 15 minutes instead of constantly — realtime announcements still arrive instantly.", where: "Automatic everywhere: browser, desktop app and phone apps all load the same build.", keys: ["ping", "lag", "slow", "speed", "latency", "fast", "loading", "performance"], action: M("settings", "Open settings") },
  { id: "games-142", title: "Word Grid, Pixel Logic, Color Flood, Type Rush + Daily Challenge", area: "Media", what: "Four new games: Word Grid (the daily five-letter word), Pixel Logic (nonogram picture puzzles), Color Flood (flood the board in 22 taps) and Type Rush (typing speed with live WPM). The Games hub opens with a Daily Challenge card — one featured game a day and a streak flame.", where: "Games tab.", keys: ["word grid", "wordle", "daily word", "pixel logic", "nonogram", "picross", "color flood", "flood", "type rush", "typing test", "wpm", "daily challenge", "streak", "new games"], action: H("games", "Open Games") },
  { id: "power-142", title: "Power Desk: countdowns, song structure, practice, debt payoff, decisions", area: "Create", what: "Five new Power Desk tools: Countdowns (days-until with milestones), Song structure planner (sections, energy curve, runtime at your BPM), Practice journal (session log + streak), Debt payoff planner (avalanche vs snowball) and Decision maker (pros/cons ranking + wheel).", where: "/power — Plan, Create, Money and Everyday sections.", keys: ["countdown", "days until", "song structure", "arrangement", "practice journal", "practice log", "debt", "payoff", "avalanche", "snowball", "decision", "pros and cons", "wheel"], action: R("/power", "Open Power Desk") },
  { id: "apps-142", title: "Stopwatch, Sound meter, Focus sounds, Interval timer", area: "Media", what: "Four new Apps: Stopwatch & laps with splits, Sound meter (live dB estimate from the mic, peak hold), Focus sounds (generated rain/rumble/wind mixer) and Interval timer (warm-up/work/rest rounds with beeps).", where: "Apps hub.", keys: ["stopwatch", "laps", "timer", "sound meter", "decibel", "db", "loud", "noise meter", "focus sounds", "rain sounds", "white noise", "interval timer", "workout timer", "rounds"], action: H("apps", "Open Apps") },
  { id: "message-links", title: "Message links", area: "Chat", what: "Copy a link to any message from its action sheet (Copy link to message). Opening it lands in that conversation with the message highlighted. Links only work for people who can already open the chat.", where: "Any message → actions → Copy link to message.", keys: ["message link", "link to message", "copy link", "share message", "jump to message", "permalink"], action: H("", "Open chats") },
  { id: "wallpaper-presets", title: "Chat wallpaper presets", area: "Chat", what: "Six curated wallpaper scenes — Midnight, Sunset, Forest, Ember, Sakura, Mono — rendered on your device and shared with everyone in the chat, next to Set from URL, Upload and Generate with AI.", where: "Chat header → wallpaper menu → Presets.", keys: ["wallpaper preset", "chat background", "preset background", "wallpaper gallery", "midnight wallpaper"], action: H("", "Open chats") },
  { id: "a11y-pack", title: "Accessibility pack", area: "Account", what: "Underline links in messages, a strong high-contrast focus ring for keyboard/switch navigation, and Reduce transparency (solid panels instead of glass blur). Combines with Reduce motion.", where: "Settings → Appearance → Accessibility pack.", keys: ["accessibility", "underline links", "focus ring", "keyboard navigation", "reduce transparency", "solid panels", "vision", "contrast"], action: M("settings", "Open settings") },
  { id: "admin-142", title: "Dormant watch & shift notes (staff)", area: "Info", what: "Admin Ops gains a Dormant members watch (established accounts quiet 7d+, dormant 14d+, ghosts with no presence record) and Shift notes — timestamped handover notes folded into the shift briefing copy.", where: "Admin Panel → Ops tab.", keys: ["dormant", "inactive members", "ghost accounts", "shift notes", "handover", "ops"], staff: true, action: M("admin", "Open Admin Panel") },
  { id: "add-friend-alias", title: "Add friends by any username", area: "Chat", what: "People can own extra usernames besides their main one. Add Friend finds and adds the real account by ANY of their names — main or extra — and shows “via @alias” when an extra name matched. The Add Friend tab searches as you type across usernames and display names.", where: "Friends → Add Friend.", keys: ["add friend", "friend request", "alias", "extra username", "find people", "search users"], action: H("friends", "Open Friends") },
  { id: "server-settings", title: "Server Settings", area: "Chat", what: "One settings home for a server: name, description and accent colour, the Listen Together music toggle, join & member-permission prefs (including whether regular members can create invites) and the owner danger zone — alongside the existing Look, Invites, Roles, AutoMod and Onboarding tabs.", where: "Server menu → Server Settings (staff only).", keys: ["server settings", "space settings", "permissions", "join mode", "members can invite", "manage server"], action: M("createSpace", "Open a server") },
  { id: "staff-notices", title: "Staff notices", area: "Chat", what: "Your inbox for official staff messages and warnings (avatar menu → Staff notices, with an unread badge). Only Nexus staff can send them, and staff will never ask for your password there.", where: "Avatar menu (bottom-left) → Staff notices.", keys: ["staff notice", "warning", "warned", "official message", "moderation notice", "inbox"], action: H("", "Open home") },
  { id: "voice-transcript", title: "Voice note transcripts", area: "Chat", what: "Voice notes recorded in a browser with speech recognition are transcribed live on the sender's device; tap Transcript under any transcribed note to read it, and chat search finds notes by what was said.", where: "Any chat → voice notes; toggle in the note itself.", keys: ["transcript", "transcribe", "voice note text", "cc", "captions", "speech to text", "read voice message"], action: H("", "Open chats") },
  { id: "chat-folders", title: "Chat folders", area: "Chat", what: "Telegram-style folder tabs above the chat list (Work, Friends, Bots…). They now sync to your account, so folders follow you across devices.", where: "Home → folder tabs above the chat list → + Folder.", keys: ["folder", "folders", "organise chats", "tabs", "sort chats", "chat folders"], action: H("", "Open chats") },
  { id: "message-threads", title: "Message threads", area: "Chat", what: "Keep side-conversations tidy: long-press / right-click a message → Reply in thread, or tap the thread chip under a message to open its thread panel. Replies in a thread don't spam the main chat.", where: "Any message → ⋯ menu → Reply in thread; thread chip under the parent message.", keys: ["thread", "threads", "reply in thread", "side conversation"], action: H("", "Open chats") },
  { id: "role-icons", title: "Role icons", area: "Chat", what: "Staff can give each custom role a small icon (⭐ 🛡️ 🔥 …) that shows beside members' names in chat and the members list.", where: "Server → Roles → icon row under a role.", keys: ["role icon", "role icons", "role emoji", "badge beside name"], action: H("", "Open servers") },
  { id: "follow-announcements", title: "Follow announcements", area: "Chat", what: "Follow an announcement channel and its newest posts appear in the Following card on Home — no need to open the server.", where: "Open an announcement channel → ⋯ menu → Follow announcements; Home → Following card.", keys: ["follow", "announcements", "news feed", "cross-post"], action: H("", "Open home") },
  { id: "new-user-checklist", title: "Getting started checklist", area: "Chat", what: "A first-week checklist on Home: set an avatar, join a server, send a message, add a friend, try a game, post on Gram — with a progress bar and a completion badge.", where: "Home → Getting started card (dismissible).", keys: ["checklist", "getting started", "new user", "onboarding", "first week"], action: H("", "Open home") },
  { id: "achievements", title: "Achievements", area: "Account", what: "Milestone badges on your profile: First steps, Chatterbox (100 messages), Voice on, 7-day streak, Player one, Archivist, Connector, Server explorer. Badges computed on this device are labelled as such.", where: "Your profile → Achievements.", keys: ["achievements", "badges", "milestones", "trophies"], action: H("", "Open profile") },
  { id: "low-bandwidth-calls", title: "Low-bandwidth call mode", area: "Phone & devices", what: "One toggle that prioritises audio in calls: incoming video pauses (tiles show LOW DATA) while your own camera and screen share keep working.", where: "Settings → Voice & Video → Low-bandwidth mode.", keys: ["low bandwidth", "data saver call", "audio priority", "slow connection"], action: H("", "Open settings") },
  { id: "group-info-photo", title: "Group name & photo", area: "Chat", what: "Group chats can have a custom name and photo: open the group header menu → Group info & photo. The photo goes live once the latest Nexus server update is applied; until then the sheet says so.", where: "Group chat → ⋯ menu → Group info & photo, or tap the group avatar.", keys: ["group photo", "group name", "rename group", "group info"], action: H("", "Open chats") },
  { id: "hide-seen-chat", title: "Hide my seen in a chat", area: "Chat", what: "Per-chat privacy: hide your read receipts in one conversation only. Your app simply stops sending the seen mark there; other chats are unaffected.", where: "Chat → ⋯ menu → Hide my seen here.", keys: ["hide seen", "read receipts off", "seen status", "privacy per chat"], action: H("", "Open chats") },
  { id: "translate-chat", title: "Translate a chat", area: "Chat", what: "Per-chat on-device translation: messages in another language are translated into yours with a show-original tap. Needs a browser with an on-device translator (Chrome).", where: "Inside a chat → ⋯ menu → Translate this chat.", keys: ["translate", "translation", "language", "foreign language", "fordítás"], action: H("", "Open chats") },
  { id: "community", title: "Community — requests & fixes", area: "Info", what: "Anyone can request a feature, vote on requests, and propose bug fixes for staff review. Staff set statuses (New, Planned, In progress, Shipped, Declined). Nothing auto-ships — the team reviews everything.", where: "Apps → Community, or inside Nexus AI → Updates & issues → Community.", keys: ["community", "feature request", "request a feature", "bug fix", "propose a fix", "vote", "upvote", "suggest"], action: H("apps", "Open Apps") },
  { id: "scheduled-messages", title: "Schedule a message", area: "Chat", what: "Write a message now and send it later: queue it in Scheduled Messages and hit Send now when it's due — it goes through the real send path. Synced to your account once the server table is live; on-device until then.", where: "Apps → Scheduled Messages.", keys: ["schedule message", "send later", "scheduled", "queue message"], action: H("apps", "Open Apps") },
  { id: "ranked-polls", title: "Ranked-choice polls", area: "Chat", what: "Polls where voters rank the options instead of picking one; the winner is decided by instant runoff with the rounds shown. Share a poll into a chat with its [rpoll:…] code.", where: "Apps → Ranked Polls.", keys: ["ranked poll", "ranked choice", "instant runoff", "irv", "vote ranking"], action: H("apps", "Open Apps") },
  { id: "notify-modes", title: "Per-chat notification modes", area: "Chat", what: "Each chat can notify for all messages, only when you are @-mentioned, or be muted — separate from the per-chat sound. Unread counting is unchanged; silenced messages just don't make noise or banners.", where: "Inside a chat → the notification (bell/sound) menu → Notify me.", keys: ["mentions only", "notify mode", "mute chat notifications", "notification mode"], action: H("", "Open chats") },
  { id: "bpm-key", title: "BPM + key detector", area: "Create", what: "Drop in an audio file and Nexus estimates its tempo (with tap-tempo correction) and musical key on your device. Estimates, labelled as such.", where: "Apps → BPM + Key Detector.", keys: ["bpm detector", "key detector", "tempo detection", "what key", "analyze track"], action: H("apps", "Open Apps") },
  { id: "loudness", title: "Loudness checker (LUFS)", area: "Create", what: "On-device loudness, RMS and true-peak estimate for a track, compared with Spotify (−14), Apple (−16), YouTube (−14) and podcast (−16) targets, with the gain change each wants. An estimate, not a certified meter.", where: "Apps → Loudness Checker.", keys: ["lufs", "loudness", "true peak", "mastering level", "how loud"], action: H("apps", "Open Apps") },
  { id: "downloads-panel", title: "Downloads", area: "Info", what: "Every file you saved through Nexus on this device, with sizes, totals and re-download for link-backed files. Nexus cannot see your browser's own download list.", where: "Apps → Downloads.", keys: ["downloads", "download history", "saved files", "what did i download"], action: H("apps", "Open Apps") },
  { id: "secret-santa", title: "Secret Santa reveal room", area: "Info", what: "Draw Secret Santa assignments on your device (nobody draws themselves), hand out reveal codes, and unlock the reveal at the time you pick. Codes live on the organiser's device.", where: "Apps → Secret Santa Reveal Room.", keys: ["secret santa", "gift draw", "santa reveal"], action: H("apps", "Open Apps") },
  { id: "thread-summary", title: "Thread summary", area: "Chat", what: "An on-device digest of a conversation: top talkers, most-reacted messages, key points, decisions, open questions and links. No AI service — it is built from the loaded messages, and you can pin it to the top of the chat.", where: "Inside a chat → ⋯ menu → Summarize thread.", keys: ["summary", "summarize", "digest", "catch up", "recap chat", "tl;dr", "tldr"], action: H("", "Open chats") },
  { id: "split-sheet-pro", title: "Split Sheet Pro", area: "Media", what: "A full royalty split-sheet document: collaborators, roles, shares totalling 100%, legal names, PRO + IPI, payout previews and exports.", where: "Apps → Split Sheet Pro.", keys: ["split sheet", "royalties", "splits", "songwriter split", "publishing split", "who owns"], action: H("apps", "Open Apps") },
  { id: "sample-pack", title: "Sample Pack Builder", area: "Media", what: "Organise a sample pack: tag sounds with key + BPM, get clean numbered file names, and export a zip-ready manifest + tracklist.", where: "Apps → Sample Pack Builder.", keys: ["sample pack", "samples", "drum kit", "loops pack", "manifest", "sell samples"], action: H("apps", "Open Apps") },
  { id: "presave-page", title: "Pre-save Page Builder", area: "Media", what: "Build a standalone pre-save landing page (live countdown + platform smart links) and download it as one HTML file.", where: "Apps → Pre-save Page Builder.", keys: ["presave", "pre-save", "countdown page", "release page", "smart link", "landing page"], action: H("apps", "Open Apps") },
  { id: "setlist-flow", title: "Setlist Flow", area: "Media", what: "Build a DJ/live setlist with every transition scored for Camelot key and tempo, an energy arc, and one-tap sort-by-flow.", where: "Apps → Setlist Flow.", keys: ["setlist", "dj set", "transitions", "camelot", "harmonic mixing", "set builder"], action: H("apps", "Open Apps") },
  { id: "beat-tag", title: "Beat Tag Placer", area: "Media", what: "Watermark a beat: your producer tag repeats over the track with a dip underneath, rendered to WAV on your device. Includes a cue-sheet export.", where: "Apps → Beat Tag Placer.", keys: ["beat tag", "producer tag", "watermark", "tag my beat", "protect beat"], action: H("apps", "Open Apps") },
  { id: "thank-you-cards", title: "Thank-You Cards", area: "Media", what: "Turn an advent gift (or any kind moment) into a designed thank-you card and download the real 1080×1080 PNG.", where: "Apps → Thank-You Cards.", keys: ["thank you", "thank-you card", "thanks card", "gratitude", "gift card maker"], action: H("apps", "Open Apps") },
  { id: "advent-finale", title: "Advent Finale (Dec 24–25)", area: "Media", what: "The golden finale of the Christmas calendar: doors 24 and 25 glow gold while live, and your season keepsake card (doors opened, Premium earned, rarest token) is ready to copy and share.", where: "Apps → Christmas Gifts → the golden Finale panel.", keys: ["finale", "christmas eve doors", "golden doors", "season card", "keepsake", "dec 24", "dec 25"], action: H("apps", "Open Apps") },
  { id: "snow-globe", title: "Snow Globe profile effect", area: "Info", what: "A profile-card effect where snow settles into a drift at the bottom of your card — click the card to shake the globe.", where: "Settings → Profile extras → Effects → Snow Globe.", keys: ["snow globe", "snowglobe", "profile effect", "shake snow", "winter effect"], action: M("settings", "Open Settings") },
  { id: "holiday-radio", title: "Holiday Radio Room", area: "Media", what: "Live Christmas stations plus the community's holiday picks in the shared Nexus Radio queue.", where: "Nexus Radio → 🎄 Holiday room tab.", keys: ["holiday radio", "christmas radio", "christmas music", "xmas songs", "radio room"], action: H("radio", "Open Radio") },
  { id: "call-themes", title: "Call themes + group photo", area: "Chat", what: "Holiday looks for your video-call stage (Christmas Eve, Winter Wonderland, Golden Finale, Candy Cane, Aurora Night) and a group-photo button that snaps the stage into a framed PNG.", where: "In a call → the emoji button in the stage top bar (themes) or the camera button (photo).", keys: ["call theme", "video call background", "group photo", "call photo", "holiday call"], action: H("", "Open chats") },
  { id: "christmas-gifts", title: "Christmas Gifts calendar", area: "Media", what: "A daily Advent calendar: open one door every day of December for Premium days (up to a week) and a unique emoji token with a rarity tier (Common, Rare, Epic, Legendary, Mythic) and its own serial ID. Missed doors stay open to catch up. Your tokens live in the inventory on the same page.", where: "Apps → Christmas Gifts.", keys: ["christmas", "gift", "gifts", "advent", "calendar", "present", "token", "rarity", "premium days", "december"], action: H("apps", "Open Apps") },
  { id: "acetate-eq", title: "Equalizer & headphone audio (Acetate)", area: "Media", what: "Acetate's player has a 10-band EQ with presets (Flat, Bass Boost, Vocal, Treble, Phonk, Hard Techno, Lo-fi) plus Grammy Award Master — a mastering-style curve with glue compression. Save your own curve. Headphone profiles (AirPods Pro, Bluetooth, wired, speaker) adjust the sound for what you're listening on, with spatial effect and loudness normalization. Noise cancelling/transparency stay on your AirPods or iPhone — no website can switch them.", where: "Acetate → player → EQ.", keys: ["eq", "equalizer", "airpods", "headphones", "spatial", "grammy", "mastering", "bass boost", "loudness", "normalize", "preset"], action: R("/acetate/app", "Open Acetate") },
  { id: "acetate-folders", title: "Acetate folders & 100 MB WAV", area: "Media", what: "Organise songs into nested folders (Vocals/Live): create, rename, delete and filter from the Folders row in the library, and rename or re-type projects from their card menu. WAV masters can be up to 100 MB per file — big WAVs upload in parts and play back whole.", where: "Acetate → Library → Folders.", keys: ["folder", "folders", "organise", "organize", "project rename", "wav", "100 mb", "upload limit", "masters"], action: R("/acetate/app", "Open Acetate") },
  { id: "nexus-drive", title: "Nexus Drive", area: "Media", what: "Private cloud drive with resumable uploads, offline copies, folder sync and streaming — and since 1.58.0 also a standalone app at /drive/app (installable as “Nexus Drive”, same account and files, live updates from every Nexus surface). Drive Settings (the gear in Drive) restyles Drive only — Proton Clean, Cyberpunk Vice (neon pink/cyan), Midnight Neon or follow-the-app themes — and sets the opening view, auto-sort, a default upload folder and confirm-before-delete; founders also set storage quotas there (a default for everyone plus per-user overrides), and finite quotas show “X of Y used” while the upload queue refuses files that cannot fit. The ⋯ menu is a solid bottom sheet on phones and a solid popover on desktop — it never blocks scrolling. Redesigned in 1.57.0 in a calm Proton Drive style: full file names (never truncated to one letter), a breadcrumb top bar with search, List/Grid views and sorting, a desktop sidebar (My files, Recent, Shared, Starred, folder tree, storage meter), every row action in one ⋯ menu, and a Details side sheet per file. Audio files can carry cover art (⋯ → Cover art, or the Details sheet): pick an image or choose from your Drive Photos; the cover shows as the track's thumbnail and as the artwork in the player, stored as a sidecar in a hidden “.covers” folder keyed by file id, and MP3s can also export a copy with the cover embedded as an ID3 frame. Share links support expiry, passwords, download caps, view-only and your own page background (gradient or image). Email a copy sends a file straight to an email address — files up to 10 MB arrive as an attachment, bigger files as a download link that works for 7 days — and each file keeps a list of the copies you sent. Lists show thumbnails — GIFs animate and play inline, videos preview their first frame. Multi-file uploads run in a queue (2–3 at a time) with per-file progress, cancel and retry — a network failure retries once on its own — and duplicate names are saved as “name (1)”. Auto-sort (on by default with Auto-detect uploads) files loose uploads at the Drive root by type — audio → Music, stems → Stems, images → Photos, video → Media, documents/archives → Docs — shows each queued file's destination, and a “Sort root files” action files existing loose files the same way with an undo. Photos anywhere (chat, NexusGram) can be saved straight into Drive via “Save to Drive”, and the photo viewer zooms with pinch, double-tap, wheel and +/− buttons.", where: "Apps → Nexus Drive, Studio → Nexus Drive, or the standalone app at /drive/app.", keys: ["drive", "cloud", "files", "upload", "share link", "password link", "background", "gif", "thumbnail", "proton", "email", "send file", "attachment", "upload queue", "multiple files", "duplicate name", "auto-sort", "auto sort", "sort files", "organize", "music folder", "stems folder", "photos folder", "cover", "cover art", "album art", "mp3 cover", "id3", "grid view", "full file name", "drive app", "standalone", "install", "theme", "cyberpunk", "vice", "midnight neon", "drive settings", "storage quota", "quota", "default folder", "confirm delete"], action: H("apps", "Open Apps") },
  { id: "nexus-health", title: "Nexus Health (staff)", area: "Info", what: "Live panel for staff: server uptime and build, domain ping, database status, online users, total users and messages — auto-refreshing.", where: "Admin Panel → Health tab.", keys: ["health", "uptime", "server status", "online users", "ping", "domain health", "admin health"], staff: true, action: M("admin", "Open Admin Panel") },
  { id: "vavatar-tracking", title: "V-Avatar face tracking", area: "Create", what: "Calibrated, steadier face tracking for your V-Avatar. Tap Calibrate in the studio while looking at the camera; hints help with distance, centering and light. Camera stays on your device.", where: "Settings → V-Avatar → Try with my face.", keys: ["vavatar", "v-avatar", "face tracking", "calibrate", "avatar camera"], action: M("settings", "Open settings") },
  { id: "fx-sounds", title: "FX sounds toggle", area: "Account", what: "FX sounds are on by default for everyone — UI clicks, Christmas bells, welcome jingle. Turn them off in Settings → Sound FX & voice, your user menu, or the Me tab; off sticks across devices.", where: "Settings → Appearance → Sound FX & voice.", keys: ["fx", "sounds", "mute", "toggle", "bells", "clicks", "profile complete"], action: M("settings", "Open settings") },
  { id: "mp3-downloader", title: "MP3 downloader", area: "Create", what: "Download your own tracks and beats as MP3 from YouTube or SoundCloud, at 128/192/320 kbps or the original file. SoundCloud uses the official download for your tracks.", where: "Music tab → MP3 downloader.", keys: ["mp3", "download", "youtube", "soundcloud", "beat", "audio"], action: R("/music", "Open Music") },
  { id: "link-shortener", title: "Link shortener", area: "Create", what: "Turn a long link into a short nexusproject.cc/s/ link with click counts. Paste a link, copy the short one, manage your history and delete links anytime. Only http(s) links can be shortened.", where: "Apps → Link shortener.", keys: ["shorten", "short link", "link shortener", "tiny url", "short url", "clicks"], action: H("apps", "Open Apps") },
  { id: "convert", title: "Video converter", area: "Media", what: "Turn MOV and HEVC videos into MP4. Chat, Drive, Drop, and Cloud do this before upload.", where: "/convert", keys: ["mov", "hevc", "mp4", "convert", "video"], action: R("/convert", "Open converter") },
  { id: "privacy", title: "Privacy", area: "Safety", what: "How Nexus handles your data.", where: "/privacy", keys: ["data", "policy", "gdpr", "terms"], action: R("/privacy", "Read privacy") },
  { id: "contact", title: "Support", area: "Safety", what: "Contact the team or open a ticket.", where: "/contact (tickets at /contact/ticket).", keys: ["help", "report", "bug", "problem", "ticket", "email", "complain"], action: R("/contact", "Contact support") },

  // ── Account
  { id: "settings", title: "Settings", area: "Account", what: "Profile, appearance, notifications, devices, privacy.", where: "Home → your avatar / Me tab → Settings.", keys: ["profile", "theme", "appearance", "dark mode", "notifications", "password", "username", "wallpaper", "scale", "size", "font"], action: M("settings", "Open settings") },
  { id: "premium", title: "Premium", area: "Account", what: "Upgrade for extra features.", where: "Settings → Premium, or the Premium button.", keys: ["upgrade", "subscribe", "plus", "pay", "pro"], action: M("premium", "See Premium") },
  { id: "login", title: "Sign in / register", area: "Account", what: "Sign in or create an account.", where: "/login and /register.", keys: ["log in", "sign up", "signup", "account", "forgot"], action: R("/login", "Sign in") },
  { id: "release", title: "Release codes", area: "Account", what: "Redeem a code.", where: "/release/CODE.", keys: ["redeem", "code", "invite code"], action: R("/features", "See features") },

  // ── Info
  { id: "games-new", title: "New games", area: "Chat", what: "Reversi, Word Vault hangman, Stack Tower, Flow Connect, Sudoku, Word Forge, Gem Cascade, Echo Pads, Lunar Lander, Nexus Defense, Bubble Pop, Checkers and Nexus Circuit in the Games tab — with search, star favorites and recently played.", where: "Games tab → Nexus games.", keys: ["reversi", "othello", "hangman", "word vault", "stack tower", "stacker", "flow connect", "sudoku", "word forge", "match 3", "gems", "echo pads", "simon", "lunar lander", "tower defense", "bubble pop", "checkers", "circuit", "lights out", "new games", "favorite games", "search games"], action: H("games", "Open Games") },
  { id: "winter-christmas", title: "Winter Christmas theme", area: "Chat", what: "Seasonal Christmas theme with falling snow, twinkling lights, a countdown pill and sleigh-bell sound on by default. On by default; switch back to Default or any theme in Settings → Appearance and it sticks.", where: "Settings → Appearance → Winter Christmas.", keys: ["christmas", "winter", "snow", "theme", "lights", "sleigh bells", "countdown", "holiday", "seasonal"] },
  { id: "welcome-voice", title: "Welcome boss voice & sound packs", area: "Account", what: "Nexus greets you out loud on open (Welcome back, boss) in Female (default), Male, Deep boss, Robot AI, Chipmunk or Narrator voice, at half volume by default — tune it with the Welcome volume slider. Christmas sound on by default; UI sound packs Christmas/Classic/Sci-fi/Soft/Off with volume and master mute.", where: "Settings → Appearance → Sound FX & voice.", keys: ["welcome voice", "boss voice", "tts", "female voice", "male voice", "robot voice", "sound pack", "christmas sound", "ui sounds", "sleigh bells", "welcome volume"] },
  { id: "mic-detection", title: "Microphone detection", area: "Account", what: "Nexus detects your audio input — Bluetooth, USB, headset or built-in — and Default follows your system route, so AirPods are picked up automatically. Settings → Voice shows the detected input, and you get a notice when a Bluetooth mic connects or disconnects. On iPhone, iOS chooses the output route itself.", where: "Settings → Voice.", keys: ["microphone", "mic", "bluetooth", "airpods", "headset", "input device", "detected input"], action: M("settings", "Open settings") },
  { id: "profile-background", title: "Profile background GIF / MP4", area: "Account", what: "Profile background as color, gradient (incl. Christmas), animated GIF, or MP4/WebM video up to 15 seconds, muted on loop with Reduce motion respected. Grouped with username style and avatar decoration.", where: "Settings → Account → Profile style.", keys: ["profile background", "banner gif", "banner mp4", "video background", "animated banner", "profile video", "15 seconds"] },
  { id: "save-files", title: "Save photos & files", area: "Chat", what: "Save chat photos/files, music downloads and exports to your device. On iPhone the share sheet opens: Save Image puts photos in Photos, Save to Files puts files in the Files app.", where: "Tap a chat photo/file → Save, or the Download button in music/share pages.", keys: ["download", "save photo", "save to photos", "gallery", "save to files", "iphone download", "not downloading"] },
  { id: "chat-background-ai", title: "Chat background: any image or AI", area: "Chat", what: "Set this chat's background from any photo, an image URL, or generate one with AI from style presets (Christmas, Neon, Space…) or your own description. Shared with everyone in the chat, dimmed for readability.", where: "Chat header → wallpaper icon → Upload any image / Generate with AI.", keys: ["chat background", "wallpaper", "ai background", "generate background", "chat wallpaper"] },
  { id: "username-style", title: "Username style", area: "Account", what: "Colored, font and animated username (shine, glow, rainbow, bounce, wave, neon flicker, shimmer, aurora) plus two-colour gradient fills, with live preview, shown in chat and member lists.", where: "Settings → Account → Username style.", keys: ["username color", "name color", "name font", "animated name", "gradient name", "glow name", "rainbow name", "wave name", "neon name", "shimmer name", "aurora name"] },
  { id: "glow-themes", title: "Pentagon Black-Red + Obsidian Black-Blue themes", area: "Account", what: "Two near-black dark themes with deep-red (Pentagon) or electric-blue (Obsidian) accents and an animated glow background that turns on with the theme; pauses under Data Saver and Reduce motion.", where: "Settings → Appearance → Theme → Glow.", keys: ["pentagon", "obsidian", "black red theme", "black blue theme", "glow theme", "dark theme", "red theme", "blue theme"] },
  { id: "avatar-decorations", title: "Avatar decorations", area: "Account", what: "Discord-style avatar frames and overlays, including Christmas wreath, Santa hat, snow globe, lights and candy cane.", where: "Settings → Account → Avatar decoration.", keys: ["decoration", "avatar frame", "santa hat", "wreath", "snow globe", "profile decoration"] },
  { id: "vavatar-pfp", title: "V-Avatar as profile picture", area: "Account", what: "Snapshot your V-Avatar look and set it as your profile picture with a preview before confirming.", where: "Settings → V-Avatar → Use as profile picture.", keys: ["vavatar pfp", "v-avatar profile picture", "anime avatar picture", "use as profile picture"] },
  { id: "purge-deleted", title: "Delete a deleted message", area: "Safety", what: "Admins, owners and founders can permanently remove a Message deleted placeholder: long-press or hover it and choose Delete deleted message. It disappears for everyone and is audit-logged.", where: "Any chat → long-press / hover a deleted-message placeholder.", keys: ["delete deleted message", "remove placeholder", "tombstone", "purge message", "message deleted"] },
  { id: "admin-manage", title: "Admin Manage — user management (staff)", area: "Safety", what: "The Manage tab: a searchable user directory (role/status/joined filters) with a detail drawer — profile, stats, devices, report history — plus rank changes within your authority (never above your own rank, founder untouchable), timed or permanent suspensions with reasons, unsuspend, forced username reset, profile reset, staff notes, audit-log warnings, a recent-messages quick view (rank 3+), and per-user data export (rank 4+, audit-logged). Also: live online list, signups and message charts, oldest-open reports, the broadcast announcement composer, a word-filter chip editor, the registrations open/closed toggle, a release publisher helper, and the server list manager (delete needs rank 4+ and typing the name).", where: "Admin Panel → Manage tab (staff rank 2+).", keys: ["user management", "manage users", "directory", "suspend user", "ban user", "rank change", "promote", "staff note", "warn user", "online users", "signups chart", "broadcast", "announcement", "word filter", "blocked words", "registrations", "signups open", "release publisher", "server list", "delete server", "data export", "gdpr"], staff: true, action: M("admin", "Open Admin Panel") },
  { id: "admin-ops", title: "Admin Ops", area: "Safety", what: "Ten staff-only ops tools: shift briefing, growth pulse, report triage, audit explorer, member risk, usage watch, queue SLA & reason mix, staff activity board, stickiness & cohort health, and an incident timeline.", where: "Admin Panel → Ops (staff only).", keys: ["admin ops", "shift briefing", "handover", "triage", "audit explorer", "member risk", "usage watch", "growth pulse", "sla", "queue", "staff activity", "stickiness", "cohort", "incident timeline"], staff: true },
  { id: "daily-stats", title: "Daily server stats endpoint", area: "Safety", what: "Protected aggregates for the nightly server report: active users, new signups, messages sent and Spotify takedown notices per Europe/Budapest day. Bearer-token only (NEXUS_STATS_TOKEN in Vercel env); counts only, no message contents.", where: "GET /api/admin/daily-stats?date=YYYY-MM-DD (server token required).", keys: ["daily stats", "server report", "active users", "messages sent", "takedown stats", "nexus stats token"], staff: true },
  { id: "features", title: "All features", area: "Info", what: "Everything Nexus can do.", where: "/features", keys: ["what can", "overview", "list", "everything", "capabilities"], action: R("/features", "See features") },
  { id: "about", title: "About Nexus", area: "Info", what: "Who we are.", where: "/about", keys: ["team", "who", "company", "story"], action: R("/about", "Read about") },
  { id: "lease", title: "Beat lease contracts", area: "Create", what: "Generate a plain-language beat lease (Basic, Premium, Unlimited or Exclusive) with price, term, caps and publishing split filled in — copy it or download the .txt.", where: "Apps → Beat lease contracts.", keys: ["lease", "contract", "beat lease", "exclusive rights", "sell beat", "licensing"], action: H("apps", "Open Apps") },
  { id: "captionpack", title: "Caption + hashtag pack", area: "Create", what: "Three release captions plus a sized hashtag set for Instagram, TikTok, X or YouTube, tuned to genre and mood.", where: "Apps → Caption + hashtag pack.", keys: ["caption", "hashtags", "promo caption", "release post", "instagram caption"], action: H("apps", "Open Apps") },
  { id: "fanlink", title: "Fan-link builder", area: "Create", what: "Collect Spotify, Apple, YouTube, SoundCloud, Bandcamp, TIDAL, Deezer and Amazon links for one track; Nexus checks each URL against its service and formats the share text for your nexusproject.cc/l/ page.", where: "Apps → Fan-link builder.", keys: ["fan link", "smartlink", "linkfire", "all platforms link", "streaming links"], action: H("apps", "Open Apps") },
  { id: "waveform", title: "Waveform poster maker", area: "Create", what: "Turn an audio file into a 1080×1080 poster with its real waveform in five themes. Decoding is on-device; nothing uploads.", where: "Apps → Waveform poster maker.", keys: ["waveform", "poster", "cover art", "track art", "visualizer image"], action: H("apps", "Open Apps") },
  { id: "eartrain", title: "Ear training", area: "Create", what: "Interval drills: hear two notes, name the interval. Streaks, accuracy and levels; pairs with the Instrument tuner.", where: "Apps → Ear training (tuner: Apps → Instrument tuner).", keys: ["ear training", "intervals", "perfect pitch", "music theory drill", "hear notes"], action: H("apps", "Open Apps") },
  { id: "giftroom", title: "Christmas Eve gift room", area: "Info", what: "The festive countdown room for the Dec 24 18:00 gift-door opening, with your claimed-door count and a wish wall.", where: "Apps → Christmas Eve gift room (gifts themselves: Apps → Christmas Gifts).", keys: ["gift room", "christmas eve", "countdown room", "wish wall", "doors open"], action: H("apps", "Open Apps") },
  { id: "photoframe", title: "Holiday photo frames", area: "Create", what: "Frame a photo with Christmas lights, snowfall, New Year gold or candy cane, add a caption, download the PNG.", where: "Apps → Holiday photo frames.", keys: ["photo frame", "holiday frame", "christmas photo", "frame maker"], action: H("apps", "Open Apps") },
  { id: "fireworks", title: "New Year fireworks", area: "Info", what: "Live countdown to midnight Jan 1 with a launch-your-own fireworks show.", where: "Apps → New Year fireworks.", keys: ["fireworks", "new year", "countdown", "midnight", "szilveszter"], action: H("apps", "Open Apps") },
  { id: "wrapped", title: "Nexus Wrapped", area: "Info", what: "Your year on Nexus as a shareable card — days, messages, top game, gifts, streak — from your real data only.", where: "Apps → 2026 Nexus Wrapped.", keys: ["wrapped", "year in review", "my stats", "recap"], action: H("apps", "Open Apps") },
  { id: "resolutions", title: "Resolutions board", area: "Info", what: "Pin New Year resolutions and check in daily; progress bars and streaks per resolution, saved on your device.", where: "Apps → Resolutions board.", keys: ["resolutions", "new year goals", "habit streak", "check in"], action: H("apps", "Open Apps") },
  { id: "karaoke", title: "Karaoke room", area: "Media", what: "Paste LRC lyrics, add the song file, sing along with timed line highlighting and tap scoring; duet mode splits lines A/B. Start together via a Nexus Party code.", where: "Apps → Karaoke room.", keys: ["karaoke", "sing along", "sing", "duet", "lrc party"], action: H("apps", "Open Apps") },
  { id: "watchparty", title: "Watch-party queue", area: "Media", what: "Queue YouTube, Vimeo or video files, vote the order, and watch the top pick in the built-in player with your party.", where: "Apps → Watch-party queue.", keys: ["watch party", "watch together", "video queue", "movie night"], action: H("apps", "Open Apps") },
  { id: "highlights", title: "Story highlights archive", area: "Media", what: "File NexusGram stories into named highlights on your profile so they survive the 24/48 h expiry; visitors watch them from the bubbles under your bio.", where: "NexusGram → your profile → New highlight.", keys: ["highlights", "story archive", "save story", "profile bubbles"], action: H("gram", "Open NexusGram") },
  { id: "closefriends", title: "Close-friends lists", area: "Safety", what: "A private list for NexusGram stories and chat statuses: post to 💚 Close friends and only they see it (green ring). Nobody is notified about list changes.", where: "NexusGram → your profile → Close friends; chat: status tray → 💚 Close list.", keys: ["close friends", "green ring", "private story", "close list"], action: H("gram", "Open NexusGram") },
  { id: "snooze", title: "Snooze & reminders", area: "Chat", what: "Snooze chats (1 hour, until tomorrow morning, 1 week) from the chat header, set message reminders from any message, and manage all of them in one centre.", where: "Apps → Snooze & reminders; also chat header ⋯ and message ⋯ menus.", keys: ["snooze", "remind me", "reminder", "mute chat for a while", "notifications off temporarily"], action: H("apps", "Open Apps") },
  { id: "chat-tools-187", title: "Chat tools — Drafts Manager, Pin History, Quick Phrases", area: "Chat", what: "One card in the home sidebar: every unsent composer draft across all chats (jump back in or delete it), a Pin History that remembers pins this device has seen even after they are unpinned (tap to jump to the message), and Quick Phrases you can tap to copy and paste into any composer. All three are device-local.", where: "Home sidebar → Chat tools (under Kept drafts).", keys: ["drafts manager", "all my drafts", "unsent draft", "pin history", "old pins", "unpinned", "quick phrases", "canned replies", "saved phrases"], action: H("", "Open chats") },
  { id: "search-dates-187", title: "Chat search by date", area: "Chat", what: "Find-in-chat has a calendar: pick On a day (one exact day, the on: filter), From (after:) or Before (before:) and the matching filter chip appears in the query; tap a chip to remove it, or Any date to clear all three.", where: "Any chat → search icon → date row under the search box.", keys: ["search by date", "on this day", "messages from december", "date filter", "before after on", "calendar search"], action: H("", "Open chats") },
  { id: "profile-studio-187", title: "Banner gradient editor, avatar shapes & share card", area: "Account", what: "Build your profile banner from two colours and an angle (with presets), pick an avatar frame shape — circle, squircle or hexagon — for your own avatar on this device, and download a PNG share card of your profile.", where: "Settings → My Account → Banner gradient editor / Avatar frame shape / Profile share card.", keys: ["banner gradient", "gradient editor", "two color banner", "avatar shape", "squircle", "hexagon avatar", "share card", "profile card png"], action: M("settings", "Open settings") },
  { id: "desk-money-187", title: "Power Desk money trio — Split Calculator, Freelance Rates, Subscriptions", area: "Create", what: "Split Calculator: group expenses in, settle-up transfers out (fewest payments that clear everyone). Freelance Rate Calculator: the hourly rate that actually reaches your target take-home after tax, costs and time off. Subscription Tracker: every recurring payment with real monthly/yearly totals and next-charge countdowns. All on-device.", where: "Power Desk → Money & focus.", keys: ["split calculator", "settle up", "group expenses", "who owes who", "freelance rate", "hourly rate", "day rate", "subscription tracker", "recurring payments", "next charge"], action: R("/power", "Open Power Desk") },
  { id: "music-tools-187", title: "Polyrhythm Explorer, Lyric Transposer & Vinyl Planner", area: "Create", what: "Polyrhythm Explorer puts two rhythms (3 over 4, 5 over 4, your own) on one shared grid with a visual pulse and an optional click. The Lyric Sheet Transposer moves every chord in a pasted chord sheet by semitones and leaves the words untouched. The Vinyl Side Planner packs your tracklist onto LP sides of at most 22 minutes, order preserved.", where: "Music → Tools → Polyrhythm explorer / Lyric sheet transposer / Vinyl side planner.", keys: ["polyrhythm", "3 over 4", "transpose chords", "change key of a song sheet", "lyric sheet", "vinyl sides", "lp planner", "side a side b", "22 minutes"], action: H("apps", "Open Apps") },
  { id: "dock-a11y-187", title: "Apps Dock, Readable Font pack & settings backup", area: "Account", what: "Pin up to six favourite apps with the 📌 on any Apps tile and they live in a dock above the grid. The Readable Font pack (dyslexia-friendly typeface + wider spacing) and a settings backup export/import live in Settings → Accessibility; backups carry device prefs only, never account data.", where: "Apps grid (📌 on a tile); Settings → Accessibility → Readable Font pack / Settings backup.", keys: ["apps dock", "pin app", "favourite apps", "readable font", "dyslexia", "letter spacing", "settings backup", "export settings", "import settings"], action: M("settings", "Open settings") },
  { id: "games-187", title: "New games — Sokoban, Slide Puzzle, Code Breaker, Tower of Hanoi", area: "Media", what: "Four scored classics join the Games tab: Nexus Sokoban (push crates onto targets, undo free, corner-deadlock warnings), Slide Puzzle (the fifteen puzzle, always-solvable shuffles), Code Breaker (Mastermind with exact/partial pegs, three difficulties) and Tower of Hanoi (par is 2ⁿ−1 moves).", where: "Games tab.", keys: ["sokoban", "slide puzzle", "fifteen puzzle", "code breaker", "mastermind", "tower of hanoi", "new games"], action: H("games", "Open Games") },
  { id: "games-198", title: "New games — Blackjack, Word Ladder, Word Search, Mini Crossword", area: "Media", what: "Blackjack vs the dealer with a chip bankroll and double down; Word Ladder climbs one letter at a time against par; Word Search hides ten words in a grid to drag-select; Mini Crossword has three small themed grids with a check button. Local bests plus online leaderboards.", where: "Games tab.", keys: ["blackjack", "21", "cards", "word ladder", "word search", "crossword", "new games"], action: H("games", "Open Games") },
  { id: "starred-198", title: "Starred messages & mark as unread", area: "Chat", what: "Long-press a message → Star to keep it; a chat's starred messages live in the chat header menu with jump-to-message. Mark a chat as unread (right-click on desktop, long-press menu on mobile) and its badge stays until you open it. Both live on your device.", where: "Message long-press menu; chat header → More; chat list.", keys: ["star message", "starred", "favourite message", "mark as unread", "unread badge", "come back later"], action: H("", "Open chats") },
  { id: "appeals-198", title: "Ban appeals", area: "Safety", what: "A permanently banned account can file one open appeal from the banned screen; staff read appeals in Admin → Appeals and mark them reviewed or dismissed. Reviewing never unbans by itself.", where: "Banned screen (appeal form); Admin → Appeals (staff).", keys: ["ban appeal", "appeal", "banned by mistake", "unban request"], action: H("", "Open Nexus") },
  { id: "daw-share-198", title: "999 Studio project export & import", area: "Create", what: "Move 999 Studio songs between devices or hand one to a friend. A project bundle carries one song with its recordings; Export all writes every project into one JSON file (parts, notes and mixes travel, recordings don't). Both import through the same button, and an import never overwrites a project you already have.", where: "999 Studio → projects home → Export all / Open a project file; a project's ⋯ menu → Save a project bundle; inside a song → Export → Project bundle.", keys: ["export project", "import project", "share beat", "999 studio backup", "move projects", "project bundle"], action: R("/daw/app", "Open 999 Studio") },
  { id: "daw-studio-199", title: "999 Studio 2.0 — timeline, instruments, recording, mixing", area: "Create", what: "A full song studio in the browser and the 999 Studio iPhone app: arrange parts on a timeline, play 25 instruments and six drum kits, drop in loops that follow your key and tempo, record vocals or guitar, tune a take with AutoPitch, draw automation for volume, pan, filter, reverb and delay, mix with effects and mastering presets, then export WAV, MP3 or stems, or publish to Cutroom for a listen link.", where: "nexusproject.cc/daw/app or the 999 Studio app. Start from New song, Record my voice, Import audio or a style sketch on the projects home. AutoPitch: select a voice track → Effects. Automation: the curve button on a track header (or press A).", keys: ["999 studio", "daw", "make a beat", "record vocals", "piano roll", "drum machine", "loops", "mixer", "mastering", "export mp3", "stems", "publish to cutroom", "autotune", "auto pitch", "autopitch", "pitch correction", "automation", "fade in the volume"], action: R("/daw/app", "Open 999 Studio") },
  { id: "daw-together-199", title: "999 Studio: work on a song together", area: "Create", what: "Add Nexus users to a song by username, or send an invite link. Everyone opens the same song from their own studio, changes arrive within a couple of seconds, the top bar shows who is in the song, and undo only takes back your own steps. Songs other people shared with you are listed under Shared with you on the projects home. You need to be signed in; changes made offline catch up when you are back online.", where: "999 Studio → open a song → the people button in the top bar (or the ⋯ menu → Work on this song together).", keys: ["collaborate", "collaboration", "work together", "share a song", "invite to song", "invite link", "live collab", "shared with you", "co-write"], action: R("/daw/app", "Open 999 Studio") },
  { id: "daw-presets-199", title: "999 Studio: your own effect presets, and sharing them", area: "Create", what: "Save a track's whole effects rack as a preset: AutoPitch, EQ, compressor, drive, filter, chorus, delay and reverb under one name. Use it on any track, send it to a Nexus user, list it in the library for everyone, or share it with a link. Presets other people sent you and the library are under Shared. Presets are kept on the device and in your Nexus account.", where: "999 Studio → select a track → Effects → Mine (Save this rack as a preset; ⋯ on a preset to rename, share or delete) and Shared.", keys: ["preset", "save preset", "my presets", "share preset", "preset link", "preset library", "vocal chain", "autotune preset", "eq preset", "effect preset"], action: R("/daw/app", "Open 999 Studio") },
  { id: "voice-typing-1100", title: "Voice typing: 40 languages, automatic language, translate as you speak", area: "Chat", what: "The second mic in the message box types what you say, in 40 languages. On Auto it picks the language for each chat (the one you chose there last, the text already in the box, the language you write in that chat, then your Nexus and device language) and the listening panel says which and why; one tap switches between your own languages. Tap Translate in the panel to speak one language and have another typed, per chat. Undo takes back the last dictated words, and with Spoken punctuation on you can say comma, question mark or new line. Speech recognition cannot tell which language is being spoken, so the language is chosen for you, not detected.", where: "Any chat → the dictation mic beside the voice-message mic. Settings → Chat → Voice typing for the language, your languages and Spoken punctuation.", keys: ["voice typing", "dictation", "speech to text", "speech recognition", "dictate", "talk to type", "voice language", "hungarian to english", "translate speech", "speak and translate", "spoken punctuation", "auto detect language"], action: M("settings", "Open settings") },
  { id: "genius-198", title: "Genius: .lrc import & release countdown", area: "Create", what: "Import a .lrc or .txt lyrics file into the Genius editor (button or drag-drop) — timed lines arrive synced. Set a next-release title and date and your profile shows a live countdown card that flips to OUT NOW on the day.", where: "Settings → Genius editor → Import .lrc file / Next release countdown.", keys: ["lrc import", "import lyrics file", "release countdown", "countdown", "new single date", "out now"], action: M("settings", "Open settings") },
  { id: "profile-198", title: "Profile completion, gradient Pack 2, Sparkle & Outline names", area: "Account", what: "A completion meter in Settings → My Account scores nine profile pieces with a hint for each missing one. Banners gain a second gradient pack with three-stop gradients and a mid-colour picker; names gain Sparkle (animated glitter) and Outline (hollow stroke) effects.", where: "Settings → My Account.", keys: ["profile completion", "how complete", "gradient pack", "three stop gradient", "sparkle name", "outline name", "name effects"], action: M("settings", "Open settings") },
  { id: "desk-198", title: "Power Desk: Paycheck Lab, Energy Cost Lab, invoice PDF", area: "Create", what: "Paycheck Lab estimates take-home per period/month/year from an hourly rate with the overtime split shown. Energy Cost Lab prices appliances from watts and usage. Studio invoices download as PDFs with your business name.", where: "Power Desk → Money (Paycheck Lab, Studio invoices) and Life (Energy Cost Lab).", keys: ["paycheck", "salary calculator", "overtime pay", "electricity cost", "energy cost", "appliance cost", "invoice pdf", "download invoice"], action: R("/power", "Open Power Desk") },
  { id: "onboarding", title: "Getting started checklist", area: "Account", what: "Eight setup steps for new members — name, avatar, friend, message, space, story, game, notifications — with live progress from your real account.", where: "Apps → Getting started.", keys: ["getting started", "onboarding", "checklist", "new member", "setup steps"], action: H("apps", "Open Apps") },
  { id: "adminpower", title: "Admin Power", area: "Project", staff: true, what: "Storage quota dashboard, the public incident banner control (rank 3+), a backup/export health checker and the release-day checklist with health-linked auto items.", where: "Admin → Ops → Admin Power.", keys: ["storage dashboard", "quota dashboard", "incident banner", "backup checker", "export checker", "release day", "status banner"], action: H("staff", "Open staff") },

  // ── Project map (staff only)
  { id: "p-admin", title: "Owner desk / Admin", area: "Project", staff: true, what: "Users, badges, moderation and Live Control.", where: "/admin/storage (or Admin → Storage tab): live usage, the default size and per-user limits. Live Control: Settings → Admin → Live.", keys: ["owner", "moderation", "ban", "live control", "flags", "badges", "staff", "users", "storage limit", "storage limits", "quota", "space", "unlimited storage"], action: R("/admin/storage", "Open storage panel") },
  { id: "p-code", title: "Code layout", area: "Project", staff: true, what: "Where the code lives in the repo.", where: "src/app = pages & API · src/components = UI (phone/, chat/, layout/, modals/) · src/lib = logic + tests · src/store = state · supabase/migrations = database · supabase/functions = edge functions · extension/nexus-bridge = browser bridge.", keys: ["repo", "source", "folder", "structure", "files", "where is the code", "directory", "project map", "workspace"] },
  { id: "p-deploy", title: "Deploy & uploads", area: "Project", staff: true, what: "Upload drop.zip on GitHub → the “Fix upload layout” action unpacks and commits → Vercel deploys → “Web build check” runs.", where: "GitHub repo → Actions; Vercel project nexus-chat; domain nexusproject.cc.", keys: ["deploy", "vercel", "github", "upload", "zip", "drop", "build", "action", "ci", "push", "release"] },
  { id: "p-db", title: "Database & migrations", area: "Project", staff: true, what: "Supabase project with RLS on every table; migrations in supabase/migrations.", where: "Supabase dashboard → SQL / Auth / Edge Functions; files in supabase/migrations.", keys: ["supabase", "sql", "table", "rls", "migration", "database", "edge function", "secret", "api key"] },
];

// ── text helpers ────────────────────────────────────────────────────────────

const SYN: Record<string, string> = {
  locate: "find", location: "locate", gps: "locate", phones: "phone", iphones: "iphone",
  songs: "music", song: "music", tune: "music", tunes: "music",
  pics: "photo", pictures: "photo", picture: "photo", images: "photo", image: "photo", photos: "photo",
  movie: "video", movies: "video", videos: "video",
  buds: "airpod", earbuds: "airpod", earphones: "airpod", pods: "airpod",
  setting: "settings", preferences: "settings", options: "settings", config: "settings",
  dms: "dm", messages: "message", chats: "chat", texting: "message",
  protect: "safety", secure: "safety", security: "safety",
};

const STOP = new Set(["the", "a", "an", "to", "of", "in", "on", "my", "me", "i", "is", "it", "do", "does", "can", "how", "what", "where", "find", "show", "and", "or", "for", "with", "this", "that", "are", "there", "get", "want", "need", "please", "nexus", "you", "your", "use", "make", "from", "at", "be", "go", "open", "take", "us", "we", "some", "something"]);

export function words(q: string): string[] {
  const raw = q.toLowerCase().replace(/[^a-z0-9\s'+&-]/g, " ").split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (const w0 of raw) {
    let w = w0.replace(/'s$/, "");
    if (w.length > 4 && w.endsWith("ing")) w = w.slice(0, -3);
    else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
    w = SYN[w] ?? SYN[w0] ?? w;
    if (!STOP.has(w) && w.length > 1) out.push(w);
  }
  return out;
}

function stem(s: string) {
  return words(s);
}

type Idx = { e: GuideEntry; title: string[]; keys: string[]; text: string[] };
let cache: Idx[] | null = null;
function index(): Idx[] {
  if (!cache)
    cache = GUIDE.map((e) => ({
      e,
      title: stem(e.title),
      keys: e.keys.flatMap((k) => stem(k)),
      text: stem(`${e.what} ${e.where}`),
    }));
  return cache;
}

const dfCache = new Map<string, number>();
/** words that point at one place count more than words that appear everywhere */
function rarity(w: string): number {
  let df = dfCache.get(w);
  if (df === undefined) {
    df = index().filter((it) => it.title.includes(w) || it.keys.includes(w)).length;
    dfCache.set(w, df);
  }
  return df <= 1 ? 1.6 : df <= 3 ? 1.25 : 1;
}

export type Hit = { entry: GuideEntry; score: number };

/** Ranked matches for a free-text query. Phrases in `keys` count extra. */
export function search(query: string, opts: { staff?: boolean; limit?: number } = {}): Hit[] {
  const q = words(query);
  if (!q.length) return [];
  const lower = query.toLowerCase();
  const hits: Hit[] = [];
  for (const it of index()) {
    if (it.e.staff && !opts.staff) continue;
    let s = 0;
    for (const w of q) {
      const m = rarity(w);
      if (it.title.includes(w)) s += 5 * m;
      if (it.keys.includes(w)) s += 3 * m;
      if (it.text.includes(w)) s += 1;
    }
    for (const k of it.e.keys) {
      if (!k.includes(" ")) continue;
      const kt = stem(k);
      if (kt.length > 1 && kt.every((t) => q.includes(t))) s += 4;
    }
    if (it.title.length > 1 ? lower.includes(it.e.title.toLowerCase()) : q.length === 1 && q[0] === it.title[0]) s += 6;
    if (s > 0) hits.push({ entry: it.e, score: s });
  }
  hits.sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title));
  return hits.slice(0, opts.limit ?? 5);
}

export const AREAS: GuideArea[] = ["Chat", "Media", "Phone & devices", "Create", "Safety", "Account", "Info"];

export function inArea(area: string, staff = false): GuideEntry[] {
  return GUIDE.filter((e) => e.area.toLowerCase() === area.toLowerCase() && (staff || !e.staff));
}

// ── the assistant ───────────────────────────────────────────────────────────

export type GuideReply = {
  kind: "answer" | "ask" | "do" | "chat";
  text: string;
  hits: GuideEntry[];
  /** follow-up chips: clicking one sends it back as the next message */
  choices?: string[];
  actions: GuideAction[];
};

const GREET = /^(hi|hello|hey|yo|sup|good (morning|evening|afternoon))\b/;
const THANKS = /^(thanks|thank you|thx|ty|cool|nice|ok|okay|great)\b/;
const RING = /\b(ring|ping|buzz)\b.*\b(phone|iphone|device)\b|\bmake (my )?(phone|iphone) (ring|buzz|sound)\b/;
const LOCATE = /\bwhere('?s| is) my (phone|iphone)\b|\b(find|locate) my (phone|iphone)\b/;
const STOPRING = /\b(stop|silence|quiet)\b.*\b(ring|phone|alarm)\b/;
const OPEN = /^(open|go to|goto|take me to|navigate to|show me|bring me to|launch|jump to)\b\s*(.*)$/;
const HELP = /^(help|\?|what can you do|commands|menu)\b/;

function actionsFor(entries: GuideEntry[]): GuideAction[] {
  const seen = new Set<string>();
  const out: GuideAction[] = [];
  for (const e of entries) {
    if (!e.action) continue;
    const k = JSON.stringify(e.action);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(e.action);
  }
  return out;
}

function describe(e: GuideEntry): string {
  const steps = e.steps?.length ? `\nSteps: ${e.steps.map((s, i) => `${i + 1}) ${s}`).join("  ")}` : "";
  return `${e.title} — ${e.what}\nWhere: ${e.where}${steps}`;
}

export function askGuide(input: string, ctx: { staff?: boolean } = {}): GuideReply {
  const text = normalizeAsk(input.trim().slice(0, 300));
  const q = text.toLowerCase();
  const staff = !!ctx.staff;

  if (!q) return { kind: "chat", text: "Ask me where something is, or tell me what to do.", hits: [], choices: starter(staff), actions: [] };
  if (GREET.test(q)) return { kind: "ask", text: "Hi! What are you after?", hits: [], choices: AREAS.slice(0, 6), actions: [] };
  if (THANKS.test(q) && q.length < 20) return { kind: "chat", text: "Anytime. Want to find anything else?", hits: [], choices: starter(staff), actions: [] };
  if (HELP.test(q)) {
    return {
      kind: "chat",
      text: "I know every part of Nexus. Ask “where is…”, say “open music”, “ring my phone”, or tell me a goal and I'll ask what I need.",
      hits: [],
      choices: starter(staff),
      actions: [],
    };
  }

  // area picked from a chip
  const area = [...AREAS, "Project" as GuideArea].find((a) => a.toLowerCase() === q);
  if (area && (area !== "Project" || staff)) {
    const list = inArea(area, staff);
    return {
      kind: "ask",
      text: `${area}: which one?`,
      hits: list,
      choices: list.map((e) => e.title),
      actions: [],
    };
  }

  if (STOPRING.test(q)) {
    return {
      kind: "do",
      text: "Stopping the ring on your phone.",
      hits: GUIDE.filter((e) => e.id === "phonelink"),
      actions: [{ kind: "ring", command: "find_stop", label: "Stop the ring" }],
    };
  }

  if (LOCATE.test(q)) {
    return {
      kind: "answer",
      text: "Locator has the last coordinates this phone shared. Phone Link can also ring it. On the phone itself, Apps → Phone check plays the ring and lists which modules are installed.",
      hits: GUIDE.filter((e) => e.id === "locator" || e.id === "phonelink"),
      actions: [
        { kind: "route", to: "/locator", label: "Open Locator" },
        { kind: "ring", label: "Ring my phone" },
      ],
    };
  }

  // do: ring the phone
  if (RING.test(q)) {
    return {
      kind: "do",
      text: "Ringing the phone that was seen most recently. Keep the Nexus app open on it. If Phone Link is off there, nothing will play.",
      hits: GUIDE.filter((e) => e.id === "phonelink"),
      actions: [{ kind: "ring", label: "Ring my phone" }],
    };
  }

  // do: open / go to
  const om = q.match(OPEN);
  if (om && om[2]) {
    const hits = search(om[2], { staff, limit: 3 });
    const top = hits[0];
    if (top && top.entry.action && (!hits[1] || top.score >= hits[1].score * 1.5)) {
      return {
        kind: "do",
        text: `Opening ${top.entry.title}.`,
        hits: [top.entry],
        actions: [top.entry.action],
      };
    }
  }

  const hits = search(text, { staff, limit: 4 });
  const top = hits[0];

  // nothing recognised → ask
  if (!top || top.score < 3) {
    return {
      kind: "ask",
      text: "I'm not sure what you mean yet. Which area is it in?",
      hits: [],
      choices: AREAS.slice(0, 7),
      actions: [],
    };
  }

  // two close matches in different areas → ask which
  const second = hits[1];
  if (second && second.score >= top.score * 0.8 && second.entry.area !== top.entry.area) {
    return {
      kind: "ask",
      text: `Did you mean ${top.entry.title} or ${second.entry.title}?`,
      hits: [top.entry, second.entry],
      choices: [top.entry.title, second.entry.title],
      actions: actionsFor([top.entry, second.entry]),
    };
  }

  // clear answer; offer the neighbours
  const near = hits.filter((h) => h.score >= top.score * 0.5).map((h) => h.entry).slice(0, 3);
  return {
    kind: "answer",
    text: describe(top.entry),
    hits: near,
    choices: near.slice(1).map((e) => e.title),
    actions: actionsFor(near.slice(0, 2)),
  };
}

/** Fold accents so Hungarian, German, and French phrases match the same intents. */
export function foldAsk(input: string) {
  return input
    .toLowerCase()
    .replace(/[áàäâ]/g, "a")
    .replace(/[éèëê]/g, "e")
    .replace(/[íìïî]/g, "i")
    .replace(/[óöőòô]/g, "o")
    .replace(/[úüűùû]/g, "u")
    .replace(/ß/g, "ss")
    .replace(/ñ/g, "n")
    .replace(/ç/g, "c");
}

function askTopic(rest: string) {
  const s = foldAsk(rest);
  if (/zene|music|musik|musiq|musica/.test(s)) return "music";
  if (/terkep|map|karte|carte/.test(s)) return "map";
  if (/jatek|game|spiel|jeu/.test(s)) return "games";
  if (/cseveg|chat/.test(s)) return "chat";
  if (/beallit|setting|einstell/.test(s)) return "settings";
  if (/snap|kamera|camera/.test(s)) return "snap";
  if (/kedvenc|pet/.test(s)) return "pet";
  if (/idojar|weather|wetter|meteo/.test(s)) return "weather";
  if (/projekt|project/.test(s)) return "project";
  return rest.trim();
}

/** Turn a short phrase in another language into the English line the guide already understands. */
export function normalizeAsk(input: string) {
  const raw = input.trim();
  const q = foldAsk(raw);
  if (/^(szia|hello|hallo|szervusz|hali|jo napot|bonjour|hola|ciao|czesc|ahoj|merhaba|salam|namaste|konnichiwa|annyeong|hei|hej|ola|privet)\b/.test(q)) return "hi";
  if (/^(koszi|koszonom|thanks|merci|gracias|danke|grazie|spasibo)\b/.test(q)) return "thanks";
  if (/^(segitseg|segits|mit tudsz|help|aide|ayuda|hilfe)\b/.test(q)) return "help";
  if (/(csorg|csenges|ring|klingel)/.test(q) && /(telefon|phone|handy)/.test(q) && /(allitsd|stop|csend|aus)/.test(q)) return "stop the ring";
  if (/(csorg|csenges|ring|klingel)/.test(q) && /(telefon|phone|handy)/.test(q)) return "ring my phone";
  if (/(hol van|keresd|where is|ou est|wo ist)/.test(q) && /(telefon|phone|handy)/.test(q)) return "where is my phone";
  const open = q.match(/^(?:open|nyisd meg|nyisd ki|nyissad meg|ouvre|abre|offne|apri|otkroy)\s+(?:a |az |the |le |la |el |die |der |das )?(.+)$/);
  if (open?.[1]) return `open ${askTopic(open[1])}`;
  return raw;
}

export function starter(staff = false): string[] {
  const s = ["Where is my phone?", "Open Music", "Add AirPods", "How do I share a file?", "EQ presets", "Check a file for viruses"];
  return staff ? [...s, "Project map"] : s;
}
