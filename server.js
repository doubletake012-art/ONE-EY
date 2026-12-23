const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 3000;
const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const SUPABASE_KEY = process.env.SUPABASE_KEY || "";
const BUCKET = process.env.SUPABASE_BUCKET || "photos";
const VALID = ["majella","jella","james","jaylord","aaron","aron","monteza","ashley","mae","eduard","janry","menard"];
const ADMIN_PASS = process.env.ADMIN_PASS;
const MAX_BODY = 3 * 1024 * 1024; // 3 MB per upload
const FILE_RE = /^(\d+)-([a-z]+)-[a-f0-9]+\.jpg$/; // time-name-random.jpg

if (!SUPABASE_URL || !SUPABASE_KEY || !ADMIN_PASS) {
  console.error("Set SUPABASE_URL, SUPABASE_KEY and ADMIN_PASS first.");
  process.exit(1);
}

async function storage(method, route, body, type = "application/json") {
  const r = await fetch(SUPABASE_URL + "/storage/v1/object" + route, {
    method,
    headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY, "Content-Type": type },
    body
  });
  if (!r.ok) throw new Error("Supabase " + r.status + ": " + await r.text());
  return r.json();
}

// The file names are the database, so there is no photos.json to lose.
async function listPhotos() {
  const all = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await storage("POST", "/list/" + BUCKET, JSON.stringify({
      prefix: "", limit: 1000, offset, sortBy: { column: "name", order: "desc" }
    }));
    for (const f of page) {
      const m = FILE_RE.exec(f.name);
      if (m) all.push({ id: f.name, file: f.name, name: m[2], createdAt: Number(m[1]) });
    }
    if (page.length < 1000) return all;
  }
}

const remove = files => storage("DELETE", "/" + BUCKET, JSON.stringify({ prefixes: files }));

const send = (res, code, body, type = "application/json") => {
  res.writeHead(code, { "Content-Type": type });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};

function readJson(req, res) {
  return new Promise(resolve => {
    let size = 0; const chunks = [];
    req.on("data", c => {
      size += c.length;
      if (size > MAX_BODY) { send(res, 413, { error: "The picture is too large." }); req.destroy(); resolve(null); }
      else chunks.push(c);
    });
    req.on("end", () => {
      if (res.writableEnded) return resolve(null);
      try { resolve(JSON.parse(Buffer.concat(chunks).toString()) || {}); }
      catch { send(res, 400, { error: "Bad request" }); resolve(null); }
    });
  });
}

async function handle(req, res) {
  const url = new URL(req.url, "http://x");
  const route = req.method + " " + url.pathname;

  if (route === "GET /api/photos") return send(res, 200, await listPhotos());

  if (route === "POST /api/upload") {
    const b = await readJson(req, res);
    if (!b) return;
    const name = String(b.name || "").trim().toLowerCase();
    if (!VALID.includes(name)) return send(res, 403, { error: "Invalid name." });
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.img || ""));
    if (!m) return send(res, 400, { error: "Only JPEG images are accepted." });
    const file = Date.now() + "-" + name + "-" + crypto.randomBytes(4).toString("hex") + ".jpg";
    await storage("POST", "/" + BUCKET + "/" + file, Buffer.from(m[1], "base64"), "image/jpeg");
    return send(res, 200, { ok: true });
  }

  if (route === "POST /api/delete" || route === "POST /api/reset") {
    const b = await readJson(req, res);
    if (!b) return;
    if (b.pass !== ADMIN_PASS) return send(res, 403, { error: "Wrong admin password." });
    if (url.pathname === "/api/reset") {
      const files = (await listPhotos()).map(p => p.file);
      for (let i = 0; i < files.length; i += 1000) await remove(files.slice(i, i + 1000));
    } else {
      if (!FILE_RE.test(String(b.id))) return send(res, 404, { error: "Photo not found." });
      await remove([b.id]);
    }
    return send(res, 200, { ok: true });
  }

  if (req.method === "GET" && url.pathname.startsWith("/uploads/")) {
    const f = path.basename(url.pathname);
    if (!FILE_RE.test(f)) return send(res, 404, "Not found", "text/plain");
    res.writeHead(302, { Location: SUPABASE_URL + "/storage/v1/object/public/" + BUCKET + "/" + f });
    return res.end();
  }

  if (route === "GET /" || route === "GET /index.html") {
    return send(res, 200, fs.readFileSync(path.join(__dirname, "public", "index.html")), "text/html; charset=utf-8");
  }

  send(res, 404, "Not found", "text/plain");
}

http.createServer((req, res) => {
  handle(req, res).catch(e => {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: "Server error." });
  });
}).listen(PORT, () => console.log("Photo Wall running on port " + PORT));
