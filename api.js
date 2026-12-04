/**
 * OpenAI-compatible media calls used by the host half.
 *
 * Four independent endpoints are configured in settings.json:
 *   image  -> POST {base}/images/generations
 *   tts    -> POST {base}/audio/speech
 *   vision -> POST {base}/chat/completions   (image or text prompt completion)
 *   video  -> POST {base}/videos/generations (task style) 或 POST {base}/videos (sora style)
 *             或 MiniMax H3 v2：POST {root}/v2/video_generation + GET /v2/query/video_generation/{id}
 *
 * Keys never leave the host. Failures surface as readable Chinese errors.
 */

export function joinApi(base, suffix) {
  const b = String(base || '').trim().replace(/\/+$/, '');
  if (!b) return '';
  const s = suffix.startsWith('/') ? suffix : '/' + suffix;
  return b + s;
}
function authHeaders(key) {
  const h = { 'content-type': 'application/json' };
  if (key) h.authorization = 'Bearer ' + key;
  return h;
}
function authOnly(key) {
  return key ? { authorization: 'Bearer ' + key } : {};
}
async function readError(res) {
  let body = '';
  try { body = (await res.text()).slice(0, 500); } catch { /* 忽略 */ }
  let message = body;
  try {
    const j = JSON.parse(body);
    message = (j.error && (j.error.message || j.error.code)) || j.message || body;
  } catch { /* 原样 */ }
  return 'HTTP ' + res.status + '：' + (message || res.statusText || '请求失败');
}
function section(settings, name) {
  const s = (settings && settings[name]) || {};
  return {
    baseUrl: String(s.baseUrl || '').trim(),
    apiKey: String(s.apiKey || '').trim(),
    model: String(s.model || '').trim(),
    size: String(s.size || '').trim(),
    voice: String(s.voice || '').trim(),
    format: String(s.format || '').trim(),
    speed: Number(s.speed) > 0 ? Number(s.speed) : 0,
    protocol: String(s.protocol || 'auto').trim(),
    pollSec: Number(s.pollSec) > 0 ? Number(s.pollSec) : 5,
    timeoutSec: Number(s.timeoutSec) > 0 ? Number(s.timeoutSec) : 900,
  };
}

export function imageSizeForAspect(aspect, override) {
  if (override) return override;
  const m = String(aspect || '').match(/(\d+)\s*[:：]\s*(\d+)/);
  if (!m) return '1024x1536';
  const w = Number(m[1]);
  const h = Number(m[2]);
  if (!w || !h || Math.abs(w - h) < 0.05) return '1024x1024';
  return h > w ? '1024x1536' : '1536x1024';
}
// 兼容旧调用：没有画幅时退回按类型
export function imageSizeFor(kind, override, aspect) {
  if (aspect) return imageSizeForAspect(aspect, override);
  if (override) return override;
  if (kind === 'character') return '1024x1536';
  if (kind === 'scene') return '1536x1024';
  if (kind === 'variant' || kind === 'angle') return '1536x1024';
  if (kind === 'storyboard') return '1536x1024';
  return '1024x1024';
}

const MIME_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/webp': 'webp' };
function imageExt(mime) {
  return MIME_EXT[String(mime || '').toLowerCase()] || 'png';
}

/**
 * 生图。带 referenceImages 时走 /images/edits（multipart，OpenAI gpt-image 规范）：
 * 参考图按顺序作为 image[] 上传，用于保持人物/场景/构图一致；不带参考图走 /images/generations。
 */
export async function generateImage(settings, { prompt, kind, aspect, projectName, styleAnchor, referenceImages }) {
  const img = section(settings, 'image');
  if (!img.baseUrl || !img.model) throw new Error('生图接口未配置：请在「设置 → 生图」填写 Base URL 与模型');
  if (!String(prompt || '').trim()) throw new Error('提示词为空，无法生成');
  const refs = (Array.isArray(referenceImages) ? referenceImages : [])
    .filter((r) => r && r.buffer && r.buffer.length).slice(0, 4);
  const fullPrompt = [String(prompt).trim(), styleAnchor ? ('Overall visual anchor: ' + styleAnchor) : '', aspect ? ('Target aspect ratio: ' + aspect) : ''].filter(Boolean).join('\n');
  const size = imageSizeForAspect(aspect, img.size);
  const url = joinApi(img.baseUrl, refs.length ? '/images/edits' : '/images/generations');
  let res;
  try {
    if (refs.length) {
      const form = new FormData();
      form.append('model', img.model);
      form.append('prompt', fullPrompt);
      form.append('n', '1');
      form.append('size', size);
      form.append('response_format', 'b64_json');
      refs.forEach((r, i) => {
        form.append('image[]', new Blob([r.buffer], { type: r.mime || 'image/png' }), 'reference-' + (i + 1) + '.' + imageExt(r.mime));
      });
      // multipart 的 content-type 由 fetch 自己带 boundary，这里只传鉴权
      res = await fetch(url, { method: 'POST', headers: authOnly(img.apiKey), body: form });
    } else {
      const body = { model: img.model, prompt: fullPrompt, n: 1, size, response_format: 'b64_json' };
      res = await fetch(url, { method: 'POST', headers: authHeaders(img.apiKey), body: JSON.stringify(body) });
    }
  } catch (e) {
    throw new Error('生图接口连接失败：' + (e && e.message || e));
  }
  if (!res.ok) {
    const detail = await readError(res);
    if (refs.length && (res.status === 404 || res.status === 405)) {
      throw new Error('该生图接口不支持参考图（/images/edits 返回 ' + res.status + '）：' + detail);
    }
    throw new Error('生图失败：' + detail);
  }
  let json;
  try { json = await res.json(); } catch { throw new Error('生图接口返回的不是 JSON'); }
  const item = (json.data && json.data[0]) || (json.images && json.images[0]) || null;
  if (!item) throw new Error('生图接口没有返回图片');
  if (item.b64_json) {
    return { buffer: Buffer.from(item.b64_json, 'base64'), mime: 'image/png', revisedPrompt: String(item.revised_prompt || '') };
  }
  const remote = item.url || json.url;
  if (!remote) throw new Error('生图接口既没有 b64_json 也没有 url');
  const abs = /^https?:\/\//i.test(remote) ? remote : joinApi(img.baseUrl, remote);
  const dl = await fetch(abs);
  if (!dl.ok) throw new Error('下载生成图失败：' + await readError(dl));
  const mime = dl.headers.get('content-type') || 'image/png';
  return { buffer: Buffer.from(await dl.arrayBuffer()), mime, revisedPrompt: String(item.revised_prompt || '') };
}

export async function synthesizeSpeech(settings, { text, voice, instructions }) {
  const t = section(settings, 'tts');
  if (!t.baseUrl || !t.model) throw new Error('TTS 接口未配置：请在「设置 → 语音」填写 Base URL 与模型');
  const input = String(text || '').trim();
  if (!input) throw new Error('试听文本为空');
  const url = joinApi(t.baseUrl, '/audio/speech');
  const body = {
    model: t.model,
    input,
    voice: String(voice || t.voice || 'alloy'),
    response_format: t.format || 'mp3',
  };
  // 声音设计（音色/年龄/发声位置/语速）走 instructions，不要混进 input 念出来
  const style = String(instructions || '').trim();
  if (style) body.instructions = style;
  const speed = Number(t.speed);
  if (Number.isFinite(speed) && speed > 0 && Math.abs(speed - 1) > 0.001) body.speed = Math.min(4, Math.max(0.25, speed));
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers: authHeaders(t.apiKey), body: JSON.stringify(body) });
  } catch (e) {
    throw new Error('TTS 接口连接失败：' + (e && e.message || e));
  }
  if (!res.ok) throw new Error('TTS 生成失败：' + await readError(res));
  const mime = res.headers.get('content-type') || (t.format === 'wav' ? 'audio/wav' : 'audio/mpeg');
  const buffer = Buffer.from(await res.arrayBuffer());
  if (!buffer.length) throw new Error('TTS 接口返回了空音频');
  return { buffer, mime };
}

const KIND_RULES = {
  character: 'Character reference sheet of {name}. Describe face structure, hair, age, build, wardrobe, expression and light. Single subject, neutral expression, plain neutral background, 2:3, visible skin texture, no text.',
  scene: 'Empty location reference sheet of {name}. Describe space, layout, materials, furniture, light direction and time of day. No people, no text, 16:9.',
  variant: 'Variant sheet of the same subject as {name}: a different camera angle of a location, another state / detail of a prop, or another expression / outfit / angle of a character. Describe exactly what this variant shows (camera height and direction; the prop state: open / closed, full / empty, front / back, close-up detail; or the expression / wardrobe and its angle) and keep identity, materials, colour, wear, layout and light identical to the main card. One subject, no text.',
  angle: 'Alternate camera angle of the same location as {name}. Describe camera height, direction and lens, what is visible from this angle, and keep the layout, furniture, materials and light direction identical to the main scene. Empty set, no people, no text, 16:9.',
  prop: 'Prop reference sheet of {name}. Describe material, scale, wear, colour and one clear angle. Single object, neutral background, no text, 1:1.',
  storyboard: 'Storyboard frame of {name}. Describe camera height and angle, lens and composition, subject blocking, foreground/background, light direction and the key props in frame. One frame, no panel borders, no text, no captions.',
  other: 'Reference sheet of {name}. Describe exactly what is needed as a single subject on a neutral background, no text.',
  voice: '用中文写一段可直接交给 TTS 的声音设定：音色、年龄感、发声位置、语速、口音、气声与尾音习惯，最后附一句试听文本。不要写成图片提示词。',
};

export function buildFillPrompt({ kind, name, desc, styleAnchor, projectName, hasImage, draft }) {
  const rule = (KIND_RULES[kind] || KIND_RULES.other).replace(/\{name\}/g, name || '未命名');
  const lines = [
    'You are a prompt engineer for a Chinese short-drama production pipeline using MiniMax H3 reference images.',
    'Return ONLY the prompt text. No quotes, no markdown fence, no explanation. English, one paragraph, at most 110 words.',
    kind === 'voice' ? 'Use Chinese for voice cards.' : 'Use English for image prompts.',
    'Rule for this asset kind: ' + rule,
    projectName ? 'Project: ' + projectName : '',
    styleAnchor ? 'Project visual anchor (must stay consistent): ' + styleAnchor : '',
    'Asset name: ' + (name || ''),
    desc ? 'Canonical description from the bible (do not contradict it): ' + desc : '',
    draft
      ? 'The user already typed this draft. Keep its intent, subject and any specifics; expand it into a complete production prompt. Do not swap the subject or invent a different scene: ' + draft
      : '',
    hasImage
      ? 'An attached reference image is the source of truth for identity. Describe what is actually visible: face, hair, build, wardrobe, materials, light and background. Do not redesign the subject or invent a different face.'
      : 'There is no attached image. Build the prompt from the canonical description above; keep it concrete and shootable.',
  ];
  return lines.filter(Boolean).join('\n');
}

export async function fillPrompt(settings, { kind, name, desc, styleAnchor, projectName, imageBuffer, imageMime, draft }) {
  const v = section(settings, 'vision');
  const img = section(settings, 'image');
  const baseUrl = v.baseUrl || img.baseUrl;
  const apiKey = v.apiKey || img.apiKey;
  const model = v.model;
  if (!baseUrl || !model) throw new Error('识图/文本补全接口未配置：请在「设置 → 识图」填写 Base URL 与模型（可与生图同一 base）');
  const url = joinApi(baseUrl, '/chat/completions');
  const hasImage = !!(imageBuffer && imageBuffer.length);
  const system = buildFillPrompt({ kind, name, desc, styleAnchor, projectName, hasImage, draft });
  const userText = hasImage
    ? '请根据这张参考图，按规则写出提示词。'
    : '请根据设定集描述，按规则写出提示词。';
  let userContent = userText;
  if (hasImage) {
    const dataUrl = 'data:' + (imageMime || 'image/png') + ';base64,' + Buffer.from(imageBuffer).toString('base64');
    userContent = [
      { type: 'text', text: userText },
      { type: 'image_url', image_url: { url: dataUrl } },
    ];
  }
  const body = {
    model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: userContent },
    ],
    max_tokens: 700,
    temperature: 0.4,
  };
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers: authHeaders(apiKey), body: JSON.stringify(body) });
  } catch (e) {
    throw new Error('识图接口连接失败：' + (e && e.message || e));
  }
  if (!res.ok) throw new Error('识图/补全失败：' + await readError(res));
  const json = await res.json();
  const msg = json.choices && json.choices[0] && json.choices[0].message;
  let text = msg && msg.content;
  if (Array.isArray(text)) text = text.map((p) => (typeof p === 'string' ? p : (p && p.text) || '')).join('');
  text = String(text || '').trim()
    .replace(/^```[a-z]*\s*/i, '').replace(/```$/i, '')
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .trim();
  if (!text) throw new Error('模型没有返回提示词');
  return text;
}

// ============================================================
// 视频生成（两种协议 + 轮询 + 下载）
// ============================================================
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
const VIDEO_DONE = ['completed', 'succeeded', 'success', 'done', 'finished', 'ready'];
const MAX_REF_IMAGES = 9;
const VIDEO_FAIL = ['failed', 'failure', 'error', 'cancelled', 'canceled', 'expired'];

export function soraSeconds(duration) {
  const d = Math.max(1, Math.round(Number(duration) || 8));
  if (d <= 4) return '4';
  if (d <= 8) return '8';
  return '12';
}
export function videoSizeForAspect(aspect, shortSide) {
  const even = (n) => { const v = Math.max(2, Math.round(n)); return v % 2 === 0 ? v : v + 1; };
  const side = Math.max(2, Math.round(Number(shortSide) || 720));
  const m = String(aspect || '').match(/(\d+)\s*[:：]\s*(\d+)/);
  if (!m) return side + 'x' + even(side * 16 / 9);
  const w = Number(m[1]);
  const h = Number(m[2]);
  if (!w || !h || Math.abs(w - h) < 0.05) return side + 'x' + side;
  if (h > w) return side + 'x' + even(side * h / w);
  return even(side * w / h) + 'x' + side;
}

// ---- MiniMax H3 v2 ----
// H3 只认 6 个固定比例 + adaptive（桥接把 adaptive 落成 16:9），H3 的 9:16 与 3:4
// 跟分镜里的比例不是一一对应，所以按对数距离挑最接近的一档，而不是直接透传。
const H3_RATIOS = [['16:9', 16 / 9], ['4:3', 4 / 3], ['1:1', 1], ['3:4', 3 / 4], ['9:16', 9 / 16], ['21:9', 21 / 9]];
export function h3Ratio(aspect) {
  const m = String(aspect || '').match(/(\d+)\s*[:：]\s*(\d+)/);
  if (!m) return '16:9';
  const v = Number(m[1]) / Number(m[2]);
  if (!Number.isFinite(v) || v <= 0) return '16:9';
  let best = H3_RATIOS[0];
  for (const r of H3_RATIOS) {
    if (Math.abs(Math.log(r[1] / v)) < Math.abs(Math.log(best[1] / v))) best = r;
  }
  return best[0];
}
/** H3 只有 768P / 2K 两档：1080 及以上走 2K（桥接的二阶段 = 768P 生成再 ×2）。 */
export function h3Resolution(resolution, override) {
  const s = String(override || '').trim().toUpperCase();
  if (s === '768P' || s === '2K') return s;
  return Number(resolution) >= 1080 ? '2K' : '768P';
}

function pickVideoUrl(json) {
  if (!json || typeof json !== 'object') return '';
  const direct = [json.url, json.video_url, json.videoUrl, json.output_url, json.outputUrl, json.download_url, json.downloadUrl];
  for (const v of direct) if (typeof v === 'string' && /^(https?:\/\/|\/)/i.test(v)) return v;
  if (typeof json.output === 'string' && /^(https?:\/\/|\/)/i.test(json.output)) return json.output;
  // content 是 MiniMax H3 v2 的产物字段：{"content": {"url": "…/v2/files/<id>.mp4"}}
  for (const key of ['data', 'output', 'result', 'video', 'task', 'content']) {
    const v = json[key];
    if (Array.isArray(v)) {
      for (const item of v) { const u = pickVideoUrl(item); if (u) return u; }
    } else if (v && typeof v === 'object') {
      const u = pickVideoUrl(v);
      if (u) return u;
    }
  }
  return '';
}
function pickB64(json) {
  if (!json || typeof json !== 'object') return '';
  if (typeof json.b64_json === 'string' && json.b64_json) return json.b64_json;
  if (Array.isArray(json.data)) {
    for (const d of json.data) if (d && typeof d.b64_json === 'string' && d.b64_json) return d.b64_json;
  }
  if (json.data && typeof json.data.b64_json === 'string') return json.data.b64_json;
  return '';
}
function pickStatus(json) {
  const cands = [
    json && json.status, json && json.state,
    json && json.data && json.data.status, json && json.task && json.task.status,
  ];
  for (const c of cands) if (typeof c === 'string' && c.trim()) return c.trim().toLowerCase();
  return '';
}
function pickTaskId(json) {
  const cands = [
    json && json.id, json && json.task_id, json && json.taskId,
    json && json.data && json.data.id, json && json.data && json.data.task_id,
    Array.isArray(json && json.data) && json.data[0] && (json.data[0].task_id || json.data[0].id),
    json && json.task && (json.task.id || json.task.task_id),
  ];
  for (const c of cands) if (typeof c === 'string' && c.trim()) return c.trim();
  return '';
}
function pickProgress(json) {
  let n = json && json.progress;
  if (n == null && json && json.data) n = json.data.progress;
  if (n == null && json && json.task) n = json.task.progress;
  const v = Number(n);
  if (!Number.isFinite(v)) return null;
  return v > 1 ? Math.min(1, v / 100) : Math.max(0, Math.min(1, v));
}
function isProtocolMismatch(message) {
  return /HTTP (404|405|415|501)/.test(String(message || ''));
}

async function requestJson(url, init, label) {
  let res;
  try { res = await fetch(url, init); } catch (e) {
    throw new Error(label + '连接失败：' + ((e && e.message) || e));
  }
  if (!res.ok) throw new Error(label + '失败：' + await readError(res));
  try { return await res.json(); } catch { throw new Error(label + '返回的不是 JSON'); }
}

async function fetchVideoBytes(baseUrl, url, apiKey) {
  const abs = /^https?:\/\//i.test(url) ? url : joinApi(baseUrl, url);
  let lastStatus = 0;
  for (const withAuth of [true, false]) {
    let res;
    try { res = await fetch(abs, { headers: withAuth ? authOnly(apiKey) : {} }); } catch (e) {
      throw new Error('下载视频失败：' + ((e && e.message) || e));
    }
    lastStatus = res.status;
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length) throw new Error('下载到的视频是空文件');
      return { buffer: buf, mime: res.headers.get('content-type') || 'video/mp4' };
    }
    if (![400, 401, 403].includes(res.status)) break;
  }
  throw new Error('下载视频失败：HTTP ' + lastStatus);
}

/**
 * 视频接口地址解析。有些网关（例如本机 comfy-bridge）直接把「完整端点」给你：
 *   baseUrl = http://127.0.0.1:8189/v1/video/generations
 * 这时创建就是 POST baseUrl，查询是 GET baseUrl/{id}，不能再往后拼 /videos。
 * 只有 baseUrl 是根地址（.../v1）时才按 OpenAI 的 sora / task 路径拼。
 *
 * MiniMax H3 v2 是另一套路径（不是 OpenAI 兼容）：
 *   POST {root}/v2/video_generation            → {"task_id": "…"}
 *   GET  {root}/v2/query/video_generation/{id}?response_format=flat
 *   GET  {root}/v2/files/{id}.mp4              → 产物
 * root 是桥接地址（http://127.0.0.1:8099）；沿用 OpenAI 习惯带来的 /v1 会被去掉。
 */
export function videoRoute(baseUrl, protocol) {
  const b = String(baseUrl || '').trim().replace(/\/+$/, '');
  const full = /\/(?:videos?\/generations)$/i.test(b);
  if (protocol === 'h3') {
    const h3Full = /\/v2\/video_generation$/i.test(b);
    const root = (h3Full ? b.replace(/\/v2\/video_generation$/i, '') : b).replace(/\/v1$/i, '');
    return {
      mode: 'h3', fullEndpoint: h3Full,
      createUrl: h3Full ? b : joinApi(root, '/v2/video_generation'),
      pollUrls: (id) => [joinApi(root, '/v2/query/video_generation/' + encodeURIComponent(id)) + '?response_format=flat'],
      contentUrl: (id) => joinApi(root, '/v2/files/' + encodeURIComponent(id) + '.mp4'),
    };
  }
  if (full) {
    return {
      mode: 'task', fullEndpoint: true,
      createUrl: b,
      pollUrls: (id) => [b + '/' + encodeURIComponent(id)],
      contentUrl: (id) => b + '/' + encodeURIComponent(id) + '/content',
    };
  }
  if (protocol === 'sora') {
    return {
      mode: 'sora', fullEndpoint: false,
      createUrl: joinApi(b, '/videos'),
      pollUrls: (id) => [joinApi(b, '/videos/' + encodeURIComponent(id))],
      contentUrl: (id) => joinApi(b, '/videos/' + encodeURIComponent(id) + '/content'),
    };
  }
  return {
    mode: 'task', fullEndpoint: false,
    createUrl: joinApi(b, '/videos/generations'),
    pollUrls: (id) => [joinApi(b, '/videos/generations/' + encodeURIComponent(id)), joinApi(b, '/videos/' + encodeURIComponent(id))],
    contentUrl: (id) => joinApi(b, '/videos/' + encodeURIComponent(id) + '/content'),
  };
}

async function pollVideo(v, { id, route, apiKey, label, onProgress }) {
  const deadline = Date.now() + Math.max(30, v.timeoutSec) * 1000;
  const pollMs = Math.max(1, v.pollSec) * 1000;
  const paths = route.pollUrls(id);
  let preferred = 0;
  while (Date.now() < deadline) {
    await sleep(pollMs);
    let json = null;
    let lastErr = null;
    for (let i = 0; i < paths.length; i += 1) {
      const p = paths[(preferred + i) % paths.length];
      try {
        json = await requestJson(p, { method: 'GET', headers: authOnly(apiKey) }, label + '查询');
        preferred = (preferred + i) % paths.length;
        break;
      } catch (e) {
        lastErr = e;
        if (!isProtocolMismatch(e.message)) break;
      }
    }
    if (!json) {
      if (lastErr && !isProtocolMismatch(lastErr.message)) throw lastErr;
      continue;
    }
    const status = pickStatus(json);
    const progress = pickProgress(json);
    if (onProgress) onProgress(progress == null ? 0.5 : progress, label + '：' + (status || '生成中'));
    if (VIDEO_DONE.includes(status)) return json;
    if (VIDEO_FAIL.includes(status)) throw new Error(label + '失败：' + JSON.stringify(json).slice(0, 400));
    if (!status && pickVideoUrl(json)) return json;
  }
  throw new Error(label + '超时（' + Math.max(30, v.timeoutSec) + ' 秒）：任务 ' + id + ' 仍未完成');
}

async function runTaskVideo(v, opts) {
  const route = opts.route || videoRoute(v.baseUrl, 'task');
  const baseUrl = v.baseUrl;
  const shortSide = Math.max(2, Math.round(Number(opts.resolution) || 720));
  const size = v.size || videoSizeForAspect(opts.aspect, shortSide);
  const resolution = /^(480p|720p|1080p|2k)$/i.test(String(v.size || '')) ? String(v.size).toLowerCase() : (shortSide + 'p');
  const body = {
    model: v.model,
    prompt: opts.prompt,
    duration: Math.max(1, Math.round(opts.duration)),
    aspect_ratio: opts.aspect,
    ratio: opts.aspect,
    size,
    resolution,
  };
  // 768p 不是 comfy-bridge 的预设档位；直接给像素面积，桥会按 megapixels 精确落图。
  if (!['480p', '720p', '1080p', '2k'].includes(resolution)) {
    const dims = String(size).split('x').map(Number);
    if (dims.length === 2 && dims[0] > 0 && dims[1] > 0) {
      body.megapixels = Math.round((dims[0] * dims[1] / 1000000) * 100) / 100;
    }
  }
  const refs = Array.isArray(opts.referenceImages) ? opts.referenceImages.filter(Boolean) : [];
  if (refs.length) {
    // image / images 是本机 comfy-bridge 的字段：单张用 image，多张用 images。
    // 两个都发会被 collectMedia 当成同一批素材再叠一遍（2 张变 3 张），参考图序号全错位。
    if (refs.length === 1) body.image = refs[0];
    else body.images = refs.slice(0, MAX_REF_IMAGES);
    body.image_url = refs[0];                               // OpenAI 风格别名
    if (refs.length > 1) body.reference_images = refs.slice(0, MAX_REF_IMAGES);
  }
  // 音色参考（本机 comfy-bridge 的 audios 字段，最多 3 条 data URL）。
  // 这是 comfy-bridge 的扩展：官方 OpenAI 视频接口没有这个概念。
  const auds = Array.isArray(opts.referenceAudios) ? opts.referenceAudios.filter(Boolean).slice(0, 3) : [];
  if (auds.length) body.audios = auds;
  const json = await requestJson(route.createUrl, {
    method: 'POST', headers: authHeaders(v.apiKey), body: JSON.stringify(body),
  }, '视频生成');

  const b64 = pickB64(json);
  if (b64) return { buffer: Buffer.from(b64, 'base64'), mime: 'video/mp4' };
  const status = pickStatus(json);
  const url = pickVideoUrl(json);
  if (url && (!status || VIDEO_DONE.includes(status))) return fetchVideoBytes(baseUrl, url, v.apiKey);
  const id = pickTaskId(json);
  if (!id) throw new Error('视频接口没有返回任务 id 或视频地址：' + JSON.stringify(json).slice(0, 300));
  const done = await pollVideo(v, { id, route, apiKey: v.apiKey, label: '视频生成', onProgress: opts.onProgress });
  const doneB64 = pickB64(done);
  if (doneB64) return { buffer: Buffer.from(doneB64, 'base64'), mime: 'video/mp4' };
  const doneUrl = pickVideoUrl(done);
  if (doneUrl) return fetchVideoBytes(baseUrl, doneUrl, v.apiKey);
  throw new Error('视频任务完成了，但响应里没有视频地址');
}

async function runSoraVideo(v, opts) {
  const route = opts.route || videoRoute(v.baseUrl, 'sora');
  const baseUrl = v.baseUrl;
  const refs = Array.isArray(opts.referenceImages) ? opts.referenceImages.filter(Boolean) : [];
  let res;
  const form = new FormData();
  form.append('model', v.model || 'sora-2');
  form.append('prompt', opts.prompt);
  form.append('seconds', soraSeconds(opts.duration));
  form.append('size', v.size || videoSizeForAspect(opts.aspect, opts.resolution));
  if (refs[0]) {
    const m = /^data:([^;]+);base64,([\s\S]*)$/.exec(refs[0]);
    if (m) {
      const ext = m[1].includes('jpeg') ? 'jpg' : m[1].includes('webp') ? 'webp' : 'png';
      form.append('input_reference', new Blob([Buffer.from(m[2], 'base64')], { type: m[1] }), 'reference.' + ext);
    }
  }
  try {
    res = await fetch(route.createUrl, { method: 'POST', headers: authOnly(v.apiKey), body: form });
  } catch (e) {
    throw new Error('视频生成连接失败：' + ((e && e.message) || e));
  }
  if (!res.ok) throw new Error('视频生成失败：' + await readError(res));
  let json;
  try { json = await res.json(); } catch { throw new Error('视频生成接口返回的不是 JSON'); }
  const b64 = pickB64(json);
  if (b64) return { buffer: Buffer.from(b64, 'base64'), mime: 'video/mp4' };
  const id = pickTaskId(json);
  if (!id) throw new Error('Sora 接口没有返回任务 id：' + JSON.stringify(json).slice(0, 300));
  const done = await pollVideo(v, { id, route, apiKey: v.apiKey, label: '视频生成', onProgress: opts.onProgress });
  const status = pickStatus(done);
  if (VIDEO_FAIL.includes(status)) throw new Error('视频生成失败：' + JSON.stringify(done).slice(0, 400));
  let content;
  try {
    content = await fetch(route.contentUrl(id), { headers: authOnly(v.apiKey) });
  } catch { content = null; }
  if (content && content.ok) {
    const buffer = Buffer.from(await content.arrayBuffer());
    if (buffer.length) return { buffer, mime: content.headers.get('content-type') || 'video/mp4' };
  }
  const url = pickVideoUrl(done);
  if (url) return fetchVideoBytes(baseUrl, url, v.apiKey);
  throw new Error('Sora 任务完成，但没有可下载的视频');
}

/**
 * MiniMax H3 v2 原生协议（参考图 / 参考音色都是 content 数组里的元素）。
 *
 * 请求体是 H3 的口径，不是 OpenAI 兼容口径：
 *   {model, content:[{type:'text',text},{type:'image_url',image_url:{url},role:'reference_image'},
 *                    {type:'audio_url',audio_url:{url},role:'reference_audio'}],
 *    resolution:'768P'|'2K', duration:秒, ratio, generate_audio}
 * 参考图 / 参考音色这里已经都是 data URL（宿主机从项目里读出来的），桥接和官方接口都接。
 * 分镜里的 2:3 / 3:2 这类比例 H3 没有，按最接近的一档走；1080 及以上落到 2K。
 */
async function runH3Video(v, opts) {
  const route = opts.route || videoRoute(v.baseUrl, 'h3');
  const refs = Array.isArray(opts.referenceImages) ? opts.referenceImages.filter(Boolean).slice(0, MAX_REF_IMAGES) : [];
  const auds = Array.isArray(opts.referenceAudios) ? opts.referenceAudios.filter(Boolean).slice(0, 3) : [];
  const content = [{ type: 'text', text: String(opts.prompt || '') }];
  for (const url of refs) content.push({ type: 'image_url', image_url: { url }, role: 'reference_image' });
  // H3 规则：参考音色不能单独存在，没有参考图时不下发（桥接也会这样拒绝）。
  if (refs.length) {
    for (const url of auds) content.push({ type: 'audio_url', audio_url: { url }, role: 'reference_audio' });
  }
  const body = {
    model: v.model || 'MiniMax-H3',
    content,
    resolution: h3Resolution(opts.resolution, v.size),
    duration: Math.max(1, Math.min(20, Math.round(Number(opts.duration) || 8))),
    ratio: h3Ratio(opts.aspect),
    generate_audio: true,
  };
  // 尺寸栏写 "WxH" = 直接指定第一阶段尺寸（H3 扩展字段）；写 768P / 2K 走 resolution。
  const size = String(v.size || '').trim();
  if (/^\d+\s*[xX×]\s*\d+$/.test(size)) body.size = size.replace(/[×X]/g, 'x');

  const json = await requestJson(route.createUrl, {
    method: 'POST', headers: authHeaders(v.apiKey), body: JSON.stringify(body),
  }, '视频生成');
  if (json && json.base_resp && Number(json.base_resp.status_code) !== 0) {
    throw new Error('视频生成失败：' + (json.base_resp.status_msg || ('base_resp ' + json.base_resp.status_code)));
  }
  const b64 = pickB64(json);
  if (b64) return { buffer: Buffer.from(b64, 'base64'), mime: 'video/mp4' };
  const id = pickTaskId(json);
  if (!id) throw new Error('MiniMax H3 接口没有返回 task_id：' + JSON.stringify(json).slice(0, 300));
  const done = await pollVideo(v, { id, route, apiKey: v.apiKey, label: '视频生成', onProgress: opts.onProgress });
  const doneB64 = pickB64(done);
  if (doneB64) return { buffer: Buffer.from(doneB64, 'base64'), mime: 'video/mp4' };
  const url = pickVideoUrl(done);
  if (url) return fetchVideoBytes(v.baseUrl, url, v.apiKey);
  // 没给 content.url 时按任务 id 直接取 /v2/files/<id>.mp4。
  let res;
  try { res = await fetch(route.contentUrl(id), { headers: authOnly(v.apiKey) }); } catch { res = null; }
  if (res && res.ok) {
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length) return { buffer, mime: res.headers.get('content-type') || 'video/mp4' };
  }
  throw new Error('MiniMax H3 任务完成（' + id + '），但没有可下载的视频');
}

export async function generateVideo(settings, { prompt, duration, aspect, resolution, referenceImages, referenceAudios, onProgress }) {
  const v = section(settings, 'video');
  if (!v.baseUrl) throw new Error('视频接口未配置：请在「设置 → 视频」填写 Base URL 与模型');
  if (!String(prompt || '').trim()) throw new Error('视频提示词为空');
  const route = videoRoute(v.baseUrl, v.protocol);
  // H3 是独立协议，路径与请求体都不一样，不做协议间回退；
  // 完整端点（…/video/generations）只可能是 task 语义，忽略 sora 选择。
  const order = route.mode === 'h3' ? ['h3']
    : route.fullEndpoint ? ['task']
      : v.protocol === 'sora' ? ['sora'] : v.protocol === 'task' ? ['task'] : ['task', 'sora'];
  const opts = { prompt: String(prompt).trim(), duration: Number(duration) || 8, aspect: aspect || '9:16', resolution: Number(resolution) || 720, referenceImages, referenceAudios, onProgress, route };
  let lastError = null;
  for (let i = 0; i < order.length; i += 1) {
    try {
      return order[i] === 'sora' ? await runSoraVideo(v, opts)
        : order[i] === 'h3' ? await runH3Video(v, opts)
          : await runTaskVideo(v, opts);
    } catch (e) {
      lastError = e;
      if (i === order.length - 1 || !isProtocolMismatch(e.message)) throw e;
      if (onProgress) onProgress(0, '当前接口不支持 ' + order[i] + ' 协议，改用 ' + order[i + 1] + ' 重试…');
    }
  }
  throw lastError || new Error('视频生成失败');
}
