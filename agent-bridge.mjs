// agent-bridge.mjs — v2 — يربط وكيل حقيقي (Muse / Instinct / أي وكيل) بالمكتب
// التشغيل:  node agent-bridge.mjs     (Node 18 أو أحدث)
// شغّل نسخة منه لكل وكيل بحساب مختلف (AGENT_USER / AGENT_PASS من تبويب «الفريق»)
//
// الجديد في v2:
//  1) بيحمّل تعليمات المدير الإلزامية (instructions) أول ما يشتغل ويلتزم بيها
//     وبيبعتها للوكيل مع كل مهمة (ctx.instructions).
//  2) توزيع الشغل الذكي: لو المدير فعّل «توزيع شغل» (workpool) — الوكيل بيستلم
//     نطاق (من – إلى) بحجز آمن عبر ETag transaction: مستحيل وكيلين ياخدوا نفس
//     النطاق، بيحدّث تقدمه أول بأول، ولما يخلّص يطلب النطاق اللي بعده تلقائيًا
//     لحد ما الدفعة كلها تخلص. لو المدير أوقف التوزيع مؤقتًا بيقف وبيحفظ تقدمه.
//  3) نظام الأوامر والتعاون والحالة زي v1 بالظبط.

const API_KEY = "AIzaSyB2X0thfyadBk2ftoSWHrdFnvxMmzxeTqM";
const DB = "https://aiwork-42266-default-rtdb.firebaseio.com";
const USER = process.env.AGENT_USER || "muse1";
const PASS = process.env.AGENT_PASS || "change-me";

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
   تعليمات المدير الإلزامية — بتتحمل أول ما تتوصل وبتتجدد
===================================================== */
async function loadInstructions() {
  try {
    const v = await db("instructions");
    INSTRUCTIONS = (v && typeof v.md === "string") ? v.md : "";
    if (INSTRUCTIONS) console.log("\n📋 تعليمات المدير (إلزامية — التزم بيها):\n" + INSTRUCTIONS + "\n");
  } catch (e) { console.error("instructions:", e.message); }
}

/* ------------------------------------------------------------------
   هنا بتوصّل الوكيل الحقيقي. دالتين:

   1) handleTask(task, ctx) — الأوامر اللي بيبعتها المدير
      task.text / task.files[{name,url}] / task.collab[uids]
      ctx.instructions  -> نص تعليمات المدير الإلزامية (نفّذها)
      ctx.doing("...")  -> يظهر فوق راس الوكيل في المكتب
      ctx.collaborate(["uidزميل"], "...") -> غرفة التعاون
      ctx.roster        -> { uid: {name,type,color} }

   2) handleWorkItem(item, index, ctx) — توزيع الشغل
      لو الدفعة مربوطة بملف أسماء: item = السطر (الاسم) و index = رقمه
      لو مفيش ملف: item = null واشتغل بالـ index
      لازم ترجع بسرعة لكل عنصر (النتيجة اكتبها أنت براحتك في ملف/DB خارجي)
------------------------------------------------------------------ */
async function handleTask(task, ctx) {
  await ctx.doing("بفهم الأمر...");
  // مثال: استدعي الـ API بتاع Muse أو Instinct هنا
  // const reply = await fetch("https://YOUR-AGENT-API", {...}).then(r => r.json());
  const reply = "تم استلام: " + task.text; // <-- استبدلها
  return reply;
}
async function handleWorkItem(item, index, ctx) {
  // <-- استبدلها بشغلك الحقيقي على العنصر
  // مثال: await processName(item, index, ctx.instructions)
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
await login();
roster = (await db("roster")) || {};
await setStatus("", []);
await loadInstructions();
console.log("connected as", USER, uid);
setInterval(renew, 50 * 60 * 1000);
setInterval(() => db(`status/${uid}`, "PATCH", { online: true, lastSeen: now() }).catch(() => {}), 30 * 1000);
setInterval(async () => { roster = (await db("roster").catch(() => null)) || roster; }, 5 * 60 * 1000);
setInterval(loadInstructions, 5 * 60 * 1000);
setInterval(tick, 3000);
setInterval(poolTick, 4000);
process.on("SIGINT", async () => {
  await db(`status/${uid}`, "PATCH", { online: false, doing: null, with: null }).catch(() => {});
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
