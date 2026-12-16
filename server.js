const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const UPLOADS = path.join(DATA_DIR, "uploads");
const DB_FILE = path.join(DATA_DIR, "photos.json");
const VALID = ["majella","jella","james","jaylord","aaron","aron","monteza","ashley","mae","eduard","janry","menard"];
const ADMIN_PASS = process.env.ADMIN_PASS || "pitaya";
const MAX_BODY = 3 * 1024 * 1024; // 3 MB per upload

fs.mkdirSync(UPLOADS, { recursive: true });
let photos = [];
try { photos = JSON.parse(fs.readFileSync(DB_FILE, "utf8")); } catch {}
const save = () => fs.writeFileSync(DB_FILE, JSON.stringify(photos));

const send = (res, code, body, type = "application/json") => {
  res.writeHead(code, { "Content-Type": type });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};

http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");

  if (req.method === "GET" && url.pathname === "/api/photos") {
    return send(res, 200, [...photos].reverse());
  }

  if (req.method === "POST" && url.pathname === "/api/upload") {
    let size = 0; const chunks = [];
    req.on("data", c => {
      size += c.length;
      if (size > MAX_BODY) { send(res, 413, { error: "The picture is too large." }); req.destroy(); }
      else chunks.push(c);
    });
    req.on("end", () => {
      if (res.writableEnded) return;
      let b;
      try { b = JSON.parse(Buffer.concat(chunks).toString()); } catch { return send(res, 400, { error: "Bad request" }); }
      const name = String(b.name || "").trim().toLowerCase();
      if (!VALID.includes(name)) return send(res, 403, { error: "Invalid name." });
      const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.img || ""));
      if (!m) return send(res, 400, { error: "Only JPEG images are accepted." });
      const file = crypto.randomBytes(8).toString("hex") + ".jpg";
      fs.writeFileSync(path.join(UPLOADS, file), Buffer.from(m[1], "base64"));
      photos.push({ id: file, name, file, createdAt: Date.now() });
      save();
      send(res, 200, { ok: true });
    });
    return;
  }

  if (req.method === "POST" && (url.pathname === "/api/delete" || url.pathname === "/api/reset")) {
    const chunks = [];
    req.on("data", c => chunks.push(c));
    req.on("end", () => {
      let b;
      try { b = JSON.parse(Buffer.concat(chunks).toString()); } catch { return send(res, 400, { error: "Bad request" }); }
      if (b.pass !== ADMIN_PASS) return send(res, 403, { error: "Wrong admin password." });

      if (url.pathname === "/api/reset") {
        photos.forEach(p => { try { fs.unlinkSync(path.join(UPLOADS, path.basename(p.file))); } catch {} });
        photos = [];
        save();
        return send(res, 200, { ok: true });
      }

      const idx = photos.findIndex(p => p.id === b.id);
      if (idx === -1) return send(res, 404, { error: "Photo not found." });
      const [removed] = photos.splice(idx, 1);
      try { fs.unlinkSync(path.join(UPLOADS, path.basename(removed.file))); } catch {}
      save();
      send(res, 200, { ok: true });
    });
    return;
  }

  if (req.method === "GET" && url.pathname.startsWith("/uploads/")) {
    const f = path.basename(url.pathname);
    const p = path.join(UPLOADS, f);
    if (!fs.existsSync(p)) return send(res, 404, "Not found", "text/plain");
    return send(res, 200, fs.readFileSync(p), "image/jpeg");
  }

  if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
    return send(res, 200, fs.readFileSync(path.join(__dirname, "public", "index.html")), "text/html; charset=utf-8");
  }

  send(res, 404, "Not found", "text/plain");
}).listen(PORT, () => console.log("Photo Wall running on port " + PORT));
