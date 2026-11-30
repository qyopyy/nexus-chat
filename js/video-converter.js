// MOV/MKV/AVI → MP4. A job is "Ready" only after a new file exists.
import { store, showToast } from './store.js';

const CONTAINER = /\.(mov|mkv|avi|m4v)$/i;

export function transcodePlan(name, type = '') {
  const safe = (name || 'video').trim() || 'video';
  const needs = CONTAINER.test(safe) || /quicktime|matroska|x-msvideo|hevc|hvc1/i.test(type);
  const base = safe.replace(/\.[^.]+$/, '') || 'video';
  return { needs, outputName: needs ? `${base}.mp4` : safe };
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function sizeOf(file) {
  return `${(file.size / (1024 * 1024) || 0).toFixed(1)} MB`;
}

function pickMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  const options = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return options.find((mime) => MediaRecorder.isTypeSupported(mime)) ?? '';
}

function loadVideo(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = url;
    let settled = false;
    const fail = (message) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      reject(new Error(message));
    };
    video.onloadeddata = () => {
      if (settled) return;
      settled = true;
      resolve({ video, url });
    };
    video.onerror = () => fail('This browser cannot decode that file. MOV usually works; MKV often needs a computer.');
    setTimeout(() => fail('Timed out reading the video'), 12000);
  });
}

async function encodeToMp4(file, outputName, onStatus) {
  const mime = pickMime();
  if (!mime) throw new Error('This browser cannot record a new MP4.');
  onStatus?.('Reading…');
  const { video, url } = await loadVideo(file);
  const width = Math.max(2, video.videoWidth || 640);
  const height = Math.max(2, video.videoHeight || 360);
  const canvas = document.createElement('canvas');
  canvas.width = width - (width % 2);
  canvas.height = height - (height % 2);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not draw the video.');
  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_500_000 });
  const chunks = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  const done = new Promise((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => reject(new Error('Recording the MP4 failed'));
  });
  onStatus?.('Converting…');
  recorder.start(1000);
  await video.play();
  await new Promise((resolve, reject) => {
    const draw = () => {
      if (video.ended || video.paused) return resolve();
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      requestAnimationFrame(draw);
    };
    video.onended = () => resolve();
    video.onerror = () => reject(new Error('Playback stopped before the file finished'));
    draw();
  });
  if (recorder.state !== 'inactive') recorder.stop();
  stream.getTracks().forEach((track) => track.stop());
  await done;
  URL.revokeObjectURL(url);
  const blob = new Blob(chunks, { type: mime });
  if (!blob.size) throw new Error('The conversion produced an empty file.');
  const ext = mime.includes('webm') ? 'webm' : 'mp4';
  const name = ext === 'mp4' ? outputName : outputName.replace(/\.mp4$/i, '.webm');
  return new File([blob], name, { type: mime });
}

export async function transcodeVideoAttachment(file, onComplete) {
  const plan = transcodePlan(file.name, file.type);
  const id = `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const base = {
    id,
    sourceName: file.name,
    outputName: plan.outputName,
    codec: plan.needs ? 'H.264 / AAC when the browser can record MP4' : 'Original',
    status: plan.needs ? 'Reading…' : 'Kept original',
    size: sizeOf(file),
    downloadUrl: '',
  };
  store.addConversionJob(base);
  if (!plan.needs) {
    onComplete?.(file);
    return { file, converted: false };
  }
  try {
    const out = await encodeToMp4(file, plan.outputName, (status) => store.patchConversionJob(id, { status }));
    const downloadUrl = URL.createObjectURL(out);
    store.patchConversionJob(id, { status: 'Ready', outputName: out.name, size: sizeOf(out), downloadUrl });
    showToast(`Converted ${file.name} → ${out.name}`);
    onComplete?.(out);
    return { file: out, converted: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not convert that video';
    store.patchConversionJob(id, { status: 'Failed', codec: message });
    showToast(message);
    throw error;
  }
}

export function renderVideoConverter(container) {
  const { conversionJobs } = store.state;
  container.innerHTML = `
    <div class="max-w-4xl mx-auto space-y-5">
      <div class="bg-[#0f1320] border border-slate-800 rounded-2xl p-5 flex items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-bold text-white">MOV / MKV → MP4</h2>
          <p class="text-xs text-slate-400 mt-1">Re-encodes a file in this browser. A job stays unfinished until a downloadable file exists. MKV only works when the browser can play it.</p>
        </div>
        <label class="cursor-pointer px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shrink-0">
          Select a video
          <input id="converter-file-input" type="file" accept=".mov,.mkv,.avi,.m4v,.mp4,video/*" class="hidden" />
        </label>
      </div>
      <div class="bg-[#0b0e17] border border-slate-800 rounded-2xl p-4 space-y-2.5">
        <h3 class="text-xs font-bold uppercase tracking-wider text-slate-400">Transcode queue</h3>
        ${
          conversionJobs.length
            ? conversionJobs
                .map(
                  (job) => `
          <div class="bg-slate-900/80 border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-3 text-xs">
            <div class="min-w-0">
              <span class="text-slate-400 mr-2 font-mono">${esc(job.sourceName)}</span>
              <span class="text-emerald-400 font-bold font-mono">→ ${esc(job.outputName)}</span>
              <p class="text-[11px] text-slate-500 mt-0.5">${esc(job.codec)} · ${esc(job.size)}</p>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              ${job.downloadUrl ? `<a href="${esc(job.downloadUrl)}" download="${esc(job.outputName)}" class="px-2.5 py-1 rounded-full bg-indigo-500/20 text-indigo-200">Download</a>` : ''}
              <span class="px-2.5 py-1 rounded-full bg-slate-800 text-slate-200 font-mono text-[10px]">${esc(job.status)}</span>
            </div>
          </div>`
                )
                .join('')
            : '<p class="text-xs text-slate-500">No videos yet.</p>'
        }
      </div>
    </div>
  `;

  container.querySelector('#converter-file-input')?.addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    void transcodeVideoAttachment(file).catch(() => undefined);
  });
}
