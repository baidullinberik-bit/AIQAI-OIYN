const express = require("express");
const http = require("http");
const path = require("path");
const QRCode = require("qrcode");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true } });
const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, "public")));
app.get("/health", (_req, res) => res.json({ ok: true, app: "AIQAI OIYN" }));

const players = new Map();
let game = { status: "lobby", endsAt: null, startedAt: null };

function publicPlayers() {
  return [...players.values()]
    .map(p => ({ id: p.id, name: p.name, avatar: p.avatar, level: Math.round(p.level || 0),
      shoutSeconds: Number((p.shoutSeconds || 0).toFixed(1)),
      bestSeconds: Number((p.bestSeconds || 0).toFixed(1)),
      score: Math.round((p.score || 0)) }))
    .sort((a, b) => b.score - a.score || b.bestSeconds - a.bestSeconds);
}
function broadcast() {
  io.emit("state", { game, players: publicPlayers() });
}
function finishGame() {
  if (game.status !== "running") return;
  game.status = "finished";
  game.endsAt = Date.now();
  for (const p of players.values()) p.activeShoutStart = null;
  broadcast();
}
const ticker = setInterval(() => {
  if (game.status === "running" && Date.now() >= game.endsAt) finishGame();
  else if (game.status === "running") broadcast();
}, 500);

app.get("/api/info", async (req, res) => {
  const base = process.env.RENDER_EXTERNAL_URL || `${req.protocol}://${req.get("host")}`;
  const joinUrl = `${base}/join`;
  try {
    const qr = await QRCode.toDataURL(joinUrl, { width: 300, margin: 1, errorCorrectionLevel: "M" });
    res.json({ joinUrl, qr });
  } catch {
    res.status(500).json({ error: "QR жасау мүмкін болмады" });
  }
});

io.on("connection", socket => {
  socket.emit("state", { game, players: publicPlayers() });

  socket.on("join", payload => {
    if (game.status !== "lobby") {
      socket.emit("join-error", "Ойын басталып кетті. Келесі раундты күтіңіз.");
      return;
    }
    const name = String(payload?.name || "").trim().slice(0, 20);
    const avatar = ["man", "woman", "boy", "girl"].includes(payload?.avatar) ? payload.avatar : "man";
    if (!name) {
      socket.emit("join-error", "Атыңызды жазыңыз.");
      return;
    }
    players.set(socket.id, { id: socket.id, name, avatar, level: 0, score: 0,
      shoutSeconds: 0, bestSeconds: 0, activeShoutStart: null, lastUpdate: 0 });
    socket.emit("joined", { id: socket.id });
    broadcast();
  });

  socket.on("audio-level", raw => {
    if (game.status !== "running") return;
    const p = players.get(socket.id);
    if (!p) return;
    const now = Date.now();
    if (now - p.lastUpdate < 100) return;
    p.lastUpdate = now;

    // Client sends normalized microphone RMS (0..1). This is a relative loudness index,
    // not a calibrated sound-pressure measurement in dB.
    const rms = Math.max(0, Math.min(1, Number(raw?.rms) || 0));
    const level = Math.max(0, Math.min(100, Math.round(rms * 250)));
    const threshold = 9; // ignore room noise below this normalized level
    p.level = level;

    if (level >= threshold) {
      if (!p.activeShoutStart) p.activeShoutStart = now;
      p.shoutSeconds = (now - p.activeShoutStart) / 1000;
      p.bestSeconds = Math.max(p.bestSeconds, p.shoutSeconds);
      // Score rewards both sustained shouting and loudness.
      p.score += (level / 100) * 0.12;
    } else {
      p.activeShoutStart = null;
      p.shoutSeconds = 0;
    }
  });

  socket.on("disconnect", () => {
    players.delete(socket.id);
    broadcast();
  });
});

io.on("connection", socket => {
  socket.on("start-game", () => {
    if (socket.handshake.headers["x-forwarded-for"] || true) {
      if (game.status !== "lobby" || players.size === 0) return;
      game = { status: "running", startedAt: Date.now(), endsAt: Date.now() + 120000 };
      for (const p of players.values()) {
        p.level = 0; p.score = 0; p.shoutSeconds = 0; p.bestSeconds = 0; p.activeShoutStart = null;
      }
      broadcast();
    }
  });
  socket.on("new-round", () => {
    if (game.status !== "finished") return;
    game = { status: "lobby", startedAt: null, endsAt: null };
    players.clear();
    broadcast();
  });
});

server.listen(PORT, () => console.log(`АЙҚАЙ ОЙЫН сервері ${PORT} портында іске қосылды`));