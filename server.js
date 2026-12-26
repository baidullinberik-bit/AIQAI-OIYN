
const express = require("express");
const http = require("http");
const path = require("path");
const QRCode = require("qrcode");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: true,
    methods: ["GET", "POST"]
  }
});

const PORT = process.env.PORT || 3000;

// HTML, CSS және JavaScript файлдары
app.use(express.static(path.join(__dirname, "public")));

// Басты бет
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// Телефонға арналған қосылу беті
app.get("/join", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "join.html"));
});

// Денсаулықты тексеру
app.get("/health", (req, res) => {
  res.json({
    ok: true,
    app: "AIQAI OIYN"
  });
});

// QR код және қосылу сілтемесі
app.get("/api/info", async (req, res) => {
  const base = process.env.RENDER_EXTERNAL_URL
    ? `https://${process.env.RENDER_EXTERNAL_URL.replace(/^https?:\/\//, "")}`
    : `${req.protocol}://${req.get("host")}`;

  const joinUrl = `${base}/join`;

  try {
    const qr = await QRCode.toDataURL(joinUrl, {
      width: 300,
      margin: 1,
      errorCorrectionLevel: "M"
    });

    res.json({
      joinUrl,
      qr
    });
  } catch (error) {
    console.error("QR қатесі:", error);
    res.status(500).json({
      error: "QR жасау мүмкін болмады"
    });
  }
});

// Қатысушылар
const players = new Map();

let game = {
  status: "lobby",
  endsAt: null,
  startedAt: null
};

// Қатысушылар тізімі
function publicPlayers() {
  return [...players.values()]
    .map(p => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      level: Math.round(p.level || 0),
      shoutSeconds: Number((p.shoutSeconds || 0).toFixed(1)),
      bestSeconds: Number((p.bestSeconds || 0).toFixed(1)),
      score: Math.round(p.score || 0)
    }))
    .sort((a, b) =>
      b.score - a.score ||
      b.bestSeconds - a.bestSeconds
    );
}

// Барлық экранға ақпарат жіберу
function broadcast() {
  io.emit("state", {
    game,
    players: publicPlayers()
  });
}

// Ойынды аяқтау
function finishGame() {
  if (game.status !== "running") return;

  game.status = "finished";
  game.endsAt = Date.now();

  for (const p of players.values()) {
    p.activeShoutStart = null;
    p.shoutSeconds = 0;
  }

  broadcast();
}

// Ойын таймері
const ticker = setInterval(() => {
  if (game.status === "running") {
    if (Date.now() >= game.endsAt) {
      finishGame();
    } else {
      broadcast();
    }
  }
}, 500);

// Socket.IO байланысы
io.on("connection", socket => {
  console.log("Қосылған құрылғы:", socket.id);

  // Қосылған құрылғыға ағымдағы жағдайды жіберу
  socket.emit("state", {
    game,
    players: publicPlayers()
  });

  // Қатысушыны тіркеу
  socket.on("join", payload => {
    if (game.status !== "lobby") {
      socket.emit(
        "join-error",
        "Ойын басталып кетті. Келесі раундты күтіңіз."
      );
      return;
    }

    const name = String(payload?.name || "")
      .trim()
      .slice(0, 20);

    const allowedAvatars = [
      "man",
      "woman",
      "boy",
      "girl"
    ];

    const avatar = allowedAvatars.includes(payload?.avatar)
      ? payload.avatar
      : "man";

    if (!name) {
      socket.emit("join-error", "Атыңызды жазыңыз.");
      return;
    }

    players.set(socket.id, {
      id: socket.id,
      name,
      avatar,
      level: 0,
      score: 0,
      shoutSeconds: 0,
      bestSeconds: 0,
      activeShoutStart: null,
      lastUpdate: 0
    });

    socket.emit("joined", {
      id: socket.id
    });

    console.log("Қатысушы қосылды:", name);

    broadcast();
  });

  // Микрофон дыбысын қабылдау
  socket.on("audio-level", raw => {
    if (game.status !== "running") return;

    const p = players.get(socket.id);
    if (!p) return;

    const now = Date.now();

    if (now - p.lastUpdate < 100) return;
    p.lastUpdate = now;

    const rms = Math.max(
      0,
      Math.min(1, Number(raw?.rms) || 0)
    );

    // Салыстырмалы дыбыс деңгейі
    const level = Math.max(
      0,
      Math.min(100, Math.round(rms * 250))
    );

    const threshold = 9;

    p.level = level;

    if (level >= threshold) {
      if (!p.activeShoutStart) {
        p.activeShoutStart = now;
      }

      p.shoutSeconds =
        (now - p.activeShoutStart) / 1000;

      p.bestSeconds = Math.max(
        p.bestSeconds,
        p.shoutSeconds
      );

      // Ұпай: дыбыс күші мен үздіксіз айқай ұзақтығы
      p.score += (level / 100) * 0.12;
    } else {
      p.activeShoutStart = null;
      p.shoutSeconds = 0;
    }
  });

  // Ойынды бастау
  socket.on("start-game", () => {
    if (game.status !== "lobby") return;
    if (players.size === 0) return;

    const now = Date.now();

    game = {
      status: "running",
      startedAt: now,
      endsAt: now + 120000
    };

    for (const p of players.values()) {
      p.level = 0;
      p.score = 0;
      p.shoutSeconds = 0;
      p.bestSeconds = 0;
      p.activeShoutStart = null;
    }

    console.log("АЙҚАЙ ОЙЫН басталды!");

    broadcast();
  });

  // Жаңа раунд
  socket.on("new-round", () => {
    if (game.status !== "finished") return;

    game = {
      status: "lobby",
      startedAt: null,
      endsAt: null
    };

    players.clear();

    console.log("Жаңа раунд дайын.");

    broadcast();
  });

  // Қатысушы ажыратылды
  socket.on("disconnect", () => {
    const player = players.get(socket.id);

    if (player) {
      console.log("Қатысушы шықты:", player.name);
      players.delete(socket.id);
      broadcast();
    }
  });
});

// Серверді іске қосу
server.listen(PORT, () => {
  console.log(
    `АЙҚАЙ ОЙЫН сервері ${PORT} портында іске қосылды`
  );
});

// Сервер жабылғанда таймерді тазалау
process.on("SIGTERM", () => {
  clearInterval(ticker);
  server.close();
});
