import { ArrayBufferTarget, Muxer } from 'mp4-muxer';

const SAMPLE_RATE = 48000;
const AUDIO_FRAMES = 1024;
const FADE_OUT_SECONDS = 2.5;
const KEYFRAME_SECONDS = 2;
const VIDEO_CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028'];

const abortError = () => new DOMException('Cancelled', 'AbortError');
const nextTick = () => new Promise((resolve) => setTimeout(resolve, 0));

export const canEncodeFast = () => typeof window !== 'undefined' && 'VideoEncoder' in window && 'VideoFrame' in window && typeof OffscreenCanvas !== 'undefined';

async function pickVideoConfig(width, height, fps) {
  const bitrate = Math.round(width * height * fps * 0.11); // ~6.8 Mbps at 1080p30
  for (const codec of VIDEO_CODECS) {
    const config = { codec, width, height, bitrate, framerate: fps, avc: { format: 'avc' } };
    try {
      const { supported } = await VideoEncoder.isConfigSupported(config);
      if (supported) return config;
    } catch {
      // try the next profile
    }
  }
  return null;
}

async function pickAudioConfig() {
  if (!('AudioEncoder' in window)) return null;
  const options = [
    { config: { codec: 'mp4a.40.2', sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: 160000 }, mux: 'aac' },
    { config: { codec: 'opus', sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: 160000 }, mux: 'opus' },
  ];
  for (const option of options) {
    try {
      const { supported } = await AudioEncoder.isConfigSupported(option.config);
      if (supported) return option;
    } catch {
      // try the next codec
    }
  }
  return null;
}

/** The song, cut to the video's length at 48 kHz stereo, fading out at the end. */
export async function prepareSoundtrack(buffer, duration) {
  const length = Math.ceil(duration * SAMPLE_RATE);
  const context = new OfflineAudioContext(2, length, SAMPLE_RATE);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = duration > buffer.duration; // a hand-picked edit can outlast the song
  const gain = context.createGain();
  gain.gain.setValueAtTime(0, 0);
  gain.gain.linearRampToValueAtTime(1, 0.15);
  const fadeStart = Math.max(0.2, duration - FADE_OUT_SECONDS);
  gain.gain.setValueAtTime(1, fadeStart);
  gain.gain.linearRampToValueAtTime(0, duration);
  source.connect(gain).connect(context.destination);
  source.start(0);
  return context.startRendering();
}

/**
 * Render every frame and encode an MP4 with the browser's video encoder (much faster than real time).
 * @returns {Promise<{ blob: Blob, extension: string, width: number, height: number }>}
 */
export async function encodeFast({ timeline, renderer, soundtrack, onProgress, signal }) {
  const { fps, duration } = timeline;
  let { width, height } = timeline;
  let videoConfig = await pickVideoConfig(width, height, fps);
  if (!videoConfig) {
    // Some devices can't encode 1080p; fall back to 720p.
    width = Math.round((width * 2) / 3 / 2) * 2;
    height = Math.round((height * 2) / 3 / 2) * 2;
    videoConfig = await pickVideoConfig(width, height, fps);
  }
  if (!videoConfig) throw new Error('This browser can’t create MP4 video.');
  const audio = soundtrack ? await pickAudioConfig() : null;

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width, height, frameRate: fps },
    ...(audio ? { audio: { codec: audio.mux, sampleRate: SAMPLE_RATE, numberOfChannels: 2 } } : {}),
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  let failure = null;
  const videoEncoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (error) => (failure = error) });
  videoEncoder.configure(videoConfig);

  const canvas = new OffscreenCanvas(timeline.width, timeline.height);
  const ctx = canvas.getContext('2d');
  const output = width === timeline.width ? null : new OffscreenCanvas(width, height);
  const outputCtx = output?.getContext('2d');
  const totalFrames = Math.ceil(duration * fps);
  const frameDuration = 1e6 / fps;

  try {
    for (let i = 0; i < totalFrames; i += 1) {
      if (signal?.aborted) throw abortError();
      if (failure) throw failure;
      const t = i / fps;
      await renderer.prepareFrame(t);
      renderer.draw(ctx, t);
      let frameSource = canvas;
      if (output) {
        outputCtx.drawImage(canvas, 0, 0, width, height);
        frameSource = output;
      }
      const frame = new VideoFrame(frameSource, { timestamp: Math.round(i * frameDuration), duration: Math.round(frameDuration) });
      videoEncoder.encode(frame, { keyFrame: i % (fps * KEYFRAME_SECONDS) === 0 });
      frame.close();
      while (videoEncoder.encodeQueueSize > 6) {
        await new Promise((resolve) => videoEncoder.addEventListener('dequeue', resolve, { once: true }));
      }
      if (i % 8 === 0) {
        onProgress?.(i / totalFrames);
        await nextTick(); // keep the page responsive
      }
    }
    await videoEncoder.flush();
    if (failure) throw failure;

    if (audio) {
      const audioEncoder = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (error) => (failure = error) });
      audioEncoder.configure(audio.config);
      const left = soundtrack.getChannelData(0);
      const right = soundtrack.numberOfChannels > 1 ? soundtrack.getChannelData(1) : left;
      for (let offset = 0; offset < soundtrack.length; offset += AUDIO_FRAMES) {
        if (signal?.aborted) throw abortError();
        const frames = Math.min(AUDIO_FRAMES, soundtrack.length - offset);
        const data = new Float32Array(frames * 2);
        data.set(left.subarray(offset, offset + frames), 0);
        data.set(right.subarray(offset, offset + frames), frames);
        const audioData = new AudioData({ format: 'f32-planar', sampleRate: SAMPLE_RATE, numberOfFrames: frames, numberOfChannels: 2, timestamp: Math.round((offset / SAMPLE_RATE) * 1e6), data });
        audioEncoder.encode(audioData);
        audioData.close();
      }
      await audioEncoder.flush();
      audioEncoder.close();
      if (failure) throw failure;
    }
  } finally {
    if (videoEncoder.state !== 'closed') videoEncoder.close();
  }

  muxer.finalize();
  onProgress?.(1);
  return { blob: new Blob([target.buffer], { type: 'video/mp4' }), extension: 'mp4', width, height };
}

/**
 * Fallback for browsers without the fast encoder: play the video into a recorder in real time.
 * The tab has to stay open and visible until it finishes.
 */
export async function recordRealtime({ timeline, renderer, soundtrack, onProgress, signal }) {
  const { width, height, fps, duration } = timeline;
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const ctx = canvas.getContext('2d');
  const stream = canvas.captureStream(fps);
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const audioContext = new AudioCtx();
  if (soundtrack) {
    const destination = audioContext.createMediaStreamDestination();
    const source = audioContext.createBufferSource();
    source.buffer = soundtrack;
    source.connect(destination);
    destination.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
    renderer.audioSource = source;
  }
  const mimeType = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find((type) => window.MediaRecorder?.isTypeSupported(type));
  if (!mimeType) throw new Error('This browser can’t record video.');
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8_000_000 });
  const chunks = [];
  recorder.ondataavailable = (event) => event.data.size && chunks.push(event.data);

  await renderer.prepareFrame(0);
  renderer.draw(ctx, 0);
  const finished = new Promise((resolve) => (recorder.onstop = resolve));
  recorder.start(1000);
  const startAt = audioContext.currentTime + 0.1;
  renderer.audioSource?.start(startAt);

  await new Promise((resolve, reject) => {
    const tick = () => {
      if (signal?.aborted) {
        reject(abortError());
        return;
      }
      const t = Math.max(0, audioContext.currentTime - startAt);
      renderer.ensure(t + 1.5, 3); // load ahead without waiting
      renderer.syncClips(Math.min(t, duration), true);
      renderer.draw(ctx, Math.min(t, duration));
      onProgress?.(Math.min(1, t / duration));
      if (t >= duration) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }).finally(() => {
    if (recorder.state !== 'inactive') recorder.stop();
    renderer.syncClips(0, null);
    renderer.audioSource?.stop?.();
    audioContext.close?.();
  });
  await finished;
  const type = mimeType.split(';')[0];
  return { blob: new Blob(chunks, { type }), extension: type === 'video/mp4' ? 'mp4' : 'webm', width, height };
}
