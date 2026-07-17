const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { URL } = require("url");

const PORT = process.env.PORT || 3000;
const APP_DOMAIN = process.env.APP_DOMAIN || "cleratianuniversitymanagement.com";
const CANONICAL_ORIGIN = process.env.CANONICAL_ORIGIN || `https://${APP_DOMAIN}`;
const ENFORCE_CANONICAL_HOST = process.env.ENFORCE_CANONICAL_HOST === "true";
const PUBLIC_DIR = path.join(__dirname, "public");
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "db.json");
const sessions = new Map();

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8"
};

function ensureDatabase() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(
      DB_FILE,
      JSON.stringify(
        {
          users: [],
          students: [
            {
              id: crypto.randomUUID(),
              name: "Maya Thompson",
              email: "maya.thompson@example.edu",
              course: "Computer Science",
              grade: "A",
              phone: "+1 555 0198",
              status: "Active",
              joined: "2026-01-14"
            },
            {
              id: crypto.randomUUID(),
              name: "Leo Martinez",
              email: "leo.martinez@example.edu",
              course: "Business Analytics",
              grade: "B+",
              phone: "+1 555 0134",
              status: "Active",
              joined: "2025-09-02"
            },
            {
              id: crypto.randomUUID(),
              name: "Aisha Khan",
              email: "aisha.khan@example.edu",
              course: "Digital Design",
              grade: "A-",
              phone: "+1 555 0176",
              status: "On Leave",
              joined: "2025-11-21"
            }
          ]
        },
        null,
        2
      )
    );
  }
}

function readDb() {
  ensureDatabase();
  return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
}

function writeDb(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, originalHash] = stored.split(":");
  const testHash = crypto.scryptSync(password, salt, 64).toString("hex");
  return crypto.timingSafeEqual(Buffer.from(originalHash, "hex"), Buffer.from(testHash, "hex"));
}

function parseCookies(cookieHeader = "") {
  return cookieHeader.split(";").reduce((cookies, pair) => {
    const [rawKey, ...rawValue] = pair.trim().split("=");
    if (rawKey) cookies[rawKey] = decodeURIComponent(rawValue.join("="));
    return cookies;
  }, {});
}

function getSessionUser(req) {
  const cookies = parseCookies(req.headers.cookie);
  return cookies.sms_session ? sessions.get(cookies.sms_session) || null : null;
}

function sendJson(res, status, payload, headers = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "X-App-Domain": APP_DOMAIN,
    ...headers
  });
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 1_000_000) {
        reject(new Error("Request body is too large."));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!data) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(data));
      } catch (error) {
        reject(new Error("Invalid JSON body."));
      }
    });
  });
}

function requireAuth(req, res) {
  const user = getSessionUser(req);
  if (!user) sendJson(res, 401, { error: "Authentication required." });
  return user;
}

function sanitizeStudent(input) {
  return {
    name: String(input.name || "").trim(),
    email: String(input.email || "").trim(),
    course: String(input.course || "").trim(),
    grade: String(input.grade || "").trim(),
    phone: String(input.phone || "").trim(),
    status: String(input.status || "").trim(),
    joined: String(input.joined || "").trim()
  };
}

function validateStudent(student) {
  const missing = ["name", "email", "course", "grade", "status", "joined"].filter((field) => !student[field]);
  if (missing.length) return `Missing required fields: ${missing.join(", ")}`;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(student.email)) return "Please enter a valid email address.";
  return null;
}

function statsFor(students) {
  return {
    totalStudents: students.length,
    activeStudents: students.filter((student) => student.status === "Active").length,
    courses: new Set(students.map((student) => student.course)).size,
    topGrades: students.filter((student) => student.grade.toUpperCase().startsWith("A")).length
  };
}

async function handleApi(req, res, pathname) {
  try {
    if (pathname === "/api/register" && req.method === "POST") {
      const body = await readBody(req);
      const name = String(body.name || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");

      if (!name || !email || password.length < 6) {
        sendJson(res, 400, { error: "Name, email, and a 6+ character password are required." });
        return;
      }

      const db = readDb();
      if (db.users.some((user) => user.email === email)) {
        sendJson(res, 409, { error: "An account with this email already exists." });
        return;
      }

      const user = { id: crypto.randomUUID(), name, email, passwordHash: hashPassword(password) };
      db.users.push(user);
      writeDb(db);

      const sessionId = crypto.randomUUID();
      sessions.set(sessionId, { id: user.id, name: user.name, email: user.email });
      sendJson(res, 201, { user: sessions.get(sessionId) }, {
        "Set-Cookie": `sms_session=${encodeURIComponent(sessionId)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400`
      });
      return;
    }

    if (pathname === "/api/health" && req.method === "GET") {
      sendJson(res, 200, {
        ok: true,
        app: "Cleratian University Management",
        domain: APP_DOMAIN
      });
      return;
    }

    if (pathname === "/api/login" && req.method === "POST") {
      const body = await readBody(req);
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const db = readDb();
      const user = db.users.find((candidate) => candidate.email === email);

      if (!user || !verifyPassword(password, user.passwordHash)) {
        sendJson(res, 401, { error: "Invalid email or password." });
        return;
      }

      const sessionId = crypto.randomUUID();
      const sessionUser = { id: user.id, name: user.name, email: user.email };
      sessions.set(sessionId, sessionUser);
      sendJson(res, 200, { user: sessionUser }, {
        "Set-Cookie": `sms_session=${encodeURIComponent(sessionId)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400`
      });
      return;
    }

    if (pathname === "/api/logout" && req.method === "POST") {
      const cookies = parseCookies(req.headers.cookie);
      if (cookies.sms_session) sessions.delete(cookies.sms_session);
      sendJson(res, 200, { ok: true }, {
        "Set-Cookie": "sms_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0"
      });
      return;
    }

    if (pathname === "/api/me" && req.method === "GET") {
      sendJson(res, 200, { user: getSessionUser(req) });
      return;
    }

    if (pathname === "/api/stats" && req.method === "GET") {
      if (!requireAuth(req, res)) return;
      sendJson(res, 200, statsFor(readDb().students));
      return;
    }

    if (pathname === "/api/students" && req.method === "GET") {
      if (!requireAuth(req, res)) return;
      const requestUrl = new URL(req.url, `http://${req.headers.host}`);
      const query = String(requestUrl.searchParams.get("q") || "").trim().toLowerCase();
      const students = readDb().students.filter((student) => {
        if (!query) return true;
        return [student.name, student.email, student.course, student.grade, student.status].join(" ").toLowerCase().includes(query);
      });
      sendJson(res, 200, { students });
      return;
    }

    if (pathname === "/api/students" && req.method === "POST") {
      if (!requireAuth(req, res)) return;
      const student = sanitizeStudent(await readBody(req));
      const validationError = validateStudent(student);
      if (validationError) {
        sendJson(res, 400, { error: validationError });
        return;
      }

      const db = readDb();
      const created = { id: crypto.randomUUID(), ...student };
      db.students.unshift(created);
      writeDb(db);
      sendJson(res, 201, { student: created });
      return;
    }

    const studentMatch = pathname.match(/^\/api\/students\/([a-f0-9-]+)$/i);
    if (studentMatch && req.method === "PUT") {
      if (!requireAuth(req, res)) return;
      const student = sanitizeStudent(await readBody(req));
      const validationError = validateStudent(student);
      if (validationError) {
        sendJson(res, 400, { error: validationError });
        return;
      }

      const db = readDb();
      const index = db.students.findIndex((candidate) => candidate.id === studentMatch[1]);
      if (index === -1) {
        sendJson(res, 404, { error: "Student not found." });
        return;
      }

      db.students[index] = { id: db.students[index].id, ...student };
      writeDb(db);
      sendJson(res, 200, { student: db.students[index] });
      return;
    }

    if (studentMatch && req.method === "DELETE") {
      if (!requireAuth(req, res)) return;
      const db = readDb();
      const countBefore = db.students.length;
      db.students = db.students.filter((candidate) => candidate.id !== studentMatch[1]);
      if (db.students.length === countBefore) {
        sendJson(res, 404, { error: "Student not found." });
        return;
      }
      writeDb(db);
      sendJson(res, 200, { ok: true });
      return;
    }

    sendJson(res, 404, { error: "API route not found." });
  } catch (error) {
    sendJson(res, 500, { error: error.message || "Unexpected server error." });
  }
}

function serveStatic(req, res, pathname) {
  const requested = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(PUBLIC_DIR, requested));

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      fs.readFile(path.join(PUBLIC_DIR, "index.html"), (fallbackError, fallback) => {
        if (fallbackError) {
          res.writeHead(404);
          res.end("Not found");
          return;
        }
        res.writeHead(200, { "Content-Type": contentTypes[".html"], "X-App-Domain": APP_DOMAIN });
        res.end(fallback);
      });
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": contentTypes[ext] || "application/octet-stream", "X-App-Domain": APP_DOMAIN });
    res.end(content);
  });
}

ensureDatabase();

http
  .createServer((req, res) => {
    const requestUrl = new URL(req.url, `http://${req.headers.host}`);
    const pathname = decodeURIComponent(requestUrl.pathname);
    const host = String(req.headers.host || "").split(":")[0].toLowerCase();

    if (ENFORCE_CANONICAL_HOST && host && host !== APP_DOMAIN && host !== `www.${APP_DOMAIN}`) {
      res.writeHead(308, { Location: `${CANONICAL_ORIGIN}${requestUrl.pathname}${requestUrl.search}` });
      res.end();
      return;
    }

    if (pathname.startsWith("/api/")) {
      handleApi(req, res, pathname);
      return;
    }

    serveStatic(req, res, pathname);
  })
  .listen(PORT, () => {
    console.log(`Cleratian University Management running locally at http://localhost:${PORT}`);
    console.log(`Production domain: ${CANONICAL_ORIGIN}`);
  });
