import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { KidLook } from './look';

const URL = 'https://fcnabeudhdlugruqzezn.supabase.co';
const KEY = 'sb_publishable_ecL4KcIP0BqzxZeqJ4gLAA_YPT3ogtk';

export const nexus = createClient(URL, KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newRoomCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ALPHA[b % ALPHA.length]).join('');

export type RemoteKid = {
  id: string;
  name: string;
  x: number;
  y: number;
  zone: string;
  facing: number;
  look: KidLook;
};

export type ChatLine = { id: string; name: string; text: string; at: number };

type Signal = { from: string; to: string; kind: 'offer' | 'answer' | 'ice'; data: unknown };

export class OnlineRoom {
  code = '';
  me = '';
  status: 'off' | 'connecting' | 'live' | 'error' = 'off';
  remotes: RemoteKid[] = [];
  chat: ChatLine[] = [];
  micOn = false;
  nexusName = '';
  error = '';
  private client: SupabaseClient = nexus;
  private channel: ReturnType<SupabaseClient['channel']> | null = null;
  private joined = 0;
  private pcs = new Map<string, RTCPeerConnection>();
  private local: MediaStream | null = null;
  private audio = new Map<string, HTMLAudioElement>();
  private lastPose = 0;

  async refreshAccount() {
    const { data } = await this.client.auth.getSession();
    const user = data.session?.user;
    this.nexusName = user?.email || user?.phone || '';
    return this.nexusName;
  }

  async signIn(email: string, password: string) {
    this.error = '';
    const { error } = await this.client.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      this.error = error.message;
      return false;
    }
    await this.refreshAccount();
    return true;
  }

  async signOut() {
    await this.client.auth.signOut();
    this.nexusName = '';
  }

  async friendRequest(username: string) {
    this.error = '';
    const { data, error } = await this.client.rpc('send_friend_request', { p_username: username.trim() });
    if (error) {
      this.error = error.message;
      return error.message;
    }
    return String(data || 'sent');
  }

  async inviteFriend(username: string, code: string) {
    this.error = '';
    const { data: rows, error } = await this.client.from('profiles').select('id,username').ilike('username', username.trim()).limit(1);
    if (error || !rows?.length) {
      this.error = error?.message || 'No Nexus profile with that name.';
      return false;
    }
    const ins = await this.client.from('game_invites').insert({ to_id: rows[0].id, game: 'southpark', code });
    if (ins.error) {
      this.error = 'Friend request works. The Nexus game popup does not list this game yet, so share the room code in chat.';
      return false;
    }
    return true;
  }

  async host(name: string, look: KidLook) {
    return this.join(newRoomCode(), name, look);
  }

  async join(code: string, name: string, look: KidLook) {
    this.leave();
    this.code = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    this.me = crypto.randomUUID();
    this.joined = Date.now();
    this.status = 'connecting';
    this.remotes = [];
    const ch = this.client.channel(`southpark-${this.code}`, {
      config: { broadcast: { self: false, ack: false }, presence: { key: this.me } }
    });
    this.channel = ch;
    ch.on('presence', { event: 'sync' }, () => this.syncPresence(ch))
      .on('broadcast', { event: 'pose' }, ({ payload }) => this.onPose(payload as RemoteKid))
      .on('broadcast', { event: 'chat' }, ({ payload }) => {
        const line = payload as ChatLine;
        if (!line?.text || line.id === this.me) return;
        this.chat.push(line);
        this.chat = this.chat.slice(-40);
      })
      .on('broadcast', { event: 'sig' }, ({ payload }) => void this.onSignal(payload as Signal))
      .subscribe(async (state) => {
        if (state === 'SUBSCRIBED') {
          this.status = 'live';
          await ch.track({ name, joined: this.joined, look });
        } else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT') this.status = 'error';
      });
    return this.code;
  }

  private syncPresence(ch: NonNullable<OnlineRoom['channel']>) {
    const state = ch.presenceState() as Record<string, { name?: string; joined?: number; look?: KidLook }[]>;
    const ids = new Set(Object.keys(state));
    this.remotes = this.remotes.filter((r) => ids.has(r.id));
    for (const [id, metas] of Object.entries(state)) {
      if (id === this.me) continue;
      const meta = metas[0];
      let row = this.remotes.find((r) => r.id === id);
      if (!row) {
        row = { id, name: meta?.name || 'Kid', x: 400, y: 700, zone: 'neighborhood', facing: 1, look: meta?.look as KidLook };
        this.remotes.push(row);
        if (this.joined <= (meta?.joined || 0)) void this.offer(id);
      }
      row.name = meta?.name || row.name;
      if (meta?.look) row.look = meta.look;
    }
  }

  sendPose(partial: Omit<RemoteKid, 'id' | 'name' | 'look'> & { name: string; look: KidLook }) {
    if (this.status !== 'live' || !this.channel) return;
    const now = performance.now();
    if (now - this.lastPose < 120) return;
    this.lastPose = now;
    void this.channel.send({ type: 'broadcast', event: 'pose', payload: { ...partial, id: this.me } });
  }

  say(name: string, text: string) {
    const line: ChatLine = { id: this.me, name, text: text.slice(0, 180), at: Date.now() };
    this.chat.push(line);
    this.chat = this.chat.slice(-40);
    if (this.channel && this.status === 'live') void this.channel.send({ type: 'broadcast', event: 'chat', payload: line });
  }

  private onPose(p: RemoteKid) {
    if (!p?.id || p.id === this.me) return;
    const row = this.remotes.find((r) => r.id === p.id);
    if (!row) this.remotes.push(p);
    else Object.assign(row, p);
  }

  async toggleMic() {
    if (this.micOn) {
      this.local?.getTracks().forEach((t) => t.stop());
      this.local = null;
      this.micOn = false;
      return;
    }
    this.local = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    this.micOn = true;
    for (const id of this.remotes.map((r) => r.id)) {
      const pc = this.pcs.get(id);
      if (pc) this.local.getTracks().forEach((t) => pc.addTrack(t, this.local!));
    }
  }

  private async offer(id: string) {
    const pc = this.peer(id);
    if (this.local) this.local.getTracks().forEach((t) => pc.addTrack(t, this.local!));
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.signal(id, 'offer', offer);
  }

  private peer(id: string) {
    let pc = this.pcs.get(id);
    if (pc) return pc;
    pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    this.pcs.set(id, pc);
    pc.onicecandidate = (ev) => {
      if (ev.candidate) this.signal(id, 'ice', ev.candidate);
    };
    pc.ontrack = (ev) => {
      let el = this.audio.get(id);
      if (!el) {
        el = new Audio();
        el.autoplay = true;
        this.audio.set(id, el);
      }
      el.srcObject = ev.streams[0];
    };
    return pc;
  }

  private signal(to: string, kind: Signal['kind'], data: unknown) {
    if (!this.channel) return;
    void this.channel.send({ type: 'broadcast', event: 'sig', payload: { from: this.me, to, kind, data } });
  }

  private async onSignal(msg: Signal) {
    if (!msg || msg.to !== this.me || msg.from === this.me) return;
    const pc = this.peer(msg.from);
    if (msg.kind === 'offer') {
      await pc.setRemoteDescription(msg.data as RTCSessionDescriptionInit);
      if (this.local) this.local.getTracks().forEach((t) => pc.addTrack(t, this.local!));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.signal(msg.from, 'answer', answer);
    } else if (msg.kind === 'answer') {
      await pc.setRemoteDescription(msg.data as RTCSessionDescriptionInit);
    } else if (msg.kind === 'ice') {
      try {
        await pc.addIceCandidate(msg.data as RTCIceCandidateInit);
      } catch {
        /* candidate can arrive early */
      }
    }
  }

  leave() {
    this.local?.getTracks().forEach((t) => t.stop());
    this.local = null;
    this.micOn = false;
    this.pcs.forEach((pc) => pc.close());
    this.pcs.clear();
    this.audio.forEach((el) => {
      el.srcObject = null;
    });
    this.audio.clear();
    if (this.channel) void this.client.removeChannel(this.channel);
    this.channel = null;
    this.status = 'off';
    this.remotes = [];
    this.code = '';
  }
}

export const online = new OnlineRoom();
