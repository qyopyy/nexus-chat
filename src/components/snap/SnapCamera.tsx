"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, ChartColumn, ChevronLeft, Download, Film, FlaskConical, Grid3x3, Images, Info, Layers, LayoutGrid, Lightbulb, Link2, MessageSquarePlus, Mic, MicOff, Moon, Pencil, PersonStanding, QrCode, Radar, Radio, RefreshCw, RotateCcw, Save, Search, Send, Settings as SettingsIcon, Share2, Shirt, SlidersHorizontal, Sparkles, Timer, Trash2, Type, UserPlus, Video, VolumeX, Wand2, X, Zap, ZapOff } from "lucide-react";
import { NexusPet } from "@/components/pet/NexusPet";
import { toast, useApp, conversationTitle, openModal } from "@/store/app";
import { sendMessage } from "@/lib/data";
import { vaultUrl, type VaultFile, type VaultShare } from "@/lib/protect";
import { ensureLiveTested, estimateBytes, liveMode, startLiveSnap, type LiveSnap } from "@/lib/snapLive";
import { TusUnsupported } from "@/lib/tusLive";
import SnapUploadCard from "./SnapUploadCard";
import { enqueueSnap, isOnline, onSnapUploaded, retrySnap, sendSnapNow, snapQueueInfo, startSnapQueue, subscribeSnapQueue } from "@/lib/snapQueue";
import {
  SNAP_EXPIRY,
  SNAP_FOLDER,
  SNAP_QUALITY,
  SNAP_RATIOS,
  baseMime,
  cameraErrorMessage,
  cropRect,
  expiryKey,
  fitBox,
  fitWithin,
  formatDuration,
  needsCanvasPipeline,
  nextTimer,
  parseExpiry,
  parseTimer,
  pickVideoMime,
  qualityByKey,
  ratioByKey,
  snapFileName,
  snapShareText,
  type Facing,
} from "@/lib/snap";
import { CAPTION_MAX, SNAP_STICKERS, cleanCaption, stampText } from "@/lib/snapFx";
import { ALL_EFFECTS, ALL_OVERLAYS, BASE_EFFECT_KEYS, applyEffectAll, decorateAll, effectByKeyAll, hasDecoAll, overlayKeyAll, stickerKeyAll, usesPack, type DecoAll } from "@/lib/snapKit";
import {
  CAPTION_POSITIONS,
  CAPTION_STYLES,
  FRAME_COLORS,
  PACK_FRAMES,
  STICKER_CORNERS,
  STICKER_PACKS,
  STICKER_SIZES,
  availableLooks,
  captionPosKey,
  captionStyleKey,
  effectiveCaption,
  frameAllowed,
  frameColorKey,
  lookAllowed,
  packFlags,
  parseRecents,
  pushRecent,
  stickerCornerKey,
  stickerSizeKey,
  surprise,
} from "@/lib/snapPack";
import { CUSTOM_SCENE, normalizeSceneKey, fileToSceneImage, sceneImageFromUrl, type SceneImage } from "@/lib/snapAvatar";
import { DEFAULT_AVATAR, normalizeAvatar, type VAvatar } from "@/lib/vavatar";
import { cn } from "@/lib/utils";
import SnapAvatarEditor from "./SnapAvatarEditor";
import SnapAvatarStage, { type AvatarHandle } from "./SnapAvatarStage";
import SnapAsk from "./SnapAsk";
import SnapCameraPresets from "./SnapCameraPresets";
import SnapGallery from "./SnapGallery";
import SongSheet, { SongPill } from "./SnapSong";
import SnapShareSheet from "./SnapShareSheet";
import { roundPosition, sendText, snapNote, type GridStyle, type SnapPrefs } from "@/lib/snapPrefs";
import { getPrefs, setLastGeo, setPrefs, usePrefs } from "@/lib/snapPrefsStore";
import { SnapZoom } from "./SnapZoom";
import { drawEnhanced, ENHANCE_FROM_ZOOM } from "@/lib/snapEnhance";
import { drawStamp } from "@/lib/snapStamp";
import { useLiveMap } from "@/lib/liveConfig";
import { snapLimits, withSnapLimits } from "@/lib/liveConfigCore";
import { DIGITAL_ZOOM, clampZoom, digitalCrop, easeZoom, wheelFactor } from "@/lib/snapZoom";
import { isIOSDevice, streamIsDead } from "@/lib/snapDevice";
import { constraintLadder, effectiveQualityKey, isCompactHeight, isLevel, pinchDistance, pinchZoom, rollFromGravity, tapToVideoPoint, upgradeTo, type DeviceInfo } from "@/lib/snapDevice";
import { shutterClick, timerBeep } from "@/lib/snapAudio";
import { deleteSnaps, latestSnap } from "@/lib/snapBin";
import { type SongMix, type SnapSong, mixSong } from "@/lib/snapSongAudio";
import { snapThumb, thumbFromFile } from "@/lib/snapThumbs";
import SnapSettings from "./SnapSettings";
import SnapLive from "./SnapLive";
import SnapProfile from "./SnapProfile";
import SnapPeople from "./SnapPeople";
import { CameraNudge, StreakChip } from "./SnapSocial";
import { AutoTip, TipsSheet } from "./SnapTips";
import { tipForMode } from "@/lib/snapSocial";
import { recordSnap, startReminders } from "@/lib/snapSocialNet";
import SnapFace from "./SnapFace";
import { dropTo } from "@/lib/snapDropNet";
import { statusLabel } from "@/lib/snapDrop";
import { snapAsFile, snapLink, type SnapUser } from "@/lib/snapShare";
import SnapDrop from "./SnapDrop";
import SnapVoice from "./SnapVoice";
import { Act, PanelBox, Sheet, copyText } from "./SnapUi";
import { SnapLabBody } from "./SnapTrio";
import { bumpFriendStreak, bumpSendCount, levelSmoothed, levelState, loadFriendStreaks, loadSendCounts, loadSnapTrioPrefs, saveFriendStreaks, saveSendCounts, saveSnapTrioPrefs, type SnapTrioPrefs } from "@/lib/snapTrio";
import { loadRecentCaptions, quickCaptions, rememberCaption } from "@/lib/liveExtras";
import {
  BOOTH_COUNT_SEC,
  BOOTH_SHOTS,
  BURST_GAP_MS,
  MAX_PLACED_STICKERS,
  PLACED_STICKER_EMOJI,
  applyBeauty,
  applyNightBoost,
  applyPortraitBlur,
  captureDetails,
  clampPlaced,
  exposureHint,
  histogramBins,
  isShutterWord,
  meanLuminance,
  nextBurst,
  parseBurst,
  placedStickerPx,
  qrAction,
  stripLayout,
  type CaptureMeta,
  type PlacedSticker,
} from "@/lib/snapPro";
import SnapEdit from "./SnapEdit";

type Mode = "photo" | "video";
type Shot = { file: File; url: string; video: boolean; durationMs: number | null; /** recorded straight to the cloud: there is no local file, the preview streams from Nexus Drive */ live?: boolean };
type FocusCaps = { focusModes: string[]; exposureModes: string[]; exposure: { min: number; max: number; step: number } | null };

function locate(mode: SnapPrefs["geoTag"]): Promise<{ lat: number; lng: number } | null> {
  if (mode === "off" || typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((res) =>
    navigator.geolocation.getCurrentPosition(
      (p) => res(roundPosition(p.coords.latitude, p.coords.longitude, mode)),
      () => res(null),
      { timeout: 4000, maximumAge: 120000, enableHighAccuracy: mode === "precise" },
    ),
  );
}

function downloadFile(file: File) {
  // iOS: share sheet so the photo can go to Photos; desktop: download.
  void import("@/lib/saveFile").then((m) => m.saveBlob(file, file.name)).catch(() => {});
}

function readDevice(): DeviceInfo {
  const n = (typeof navigator !== "undefined" ? navigator : {}) as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } };
  return {
    screenW: typeof screen !== "undefined" ? screen.width : 390,
    screenH: typeof screen !== "undefined" ? screen.height : 844,
    dpr: typeof window !== "undefined" ? window.devicePixelRatio || 1 : 2,
    memoryGb: n.deviceMemory,
    cores: n.hardwareConcurrency,
    saveData: n.connection?.saveData,
    effectiveType: n.connection?.effectiveType,
  };
}
/** `link` is "" while the snap is in Drive but has no share link yet (it is made when it is first asked for). */
type Saved = { vault: VaultFile; share: VaultShare | null; link: string };

const store = {
  get(k: string): string | null {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* private mode */
    }
  },
};

/**
 * Nexus Snap: built-in camera for photos and videos (front and back), effects, quality and ratio.
 * Every capture is saved to the Nexus Drive vault (folder "Snap") with a nexusproject.cc/s/<token> link,
 * and can be sent to any Nexus user by username or email. Used full-screen in the chat app, the Apps hub and the Snap IPA.
 */
export default function SnapCamera({
  onClose,
  chatId,
  onAttach,
}: {
  onClose?: () => void;
  /** open conversation: shows "Send in this chat" */
  chatId?: string | null;
  /** composer hook: puts the photo or video in the message box */
  onAttach?: (file: File) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const rafRef = useRef(0);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cdRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const avatarRef = useRef<AvatarHandle>(null);
  const micRef = useRef<(() => void) | null>(null);

  const ownPrefs = usePrefs();
  const liveMap = useLiveMap(); // owner limits from the server, follow in real time
  const limits = snapLimits(liveMap);
  const prefs = useMemo(() => withSnapLimits(ownPrefs, liveMap), [ownPrefs, liveMap]);
  const prefsRef = useRef<SnapPrefs>(prefs);
  prefsRef.current = prefs;
  const [mode, setMode] = useState<Mode>(() => getPrefs().startMode);
  const [facing, setFacing] = useState<Facing>(() => getPrefs().startFacing);
  const flipFacing = () => setFacing((current) => {
    const next = current === "user" ? "environment" : "user";
    setPrefs({ startFacing: next });
    return next;
  });
  const [isIos, setIsIos] = useState(false);
  const nativeRef = useRef<HTMLInputElement>(null);
  const [dev] = useState<DeviceInfo>(readDevice);
  const [compact, setCompact] = useState(() => typeof window !== "undefined" && isCompactHeight(window.innerHeight));
  const [settings, setSettings] = useState(false);
  const [liveOpen, setLiveOpen] = useState(false);
  const [petOpen, setPetOpen] = useState(false);
  const [petPhoto, setPetPhoto] = useState<File | null>(null);
  const [recentCaps, setRecentCaps] = useState<string[]>([]);
  useEffect(() => setRecentCaps(loadRecentCaptions()), []);
  const [profileOpen, setProfileOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [tipsOpen, setTipsOpen] = useState(false);
  useEffect(() => startReminders(), []);
  const [target, setTarget] = useState<SnapUser | null>(null);
  const [sendingTo, setSendingTo] = useState(false);
  const myProfile = useApp((st) => (st.userId ? st.profiles[st.userId] : undefined));
  const [ring, setRing] = useState<{ x: number; y: number; locked: boolean; k: number } | null>(null);
  const [focusCaps, setFocusCaps] = useState<FocusCaps>({ focusModes: [], exposureModes: [], exposure: null });
  const [ev, setEv] = useState(0);
  const [showEv, setShowEv] = useState(false);
  const [roll, setRoll] = useState<number | null>(null);
  const [delArmed, setDelArmed] = useState(false);
  const saveSeq = useRef(0);
  const geoRef = useRef<{ lat: number; lng: number } | null>(null);
  const ringTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const evTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [quality, setQuality] = useState(() => qualityByKey(store.get("snap.quality")).key);
  const [ratio, setRatio] = useState(() => ratioByKey(store.get("snap.ratio")).key);
  const [effectRaw, setEffect] = useState(() => effectByKeyAll(store.get("snap.effect")).key);
  const [expiry, setExpiry] = useState<number | null>(() => parseExpiry(store.get("snap.expiry")));
  const [panel, setPanel] = useState<null | "effects" | "settings" | "caption" | "presets" | "pro" | "lab">(null);
  // Trio (1.84.0): Snap Lab prefs — hands-free video, level guide, custom timer.
  const [trioPrefs, setTrioPrefsState] = useState<SnapTrioPrefs>(() => loadSnapTrioPrefs());
  const setTrioPrefs = (p: SnapTrioPrefs) => { saveSnapTrioPrefs(p); setTrioPrefsState(p); };
  const [tilt, setTilt] = useState(0);
  useEffect(() => {
    if (!trioPrefs.level) return;
    let last = 0;
    const h = (e: DeviceOrientationEvent) => {
      if (e.gamma == null) return;
      last = levelSmoothed(last, e.gamma);
      const r = Math.round(last * 2) / 2;
      setTilt((prev) => (prev === r ? prev : r));
    };
    window.addEventListener("deviceorientation", h);
    return () => window.removeEventListener("deviceorientation", h);
  }, [trioPrefs.level]);
  const [timer, setTimer] = useState(() => parseTimer(store.get("snap.timer")));
  const [countdown, setCountdown] = useState<number | null>(null);
  const [grid, setGrid] = useState(() => store.get("snap.grid") === "1");
  const [flashOn, setFlashOn] = useState(() => store.get("snap.flash") === "1");
  const [torchOk, setTorchOk] = useState(false);
  const [screenLight, setScreenLight] = useState(false);
  const [zoomCaps, setZoomCaps] = useState<{ min: number; max: number; step: number; digital?: boolean } | null>(null);
  const [zoom, setZoom] = useState(1);
  const capsRef = useRef<{ min: number; max: number; step: number; digital?: boolean } | null>(null);
  const zoomNow = useRef(1);
  const zoomTarget = useRef(1);
  const zoomLoop = useRef<number | null>(null);
  const zoomShown = useRef({ v: 1, t: 0 });
  const zoomLock = useRef(false);
  const hwZoom = useRef<{ busy: boolean; pending: number | null }>({ busy: false, pending: null });
  const zoomBoxRef = useRef<HTMLDivElement>(null);
  const [mirror, setMirror] = useState(() => store.get("snap.mirror") === "1");
  const [overlayRaw, setOverlay] = useState(() => overlayKeyAll(store.get("snap.overlay")));
  const [caption, setCaption] = useState("");
  const [stickerRaw, setSticker] = useState("");
  // Snap Pack choices (remembered on this device; the server can switch whole groups off)
  const [frameColor, setFrameColor] = useState(() => frameColorKey(store.get("snap.fcolor")));
  const [capStyleRaw, setCapStyle] = useState(() => captionStyleKey(store.get("snap.capstyle")));
  const [capPosRaw, setCapPos] = useState(() => captionPosKey(store.get("snap.cappos")));
  const [stickerSizeRaw, setStickerSize] = useState(() => stickerSizeKey(store.get("snap.ssize")));
  const [stickerCornerRaw, setStickerCorner] = useState(() => stickerCornerKey(store.get("snap.scorner")));
  const [packTab, setPackTab] = useState<string>("classic");
  const [recents, setRecents] = useState<string[]>(() => parseRecents(store.get("snap.recents")));
  const [avatarOn, setAvatarOn] = useState(false);
  const [avatarReady, setAvatarReady] = useState(false);
  const [scene, setScene] = useState(() => normalizeSceneKey(store.get("snap.scene")));
  const [bg, setBg] = useState<SceneImage | null>(null);
  const [avOverride, setAvOverride] = useState<VAvatar | null>(null);
  const [editor, setEditor] = useState(false);
  const profileAv = useApp((st) => (st.userId ? st.profiles[st.userId]?.vavatar : null));
  const myAv = useMemo(() => (profileAv ? normalizeAvatar(profileAv) : DEFAULT_AVATAR), [profileAv]);
  const avCfg = avOverride ?? myAv;
  const [err, setErr] = useState<string | null>(null);
  const [noMic, setNoMic] = useState(false);
  const [ready, setReady] = useState(false);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [recMs, setRecMs] = useState<number | null>(null);
  const [shot, setShot] = useState<Shot | null>(null);
  const shotRef = useRef<Shot | null>(null);
  shotRef.current = shot;
  // a caption that went into a photo is worth offering again
  useEffect(() => {
    if (shot && caption) setRecentCaps(rememberCaption(caption));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shot]);
  const [phase, setPhase] = useState<"idle" | "saving" | "queued" | "done" | "failed">("idle");
  const [progress, setProgress] = useState(0);
  const [failMsg, setFailMsg] = useState("");
  const shotIdRef = useRef("");
  const liveRef = useRef<LiveSnap | null>(null);
  const [liveOn, setLiveOn] = useState(false);
  const camIdRef = useRef<string | null>(null);
  const [camTick, setCamTick] = useState(0);
  const [cams, setCams] = useState<{ id: string; label: string }[]>([]);
  const [qInfo, setQInfo] = useState(() => snapQueueInfo());
  const [saved, setSaved] = useState<Saved | null>(null);
  const account = useApp(s => s.userId);
  const [asking, setAsking] = useState(false);
  const [gallery, setGallery] = useState(false);
  /** the song that plays while a video is filmed (1.111.0) */
  const [song, setSong] = useState<SnapSong | null>(null);
  const [songOpen, setSongOpen] = useState(false);
  /** 999 Studio sent someone here with a song of theirs: straight to video, with that song on the table */
  const [songFirst, setSongFirst] = useState<string | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const id = q.get("song");
    if (!id) return;
    q.delete("song");
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${q.size ? `?${q}` : ""}`);
    if (!/^[0-9a-f-]{36}$/i.test(id)) return;
    setMode("video");
    setSongFirst(id);
    setSongOpen(true);
  }, []);
  const songMix = useRef<SongMix | null>(null);
  const [voice, setVoice] = useState(false);
  const [picker, setPicker] = useState(false);
  const [toUser, setToUser] = useState(false);
  const [drop, setDrop] = useState(false);
  const [flash, setFlash] = useState(false);
  // ---- Pro toolbox (1.55.0): beauty/portrait/night pixel work, burst, booth, QR, histogram, voice shutter, placed stickers
  const [beauty, setBeauty] = useState(() => Math.max(0, Math.min(100, Number(store.get("snap.beauty")) || 0)));
  const [portrait, setPortrait] = useState(() => store.get("snap.portrait") === "1");
  const [night, setNight] = useState(() => store.get("snap.night") === "1");
  const [burst, setBurst] = useState(() => parseBurst(store.get("snap.burst")));
  const [histOn, setHistOn] = useState(() => store.get("snap.hist") === "1");
  const [qrOn, setQrOn] = useState(false);
  const [qrHit, setQrHit] = useState<string | null>(null);
  const [voiceShutter, setVoiceShutter] = useState(false);
  const [placed, setPlaced] = useState<PlacedSticker[]>([]);
  const [busySeq, setBusySeq] = useState<string | null>(null); // "burst 2/5" / "booth 3/4" while a sequence runs
  const [session, setSession] = useState<{ file: File; url: string; video: boolean }[]>([]);
  const [lastMeta, setLastMeta] = useState<CaptureMeta | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [gramBusy, setGramBusy] = useState<"" | "story" | "post">("");
  const [driveBusy, setDriveBusy] = useState(false);
  const seqRef = useRef(false);

  const qKey = effectiveQualityKey(quality, prefs.autoQuality, prefs.dataSaver, dev);
  const q = qualityByKey(qKey);
  const ratioDef = ratioByKey(ratio);
  const flags = useMemo(() => packFlags(liveMap), [liveMap]);
  const effect = effectRaw.startsWith("/") ? effectRaw : lookAllowed(effectRaw, BASE_EFFECT_KEYS, flags);
  const overlay = frameAllowed(overlayRaw, flags);
  const sticker = flags.stickers || SNAP_STICKERS.includes(stickerRaw) ? stickerRaw : "";
  const capStyle = flags.captions ? capStyleRaw : "bar";
  const capPos = flags.captions ? capPosRaw : "bottom";
  const stickerSize = flags.stickers ? stickerSizeRaw : "m";
  const stickerCorner = flags.stickers ? stickerCornerRaw : "tr";
  const capShown = effectiveCaption(caption, flags);
  const fx = effectByKeyAll(effect);
  const tip = tipForMode({ mode, facing, avatar: avatarOn, timer, flash: flashOn });
  const recording = recMs !== null;

  const pick = {
    quality(k: string) {
      setQuality(qualityByKey(k).key);
      store.set("snap.quality", k);
    },
    ratio(k: string) {
      setRatio(ratioByKey(k).key);
      store.set("snap.ratio", k);
    },
    effect(k: string) {
      setEffect(effectByKeyAll(k).key);
      store.set("snap.effect", k);
    },
    timer() {
      const n = nextTimer(timer);
      setTimer(n);
      store.set("snap.timer", String(n));
    },
    grid() {
      setGrid(!grid);
      store.set("snap.grid", grid ? "0" : "1");
    },
    flash() {
      setFlashOn(!flashOn);
      store.set("snap.flash", flashOn ? "0" : "1");
    },
    mirror(on: boolean) {
      setMirror(on);
      store.set("snap.mirror", on ? "1" : "0");
    },
    overlay(k: string) {
      setOverlay(overlayKeyAll(k));
      store.set("snap.overlay", overlayKeyAll(k));
    },
    frameColor(k: string) {
      setFrameColor(frameColorKey(k));
      store.set("snap.fcolor", frameColorKey(k));
    },
    capStyle(k: string) {
      setCapStyle(captionStyleKey(k));
      store.set("snap.capstyle", captionStyleKey(k));
    },
    capPos(k: string) {
      setCapPos(captionPosKey(k));
      store.set("snap.cappos", captionPosKey(k));
    },
    stickerSize(k: string) {
      setStickerSize(stickerSizeKey(k));
      store.set("snap.ssize", stickerSizeKey(k));
    },
    stickerCorner(k: string) {
      setStickerCorner(stickerCornerKey(k));
      store.set("snap.scorner", stickerCornerKey(k));
    },
    sticker(e: string) {
      const next = stickerKeyAll(e) === sticker ? "" : stickerKeyAll(e);
      setSticker(next);
      if (next) {
        const r = pushRecent(recents, next);
        setRecents(r);
        store.set("snap.recents", JSON.stringify(r));
      }
    },
    surprise() {
      const r = surprise(flags, BASE_EFFECT_KEYS);
      pick.effect(r.look);
      pick.overlay(r.frame);
      pick.frameColor(r.color);
      setSticker(r.sticker);
    },
    reset() {
      pick.effect("none");
      pick.overlay("none");
      pick.capStyle("bar");
      pick.capPos("bottom");
      pick.stickerSize("m");
      pick.stickerCorner("tr");
      setSticker("");
      setCaption("");
    },
    scene(k: string) {
      setScene(normalizeSceneKey(k));
      store.set("snap.scene", normalizeSceneKey(k));
    },
    expiry(h: number | null) {
      setExpiry(h);
      store.set("snap.expiry", expiryKey(h));
    },
  };

  // live preview box = exactly the area that gets saved
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setBox(fitBox(el.clientWidth, el.clientHeight, avatarOn ? (ratioDef.r ?? 9 / 16) : ratioDef.r));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ratioDef.r, shot, avatarOn]);

  const stop = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    if (tickRef.current) clearInterval(tickRef.current);
    tickRef.current = null;
    if (cdRef.current) clearInterval(cdRef.current);
    cdRef.current = null;
    micRef.current?.();
    micRef.current = null;
    setCountdown(null);
    if (liveRef.current) {
      void liveRef.current.abort(); // the camera was closed mid-recording: don't leave a half file in Nexus Drive
      liveRef.current = null;
    }
    const r = recRef.current;
    recRef.current = null;
    if (r && r.state !== "inactive") {
      r.onstop = null;
      try {
        r.stop();
      } catch {
        /* already stopped */
      }
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setRecMs(null);
    setReady(false);
  }, []);

  const start = useCallback(
    async (f: Facing, withAudio: boolean, qk: string) => {
      stop();
      setErr(null);
      setNoMic(false);
      if (!navigator.mediaDevices?.getUserMedia) {
        setErr(cameraErrorMessage(null, window.isSecureContext));
        return;
      }
      const qq = qualityByKey(qk);
      // ask for the best size first, then ease off (some phones refuse an exact size) before giving up
      const open = async (audio: boolean) => {
        let last: unknown = null;
        for (const c0 of constraintLadder(f, qq, audio)) {
          // a chosen webcam replaces "front/back" with that exact device
          const c: MediaStreamConstraints = camIdRef.current && typeof c0.video === "object" ? { ...c0, video: { ...c0.video, facingMode: undefined, deviceId: { exact: camIdRef.current } } } : c0;
          try {
            return await navigator.mediaDevices.getUserMedia(c);
          } catch (e) {
            last = e;
            const n = (e as { name?: string } | null)?.name;
            if (n === "NotAllowedError" || n === "SecurityError" || n === "NotFoundError") break;
          }
        }
        throw last;
      };
      let s: MediaStream | null = null;
      try {
        s = await open(withAudio);
      } catch (e) {
        if (withAudio) {
          // no microphone (or blocked): still let people record silent video
          try {
            s = await open(false);
            setNoMic(true);
          } catch (e2) {
            setErr(cameraErrorMessage(e2, window.isSecureContext));
            return;
          }
        } else {
          setErr(cameraErrorMessage(e, window.isSecureContext));
          return;
        }
      }
      streamRef.current = s;
      try {
        const track = s.getVideoTracks()[0];
        const caps = (track?.getCapabilities?.() ?? {}) as {
          torch?: boolean;
          zoom?: { min: number; max: number; step?: number };
          focusMode?: string[];
          exposureMode?: string[];
          exposureCompensation?: { min: number; max: number; step?: number };
          width?: { max?: number };
          height?: { max?: number };
        };
        const ec = caps.exposureCompensation;
        setFocusCaps({
          focusModes: Array.isArray(caps.focusMode) ? caps.focusMode : [],
          exposureModes: Array.isArray(caps.exposureMode) ? caps.exposureMode : [],
          exposure: ec && ec.max > ec.min ? { min: ec.min, max: ec.max, step: ec.step || 0.5 } : null,
        });
        setEv(0);
        // the first ask can come back smaller than the camera can really do: use the full size for this quality
        const up = upgradeTo(qq, track.getSettings(), caps);
        if (up) void track.applyConstraints({ width: { ideal: up.width }, height: { ideal: up.height } }).catch(() => undefined);
        setTorchOk(!!caps.torch);
        // real lens zoom where the camera has it; otherwise zoom the picture digitally (iPhone web views)
        const hw = caps.zoom && caps.zoom.max > caps.zoom.min ? { min: caps.zoom.min, max: caps.zoom.max, step: caps.zoom.step || 0.01 } : null;
        const zc = hw ?? { ...DIGITAL_ZOOM, step: 0.01, digital: true };
        capsRef.current = zc;
        setZoomCaps(zc);
        const cur = hw ? Number((track.getSettings() as { zoom?: number }).zoom) : 1;
        const first = clampZoom(Number.isFinite(cur) && cur > 0 ? cur : Math.max(1, zc.min), zc);
        zoomNow.current = first;
        zoomTarget.current = first;
        paintZoom(first, true);
      } catch {
        setTorchOk(false);
        capsRef.current = null;
        setZoomCaps(null);
      }
      const v = videoRef.current;
      if (v) {
        v.srcObject = s;
        await v.play().catch(() => undefined);
      }
      setReady(true);
      // every camera this computer or phone has (labels only appear once the camera is allowed)
      void navigator.mediaDevices
        .enumerateDevices()
        .then((all) => setCams(all.filter((d) => d.kind === "videoinput").map((d, i) => ({ id: d.deviceId, label: d.label || `Camera ${i + 1}` }))))
        .catch(() => undefined);
    },
    [stop],
  );

  // (re)start the camera when the side, mode or quality changes
  useEffect(() => {
    if (shot || asking || gallery || voice || avatarOn || liveOpen) return;
    void start(facing, mode === "video", qKey);
    return stop;
  }, [facing, mode, qKey, camTick, shot, asking, gallery, voice, avatarOn, liveOpen, start, stop]);

  /** next webcam / lens: picks the following camera in the list and restarts the preview */
  const nextCamera = useCallback(() => {
    if (cams.length < 2) return;
    const cur = streamRef.current?.getVideoTracks()[0]?.getSettings().deviceId ?? camIdRef.current;
    const i = cams.findIndex((c) => c.id === cur);
    const next = cams[(i + 1) % cams.length];
    camIdRef.current = next.id;
    toast(next.label.slice(0, 40));
    setCamTick((n) => n + 1);
  }, [cams]);

  // short screens (iPhone SE, split view, landscape) get tighter controls
  useEffect(() => {
    const on = () => setCompact(isCompactHeight(window.innerHeight));
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);

  useEffect(() => {
    setIsIos(isIOSDevice(navigator.userAgent, navigator.platform, navigator.maxTouchPoints));
  }, []);

  // iOS stops the camera when another app (like the iPhone Camera) takes it. Bring it back when we return.
  useEffect(() => {
    if (shot || asking || gallery || voice || avatarOn || liveOpen) return;
    const back = () => {
      if (document.visibilityState !== "visible" || recording) return;
      if (streamRef.current && streamIsDead(streamRef.current.getVideoTracks()[0])) void start(facing, mode === "video", qKey);
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    window.addEventListener("pageshow", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
      window.removeEventListener("pageshow", back);
    };
  }, [shot, asking, gallery, voice, avatarOn, liveOpen, recording, facing, mode, qKey, start]);

  // keep the screen on while the camera is open
  useEffect(() => {
    if (!prefs.keepAwake) return;
    type Lock = { release: () => Promise<void> };
    const wl = (navigator as unknown as { wakeLock?: { request: (t: "screen") => Promise<Lock> } }).wakeLock;
    if (!wl) return;
    let lock: Lock | null = null;
    let dead = false;
    const get = () =>
      void wl
        .request("screen")
        .then((l) => (dead ? void l.release().catch(() => undefined) : (lock = l)))
        .catch(() => undefined);
    get();
    const onVis = () => document.visibilityState === "visible" && get();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      dead = true;
      document.removeEventListener("visibilitychange", onVis);
      void lock?.release().catch(() => undefined);
    };
  }, [prefs.keepAwake]);

  // level guide: roll angle from the accelerometer
  useEffect(() => {
    if (!prefs.levelGuide || shot || avatarOn) {
      setRoll(null);
      return;
    }
    const on = (e: DeviceMotionEvent) => {
      const g = e.accelerationIncludingGravity;
      if (!g || g.x == null || g.y == null) return;
      // iPhones and Androids report gravity with opposite signs; folding it makes "upright" 0 on both
      const s = g.y < 0 ? -1 : 1;
      setRoll(rollFromGravity(g.x * s, Math.abs(g.y)));
    };
    window.addEventListener("devicemotion", on);
    return () => window.removeEventListener("devicemotion", on);
  }, [prefs.levelGuide, shot, avatarOn]);

  // torch (back camera lamp) follows the flash button
  useEffect(() => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchOk) return;
    void track.applyConstraints({ advanced: [{ torch: flashOn && mode === "video" } as MediaTrackConstraintSet] }).catch(() => undefined);
  }, [flashOn, torchOk, mode, ready]);

  // ---- zoom: one glide engine for pinch, the lens chips, the dial, the slider and the mouse wheel
  function paintZoom(z: number, force = false) {
    const caps = capsRef.current;
    if (caps?.digital) {
      const el = zoomBoxRef.current;
      if (el) el.style.transform = z > 1.0005 ? `scale(${z})` : "";
    } else if (caps) {
      const h = hwZoom.current;
      if (h.busy) h.pending = z;
      else {
        h.busy = true;
        const track = streamRef.current?.getVideoTracks()[0];
        const done = () => {
          h.busy = false;
          if (h.pending !== null) {
            const next = h.pending;
            h.pending = null;
            paintZoom(next);
          }
        };
        if (track) void track.applyConstraints({ advanced: [{ zoom: z } as MediaTrackConstraintSet] }).then(done, done);
        else done();
      }
    }
    // the readout re-renders at ~30 per second so the glide stays light
    const now = performance.now();
    if (force || now - zoomShown.current.t > 33 || Math.abs(z - zoomShown.current.v) > 0.5) {
      zoomShown.current = { v: z, t: now };
      setZoom(z);
    }
  }
  const runZoom = () => {
    if (zoomLoop.current !== null) return;
    let last = performance.now();
    const tick = (t: number) => {
      const next = easeZoom(zoomNow.current, zoomTarget.current, Math.min(64, t - last));
      last = t;
      zoomNow.current = next;
      const arrived = next === zoomTarget.current;
      paintZoom(next, arrived);
      zoomLoop.current = arrived ? null : requestAnimationFrame(tick);
    };
    zoomLoop.current = requestAnimationFrame(tick);
  };
  const applyZoom = (z: number) => {
    const caps = capsRef.current;
    if (!caps || zoomLock.current) return;
    zoomTarget.current = clampZoom(z, caps);
    runZoom();
  };
  useEffect(
    () => () => {
      if (zoomLoop.current !== null) cancelAnimationFrame(zoomLoop.current);
    },
    [],
  );

  // ---- tap to focus, hold to lock, pinch to zoom, double-tap to flip
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gest = useRef<{ t: number; x: number; y: number; moved: boolean; held: boolean; pinch?: { d: number; z: number }; hold?: ReturnType<typeof setTimeout> } | null>(null);
  const lastTap = useRef(0);
  const lockedRef = useRef(false);

  const setFocusModes = (track: MediaStreamTrack, focus: string, exposure: string, poi?: { x: number; y: number }) => {
    const adv: Record<string, unknown> = {};
    if (poi) adv.pointsOfInterest = [poi];
    if (focusCaps.focusModes.includes(focus)) adv.focusMode = focus;
    if (focusCaps.exposureModes.includes(exposure)) adv.exposureMode = exposure;
    if (Object.keys(adv).length) void track.applyConstraints({ advanced: [adv as MediaTrackConstraintSet] }).catch(() => undefined);
  };

  const focusAt = (cx: number, cy: number, lock: boolean) => {
    const el = boxRef.current;
    const v = videoRef.current;
    if (!el || !v) return;
    const r = el.getBoundingClientRect();
    const px = cx - r.left;
    const py = cy - r.top;
    lockedRef.current = lock;
    setRing({ x: px, y: py, locked: lock, k: Date.now() });
    if (ringTimer.current) clearTimeout(ringTimer.current);
    if (!lock) ringTimer.current = setTimeout(() => setRing(null), 1500);
    if (prefsRef.current.exposureSlider && focusCaps.exposure) {
      setShowEv(true);
      if (evTimer.current) clearTimeout(evTimer.current);
      evTimer.current = setTimeout(() => setShowEv(false), 4000);
    }
    if (prefsRef.current.haptics) {
      try {
        navigator.vibrate?.(lock ? 25 : 8);
      } catch {
        /* not supported */
      }
    }
    const track = streamRef.current?.getVideoTracks()[0];
    const pt = tapToVideoPoint(px, py, r.width, r.height, v.videoWidth, v.videoHeight, facing === "user");
    if (!track || !pt) return;
    // one focus pass at the tapped spot; then either stay (lock) or go back to automatic
    setFocusModes(track, "single-shot", "continuous", pt);
    setTimeout(() => setFocusModes(track, lock ? "manual" : "continuous", lock ? "manual" : "continuous"), 900);
  };

  const unlockFocus = () => {
    lockedRef.current = false;
    setRing(null);
    const track = streamRef.current?.getVideoTracks()[0];
    if (track) setFocusModes(track, "continuous", "continuous");
  };

  /** drag a placed sticker around the preview (only while the Pro panel is open, so it never fights tap-to-focus) */
  const dragPlaced = (e: React.PointerEvent, id: string) => {
    if (panel !== "pro") return;
    e.stopPropagation();
    e.preventDefault();
    const el = boxRef.current;
    if (!el) return;
    const move = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      setPlaced((list) => list.map((s) => (s.id === id ? clampPlaced({ ...s, x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height }) : s)));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const gestureOn = !avatarOn && ready && !err;
  const onDown = (e: React.PointerEvent) => {
    try {
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    } catch {
      /* ignore */
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      if (gest.current?.hold) clearTimeout(gest.current.hold);
      gest.current = { t: 0, x: 0, y: 0, moved: true, held: false, pinch: { d: pinchDistance(a, b) || 1, z: zoomTarget.current } };
      return;
    }
    if (pointers.current.size > 2) return;
    const g: NonNullable<typeof gest.current> = { t: Date.now(), x: e.clientX, y: e.clientY, moved: false, held: false };
    if (prefsRef.current.tapFocus && prefsRef.current.focusLock) {
      g.hold = setTimeout(() => {
        if (gest.current === g && !g.moved) {
          g.held = true;
          focusAt(g.x, g.y, true);
        }
      }, 550);
    }
    gest.current = g;
  };
  const onMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gest.current;
    if (!g) return;
    if (pointers.current.size === 2 && g.pinch) {
      if (prefsRef.current.pinchZoom && zoomCaps) {
        const [a, b] = [...pointers.current.values()];
        applyZoom(pinchZoom(g.pinch.z, pinchDistance(a, b) / g.pinch.d, zoomCaps.min, zoomCaps.max));
      }
    } else if (Math.hypot(e.clientX - g.x, e.clientY - g.y) > 10) {
      g.moved = true;
      if (g.hold) clearTimeout(g.hold);
    }
  };
  const onUp = (e: React.PointerEvent) => {
    const had = pointers.current.delete(e.pointerId);
    const g = gest.current;
    if (pointers.current.size === 0) gest.current = null;
    if (!had || !g) return;
    if (g.hold) clearTimeout(g.hold);
    if (g.moved || g.pinch || g.held) return;
    const now = Date.now();
    if (prefsRef.current.doubleTapFlip && !recording && now - lastTap.current < 320) {
      lastTap.current = 0;
      flipFacing();
      return;
    }
    lastTap.current = now;
    if (!prefsRef.current.tapFocus) return;
    if (lockedRef.current) unlockFocus();
    focusAt(e.clientX, e.clientY, false);
  };
  const onCancel = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (gest.current?.hold) clearTimeout(gest.current.hold);
    if (pointers.current.size === 0) gest.current = null;
  };

  const applyEv = (v: number) => {
    setEv(v);
    const track = streamRef.current?.getVideoTracks()[0];
    void track?.applyConstraints({ advanced: [{ exposureCompensation: v } as MediaTrackConstraintSet] }).catch(() => undefined);
    if (evTimer.current) clearTimeout(evTimer.current);
    evTimer.current = setTimeout(() => setShowEv(false), 4000);
  };

  const pickBgImage = async (f: File) => {
    try {
      const img = await fileToSceneImage(f);
      setBg(img);
      pick.scene(CUSTOM_SCENE);
      try {
        localStorage.setItem("snap.sceneImg", img.dataUrl);
      } catch {
        toast("Picture is used now, but it is too big to remember for next time.");
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't read that picture", "error");
    }
  };
  const clearBgImage = () => {
    setBg(null);
    if (scene === CUSTOM_SCENE) pick.scene("ksubi999");
    try {
      localStorage.removeItem("snap.sceneImg");
    } catch {
      /* ignore */
    }
  };
  useEffect(() => {
    const d = store.get("snap.sceneImg");
    if (d) void sceneImageFromUrl(d).then(setBg).catch(() => undefined);
  }, []);

  useEffect(() => () => stop(), [stop]);
  useEffect(() => () => songMix.current?.stop(), []);
  useEffect(
    () => () => {
      if (shot) URL.revokeObjectURL(shot.url);
    },
    [shot],
  );

  const save = useCallback(
    async (file: File, durationMs: number | null, geo: { lat: number; lng: number } | null) => {
      const seq = ++saveSeq.current;
      const live = () => seq === saveSeq.current; // false once you went back or took another shot
      setPhase("saving");
      setProgress(0);
      setFailMsg("");
      setSaved(null);
      const pr = prefsRef.current;
      const id = shotIdRef.current || (shotIdRef.current = crypto.randomUUID());
      try {
        // straight to the cloud; held in memory only (never on the device) in case the connection drops
        await enqueueSnap(file, { id, kind: file.type.startsWith("video/") ? "video" : "artwork", durationMs, note: snapNote(geo), expiryHours: expiry, maxDownloads: pr.maxDownloads || null, download: pr.linkDownload });
        const r = await sendSnapNow(id, (p) => live() && setProgress(p));
        if (!live()) return;
        if (!r) {
          setPhase("queued"); // an upload of this one is already running
        } else if (r.ok) {
          setSaved({ vault: r.vault, share: r.share, link: r.link });
          setPhase("done");
          if (pr.autoCopyLink && r.link) void copyText(r.link).then((ok) => ok && toast("Link copied", "success"));
        } else if (r.permanent) {
          setFailMsg(r.message);
          setPhase("failed");
        } else {
          setPhase("queued"); // no connection yet: it stays queued and uploads by itself
        }
      } catch (e) {
        if (!live()) return;
        setFailMsg(e instanceof Error ? e.message : "Couldn't save to your vault.");
        setPhase("failed");
      }
    },
    [expiry],
  );

  /** where the shot was taken (only when location tags are on), then save */
  const begin = useCallback(
    async (file: File, durationMs: number | null) => {
      const seq = saveSeq.current + 1;
      setPhase("saving");
      const geo = await locate(prefsRef.current.geoTag);
      if (seq !== saveSeq.current + 1) return; // went back while locating
      geoRef.current = geo;
      setLastGeo(geo);
      await save(file, durationMs, geo);
    },
    [save],
  );

  const finish = useCallback(
    (file: File, video: boolean, durationMs: number | null, meta?: Partial<CaptureMeta>) => {
      stop();
      recordSnap();
      shotIdRef.current = crypto.randomUUID();
      let url = "";
      try {
        url = URL.createObjectURL(file);
      } catch {
        /* the preview can fail on a very full phone; the upload below doesn't need it */
      }
      setShot({ file, url, video, durationMs });
      setLastMeta({ name: file.name, bytes: file.size, mime: file.type || null, when: new Date(), durationMs, ...meta });
      if (url) {
        let filmUrl = "";
        try {
          filmUrl = URL.createObjectURL(file);
        } catch {
          filmUrl = url;
        }
        setSession((s) => [{ file, url: filmUrl, video }, ...s].slice(0, 20));
      }
      if (prefsRef.current.downloadCopy) downloadFile(file);
      if (prefsRef.current.autoSave) void begin(file, durationMs);
      else setPhase("idle");
    },
    [stop, begin],
  );

  const takePhoto = useCallback((collect?: (f: File) => void) => {
    let cv: HTMLCanvasElement;
    const av = avatarOn ? avatarRef.current : null;
    let pixelFx = effect !== "none";
    if (av) {
      const snap = av.snapshot();
      if (!snap) {
        toast("The avatar isn't ready yet.", "error");
        return;
      }
      cv = snap;
      if (av.filtered) pixelFx = false; // already painted on the avatar canvas
    } else {
      const v = videoRef.current;
      if (!v || !ready || !v.videoWidth) return;
      const c0 = cropRect(v.videoWidth, v.videoHeight, ratioDef.r);
      const c = capsRef.current?.digital ? digitalCrop(c0.sx, c0.sy, c0.sw, c0.sh, zoomNow.current) : c0;
      const digitalZoomed = !!capsRef.current?.digital && zoomNow.current >= ENHANCE_FROM_ZOOM;
      const enhance = digitalZoomed && prefsRef.current.zoomEnhance;
      // enhanced zoom shots keep the un-zoomed picture size; the extra pixels come from the upscale + sharpening
      const { w, h } = enhance ? fitWithin(c0.sw, c0.sh, q.maxEdge) : fitWithin(c.sw, c.sh, q.maxEdge);
      cv = document.createElement("canvas");
      cv.width = w;
      cv.height = h;
      const cx = cv.getContext("2d");
      if (!cx) {
        toast("Couldn't take the photo. Try again.", "error");
        return;
      }
      if (enhance) {
        drawEnhanced(v, c, cx, w, h, zoomNow.current, mirror && facing === "user");
      } else {
        cx.imageSmoothingEnabled = true;
        cx.imageSmoothingQuality = "high"; // crisper when the picture is scaled down
        if (mirror && facing === "user") {
          cx.translate(w, 0);
          cx.scale(-1, 1);
        }
        cx.drawImage(v, c.sx, c.sy, c.sw, c.sh, 0, 0, w, h);
        cx.setTransform(1, 0, 0, 1, 0, 0);
      }
    }
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const silent = prefsRef.current.silentShutter;
    // Pro pixel work runs on the same buffer as the chosen effect: smooth → blur → lift → look
    if (pixelFx || beauty > 0 || portrait || night) {
      const img = ctx.getImageData(0, 0, cv.width, cv.height);
      if (beauty > 0) applyBeauty(img.data, cv.width, cv.height, beauty / 100);
      if (portrait) applyPortraitBlur(img.data, cv.width, cv.height, 0.9);
      if (night) applyNightBoost(img.data, 0.85);
      if (pixelFx) applyEffectAll(img.data, effect, cv.width);
      ctx.putImageData(img, 0, 0);
    }
    const when = new Date();
    const deco: DecoAll = { overlay, caption: capShown, sticker, when, frameColor, capStyle, capPos, stickerSize, stickerCorner, watermark: flags.watermark };
    if (hasDecoAll(deco)) decorateAll(ctx, cv.width, cv.height, deco);
    if (prefsRef.current.dateStamp) drawStamp(ctx, cv.width, cv.height, when);
    for (const s of placed) {
      const px = placedStickerPx(s, cv.width, cv.height);
      ctx.save();
      ctx.font = `${px.fontPx}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(s.emoji, px.x, px.y);
      ctx.restore();
    }
    if (prefsRef.current.screenFlash && !prefsRef.current.reduceMotion && !silent) {
      setFlash(true);
      setTimeout(() => setFlash(false), 160);
    }
    if (prefsRef.current.shutterSound && !silent) shutterClick();
    if (prefsRef.current.haptics && !silent) {
      try {
        navigator.vibrate?.(15);
      } catch {
        /* not supported */
      }
    }
    cv.toBlob(
      (blob) => {
        if (!blob) {
          toast("Couldn't take the photo. Try again.", "error");
          return;
        }
        const name = av ? snapFileName(when, "user").replace("snap-", "snap-avatar-") : snapFileName(when, facing);
        const file = new File([blob], name, { type: "image/jpeg" });
        if (collect) collect(file);
        else finish(file, false, null, { w: cv.width, h: cv.height, effect, ratio, quality: q.label, facing, zoom: Math.round(zoomNow.current * 10) / 10 });
      },
      "image/jpeg",
      q.jpeg,
    );
  }, [avatarOn, ready, ratioDef.r, q.maxEdge, q.jpeg, q.label, effect, ratio, facing, mirror, overlay, capShown, sticker, frameColor, capStyle, capPos, stickerSize, stickerCorner, flags.watermark, beauty, portrait, night, placed, finish]);

  const stopRecording = useCallback(() => {
    const r = recRef.current;
    if (r && r.state !== "inactive") r.stop();
  }, []);

  /** the recording already went up while it ran: finalize it and show the result (the preview streams from Nexus Drive) */
  const finishLive = useCallback(
    async (l: LiveSnap, name: string, mime: string, ms: number, spare: File | null) => {
      stop();
      recordSnap();
      const seq = ++saveSeq.current;
      const live = () => seq === saveSeq.current;
      shotIdRef.current = crypto.randomUUID();
      setShot({ file: new File([], name, { type: mime }), url: "", video: true, durationMs: ms, live: true });
      setPhase("saving");
      setProgress(0.97);
      setFailMsg("");
      setSaved(null);
      try {
        const pr = prefsRef.current;
        const geo = await locate(pr.geoTag);
        geoRef.current = geo;
        setLastGeo(geo);
        const r = await l.finish({ durationMs: ms, note: snapNote(geo), expiryHours: expiry, maxDownloads: pr.maxDownloads || null, download: pr.linkDownload });
        if (spare) void thumbFromFile(r.vault, spare).catch(() => undefined);
        if (!live()) return;
        const url = await vaultUrl(r.vault);
        setShot((s) => (s ? { ...s, url: url ?? "" } : s));
        setSaved({ vault: r.vault, share: r.share, link: r.link });
        setPhase("done");
        if (pr.autoCopyLink && r.link) void copyText(r.link).then((ok) => ok && toast("Link copied", "success"));
      } catch (e) {
        if (!live()) return;
        if (spare) {
          // The connection gave out, but the whole recording is still in memory: send it the ordinary way, which waits for the internet.
          toast("The connection dropped. Uploading your video again.");
          let url = "";
          try {
            url = URL.createObjectURL(spare);
          } catch {
            /* the upload below doesn't need the preview */
          }
          shotIdRef.current = crypto.randomUUID();
          setShot({ file: spare, url, video: true, durationMs: ms });
          await save(spare, ms, geoRef.current);
          return;
        }
        setFailMsg(e instanceof Error ? e.message : "The upload didn't finish.");
        setPhase("failed");
      }
    },
    [stop, expiry, save],
  );

  const startRecording = useCallback(async () => {
    const av = avatarOn ? avatarRef.current : null;
    const stream = streamRef.current;
    const v = videoRef.current;
    zoomLock.current = false;
    if (av ? !avatarReady : !stream || !v || !ready) return;
    if (typeof MediaRecorder === "undefined") {
      toast("Video recording isn't supported in this browser. Update it, or use the photo mode.", "error");
      return;
    }
    const fmt = pickVideoMime((m) => MediaRecorder.isTypeSupported(m));
    let source: MediaStream;
    if (av) {
      const rs = await av.recordStream(true);
      if (!rs) return;
      source = rs.stream;
      micRef.current = rs.release;
      if (rs.silent) toast("Microphone is blocked, recording without sound.");
    } else if (!stream || !v) {
      return;
    } else if (!needsCanvasPipeline(effect, ratio) && !(capsRef.current?.digital && zoomNow.current > 1.001)) {
      source = stream;
      zoomLock.current = !!capsRef.current?.digital; // a raw stream can't be zoomed digitally mid-recording
    } else {
      source = stream;
      const c = cropRect(v.videoWidth, v.videoHeight, ratioDef.r);
      const { w, h } = fitWithin(c.sw, c.sh, q.videoH >= 2160 ? 3840 : q.videoH >= 1080 ? 1920 : 1280);
      const cv = document.createElement("canvas");
      cv.width = w - (w % 2);
      cv.height = h - (h % 2);
      const ctx = cv.getContext("2d");
      const canFilter = !!ctx && "filter" in ctx;
      if (ctx && typeof cv.captureStream === "function") {
        const css = canFilter ? fx.css : "none";
        if (effect !== "none" && !canFilter) toast("Effects on video need a newer browser. Recording without the effect.");
        const draw = () => {
          if (canFilter) ctx.filter = css;
          const k = capsRef.current?.digital ? digitalCrop(c.sx, c.sy, c.sw, c.sh, zoomNow.current) : c;
          ctx.drawImage(v, k.sx, k.sy, k.sw, k.sh, 0, 0, cv.width, cv.height);
          rafRef.current = requestAnimationFrame(draw);
        };
        draw();
        const cs = cv.captureStream(30);
        stream.getAudioTracks().forEach((t) => cs.addTrack(t));
        source = cs;
      } else if (effect !== "none" || ratioDef.r !== null) {
        toast("Effects and ratio apply to photos only on this browser.");
      }
    }
    if (song) {
      const mix = mixSong(source, song);
      if (mix) {
        songMix.current = mix;
        source = mix.stream;
      } else toast("The song can’t be played on this device. Recording without it.", "error");
    }
    const noSong = () => {
      songMix.current?.stop();
      songMix.current = null;
    };
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(source, fmt ? { mimeType: fmt.mime, videoBitsPerSecond: q.videoBps, audioBitsPerSecond: 510_000 } : { videoBitsPerSecond: q.videoBps, audioBitsPerSecond: 510_000 });
    } catch {
      try {
        rec = new MediaRecorder(source);
      } catch {
        cancelAnimationFrame(rafRef.current);
        noSong();
        micRef.current?.();
        micRef.current = null;
        toast("Couldn't start recording on this device.", "error");
        return;
      }
    }
    const chunks: Blob[] = [];
    const t0 = Date.now();
    const recMime = baseMime(rec.mimeType || fmt?.mime || "video/webm");
    const recExt = recMime.includes("mp4") ? "mp4" : recMime.includes("quicktime") ? "mov" : "webm";
    const recName = snapFileName(new Date(), av ? "user" : facing, recExt);
    // live upload: send the video to Nexus Drive while recording, so almost nothing is held in memory or on the phone
    let live: LiveSnap | null = null;
    if (liveMode() === "ok") {
      try {
        live = await startLiveSnap({
          name: recName,
          mime: recMime,
          estBytes: estimateBytes(prefsRef.current.maxVideoSec, q.videoBps + 510_000),
          note: null,
          onStall: () => {
            toast("The connection is too slow to keep up. Stopping and uploading what was recorded.", "error");
            stopRecording();
          },
        });
      } catch (e) {
        if (!(e instanceof TusUnsupported)) {
          // a real answer from the server (for example: storage full). Don't record something that can't be saved.
          cancelAnimationFrame(rafRef.current);
          noSong();
          micRef.current?.();
          micRef.current = null;
          toast(e instanceof Error ? e.message : "Couldn't start the upload.", "error");
          return;
        }
        live = null; // storage here can't do live upload: record normally
      }
    }
    liveRef.current = live;
    setLiveOn(!!live);
    // recordings live in memory only (never on the phone's storage), so cap the size to keep the page alive
    const memCap = (isIos ? 250 : 800) * 1024 * 1024;
    let held = 0;
    // Until a live upload is through, a clip of normal length is also kept in memory (1.109.1), so a dropped connection can't lose
    // it. A long one outgrows this and goes on without a copy, as before.
    const spareCap = (isIos ? 120 : 400) * 1024 * 1024;
    let spare: Blob[] | null = [];
    rec.ondataavailable = (e) => {
      if (e.data.size === 0) return;
      if (live) {
        live.push(e.data); // straight out to the cloud
        if (spare) {
          spare.push(e.data);
          held += e.data.size;
          if (held > spareCap) spare = null;
        }
        return;
      }
      chunks.push(e.data);
      held += e.data.size;
      if (held > memCap && rec.state === "recording") {
        toast("Stopped here to keep your phone running smoothly. Uploading what you recorded.");
        stopRecording();
      }
    };
    rec.onerror = () => {
      toast("The phone couldn't keep recording. Uploading what was captured.", "error");
      if (rec.state === "recording") stopRecording();
    };
    rec.onstop = () => {
      cancelAnimationFrame(rafRef.current);
      if (tickRef.current) clearInterval(tickRef.current);
      tickRef.current = null;
      recRef.current = null;
      noSong();
      micRef.current?.();
      micRef.current = null;
      const ms = Date.now() - t0;
      setLiveOn(false);
      if (live) {
        const l = live;
        liveRef.current = null;
        void finishLive(l, recName, recMime, ms, spare?.length ? new File(spare, recName, { type: recMime }) : null);
        return;
      }
      const mime = recMime;
      const blob = new Blob(chunks, { type: mime });
      if (blob.size === 0) {
        setRecMs(null);
        toast("Nothing was recorded. Try again.", "error");
        return;
      }
      finish(new File([blob], recName, { type: mime }), true, ms);
    };
    recRef.current = rec;
    // the song and the video begin together
    rec.onstart = () => songMix.current?.start();
    rec.start(1000);
    setRecMs(0);
    if (prefsRef.current.haptics) {
      try {
        navigator.vibrate?.(20);
      } catch {
        /* not supported */
      }
    }
    tickRef.current = setInterval(() => {
      const ms = Date.now() - t0;
      setRecMs(ms);
      if (ms >= prefsRef.current.maxVideoSec * 1000) stopRecording();
    }, 250);
  }, [avatarOn, avatarReady, ready, effect, ratio, ratioDef.r, q.videoH, q.videoBps, fx.css, facing, finish, finishLive, stopRecording, isIos, song]);

  const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  const run = useCallback(async () => {
    if (mode === "video") {
      await startRecording();
      return;
    }
    // front camera has no lamp: light the screen for a moment instead
    if (flashOn && !torchOk && facing === "user" && !avatarOn) {
      setScreenLight(true);
      await sleep(380);
      takePhoto();
      setScreenLight(false);
      return;
    }
    if (flashOn && torchOk && facing === "environment" && !avatarOn) {
      const track = streamRef.current?.getVideoTracks()[0];
      await track?.applyConstraints({ advanced: [{ torch: true } as MediaTrackConstraintSet] }).catch(() => undefined);
      await sleep(350);
      takePhoto();
      await track?.applyConstraints({ advanced: [{ torch: false } as MediaTrackConstraintSet] }).catch(() => undefined);
      return;
    }
    takePhoto();
  }, [mode, flashOn, torchOk, facing, avatarOn, startRecording, takePhoto]);

  /** one extra capture saved straight to the vault in the background (burst frames 2..n, the booth singles) */
  const saveExtra = useCallback(
    async (file: File) => {
      try {
        const id = crypto.randomUUID();
        await enqueueSnap(file, { id, kind: "artwork", durationMs: null, note: snapNote(null), expiryHours: expiry, maxDownloads: prefsRef.current.maxDownloads || null, download: prefsRef.current.linkDownload });
        await sendSnapNow(id, () => undefined);
      } catch {
        /* the offline queue retries by itself */
      }
    },
    [expiry],
  );

  /** burst: n rapid frames — the first opens as the shot, the rest save themselves in the background */
  const runBurst = useCallback(
    async (n: number) => {
      if (seqRef.current) return;
      seqRef.current = true;
      const got: File[] = [];
      for (let i = 0; i < n; i++) {
        setBusySeq(`Burst ${i + 1}/${n}`);
        takePhoto((f) => got.push(f));
        await sleep(BURST_GAP_MS + 300);
      }
      setBusySeq(null);
      seqRef.current = false;
      if (!got.length) return;
      const [first, ...rest] = got;
      rest.forEach((f) => void saveExtra(f));
      if (rest.length) toast(`${got.length} photos taken — the others are saving to your Drive`);
      finish(first, false, null, { effect, ratio, quality: q.label, facing });
    },
    [takePhoto, saveExtra, finish, effect, ratio, q.label, facing],
  );

  /** photobooth: 4 counted-down frames stitched into one classic strip (the singles are kept too) */
  const runBooth = useCallback(async () => {
    if (seqRef.current || mode !== "photo" || avatarOn) return;
    seqRef.current = true;
    const got: File[] = [];
    for (let i = 0; i < BOOTH_SHOTS; i++) {
      for (let c = BOOTH_COUNT_SEC; c > 0; c--) {
        setCountdown(c);
        if (prefsRef.current.timerBeep) timerBeep(c === 1);
        await sleep(1000);
      }
      setCountdown(null);
      setBusySeq(`Booth ${i + 1}/${BOOTH_SHOTS}`);
      takePhoto((f) => got.push(f));
      await sleep(550);
    }
    setBusySeq(null);
    seqRef.current = false;
    if (!got.length) return;
    if (got.length < 2) {
      finish(got[0], false, null, { effect, ratio, quality: q.label, facing });
      return;
    }
    try {
      const imgs = await Promise.all(got.map((f) => createImageBitmap(f)));
      const L = stripLayout(imgs[0].width, imgs[0].height, imgs.length);
      const cv = document.createElement("canvas");
      cv.width = L.w;
      cv.height = L.h;
      const cx = cv.getContext("2d");
      if (!cx) throw new Error("no canvas");
      cx.fillStyle = "#f6f3ec";
      cx.fillRect(0, 0, L.w, L.h);
      L.cells.forEach((cell, i) => cx.drawImage(imgs[i], cell.x, cell.y, cell.w, cell.h));
      cx.fillStyle = "#141414";
      cx.textAlign = "center";
      cx.textBaseline = "middle";
      cx.font = `800 ${Math.round(L.footerH * 0.4)}px system-ui, sans-serif`;
      cx.fillText("NEXUS SNAP", L.w / 2, L.h - L.footerH / 2);
      const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, "image/jpeg", 0.92));
      imgs.forEach((b) => b.close());
      if (!blob) throw new Error("no blob");
      finish(new File([blob], snapFileName(new Date(), facing).replace("snap-", "snap-booth-"), { type: "image/jpeg" }), false, null, { w: L.w, h: L.h });
      got.forEach((f) => void saveExtra(f));
      toast("Booth strip ready — the single frames are saving too");
    } catch {
      finish(got[0], false, null, { effect, ratio, quality: q.label, facing });
      toast("Couldn't build the strip — showing the first frame instead", "error");
    }
  }, [mode, avatarOn, takePhoto, finish, saveExtra, effect, ratio, q.label, facing]);

  /** iPhone: hand the shot to the real Camera app (its own focus, zoom, HDR, Night mode and lenses). */
  // Always the Nexus camera (photos and videos are captured and uploaded in-app); the old "open the iPhone Camera" route is retired.
  const nativeOn = false as boolean;
  const shoot = () => {
    if (recording) return stopRecording();
    // Trio hands-free: in photo mode the shutter starts a video instead.
    if (trioPrefs.handsFree && mode === "photo" && !avatarOn) {
      void startRecording();
      return;
    }
    if (nativeOn) {
      nativeRef.current?.click();
      return;
    }
    if (cdRef.current) {
      clearInterval(cdRef.current);
      cdRef.current = null;
      setCountdown(null);
      return;
    }
    const capture = () => (mode === "photo" && burst > 0 && !avatarOn && !seqRef.current ? void runBurst(burst) : void run());
    const tsec = trioPrefs.timerSec > 0 ? trioPrefs.timerSec : timer;
    if (tsec <= 0) return capture();
    let n = tsec;
    setCountdown(n);
    if (prefsRef.current.timerBeep) timerBeep();
    cdRef.current = setInterval(() => {
      n -= 1;
      if (n <= 0) {
        if (cdRef.current) clearInterval(cdRef.current);
        cdRef.current = null;
        setCountdown(null);
        capture();
      } else {
        setCountdown(n);
        if (prefsRef.current.timerBeep) timerBeep(n === 1);
      }
    }, 1000);
  };

  // Space / Enter (or a Bluetooth remote) works as the shutter on the camera screen
  const shootRef = useRef(shoot);
  shootRef.current = shoot;
  const keyOk = prefs.keyboardShutter && !shot && !asking && !gallery && panel === null;
  useEffect(() => {
    if (!keyOk) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || (e.key !== " " && e.key !== "Enter")) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(input|textarea|select|button|a)$/i.test(t.tagName))) return;
      if (!ready && !avatarReady) return;
      e.preventDefault();
      shootRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keyOk, ready, avatarReady]);

  // QR mode: scan the preview with the browser's BarcodeDetector where it exists (Chrome/Edge/Android); fail soft elsewhere
  useEffect(() => {
    if (!qrOn || shot) return;
    type Detector = { detect: (s: HTMLVideoElement) => Promise<{ rawValue?: string }[]> };
    const BD = (window as unknown as { BarcodeDetector?: new (o?: { formats?: string[] }) => Detector }).BarcodeDetector;
    if (!BD) {
      toast("QR scanning isn't built into this browser — Chrome and Edge have it. The camera still works as usual.", "error");
      setQrOn(false);
      return;
    }
    const det = new BD({ formats: ["qr_code"] });
    let dead = false;
    const iv = setInterval(() => {
      const v = videoRef.current;
      if (!v || !v.videoWidth || dead) return;
      void det
        .detect(v)
        .then((codes) => {
          const val = codes.find((c) => c.rawValue)?.rawValue;
          if (val && !dead) {
            setQrHit(val);
            setQrOn(false);
            if (prefsRef.current.haptics) {
              try {
                navigator.vibrate?.(30);
              } catch {
                /* not supported */
              }
            }
          }
        })
        .catch(() => undefined);
    }, 450);
    return () => {
      dead = true;
      clearInterval(iv);
    };
  }, [qrOn, shot]);

  // voice shutter: say "cheese", "snap" or "photo" (photo mode only — video mode owns the microphone)
  useEffect(() => {
    if (!voiceShutter) return;
    type Rec = {
      continuous: boolean;
      interimResults: boolean;
      lang: string;
      onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onend: (() => void) | null;
      onerror: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
    const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const SR = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!SR || mode !== "photo") {
      if (!SR) toast("Voice shutter isn't supported in this browser — it needs Chrome or Edge speech recognition.", "error");
      setVoiceShutter(false);
      return;
    }
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    let dead = false;
    rec.onresult = (e) => {
      for (let i = 0; i < e.results.length; i++) {
        const t = e.results[i]?.[0]?.transcript ?? "";
        if (isShutterWord(t)) {
          shootRef.current();
          return;
        }
      }
    };
    rec.onend = () => {
      if (!dead) {
        try {
          rec.start();
        } catch {
          /* already running */
        }
      }
    };
    rec.onerror = () => {
      dead = true;
      setVoiceShutter(false);
    };
    try {
      rec.start();
    } catch {
      setVoiceShutter(false);
    }
    return () => {
      dead = true;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        /* already stopped */
      }
    };
  }, [voiceShutter, mode]);

  // the queue keeps running in the background; show its state and pick up a finished upload
  useEffect(() => {
    void ensureLiveTested(); // one small background check that this storage can take a recording while it is still running
    startSnapQueue();
    const off = subscribeSnapQueue(() => setQInfo(snapQueueInfo()));
    const on = () => setQInfo(snapQueueInfo());
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    const done = onSnapUploaded((r) => {
      if (r.id === shotIdRef.current && shotRef.current) {
        setSaved({ vault: r.vault, share: r.share, link: r.link });
        setPhase("done");
        if (prefsRef.current.autoCopyLink && r.link) void copyText(r.link).then((ok) => ok && toast("Link copied", "success"));
      } else {
        toast("Your snap finished uploading", "success");
      }
    });
    return () => {
      off();
      done();
      window.removeEventListener("online", on);
      window.removeEventListener("offline", on);
    };
  }, []);

  // The gallery button shows your last snap, as the phone's own camera does. Looked up again when the gallery closes.
  const [lastPic, setLastPic] = useState<string | null>(null);
  useEffect(() => {
    if (gallery) return;
    let live = true;
    void latestSnap()
      .then((f) => (f ? snapThumb(f) : null))
      .then((u) => live && setLastPic(u), () => undefined);
    return () => {
      live = false;
    };
  }, [gallery, saved]);

  const retake = () => {
    saveSeq.current++; // an upload still running no longer touches the screen
    geoRef.current = null;
    setLastGeo(null);
    setDelArmed(false);
    setShot(null);
    setSaved(null);
    setPhase("idle");
    setPicker(false);
    setToUser(false);
  };

  const discard = async () => {
    if (prefsRef.current.confirmDelete && !delArmed) {
      setDelArmed(true);
      setTimeout(() => setDelArmed(false), 3500);
      return;
    }
    setDelArmed(false);
    if (saved) {
      const r = await deleteSnaps([saved.vault]).catch(() => ({ done: false, canUndo: false }));
      if (!r.done) return; // it says why itself, and the snap stays on screen
      toast(r.canUndo ? "Deleted. It stays in Recently deleted for 30 days." : "Deleted");
    } else toast("Deleted");
    retake();
  };

  /** The link of the shot on screen. Made now when it could not be made right after the upload. */
  const linkNow = async (): Promise<string | null> => {
    if (!saved) return null;
    if (saved.link) return saved.link;
    try {
      const link = await snapLink(saved.vault, expiry);
      setSaved((s) => (s && s.vault.id === saved.vault.id ? { ...s, link } : s));
      return link;
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't make a link", "error");
      return null;
    }
  };

  const copyLink = async () => {
    const link = await linkNow();
    if (link) toast((await copyText(link)) ? "Link copied" : link, "success");
  };

  const shareSheet = async () => {
    const link = await linkNow();
    if (!link) return;
    try {
      if (navigator.share) await navigator.share({ title: "Nexus Snap", url: link });
      else await copyLink();
    } catch {
      /* cancelled */
    }
  };

  const sendHere = async (convId: string, asLink: boolean) => {
    if (!shot) return;
    const viaLink = (asLink || !!shot.live) && !!saved;
    const link = viaLink ? await linkNow() : null;
    if (viaLink && !link) return; // it said why
    await sendMessage(convId, link ? sendText(snapShareText(link, shot.video ? "video" : "image"), geoRef.current, prefsRef.current.locationInSend) : "", asLink || shot.live ? null : shot.file);
    toast("Sent", "success");
    setPicker(false);
    onClose?.();
  };

  const sendToTarget = async () => {
    if (!target || !saved || !shot) return;
    setSendingTo(true);
    try {
      const file = shot.live ? await snapAsFile(saved.vault) : shot.file;
      if (!file) throw new Error("Couldn't load the video to send it. Use Share link instead.");
      const st = await dropTo(target, file, saved.vault, expiry);
      // Trio: per-friend streak + send counts (device-local, shown in your profile).
      saveFriendStreaks(bumpFriendStreak(loadFriendStreaks(), target.id));
      saveSendCounts(bumpSendCount(loadSendCounts(), target.id));
      toast(statusLabel(st, target.display_name || target.username), "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't send.", "error");
    } finally {
      setSendingTo(false);
    }
  };

  const attachAndClose = (f: File) => {
    onAttach?.(f);
    onClose?.();
  };

  /** post the shot straight to NexusGram — as a 24 h story or a feed post (goes through Gram's own upload checks) */
  const sendToGram = async (kind: "story" | "post") => {
    if (!shot || shot.live || gramBusy) return;
    setGramBusy(kind);
    try {
      const { uploadMedia, createStory, createPost } = await import("@/lib/gram");
      const media = await uploadMedia(shot.file);
      if (kind === "story") await createStory(media, caption, 24);
      else await createPost("post", [media], caption);
      toast(kind === "story" ? "Posted to your Gram story" : "Posted to NexusGram", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't post to Gram", "error");
    } finally {
      setGramBusy("");
    }
  };

  /** an extra copy of the shot in Drive's Photos folder (the camera's own copy lives in the Snap folder) */
  const saveCopyToDrive = async () => {
    if (!shot || shot.live || !shot.url || driveBusy) return;
    setDriveBusy(true);
    try {
      const { savePhotoToDrive, PHOTOS_FOLDER } = await import("@/lib/saveToDrive");
      await savePhotoToDrive({ url: shot.url, name: shot.file.name }, PHOTOS_FOLDER);
      toast("Saved a copy in Drive → Photos", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save to Drive", "error");
    } finally {
      setDriveBusy(false);
    }
  };

  /** the doodle/text editor hands back a flattened photo: it becomes the shot (and re-saves when auto-save is on) */
  const applyEdit = (f: File) => {
    setEditOpen(false);
    if (!shot) return;
    let url = "";
    try {
      url = URL.createObjectURL(f);
    } catch {
      /* preview only */
    }
    setShot({ ...shot, file: f, url });
    setSaved(null);
    setLastMeta((m) => (m ? { ...m, name: f.name, bytes: f.size } : m));
    if (prefsRef.current.autoSave && !shot.live) void begin(f, shot.durationMs);
    else setPhase("idle");
    toast("Edited photo ready");
  };

  const openSession = (it: { file: File; video: boolean }) => {
    stop();
    shotIdRef.current = crypto.randomUUID();
    let url = "";
    try {
      url = URL.createObjectURL(it.file);
    } catch {
      /* preview only */
    }
    setShot({ file: it.file, url, video: it.video, durationMs: null });
    setSaved(null);
    setPhase("idle");
    setLastMeta({ name: it.file.name, bytes: it.file.size, mime: it.file.type || null, when: new Date() });
  };

  const removeSession = (it: { url: string }) => {
    setSession((s) => s.filter((x) => x.url !== it.url));
    try {
      URL.revokeObjectURL(it.url);
    } catch {
      /* ignore */
    }
  };

  const shutterOuter = prefs.bigShutter ? "size-[92px]" : compact ? "size-[62px]" : "size-[76px]";
  const shutterInner = prefs.bigShutter ? "size-[68px]" : compact ? "size-[44px]" : "size-14";
  const chats = useApp((s) => s.chatList);
  const state = useApp.getState();
  // true view: the front preview mirrors only when the Selfies setting says Mirrored, so the preview matches the saved photo
  const mirrored = facing === "user" && mirror;

  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-black text-white">
      <div className="pointer-events-none absolute inset-0 z-30 bg-white transition-opacity duration-150" style={{ opacity: flash ? 0.85 : 0 }} />
      {limits.notice && (
        <div role="status" className="pointer-events-none absolute inset-x-0 top-0 z-[34] mx-auto mt-safe-3 w-fit max-w-[92%] rounded-full bg-amber-400/95 px-3 py-1 text-center text-xs font-bold text-black shadow-lg">
          {limits.notice}
        </div>
      )}
      {flags.dailyPrompt && !limits.notice && (
        <div role="status" className="pointer-events-none absolute inset-x-0 top-0 z-[34] mx-auto mt-safe-3 w-fit max-w-[92%] rounded-full bg-white/90 px-3 py-1 text-center text-xs font-bold text-black shadow-lg">
          📸 {flags.dailyPrompt}
        </div>
      )}
      {qInfo.label && (
        <div role="status" className="pointer-events-none absolute inset-x-0 top-[calc(env(safe-area-inset-top)+3.6rem)] z-[33] mx-auto w-fit max-w-[92%] rounded-full bg-black/70 px-3 py-1 text-center text-xs font-semibold text-white ring-1 ring-white/20">
          {isOnline() ? "☁️" : "📴"} {qInfo.label}
        </div>
      )}
      {!limits.enabled && (
        <div role="alert" className="absolute inset-0 z-[36] grid place-items-center bg-black/95 p-8 text-center">
          <div>
            <div className="text-lg font-extrabold">Snap camera is paused</div>
            <p className="mt-2 text-sm text-white/70">{limits.notice || "It will come back in a moment. This screen opens by itself when it does."}</p>
            {onClose && (
              <button type="button" onClick={onClose} className="mt-5 rounded-full bg-white/15 px-5 py-2 text-sm font-bold hover:bg-white/25">
                Close
              </button>
            )}
          </div>
        </div>
      )}
      <header className={cn("relative z-20 flex items-center gap-2 px-3 pt-safe-3", compact ? "pb-1" : "pb-2")}>
        {shot ? (
          <button type="button" onClick={retake} aria-label="Back" className="grid size-10 place-items-center rounded-full bg-white/10 hover:bg-white/20">
            <ChevronLeft className="size-6" />
          </button>
        ) : onClose ? (
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-10 place-items-center rounded-full bg-white/10 hover:bg-white/20">
            <X className="size-5" />
          </button>
        ) : (
          <span className="size-10" />
        )}
        <div className="flex-1 text-center text-sm font-extrabold tracking-wide">
          {recording ? (
            <span className="inline-flex items-center gap-2 rounded-full bg-rose-600/95 px-3 py-1 text-xs tabular-nums shadow-lg ring-1 ring-white/25">
              <span className="size-2 animate-pulse rounded-full bg-white" />
              {formatDuration(recMs ?? 0)}
              {liveOn && <span className="opacity-90">· ☁️ live</span>}
            </span>
          ) : !shot && myProfile ? (
            <span className="inline-flex max-w-full items-center gap-1.5">
              <button type="button" onClick={() => setProfileOpen(true)} aria-label="Your profile" className="inline-flex min-w-0 items-center gap-2 rounded-full bg-white/10 py-1 pl-1 pr-3 hover:bg-white/20">
                <SnapFace url={myProfile.avatar_url} name={myProfile.display_name || myProfile.username} color={myProfile.avatar_color} size={28} />
                <span className="truncate text-xs font-bold">@{myProfile.username}</span>
              </button>
              <StreakChip onClick={() => setProfileOpen(true)} />
            </span>
          ) : (
            "NEXUS SNAP"
          )}
        </div>
        <button type="button" disabled={!account || recording || countdown !== null} onClick={() => setAsking(true)}
          className="shrink-0 rounded-full bg-white/10 px-3 py-2 text-xs font-bold disabled:opacity-40">Ask AI</button>
        {!shot && !avatarOn ? (
          <button
            type="button"
            onClick={flipFacing}
            disabled={recording}
            aria-label={facing === "user" ? "Switch to back camera" : "Switch to front camera"}
            className="grid size-10 place-items-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40"
          >
            <RefreshCw className="size-5" />
          </button>
        ) : (
          <span className="size-10" />
        )}
      </header>

      {!shot ? (
        <>
          <div ref={stageRef} className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-[#0a0a10]">
            <div ref={boxRef} className="relative overflow-hidden bg-black" style={box && box.w ? { width: box.w, height: box.h } : { width: "100%", height: "100%" }}>
              <div ref={zoomBoxRef} className={cn("absolute inset-0 origin-center will-change-transform", avatarOn && "hidden")}>
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className={cn("h-full w-full object-cover", mirrored && "-scale-x-100")}
                  style={{ filter: [fx.css !== "none" ? fx.css : "", night ? "brightness(1.22) contrast(1.04) saturate(1.08)" : ""].filter(Boolean).join(" ") || undefined }}
                />
              </div>
              {avatarOn && (
                <SnapAvatarStage ref={avatarRef} cfg={avCfg} sceneKey={scene} bg={bg} ratio={ratioDef.r} longEdge={Math.min(q.maxEdge, 1920)} fxCss={fx.css} onReady={setAvatarReady} />
              )}
              <PreviewDeco deco={{ overlay, caption: capShown, sticker, when: new Date(), frameColor, capStyle, capPos, stickerSize, stickerCorner, watermark: flags.watermark }} grid={grid && !avatarOn && prefs.gridStyle !== "off" ? prefs.gridStyle : null} />
              {trioPrefs.level && !avatarOn && (
                <div className="pointer-events-none absolute inset-0 z-[6] grid place-items-center" aria-hidden>
                  <div className={cn("h-0.5 w-44 rounded-full transition-colors", levelState(tilt) === "level" ? "bg-emerald-400" : "bg-amber-300")} style={{ transform: `rotate(${-tilt}deg)` }} />
                  <span className="absolute mt-7 rounded-full bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white">{Math.abs(Math.round(tilt))}°</span>
                </div>
              )}
              {gestureOn && (
                <div
                  className="absolute inset-0 z-[5] touch-none"
                  onPointerDown={onDown}
                  onPointerMove={onMove}
                  onPointerUp={onUp}
                  onPointerCancel={onCancel}
                  onWheel={(e) => {
                    if (prefsRef.current.pinchZoom) applyZoom(zoomTarget.current * wheelFactor(e.deltaY));
                  }}
                />
              )}
              {zoomCaps && gestureOn && prefs.zoomControl && (
                <SnapZoom range={zoomCaps} zoom={zoom} onTarget={applyZoom} disabled={recording && zoomLock.current} haptics={prefs.haptics} />
              )}
              {ring && (
                <span className="pointer-events-none absolute z-[6] -translate-x-1/2 -translate-y-1/2" style={{ left: ring.x, top: ring.y }}>
                  <span className={cn("block size-16 rounded-full border-2", ring.locked ? "border-amber-300" : "border-yellow-300")} />
                  {ring.locked && <span className="absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded bg-amber-300 px-1.5 py-0.5 text-[10px] font-extrabold text-black">AE/AF LOCK</span>}
                </span>
              )}
              {showEv && focusCaps.exposure && prefs.exposureSlider && (
                <div className={cn("absolute inset-x-6 z-[7] flex items-center gap-2 rounded-full bg-black/55 px-3 py-1.5 text-xs", zoomCaps && prefs.zoomControl ? "bottom-16" : "bottom-3")}>
                  <span aria-hidden>☀</span>
                  <input type="range" min={focusCaps.exposure.min} max={focusCaps.exposure.max} step={focusCaps.exposure.step} value={ev} onChange={(e) => applyEv(Number(e.target.value))} className="w-full accent-yellow-300" aria-label="Brightness" />
                </div>
              )}
              {roll !== null && (
                <div className="pointer-events-none absolute inset-x-0 top-1/2 z-[4] flex justify-center">
                  <span className={cn("h-0.5 w-2/3 rounded", isLevel(roll) ? "bg-emerald-400" : "bg-white/70")} style={{ transform: `rotate(${-roll}deg)` }} />
                </div>
              )}
              {countdown !== null && (
                <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
                  <span className="text-[120px] font-black leading-none drop-shadow-[0_4px_24px_rgba(0,0,0,.8)]">{countdown}</span>
                </div>
              )}
              {busySeq && (
                <div className="pointer-events-none absolute left-1/2 top-2 z-[9] -translate-x-1/2 rounded-full bg-white px-3 py-1 text-[11px] font-extrabold text-black shadow-lg">{busySeq}</div>
              )}
              {qrOn && (
                <div className="pointer-events-none absolute inset-0 z-[6] grid place-items-center">
                  <div className="aspect-square w-3/5 rounded-3xl border-2 border-dashed border-white/80 shadow-[0_0_0_999px_rgba(0,0,0,.35)]" />
                  <span className="absolute bottom-[16%] rounded-full bg-black/60 px-3 py-1 text-[11px] font-bold">Point at a QR code…</span>
                </div>
              )}
              {placed.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-label={`Placed sticker ${s.emoji}${panel === "pro" ? " — drag to move" : ""}`}
                  className={cn("absolute z-[8] -translate-x-1/2 -translate-y-1/2 select-none leading-none", panel === "pro" ? "cursor-grab touch-none" : "pointer-events-none")}
                  style={{ left: `${s.x * 100}%`, top: `${s.y * 100}%`, fontSize: Math.max(20, Math.round(s.size * (box?.w ?? 320))) }}
                  onPointerDown={(e) => dragPlaced(e, s.id)}
                >
                  {s.emoji}
                </button>
              ))}
              {histOn && !avatarOn && <Histogram videoRef={videoRef} active={ready && !shot} />}
              {voiceShutter && (
                <span className="pointer-events-none absolute bottom-2 right-2 z-[6] inline-flex items-center gap-1 rounded-full bg-rose-600/90 px-2.5 py-1 text-[10px] font-bold">
                  <Mic className="size-3" /> Say “cheese”
                </span>
              )}
              {target && (
                <button type="button" onClick={() => setTarget(null)} aria-label={`Stop sending to ${target.username}`} className="absolute left-1/2 top-2 z-[8] -translate-x-1/2 whitespace-nowrap rounded-full bg-emerald-400 px-3 py-1 text-[11px] font-extrabold text-black">
                  To @{target.username} ✕
                </button>
              )}
              {mode === "video" && !panel && (
                <span className={cn("absolute left-1/2 z-[8] flex max-w-[58%] -translate-x-1/2", target ? "top-12" : "top-2")}>
                  <SongPill song={song} recording={recording} onOpen={() => setSongOpen(true)} onClear={() => setSong(null)} />
                </span>
              )}
              {!avatarOn && prefs.cameraBadge && <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-black/50 px-2 py-0.5 text-[10px] font-bold">{facing === "user" ? "FRONT" : "BACK"}</span>}
              {noMic && mode === "video" && (
                <span className="pointer-events-none absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold">
                  <MicOff className="size-3" /> No sound
                </span>
              )}
            </div>
            <div className={cn("absolute top-3 z-10 flex max-h-[calc(100%-1.5rem)] flex-col overflow-y-auto overscroll-contain [scrollbar-width:none]", prefs.leftHanded ? "left-2" : "right-2", compact ? "gap-1.5" : "gap-2")}>
              {!avatarOn && (
                <Tool label={flashOn ? "Flash on" : "Flash off"} on={flashOn} onClick={pick.flash}>
                  {flashOn ? <Zap className="size-5" /> : <ZapOff className="size-5" />}
                </Tool>
              )}
              <Tool label={timer ? `Timer ${timer} seconds` : "Timer off"} on={timer > 0} onClick={pick.timer}>
                {timer ? <b className="text-sm">{timer}s</b> : <Timer className="size-5" />}
              </Tool>
              {!avatarOn && (
                <Tool label="Grid" on={grid} onClick={pick.grid}>
                  <Grid3x3 className="size-5" />
                </Tool>
              )}
              <button type="button" aria-expanded={panel === "presets"} onClick={() => setPanel((p) => p === "presets" ? null : "presets")} className={cn("flex min-h-10 shrink-0 flex-col items-center justify-center rounded-xl px-1 text-[10px] font-semibold", panel === "presets" ? "bg-white text-black" : "bg-black/60 text-white")} aria-label="Camera Presets">
                <Images className="size-4" /> Presets
              </button>
              <Tool label="Pro tools" on={panel === "pro" || beauty > 0 || portrait || night || burst > 0} onClick={() => setPanel((p) => (p === "pro" ? null : "pro"))}>
                <Wand2 className="size-5" />
              </Tool>
              {!avatarOn && (
                <Tool label="Scan a QR code" on={qrOn} onClick={() => { setQrHit(null); setQrOn((v) => !v); }}>
                  <QrCode className="size-5" />
                </Tool>
              )}
              <Tool label="Caption and frames" on={panel === "caption" || !!caption || !!sticker || overlay !== "none"} onClick={() => setPanel((p) => (p === "caption" ? null : "caption"))}>
                <Type className="size-5" />
              </Tool>
              {cams.length > 1 && (cams.length > 2 || !isIos) && (
                <Tool label={`Switch camera (${cams.length})`} on={!!camIdRef.current} onClick={() => !recording && nextCamera()}>
                  <Camera className="size-5" />
                </Tool>
              )}
              <Tool label="Voice messages" on={voice} onClick={() => !recording && setVoice(true)}>
                <Mic className="size-5" />
              </Tool>
              <Tool label={avatarOn ? "Back to camera" : "Full-body avatar"} on={avatarOn} onClick={() => !recording && setAvatarOn((v) => !v)}>
                <PersonStanding className="size-5" />
              </Tool>
              {avatarOn && (
                <Tool label="Avatar look and background" on={editor} onClick={() => setEditor(true)}>
                  <Shirt className="size-5" />
                </Tool>
              )}
              <Tool label="How to capture" on={tipsOpen} onClick={() => !recording && setTipsOpen(true)}>
                <Lightbulb className="size-5" />
              </Tool>
              <Tool label="Find people" on={peopleOpen || !!target} onClick={() => !recording && setPeopleOpen(true)}>
                <Search className="size-5" />
              </Tool>
              <Tool label="Go live" on={liveOpen} onClick={() => !recording && setLiveOpen(true)}>
                <Radio className="size-5" />
              </Tool>
              <Tool label="Nexus Pet" on={petOpen} onClick={() => !recording && (setPetPhoto(null), setPetOpen(true))}>
                <span className="text-lg leading-none">🐾</span>
              </Tool>
              <Tool label="Settings" on={settings} onClick={() => !recording && setSettings(true)}>
                <SettingsIcon className="size-5" />
              </Tool>
            </div>
            {err && !avatarOn && (
              <div className="absolute inset-0 grid place-items-center bg-[#0a0a10] p-8 text-center">
                <div className="max-w-sm space-y-4">
                  <Camera className="mx-auto size-10 text-white/50" />
                  <p className="text-sm text-white/80">{err}</p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button type="button" onClick={() => void start(facing, mode === "video", qKey)} className="rounded-full bg-white px-4 py-2 text-sm font-bold text-black">
                      Try again
                    </button>
                    <label className="cursor-pointer rounded-full bg-white/15 px-4 py-2 text-sm font-bold">
                      {mode === "video" ? "Pick a video" : "Pick a photo"}
                      <input
                        type="file"
                        accept={mode === "video" ? "video/*" : "image/*"}
                        capture={facing}
                        hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (f) finish(f, f.type.startsWith("video/"), null);
                        }}
                      />
                    </label>
                  </div>
                </div>
              </div>
            )}
          </div>

          <input
            ref={nativeRef}
            type="file"
            accept={mode === "video" ? "video/*" : "image/*"}
            capture={facing === "user" ? "user" : "environment"}
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) finish(f, f.type.startsWith("video/") || /\.(mov|mp4|m4v)$/i.test(f.name), null);
            }}
          />
          <div className={cn("relative z-20 px-4 pb-safe-2", compact ? "pt-1.5" : "pt-3")}>
            {panel === "presets" && <SnapCameraPresets onApply={command => { pick.effect(command); setPanel(null); }} onClose={() => setPanel(null)} />}
            {panel === "lab" && (
              <PanelBox title="Snap Lab" onClose={() => setPanel(null)}>
                <SnapLabBody prefs={trioPrefs} onPrefs={setTrioPrefs} />
              </PanelBox>
            )}
            {panel === "effects" && (
              <PanelBox title="Effects" onClose={() => setPanel(null)}>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <button type="button" onClick={() => pick.surprise()} className="shrink-0 rounded-full bg-gradient-to-r from-fuchsia-500 to-amber-400 px-3 py-1.5 font-bold text-black">
                  🎲 Surprise me
                </button>
                {availableLooks(ALL_EFFECTS, BASE_EFFECT_KEYS, flags).map((e) => (
                  <button key={e.key} type="button" onClick={() => pick.effect(e.key)} className={cn("shrink-0 rounded-full px-3 py-1.5 font-semibold", effect === e.key ? "bg-white text-black" : "bg-white/10 text-white/80")}>
                    {e.key !== "none" && e.key === flags.featuredLook ? "★ " : ""}
                    {e.label}
                  </button>
                ))}
              </div>
              </PanelBox>
            )}
            {panel === "caption" && (
              <PanelBox title="Text, stickers and frames" onClose={() => setPanel(null)}>
                <div className="relative">
                  <input
                    value={caption}
                    onChange={(e) => setCaption(cleanCaption(e.target.value.slice(0, CAPTION_MAX)))}
                    onBlur={() => caption && setRecentCaps(rememberCaption(caption))}
                    placeholder="Add a caption (photos)"
                    maxLength={CAPTION_MAX}
                    enterKeyHint="done"
                    className="w-full rounded-full bg-white/10 py-2 pl-4 pr-20 text-sm outline-none placeholder:text-white/40 focus:bg-white/15"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-10 -translate-y-1/2 text-[10px] tabular-nums text-white/40">{caption.length}/{CAPTION_MAX}</span>
                  {caption && (
                    <button type="button" onClick={() => setCaption("")} aria-label="Clear caption" className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-full bg-white/15">
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
                <div className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Caption ideas">
                  {[...recentCaps, ...quickCaptions(new Date().getHours())]
                    .filter((t, i, a) => a.findIndex((x) => x.toLowerCase() === t.toLowerCase()) === i)
                    .filter((t) => t.length <= CAPTION_MAX)
                    .map((t) => (
                      <button key={t} type="button" onClick={() => setCaption(cleanCaption(t))} className="shrink-0 rounded-full bg-white/10 px-3 py-1.5 font-semibold text-white/80 active:bg-white/20">
                        {t}
                      </button>
                    ))}
                </div>
                {flags.captions && (
                  <>
                    <Row label="Style">
                      {CAPTION_STYLES.map((o) => (
                        <Chip key={o.key} on={capStyle === o.key} onClick={() => pick.capStyle(o.key)}>
                          {o.label}
                        </Chip>
                      ))}
                    </Row>
                    <Row label="Place">
                      {CAPTION_POSITIONS.map((o) => (
                        <Chip key={o.key} on={capPos === o.key} onClick={() => pick.capPos(o.key)}>
                          {o.label}
                        </Chip>
                      ))}
                    </Row>
                  </>
                )}
                {flags.stickers && (
                  <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Sticker packs">
                    {[{ key: "classic", label: "Classic" }, ...(recents.length ? [{ key: "recent", label: "Recent" }] : []), ...STICKER_PACKS].map((o) => (
                      <Chip key={o.key} on={packTab === o.key} onClick={() => setPackTab(o.key)}>
                        {o.label}
                      </Chip>
                    ))}
                  </div>
                )}
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  <button type="button" onClick={() => setSticker("")} className={cn("shrink-0 rounded-full px-3 py-1.5 font-semibold", !sticker ? "bg-white text-black" : "bg-white/10")}>
                    No sticker
                  </button>
                  {[
                    ...(flags.stickers && stickerKeyAll(flags.featuredSticker) ? [flags.featuredSticker] : []),
                    ...(!flags.stickers || packTab === "classic" ? SNAP_STICKERS : packTab === "recent" ? recents : (STICKER_PACKS.find((p) => p.key === packTab)?.items ?? SNAP_STICKERS)),
                  ].filter((e, i, arr) => arr.indexOf(e) === i).map((e) => (
                    <button key={e} type="button" onClick={() => pick.sticker(e)} aria-label={`Sticker ${e}`} className={cn("shrink-0 rounded-full px-2.5 py-1 text-base", sticker === e ? "bg-white" : "bg-white/10")}>
                      {e === flags.featuredSticker ? "★" : ""}
                      {e}
                    </button>
                  ))}
                </div>
                {flags.stickers && !!sticker && (
                  <>
                    <Row label="Size">
                      {STICKER_SIZES.map((o) => (
                        <Chip key={o.key} on={stickerSize === o.key} onClick={() => pick.stickerSize(o.key)}>
                          {o.label}
                        </Chip>
                      ))}
                    </Row>
                    <Row label="Corner">
                      {STICKER_CORNERS.map((o) => (
                        <Chip key={o.key} on={stickerCorner === o.key} onClick={() => pick.stickerCorner(o.key)}>
                          {o.label}
                        </Chip>
                      ))}
                    </Row>
                  </>
                )}
                <Row label="Frame">
                  {ALL_OVERLAYS.filter((o) => flags.frames || !PACK_FRAMES.some((f) => f.key === o.key)).map((o) => (
                    <Chip key={o.key} on={overlay === o.key} onClick={() => pick.overlay(o.key)}>
                      {o.key === flags.featuredFrame && o.key !== "none" ? "★ " : ""}
                      {o.label}
                    </Chip>
                  ))}
                </Row>
                {(PACK_FRAMES.some((f) => f.key === overlay && f.tinted) || capStyle === "neon" || capStyle === "outline") && (
                  <Row label="Color">
                    {FRAME_COLORS.map((o) => (
                      <button key={o.key} type="button" aria-label={o.label} onClick={() => pick.frameColor(o.key)} className={cn("size-6 rounded-full ring-offset-2 ring-offset-black", frameColor === o.key ? "ring-2 ring-white" : "")} style={{ background: o.hex }} />
                    ))}
                  </Row>
                )}
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => pick.surprise()} className="font-semibold text-white/80 underline">
                    🎲 Surprise me
                  </button>
                  <button type="button" onClick={() => pick.reset()} className="font-semibold text-white/80 underline">
                    Reset
                  </button>
                </div>
                <p className="text-white/40">Captions, stickers and frames are burned into photos.</p>
              </PanelBox>
            )}
            {panel === "settings" && (
              <PanelBox title="Quality and ratio" onClose={() => setPanel(null)}>
                <Row label="Quality">
                  <Chip on={prefs.autoQuality && !prefs.dataSaver} onClick={() => setPrefs({ autoQuality: true, dataSaver: false })} disabled={recording}>
                    Auto
                  </Chip>
                  {SNAP_QUALITY.map((o) => (
                    <Chip
                      key={o.key}
                      on={!prefs.autoQuality && !prefs.dataSaver && quality === o.key}
                      onClick={() => {
                        setPrefs({ autoQuality: false, dataSaver: false });
                        pick.quality(o.key);
                      }}
                      disabled={recording}
                    >
                      {o.label}
                    </Chip>
                  ))}
                </Row>
                <Row label="Ratio">
                  {SNAP_RATIOS.map((o) => (
                    <Chip key={o.key} on={ratio === o.key} onClick={() => pick.ratio(o.key)} disabled={recording}>
                      {o.label}
                    </Chip>
                  ))}
                </Row>
                <Row label="Selfies">
                  <Chip on={!mirror} onClick={() => pick.mirror(false)}>
                    Natural
                  </Chip>
                  <Chip on={mirror} onClick={() => pick.mirror(true)}>
                    Mirrored
                  </Chip>
                </Row>
                {zoomCaps && !avatarOn && (
                  <Row label="Zoom">
                    <input type="range" min={zoomCaps.min} max={zoomCaps.max} step={zoomCaps.step} value={zoom} onChange={(e) => applyZoom(Number(e.target.value))} className="w-full accent-white" aria-label="Zoom" />
                  </Row>
                )}
                <Row label="Link lasts">
                  {SNAP_EXPIRY.map((o) => (
                    <Chip key={o.label} on={expiry === o.hours} onClick={() => pick.expiry(o.hours)}>
                      {o.label}
                    </Chip>
                  ))}
                </Row>
              </PanelBox>
            )}

            {panel === "pro" && (
              <PanelBox title="Pro tools" onClose={() => setPanel(null)}>
                <Row label="Beauty">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={beauty}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setBeauty(v);
                      store.set("snap.beauty", String(v));
                    }}
                    className="w-full accent-white"
                    aria-label="Skin smoothing"
                  />
                  <span className="shrink-0 text-white/60 tabular-nums">{beauty}%</span>
                </Row>
                <Row label="Look">
                  <Chip
                    on={portrait}
                    onClick={() => {
                      setPortrait(!portrait);
                      store.set("snap.portrait", portrait ? "0" : "1");
                    }}
                  >
                    Portrait blur
                  </Chip>
                  <Chip
                    on={night}
                    onClick={() => {
                      setNight(!night);
                      store.set("snap.night", night ? "0" : "1");
                    }}
                  >
                    <span className="inline-flex items-center gap-1">
                      <Moon className="size-3.5" /> Night boost
                    </span>
                  </Chip>
                  <Chip on={prefs.silentShutter} onClick={() => setPrefs({ silentShutter: !prefs.silentShutter })}>
                    <span className="inline-flex items-center gap-1">
                      <VolumeX className="size-3.5" /> Silent
                    </span>
                  </Chip>
                </Row>
                <Row label="Capture">
                  <Chip on={burst > 0} onClick={() => {
                    const n = nextBurst(burst);
                    setBurst(n);
                    store.set("snap.burst", String(n));
                  }}>
                    Burst {burst ? `${burst}×` : "off"}
                  </Chip>
                  <Chip on={false} onClick={() => void runBooth()}>
                    <span className="inline-flex items-center gap-1">
                      <Film className="size-3.5" /> Photobooth
                    </span>
                  </Chip>
                  <Chip on={voiceShutter} onClick={() => setVoiceShutter((v) => !v)}>
                    <span className="inline-flex items-center gap-1">
                      <Mic className="size-3.5" /> Voice shutter
                    </span>
                  </Chip>
                </Row>
                <Row label="Guides">
                  <Chip
                    on={histOn}
                    onClick={() => {
                      setHistOn(!histOn);
                      store.set("snap.hist", histOn ? "0" : "1");
                    }}
                  >
                    <span className="inline-flex items-center gap-1">
                      <ChartColumn className="size-3.5" /> Histogram
                    </span>
                  </Chip>
                  <Chip on={qrOn} onClick={() => { setQrHit(null); setQrOn((v) => !v); }}>
                    <span className="inline-flex items-center gap-1">
                      <QrCode className="size-3.5" /> QR scan
                    </span>
                  </Chip>
                </Row>
                <div className="space-y-1.5">
                  <div className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Place a sticker">
                    {PLACED_STICKER_EMOJI.map((e) => (
                      <button
                        key={e}
                        type="button"
                        aria-label={`Place sticker ${e}`}
                        onClick={() =>
                          setPlaced((list) =>
                            list.length >= MAX_PLACED_STICKERS
                              ? list
                              : [...list, { id: crypto.randomUUID(), emoji: e, x: 0.3 + 0.14 * (list.length % 4), y: 0.3 + 0.12 * (list.length % 3), size: 0.2 }],
                          )
                        }
                        className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-base"
                      >
                        {e}
                      </button>
                    ))}
                  </div>
                  {placed.length > 0 && (
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="text-white/60">Drag stickers on the preview to place them — they're baked into the photo.</span>
                      <button type="button" onClick={() => setPlaced((list) => list.slice(0, -1))} className="shrink-0 font-semibold text-white/80 underline">
                        Undo
                      </button>
                      <button type="button" onClick={() => setPlaced([])} className="shrink-0 font-semibold text-white/80 underline">
                        Clear
                      </button>
                    </div>
                  )}
                </div>
                <p className="text-white/40">Beauty, Portrait blur and Night boost are baked into photos. Portrait blur is a simulation — the centre stays sharp, the edges soften. Voice shutter needs Chrome or Edge.</p>
              </PanelBox>
            )}

            {!recording && session.length > 0 && (
              <div className="mb-2 flex gap-1.5 overflow-x-auto pb-0.5" aria-label="Captured in this session">
                {session.map((it) => (
                  <span key={it.url} className="relative shrink-0">
                    <button type="button" onClick={() => openSession(it)} aria-label={`View ${it.file.name}`} className="block size-11 overflow-hidden rounded-lg ring-1 ring-white/25">
                      {it.video ? (
                        <video src={it.url} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={it.url} alt="" className="h-full w-full object-cover" />
                      )}
                    </button>
                    <button type="button" onClick={() => removeSession(it)} aria-label="Remove from this session strip" className="absolute -right-1 -top-1 grid size-4 place-items-center rounded-full bg-black/80 text-[9px] font-bold ring-1 ring-white/40">
                      ✕
                    </button>
                  </span>
                ))}
              </div>
            )}

            {!recording && (
              <div className={cn("flex items-center justify-center gap-1 text-xs font-bold", compact ? "mb-1.5" : "mb-3")}>
                {(["photo", "video"] as Mode[]).map((m) => (
                  <button key={m} type="button" onClick={() => setMode(m)} className={cn("inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 capitalize", mode === m ? "bg-white text-black" : "text-white/70")}>
                    {m === "photo" ? <Camera className="size-3.5" /> : <Video className="size-3.5" />}
                    {m}
                  </button>
                ))}
              </div>
            )}

            <div className={cn("flex items-center justify-between", compact ? "mb-1" : "mb-2", prefs.leftHanded && "flex-row-reverse")}>
              <button type="button" onClick={() => setGallery(true)} disabled={recording} aria-label="Gallery" className="grid size-12 place-items-center overflow-hidden rounded-2xl bg-white/10 ring-white/30 hover:bg-white/20 disabled:opacity-40 data-[last]:ring-2" data-last={lastPic ? "" : undefined}>
                {lastPic ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={lastPic} alt="" className="size-full object-cover" />
                ) : (
                  <Images className="size-6" />
                )}
              </button>
              {mode === "photo" ? (
                <button type="button" onClick={shoot} disabled={avatarOn ? !avatarReady : !ready} aria-label={recording ? "Stop recording" : countdown !== null ? "Cancel timer" : trioPrefs.handsFree ? "Start hands-free video" : "Take photo"} className={cn("grid place-items-center rounded-full border-4 transition active:scale-90 disabled:opacity-40", recording ? "border-rose-500" : "border-white", shutterOuter)}>
                  <span className={recording ? "size-7 rounded-md bg-rose-600 transition-all" : cn("rounded-full bg-white", shutterInner)} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={shoot}
                  disabled={avatarOn ? !avatarReady : !ready}
                  aria-label={recording ? "Stop recording" : "Start recording"}
                  className={cn("grid place-items-center rounded-full border-4 border-white transition active:scale-90 disabled:opacity-40", shutterOuter)}
                >
                  <span className={cn("bg-rose-600 transition-all", recording ? "size-7 rounded-md" : cn("rounded-full", shutterInner))} />
                </button>
              )}
              <div className="flex gap-1.5">
                <button type="button" onClick={() => setPanel((p) => (p === "effects" ? null : "effects"))} aria-label="Effects" className={cn("grid size-12 place-items-center rounded-2xl hover:bg-white/20", panel === "effects" || effect !== "none" ? "bg-white text-black" : "bg-white/10")}>
                  <Sparkles className="size-5" />
                </button>
                <button type="button" onClick={() => setPanel((p) => (p === "settings" ? null : "settings"))} aria-label="Quality and ratio" className={cn("grid size-12 place-items-center rounded-2xl hover:bg-white/20", panel === "settings" ? "bg-white text-black" : "bg-white/10")}>
                  <SlidersHorizontal className="size-5" />
                </button>
                <button type="button" onClick={() => setPanel((p) => (p === "lab" ? null : "lab"))} aria-label="Snap Lab" className={cn("grid size-12 place-items-center rounded-2xl hover:bg-white/20", panel === "lab" || trioPrefs.handsFree || trioPrefs.level || trioPrefs.timerSec > 0 ? "bg-white text-black" : "bg-white/10")}>
                  <FlaskConical className="size-5" />
                </button>
              </div>
            </div>
            {prefs.showHints && !compact && (
              <p className="text-center text-[11px] text-white/45">
                {avatarOn ? "Avatar · " : ""}
                {nativeOn ? "Opens the iPhone Camera · " : ""}
                {prefs.dataSaver ? "Data saver" : prefs.autoQuality ? `Auto ${q.label}` : q.label} · {ratioDef.label}
                {effect !== "none" ? ` · ${fx.label}` : ""} · {prefs.autoSave ? "saved to your Nexus Drive" : "not saved until you tap Save"}
              </p>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="relative min-h-0 flex-1 bg-[#0a0a10]">
            {shot.video ? (
              <video src={shot.url || undefined} controls playsInline autoPlay loop className="h-full w-full object-contain" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={shot.url} alt="Your photo" className="h-full w-full object-contain" />
            )}
          </div>
          <div className="relative z-20 space-y-3 px-4 pb-safe-2 pt-3">
            <SnapUploadCard
              phase={phase}
              progress={progress}
              online={isOnline()}
              name={shot.file.name}
              bytes={saved?.vault.bytes ?? shot.file.size}
              length={shot.video && shot.durationMs ? formatDuration(shot.durationMs) : null}
              link={saved?.link}
              message={failMsg}
              onCopy={() => void copyLink()}
              onUpload={() => void begin(shot.file, shot.durationMs)}
              onRetry={() => void (shot.live ? retake() : phase === "queued" ? retrySnap(shotIdRef.current).then(() => save(shot.file, shot.durationMs, geoRef.current)) : save(shot.file, shot.durationMs, geoRef.current))}
            />
            <div className="grid grid-cols-4 gap-2">
              <Act icon={<RotateCcw className="size-5" />} label="Retake" onClick={retake} />
              <Act icon={<Share2 className="size-5" />} label="Share link" onClick={() => void shareSheet()} disabled={!saved} />
              <Act icon={<UserPlus className="size-5" />} label="To a user" onClick={() => setToUser(true)} disabled={!saved} />
              {target && <Act icon={<Send className="size-5" />} label={sendingTo ? "Sending…" : `To @${target.username}`.slice(0, 14)} onClick={() => void sendToTarget()} disabled={!saved || sendingTo} />}
              {!shot.video && <Act icon={<span className="text-lg leading-none">🐾</span>} label="Pet scan" onClick={() => { setPetPhoto(shot.file); setPetOpen(true); }} />}
              {prefs.showDropButton && <Act icon={<Radar className="size-5" />} label="Nexus Drop" onClick={() => setDrop(true)} disabled={!saved} />}
              {chatId ? (
                <Act icon={<Send className="size-5" />} label="Send here" onClick={() => void sendHere(chatId, false)} />
              ) : (
                <Act icon={<Send className="size-5" />} label="To a chat" onClick={() => setPicker(true)} />
              )}
              {onAttach ? (
                <Act
                  icon={<MessageSquarePlus className="size-5" />}
                  label="Add to msg"
                  onClick={() => {
                    void (shot.live ? snapAsFile(saved?.vault as VaultFile) : Promise.resolve(shot.file)).then((f) => {
                      if (!f) return toast("Couldn't load the video. Use Share link instead.", "error");
                      onAttach(f);
                      onClose?.();
                    });
                  }}
                />
              ) : (
                <button type="button" onClick={() => downloadFile(shot.file)} className="grid place-items-center gap-1 rounded-2xl bg-white/10 py-2.5 text-[11px] font-semibold hover:bg-white/20">
                  <Download className="size-5" />
                  Download
                </button>
              )}
              <Act icon={<Info className="size-5" />} label="Details" onClick={() => setDetailsOpen(true)} />
              {!shot.video && !shot.live && <Act icon={<Pencil className="size-5" />} label="Draw & text" onClick={() => setEditOpen(true)} />}
              {!shot.live && <Act icon={<Sparkles className="size-5" />} label={gramBusy === "story" ? "Posting…" : "To Story"} onClick={() => void sendToGram("story")} disabled={!!gramBusy} />}
              {!shot.live && <Act icon={<LayoutGrid className="size-5" />} label={gramBusy === "post" ? "Posting…" : "To Gram"} onClick={() => void sendToGram("post")} disabled={!!gramBusy} />}
              {!shot.live && <Act icon={<Save className="size-5" />} label={driveBusy ? "Saving…" : "To Drive"} onClick={() => void saveCopyToDrive()} disabled={driveBusy} />}
              <Act icon={<Trash2 className="size-5" />} label={delArmed ? "Tap again" : "Delete"} onClick={() => void discard()} disabled={!saved} />
            </div>
          </div>
        </>
      )}

      {detailsOpen && lastMeta && (
        <Sheet title="Capture details" onClose={() => setDetailsOpen(false)}>
          <div className="space-y-1.5 px-4 py-3">
            {captureDetails(lastMeta).map((r) => (
              <div key={r.label} className="flex items-baseline justify-between gap-4 text-sm">
                <span className="shrink-0 text-white/50">{r.label}</span>
                <span className="min-w-0 truncate font-semibold">{r.value}</span>
              </div>
            ))}
            <p className="pt-2 text-xs leading-relaxed text-white/40">
              What Snap knows from this device — phone-style EXIF isn't embedded. When location tags are on, the place is kept in the file's Drive note instead.
            </p>
          </div>
        </Sheet>
      )}
      {editOpen && shot && !shot.video && !shot.live && <SnapEdit file={shot.file} onClose={() => setEditOpen(false)} onApply={applyEdit} />}
      {qrHit &&
        (() => {
          const a = qrAction(qrHit);
          return (
            <Sheet title="QR code scanned" onClose={() => setQrHit(null)}>
              <div className="space-y-3 px-4 py-3">
                <p className="break-all rounded-xl bg-white/5 px-3 py-2 text-sm">{a.text}</p>
                <div className="flex flex-wrap gap-2">
                  {a.href && (
                    <a href={a.href} target={a.kind === "url" ? "_blank" : undefined} rel="noreferrer" className="rounded-full bg-white px-4 py-2 text-sm font-bold text-black">
                      {a.label}
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => void copyText(a.text).then((ok) => toast(ok ? "Copied" : a.text, "success"))}
                    className="rounded-full bg-white/15 px-4 py-2 text-sm font-bold"
                  >
                    {a.href ? "Copy instead" : a.label}
                  </button>
                </div>
                <p className="text-xs text-white/40">Check links before opening them — a QR code can point anywhere.</p>
              </div>
            </Sheet>
          );
        })()}

      {picker && (
        <Sheet title="Send to…" onClose={() => setPicker(false)}>
          {chats.length === 0 && <p className="p-4 text-sm text-white/60">No chats yet.</p>}
          {chats.map((c) => (
            <div key={c.id} className="flex items-center gap-2 border-b border-white/10 px-4 py-3">
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{conversationTitle(state, c.id) || "Chat"}</span>
              <button type="button" onClick={() => void sendHere(c.id, false)} className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-black">
                {shot?.video ? "Video" : "Photo"}
              </button>
              <button type="button" disabled={!saved} onClick={() => void sendHere(c.id, true)} className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold disabled:opacity-40">
                <Link2 className="size-3.5" /> Link
              </button>
            </div>
          ))}
        </Sheet>
      )}
      {toUser && saved && <SnapShareSheet file={saved.vault} expiry={expiry} onClose={() => setToUser(false)} />}
      {drop && saved && shot && <SnapDrop file={saved.vault} expiry={expiry} getFile={async () => {
        const f = shot.live ? await snapAsFile(saved.vault) : shot.file;
        if (!f) throw new Error("Couldn't load the video.");
        return f;
      }} onClose={() => setDrop(false)} />}
      {screenLight && <div className="pointer-events-none absolute inset-0 z-[45] bg-white" />}
      {editor && (
        <SnapAvatarEditor
          cfg={avCfg}
          onCfg={setAvOverride}
          scene={scene}
          onScene={pick.scene}
          hasImage={!!bg}
          onImage={(f) => void pickBgImage(f)}
          onClearImage={clearBgImage}
          onOpenStudio={onClose ? () => (onClose(), openModal("settings", "vavatar")) : undefined}
          onClose={() => setEditor(false)}
        />
      )}
      {asking && account && <SnapAsk siteRole={myProfile?.site_role} key={account} initial={shot && !shot.live ? shot.file : null} account={account} onClose={() => setAsking(false)} />}
      {settings && <SnapSettings onClose={() => setSettings(false)} />}
      {liveOpen && <SnapLive onClose={() => setLiveOpen(false)} />}
      {petOpen && (
        <div className="absolute inset-0 z-50 bg-[#0e1226]">
          <NexusPet initialPhoto={petPhoto} onBack={() => setPetOpen(false)} />
        </div>
      )}
      {!shot && !recording && !avatarOn && (
        <div className="pointer-events-none absolute inset-x-3 z-30 space-y-2" style={{ top: "calc(env(safe-area-inset-top) + 64px)" }}>
          <AutoTip tip={tip} enabled={prefs.showHints && !panel && !profileOpen && !peopleOpen && !tipsOpen && !settings && !songOpen && !song} onMore={() => setTipsOpen(true)} />
          <CameraNudge />
        </div>
      )}
      {tipsOpen && <TipsSheet initial={tip.key} onClose={() => setTipsOpen(false)} />}
      {profileOpen && <SnapProfile onClose={() => setProfileOpen(false)} />}
      {peopleOpen && (
        <SnapPeople
          current={target}
          onClose={() => setPeopleOpen(false)}
          onPick={(u) => {
            setTarget(u);
            setPeopleOpen(false);
            toast(`Your next Snap goes to @${u.username}`);
          }}
        />
      )}
      {voice && <SnapVoice onClose={() => setVoice(false)} chatId={chatId} />}
      {songOpen && (
        <SongSheet
          maxVideoSec={prefs.maxVideoSec}
          first={songFirst}
          onClose={() => {
            setSongOpen(false);
            setSongFirst(null);
          }}
          onUse={(x) => {
            setSong(x);
            setSongOpen(false);
            setSongFirst(null);
          }}
        />
      )}
      {gallery && <SnapGallery onClose={() => setGallery(false)} expiry={expiry} chatId={chatId} onAttachFile={onAttach ? attachAndClose : undefined} />}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="w-16 shrink-0 text-white/50">{label}</span>
      <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function Chip({ on, onClick, disabled, children }: { on: boolean; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={cn("rounded-full px-2.5 py-1 font-semibold disabled:opacity-40", on ? "bg-white text-black" : "bg-white/10 text-white/80")}>
      {children}
    </button>
  );
}

function Tool({ label, on, onClick, children }: { label: string; on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} aria-pressed={on} className={cn("grid size-10 place-items-center rounded-full backdrop-blur max-[380px]:size-9", on ? "bg-white text-black" : "bg-black/45 text-white hover:bg-black/60")}>
      {children}
    </button>
  );
}

/** what the photo will look like: the classic look is plain CSS; anything from the Snap Pack is drawn by the same code that burns it in */
function PreviewDeco({ deco, grid }: { deco: DecoAll; grid: GridStyle | null }) {
  const { overlay, sticker } = deco;
  const cap = cleanCaption(deco.caption);
  const pack = usesPack(deco);
  return (
    <div className="pointer-events-none absolute inset-0">
      {grid && <div className="absolute inset-0 opacity-40" style={{ backgroundImage: gridImage(grid) }} />}
      {pack ? (
        <PackCanvas deco={deco} />
      ) : (
        <>
          {(overlay === "vignette" || overlay === "film") && <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,.5) 100%)" }} />}
          {overlay === "polaroid" && (
            <>
              <div className="absolute inset-x-0 top-0 h-[4.5%] bg-[#f6f3ec]" />
              <div className="absolute inset-y-0 left-0 w-[4.5%] bg-[#f6f3ec]" />
              <div className="absolute inset-y-0 right-0 w-[4.5%] bg-[#f6f3ec]" />
              <div className="absolute inset-x-0 bottom-0 h-[15%] bg-[#f6f3ec]" />
            </>
          )}
          {overlay === "date" && <span className="absolute bottom-3 right-4 font-mono text-sm font-bold text-[#ff9a1f]" style={{ textShadow: "0 0 6px rgba(255,120,0,.9)" }}>{stampText(new Date())}</span>}
          {sticker && <span className="absolute right-[10%] top-[12%] rotate-12 text-5xl">{sticker}</span>}
          {cap && <div className="absolute inset-x-0 top-[76%] bg-black/60 px-2 py-1.5 text-center text-sm font-bold">{cap}</div>}
        </>
      )}
    </div>
  );
}

function PackCanvas({ deco }: { deco: DecoAll }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = [deco.overlay, deco.caption, deco.sticker, deco.frameColor, deco.capStyle, deco.capPos, deco.stickerSize, deco.stickerCorner, deco.watermark].join("|");
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const draw = () => {
      const r = c.getBoundingClientRect();
      const k = Math.min(2, window.devicePixelRatio || 1);
      c.width = Math.max(1, Math.round(r.width * k));
      c.height = Math.max(1, Math.round(r.height * k));
      const g = c.getContext("2d");
      if (!g) return;
      g.clearRect(0, 0, c.width, c.height);
      decorateAll(g, c.width, c.height, { ...deco, when: new Date() });
    };
    draw();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(draw) : null;
    ro?.observe(c);
    return () => ro?.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return <canvas ref={ref} className="absolute inset-0 size-full" data-testid="pack-preview" />;
}

/** Live RGB histogram over the preview, redrawn a few times a second from a tiny copy of the frame. */
function Histogram({ videoRef, active }: { videoRef: React.RefObject<HTMLVideoElement | null>; active: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [hint, setHint] = useState("");
  useEffect(() => {
    if (!active) return;
    const tiny = document.createElement("canvas");
    tiny.width = 96;
    tiny.height = 54;
    const tc = tiny.getContext("2d", { willReadFrequently: true });
    if (!tc) return;
    let dead = false;
    const iv = setInterval(() => {
      const v = videoRef.current;
      const out = ref.current;
      if (!v || !v.videoWidth || !out || dead) return;
      tc.drawImage(v, 0, 0, tiny.width, tiny.height);
      let img: ImageData;
      try {
        img = tc.getImageData(0, 0, tiny.width, tiny.height);
      } catch {
        return;
      }
      const hst = histogramBins(img.data);
      const g = out.getContext("2d");
      if (!g) return;
      g.clearRect(0, 0, out.width, out.height);
      const bw = out.width / hst.r.length;
      const draw = (arr: number[], color: string) => {
        g.fillStyle = color;
        arr.forEach((val, i) => {
          const bh = val * (out.height - 3);
          if (bh > 0.5) g.fillRect(i * bw, out.height - bh, Math.ceil(bw), bh);
        });
      };
      g.globalCompositeOperation = "lighter";
      draw(hst.r, "rgba(255,70,70,.55)");
      draw(hst.g, "rgba(70,255,130,.45)");
      draw(hst.b, "rgba(90,150,255,.55)");
      g.globalCompositeOperation = "source-over";
      setHint(exposureHint(meanLuminance(img.data)));
    }, 300);
    return () => {
      dead = true;
      clearInterval(iv);
    };
  }, [active, videoRef]);
  return (
    <div className="absolute bottom-2 left-2 z-[6] rounded-lg bg-black/55 p-1.5 backdrop-blur">
      <canvas ref={ref} width={96} height={40} className="block" aria-label="Live histogram" />
      {hint && <div className="mt-0.5 max-w-[130px] text-[9px] font-semibold leading-tight text-amber-300">{hint}</div>}
    </div>
  );
}

const line = (dir: "right" | "bottom", at: number) => `linear-gradient(to ${dir}, transparent ${at - 0.15}%, #fff ${at}%, transparent ${at + 0.15}%)`;

/** CSS background for each grid style (thirds, centre cross, golden ratio, diagonals) */
function gridImage(style: GridStyle): string {
  switch (style) {
    case "center":
      return [line("right", 50), line("bottom", 50)].join(",");
    case "golden":
      return [line("right", 38.2), line("right", 61.8), line("bottom", 38.2), line("bottom", 61.8)].join(",");
    case "diagonal":
      return "linear-gradient(to top right, transparent 49.8%, #fff 50%, transparent 50.2%), linear-gradient(to bottom right, transparent 49.8%, #fff 50%, transparent 50.2%)";
    default:
      return [line("right", 33.3), line("right", 66.6), line("bottom", 33.3), line("bottom", 66.6)].join(",");
  }
}
