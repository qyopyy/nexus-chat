"use client";

import { useEffect, useState } from "react";
import LanguagePicker from "@/components/LanguagePicker";
import {
  Activity,
  AppWindow,
  Camera,
  Clipboard,
  Calculator,
  Music2,
  NotebookPen,
  ChartPie,
  Disc3,
  Ruler,
  ArrowLeft,
  AudioLines,
  Barcode,
  Binary,
  Braces,
  CaseSensitive,
  SpellCheck,
  CheckSquare,
  FileDigit,
  FilePen,
  Fingerprint,
  ImageUpscale,
  KeyRound,
  Globe,
  Heart,
  HardDrive,
  Mail,
  Link2,
  MapPin,
  Phone,
  Megaphone,
  Piano,
  Pipette,
  QrCode,
  ShieldAlert,
  Timer,
  TimerReset,
  CalendarClock,
  Bookmark,
  MessagesSquare,
  ShieldCheck,
  History,
  TrendingUp,
  UserPlus,
  Sparkles,
  Gift,
  PartyPopper,
  Target,
  Sticker,
  Download,
  Users,
  FileText,
  Waves,
  Film,
  Gauge,
  Radio,
  PenLine,
  CalendarDays,
  Clock,
  ListMusic,
  Package,
  Volume2,
  Trophy,
  GraduationCap,
  Cloud,
  Bus,
  Bike,
  Bot,
  Wand2,
  type LucideIcon,
} from "lucide-react";
import { useApp } from "@/store/app";
import { studioGo } from "@/store/studio";
import { cn } from "@/lib/utils";
import { APPS_DOCK_KEY, parseDock, toggleDock } from "@/lib/nightly25Menu";
import ImageStudio from "./ImageStudio";
import SnapCamera from "@/components/snap/SnapCamera";
import NexusMap from "@/components/nexusmap/NexusMap";
import BudapestGo from "@/components/nexusmap/BudapestGo";
import { NexusPet } from "@/components/pet/NexusPet";
import KretaApp from "@/components/kreta/KretaApp";
import PdfEditor from "./PdfEditor";
import MusicCheck from "./MusicCheck";
import QrMaker from "./QrMaker";
import ColorStudio from "./ColorStudio";
import TextLab from "./TextLab";
import WriteApp from "./WriteApp";
import Checksum from "./Checksum";
import Metronome from "./Metronome";
import BpmTap from "./BpmTap";
import JsonLab from "./JsonLab";
import TokenGen from "./TokenGen";
import PassApp from "./PassApp";
import DriveApp from "./DriveApp";
import MailApp from "./MailApp";
import VideoConvert from "./VideoConvert";
import ClipApp from "./ClipApp";
import Base64Lab from "./Base64Lab";
import UpcGenerator from "./UpcGenerator";
import PitchSheet from "./PitchSheet";
import MetadataPack from "./MetadataPack";
import ReleaseChecklist from "./ReleaseChecklist";
import PromoStudio from "./PromoStudio";
import VoiceChangerApp from "./VoiceChangerApp";
import FlStudioLab from "./FlStudioLab";
import { FocusTimer, KeyScale, QuickNotes, RoyaltySplits, TipSplit, UnitConverter } from "./MoreApps";
import { LyricLab, ReleasePlanner, ToneGenerator, Tuner, WorldClock } from "./MoreApps2";
import { PRO_TOOLS, proToolById, type ProToolId } from "./pro/registry";
import SpotifyTakedown from "@/components/music/SpotifyTakedown";
import BumpHub from "@/components/bump/BumpHub";
import BrowserHub from "@/components/browser/BrowserHub";
import LinkBioHub, { openLinkBio } from "@/components/linkbio/LinkBioHub";
import MuseBooth from "@/components/muse/MuseBooth";
import NexusMath from "./NexusMath";
import NexusWeather from "@/components/weather/NexusWeather";
import PermitPatrol from "./PermitPatrol";
import SynthRider from "@/components/apps/SynthRider";
import Subvita from "@/components/apps/Subvita";
import IpaDownloads from "@/components/apps/IpaDownloads";
import TestFlightInvites from "@/components/apps/TestFlightInvites";
import { openBump } from "@/lib/bump";
import { openBrowser } from "@/lib/browser";
import PhoneCheck from "@/components/apps/PhoneCheck";
import LinkShortener from "./LinkShortener";
import MediaGalleryApp from "./MediaGalleryApp";
import { FocusSoundsApp, IntervalTimerApp, SoundMeterApp, StopwatchApp } from "./AppsWave2";
import ChristmasGifts from "./ChristmasGifts";
import { BeatLeaseApp, CaptionPackApp, EarTrainerApp, FanLinkApp, WaveformPosterApp } from "./CreatorApps";
import { SamplePackBuilder, SplitSheetPro } from "./CreatorSlate";
import { BeatTagPlacer, PresaveBuilder, SetlistFlow } from "./CreatorSlate2";
import { BpmKeyDetector, CollabBriefBoard, CoverSafeZone, LoudnessChecker, MetadataSheet } from "./CreatorSlate3";
import { NewYearPartyRoom, PhotoWall, SecretSantaRoom, StickerPackMaker, VisionBoard } from "./SeasonalSlate2";
import { ChannelQaPanel, MessageBookmarks, RankedPolls, ScheduledMessages, VoiceBookmarks } from "./ChatSlate";
import { CohortChart, DriveSyncStatus, ReportSlaDashboard, StorageForecast, VersionAdoptionPanel } from "./AdminSlate";
import CommunityBoard from "./CommunityBoard";
import DownloadsPanel from "./DownloadsPanel";
import AppFrame from "./AppFrame";
import { FireworksApp, GiftRoomApp, PhotoFrameApp, ResolutionsApp, WrappedApp } from "./SeasonalApps";
import { ThankYouCards } from "./SeasonalSlate";
import { KaraokeApp, WatchPartyApp } from "./PartyApps";
import { OnboardingApp, RemindersApp } from "./LifeApps";
import TeamsApp from "./TeamsApp";
import NexusAiApp from "./NexusAiApp";
import CreationsApp from "./CreationsApp";
import ChristmasStudio from "./ChristmasStudio";
import { openDistributionHub } from "@/components/distribution/DistributionPanelHub";
import { useDistributionPanelEnabled } from "@/lib/distributionPanel";

type ToolId =
  | "snap"
  | "muse"
  | "nexusai"
  | "creations"
  | "math"
  | "weather"
  | "map"
  | "bgo"
  | "pet"
  | "kreta"
  | "call"
  | "bump"
  | "browser"
  | "linkbio"
  | "shorten"
  | "teams"
  | "gifts"
  | "xmasstudio"
  | "image"
  | "pdf"
  | "music"
  | "spotify-td"
  | "upc"
  | "pitch"
  | "metadata"
  | "release"
  | "promo"
  | "voicefx"
  | "flstudio"
  | "qr"
  | "color"
  | "text"
  | "write"
  | "checksum"
  | "metronome"
  | "bpm"
  | "json"
  | "token"
  | "pass"
  | "drive"
  | "mail"
  | "convert"
  | "clip"
  | "base64"
  | "focus"
  | "units"
  | "tip"
  | "keyscale"
  | "splits"
  | "notes"
  | "tuner"
  | "tone"
  | "lyrics"
  | "planner"
  | "worldclock"
  | "phonecheck"
  | "media"
  | "stopwatch"
  | "soundmeter"
  | "focussounds"
  | "intervals"
  | "rider"
  | "permitpatrol"
  | "subvita"
  | "lease"
  | "splitsheet"
  | "samplepack"
  | "presave"
  | "setlistflow"
  | "beattag"
  | "captionpack"
  | "fanlink"
  | "waveform"
  | "eartrain"
  | "giftroom"
  | "thanks"
  | "photoframe"
  | "fireworks"
  | "wrapped"
  | "resolutions"
  | "karaoke"
  | "watchparty"
  | "reminders"
  | "onboarding"
  | "bpmkey"
  | "loudness"
  | "safezone"
  | "metasheet"
  | "collabbrief"
  | "photowall"
  | "secretsanta"
  | "nyparty"
  | "visionboard"
  | "stickerpack"
  | "schedmsg"
  | "msgbookmarks"
  | "voicebookmarks"
  | "rankedpolls"
  | "channelqa"
  | "drivesync"
  | "reportsla"
  | "adoption"
  | "cohorts"
  | "storageforecast"
  | "community"
  | "downloads"
  | ProToolId;

const TOOLS: {
  id: ToolId;
  name: string;
  tag: string;
  desc: string;
  bg: string;
  emoji: string;
  /** Optional branded app icon (Nexus-style masters in /public) */
  iconSrc?: string;
  Icon: LucideIcon;
}[] = [
  {
    id: "rider",
    name: "Synth Rider",
    tag: "Hold · flip · synthwave",
    desc: "A neon bike on a glowing wire. Hold to accelerate, flip in the air, skip synthwave tracks, and Premium can play Spotify likes, playlists, and search.",
    bg: "linear-gradient(135deg,#ff2bd6,#14001f 55%,#7cff6b)",
    emoji: "🏍️",
    Icon: Bike,
  },
  {
    id: "permitpatrol", name: "Permit Patrol", tag: "Tactical comedy RPG",
    desc: "Fight city hall one square at a time in three turn-based cases.",
    bg: "linear-gradient(135deg,#526946,#19353a)", emoji: "🧾", Icon: Clipboard,
  },
  {
    id: "subvita",
    name: "Subvita",
    tag: "SubVito · watch together · TV remote",
    desc: "Open a SubVito episode, download its video, or invite friends to watch in sync. Pair a phone with Apple TV to control playback.",
    bg: "linear-gradient(135deg,#7CFF3A,#071433 60%,#ff3df2)",
    emoji: "▶️",
    Icon: Film,
  },
  {
    id: "media",
    name: "Media Gallery",
    tag: "Photos · videos · files · links",
    desc: "Every photo, video, file and link shared across your chats in one gallery — tap anything to jump to the message.",
    bg: "linear-gradient(135deg,#38bdf8,#1e3a5f)",
    emoji: "🖼️",
    Icon: ImageUpscale,
  },
  {
    id: "phonecheck",
    name: "Phone check",
    tag: "Ring · haptics · location · modules",
    desc: "Play the find-ring on this phone and see which native modules — haptics, notifications, location — this app actually has.",
    bg: "linear-gradient(135deg,#7ee0c6,#0b3d32)",
    emoji: "🔔",
    Icon: Phone,
  },
  {
    id: "stopwatch",
    name: "Stopwatch & laps",
    tag: "Timing · laps · splits",
    desc: "A precise stopwatch with laps and fastest/slowest splits — for takes, drills and soundcheck turnarounds.",
    bg: "linear-gradient(135deg,#57f287,#0b3d24)",
    emoji: "⏱️",
    Icon: Timer,
  },
  {
    id: "soundmeter",
    name: "Sound meter",
    tag: "Room loudness · dB estimate",
    desc: "Measure how loud the room is with your phone mic — compare rehearsal spaces and check levels before a session.",
    bg: "linear-gradient(135deg,#f59e0b,#451a03)",
    emoji: "🔊",
    Icon: Gauge,
  },
  {
    id: "focussounds",
    name: "Focus sounds",
    tag: "Rain · rumble · tones mixer",
    desc: "Mix generated rain, rumble, wind and hum tones to mask a noisy room while you write or mix. Made on-device.",
    bg: "linear-gradient(135deg,#38bdf8,#1e3a5f)",
    emoji: "🌧️",
    Icon: Waves,
  },
  {
    id: "intervals",
    name: "Interval timer",
    tag: "Work / rest rounds · beeps",
    desc: "Warm-up, work and rest rounds with phase beeps — workouts, studio drills and vocal exercises.",
    bg: "linear-gradient(135deg,#fb7185,#4c0519)",
    emoji: "🔁",
    Icon: TimerReset,
  },
  {
    id: "nexusai",
    name: "Nexus AI",
    tag: "On-device assistant · guide brain · quick commands",
    desc: "Chat with Nexus AI: it answers from the built-in guide knowledge, opens features for you, starts the focus timer, creates polls and searches your messages. Runs on your device — no external AI is connected.",
    bg: "linear-gradient(135deg,#5865f2,#23265d 55%,#0b0e1a)",
    emoji: "🤖",
    Icon: Bot,
  },
  {
    id: "creations",
    name: "Community Creations",
    tag: "Themes · sound packs · quizzes · polls · stickers",
    desc: "Build your own little add-ons from safe templates, use them instantly, and share them into chats for anyone to import. Regular accounts make 3 a day; founders & moderators are exempt and get the Official badge.",
    bg: "linear-gradient(135deg,#a259ff,#3b1470 55%,#12041f)",
    emoji: "🧩",
    Icon: Wand2,
  },
  {
    id: "snap",
    name: "Nexus Snap",
    tag: "Camera · Drive vault · instant link",
    desc: "Built-in camera. Every photo is saved to your Nexus Drive vault and gets a nexusproject.cc link instantly. Also a separate iPhone app.",
    bg: "linear-gradient(135deg,#ff3b4e,#7a0a1c 55%,#0a0204)",
    emoji: "📸",
    Icon: Camera,
  },
  {
    id: "muse",
    name: "Nexus Booth",
    tag: "15s clips · your sound · effects · duets",
    desc: "A vertical booth for 15-second clips. Countdown, your own sound, a start point in that sound, effects, caption styles, an optional voice, duets, hearts, and a save. Clips stay on this device.",
    bg: "linear-gradient(135deg,#fb7185,#7c3aed 55%,#111827)",
    emoji: "🎬",
    Icon: Film,
  },
  {
    id: "math",
    name: "Nexus Math",
    tag: "Equations · worksheet photos",
    desc: "Solve a math question step by step or fill the blanks on a worksheet photo.",
    bg: "linear-gradient(135deg,#237569,#142f4a)",
    emoji: "∑",
    Icon: Calculator,
  },
  {
    id: "weather",
    name: "Nexus Weather",
    tag: "Now · next hours · seven days",
    desc: "Search a city or use this device. Current conditions, the next hours, and seven days from Open-Meteo. Also a separate iPhone app.",
    bg: "linear-gradient(135deg,#38bdf8,#1e3a8a 60%,#0f172a)",
    emoji: "🌤️",
    Icon: Cloud,
  },
  {
    id: "map",
    name: "Nexus Map",
    tag: "OpenStreetMap · directions · share a pin",
    desc: "Search places, see what's nearby, get walking, bike and driving directions, save places and share a pin. Built on OpenStreetMap.",
    bg: "linear-gradient(135deg,#22c55e,#0ea5e9 55%,#1e3a8a)",
    emoji: "🗺️",
    Icon: MapPin,
  },
  {
    id: "bgo",
    name: "Budapest GO",
    tag: "Trip plan · stops · MÁV live",
    desc: "Plan a ride, save a stop, and see which MÁV trains are late. Times come from the national timetable. Delays come from the live MÁV feed.",
    bg: "linear-gradient(135deg,#c4b5fd,#5b4b8a 55%,#10141c)",
    emoji: "🚌",
    Icon: Bus,
  },
  {
    id: "pet",
    name: "Nexus Pet",
    tag: "Scan your cat or dog · quests · AR",
    desc: "Photograph your cat or dog and get a cartoon version of it. Name it, feed it, play, level up with daily quests, dress it up and see it in AR. It also sits at your house on Nexus Map.",
    bg: "linear-gradient(135deg,#f472b6,#fb923c 55%,#6d28d9)",
    emoji: "🐾",
    Icon: Heart,
  },
  {
    id: "kreta",
    name: "Nexus KRÉTA",
    tag: "Marks · timetable · homework · themes",
    desc: "Sign in with your e-KRÉTA account inside Nexus and see marks, timetable, homework, tests and absences in a black and red app. Averages per subject, a what-do-I-need calculator and custom themes. Also available as its own iPhone and Android app. Unofficial.",
    bg: "linear-gradient(135deg,#e5202f,#050506 65%,#7f1d1d)",
    emoji: "🎓",
    Icon: GraduationCap,
  },
  {
    id: "call",
    name: "Nexus Call",
    tag: "Call Nexus users · real phone numbers",
    desc: "A separate phone-style calling app: keypad, people, recents and a map. Real phone numbers need the owner's Twilio set-up.",
    bg: "linear-gradient(135deg,#34d399,#059669 55%,#022c22)",
    emoji: "📞",
    Icon: Phone,
  },
  {
    id: "bump",
    name: "Wump",
    tag: "OSM map · invites · privacy",
    desc: "Real OpenStreetMap pins, Live sharing, family/friend invite links — also a separate Wump IPA.",
    bg: "linear-gradient(135deg,#ff4d6d,#7c3aed 50%,#2563eb)",
    emoji: "📍",
    iconSrc: "/wump-icon.png",
    Icon: MapPin,
  },
  {
    id: "browser",
    name: "Browser",
    tag: "Google search · fetch pages · IPA",
    desc: "Private browser with live search, Brave-style shields, NextDNS / custom DoH, and IPA/APK shells.",
    bg: "linear-gradient(135deg,#60a5fa,#7c3aed 55%,#0b1220)",
    emoji: "🌐",
    iconSrc: "/browser-icon.png",
    Icon: Globe,
  },
  {
    id: "linkbio",
    name: "Nexus Link",
    tag: "Link in bio · 999 themes · glow",
    desc: "Side-project link-in-bio with login, Juice 999 themes, animated backgrounds, glowing names, and its own admin.",
    bg: "linear-gradient(135deg,#a855f7,#4c1d95 50%,#0a0214)",
    emoji: "🔗",
    Icon: Link2,
  },
  {
    id: "teams",
    name: "Teams",
    tag: "Your crew · 4-digit code · invite DMs",
    desc: "Create a Nexus Team with its own 4-digit vanity code and link (nexusproject.cc/team/CODE). Owners and admins invite friends by DM with a Join card, pin announcements, manage roles — and the team badge shows on your profile.",
    bg: "linear-gradient(135deg,#faa61a,#b45309 55%,#1c1005)",
    emoji: "🏆",
    Icon: Trophy,
  },
  {
    id: "gifts",
    name: "Christmas Gifts",
    tag: "Daily December gifts · Premium days · unique tokens",
    desc: "Open one Advent door every day of December: Premium days (up to a week) and a one-of-a-kind emoji token with a rarity tier and serial ID, kept in your inventory.",
    bg: "linear-gradient(135deg,#e63946,#7a0c18 55%,#0b2417)",
    emoji: "🎁",
    Icon: Gift,
  },
  {
    id: "xmasstudio",
    name: "Christmas Studio",
    tag: "Secret Santa · cards · advent finale · wishlist",
    desc: "Draw Secret Santa names (nobody draws themselves), make a downloadable Christmas card, open the final Advent doors Dec 22–25, and keep a shareable gift wishlist.",
    bg: "linear-gradient(135deg,#16a34a,#14532d 55%,#7a0c18)",
    emoji: "🎄",
    Icon: Gift,
  },
  {
    id: "shorten",
    name: "Link shortener",
    tag: "nexusproject.cc/s/… · click counts",
    desc: "Paste a long link and get a short nexusproject.cc/s/ link. Copy it in one tap, keep your history, see click counts, delete links anytime.",
    bg: "linear-gradient(135deg,#38bdf8,#1d4ed8 55%,#0b1220)",
    emoji: "✂️",
    Icon: Link2,
  },
  {
    id: "image",
    name: "Image studio",
    tag: "Resize · crop · filters · upscale",
    desc: "Resize, crop, apply filters, and upscale images locally — then download PNG, JPEG, or WebP.",
    bg: "linear-gradient(135deg,#00a8fc,#0b2a5c)",
    emoji: "🖼️",
    Icon: ImageUpscale,
  },
  {
    id: "pdf",
    name: "PDF editor & sign",
    tag: "Sign · text · pages · stamps",
    desc: "Sign PDFs with a drawn, typed or uploaded signature, add text and dates, rotate and reorder pages.",
    bg: "linear-gradient(135deg,#faa61a,#5c2b0b)",
    emoji: "📄",
    Icon: FilePen,
  },
  {
    id: "music",
    name: "Music ID check",
    tag: "Shield 360 · ACRCloud",
    desc: "Check a track against your Nexus fingerprints and ACRCloud Content ID.",
    bg: "linear-gradient(135deg,#5c0b4a,#1b0b5c)",
    emoji: "🧬",
    Icon: Fingerprint,
  },
  {
    id: "spotify-td",
    name: "Spotify takedown",
    tag: "Instant copyright notice",
    desc: "Paste a Spotify track link — resolve metadata and send a notice to Spotify.",
    bg: "linear-gradient(135deg,#1DB954,#0b3d24)",
    emoji: "⚡",
    Icon: ShieldAlert,
  },
  {
    id: "upc",
    name: "UPC / EAN generator",
    tag: "Barcodes for releases",
    desc: "Generate GS1 UPC-A or EAN-13 codes with check digits and downloadable barcode PNG.",
    bg: "linear-gradient(135deg,#1DB954,#064e3b)",
    emoji: "▦",
    Icon: Barcode,
  },
  {
    id: "pitch",
    name: "Pitch one-sheet",
    tag: "Playlists · blogs · DSP",
    desc: "Write a short release pitch and export a one-sheet for curators.",
    bg: "linear-gradient(135deg,#a855f7,#4c1d95)",
    emoji: "✎",
    Icon: FilePen,
  },
  {
    id: "metadata",
    name: "Metadata pack",
    tag: "CSV · JSON · ISRCs",
    desc: "Build album tracklists with ISRC/UPC fields — export DistroKid-style CSV or JSON.",
    bg: "linear-gradient(135deg,#38bdf8,#0c4a6e)",
    emoji: "{}",
    Icon: Braces,
  },
  {
    id: "release",
    name: "Release checklist",
    tag: "Ship-ready for artists",
    desc: "Tick masters, codes, artwork, splits, and pitch before you deliver to stores.",
    bg: "linear-gradient(135deg,#f59e0b,#7c2d12)",
    emoji: "☑",
    Icon: CheckSquare,
  },
  {
    id: "promo",
    name: "Promo studio",
    tag: "IG · Reels · TikTok",
    desc: "30-day Story / Reel / TikTok scripts with shot lists — copy captions and film every day.",
    bg: "linear-gradient(135deg,#ff2bd6,#7c3aed)",
    emoji: "📣",
    Icon: Megaphone,
  },
  {
    id: "voicefx",
    name: "Voice changer",
    tag: "Call FX · AI model zip",
    desc: "Chipmunk, deep, robot, radio — plus attach a nexus-voice.json AI model zip for custom call FX.",
    bg: "linear-gradient(135deg,#a855f7,#4c1d95)",
    emoji: "🎙",
    Icon: AudioLines,
  },
  {
    id: "flstudio",
    name: "FL Studio lab",
    tag: "Shortcuts · scales · MIDI",
    desc: "FL shortcuts, scale helper, 16-step → MIDI export, and mixer routing notes for producers.",
    bg: "linear-gradient(135deg,#ff4b8b,#5b1030)",
    emoji: "🎹",
    Icon: Piano,
  },
  {
    id: "qr",
    name: "QR maker",
    tag: "Links & codes",
    desc: "Turn a URL or short note into a downloadable QR image.",
    bg: "linear-gradient(135deg,#23a559,#0b3d24)",
    emoji: "▣",
    Icon: QrCode,
  },
  {
    id: "color",
    name: "Color studio",
    tag: "HEX · RGB · contrast",
    desc: "Pick brand colors and check contrast against white and black.",
    bg: "linear-gradient(135deg,#faa61a,#5c3b0b)",
    emoji: "🎨",
    Icon: Pipette,
  },
  {
    id: "text",
    name: "Text lab",
    tag: "Count · case · slug",
    desc: "Word counts, casing, slugify, and tidy whitespace for titles and bios.",
    bg: "linear-gradient(135deg,#5865f2,#1b1f5c)",
    emoji: "Aa",
    Icon: CaseSensitive,
  },
  {
    id: "write",
    name: "Nexus Write",
    tag: "Grammar · tone · polish",
    desc: "A professional writing assistant: on-device grammar, spelling and clarity checks with one-tap fixes, tone rewrites and an AI deep review when the server has Nexus AI configured, readability insights, email templates, and a Polish button right in the chat composer.",
    bg: "linear-gradient(135deg,#57f287,#0b3d24)",
    emoji: "✍️",
    Icon: SpellCheck,
  },
  {
    id: "checksum",
    name: "File checksum",
    tag: "SHA-256 / 384 / 512",
    desc: "Hash a local file to verify downloads or release assets.",
    bg: "linear-gradient(135deg,#eb459e,#4a0b3a)",
    emoji: "#",
    Icon: FileDigit,
  },
  {
    id: "metronome",
    name: "Metronome",
    tag: "Practice tempo",
    desc: "Click track with adjustable BPM and time signature.",
    bg: "linear-gradient(135deg,#f23f42,#5c0b12)",
    emoji: "⏱",
    Icon: Timer,
  },
  {
    id: "bpm",
    name: "BPM tap",
    tag: "Estimate tempo",
    desc: "Tap along with a song to read an estimated BPM.",
    bg: "linear-gradient(135deg,#57f287,#0b3d24)",
    emoji: "♩",
    Icon: Activity,
  },
  {
    id: "json",
    name: "JSON lab",
    tag: "Pretty · minify",
    desc: "Format, minify, and validate JSON for APIs and webhooks.",
    bg: "linear-gradient(135deg,#fee75c,#5c4b0b)",
    emoji: "{}",
    Icon: Braces,
  },
  {
    id: "clip",
    name: "Nexus Clip",
    tag: "Clipboard sync · handoff",
    desc: "Copy on one device, paste on another. End-to-end encrypted history, pinned snippets, secrets that vanish after 60 seconds, and a Handoff tray for pages and videos.",
    bg: "linear-gradient(135deg,#0ea5e9,#4c1d95)",
    emoji: "📋",
    Icon: Clipboard,
  },
  {
    id: "convert",
    name: "Video converter",
    tag: "MOV · HEVC → MP4",
    desc: "Convert iPhone MOV and HEVC videos to MP4 on this device. Chat, Drive, Drop, and Cloud do the same before upload.",
    bg: "linear-gradient(135deg,#fb7185,#4c1d95)",
    emoji: "🎬",
    Icon: Film,
  },
  {
    id: "mail",
    name: "Nexus Mail",
    tag: "Letters · drafts · Nexus usernames",
    desc: "Write a letter to any Nexus username. It arrives in their chat. Drafts and a copy of what you sent stay on this device.",
    bg: "linear-gradient(135deg,#818cf8,#312e81)",
    emoji: "✉️",
    Icon: Mail,
  },
  {
    id: "drive",
    name: "Nexus Drive",
    tag: "Cloud drive · stream · share",
    desc: "Your files in the cloud. Resumable uploads for huge files, folder sync, offline copies, built-in video and lossless audio streaming, and share links with passwords and expiry. Also installable as its own app at nexusproject.cc/drive/app, with Drive-only themes in its settings.",
    bg: "linear-gradient(135deg,#38bdf8,#0b3a5c)",
    emoji: "☁️",
    Icon: HardDrive,
  },
  {
    id: "pass",
    name: "Nexus Pass",
    tag: "Passwords · 2FA · notes",
    desc: "End-to-end encrypted passwords, 2FA codes and secure notes. Argon2id + AES-256-GCM, the server never sees them.",
    bg: "linear-gradient(135deg,#23a55a,#0b3d2b)",
    emoji: "🔐",
    Icon: KeyRound,
  },
  {
    id: "token",
    name: "Token gen",
    tag: "Passwords · UUIDs",
    desc: "Generate strong passwords or UUIDs with Web Crypto.",
    bg: "linear-gradient(135deg,#00a8fc,#0b2a5c)",
    emoji: "🔑",
    Icon: KeyRound,
  },
  {
    id: "base64",
    name: "Base64",
    tag: "Encode · decode",
    desc: "Convert UTF-8 text to Base64 and back for tokens and payloads.",
    bg: "linear-gradient(135deg,#4e5058,#1e1f22)",
    emoji: "64",
    Icon: Binary,
  },
  {
    id: "keyscale",
    name: "Key & scale finder",
    tag: "Notes · chords · keyboard",
    desc: "Every scale and the chords in key, with a playable keyboard.",
    bg: "linear-gradient(135deg,#eb459e,#3a0b5c)",
    emoji: "🎹",
    Icon: Music2,
  },
  {
    id: "splits",
    name: "Royalty splits",
    tag: "Streams → payouts",
    desc: "Split estimated streaming money between artists, producers and writers.",
    bg: "linear-gradient(135deg,#ffd400,#5c3b0b)",
    emoji: "💸",
    Icon: ChartPie,
  },
  {
    id: "focus",
    name: "Focus timer",
    tag: "Pomodoro",
    desc: "25-minute focus sessions with short and long breaks.",
    bg: "linear-gradient(135deg,#f23f42,#3d0b1a)",
    emoji: "🍅",
    Icon: Timer,
  },
  {
    id: "units",
    name: "Unit converter",
    tag: "Length · weight · temp · data",
    desc: "Convert between metric, imperial, speed and file sizes.",
    bg: "linear-gradient(135deg,#00a8fc,#0b3d5c)",
    emoji: "📏",
    Icon: Ruler,
  },
  {
    id: "tip",
    name: "Tip & split",
    tag: "Bills with friends",
    desc: "Add a tip and split the bill evenly in seconds.",
    bg: "linear-gradient(135deg,#57f287,#0b4d2a)",
    emoji: "🧾",
    Icon: Calculator,
  },
  {
    id: "notes",
    name: "Quick notes",
    tag: "Saved on this device",
    desc: "Jot down lyrics, ideas and lists — no account needed.",
    bg: "linear-gradient(135deg,#fee75c,#5c4b0b)",
    emoji: "📝",
    Icon: NotebookPen,
  },
  {
    id: "tuner",
    name: "Instrument tuner",
    tag: "Guitar · bass · vocals",
    desc: "Chromatic tuner that listens through your mic — cents meter and custom A4.",
    bg: "linear-gradient(135deg,#57f287,#0b3d24)",
    emoji: "🎸",
    Icon: Gauge,
  },
  {
    id: "tone",
    name: "Tone generator",
    tag: "20 Hz – 20 kHz",
    desc: "Sine, square, saw and triangle tones for speaker checks, subs and tuning.",
    bg: "linear-gradient(135deg,#eb459e,#4a0b2e)",
    emoji: "〰️",
    Icon: Radio,
  },
  {
    id: "lyrics",
    name: "Lyric lab",
    tag: "Syllables + rhymes",
    desc: "Write verses with a live syllable count per line and instant rhyme finder.",
    bg: "linear-gradient(135deg,#fee75c,#5c3b0b)",
    emoji: "✍️",
    Icon: PenLine,
  },
  {
    id: "planner",
    name: "Release planner",
    tag: "Timeline + calendar",
    desc: "Pick a release date and get a 10-week rollout plan you can add to your calendar.",
    bg: "linear-gradient(135deg,#00a8fc,#0b2a5c)",
    emoji: "🗓️",
    Icon: CalendarDays,
  },
  {
    id: "worldclock",
    name: "World clock",
    tag: "Time zones · meetings",
    desc: "Cities side by side with a slider to find a call time that works for everyone.",
    bg: "linear-gradient(135deg,#5865f2,#0b0b3d)",
    emoji: "🌍",
    Icon: Clock,
  },
  {
    id: "lease",
    name: "Beat lease contracts",
    tag: "Terms in plain language",
    desc: "Pick a tier (Basic, Premium, Unlimited, Exclusive), set price and publishing split, and get a ready-to-sign lease agreement as text.",
    bg: "linear-gradient(135deg,#f5c542,#7a5410)",
    emoji: "📄",
    Icon: FilePen,
  },
  {
    id: "splitsheet",
    name: "Split Sheet Pro",
    tag: "Who owns what — in writing",
    desc: "A full split-sheet document: collaborators, roles, shares that must total 100%, legal names, PRO + IPI, payout previews and print-ready exports.",
    bg: "linear-gradient(135deg,#ffd400,#5c3b0b)",
    emoji: "📝",
    Icon: FilePen,
  },
  {
    id: "samplepack",
    name: "Sample Pack Builder",
    tag: "Tag it · manifest it · sell it",
    desc: "Organise sounds with key + BPM, get clean numbered file names, and export a zip-ready manifest + tracklist for your pack.",
    bg: "linear-gradient(135deg,#00c2ff,#0b3552)",
    emoji: "📦",
    Icon: Package,
  },
  {
    id: "presave",
    name: "Pre-save Page Builder",
    tag: "Countdown + smart links",
    desc: "Build a standalone pre-save landing page for your next release — live countdown, platform links — and download it as one HTML file.",
    bg: "linear-gradient(135deg,#e63946,#4a0b14)",
    emoji: "⏳",
    Icon: CalendarClock,
  },
  {
    id: "setlistflow",
    name: "Setlist Flow",
    tag: "BPM + key transitions scored",
    desc: "Build a set that flows: every transition is scored for Camelot compatibility and tempo jumps, with an energy arc and one-tap sort-by-flow.",
    bg: "linear-gradient(135deg,#ff7a59,#571f0e)",
    emoji: "🎤",
    Icon: ListMusic,
  },
  {
    id: "beattag",
    name: "Beat Tag Placer",
    tag: "Watermark previews",
    desc: "Lay your producer tag over a beat on a schedule — with a dip under the tag — and render the tagged WAV right on your device.",
    bg: "linear-gradient(135deg,#36d39a,#0c3b2a)",
    emoji: "🏷️",
    Icon: Volume2,
  },
  {
    id: "captionpack",
    name: "Caption + hashtag pack",
    tag: "For your next release",
    desc: "Three caption options plus a sized hashtag set for Instagram, TikTok, X or YouTube — tuned to your genre and mood.",
    bg: "linear-gradient(135deg,#eb459e,#4a0b2e)",
    emoji: "📣",
    Icon: Megaphone,
  },
  {
    id: "fanlink",
    name: "Fan-link builder",
    tag: "One link, every platform",
    desc: "Build your nexusproject.cc/l/ page model: paste Spotify, Apple, YouTube and more — links are checked against each service.",
    bg: "linear-gradient(135deg,#00a8fc,#0b2a5c)",
    emoji: "🔗",
    Icon: Link2,
  },
  {
    id: "waveform",
    name: "Waveform poster maker",
    tag: "Your track as art",
    desc: "Drop an audio file, Nexus draws its real waveform into a 1080×1080 poster in five themes. Decoding happens on your device.",
    bg: "linear-gradient(135deg,#7c6cff,#241a5e)",
    emoji: "🌊",
    Icon: AudioLines,
  },
  {
    id: "eartrain",
    name: "Ear training",
    tag: "Intervals drill",
    desc: "Hear two notes, name the interval. Streaks, accuracy and levels — the companion drill to the Instrument tuner.",
    bg: "linear-gradient(135deg,#57f287,#0b3d24)",
    emoji: "👂",
    Icon: GraduationCap,
  },
  {
    id: "giftroom",
    name: "Christmas Eve gift room",
    tag: "The big countdown",
    desc: "A festive room counting down to the Dec 24 18:00 gift-door opening, with your claimed doors and a wish wall.",
    bg: "linear-gradient(135deg,#e63950,#5e0b18)",
    emoji: "🎄",
    Icon: Gift,
  },
  {
    id: "thanks",
    name: "Thank-You Cards",
    tag: "For gifts & kind humans",
    desc: "Turn an advent gift (or any kind moment) into a designed thank-you card — six festive designs, your words, a real PNG to send.",
    bg: "linear-gradient(135deg,#e63946,#450a0a)",
    emoji: "💌",
    Icon: Heart,
  },
  {
    id: "photoframe",
    name: "Holiday photo frames",
    tag: "Lights, snow, gold",
    desc: "Frame a photo with Christmas lights, snowfall, New Year gold or candy cane, add a caption and download the PNG.",
    bg: "linear-gradient(135deg,#3cd6ff,#0b3550)",
    emoji: "🖼️",
    Icon: Camera,
  },
  {
    id: "fireworks",
    name: "New Year fireworks",
    tag: "Countdown + show",
    desc: "Live countdown to midnight Jan 1 with a launch-your-own fireworks show and the New Year theme notes.",
    bg: "linear-gradient(135deg,#f5c542,#6e4d05)",
    emoji: "🎆",
    Icon: Wand2,
  },
  {
    id: "wrapped",
    name: "2026 Nexus Wrapped",
    tag: "Your year in Nexus",
    desc: "Your real year: days on Nexus, messages, top game, gifts opened and your longest streak — as a shareable card.",
    bg: "linear-gradient(135deg,#a259ff,#3d1470)",
    emoji: "🎁",
    Icon: Trophy,
  },
  {
    id: "resolutions",
    name: "Resolutions board",
    tag: "Streaks into 2027",
    desc: "Pin your New Year resolutions and check in daily — progress bars and fire streaks keep you honest.",
    bg: "linear-gradient(135deg,#2fd48c,#0b4d2a)",
    emoji: "✅",
    Icon: CheckSquare,
  },
  {
    id: "karaoke",
    name: "Karaoke room",
    tag: "Sing-along, scored",
    desc: "Paste LRC lyrics, add the song file, and sing: lines light up in time, taps score your timing, duet mode splits A/B.",
    bg: "linear-gradient(135deg,#ff5d8f,#5e0b2a)",
    emoji: "🎤",
    Icon: Music2,
  },
  {
    id: "watchparty",
    name: "Watch-party queue",
    tag: "Watch together",
    desc: "Queue YouTube, Vimeo or video files, vote the order, and watch the top pick in the built-in player with your party.",
    bg: "linear-gradient(135deg,#5865f2,#141a4d)",
    emoji: "🍿",
    Icon: Film,
  },
  {
    id: "reminders",
    name: "Snooze & reminders",
    tag: "Quiet chats, on time",
    desc: "Snooze any chat for an hour, a morning or a week, and manage every message reminder you've set in one place.",
    bg: "linear-gradient(135deg,#8b9cf9,#2a356e)",
    emoji: "🔔",
    Icon: TimerReset,
  },
  {
    id: "onboarding",
    name: "Getting started",
    tag: "New-member checklist",
    desc: "Eight small steps to a fully set-up Nexus — avatar, first friend, first message, a story, a game and more.",
    bg: "linear-gradient(135deg,#38e1ff,#0b4a5e)",
    emoji: "🧭",
    Icon: Clipboard,
  },
  {
    id: "bpmkey",
    name: "BPM + Key Detector",
    tag: "Tempo and key, on-device",
    desc: "Drop in a track: Nexus estimates its BPM (with a tap-tempo correction) and musical key from the audio itself. Estimates, labelled as such.",
    bg: "linear-gradient(135deg,#22d3ee,#134e4a)",
    emoji: "🎚️",
    Icon: AudioLines,
  },
  {
    id: "loudness",
    name: "Loudness Checker",
    tag: "LUFS and true-peak estimate",
    desc: "Measures a track's loudness, RMS and true peak on your device and compares it with Spotify, Apple, YouTube and podcast targets, with the gain change each one wants.",
    bg: "linear-gradient(135deg,#a3e635,#1a2e05)",
    emoji: "🔊",
    Icon: Gauge,
  },
  {
    id: "safezone",
    name: "Cover-Art Safe Zones",
    tag: "Crop previews that protect your art",
    desc: "Preview a cover against Spotify, Instagram and YouTube crops with text-safe zones marked, so nothing important gets cut.",
    bg: "linear-gradient(135deg,#f472b6,#500724)",
    emoji: "🖼️",
    Icon: Camera,
  },
  {
    id: "metasheet",
    name: "Metadata / ISRC Sheet",
    tag: "Distributor-ready track data",
    desc: "Track metadata with validated ISRC and UPC codes, exported as a distributor-ready CSV or a copyable sheet.",
    bg: "linear-gradient(135deg,#facc15,#451a03)",
    emoji: "🏷️",
    Icon: FileDigit,
  },
  {
    id: "collabbrief",
    name: "Collab Brief Board",
    tag: "One brief, every verse in one place",
    desc: "Write a beat brief (BPM, key, vibe, references, deadline) and collect verse offers and notes against it. Kept on this device.",
    bg: "linear-gradient(135deg,#818cf8,#1e1b4b)",
    emoji: "🤝",
    Icon: Users,
  },
  {
    id: "photowall",
    name: "Christmas Photo Wall",
    tag: "Dec 25, framed",
    desc: "A shared-feel photo wall for Christmas Day pictures: frames, captions and a one-tap PNG export of the whole wall. Kept on this device.",
    bg: "linear-gradient(135deg,#ef4444,#450a0a)",
    emoji: "🎄",
    Icon: Camera,
  },
  {
    id: "secretsanta",
    name: "Secret Santa Reveal Room",
    tag: "Draw, codes, timed reveal",
    desc: "Draw Secret Santa assignments on this device (nobody draws themselves), hand out reveal codes, and unlock the reveal at the time you pick.",
    bg: "linear-gradient(135deg,#dc2626,#052e16)",
    emoji: "🎅",
    Icon: Gift,
  },
  {
    id: "nyparty",
    name: "New Year Party Room",
    tag: "Countdown to midnight",
    desc: "A party room with a live countdown to Jan 1, a shared playlist of song titles and a confetti moment at midnight. Local room — the party code is a label, not a sync key.",
    bg: "linear-gradient(135deg,#f59e0b,#1c1005)",
    emoji: "🎆",
    Icon: PartyPopper,
  },
  {
    id: "visionboard",
    name: "2027 Vision Board",
    tag: "Goals as a board, not a streak",
    desc: "Pin 2027 goals as cards with images and target dates, arrange the board, export it as a picture. No streaks, no scores — just the vision.",
    bg: "linear-gradient(135deg,#38bdf8,#082f49)",
    emoji: "🌅",
    Icon: Target,
  },
  {
    id: "stickerpack",
    name: "Winter Sticker Pack Maker",
    tag: "Photos into stickers",
    desc: "Turn photos and drawings into winter-framed sticker PNGs, export the pack, and share the pack's sticker creation into chats.",
    bg: "linear-gradient(135deg,#7dd3fc,#0c2436)",
    emoji: "❄️",
    Icon: Sticker,
  },
  {
    id: "schedmsg",
    name: "Scheduled Messages",
    tag: "Write now, send later",
    desc: "Queue a message for a conversation and send it when it's due — from this panel, through the real send path. Synced to your account when the server table is live, on-device until then.",
    bg: "linear-gradient(135deg,#60a5fa,#172554)",
    emoji: "⏰",
    Icon: CalendarClock,
  },
  {
    id: "msgbookmarks",
    name: "Message Bookmarks",
    tag: "Collections for saved messages",
    desc: "Save messages into named collections from their message links, rename and tidy collections, and export them as text. Kept on this device.",
    bg: "linear-gradient(135deg,#fbbf24,#451a03)",
    emoji: "🔖",
    Icon: Bookmark,
  },
  {
    id: "voicebookmarks",
    name: "Voice Note Bookmarks",
    tag: "Mark the moment",
    desc: "Load a voice note, see its waveform, and drop named bookmarks on the moments that matter — tap one to jump straight back.",
    bg: "linear-gradient(135deg,#34d399,#022c22)",
    emoji: "🎙️",
    Icon: AudioLines,
  },
  {
    id: "rankedpolls",
    name: "Ranked Polls",
    tag: "Rank, don't just pick",
    desc: "Create a poll where everyone ranks the options; the winner is decided by instant runoff, with the round-by-round count shown. Share polls into chats with a code.",
    bg: "linear-gradient(135deg,#c084fc,#3b0764)",
    emoji: "🗳️",
    Icon: ChartPie,
  },
  {
    id: "channelqa",
    name: "Channel Q&A + Slow-mode",
    tag: "Host tools for busy channels",
    desc: "Per-channel slow-mode settings and a Q&A queue (questions, upvotes, answered marks). Slow-mode here is host guidance on this device, not server enforcement.",
    bg: "linear-gradient(135deg,#fb923c,#431407)",
    emoji: "🎤",
    Icon: MessagesSquare,
  },
  {
    id: "drivesync",
    name: "Drive Sync Status",
    tag: "Is realtime actually live?",
    desc: "Shows the live state of Drive realtime sync — subscription status, events seen this visit, and when the last change arrived.",
    bg: "linear-gradient(135deg,#2dd4bf,#042f2e)",
    emoji: "🔄",
    Icon: Activity,
  },
  {
    id: "reportsla",
    name: "Report SLA",
    tag: "Moderation queue health",
    desc: "Staff: open report counts, oldest waiting, and how many were resolved within 24 hours — read from the real reports queue.",
    bg: "linear-gradient(135deg,#f87171,#450a0a)",
    emoji: "🚩",
    Icon: ShieldCheck,
  },
  {
    id: "adoption",
    name: "Version Adoption",
    tag: "Which build is live",
    desc: "The live production build and the release timeline. Per-user version adoption isn't tracked, and this panel says so instead of inventing numbers.",
    bg: "linear-gradient(135deg,#94a3b8,#0f172a)",
    emoji: "📈",
    Icon: History,
  },
  {
    id: "cohorts",
    name: "New-user Cohorts",
    tag: "Signups by week",
    desc: "Staff: weekly signup cohorts from real admin activity data, charted. First-message conversion isn't attributable from the aggregates and shows as unavailable.",
    bg: "linear-gradient(135deg,#4ade80,#052e16)",
    emoji: "👥",
    Icon: UserPlus,
  },
  {
    id: "storageforecast",
    name: "Storage Forecast",
    tag: "Quota, projected",
    desc: "Staff: storage growth projected toward the January 8 quota deadline, from the real storage totals and your own snapshots. Enter the plan quota — it is never guessed.",
    bg: "linear-gradient(135deg,#fbbf24,#27272a)",
    emoji: "🗄️",
    Icon: TrendingUp,
  },
  {
    id: "community",
    name: "Community",
    tag: "Requests & fixes, by everyone",
    desc: "Request features, vote on what others asked for, and propose bug fixes for staff review. Open to every signed-in member — nothing auto-ships; the team reviews everything.",
    bg: "linear-gradient(135deg,#a78bfa,#2e1065)",
    emoji: "💡",
    Icon: Sparkles,
  },
  {
    id: "downloads",
    name: "Downloads",
    tag: "What you saved, on this device",
    desc: "Every file you saved through Nexus on this device, with sizes and totals — and one-tap re-downloads for link-backed files.",
    bg: "linear-gradient(135deg,#38bdf8,#0c1a2e)",
    emoji: "⬇️",
    Icon: Download,
  },
  ...PRO_TOOLS.map((t) => ({ id: t.id as ToolId, name: t.name, tag: t.tag, desc: t.desc, bg: t.bg, emoji: t.emoji, Icon: t.Icon })),
];

export default function AppsHub({ mobile }: { mobile?: boolean }) {
  const account = useApp(s => s.userId);
  const appsTool = useApp((s) => s.appsTool);
  const hub = useApp((s) => s.hub);
  const panelOn = useDistributionPanelEnabled();
  const [tool, setTool] = useState<ToolId | null>((appsTool as ToolId) || null);
  const [query, setQuery] = useState("");
  const [goLine, setGoLine] = useState<{ a: { lat: number; lng: number }; b: { lat: number; lng: number } } | null>(null);

  useEffect(() => {
    // Prefer the dedicated Bump hub (realtime live shell) over the nested Apps tool
    if (hub === "bump") return;
    if (appsTool && TOOLS.some((t) => t.id === appsTool)) setTool(appsTool as ToolId);
  }, [hub, appsTool]);

  function backToGrid() {
    setTool(null);
    useApp.setState({ appsTool: null, hub: "apps" });
  }

  // Apps Dock (v1.87.0): pin up to 6 favourite tools to a dock above the grid.
  const [dock, setDock] = useState<string[]>([]);
  useEffect(() => {
    try {
      setDock(parseDock(localStorage.getItem(APPS_DOCK_KEY), TOOLS.map((t) => t.id)));
    } catch {
      /* private mode */
    }
  }, []);
  const togglePin = (id: string) => {
    const r = toggleDock(dock, id);
    setDock(r.dock);
    try {
      localStorage.setItem(APPS_DOCK_KEY, JSON.stringify(r.dock));
    } catch {
      /* private mode */
    }
  };
  const openToolItem = (item: (typeof TOOLS)[number]) => {
    if (item.id === "browser") {
      openBrowser();
      setTool("browser");
      return;
    }
    if (item.id === "linkbio") {
      openLinkBio();
      setTool("linkbio");
      return;
    }
    setTool(item.id);
    useApp.setState({ appsTool: item.id, hub: "apps" });
  };

  if (tool === "bump") {
    // Nested open from the Apps grid — Wump takes the full screen (v1.65.0).
    return (
      <div className="fixed inset-0 z-40 bg-[#07060f]">
        <BumpHub mobile={mobile} immersive onBack={backToGrid} />
      </div>
    );
  }
  if (tool === "browser") {
    return (
      <div className="flex h-full min-h-0 flex-col bg-[#0b1220]">
        <BrowserHub mobile={mobile} onBack={backToGrid} />
      </div>
    );
  }
  if (tool === "map") {
    return (
      <div className="relative h-full min-h-0 flex-1">
        <NexusMap onBack={backToGrid} goLine={goLine} />
      </div>
    );
  }
  if (tool === "bgo") {
    return (
      <BudapestGoApp
        onBack={backToGrid}
        onOpenMap={(line) => {
          setGoLine(line);
          setTool("map");
          useApp.setState({ appsTool: "map", hub: "apps" });
        }}
      />
    );
  }
  if (tool === "pet") {
    return (
      <div className="relative h-full min-h-0 flex-1">
        <NexusPet onBack={backToGrid} />
      </div>
    );
  }
  if (tool === "kreta") {
    return (
      <div className="relative h-full min-h-0 flex-1">
        <KretaApp onBack={backToGrid} />
      </div>
    );
  }
  if (tool === "call") {
    return (
      <div className="flex h-full min-h-0 flex-col items-center justify-center gap-4 bg-[#04120d] p-6 text-center">
        <div className="grid size-20 place-items-center rounded-3xl text-4xl" style={{ background: "linear-gradient(135deg,#34d399,#059669 55%,#022c22)" }}>📞</div>
        <h2 className="text-xl font-extrabold">Nexus Call</h2>
        <p className="max-w-sm text-sm text-sub">Call anyone on Nexus with voice or video, keep recents, and dial real phone numbers when the owner has switched that on.</p>
        <a href="/call/app" className="rounded-full bg-accent px-6 py-3 font-bold text-white">Open Nexus Call</a>
        <button onClick={backToGrid} className="text-sm text-sub hover:text-txt">Back</button>
      </div>
    );
  }
  if (tool === "permitpatrol") return <PermitPatrol onBack={backToGrid} />;
  if (tool === "subvita") {
    return (
      <div className="relative h-full min-h-0 flex-1">
        <Subvita onBack={backToGrid} />
      </div>
    );
  }
  if (tool === "rider") {
    return (
      <div className="relative h-full min-h-0 flex-1">
        <SynthRider onBack={backToGrid} />
      </div>
    );
  }
  if (tool === "nexusai") return <NexusAiApp onBack={backToGrid} onOpenTool={(t) => { setTool(t as ToolId); useApp.setState({ appsTool: t }); }} />;
  if (tool === "creations") return <CreationsApp onBack={backToGrid} />;
  if (tool === "math") return <NexusMath key={account} onBack={backToGrid} />;
  if (tool === "weather") {
    return (
      <div className="relative h-full min-h-0 flex-1">
        <NexusWeather onBack={backToGrid} />
      </div>
    );
  }
  if (tool === "muse") {
    return (
      <div className="relative h-full min-h-0 flex-1">
        <MuseBooth onBack={backToGrid} />
      </div>
    );
  }
  if (tool === "snap") {
    return (
      <div className="flex h-full min-h-0 flex-col items-center justify-center gap-4 bg-[#07060f] p-6 text-center">
        <div className="grid size-20 place-items-center rounded-3xl text-4xl" style={{ background: "linear-gradient(135deg,#ff3b4e,#7a0a1c 55%,#0a0204)" }}>📸</div>
        <h2 className="text-xl font-extrabold">Nexus Snap</h2>
        <p className="max-w-sm text-sm text-sub">Take a photo. It goes straight into your Nexus Drive vault (folder “Snap”) and you get a nexusproject.cc link right away.</p>
        <SnapLauncher />
        <button onClick={backToGrid} className="text-sm text-sub hover:text-txt">Back</button>
        <a href="/snap" className="text-xs text-sub underline">Open Snap full screen on the web</a>
      </div>
    );
  }
  if (tool === "linkbio") {
    return (
      <div className="flex h-full min-h-0 flex-col bg-[#07060f]">
        <LinkBioHub mobile={mobile} onBack={backToGrid} />
      </div>
    );
  }
  if (tool === "shorten") return <LinkShortener mobile={mobile} onBack={backToGrid} />;
  if (tool === "teams") return <TeamsApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "gifts") return <ChristmasGifts mobile={mobile} onBack={backToGrid} />;
  if (tool === "lease") return <BeatLeaseApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "splitsheet") return <SplitSheetPro mobile={mobile} onBack={backToGrid} />;
  if (tool === "samplepack") return <SamplePackBuilder mobile={mobile} onBack={backToGrid} />;
  if (tool === "presave") return <PresaveBuilder mobile={mobile} onBack={backToGrid} />;
  if (tool === "setlistflow") return <SetlistFlow mobile={mobile} onBack={backToGrid} />;
  if (tool === "beattag") return <BeatTagPlacer mobile={mobile} onBack={backToGrid} />;
  if (tool === "bpmkey") return <BpmKeyDetector mobile={mobile} onBack={backToGrid} />;
  if (tool === "loudness") return <LoudnessChecker mobile={mobile} onBack={backToGrid} />;
  if (tool === "safezone") return <CoverSafeZone mobile={mobile} onBack={backToGrid} />;
  if (tool === "metasheet") return <MetadataSheet mobile={mobile} onBack={backToGrid} />;
  if (tool === "collabbrief") return <CollabBriefBoard mobile={mobile} onBack={backToGrid} />;
  if (tool === "photowall") return <PhotoWall mobile={mobile} onBack={backToGrid} />;
  if (tool === "secretsanta") return <SecretSantaRoom mobile={mobile} onBack={backToGrid} />;
  if (tool === "nyparty") return <NewYearPartyRoom mobile={mobile} onBack={backToGrid} />;
  if (tool === "visionboard") return <VisionBoard mobile={mobile} onBack={backToGrid} />;
  if (tool === "stickerpack") return <StickerPackMaker mobile={mobile} onBack={backToGrid} />;
  if (tool === "schedmsg") return <ScheduledMessages mobile={mobile} onBack={backToGrid} />;
  if (tool === "msgbookmarks") return <MessageBookmarks mobile={mobile} onBack={backToGrid} />;
  if (tool === "voicebookmarks") return <VoiceBookmarks mobile={mobile} onBack={backToGrid} />;
  if (tool === "rankedpolls") return <RankedPolls mobile={mobile} onBack={backToGrid} />;
  if (tool === "channelqa") return <ChannelQaPanel mobile={mobile} onBack={backToGrid} />;
  if (tool === "drivesync") return <DriveSyncStatus mobile={mobile} onBack={backToGrid} />;
  if (tool === "reportsla") return <ReportSlaDashboard mobile={mobile} onBack={backToGrid} />;
  if (tool === "adoption") return <VersionAdoptionPanel mobile={mobile} onBack={backToGrid} />;
  if (tool === "cohorts") return <CohortChart mobile={mobile} onBack={backToGrid} />;
  if (tool === "storageforecast") return <StorageForecast mobile={mobile} onBack={backToGrid} />;
  if (tool === "community") return (
    <AppFrame title="Community" Icon={Sparkles} iconClass="text-[#a78bfa]" mobile={mobile} onBack={backToGrid} wide>
      <CommunityBoard />
    </AppFrame>
  );
  if (tool === "downloads") return (
    <AppFrame title="Downloads" Icon={Download} iconClass="text-[#38bdf8]" mobile={mobile} onBack={backToGrid}>
      <DownloadsPanel />
    </AppFrame>
  );
  if (tool === "captionpack") return <CaptionPackApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "fanlink") return <FanLinkApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "waveform") return <WaveformPosterApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "eartrain") return <EarTrainerApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "giftroom") return <GiftRoomApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "thanks") return <ThankYouCards mobile={mobile} onBack={backToGrid} />;
  if (tool === "photoframe") return <PhotoFrameApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "fireworks") return <FireworksApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "wrapped") return <WrappedApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "resolutions") return <ResolutionsApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "karaoke") return <KaraokeApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "watchparty") return <WatchPartyApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "reminders") return <RemindersApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "onboarding") return <OnboardingApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "xmasstudio") return <ChristmasStudio mobile={mobile} onBack={backToGrid} />;
  if (tool === "image") return <ImageStudio mobile={mobile} onBack={backToGrid} />;
  if (tool === "pdf") return <PdfEditor mobile={mobile} onBack={backToGrid} />;
  if (tool === "music") return <MusicCheck mobile={mobile} onBack={backToGrid} />;
  if (tool === "spotify-td") {
    return (
      <div className="flex h-full min-h-0 flex-col bg-chat">
        <header className={cn("flex shrink-0 items-center gap-2 border-b border-black/20 px-3", mobile ? "pt-safe-3 pb-2" : "h-12")}>
          <button onClick={backToGrid} className="grid size-9 place-items-center rounded-full hover:bg-hover" aria-label="Back to apps">
            <ArrowLeft className="size-5" />
          </button>
          <ShieldAlert className="size-5 text-[#1DB954]" />
          <span className="min-w-0 flex-1 truncate font-bold">Spotify takedown</span>
          <button onClick={() => studioGo("takedowns")} className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/15">
            Full Studio
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
          <div className="mx-auto max-w-2xl">
            <SpotifyTakedown />
          </div>
        </div>
      </div>
    );
  }
  if (tool === "upc") return <UpcGenerator mobile={mobile} onBack={backToGrid} />;
  if (tool === "pitch") return <PitchSheet mobile={mobile} onBack={backToGrid} />;
  if (tool === "metadata") return <MetadataPack mobile={mobile} onBack={backToGrid} />;
  if (tool === "release") return <ReleaseChecklist mobile={mobile} onBack={backToGrid} />;
  if (tool === "promo") return <PromoStudio mobile={mobile} onBack={backToGrid} />;
  if (tool === "voicefx") return <VoiceChangerApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "flstudio") return <FlStudioLab mobile={mobile} onBack={backToGrid} />;
  if (tool === "qr") return <QrMaker mobile={mobile} onBack={backToGrid} />;
  if (tool === "color") return <ColorStudio mobile={mobile} onBack={backToGrid} />;
  if (tool === "text") return <TextLab mobile={mobile} onBack={backToGrid} />;
  if (tool === "write") return <WriteApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "checksum") return <Checksum mobile={mobile} onBack={backToGrid} />;
  if (tool === "metronome") return <Metronome mobile={mobile} onBack={backToGrid} />;
  if (tool === "bpm") return <BpmTap mobile={mobile} onBack={backToGrid} />;
  if (tool === "json") return <JsonLab mobile={mobile} onBack={backToGrid} />;
  if (tool === "clip") return <ClipApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "drive") return <DriveApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "mail") return <MailApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "convert") return <VideoConvert mobile={mobile} onBack={backToGrid} />;
  if (tool === "pass") return <PassApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "token") return <TokenGen mobile={mobile} onBack={backToGrid} />;
  if (tool === "base64") return <Base64Lab mobile={mobile} onBack={backToGrid} />;
  if (tool === "focus") return <FocusTimer mobile={mobile} onBack={backToGrid} />;
  if (tool === "units") return <UnitConverter mobile={mobile} onBack={backToGrid} />;
  if (tool === "tip") return <TipSplit mobile={mobile} onBack={backToGrid} />;
  if (tool === "keyscale") return <KeyScale mobile={mobile} onBack={backToGrid} />;
  if (tool === "splits") return <RoyaltySplits mobile={mobile} onBack={backToGrid} />;
  if (tool === "notes") return <QuickNotes mobile={mobile} onBack={backToGrid} />;
  if (tool === "tuner") return <Tuner mobile={mobile} onBack={backToGrid} />;
  if (tool === "tone") return <ToneGenerator mobile={mobile} onBack={backToGrid} />;
  if (tool === "lyrics") return <LyricLab mobile={mobile} onBack={backToGrid} />;
  if (tool === "planner") return <ReleasePlanner mobile={mobile} onBack={backToGrid} />;
  if (tool === "worldclock") return <WorldClock mobile={mobile} onBack={backToGrid} />;
  if (tool === "media") return <MediaGalleryApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "phonecheck") return <PhoneCheck mobile={mobile} onBack={backToGrid} />;
  if (tool === "stopwatch") return <StopwatchApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "soundmeter") return <SoundMeterApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "focussounds") return <FocusSoundsApp mobile={mobile} onBack={backToGrid} />;
  if (tool === "intervals") return <IntervalTimerApp mobile={mobile} onBack={backToGrid} />;
  const pro = tool ? proToolById(tool) : undefined;
  if (pro) return <pro.Component mobile={mobile} onBack={backToGrid} />;

  return (
    <div className="flex h-full min-h-0 flex-col bg-chat">
      <header className={cn("flex shrink-0 items-center gap-2 border-b border-black/20 px-3", mobile ? "pt-safe-3 pb-2" : "h-12")}>
        {mobile && (
          <button onClick={() => useApp.setState({ mobileTab: "me", appsTool: null })} className="grid size-9 place-items-center rounded-full hover:bg-hover" aria-label="Back">
            <ArrowLeft className="size-5" />
          </button>
        )}
        <AppWindow className="size-5 text-[#00a8fc]" />
        <span className={cn("font-bold", mobile ? "text-2xl tracking-tight" : "text-base")}>Apps</span>
        <div className="ml-auto w-40"><LanguagePicker compact /></div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl space-y-6 p-3 sm:p-5">
          <button
            type="button"
            onClick={() => openBump()}
            className="group relative w-full overflow-hidden rounded-3xl text-left ring-1 ring-[#22c55a]/40 transition hover:-translate-y-0.5"
            style={{ background: "linear-gradient(135deg,#166534 0%,#0b3d24 45%,#14532d 100%)" }}
          >
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_20%_0%,rgba(34,197,94,.35),transparent_55%)]" />
            <div className="relative flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/wump-icon.png"
                alt=""
                className="size-16 shrink-0 rounded-2xl object-cover ring-1 ring-white/15 sm:size-20"
                width={80}
                height={80}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <MapPin className="size-4 text-[#86efac]" />
                  <span className="text-[11px] font-bold tracking-[0.14em] text-[#86efac] uppercase">Live · realtime</span>
                </div>
                <div className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Wump</div>
                <p className="mt-1 max-w-xl text-sm text-white/75">
                  Real OpenStreetMap · Live friend pins · invite links. Built into Nexus here, plus a separate Wump iOS app with the same account.
                </p>
              </div>
              <span className="inline-flex shrink-0 items-center justify-center rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#14532d] shadow-sm group-hover:bg-[#dcfce7]">
                Open in Nexus
              </span>
            </div>
          </button>

          {panelOn && (
            <button
              type="button"
              onClick={() => openDistributionHub()}
              className="group relative w-full overflow-hidden rounded-3xl text-left ring-1 ring-[#e4a15a]/40 transition hover:-translate-y-0.5"
              style={{ background: "linear-gradient(135deg,#3c2a1a 0%,#1a120c 55%,#100e0c 100%)" }}
            >
              <div className="relative flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
                <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-[#e4a15a] text-[#100e0c] sm:size-20">
                  <Disc3 className="size-8" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-bold tracking-[0.14em] text-[#e4a15a] uppercase">Distribution</div>
                  <div className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Panel</div>
                  <p className="mt-1 max-w-xl text-sm text-white/75">
                    Releases, splits, and your panel account. Opens in a new tab on the web, and in the in-app browser on iPhone.
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center justify-center rounded-full bg-[#e4a15a] px-5 py-2.5 text-sm font-bold text-[#100e0c]">
                  Open
                </span>
              </div>
            </button>
          )}

          <a href="/originals" className="group relative block w-full overflow-hidden rounded-3xl text-left ring-1 ring-white/15 transition hover:-translate-y-0.5" style={{ background: "linear-gradient(135deg,#1a120c 0%,#3b0764 45%,#7f1d1d 100%)" }}>
            <div className="relative flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
              <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-white text-2xl sm:size-20">♪</span>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-bold tracking-[0.14em] text-white/70 uppercase">YouTube · SoundCloud · Spotify</div>
                <div className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Originals</div>
                <p className="mt-1 max-w-xl text-sm text-white/75">Upload an audio file with a cover photo to your YouTube or SoundCloud account, or search and play with a Spotify Premium login. Metadata includes the copyright line.</p>
              </div>
              <span className="inline-flex shrink-0 items-center justify-center rounded-full bg-white px-5 py-2.5 text-sm font-bold text-black">Open</span>
            </div>
          </a>

          <TestFlightInvites />

          <IpaDownloads />

          <p className="text-sm text-sub">Creator &amp; artist utilities — UPC, pitch sheets, metadata packs, and more. File tools stay on-device; Music ID and Spotify takedown use server keys when connected.</p>
          <div className="flex flex-wrap items-center gap-2" aria-label="Your apps dock">
            <span className="text-xs font-bold tracking-wide text-sub uppercase">Your dock</span>
            {dock.length === 0 && <span className="text-xs text-sub">Pin up to 6 favourites with the 📌 on any tile — they will live here.</span>}
            {dock.map((id) => {
              const item = TOOLS.find((t) => t.id === id);
              if (!item) return null;
              return (
                <button key={id} type="button" onClick={() => openToolItem(item)} className="flex items-center gap-2 rounded-full bg-side py-1.5 pr-3 pl-2 text-sm font-semibold ring-1 ring-line transition hover:bg-hover">
                  <span className="grid size-6 place-items-center rounded-full text-sm" style={{ background: item.bg }}>{item.emoji}</span>
                  {item.name}
                </button>
              );
            })}
          </div>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${TOOLS.length - 1} tools — try “invoice”, “chords”, “password”…`}
            aria-label="Search tools"
            className="w-full rounded-xl bg-side px-4 py-3 text-base outline-none focus:ring-2 focus:ring-accent/60"
          />
          <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3">
            {TOOLS.filter((item) => item.id !== "bump")
              .filter((item) => !query.trim() || `${item.name} ${item.tag} ${item.desc}`.toLowerCase().includes(query.trim().toLowerCase()))
              .map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === "browser") {
                    openBrowser();
                    setTool("browser");
                    return;
                  }
                  if (item.id === "linkbio") {
                    openLinkBio();
                    setTool("linkbio");
                    return;
                  }
                  setTool(item.id);
                  useApp.setState({ appsTool: item.id, hub: "apps" });
                }}
                className="group overflow-hidden rounded-2xl bg-side text-left transition hover:-translate-y-0.5 active:scale-[.97]"
              >
                <div className="relative grid h-24 place-items-center overflow-hidden text-4xl sm:h-36 sm:text-6xl" style={{ background: item.bg }}>
                  {item.iconSrc ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.iconSrc}
                      alt=""
                      className="size-16 rounded-[22px] object-cover sm:size-24 sm:rounded-[28px] shadow-lg shadow-black/40 ring-1 ring-white/20 transition group-hover:scale-105"
                      width={96}
                      height={96}
                    />
                  ) : (
                    <span className="transition group-hover:scale-110">{item.emoji}</span>
                  )}
                  <item.Icon className="absolute top-3 left-3 size-5 text-white" />
                  <span
                    role="button"
                    tabIndex={0}
                    aria-label={dock.includes(item.id) ? `Unpin ${item.name} from your dock` : `Pin ${item.name} to your dock`}
                    title={dock.includes(item.id) ? "Unpin from your dock" : "Pin to your dock"}
                    onClick={(e) => {
                      e.stopPropagation();
                      togglePin(item.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        e.stopPropagation();
                        togglePin(item.id);
                      }
                    }}
                    className={`absolute top-2.5 right-2.5 grid size-8 place-items-center rounded-full text-sm ${dock.includes(item.id) ? "bg-white text-black" : "bg-black/45 text-white opacity-70 hover:opacity-100"}`}
                  >
                    📌
                  </span>
                </div>
                <div className="p-3 sm:p-4">
                  <div className="truncate text-[15px] font-bold sm:text-lg">{item.name}</div>
                  <div className="truncate text-xs font-semibold text-sub">{item.tag}</div>
                  <p className="mt-1 hidden text-sm text-sub sm:block">{item.desc}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function BudapestGoApp({ onBack, onOpenMap }: { onBack: () => void; onOpenMap: (line: { a: { lat: number; lng: number }; b: { lat: number; lng: number } } | null) => void }) {
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(null);
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => setHere({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => undefined,
      { enableHighAccuracy: false, maximumAge: 30_000, timeout: 8_000 },
    );
  }, []);
  return (
    <div className="relative h-full min-h-0 flex-1">
      <BudapestGo
        here={here}
        onClose={onBack}
        onShowMap={(a, b) => onOpenMap({ a, b })}
        onOpenTransit={() => onOpenMap(null)}
        onOpenSettings={() => onOpenMap(null)}
      />
    </div>
  );
}

function SnapLauncher() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} className="rounded-full bg-accent px-6 py-3 font-bold text-white">Open camera</button>
      {open && <SnapCamera onClose={() => setOpen(false)} />}
    </>
  );
}
