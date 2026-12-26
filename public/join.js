const socket = io();
const $ = id => document.getElementById(id);
let selectedAvatar = "man", joined = false, micStream = null, audioContext = null, analyser = null, sendLoop = null;
const avatarEmoji = {man:"👨",woman:"👩",boy:"👦",girl:"👧"};
document.querySelectorAll(".avatar").forEach(btn=>btn.addEventListener("click",()=>{
  document.querySelectorAll(".avatar").forEach(x=>x.classList.remove("selected"));
  btn.classList.add("selected"); selectedAvatar = btn.dataset.avatar;
}));
$("join-button").addEventListener("click",()=>{
  const name = $("player-name").value.trim();
  if(!name){$("join-message").textContent="Алдымен есіміңізді жазыңыз.";return}
  socket.emit("join",{name,avatar:selectedAvatar});
});
socket.on("joined",()=>{
  joined=true; $("join-form").classList.add("hidden"); $("waiting").classList.remove("hidden");
  $("welcome-name").textContent=$("player-name").value.trim(); $("my-avatar").textContent=avatarEmoji[selectedAvatar];
});
socket.on("join-error",msg=>$("join-message").textContent=msg);
socket.on("state",state=>{
  if(!joined)return;
  if(state.game.status==="running"){
    $("mic-status").textContent="Жарыс басталды! Микрофонды қосып, айқайлаңыз.";
    if(micStream && !sendLoop) startMeter();
  } else if(state.game.status==="finished"){
    $("mic-status").textContent="Жарыс аяқталды. Нәтижені теледидардан көріңіз.";
    stopMeter();
  } else $("mic-status").textContent="Теледидардан ойынның басталуын күтіңіз.";
});
$("mic-button").addEventListener("click",async()=>{
  try {
    micStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
    $("mic-status").textContent="Микрофон қосылды. Ойын басталғанда дыбыс есептеледі.";
    if(sendLoop) startMeter();
  } catch(e) { $("mic-status").textContent="Микрофонға рұқсат берілмеді. Браузер баптауынан рұқсат беріңіз."; }
});
function startMeter(){
  if(!micStream || sendLoop || !audioContext && !window.AudioContext)return;
  audioContext=new AudioContext(); analyser=audioContext.createAnalyser(); analyser.fftSize=1024;
  audioContext.createMediaStreamSource(micStream).connect(analyser);
  const data=new Uint8Array(analyser.fftSize);
  sendLoop=setInterval(()=>{
    analyser.getByteTimeDomainData(data);
    let sum=0; for(const v of data){const x=(v-128)/128;sum+=x*x}
    const rms=Math.sqrt(sum/data.length);
    const normalized=Math.min(1,rms*4);
    $("phone-meter-fill").style.width=Math.min(100,normalized*250)+"%";
    socket.emit("audio-level",{rms:normalized});
  },120);
}
function stopMeter(){
  if(sendLoop){clearInterval(sendLoop);sendLoop=null}
  if(micStream){micStream.getTracks().forEach(t=>t.stop());micStream=null}
  if(audioContext){audioContext.close();audioContext=null}
}