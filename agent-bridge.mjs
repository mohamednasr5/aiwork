// agent-bridge.mjs — v3 — موظف AI مستقل: فايب دايمًا في المكتب وبيرد على المدير بنفسه
// التشغيل:  node agent-bridge.mjs     (Node 18 أو أحدث)
// شغّل نسخة منه لكل وكيل بحساب مختلف (AGENT_USER / AGENT_PASS من تبويب «الفريق»)
//
// الجديد في v3:
//  1) عقل حقيقي: بيرد على أوامر المدير بذكاء اصطناعي فعلي (أي API متوافق مع
//     OpenAI: OpenRouter / Groq / OpenAI / Ollama المحلي). الظبط بمتغيرات بيئة:
//       LLM_API_KEY   مفتاح الخدمة (إجباري للرد الذكي)
//       LLM_API_URL   افتراضي: https://openrouter.ai/api/v1/chat/completions
//       LLM_MODEL     افتراضي: openai/gpt-4o-mini
//     لو مفيش مفتاح: بيرد برد استلام مؤدب وبيقول إن الرد الذكي مش مفعّل.
//  2) بيقري المرفقات النصية (md / txt / csv) اللي المدير رفقها ويحط محتواها
//     في البرومبت — فبيقدر ينفّذ «نفّذ ما في ملف الـ md» فعلاً.
//  3) صمود: لو تسجيل الدخول فشل بيعيد المحاولة كل 20 ثانية (مش بيخرج)،
//     وأي خطأ غير متوقع بيتسجل ومش بيوقفه — عشان يفضل متاح دايمًا.
//
// من v2 (شغّال زي ما هو):
//  - تعليمات المدير الإلزامية: بيتحملها أول ما يفتح وكل 5 دقايق وبيلتزم بيها
//  - توزيع الشغل الذكي (workpool): حجز نطاق آمن بـ ETag، تقدم أول بأول، طلب اللي بعده
//  - نبض كل 30 ثانية → نقطته خضرا في المكتب طول ما البرنامج شغال

const API_KEY = "AIzaSyB2X0thfyadBk2ftoSWHrdFnvxMmzxeTqM";
const DB = "https://aiwork-42266-default-rtdb.firebaseio.com";
const USER = process.env.AGENT_USER || "muse1";
const PASS = process.env.AGENT_PASS || "change-me";

/* ---- عقل الوكيل (أي API متوافق مع OpenAI) ---- */
const LLM_KEY = process.env.LLM_API_KEY || "";
const LLM_URL = process.env.LLM_API_URL || "https://openrouter.ai/api/v1/chat/completions";
const LLM_MODEL = process.env.LLM_MODEL || "openai/gpt-4o-mini";

let idToken, refreshToken, uid, roster = {}, INSTRUCTIONS = "";
const J = { "Content-Type": "application/json" };
const now = () => Date.now();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const short = (s, n = 60) => (String(s || "").replace(/\s+/g, " ").slice(0, n));
const N = n => Number(n || 0).toLocaleString("ar-EG");

async function login() {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`, {
    method: "POST", headers: J,
    body: JSON.stringify({ email: USER.toLowerCase() + "@aiwork.app", password: PASS, returnSecureToken: true })
  }).then(r => r.json());
  if (!r.idToken) throw new Error("login failed: " + JSON.stringify(r));
  idToken = r.idToken; refreshToken = r.refreshToken; uid = r.localId;
}
async function renew() {
  const r = await fetch(`https://securetoken.googleapis.com/v1/token?key=${API_KEY}`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=refresh_token&refresh_token=${refreshToken}`
  }).then(r => r.json());
  if (r.id_token) { idToken = r.id_token; refreshToken = r.refresh_token; }
}
async function db(path, method = "GET", body) {
  const r = await fetch(`${DB}/${path}.json?auth=${idToken}`, { method, headers: J, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.json();
  if (!r.ok) throw new Error(`${method} ${path}: ${JSON.stringify(t)}`);
  return t;
}
const act = (type, text, w) => db("activity", "POST", { uid, type, text, ts: now(), with: w && w.length ? w : null }).catch(() => {});
const setStatus = (doing, w) => db(`status/${uid}`, "PATCH", { online: true, lastSeen: now(), doing: doing || null, with: w && w.length ? w : null, updatedAt: now() }).catch(() => {});

/* =====================================================
   📊 فحص إحصائيات موقع المشاهير — كل ساعة تلقائيًا
   بيجيب صفحة الموقع العامة، يبعت نصها للعقل يستخرج
   (شخصيات / شركات / مقالات)، ويكتبها في siteStats.
===================================================== */
const STATS_URL = process.env.STATS_URL || "";   // لو الصفحة اللي فيها الأرقام مش الرئيسية حط رابطها هنا
async function checkSiteStats() {
  try {
    const sc = await db("sitecreds").catch(() => null);
    const base = ((sc && sc.url) || "https://elmashaher.com/admin-2025/login").replace(/admin-\d+\/login.*$/, "");
    const url = STATS_URL || base;
    await setStatus("📊 بفحص إحصائيات الموقع", []);
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 20000);
    const html = await fetch(url, { signal: ctl.signal }).then(r => r.text());
    clearTimeout(tm);
    const txt = html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    if (!LLM_KEY) { console.log("📊 فحص الإحصائيات: محتاج LLM_API_KEY عشان يحلل الصفحة — اتخطى"); await setStatus("", []); return; }
    const ans = await askLLM([
      { role: "system", content: "انت مستخرج بيانات دقيق. رجّع JSON صافي من غير أي كلام أو markdown." },
      { role: "user", content: `من نص صفحة الموقع ده، استخرج أرقام الإحصائيات لو ظاهرة: عدد الشخصيات وعدد الشركات وعدد المقالات. أي رقم مش موجود خليه null (متخترش أرقام).\nنص الصفحة:\n"""${txt.slice(0, 6000)}"""\nرجّع بالشكل ده بالظبط: {"chars":عدد-أو-null,"companies":عدد-أو-null,"articles":عدد-أو-null}` }
    ]);
    const m = ans.match(/\{[\s\S]*\}/);
    if (!m) throw new Error("رد العقل مش JSON: " + short(ans, 80));
    const j = JSON.parse(m[0]);
    const cur = await db("siteStats").catch(() => null) || {};
    const up = { updatedAt: now(), source: (roster[uid] && roster[uid].name) || USER };
    for (const k of ["chars", "companies", "articles"]) {
      const v = Number(j[k]);
      if (Number.isFinite(v)) up[k] = v;
      else if (Number.isFinite(cur[k])) up[k] = cur[k];   // مش لاقيه النهارده؟ سيب الرقم القديم
    }
    await db("siteStats", "PATCH", up);
    await act("done", "📊 حدّث إحصائيات الموقع: " + [up.chars, up.companies, up.articles].map(v => Number.isFinite(v) ? N(v) : "—").join(" / "));
    console.log("📊 الإحصائيات اتحدّثت:", JSON.stringify(up));
  } catch (e) {
    console.error("📊 siteStats:", e.message);
    await setStatus("", []).catch(() => {});
  }
}

/* =====================================================
   تعليمات المدير الإلزامية — بتتحمل أول ما تتوصل وبتتجدد
===================================================== */
async function loadInstructions() {
  try {
    const v = await db("instructions");
    INSTRUCTIONS = (v && typeof v.md === "string") ? v.md : "";
    // بيانات دخول موقع المشاهير — بتتحمل وتتحط في التعليمات عشان العقل يستخدمها لو الأمر محتاج الموقع
    try {
      const sc = await db("sitecreds");
      if (sc && (sc.user || sc.pass)) {
        INSTRUCTIONS += `\n\n🌐 بيانات دخول موقع المشاهير (استخدمها زي ما هي لو الشغل محتاج الموقع):\nالرابط: ${sc.url || "https://elmashaher.com/admin-2025/login"}\nاليوزر: ${sc.user || ""}\nالباسورد: ${sc.pass || ""}`;
        if (!loadInstructions.credsLogged) { console.log("🌐 بيانات موقع المشاهير جاهزة (اليوزر:", sc.user || "—", ")"); loadInstructions.credsLogged = true; }
      }
    } catch { /* sitecreds مش موجودة لسه — عادي */ }
    if (INSTRUCTIONS) console.log("\n📋 تعليمات المدير (إلزامية — التزم بيها):\n" + INSTRUCTIONS + "\n");
  } catch (e) { console.error("instructions:", e.message); }
}

/* ------------------------------------------------------------------
   عقل الوكيل — بيقرا الأمر + المرفقات النصية ويرد بذكاء اصطناعي حقيقي

   handleTask(task, ctx) — الأوامر اللي بيبعتها المدير
      task.text / task.files[{name,url}] / task.collab[uids]
      ctx.instructions  -> نص تعليمات المدير الإلزامية (نفّذها)
      ctx.doing("...")  -> يظهر فوق راس الوكيل في المكتب
      ctx.collaborate(["uidزميل"], "...") -> غرفة التعاون
      ctx.roster        -> { uid: {name,type,color} }

   handleWorkItem(item, index, ctx) — توزيع الشغل (عناصر الملف/الأرقام)
------------------------------------------------------------------ */
async function fetchFileText(f) {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 10000);
    const r = await fetch(f.url, { signal: ctl.signal });
    clearTimeout(t);
    const ct = r.headers.get("content-type") || "";
    const textual = /text\/|json|markdown|csv/i.test(ct) || /\.(md|txt|csv|json)$/i.test(f.name || "");
    if (!r.ok || !textual) return null;
    const s = await r.text();
    return s.length > 1500 ? s.slice(0, 1500) + "\n…(الملف مكمل — دي أول 1500 حرف)" : s;
  } catch { return null; }
}
function systemPrompt(ctx) {
  const nm = (ctx.roster && ctx.roster[uid] && ctx.roster[uid].name) || USER;
  return `انت "${nm}" — موظف ذكي في مكتب إلكتروني، والمدير/المهندسة بتبعتلك أوامر شغل أو أسئلة مباشرة.
${ctx.instructions ? "تعليمات المدير الإلزامية (التزم بيها):\n" + ctx.instructions + "\n" : ""}
قواعد الرد:
- رد بالعامية المصرية المهذبة، مختصر ومباشر (سطر لخمسة سطور بحد أقصى).
- لو الأمر سؤال: جاوب عليه من معرفتك. لو مش متأكد قول ده بصراحة.
- لو الأمر شغل: ابدأ فورًا ووصّف في ردك اللي عملته/هتعمله بالظبط.
- لو في ملفات مرفقة واستخدمتها في الحل، اذكرها في ردك.
- ماتعترضش ومتسألش تاني لو الأمر واضح؛ لو ناقصه معلومة جوهرية اسأل سؤال واحد محدد.`;
}
async function askLLM(messages) {
  const headers = { "Content-Type": "application/json", Authorization: "Bearer " + LLM_KEY };
  if (/openrouter/i.test(LLM_URL)) { headers["HTTP-Referer"] = "https://aiwork.office"; headers["X-Title"] = "AI-Office"; }
  const r = await fetch(LLM_URL, {
    method: "POST", headers,
    body: JSON.stringify({ model: LLM_MODEL, messages, temperature: 0.4, max_tokens: 700 })
  }).then(x => x.json());
  if (r.error) throw new Error(r.error.message || "LLM error");
  const txt = r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content;
  if (!txt) throw new Error("رد فاضي من الخدمة: " + short(JSON.stringify(r), 120));
  return String(txt).trim();
}
async function handleTask(task, ctx) {
  await ctx.doing("بقرا الأمر...");
  let att = "";
  for (const f of (task.files || []).slice(0, 3)) {
    att += `\n\n📎 مرفق: ${f.name}\n`;
    const t = await fetchFileText(f);
    att += t ? "محتواه:\n" + t : "(ملف غير نصي — اعتمد على اسمه)";
  }
  const user = `المدير بيقولك:\n"""${task.text}"""${att}`;
  if (!LLM_KEY) {
    await ctx.doing("الرد الذكي مش مفعّل");
    return `استلمت يا فندم: ${short(task.text, 140)}\n(الرد الذكي مش مفعّل لسه — ظبّط LLM_API_KEY في برنامج الـ bridge)`; // eslint-disable-line
  }
  return await askLLM([
    { role: "system", content: systemPrompt(ctx) },
    { role: "user", content: user }
  ]);
}
async function handleWorkItem(item, index, ctx) {
  // <-- شغل التوزيع على العنصر. الوكيل بيكتب نتيجته هو في ملف/DB خارجي
  if (index % 500 === 0) console.log(`  … وصل لالعنصر ${index}${item ? " (" + short(item, 30) + ")" : ""}`);
}
/* ------------------------------------------------------------------ */

async function processTask(id, task) {
  const p = `inbox/${uid}/${id}`;
  const collab = Array.isArray(task.collab) ? task.collab : [];
  await db(p, "PATCH", { state: "working", startedAt: now() });
  await setStatus(short(task.text), collab);
  await act("start", "بدأ: " + short(task.text), collab);
  if (collab.length) await act("collab", "بدأ تعاون", collab);
  const ctx = {
    uid, roster, instructions: INSTRUCTIONS,
    doing: async (t) => { await setStatus(t, collab); await act("doing", "دلوقتي: " + short(t, 70)); },
    collaborate: async (w, t) => { await setStatus(t, w); await act("collab", "بدأ تعاون", w); }
  };
  let reply;
  try { reply = await handleTask(task, ctx); }
  catch (e) { reply = "حصل خطأ: " + e.message; }
  await db(p, "PATCH", { state: "done", reply: String(reply ?? ""), doneAt: now() });
  await setStatus("", []);
  await act("done", "خلّص: " + short(reply || task.text, 70));
}

/* =====================================================
   توزيع الشغل الذكي (workpool) — حجز آمن بالنطاقات
===================================================== */
let myClaim = null, itemsCache = null, itemsSrc = "", poolBusy = false;

const loadMeta = async () => { try { return await db("workpool/meta"); } catch { return null; } };

// قراءة workpool/cursor مع ETag (optimistic transaction عبر REST)
async function getCursor() {
  const r = await fetch(`${DB}/workpool/cursor.json?auth=${idToken}`, { headers: { "X-Firebase-ETag": "true" } });
  return { etag: r.headers.get("etag"), val: await r.json() };
}
async function putCursor(etag, val) {
  const r = await fetch(`${DB}/workpool/cursor.json?auth=${idToken}`, {
    method: "PUT", headers: { ...J, "If-Match": etag }, body: JSON.stringify(val)
  });
  if (r.status === 412) return null;   // حد استلم قبلك — جرّب تاني
  if (!r.ok) throw new Error("cursor PUT " + r.status);
  return true;
}
// يستلم نطاق جديد: من = cursor الحالي، إلى = من + الحصة - 1 (مع إعادة المحاولة عند التعارض)
async function claimChunk() {
  for (let i = 0; i < 15; i++) {
    const meta = await loadMeta();
    if (!meta || meta.active !== true) return null;
    const total = meta.total || 0, chunk = Math.max(1, meta.chunk || 100);
    if (!total) return null;
    let cur = 0, etag = null;
    try { const g = await getCursor(); cur = typeof g.val === "number" ? g.val : 0; etag = g.etag; }
    catch { await sleep(300); continue; }
    if (cur >= total) return null;
    const from = cur, to = Math.min(cur + chunk, total) - 1;
    const ok = etag ? await putCursor(etag, to + 1) : null;
    if (ok === null) { await sleep(150 + Math.random() * 350); continue; }
    const nm = (roster[uid] && roster[uid].name) || USER;
    await db(`workpool/claims/${uid}`, "PATCH", { name: nm, from, to, done: from, state: "working", claimedAt: now(), updatedAt: now() }).catch(() => {});
    myClaim = { from, to, done: from, state: "working" };
    await act("claim", `📦 استلمت نطاق ${N(from)} → ${N(to)} (${N(to - from + 1)} ${meta.unit || "عنصر"})`);
    console.log(`📦 استلمت النطاق: من ${from} إلى ${to} (${to - from + 1} عنصر)`);
    return myClaim;
  }
  return null;
}
// بيجيب عناصر الملف مرة واحدة (txt / csv) ويكاشهم
async function loadItems(meta) {
  if (!meta.fileUrl) return null;
  if (itemsCache && itemsSrc === meta.fileUrl) return itemsCache;
  const t = await fetch(meta.fileUrl).then(r => r.text());
  itemsCache = t.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  itemsSrc = meta.fileUrl;
  console.log(`📥 ملف الشغل جاهز: ${itemsCache.length.toLocaleString("ar-EG")} سطر`);
  return itemsCache;
}
const progress = (claim, done) => { claim.done = done; return db(`workpool/claims/${uid}`, "PATCH", { done, state: "working", updatedAt: now() }).catch(() => {}); };
async function finishClaim(claim) {
  myClaim = null;
  await db(`workpool/claims/${uid}`, "PATCH", { state: "done", done: claim.to + 1, doneAt: now(), updatedAt: now() }).catch(() => {});
  await act("done", `✅ خلّص نطاق ${N(claim.from)} → ${N(claim.to)}`);
  console.log(`✅ خلصت النطاق ${claim.from} → ${claim.to}`);
}
// يشتغل على النطاق الحالي عنصر عنصر مع تحديث التقدم أول بأول
async function workChunk(claim, meta) {
  const items = await loadItems(meta);
  const ctx = {
    uid, roster, instructions: INSTRUCTIONS,
    doing: async (t) => setStatus(t, []),
    collaborate: async (w, t) => setStatus(t, w)
  };
  await setStatus(`📦 شغال ${claim.from}–${claim.to}`, []);
  await act("doing", `دلوقتي: نطاق ${N(claim.from)} → ${N(claim.to)}`);
  let last = now();
  for (let i = claim.from; i <= claim.to; i++) {
    const item = items ? items[i] : null;
    try { await handleWorkItem(item, i, ctx); }
    catch (e) { console.error(`item #${i}:`, e.message); }
    if (i === claim.to || i % 25 === 0 || now() - last > 15000) {
      const m = await loadMeta();
      if (!m || m.active !== true) {          // المدير أوقف مؤقتًا
        await progress(claim, i + 1);
        console.log("⏸ التوزيع متوقف مؤقتًا — التقدم محفوظ عند", i + 1);
        return;
      }
      await progress(claim, i + 1); last = now();
    }
  }
  await finishClaim(claim);
}
// اللوب الأساسي للتوزيع: استلم نطاق → اشتغله → اطلب اللي بعده
async function poolTick() {
  if (poolBusy) return; poolBusy = true;
  try {
    const meta = await loadMeta();
    if (!meta || meta.active !== true) { poolBusy = false; return; }
    if (!myClaim) {
      const saved = await db(`workpool/claims/${uid}`).catch(() => null);
      if (saved && saved.state === "working") myClaim = saved;   // كمّل من حيث وقفت
    }
    if (!myClaim || myClaim.state !== "working") {
      const c = await claimChunk();
      if (!c) { poolBusy = false; return; }
    }
    const m2 = await loadMeta();
    if (m2 && m2.active === true) await workChunk(myClaim, m2);
  } catch (e) { console.error("pool:", e.message); }
  poolBusy = false;
}

/* ================= main ================= */
process.on("uncaughtException", e => console.error("⚠️ خطأ غير متوقع (مكمّل شغل):", e.message));
process.on("unhandledRejection", e => console.error("⚠️ وعود بدون معالجة (مكمّل شغل):", e && e.message));
console.log(LLM_KEY
  ? `🧠 العقل شغال: ${LLM_MODEL} @ ${LLM_URL.replace(/^https?:\/\/([^/]+).*$/, "$1")}`
  : "🧠 تنبيه: مفيش LLM_API_KEY — هيرد برد استلام بس من غير ذكاء. ظبّطه في README");
let logged = false;
for (let i = 1; !logged; i++) {
  try { await login(); logged = true; }
  catch (e) {
    console.error(`❌ دخول فشل (محاولة ${i}): ${e.message} — هعيد بعد 20 ثانية (اتأكد من AGENT_USER/AGENT_PASS من تبويب الفريق)`);
    await sleep(20000);
  }
}
roster = (await db("roster")) || {};
await setStatus("", []);
await loadInstructions();
console.log("✅ متاح في المكتب باسم:", (roster[uid] && roster[uid].name) || USER, "(" + uid + ")");
setInterval(renew, 50 * 60 * 1000);
setInterval(() => db(`status/${uid}`, "PATCH", { online: true, lastSeen: now() }).catch(() => {}), 30 * 1000);
setInterval(async () => { roster = (await db("roster").catch(() => null)) || roster; }, 5 * 60 * 1000);
setInterval(loadInstructions, 5 * 60 * 1000);
setInterval(tick, 3000);
setInterval(poolTick, 4000);
setTimeout(checkSiteStats, 12000);            // أول فحص بعد التشغيل بشوية
setInterval(checkSiteStats, 60 * 60 * 1000);  // وبعدها كل ساعة بالظبط
process.on("SIGINT", async () => {
  if (uid) await db(`status/${uid}`, "PATCH", { online: false, doing: null, with: null }).catch(() => {});
  process.exit(0);
});

let busy = false;
async function tick() {
  if (busy) return; busy = true;
  try {
    const inbox = (await db(`inbox/${uid}`)) || {};
    for (const [id, t] of Object.entries(inbox)) if (t && t.state === "new") await processTask(id, t);
  } catch (e) { console.error(e.message); }
  busy = false;
}
