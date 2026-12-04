/**
 * ffmpeg render half of the pipeline.
 *
 * Two jobs share one engine:
 *   - clip:  concatenate several shot videos into one deliverable clip
 *   - final: same concatenation plus dialogue mix, burned/sidecar subtitles and
 *            loudness normalisation for the episode master
 *
 * Everything runs through spawn() with an argument array — no shell, so Chinese
 * paths and quotes are safe. Failures keep the last stderr lines, which are the
 * only useful part when a phone-side ffmpeg refuses a filter.
 */
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { arr, num, round1, str } from './store.js';

function lastLines(text, n) {
  const lines = String(text || '').split('\n').filter((x) => x.trim());
  return lines.slice(-n).join('\n');
}

function runCapture(bin, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout: timeoutMs || 15000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) { reject(new Error(String(stderr || err.message || err).slice(0, 800))); return; }
      resolve(String(stdout || ''));
    });
  });
}

function run(bin, args, opts) {
  const o = opts || {};
  const timeout = num(o.timeoutMs, 30 * 60 * 1000);
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(bin, args, { cwd: o.cwd || undefined, stdio: ['ignore', 'ignore', 'pipe'] });
    } catch (e) {
      reject(new Error('无法启动 ' + bin + '：' + ((e && e.message) || e)));
      return;
    }
    let stderr = '';
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      try { child.kill('SIGKILL'); } catch { /* 忽略 */ }
      reject(new Error(bin + ' 超时（' + Math.round(timeout / 1000) + ' 秒）'));
    }, timeout);
    child.stderr.on('data', (chunk) => {
      stderr = (stderr + chunk.toString()).slice(-12000);
      if (o.onStderr) { try { o.onStderr(stderr); } catch { /* 忽略进度回调异常 */ } }
    });
    child.on('error', (e) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      reject(new Error('无法运行 ' + bin + '：' + ((e && e.message) || e)));
    });
    child.on('close', (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (code === 0) resolve(stderr);
      else reject(new Error(bin + ' 失败（退出码 ' + code + '）：\n' + lastLines(stderr, 8)));
    });
  });
}

/** Probe one media file. Never throws — a missing ffprobe just yields zeros. */
export async function probeMedia(file, ffprobe) {
  const bin = str(ffprobe) || 'ffprobe';
  try {
    const out = await runCapture(bin, [
      '-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', String(file),
    ], 20000);
    const json = JSON.parse(out);
    const streams = arr(json.streams);
    return {
      duration: round1(num(json.format && json.format.duration, 0)),
      hasAudio: streams.some((s) => s.codec_type === 'audio'),
      hasVideo: streams.some((s) => s.codec_type === 'video'),
    };
  } catch {
    return { duration: 0, hasAudio: false, hasVideo: false };
  }
}

export async function checkTools(render) {
  const r = render || {};
  const out = {};
  const pairs = [['ffmpeg', str(r.ffmpeg) || 'ffmpeg'], ['ffprobe', str(r.ffprobe) || 'ffprobe']];
  for (const [key, bin] of pairs) {
    try {
      const text = await runCapture(bin, ['-version'], 10000);
      const first = String(text).split('\n')[0].trim();
      out[key] = { ok: true, bin, version: first.slice(0, 160) };
    } catch (e) {
      out[key] = { ok: false, bin, version: '', error: String((e && e.message) || e).slice(0, 240) };
    }
  }
  return out;
}

function parseProgress(stderr, total) {
  const m = String(stderr).match(/time=(\d+):(\d+):(\d+\.\d+)/g);
  if (!m || !m.length || !total) return 0;
  const last = m[m.length - 1].match(/time=(\d+):(\d+):(\d+\.\d+)/);
  const sec = Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3]);
  return Math.max(0, Math.min(1, sec / total));
}

/**
 * Concatenate shot videos into one file, optionally mixing dialogue and burning
 * subtitles. Always produces an AAC track (silence when there is no dialogue).
 *
 * inputs: [{ path, duration, audioPath? }]
 */
export async function renderMovie(opts) {
  const o = opts || {};
  const inputs = arr(o.inputs).filter((x) => x && x.path);
  if (!inputs.length) throw new Error('没有可合成的镜头视频');
  const ffmpeg = str(o.ffmpeg) || 'ffmpeg';
  const ffprobe = str(o.ffprobe) || 'ffprobe';
  const fps = Math.max(12, Math.min(60, Math.round(num(o.fps, 25))));
  const width = Math.max(2, Math.round(num(o.width, 720))) + (Math.round(num(o.width, 720)) % 2);
  const height = Math.max(2, Math.round(num(o.height, 1280))) + (Math.round(num(o.height, 1280)) % 2);
  const total = round1(inputs.reduce((s, x) => s + Math.max(0.2, num(x.duration, 0.2)), 0));
  const cwd = str(o.cwd) || process.cwd();
  const output = str(o.output);
  if (!output) throw new Error('缺少输出路径');

  const probes = await Promise.all(inputs.map((x) => probeMedia(x.path, ffprobe)));
  const durations = inputs.map((x, i) => round1(Math.max(0.2, num(x.duration, probes[i].duration || 0.2))));

  const srtText = str(o.srtText);
  const srtName = str(o.srtName) || 'subtitles.srt';
  let wantedBurn = !!o.burn && !!srtText.trim();
  if (srtText.trim()) await fs.writeFile(path.join(cwd, srtName), srtText, 'utf8');

  const attempt = async (burn) => {
    const args = ['-y'];
    inputs.forEach((x) => { args.push('-i', x.path); });
    let idx = inputs.length;
    const audioIdx = [];
    inputs.forEach((x, i) => {
      if (!x.audioPath) return;
      args.push('-i', x.audioPath);
      audioIdx.push({ input: i, index: idx });
      idx += 1;
    });
    const needSilence = !probes.some((p) => p.hasAudio) && !audioIdx.length;
    if (needSilence) {
      args.push('-f', 'lavfi', '-t', String(total), '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000');
    }

    const filters = [];
    const vlabels = [];
    inputs.forEach((x, i) => {
      const d = durations[i];
      filters.push('[' + i + ':v]scale=' + width + ':' + height
        + ':force_original_aspect_ratio=decrease,pad=' + width + ':' + height
        + ':(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=' + fps
        + ',format=yuv420p,tpad=stop_mode=clone:stop_duration=' + d
        + ',trim=duration=' + d + ',setpts=PTS-STARTPTS[v' + i + ']');
      vlabels.push('[v' + i + ']');
    });
    let vcat = '[v0]';
    if (inputs.length > 1) {
      filters.push(vlabels.join('') + 'concat=n=' + inputs.length + ':v=1:a=0[vcat]');
      vcat = '[vcat]';
    }

    let vout = vcat;
    if (burn) {
      // libass 的默认 PlayRes 是 384x288，再按视频尺寸缩放：
      // FontSize/Margin 必须按 288 这个基线写，否则 720p 上字会被放大到溢出画面。
      const style = [
        'FontName=' + (str(o.fontName) || 'Noto Sans CJK SC').replace(/['\\]/g, ''),
        'FontSize=' + Math.max(8, Math.round(288 * 0.036)),
        'PrimaryColour=&H00FFFFFF', 'OutlineColour=&H00000000', 'BorderStyle=1',
        'Outline=1', 'Shadow=0', 'Alignment=2', 'WrapStyle=0',
        'MarginV=' + Math.round(288 * 0.06), 'MarginL=20', 'MarginR=20',
      ].join(',');
      const fontsDir = str(o.fontsDir);
      filters.push(vcat + 'subtitles=filename=' + srtName
        + (fontsDir ? ':fontsdir=' + fontsDir.replace(/\\/g, '/') : '')
        + ":force_style='" + style + "'[vsub]");
      vout = '[vsub]';
    } else {
      filters.push(vcat + 'null[vout]');
      vout = '[vout]';
    }

    const mixLabels = [];
    let start = 0;
    inputs.forEach((x, i) => {
      const d = durations[i];
      const ms = Math.round(start * 1000);
      if (probes[i].hasAudio) {
        const label = 'sa' + i;
        filters.push('[' + i + ':a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo'
          + ',atrim=0:' + d + ',asetpts=PTS-STARTPTS,adelay=' + ms + '|' + ms + ',volume=0.9[' + label + ']');
        mixLabels.push(label);
      }
      start += d;
    });
    audioIdx.forEach((entry, k) => {
      const d = durations[entry.input];
      const ms = Math.round(round1(inputs.slice(0, entry.input).reduce((s, x, i) => s + durations[i], 0)) * 1000);
      const label = 'da' + k;
      filters.push('[' + entry.index + ':a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo'
        + ',atrim=0:' + d + ',asetpts=PTS-STARTPTS,adelay=' + ms + '|' + ms + ',volume=1.0[' + label + ']');
      mixLabels.push(label);
    });

    let aout;
    if (!mixLabels.length) {
      const sIdx = inputs.length + audioIdx.length;
      filters.push('[' + sIdx + ':a]atrim=0:' + total + ',asetpts=PTS-STARTPTS[aout]');
      aout = '[aout]';
    } else {
      const chain = mixLabels.length > 1
        ? mixLabels.map((l) => '[' + l + ']').join('') + 'amix=inputs=' + mixLabels.length + ':normalize=0:duration=longest,'
        : '[' + mixLabels[0] + ']';
      const lufs = num(o.loudness, -14);
      filters.push(chain + 'apad=whole_dur=' + total + ',alimiter=limit=0.95,loudnorm=I=' + lufs + ':TP=-1.5:LRA=11[aout]');
      aout = '[aout]';
    }

    const full = args.concat([
      '-filter_complex', filters.join(';'),
      '-map', vout, '-map', aout,
      '-t', String(total),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
      '-movflags', '+faststart',
      output,
    ]);
    await run(ffmpeg, full, {
      cwd,
      timeoutMs: num(o.timeoutMs, 30 * 60 * 1000),
      onStderr: (text) => { if (o.onProgress) o.onProgress(parseProgress(text, total), 'ffmpeg 编码 ' + Math.round(parseProgress(text, total) * 100) + '%'); },
    });
  };

  let burned = false;
  try {
    await attempt(wantedBurn);
    burned = wantedBurn;
  } catch (e) {
    if (!wantedBurn) throw e;
    o.burnError = String((e && e.message) || e);
    wantedBurn = false;
    await attempt(false);
  }

  const probed = await probeMedia(output, ffprobe);
  return {
    duration: probed.duration || total,
    burned,
    srtName: srtText.trim() ? srtName : '',
    burnError: str(o.burnError),
  };
}
