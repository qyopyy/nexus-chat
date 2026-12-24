/** what Nexus does — shown on the homepage and /features */
export type Feature = { emoji: string; title: string; blurb: string; points: string[]; color: string };

export const FEATURES: Feature[] = [
  {
    emoji: "🎄",
    title: "Winter Christmas",
    blurb: "Nexus dressed for the season — on by default, yours to switch off.",
    points: ["Christmas theme with falling snow & twinkling lights", "Countdown to Dec 25 — tap for a snow burst", "Sleigh-bell sound FX on by default + welcome boss voice", "Female/Male/Robot voice types & UI sound packs", "GIF & MP4 (15s) profile backgrounds", "Back to Default any time — synced realtime across devices", "Christmas avatar decorations & animated usernames", "Use your V-Avatar as your profile picture", "Christmas Gifts Advent calendar: daily Premium days + unique rarity tokens with serial IDs (Apps)", "Admins can send unlimited Christmas presents — Premium days & tokens, audit-logged", "Pentagon Black-Red + Obsidian Black-Blue glow themes, 9 username animations & gradient name fills"],
    color: "#e63946",
  },
  {
    emoji: "💬",
    title: "Chat that feels alive",
    blurb: "DMs, groups and servers with everything you'd expect — and a lot you wouldn't.",
    points: ["Voice messages, polls, stickers & GIFs", "Nexus Teams: crews with a 4-digit vanity code, invite DMs & profile badges (Apps)", "Add friends by any of their usernames — main or extra names", "Link shortener: nexusproject.cc/s/ links with click counts (Apps)", "Message effects, reactions and replies", "Scheduled messages and disappearing timers", "Chat desk: cool-off, bill split, quiet hours, spoilers", "Global search with Links/Files filters & People results", "@mention autocomplete, emoji favorites, first-unread jump", "Keyboard shortcuts hub (press ?) and daily activity streaks", "Copy a link to any message — opens the chat right at it", "Chat wallpaper presets: six scenes shared with the whole chat", "Gentle updates: new versions never refresh mid-call — a pill waits until you tap Refresh"],
    color: "#5865f2",
  },
  {
    emoji: "📞",
    title: "HD calls & screen share",
    blurb: "Crystal voice up to 510 kbps, video calls and screen share up to 4K.",
    points: ["Watch YouTube, Instagram & NexusGram together", "Play multiplayer games right from a call", "Per-person volume up to 400%", "Soundboard, reactions and noise suppression"],
    color: "#36d39a",
  },
  {
    emoji: "📸",
    title: "NexusGram",
    blurb: "Posts, Shorts and stories from your friends — built right into your chats.",
    points: ["Photo & video posts", "Vertical Shorts feed", "Share to any chat in one tap", "Link bio with live follower counts"],
    color: "#ff2bd6",
  },
  {
    emoji: "🎵",
    title: "Music & creator tools",
    blurb: "Release, protect and promote your music without leaving Nexus.",
    points: ["Distribution with ISRC & UPC", "Smart links and release countdowns", "Takedown Shield monitoring", "Artist profiles with Spotify & more", "Acetate: 10-band EQ with Grammy Award Master preset & AirPods Pro profile", "Acetate folders & projects, WAV masters up to 100 MB"],
    color: "#ff9f1c",
  },
  {
    emoji: "🗄️",
    title: "Nexus Drive",
    blurb: "A private, Proton-style drive for masters, stems and everything else.",
    points: ["Resumable uploads that survive drops & reloads", "Share links with password, expiry & download caps", "Email a copy — attachment, or a 7-day link for big files", "Your own background on share pages", "Thumbnails, GIF & video previews, offline copies"],
    color: "#38bdf8",
  },
  {
    emoji: "🎮",
    title: "Games",
    blurb: "Jump into a match with friends — no downloads.",
    points: ["Global Strike & Classic Strike shooters", "Neon Streets open-city driving", "Reversi, Word Vault, Stack Tower & Flow Connect", "Sudoku, Checkers, Nexus Defense & Bubble Pop", "Word Grid (daily word), Pixel Logic, Color Flood & Type Rush", "Daily Challenge card with a play streak", "Search, star favorites & recently played"],
    color: "#00c2ff",
  },
  {
    emoji: "🛡️",
    title: "Servers & safety",
    blurb: "Run a community with the tools big platforms use.",
    points: ["AutoMod, slowmode and roles", "Server Settings: basics, music, join & invite permissions", "Onboarding, auto-roles and level rewards", "Reports reviewed by the Nexus team", "Two-factor sign-in and passkeys"],
    color: "#eb459e",
  },
  {
    emoji: "📍",
    title: "Wump live map",
    blurb: "See where friends are — only when they choose to share.",
    points: ["Friends, family or everyone nearby", "One-finger map — pan and pinch like a normal map", "Bus & rail checks, recent routes and favourite stops", "Phone Link rings an open phone", "Apps → Phone check lists haptics and location", "Map desk: sayable grid, leave-by, fair meeting point"],
    color: "#8b5cff",
  },
  {
    emoji: "⚡",
    title: "Nexus Lighting",
    blurb: "Premium plans that make everything sharper.",
    points: ["Original-quality photos & videos", "HD & Studio voice messages", "1080p60 camera, 8,000-character messages", "Animated profiles. Chat files are 1 GB for everyone"],
    color: "#ffd400",
  },
  {
    emoji: "⚡",
    title: "Power Desk",
    blurb: "Plan the release, the show and the week without leaving Nexus.",
    points: ["Kanban, meetings, events, packing & flashcards", "Setlists, tap tempo, Camelot keys & rollout planner", "Budget, habits, focus timer & gig invoices", "Password lab, text toolkit, world clock & contrast studio", "Countdowns, song structure planner & practice journal", "Debt payoff planner (avalanche vs snowball) & decision maker", "Split calculator with settle-up, freelance rate calculator & subscription tracker", "Apps: stopwatch, sound meter, focus sounds & interval timer", "Accessibility pack: underlined links, strong focus ring, solid panels"],
    color: "#ffd400",
  },
  {
    emoji: "🧰",
    title: "Nightly 20 — December 25",
    blurb: "Twenty upgrades in one Christmas-night drop (1.87.0).",
    points: ["Games: Nexus Sokoban, Slide Puzzle, Code Breaker & Tower of Hanoi", "Chat tools: Drafts Manager, Pin History & Quick Phrases", "Chat search by calendar date, with an exact-day on: filter", "Banner gradient editor, avatar frame shapes & profile share card", "Music: Polyrhythm Explorer, Lyric Sheet Transposer & Vinyl Side Planner", "Apps Dock with pinned favourites, Readable Font pack & settings backup"],
    color: "#7dd3fc",
  },
  {
    emoji: "\u2726",
    title: "Nexus Project",
    blurb: "Account tools for quiet hours, bookmarks, status, replies, labels, and mutes.",
    points: ["A desk of pages for the 1.19.0 update", "Rows stored on the account, not only this device", "A status other signed-in people can read", "A daily health check on Vercel"],
    color: "#5eead4",
  },
];

export const NAV = [
  { href: "/", label: "Home" },
  { href: "/features", label: "Features" },
  { href: "/project", label: "Project" },
  { href: "/distro", label: "Distribution" },
  { href: "/download", label: "Download" },
  { href: "/about", label: "About us" },
  { href: "/contact", label: "Contact" },
];

/** artists on the Nexus / Audia roster — shown on About us and the homepage */
export const ARTISTS: { name: string; colors: [string, string] }[] = [
  { name: "qyopy", colors: ["#5865f2", "#8b5cff"] },
  { name: "MA Beats", colors: ["#ff2bd6", "#ff7a59"] },
  { name: "ciaffa", colors: ["#00c2ff", "#36d39a"] },
  { name: "void", colors: ["#2b2d31", "#8b5cff"] },
  { name: "kicsiden", colors: ["#ffd400", "#ff9f1c"] },
  { name: "twxn", colors: ["#eb459e", "#5865f2"] },
];
