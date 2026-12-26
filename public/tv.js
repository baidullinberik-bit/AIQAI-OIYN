const socket = io();
const $ = id => document.getElementById(id);
let latest = { game: { status: "lobby" }, players: [] };
async function loadQR() {
  try { const data = await fetch("/api/info").then(r => r.json()); $("qr-image").src = data.qr; }
  catch(e) { console.error(e); }
}
function fmtTime(n) { const s = Math.max(0, Math.floor(n)); return `${String(Math.floor(s/60)).padStart(2,"0")}:${String(s%60).padStart(2,"0")}`; }
function render(state) {
  latest = state;
  const players = state.players || [];
  $("player-count").textContent = players.length;
  $("lobby-count").textContent = players.length;
  const status = state.game.status;
  $("lobby-screen").classList.toggle("hidden", status !== "lobby");
  $("game-screen").classList.toggle("hidden", status !== "running");
  $("result-screen").classList.toggle("hidden", status !== "finished");
  $("start-button").disabled = players.length === 0;
  if (status === "running") $("timer").textContent = fmtTime((state.game.endsAt - Date.now()) / 1000);
  else $("timer").textContent = status === "finished" ? "00:00" : "02:00";

  if (status === "running") {
    $("top-ten").innerHTML = players.slice(0,10).map((p,i) => `
      <div class="player-row"><div class="player-name"><span class="player-rank">${i+1}.</span>${avatar(p.avatar)} ${esc(p.name)}</div>
      <div class="eq">${Array.from({length:24},(_,j)=>`<i style="--h:${Math.max(3,Math.random()*Math.max(5,p.level)*.28)}px"></i>`).join("")}</div>
      <div><div class="player-level">${p.level}%</div><div class="player-time">${p.bestSeconds.toFixed(1)}с</div></div></div>`).join("") || "<p>Қатысушылар күтілуде...</p>";
    $("full-ranking").innerHTML = players.map((p,i)=>`<div class="ranking-row"><span>${i+1}</span><span>${avatar(p.avatar)} ${esc(p.name)}</span><span>${p.score.toFixed(0)}</span></div>`).join("");
  }
  if (status === "finished") {
    const winners = players.slice(0,3);
    const order = [winners[1], winners[0], winners[2]];
    $("podium").innerHTML = order.map((p,i)=>p?`<div class="podium-item ${i===1?"first":i===0?"second":""}"><div class="place">${i===1?"🥇":i===0?"🥈":"🥉"}</div><strong>${esc(p.name)}</strong><p>${p.score.toFixed(0)} ұпай</p></div>`:"").join("");
  }
}
function avatar(a){return ({man:"👨",woman:"👩",boy:"👦",girl:"👧"})[a]||"👤"}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
socket.on("state",render);
$("start-button").addEventListener("click",()=>socket.emit("start-game"));
$("new-round").addEventListener("click",()=>socket.emit("new-round"));
loadQR(); setInterval(()=>{if(latest.game.status==="running") $("timer").textContent=fmtTime((latest.game.endsAt-Date.now())/1000)},200);