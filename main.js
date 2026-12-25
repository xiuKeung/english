const units = [window.ENGLISH_UNIT_1, window.ENGLISH_UNIT_2, window.ENGLISH_UNIT_3, window.ENGLISH_UNIT_4, window.ENGLISH_UNIT_5, window.ENGLISH_UNIT_6, window.ENGLISH_OTHER].filter(Boolean);
let unit = units[0];
const readyCourseId="shenzhen-hj-2025-grade-2-semester-1";
const courseCatalog=Array.from({length:6},(_,index)=>index+1).flatMap((grade)=>[1,2].map((semester)=>({id:`shenzhen-hj-2025-grade-${grade}-semester-${semester}`,label:`${["一","二","三","四","五","六"][grade-1]}年级 · ${semester===1?"上册":"下册"}`,ready:grade===2&&semester===1})));
const audioRoot = "./resources/curricula/shenzhen-hj-2025-grade-2-semester-1/audio";
const icons = { feel:"✋", see:"👀", smell:"🌼", hear:"👂", taste:"🍓", kitten:"🐱", puppy:"🐶", rabbit:"🐰", flowers:"💐", egg:"🥚" };
const state = { slow:false, selected:null, audio:null, queue:[], queueIndex:0, recorder:null, chunks:[], recordUrl:null, speechToken:0, speechWakeTimer:null, preferredVoice:null, practiceAutoTimer:null };
const preloadedPageImages = new Set();
const $ = (s) => document.querySelector(s);
const vocabStudy = $("#vocab-study"), vocabPractice = $("#vocab-practice"), vocabularySection = $("#vocabulary"), readerContent = $("#reader-content"), sentenceList = $("#sentence-list"), chosenLine = $("#chosen-line"), toast = $("#toast");
const learningState = { view:"reader", vocabView:"study", items:[], studyIndex:0, memorySession:null, question:null, answer:"", rounds:{}, record:null };
try {
  const savedView=localStorage.getItem("little-ear:learning-view"), savedVocabView=localStorage.getItem("little-ear:vocabulary-view");
  if (["reader","vocabulary","video"].includes(savedView)) learningState.view=savedView;
  if (["study","choice","listen-choice","dictation"].includes(savedVocabView)) learningState.vocabView=savedVocabView;
} catch (_) {}

function showToast(message) { toast.textContent = message; toast.classList.add("show"); clearTimeout(showToast.timer); showToast.timer = setTimeout(() => toast.classList.remove("show"), 2500); }
function fitHeroTitle() {
  const title=$("#unit-title"); if (!title) return;
  title.style.fontSize="";
  const styles=getComputedStyle(title), maximum=parseFloat(styles.fontSize), lineHeight=parseFloat(styles.lineHeight)/maximum;
  let size=maximum;
  // Keep the complete English title within two lines; shrink only as much as
  // needed after the unit text or available mobile width changes.
  while (size>10 && title.getBoundingClientRect().height>size*lineHeight*2+1) { size-=.5; title.style.fontSize=`${size}px`; }
}
function audioPath(id) { const unitId=id.match(/^u(\d{2})-/)?.[1]; return `${audioRoot}/${unitId?`unit-${Number(unitId)}`:"other"}/normal/${id}.m4a`; }
function setAudioSpeed(player, rate) {
  player.preservesPitch=true;
  if('webkitPreservesPitch' in player)player.webkitPreservesPitch=true;
  player.playbackRate=rate;
}
function optimizedPageImage(image) { return image.replace(/\.png$/i,".webp"); }
function resetPlaying() { document.querySelectorAll(".playing").forEach((node) => node.classList.remove("playing")); }
function clearSpeech({ cancel=true }={}) { state.speechToken += 1; if (state.speechWakeTimer) clearInterval(state.speechWakeTimer); state.speechWakeTimer=null; if (cancel && "speechSynthesis" in window) speechSynthesis.cancel(); }
function releaseAudioUrl(player) { if(player?.offlineBlobUrl) { URL.revokeObjectURL(player.offlineBlobUrl); player.offlineBlobUrl=null; } }
function stopAudio({ clearQueue=true }={}) { stopSpelling(); if (state.audio) { state.audio.pause(); state.audio.currentTime = 0; releaseAudioUrl(state.audio); state.audio = null; } clearSpeech(); if (clearQueue) state.queue=[]; resetPlaying(); }
function preferredEnglishVoice() {
  if (!("speechSynthesis" in window)) return null;
  const voices=speechSynthesis.getVoices();
  if (!voices.length) return null;
  const english=voices.filter((voice)=>/^en(-|_)/i.test(voice.lang));
  const femaleName=/(samantha|ava|aria|jenny|zira|karen|moira|tessa|allison|serena|victoria|female|google us english)/i;
  return english.find((voice)=>femaleName.test(voice.name)) || english.find((voice)=>/^en-us$/i.test(voice.lang)) || english[0] || null;
}
if ("speechSynthesis" in window) speechSynthesis.addEventListener?.("voiceschanged",()=>{ state.preferredVoice=preferredEnglishVoice(); });
function speakFallback(text, done) {
  if (!("speechSynthesis" in window)) { showToast("这个设备暂时不能播放语音。"); done?.(); return; }
  const wasBusy = speechSynthesis.speaking || speechSynthesis.pending;
  clearSpeech(); const token = state.speechToken; const utterance = new SpeechSynthesisUtterance(text); utterance.lang="en-US"; utterance.rate=state.slow ? .68 : .9; state.preferredVoice=preferredEnglishVoice() || state.preferredVoice; if (state.preferredVoice) utterance.voice=state.preferredVoice;
  const finish = () => { if (token !== state.speechToken) return; if (state.speechWakeTimer) clearInterval(state.speechWakeTimer); state.speechWakeTimer=null; done?.(); };
  utterance.onend=finish; utterance.onerror=finish;
  const start = () => {
    if (token !== state.speechToken) return;
    // iOS Safari can leave speech synthesis paused after a very short utterance.
    state.speechWakeTimer=setInterval(() => { if (token === state.speechToken) speechSynthesis.resume(); }, 250);
    speechSynthesis.resume(); speechSynthesis.speak(utterance); speechSynthesis.resume();
  };
  // Safari may silently ignore speak() immediately after cancel(). Only delay
  // when another utterance was actually active; fresh taps still speak now.
  if (wasBusy) setTimeout(start, 80); else start();
}
function play(item, node, done) {
  clearTimeout(state.practiceAutoTimer); state.practiceAutoTimer=null;
  stopSpelling();
  const recordingPaths = window.recordedEnglishPaths(item.text, item.id, item.isVocabulary);
  if (recordingPaths) {
    let index = 0;
    const next = () => {
      if (index < recordingPaths.length) playRecording(recordingPaths[index++], node, next);
      else done?.();
    };
    next();
    return;
  }
  const audioId=item.audioId||item.id;
  if (!window.ENGLISH_AUDIO_INDEX?.has(audioId)) { if (state.audio) { state.audio.pause(); state.audio.currentTime=0; state.audio=null; } resetPlaying(); node?.classList.add("playing"); speakFallback(item.text, () => { node?.classList.remove("playing"); done?.(); }); return; }
  playRecording(audioPath(audioId), node, done);
}

function playRecording(src, node, done) {
  stopAudio({clearQueue:false}); resetPlaying(); node?.classList.add("playing");
  const player = new Audio(src); state.audio = player;
  setAudioSpeed(player,state.slow?.5:1);
  const finish = () => { node?.classList.remove("playing"); releaseAudioUrl(player); if (state.audio === player) state.audio=null; done?.(); };
  player.addEventListener("ended", ()=>{ if(state.audio===player)finish(); }, { once:true });
  let recovering=false, retried=false;
  const report=(message)=>{
    if(state.audio!==player)return;
    node?.classList.remove("playing"); player.pause(); releaseAudioUrl(player); state.audio=null; showToast(message);
  };
  const failed=async(error)=>{
    if(state.audio!==player||recovering)return;
    if(retried) { report(error?.name==="NotAllowedError"?"请再次点击播放，开启读音。":"播放失败，请再次点击重试。"); return; }
    recovering=true; retried=true; player.pause();
    try {
      // Read the complete cached bytes directly: Blob playback avoids the
      // Android media Range request and works even before SW control is ready.
      let cached;
      if("caches" in window) {
        const cache=await caches.open("little-ear-offline");
        cached=await cache.match(src)||await caches.match(src);
      }
      if(state.audio!==player)return;
      if(!cached||cached.status!==200) {
        if("caches" in window)window.dispatchEvent(new Event("offline-audio-missing"));
        report("本地缺少完整读音，请联网后点击离线下载补齐。"); return;
      }
      const bytes=await cached.arrayBuffer();
      if(state.audio!==player)return;
      player.offlineBlobUrl=URL.createObjectURL(new Blob([bytes],{type:"audio/mp4"}));
      player.src=player.offlineBlobUrl; player.load(); setAudioSpeed(player,state.slow?.5:1);
      recovering=false;
      await player.play();
    } catch(retryError) {
      report(retryError?.name==="NotAllowedError"?"请再次点击播放，开启读音。":"播放失败，请再次点击重试。");
    } finally { recovering=false; }
  };
  player.addEventListener("error",failed);
  player.play().catch(failed);
}
function chooseSentence(item, node) { document.querySelectorAll(".line-card").forEach((el) => el.classList.remove("selected")); node.classList.add("selected"); state.selected=item; chosenLine.textContent=`跟读：${item.text}`; $("#record-button").disabled=false; }
function playNext() { if (state.queueIndex >= state.queue.length) { showToast("这一段听完啦，试试跟读吧！"); return; } const item=state.queue[state.queueIndex++]; const node=document.querySelector(`[data-id="${item.id}"]`); play(item,node,playNext); }
function beginQueue(items) { stopAudio(); state.queue=items; state.queueIndex=0; playNext(); }
const unit1Pages = [
  { label:"第 3 页 · 五感单词", image:"./resources/curricula/shenzhen-hj-2025-grade-2-semester-1/pages/unit-1-page-3.png", hotspots:[
    ["u01-inst-01", 15, 9, 54, 6], ["u01-word-feel", 32, 27, 7, 4], ["u01-word-see", 62, 27, 7, 4], ["u01-word-smell", 19, 43, 9, 4], ["u01-word-hear", 46, 43, 8, 4], ["u01-word-taste", 73, 43, 9, 4], ["u01-inst-02", 15, 48, 32, 5], ["u01-inst-03", 14, 53, 41, 5], ["u01-line-01", 75, 65, 16, 7]
  ]},
  { label:"第 4 页 · Daisy 的故事", image:"./resources/curricula/shenzhen-hj-2025-grade-2-semester-1/pages/unit-1-page-4.png", hotspots:[
    ["u01-inst-04", 17, 11, 25, 4], ["u01-inst-05", 17, 15, 27, 7], ["u01-inst-06", 17, 69, 25, 4], ["u01-word-kitten", 20, 33, 9, 4], ["u01-word-puppy", 37, 32, 10, 4], ["u01-word-rabbit", 20, 49, 10, 4], ["u01-word-flowers", 37, 49, 11, 4], ["u01-word-egg", 28, 64, 7, 4], ["u01-line-03", 64, 26, 24, 4], ["u01-line-04", 78, 51, 10, 4], ["u01-line-16", 51, 57, 24, 4], ["u01-line-05", 60, 83, 16, 4]
  ]},
  { label:"第 5 页 · Daisy 的故事", image:"./resources/curricula/shenzhen-hj-2025-grade-2-semester-1/pages/unit-1-page-5.png", hotspots:[
    ["u01-line-06", 30, 2, 16, 7], ["u01-line-07", 15, 21, 10, 4], ["u01-line-08", 72, 3, 18, 4], ["u01-line-09", 57, 24, 13, 4], ["u01-line-10", 12, 49, 33, 4], ["u01-line-11", 77, 32, 17, 4], ["u01-line-12", 56, 45, 10, 4], ["u01-line-13", 15, 57, 13, 4], ["u01-line-14", 29, 76, 16, 5], ["u01-line-15", 53, 54, 27, 4], ["u01-inst-14", 17, 85, 70, 4]
  ]},
  { label:"第 6 页 · 表演", image:"./resources/curricula/shenzhen-hj-2025-grade-2-semester-1/pages/unit-1-page-6.png", hotspots:[["u01-inst-07", 8, 2, 43, 6], ["u01-inst-08", 13, 53, 18, 4], ["u01-line-17", 21, 80, 23, 4], ["u01-line-18", 68, 82, 11, 4]]},
  { label:"第 7 页 · 问答", image:"./resources/curricula/shenzhen-hj-2025-grade-2-semester-1/pages/unit-1-page-7.png", hotspots:[["u01-inst-09", 9, 10, 54, 4], ["u01-inst-10", 39, 86, 50, 4], ["u01-line-17", 31, 66, 22, 4], ["u01-line-19", 40, 74, 29, 4]]},
  { label:"第 8 页 · 延伸故事", image:"./resources/curricula/shenzhen-hj-2025-grade-2-semester-1/pages/unit-1-page-8.png", hotspots:[["u01-line-20", 25, 12, 51, 4], ["u01-line-21", 51, 16, 35, 4], ["u01-line-22", 9, 44, 38, 4], ["u01-line-23", 12, 58, 16, 4], ["u01-line-24", 11, 70, 12, 4], ["u01-line-25", 51, 56, 27, 4], ["u01-line-26", 28, 78, 17, 4], ["u01-line-27", 50, 78, 8, 4], ["u01-inst-11", 10, 85, 57, 4], ["u01-inst-12", 76, 86, 15, 4]]},
  { label:"第 9 页 · 自然拼读", image:"./resources/curricula/shenzhen-hj-2025-grade-2-semester-1/pages/unit-1-page-9.png", hotspots:[["u01-inst-13", 29, 5, 21, 4], ["u01-sound-at", 11, 16, 11, 4], ["u01-line-28", 53, 12, 23, 4], ["u01-line-29", 53, 15, 22, 4], ["u01-line-30", 54, 18, 21, 4], ["u01-line-31", 54, 21, 27, 4], ["u01-sound-ap", 79, 51, 11, 4], ["u01-line-32", 20, 50, 23, 4], ["u01-line-33", 20, 53, 18, 4], ["u01-line-34", 20, 55, 19, 4], ["u01-line-35", 20, 58, 22, 4]]}
];
const ocrBox = (id, x, y, width, height) => [id, x * 100, (1 - y - height) * 100, width * 100, height * 100];
// Recalibrated from the published Unit 1 page PNGs with local Apple Vision OCR.
const unit1OcrHotspots = [
  [ocrBox("u01-inst-01",.156379,.873219,.526749,.038462),ocrBox("u01-word-feel",.333333,.707849,.049383,.017442),ocrBox("u01-word-see",.62963,.709302,.041152,.011628),ocrBox("u01-word-smell",.201646,.543605,.067901,.014535),ocrBox("u01-word-hear",.475309,.542151,.057613,.015988),ocrBox("u01-word-taste",.742568,.541664,.060132,.015509),ocrBox("u01-inst-02",.157853,.48576,.30569,.031274),ocrBox("u01-inst-03",.141176,.433048,.394118,.037785),ocrBox("u01-line-01",.765286,.322178,.125806,.019888)],
  [ocrBox("u01-inst-04",.174897,.864672,.240741,.02208),ocrBox("u01-inst-05",.174897,.800681,.263374,.048322),ocrBox("u01-inst-06",.174897,.27907,.236626,.021802),ocrBox("u01-word-kitten",.216049,.652616,.069959,.017442),ocrBox("u01-word-puppy",.386737,.648065,.07632,.019277),ocrBox("u01-word-rabbit",.213925,.482423,.076265,.019165),ocrBox("u01-word-flowers",.380637,.482503,.088521,.017552),ocrBox("u01-word-egg",.296296,.328488,.047325,.018895),ocrBox("u01-line-03",.654321,.710756,.22428,.020349),ocrBox("u01-line-04",.796296,.465116,.080247,.015988),ocrBox("u01-line-16",.522634,.412791,.222222,.017442),ocrBox("u01-line-05",.610986,.146388,.142226,.022631)],
  [ocrBox("u01-line-06",.306017,.919785,.102058,.050),ocrBox("u01-line-07",.162551,.761628,.074074,.018895),ocrBox("u01-line-08",.726254,.945866,.170948,.021058),ocrBox("u01-line-09",.584296,.738184,.107128,.019272),ocrBox("u01-line-10",.135802,.476744,.306584,.030523),ocrBox("u01-line-11",.779713,.647843,.154566,.024082),ocrBox("u01-line-12",.569959,.521802,.082305,.021802),ocrBox("u01-line-13",.157968,.407042,.114105,.023125),ocrBox("u01-line-14",.302177,.20697,.144617,.026468),ocrBox("u01-line-15",.547325,.427326,.251029,.023529),ocrBox("u01-inst-14",.176804,.116266,.691697,.024815)],
  [ocrBox("u01-inst-07",.083645,.937121,.416897,.043622),ocrBox("u01-inst-08",.137799,.4431,.162673,.023684),ocrBox("u01-line-17",.216049,.178775,.216049,.023504),ocrBox("u01-line-18",.695473,.164244,.090535,.017442)],
  [ocrBox("u01-inst-09",.098765,.867521,.532922,.023504),ocrBox("u01-inst-10",.394721,.105215,.492412,.028777),ocrBox("u01-line-17",.316872,.315407,.209877,.023256),ocrBox("u01-line-19",.407407,.235465,.273663,.021802)],
  [ocrBox("u01-line-20",.257202,.850291,.497942,.024709),ocrBox("u01-line-21",.522634,.797721,.337449,.020655),ocrBox("u01-line-22",.094383,.520245,.372974,.021196),ocrBox("u01-line-23",.125469,.399544,.146182,.020679),ocrBox("u01-line-24",.127572,.27907,.100823,.018895),ocrBox("u01-line-25",.516461,.420058,.255144,.020349),ocrBox("u01-line-26",.283867,.197369,.158603,.022414),ocrBox("u01-line-27",.510288,.199128,.065844,.018895),ocrBox("u01-inst-11",.104938,.121795,.557613,.025007),ocrBox("u01-inst-12",.761197,.11872,.144272,.019828)],
  [ocrBox("u01-inst-13",.294207,.924287,.203768,.024973),ocrBox("u01-sound-at",.119342,.800872,.096708,.030523),ocrBox("u01-line-28",.537037,.856105,.213992,.017442),ocrBox("u01-line-29",.54321,.826923,.193416,.019231),ocrBox("u01-line-30",.55144,.797721,.191358,.019231),ocrBox("u01-line-31",.549383,.770349,.248971,.018895),ocrBox("u01-sound-ap",.796296,.460756,.09465,.02907),ocrBox("u01-line-32",.205385,.483836,.218819,.019307),ocrBox("u01-line-33",.207498,.45705,.167378,.017416),ocrBox("u01-line-34",.207315,.42689,.178,.020721),ocrBox("u01-line-35",.207819,.398148,.205761,.020655)]
];
unit1Pages.forEach((page, index) => { page.hotspots = unit1OcrHotspots[index]; });
function expandedHotspot(left, top, width, height) {
  // OCR boxes are text-tight. The horizontal padding is deliberately larger
  // so the rounded outline clears the first/last letter; vertical padding
  // stays restrained to avoid overlapping adjacent text lines.
  const horizontalPad = width * 0.10, verticalPad = height * 0.05;
  const nextLeft = Math.max(0, left - horizontalPad), nextTop = Math.max(0, top - verticalPad);
  return [nextLeft, nextTop, Math.min(100 - nextLeft, width + horizontalPad * 2), Math.min(100 - nextTop, height + verticalPad * 2)];
}
function revealTabGroup(container, activeTab, behavior="smooth") {
  const buttons=[...container.querySelectorAll("button")], index=buttons.indexOf(activeTab);
  if (index<0) return;
  const first=buttons[Math.max(0,index-1)], last=buttons[Math.min(buttons.length-1,index+1)];
  const groupLeft=first.offsetLeft-8, groupRight=last.offsetLeft+last.offsetWidth+8;
  const target=Math.max(0,Math.min(container.scrollWidth-container.clientWidth,(groupLeft+groupRight-container.clientWidth)/2));
  container.scrollTo({left:target,behavior});
}
function pageIndexAfterSwipe(index, deltaX, deltaY, pageCount) {
  if(pageCount<1||Math.abs(deltaX)<48||Math.abs(deltaX)<Math.abs(deltaY)*1.25)return null;
  return Math.max(0,Math.min(pageCount-1,index+(deltaX<0?1:-1)));
}
function escapeHtml(text) { return String(text).replace(/[&<>'"]/g, (character) => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"})[character]); }
function shuffle(items) { return [...items].sort(() => Math.random() - .5); }
function normalizedAudioText(text) { return String(text).trim().replace(/\s+/g," ").replace(/[’‘]/g,"'").toLowerCase(); }
function vocabularyAudioId(unitId, text, fallbackId) {
  const matches=Object.entries(window.ENGLISH_AUDIO_ITEMS||{}).filter(([,entry])=>normalizedAudioText(entry.text)===normalizedAudioText(text));
  return matches.find(([,entry])=>entry.unit===unitId)?.[0]||matches[0]?.[0]||(window.ENGLISH_AUDIO_INDEX?.has(fallbackId)?fallbackId:null);
}
function vocabularyFor(activeUnit) {
  const curated = (window.ENGLISH_VOCABULARY_1 || []).filter((item) => item.unit === activeUnit.id);
  const seen = new Set(curated.map((item) => item.text.toLowerCase()));
  const extras = (activeUnit.words || []).filter((item) => !seen.has(item.text.toLowerCase()));
  return [...curated, ...extras].map((item)=>({...item,isVocabulary:true,audioId:vocabularyAudioId(activeUnit.id,item.text,item.id)}));
}
const recordKey=(unitId)=>`little-ear:learning-record:shenzhen-hj-2025-grade-2-semester-1:${unitId}`;
function loadLearningRecord(unitId) {
  try { const data=JSON.parse(localStorage.getItem(recordKey(unitId))); if(data?.schema===1 && data.words && data.modes) return data; } catch (_) {}
  return {schema:1,words:{},modes:{},updatedAt:null};
}
function saveLearningRecord() {
  const record=learningState.record; if(!record)return;
  record.updatedAt=new Date().toISOString();
  try { localStorage.setItem(recordKey(unit.id),JSON.stringify(record)); } catch (_) {}
  if(!$("#learning-record").hidden) renderLearningRecord();
}
function recordWord(item) {
  const words=learningState.record.words;
  return words[item.id] ||= {text:item.text,meaning:item.meaning||"",seen:0,plays:{study:0,"listen-choice":0,dictation:0},results:{}};
}
function recordStudy(item,playAudio=false) {
  const word=recordWord(item); word.seen+=playAudio?0:1; if(playAudio)word.plays.study=(word.plays.study||0)+1; saveLearningRecord();
}
function recordPracticeAudio(item,type) {
  const word=recordWord(item); word.plays[type]=(word.plays[type]||0)+1; saveLearningRecord();
}
function renderLearningRecord() {
  const record=learningState.record, target=$("#learning-record"); if(!record)return;
  const seen=learningState.items.filter((item)=>record.words[item.id]?.seen).length;
  const names={"choice-en-zh":"英认中","choice-zh-en":"中认英","listen-choice":"听音选词义",dictation:"听写"};
  const summaries=Object.entries(names).map(([type,name])=>{ const mode=record.modes[type]||{}; const result=type==="dictation"?`首次独立拼对 ${mode.firstIndependentCorrect??mode.firstCorrect??0} / ${mode.firstAttempts||0} · 提示后拼对 ${mode.assistedCorrect||0}`:`首次答对 ${mode.firstCorrect||0} / ${mode.firstAttempts||0}`; return `<div><strong>${name}</strong><span>${result} · 完成 ${mode.completed||0} 轮</span></div>`; }).join("");
  const needsReview=learningState.items.filter((item)=>Object.entries(record.words[item.id]?.results||{}).some(([type,result])=>(result.wrong>0&&result.lastCorrect===false)||(type==="dictation"&&result.lastIndependentCorrect===false))).map((item)=>item.text);
  const guided=learningState.items.filter(item => record.words[item.id]?.memory?.guidedCorrect).length;
  const remembered=learningState.items.filter((item)=>record.words[item.id]?.memory?.independentCorrect).length;
  target.innerHTML=`<p>已学习 ${seen} / ${learningState.items.length} 词 · 最近学习 ${record.updatedAt?new Date(record.updatedAt).toLocaleString("zh-CN"):"暂无"}</p><div class="record-modes">${summaries}</div><p>记忆训练：提示后拼对过 ${guided} 项 · 独立拼对过 ${remembered} 词</p><p>需要复习：${needsReview.length?escapeHtml(needsReview.join("、")):"暂无"}</p><button type="button" data-clear-record>清空本单元记录</button>`;
  target.querySelector("[data-clear-record]").addEventListener("click",()=>{ if(!window.confirm("清空本单元全部学习记录？此操作无法恢复。"))return; learningState.record={schema:1,words:{},modes:{},updatedAt:null}; learningState.memorySession=null; try { localStorage.removeItem(recordKey(unit.id)); } catch (_) {} renderStudyCard({trackView:false}); renderLearningRecord(); });
}
let spellingToken=0;
function stopSpelling() {
  spellingToken++;
  if(state.spellingAudio) { state.spellingAudio.pause(); state.spellingAudio=null; }
  document.querySelectorAll('.spelling-letter.active').forEach((node)=>node.classList.remove('active'));
  const button=vocabStudy.querySelector('[data-study="spell"],[data-memory-spell]'); if(button)button.setAttribute('aria-pressed','false');
}
function playSpelling(item,button) {
  clearTimeout(state.practiceAutoTimer); state.practiceAutoTimer=null;
  stopAudio(); const token=spellingToken, letters=[...vocabStudy.querySelectorAll('.spelling-letter')]; let index=0;
  button.setAttribute('aria-pressed','true');
  const next=()=>{
    if(token!==spellingToken)return;
    letters.forEach((node)=>node.classList.remove('active'));
    while(index<letters.length&&!/^[a-z]$/i.test(letters[index].textContent))index++;
    if(index>=letters.length) { stopSpelling(); return; }
    const node=letters[index++], letter=node.textContent.toLowerCase(), audio=new Audio(`./resources/shared/audio/alphabet/${letter}-v6.m4a`); state.spellingAudio=audio;
    setAudioSpeed(audio,state.slow?.6:.8);
    audio.addEventListener('playing',()=>{ if(token===spellingToken)node.classList.add('active'); });
    audio.addEventListener('ended',next,{once:true});
    const failed=()=>{ if(token!==spellingToken)return; stopSpelling(); showToast('字母读音暂时无法播放，请重试。'); };
    audio.addEventListener('error',failed,{once:true}); audio.play().catch(failed);
  };
  next();
}
function renderStudyCard({trackView=true}={}) {
  stopSpelling();
  if(learningState.memorySession) { renderMemorySession(); return; }
  const items = learningState.items; if (!items.length) return;
  const index = Math.max(0, Math.min(learningState.studyIndex, items.length - 1)); learningState.studyIndex=index; const item=items[index];
  vocabStudy.innerHTML=`<p class="study-progress">${index+1} / ${items.length}</p><div class="study-card"><p class="study-word" aria-label="${escapeHtml(item.text)}">${[...item.text].map((letter)=>`<span class="spelling-letter" aria-hidden="true">${escapeHtml(letter)}</span>`).join('')}</p><p class="study-meaning">${escapeHtml(item.meaning || "点击朗读，先听一听")}</p></div><div class="study-actions"><button type="button" data-study="previous">上一个</button><button class="primary-action" type="button" data-study="play">听读音</button><button class="primary-action" type="button" data-study="spell" aria-pressed="false">听拼写</button><button type="button" data-study="next">下一个</button></div><div class="memory-entry"><button type="button" data-memory-start>记忆训练</button></div>`;
  vocabStudy.querySelector('[data-study="spell"]').addEventListener('click',(event)=>playSpelling(item,event.currentTarget));
  vocabStudy.querySelector('[data-memory-start]').addEventListener('click',()=>startMemorySession(items));
  if(trackView&&learningState.view==="vocabulary"&&learningState.vocabView==="study") recordStudy(item);
  const playButton = vocabStudy.querySelector('[data-study="play"]');
  playButton.addEventListener("click", () => { recordStudy(item,true); play(item,playButton); });
  for (const direction of ["previous", "next"]) {
    vocabStudy.querySelector(`[data-study="${direction}"]`).addEventListener("click", () => {
      clearTimeout(state.practiceAutoTimer);
      stopAudio();
      const step = direction === "next" ? 1 : -1;
      learningState.studyIndex = (index + step + items.length) % items.length;
      renderStudyCard();
      const currentPlay = vocabStudy.querySelector('[data-study="play"]');
      state.practiceAutoTimer = setTimeout(() => {
        state.practiceAutoTimer = null;
        if (!document.hidden && currentPlay.getClientRects().length) currentPlay.click();
      }, 200);
    });
  }
}
const alphabet = "abcdefghijklmnopqrstuvwxyz";

function startMemorySession(items) {
  const selected = items.filter(item => /[a-z]/i.test(item.text));
  if (!selected.length) return;
  learningState.memorySession = {total:selected.length, completed:0, remaining:selected};
  nextMemoryCard();
}

function nextMemoryCard() {
  stopAudio();
  const session = learningState.memorySession;
  session.item = session.remaining.shift();
  session.phase = session.item ? "preview" : "complete";
  session.answer = "";
  session.message = "";
  if (session.item) {
    session.word = session.item.text.toLowerCase().replace(/[^a-z]/g, "");
    recordStudy(session.item);
  }
  renderMemorySession();
  if (session.item) play(session.item, vocabStudy.querySelector("[data-memory-play]"));
}

function pickMemoryGaps(text) {
  // Slots count only input letters. Spaces and punctuation stay visible.
  let offset = 0;
  const words = text.match(/[a-z]+(?:['’-][a-z]+)*/gi) || [];
  return words.map(word => {
    const length = word.replace(/[^a-z]/gi, "").length;
    const gap = offset + Math.floor(Math.random() * length);
    offset += length;
    return gap;
  });
}

function startMemoryFill(session, gaps) {
  session.phase = "fill";
  session.gaps = gaps;
  session.answer = "";
  const needed = [...new Set(gaps.map(index => session.word[index]))];
  const distractors = shuffle([...alphabet].filter(letter => !needed.includes(letter)));
  session.keys = shuffle([...needed, ...distractors.slice(0, Math.max(0, 3-needed.length))]);
}

// Compare the model glyph and the finger strokes in both directions, allowing
// a small positional error in the canvas's fixed 88px font coordinate system.
function traceMatchesLetter(guide, ink, left, right) {
  const width = right-left, height = guide.height;
  const target = new Uint8Array(width*height), drawn = new Uint8Array(width*height);
  let targetCount = 0, drawnCount = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixel = 4*(y*guide.width + left+x), index = y*width+x;
      // The guide is lavender, the baseline is lighter, and the pen is dark purple.
      if (guide.data[pixel] === 213 && guide.data[pixel+3] > 100) { target[index]=1; targetCount++; }
      if (ink.data[pixel+3] > 100 && ink.data[pixel] < 165) { drawn[index]=1; drawnCount++; }
    }
  }
  if (!targetCount || drawnCount < targetCount*.16 || drawnCount > targetCount*1.9) return false;
  function overlap(source, reference) {
    let matched = 0;
    for (let i=0; i<source.length; i++) {
      if (!source[i]) continue;
      const x=i%width, y=Math.floor(i/width);
      for (let row=Math.max(0,y-5); row<=Math.min(height-1,y+5); row++) {
        const start=row*width+Math.max(0,x-5), end=row*width+Math.min(width,x+6);
        if (reference.subarray(start,end).includes(1)) { matched++; break; }
      }
    }
    return matched;
  }
  return overlap(target,drawn) >= targetCount*.78 && overlap(drawn,target) >= drawnCount*.76;
}

function setupTracing(canvas) {
  const ctx = canvas.getContext("2d");
  const word = canvas.dataset.trace;
  const font = "88px Arial, sans-serif";
  ctx.font = font;
  canvas.width = Math.ceil(ctx.measureText(word).width) + 16;
  canvas.style.setProperty("--trace-compact-width", (canvas.width / 2) + "px");
  ctx.font = font;
  ctx.fillStyle = "#eee8f4";
  ctx.fillRect(0, 88, canvas.width, 2);
  ctx.fillStyle = "#d5c9e6";
  ctx.fillText(word, 8, 87);
  const guide = ctx.getImageData(0, 0, canvas.width, canvas.height);
  canvas.checkTrace = () => {
    const highlights = [];
    const ink = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let offset = 8;
    for (let i = 0; i < word.length; i++) {
      const end = 8 + Math.round(ctx.measureText(word.slice(0, i+1)).width);
      const left = i === 0 ? 0 : offset;
      const right = i === word.length-1 ? canvas.width : end;
      offset = end;
      if (!alphabet.includes(word[i])) continue;
      if (!traceMatchesLetter(guide, ink, left, right)) {
        ctx.putImageData(guide, 0, 0, left, 0, right-left, canvas.height);
        const start = 100*left/canvas.width, end = 100*right/canvas.width;
        highlights.push(`linear-gradient(to right, transparent ${start}%, #fff2d9 0 ${end}%, transparent 0)`);
      }
    }
    canvas.style.background = highlights.join(", ");
    return highlights.length;
  };
  ctx.strokeStyle = ctx.fillStyle = "#7449a5";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  function position(event) {
    const rect = canvas.getBoundingClientRect();
    return [(event.clientX-rect.left)*canvas.width/rect.width, (event.clientY-rect.top)*canvas.height/rect.height];
  }
  canvas.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    const [x,y] = position(event);
    ctx.beginPath(); ctx.arc(x,y,2.5,0,2*Math.PI); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x,y);
  };
  canvas.onpointermove = event => {
    if (!canvas.hasPointerCapture(event.pointerId)) return;
    const [x,y] = position(event);
    ctx.lineTo(x,y); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x,y);
  };
}

function renderMemorySession() {
  const s = learningState.memorySession;
  if (!s) return;
  const exit = () => { stopAudio(); learningState.memorySession = null; renderStudyCard(); };
  if (s.phase === "complete") {
    vocabStudy.innerHTML = `<div class="memory-complete"><h3>本单元拼完啦！</h3><p>完成训练 ${s.completed} / ${s.total} 项</p><button data-memory-exit>返回学习</button></div>`;
    vocabStudy.querySelector("[data-memory-exit]").onclick = exit;
    return;
  }
  const phase = s.phase;
  const labels = {preview:"听读音", spell:"听拼写", trace:"描一遍", fill:"补字母", build:"拼一拼"};
  const fill = phase === "fill";
  const filled = fill && s.answer.length === s.gaps.length;
  let instruction = "";
  let keys = "";
  let actions = '<button class="primary-action" data-next>下一步</button>';
  if (phase === "trace") instruction = "沿着浅色字母描一遍。";
  if (fill || phase === "build") {
    instruction = fill ? "按顺序补上空格里的字母。" : "按顺序点字母块，拼出整个词。";
    keys = `<div class="memory-tiles">${s.keys.map((letter, index) =>
      `<button data-key="${index}" ${filled || (!fill && s.used.includes(index)) ? "disabled" : ""}>${letter}</button>`).join("")}</div>`;
    if (!filled) actions = "";
  }
  let index = -1;
  const text = s.item.text.toLowerCase();
  const slots = phase === "trace" ? text.trim().split(/\s+/).map(word =>
    `<canvas height="115" data-trace="${escapeHtml(word)}" aria-label="描写 ${escapeHtml(word)}"></canvas>`
  ).join("") : [...text].map(letter => {
    if (!alphabet.includes(letter)) return escapeHtml(letter);
    index++;
    if (phase === "preview" || phase === "spell") return `<span class="spelling-letter">${letter}</span>`;
    if (fill) {
      const gap = s.gaps.indexOf(index);
      return gap < 0 ? letter : `<b>${s.answer[gap] || "_"}</b>`;
    }
    return s.answer[index] || "_";
  }).join("");
  vocabStudy.innerHTML = `
    <div class="memory-header"><p class="study-progress">${labels[phase]} · ${s.completed+1} / ${s.total}</p><button data-memory-exit>退出训练</button></div>
    <p class="memory-recall-meaning">${escapeHtml(s.item.meaning || "")}</p>
    <div class="memory-controls">${phase === "spell" ? '<button data-memory-spell>听拼写</button>' : '<button data-memory-play>听读音</button>'}</div>
    <div class="memory-slots${phase === "trace" ? " tracing" : ""}">${slots}</div>
    <p class="memory-instruction" role="status">${escapeHtml(s.message || instruction)}</p>
    ${keys}<div class="memory-controls">${actions}</div>`;
  const on = (selector, handle) => vocabStudy.querySelectorAll(selector).forEach(button => {
    button.onclick = () => handle(button);
  });
  vocabStudy.querySelectorAll("[data-trace]").forEach(setupTracing);
  on("[data-memory-exit]", exit);
  on("[data-memory-play]", button => { recordStudy(s.item,true); play(s.item,button); });
  on("[data-memory-spell]", button => playSpelling(s.item,button));
  on("[data-key]", button => {
    const key = Number(button.dataset.key);
    const letter = s.keys[key];
    const expected = s.word[fill ? s.gaps[s.answer.length] : s.answer.length];
    if (letter === expected) {
      s.answer += letter;
      if (!fill) s.used.push(key);
      s.message = "";
      if (!fill && s.answer === s.word) {
        const memory = recordWord(s.item).memory ||= {attempts:0, independentCorrect:0, guidedCorrect:0, wrong:0};
        memory.attempts++;
        memory.guidedCorrect++;
        saveLearningRecord();
        s.completed++;
        nextMemoryCard();
        return;
      }
    } else s.message = `再看一下，这个位置是 ${expected}。`;
    renderMemorySession();
  });
  on("[data-next]", () => {
    stopAudio();
    s.message = "";
    if (phase === "preview") s.phase = "spell";
    else if (phase === "spell") s.phase = "trace";
    else if (phase === "trace") {
      let missed = 0, firstMiss = null;
      for (const canvas of vocabStudy.querySelectorAll("[data-trace]")) {
        const count = canvas.checkTrace();
        if (count) firstMiss ??= canvas;
        missed += count;
      }
      if (firstMiss) {
        vocabStudy.querySelector(".memory-instruction").textContent = `请把标亮的 ${missed} 个字母再描一遍。`;
        firstMiss.scrollIntoView({block:"nearest"});
        return;
      }
      startMemoryFill(s, pickMemoryGaps(s.item.text));
    }
    else if (phase === "fill") {
      s.phase = "build";
      s.answer = "";
      s.used = [];
      s.keys = shuffle([...s.word]);
      if (s.keys.join("") === s.word) s.keys.push(s.keys.shift());
    }
    renderMemorySession();
    if (s.phase === "spell") playSpelling(s.item, vocabStudy.querySelector("[data-memory-spell]"));
    else play(s.item, vocabStudy.querySelector("[data-memory-play]"));
  });
}
function nextRoundPrompt(type, prompts) {
  let round=learningState.rounds[type];
  if(!round) { round={pending:shuffle(prompts),retries:[],total:prompts.length,firstPassCorrect:0,mistakes:0}; learningState.rounds[type]=round; }
  return round.pending.shift()||round.retries.shift()||null;
}
function roundProgress(round, question) {
  if(!question.isRetry) return `基础题 ${round.total-round.pending.length} / ${round.total}`;
  const waiting=round.retries.length+(question.correct===undefined?1:0);
  return `错题复习 · 待答对 ${waiting} 题`;
}
function recordRoundResult(question, correct) {
  clearTimeout(state.practiceAutoTimer); state.practiceAutoTimer=null;
  const round=learningState.rounds[question.type];
  question.correct=correct;
  if(correct&&!question.isRetry) { round.firstPassCorrect+=1; if(question.type==="dictation") { const key=question.hintCount?"firstAssistedCorrect":"firstIndependentCorrect"; round[key]=(round[key]||0)+1; } }
  if(!correct) { if(!question.isRetry)round.mistakes+=1; round.retries.push({item:question.item,englishToChinese:question.englishToChinese,isRetry:true,retryCount:(question.retryCount||0)+1}); }
  const type=question.type==="choice"?(question.englishToChinese?"choice-en-zh":"choice-zh-en"):question.type;
  const mode=learningState.record.modes[type] ||= {firstAttempts:0,firstCorrect:0,completed:0};
  if(type==="dictation"&&mode.firstIndependentCorrect==null)mode.firstIndependentCorrect=mode.firstCorrect||0;
  if(!question.isRetry) { mode.firstAttempts++; if(correct)mode.firstCorrect++; }
  const result=recordWord(question.item).results[type] ||= {wrong:0,lastCorrect:null};
  if(type==="dictation") {
    const assisted=(question.hintCount||0)>0;
    result.lastIndependentCorrect=correct&&!assisted;
    if(correct) {
      const key=assisted?"assistedCorrect":"independentCorrect";
      mode[key]=(mode[key]||0)+1;
      result[key]=(result[key]||0)+1;
      round[key]=(round[key]||0)+1;
      if(!question.isRetry&&!assisted)mode.firstIndependentCorrect++;
    }
    if(question.manualHints)result.hintUses=(result.hintUses||0)+question.manualHints;
  }
  if(!correct)result.wrong++; result.lastCorrect=correct; saveLearningRecord();
  if(question.isRetry) {
    const label=vocabPractice.querySelector(".practice-progress");
    if(label) label.textContent=label.textContent.replace(/错题复习 · 待答对 \d+ 题/,roundProgress(round,question));
  }
  clearTimeout(state.practiceNextTimer);
  state.practiceNextTimer=setTimeout(()=>{
    state.practiceNextTimer=null;
    if(learningState.question!==question||learningState.view!=="vocabulary"||vocabPractice.hidden||document.hidden)return;
    const next=vocabPractice.querySelector('[data-next], [data-dictation="next"]');
    if(next&&!next.hidden)next.click();
  },correct?1000:2000);
}
function cancelPracticeTimers() {
  clearTimeout(state.practiceNextTimer); state.practiceNextTimer=null;
  clearTimeout(state.practiceAutoTimer); state.practiceAutoTimer=null;
}
function renderRoundComplete(type, title, restart) {
  const round=learningState.rounds[type];
  if(!round.completed) { round.completed=true; const types=type==="choice"?["choice-en-zh","choice-zh-en"]:[type]; types.forEach((name)=>{ const mode=learningState.record.modes[name] ||= {firstAttempts:0,firstCorrect:0,completed:0}; mode.completed++; }); saveLearningRecord(); }
  const resultText=type==="dictation"?`首次独立拼对 ${round.firstIndependentCorrect||0} / ${round.total} 题<br />独立拼对 ${round.independentCorrect||0} 题 · 提示后拼对 ${round.assistedCorrect||0} 题`:`首次答对 ${round.firstPassCorrect} / ${round.total} 题`;
  vocabPractice.innerHTML=`<div class="vocab-empty"><div><p class="practice-progress">${title}</p><h3>本轮完成</h3><p>${resultText}<br />错题 ${round.mistakes} 题，均已重做到正确。</p><div class="practice-actions"><button class="primary-action" type="button" data-restart>再练一轮</button></div></div></div>`;
  vocabPractice.querySelector("[data-restart]").addEventListener("click",()=>{ learningState.rounds[type]=null; learningState.question=null; restart(); });
}
function returnUnansweredQuestion() {
  const question=learningState.question, round=question&&learningState.rounds[question.type];
  if(!question||question.answered||question.checked||!round) return;
  const prompt={item:question.item,englishToChinese:question.englishToChinese,isRetry:question.isRetry};
  (question.isRetry?round.retries:round.pending).unshift(prompt);
}
function newChoiceQuestion() {
  const items=learningState.items.filter((item)=>item.meaning), prompts=items.flatMap((item)=>[{item,englishToChinese:true},{item,englishToChinese:false}]);
  const prompt=nextRoundPrompt("choice",prompts); if(!prompt) return null;
  learningState.question={type:"choice",...prompt,options:shuffle([prompt.item,...shuffle(items.filter((entry)=>entry.id!==prompt.item.id)).slice(0,3)]),answered:false}; return learningState.question;
}
function renderChoicePractice() {
  const items=learningState.items.filter((item)=>item.meaning); if(items.length<4) { vocabPractice.innerHTML='<div class="vocab-empty">本单元可用于中英互认的词汇不足 4 个。</div>'; return; }
  if(!learningState.question || learningState.question.type!=="choice") newChoiceQuestion(); const question=learningState.question; if(!question) { renderRoundComplete("choice","中英互认",renderChoicePractice); return; } const item=question.item, round=learningState.rounds.choice;
  const prompt=question.englishToChinese ? item.text : item.meaning; const direction=question.englishToChinese ? "选出正确的中文意思" : "选出正确的英文单词";
  vocabPractice.innerHTML=`<p class="practice-progress">中英互认 · ${direction} · ${roundProgress(round,question)}</p><p class="practice-question">${escapeHtml(prompt)}</p><div class="choice-grid">${question.options.map((option)=>`<button type="button" data-choice="${escapeHtml(option.id)}">${escapeHtml(question.englishToChinese?option.meaning:option.text)}</button>`).join("")}</div><p class="feedback" id="practice-feedback"></p><div class="practice-actions"><button type="button" data-next hidden>下一题</button></div>`;
  const feedback=$("#practice-feedback"), next=vocabPractice.querySelector("[data-next]");
  vocabPractice.querySelectorAll("[data-choice]").forEach((button)=>button.addEventListener("click",()=>{ if(question.answered)return; question.answered=true; const correct=button.dataset.choice===item.id; vocabPractice.querySelectorAll("[data-choice]").forEach((choice)=>{ const option=question.options.find((entry)=>entry.id===choice.dataset.choice); if(option.id===item.id)choice.classList.add("correct"); else if(choice===button)choice.classList.add("wrong"); choice.disabled=true; }); recordRoundResult(question,correct); feedback.textContent=correct?"答对啦！":"再记一遍："+(question.englishToChinese?item.meaning:item.text)+"（答对后才会完成）"; feedback.className=`feedback ${correct?"correct":"wrong"}`; next.hidden=false; }));
  next.addEventListener("click",()=>{ learningState.question=null; renderChoicePractice(); });
}
function newListeningChoiceQuestion() {
  const items=learningState.items.filter((item)=>item.meaning), prompt=nextRoundPrompt("listen-choice",items.map((item)=>({item})));
  if(!prompt) return null; learningState.question={type:"listen-choice",...prompt,options:shuffle([prompt.item,...shuffle(items.filter((entry)=>entry.id!==prompt.item.id)).slice(0,3)]),answered:false}; queuePracticeAutoplay(); return learningState.question;
}
function renderListeningChoicePractice() {
  const items=learningState.items.filter((item)=>item.meaning); if(items.length<4) { vocabPractice.innerHTML='<div class="vocab-empty">本单元可用于听音选词义的词汇不足 4 个。</div>'; return; }
  if(!learningState.question || learningState.question.type!=="listen-choice") newListeningChoiceQuestion(); const question=learningState.question; if(!question) { renderRoundComplete("listen-choice","听音选词义",renderListeningChoicePractice); return; } const item=question.item, round=learningState.rounds["listen-choice"];
  vocabPractice.innerHTML=`<p class="practice-progress">听音选词义 · 先听读音，再选中文意思 · ${roundProgress(round,question)}</p><div class="practice-actions listen-choice-actions"><button class="primary-action" type="button" data-listen-play>🔊 播放读音</button></div><div class="choice-grid">${question.options.map((option)=>`<button type="button" data-listen-choice="${escapeHtml(option.id)}">${escapeHtml(option.meaning)}</button>`).join("")}</div><p class="feedback" id="practice-feedback"></p><div class="practice-actions"><button type="button" data-next hidden>下一题</button></div>`;
  const feedback=$("#practice-feedback"), next=vocabPractice.querySelector("[data-next]"); vocabPractice.querySelector("[data-listen-play]").addEventListener("click",(event)=>{ recordPracticeAudio(item,"listen-choice"); play(item,event.currentTarget); });
  vocabPractice.querySelectorAll("[data-listen-choice]").forEach((button)=>button.addEventListener("click",()=>{ if(question.answered)return; question.answered=true; const correct=button.dataset.listenChoice===item.id; vocabPractice.querySelectorAll("[data-listen-choice]").forEach((choice)=>{ const option=question.options.find((entry)=>entry.id===choice.dataset.listenChoice); if(option.id===item.id)choice.classList.add("correct"); else if(choice===button)choice.classList.add("wrong"); choice.disabled=true; }); recordRoundResult(question,correct); feedback.textContent=correct?"答对啦！":"正确答案："+item.meaning+"（答对后才会完成）"; feedback.className=`feedback ${correct?"correct":"wrong"}`; next.hidden=false; }));
  next.addEventListener("click",()=>{ learningState.question=null; renderListeningChoicePractice(); });
}
function newDictationQuestion() { const items=learningState.items.filter((item)=>/^[a-z]+$/i.test(item.text)), prompt=nextRoundPrompt("dictation",items.map((item)=>({item}))); if(!prompt) return null; learningState.question={type:"dictation",...prompt,checked:false,hintCount:prompt.isRetry?Math.min(prompt.retryCount||1,Math.max(0,prompt.item.text.length-1)):0,manualHints:0}; learningState.answer=""; queuePracticeAutoplay(); return learningState.question; }
function queuePracticeAutoplay() {
  clearTimeout(state.practiceAutoTimer);
  const question = learningState.question;
  if (question?.type !== "dictation" && question?.type !== "listen-choice") return;
  state.practiceAutoTimer = setTimeout(() => {
    state.practiceAutoTimer = null;
    if (learningState.question !== question || learningState.view !== "vocabulary" ||
        learningState.vocabView !== question.type || vocabPractice.hidden || document.hidden ||
        question.answered || question.checked) return;
    const selector = question.type === "dictation" ? '[data-dictation="play"]' : '[data-listen-play]';
    vocabPractice.querySelector(selector)?.click();
  }, 200);
}
function renderDictationPractice() {
  const items=learningState.items.filter((item)=>/^[a-z]+$/i.test(item.text)); if(!items.length) { vocabPractice.innerHTML='<div class="vocab-empty">本单元没有可用于听写的单个英文单词。当前听写暂不支持短语，可以先练习“中英互认”或“听音选词义”。</div>'; return; }
  if(!learningState.question || learningState.question.type!=="dictation") newDictationQuestion(); const question=learningState.question; if(!question) { renderRoundComplete("dictation","听写",renderDictationPractice); return; } const item=question.item, round=learningState.rounds.dictation;
  const draw=()=>{ const letters="abcdefghijklmnopqrstuvwxyz".split(""), maxHints=Math.max(0,item.text.length-1); const display=[...item.text].map((_,index)=>index<learningState.answer.length?escapeHtml(learningState.answer[index].toUpperCase()):"_").join(" "); const hint=question.hintCount?`线索：前 ${question.hintCount} 个字母是 ${escapeHtml(item.text.slice(0,question.hintCount).toUpperCase())}，请从头输入完整单词。`:"想不起来？可以查看一个字母线索。"; vocabPractice.innerHTML=`<p class="practice-progress">听写 · 仅使用 26 个英文字母 · ${roundProgress(round,question)}</p>${item.meaning?`<p class="dictation-meaning">中文意思：${escapeHtml(item.meaning)}</p>`:""}<div class="practice-actions dictation-listen-actions"><button class="primary-action" type="button" data-dictation="play">🔊 播放读音</button></div><div class="dictation-display" aria-label="当前拼写">${display}</div><div class="dictation-hint"><span>${hint}</span><button type="button" data-dictation="hint" ${question.checked||question.hintCount>=maxHints?"disabled":""}>${question.hintCount?"再提示一个字母":"给我提示"}</button></div><div class="letter-keyboard" aria-label="英文字母键盘">${letters.map((letter)=>`<button type="button" data-letter="${letter}">${letter}</button>`).join("")}</div><p class="feedback" id="practice-feedback"></p><div class="practice-actions dictation-actions"><button type="button" data-dictation="delete">删除</button><button type="button" data-dictation="clear">清空</button><button class="primary-action" type="button" data-dictation="check">检查</button><button type="button" data-dictation="next" hidden>下一题</button></div>`;
    const feedback=$("#practice-feedback"), next=vocabPractice.querySelector('[data-dictation="next"]');
    vocabPractice.querySelectorAll("[data-letter]").forEach((button)=>button.addEventListener("click",()=>{ if(!question.checked && learningState.answer.length<item.text.length) { learningState.answer+=button.dataset.letter; draw(); } }));
    vocabPractice.querySelectorAll("[data-dictation]").forEach((button)=>button.addEventListener("click",()=>{ const action=button.dataset.dictation; if(action==="play") { if(state.practiceAutoTimer) clearTimeout(state.practiceAutoTimer); state.practiceAutoTimer=null; recordPracticeAudio(item,"dictation"); play(item,button); } if(action==="hint"&&!question.checked&&question.hintCount<maxHints) { question.hintCount++; question.manualHints++; draw(); } if(action==="delete"&&!question.checked) { learningState.answer=learningState.answer.slice(0,-1); draw(); } if(action==="clear"&&!question.checked) { learningState.answer=""; draw(); } if(action==="check"&&!question.checked) { question.checked=true; const correct=learningState.answer.toLowerCase()===item.text.toLowerCase(); recordRoundResult(question,correct); feedback.textContent=correct?(question.hintCount?"拼对啦！这题用了提示，下次试试独立完成。":"独立拼对啦！"):"正确拼写："+item.text.toUpperCase()+"（答对后才会完成）"; feedback.className=`feedback ${correct?"correct":"wrong"}`; ["delete","clear","check","hint"].forEach((name)=>{ vocabPractice.querySelector(`[data-dictation="${name}"]`).disabled=true; }); next.hidden=false; } if(action==="next") { learningState.question=null; renderDictationPractice(); if(learningState.question?.type==="dictation") queuePracticeAutoplay(); } }));
  }; draw();
}
function renderVocabulary(activeUnit) {
  cancelPracticeTimers(); stopAudio();
  learningState.items=vocabularyFor(activeUnit); learningState.record=loadLearningRecord(activeUnit.id); learningState.studyIndex=0; learningState.memorySession=null; learningState.question=null; learningState.answer=""; learningState.rounds={}; $("#word-count").textContent=`${learningState.items.length} 个词汇`;
  const showingRecord=!$("#learning-record").hidden; if(showingRecord)renderLearningRecord();
  const isStudy=learningState.vocabView==="study"; vocabStudy.hidden=showingRecord||!isStudy; vocabPractice.hidden=showingRecord||isStudy; document.querySelectorAll("[data-vocab-view]").forEach((button)=>button.classList.toggle("active",!showingRecord&&button.dataset.vocabView===learningState.vocabView));
  if(!learningState.items.length) { vocabStudy.hidden=showingRecord; vocabPractice.hidden=true; vocabStudy.innerHTML='<div class="vocab-empty">这个部分暂时没有可练习词汇。</div>'; vocabPractice.innerHTML=""; return; }
  renderStudyCard(); if(learningState.vocabView==="choice") renderChoicePractice(); if(learningState.vocabView==="listen-choice") renderListeningChoicePractice(); if(learningState.vocabView==="dictation") renderDictationPractice();
}
function renderUnitVideo(activeUnit) {
  const entries=window.ENGLISH_UNIT_VIDEOS?.[activeUnit.id]||[], content=$("#video-content");
  updateVideoOfflineButton(activeUnit);
  content.querySelector("video")?.pause();
  content.replaceChildren();
  if(!entries.length) { content.innerHTML='<div class="video-empty">本单元视频尚未添加。</div>'; return; }
  const tabs=document.createElement("div"); tabs.className="video-tabs";
  const player=document.createElement("video"); player.controls=true; player.preload="none"; player.playsInline=true; player.className="unit-video";
  const title=document.createElement("p"); title.className="video-caption";
  const select=(entry,button)=>{ player.pause(); player.src=entry.src; player.poster=entry.poster||""; player.load(); title.textContent=entry.title; tabs.querySelectorAll("button").forEach((tab)=>tab.classList.toggle("active",tab===button)); };
  entries.forEach((entry,index)=>{ const button=document.createElement("button"); button.type="button"; button.textContent=entry.title||`视频 ${index+1}`; button.addEventListener("click",()=>select(entry,button)); tabs.append(button); });
  if(entries.length>1)content.append(tabs); content.append(player,title); select(entries[0],tabs.firstElementChild);
}
function showLearningView(view, {scroll=true}={}) {
  cancelPracticeTimers();
  stopSpelling();
  const entering=view==="vocabulary"&&learningState.view!=="vocabulary", video=$("#video-section"), player=video.querySelector("video");
  if(view!=="video")player?.pause();
  learningState.view=view; try { localStorage.setItem("little-ear:learning-view",view); } catch (_) {}
  readerContent.hidden=view!=="reader"; vocabularySection.hidden=view!=="vocabulary"; video.hidden=view!=="video";
  for(const [name,id] of [["reader","reader-mode"],["vocabulary","vocabulary-mode"],["video","video-mode"]]) { const button=$("#"+id), active=view===name; button.classList.toggle("active",active); button.setAttribute("aria-selected",String(active)); }
  if(entering&&learningState.vocabView==="study"&&learningState.items.length&&!learningState.memorySession)recordStudy(learningState.items[learningState.studyIndex]);
  if (view === "vocabulary" && !vocabPractice.hidden) queuePracticeAutoplay();
  if(scroll&&view==="vocabulary")vocabularySection.scrollIntoView({behavior:"smooth",block:"start"});
  if(scroll&&view==="video")video.scrollIntoView({behavior:"smooth",block:"start"});
}
function renderTextbookReader(unit) {
  const allItems = [...unit.words, ...unit.sentences]; const tabs = $("#page-tabs"), stage = $("#reader-stage");
  let currentPageIndex=0, swipeStart=null, pointerStart=null, wheelTravel=0, wheelLastAt=0, wheelSwitched=false;
  const tabLabel = (label) => label.match(/第\s*\d+\s*页/)?.[0] || label;
  const pageStorageKey = `little-ear:last-page:${unit.id}`;
  const warmPage = (page) => {
    if (!page || preloadedPageImages.has(page.image)) return;
    preloadedPageImages.add(page.image);
    const preload=()=>{ const image = new Image(); image.decoding="async"; image.src = optimizedPageImage(page.image); };
    if ("requestIdleCallback" in window) requestIdleCallback(preload,{timeout:2500}); else setTimeout(preload,250);
  };
  function showPage(index, {remember=true, scrollTab=true}={}) {
    if(index<0||index>=unit.pages.length)return;
    currentPageIndex=index;
    const page = unit.pages[index]; tabs.querySelectorAll("button").forEach((button, buttonIndex)=>button.classList.toggle("active",buttonIndex===index));
    if (remember) try { localStorage.setItem(pageStorageKey, page.image); } catch (_) {}
    stage.setAttribute("aria-busy", "true");
    stage.innerHTML = `<div class="book-page is-loading"><div class="book-page-canvas"><div class="reader-loader" role="status"><span class="reader-spinner" aria-hidden="true"></span><span class="reader-loader-text">正在打开${tabLabel(page.label)}</span></div><img src="${optimizedPageImage(page.image)}" alt="${page.label}" fetchpriority="high" decoding="async" draggable="false" />${page.hotspots.map(([id,left,top,width,height])=>{ const item=allItems.find((entry)=>entry.id===id); const [expandedLeft, expandedTop, expandedWidth, expandedHeight] = expandedHotspot(left, top, width, height); return item ? `<button class="hotspot" data-id="${id}" style="left:${expandedLeft}%;top:${expandedTop}%;width:${expandedWidth}%;height:${expandedHeight}%" aria-label="播放：${item.text}"></button>` : ""; }).join("")}</div></div>`;
    const bookPage = stage.querySelector(".book-page"), image = bookPage.querySelector("img"), loader = bookPage.querySelector(".reader-loader");
    const loaded = () => { bookPage.classList.remove("is-loading"); loader.remove(); stage.removeAttribute("aria-busy"); warmPage(unit.pages[index - 1]); warmPage(unit.pages[index + 1]); };
    image.addEventListener("load", loaded, {once:true}); image.addEventListener("error", () => { loader.textContent="这一页暂时打不开，请稍后重试。"; stage.removeAttribute("aria-busy"); }, {once:true});
    if (image.complete && image.naturalWidth) loaded();
    if (scrollTab) revealTabGroup(tabs,tabs.querySelectorAll("button")[index],remember ? "smooth" : "auto");
    stage.querySelectorAll(".hotspot").forEach((node)=>node.addEventListener("click",()=>{ const item=allItems.find((entry)=>entry.id===node.dataset.id); if(item) play(item,node); }));
  }
  stage.ontouchstart=(event)=>{
    swipeStart=event.touches.length===1?{x:event.touches[0].clientX,y:event.touches[0].clientY}:null;
  };
  stage.ontouchmove=(event)=>{ if(event.touches.length!==1)swipeStart=null; };
  stage.ontouchcancel=()=>{ swipeStart=null; };
  stage.ontouchend=(event)=>{
    const start=swipeStart; swipeStart=null;
    if(!start||event.changedTouches.length!==1)return;
    const touch=event.changedTouches[0];
    const next=pageIndexAfterSwipe(currentPageIndex,touch.clientX-start.x,touch.clientY-start.y,unit.pages.length);
    if(next===null)return;
    if(event.cancelable)event.preventDefault();
    if(next!==currentPageIndex)showPage(next);
  };
  stage.onpointerdown=(event)=>{
    pointerStart=(event.pointerType==="mouse"||event.pointerType==="pen")&&event.button===0?{id:event.pointerId,x:event.clientX,y:event.clientY}:null;
  };
  stage.onpointercancel=()=>{ pointerStart=null; };
  stage.onpointerleave=()=>{ pointerStart=null; };
  stage.onpointerup=(event)=>{
    const start=pointerStart; pointerStart=null;
    if(!start||start.id!==event.pointerId)return;
    const next=pageIndexAfterSwipe(currentPageIndex,event.clientX-start.x,event.clientY-start.y,unit.pages.length);
    if(next===null)return;
    stage.readerSwipeClickUntil=Date.now()+120;
    if(event.cancelable)event.preventDefault();
    if(next!==currentPageIndex)showPage(next);
  };
  if(!stage.readerSwipeClickGuard) {
    stage.addEventListener("click",(event)=>{
      if(Date.now()>=(stage.readerSwipeClickUntil||0))return;
      stage.readerSwipeClickUntil=0;
      event.preventDefault(); event.stopImmediatePropagation();
    },true);
    stage.readerSwipeClickGuard=true;
  }
  stage.onwheel=(event)=>{
    const horizontal=event.deltaX||(event.shiftKey?event.deltaY:0);
    const vertical=event.deltaX?event.deltaY:(event.shiftKey?0:event.deltaY);
    if(Math.abs(horizontal)<1||Math.abs(horizontal)<Math.abs(vertical)*1.2)return;
    if(event.cancelable)event.preventDefault();
    const now=Date.now();
    if(now-wheelLastAt>250) { wheelTravel=0; wheelSwitched=false; }
    else if(!wheelSwitched&&Math.sign(horizontal)!==Math.sign(wheelTravel))wheelTravel=0;
    wheelLastAt=now;
    if(wheelSwitched)return;
    wheelTravel+=horizontal*(event.deltaMode===1?16:event.deltaMode===2?stage.clientWidth:1);
    if(Math.abs(wheelTravel)<60)return;
    const next=pageIndexAfterSwipe(currentPageIndex,-wheelTravel,0,unit.pages.length);
    wheelTravel=0; wheelSwitched=true;
    if(next!==null&&next!==currentPageIndex)showPage(next);
  };
  tabs.innerHTML=unit.pages.map((page,index)=>`<button type="button" class="${index===0?"active":""}">${tabLabel(page.label)}</button>`).join("");
  tabs.querySelectorAll("button").forEach((button,index)=>button.addEventListener("click",()=>{
    showPage(index);
  }));
  let savedImage; try { savedImage = localStorage.getItem(pageStorageKey); } catch (_) {}
  const restoredIndex = Math.max(0, unit.pages.findIndex((page) => page.image === savedImage));
  showPage(restoredIndex, {remember:false, scrollTab:true});
}
function renderUnitDock() {
  const allUnits = [...Array.from({length:6}, (_, index) => ({ id:`unit-${index + 1}`, label:`Unit ${index + 1}`, available:units.some((entry) => entry.id === `unit-${index + 1}`) })), { id:"other", label:"其他", available:units.some((entry) => entry.id === "other") }];
  let lastUnit = "unit-1";
  try { lastUnit = localStorage.getItem("little-ear:last-unit") || "unit-1"; } catch (_) {}
  if (!allUnits.some((entry) => entry.id === lastUnit && entry.available)) lastUnit = units[0]?.id || "unit-1";
  try { localStorage.setItem("little-ear:last-unit", lastUnit); } catch (_) {}
  const tabs = $("#unit-tabs");
  tabs.innerHTML = allUnits.map((entry) => `<button type="button" data-unit="${entry.id}" class="${entry.id === lastUnit ? "active" : ""}" ${entry.available ? "" : "disabled"} aria-label="${entry.label}${entry.available ? "" : "，正在整理"}">${entry.label}</button>`).join("");
  tabs.querySelectorAll("button:not([disabled])").forEach((button) => button.addEventListener("click", () => {
    const nextUnit = units.find((entry) => entry.id === button.dataset.unit);
    if (!nextUnit || nextUnit.id === unit.id) return;
    unit = nextUnit; try { localStorage.setItem("little-ear:last-unit", unit.id); } catch (_) {} render(unit);
    requestAnimationFrame(()=>revealTabGroup(tabs,tabs.querySelector(`[data-unit="${unit.id}"]`)));
  }));
}
function render(unit) {
  unit.pages ||= unit1Pages;
  $("#unit-title").textContent=unit.englishTitle; $(".subtitle").textContent=unit.title; $("#word-count").textContent=`${unit.words.length} 个单词`;
  requestAnimationFrame(fitHeroTitle);
  sentenceList.innerHTML=unit.sentences.map((item,index)=>`<button class="line-card" data-id="${item.id}"><span class="line-number">${String(index+1).padStart(2,"0")}</span><span class="line-text">${item.text}<span class="line-meaning">${item.meaning}</span></span><span class="line-play" aria-hidden="true">▶</span></button>`).join("");
  sentenceList.onclick=(event)=>{ const node=event.target.closest(".line-card"); if(!node)return; const item=unit.sentences.find((line)=>line.id===node.dataset.id); chooseSentence(item,node); play(item,node); };
  $("#play-all").onclick=()=>beginQueue(unit.sentences);
  renderTextbookReader(unit);
  renderVocabulary(unit);
  renderUnitVideo(unit);
  renderUnitDock();
  showLearningView(learningState.view,{scroll:false});
}
function setupRecording() {
  const recordButton=$("#record-button"), recordLabel=$("#record-label"), status=$("#record-status"), tools=$("#recording-tools"), playback=$("#recording-playback");
  recordButton.addEventListener("click", async ()=>{
    if (!state.recorder || state.recorder.state === "inactive") {
      try { const stream=await navigator.mediaDevices.getUserMedia({audio:true}); state.chunks=[]; state.recorder=new MediaRecorder(stream); state.recorder.ondataavailable=(e)=>e.data.size&&state.chunks.push(e.data); state.recorder.onstop=()=>{ stream.getTracks().forEach(track=>track.stop()); if(state.recordUrl)URL.revokeObjectURL(state.recordUrl); const blob=new Blob(state.chunks,{type:state.recorder.mimeType||"audio/webm"}); state.recordUrl=URL.createObjectURL(blob); playback.src=state.recordUrl; tools.hidden=false; recordButton.classList.remove("recording"); recordLabel.textContent="重新录音"; status.textContent="录好了！点播放听听自己的声音。"; }; state.recorder.start(); recordButton.classList.add("recording"); recordLabel.textContent="结束录音"; status.textContent=`正在录：${state.selected.text}`; } catch(error) { status.textContent="没有拿到麦克风权限。请在浏览器设置中允许麦克风后重试。"; showToast("需要麦克风权限才能录音"); }
    } else { state.recorder.stop(); }
  });
  $("#delete-recording").addEventListener("click",()=>{ if(state.recordUrl)URL.revokeObjectURL(state.recordUrl); state.recordUrl=null; playback.removeAttribute("src"); playback.load(); tools.hidden=true; status.textContent="这次录音已删除。"; });
}
document.querySelectorAll("#toggle-slow,#toggle-slow-vocabulary").forEach((button)=>button.addEventListener("click",()=>{ state.slow=!state.slow; if(state.audio)setAudioSpeed(state.audio,state.slow?.5:1); if(state.spellingAudio)setAudioSpeed(state.spellingAudio,state.slow?.6:.8); document.querySelectorAll("#toggle-slow,#toggle-slow-vocabulary").forEach((entry)=>entry.textContent=`🐢 慢速：${state.slow?"开":"关"}`); showToast(state.slow?"已切换到慢速朗读":"已切换到正常语速"); }));
$("#stop-audio").addEventListener("click",stopAudio);
$("#reader-mode").addEventListener("click",()=>showLearningView("reader"));
$("#vocabulary-mode").addEventListener("click",()=>showLearningView("vocabulary"));
$("#video-mode").addEventListener("click",()=>showLearningView("video"));
vocabPractice.addEventListener('click',(event)=>{ if(event.target.closest('[data-next], [data-dictation="next"]')) { cancelPracticeTimers(); stopAudio(); } },true);
document.querySelector('.vocabulary-toolbar').addEventListener('click',()=>{ stopAudio(); cancelPracticeTimers(); },true);
document.addEventListener('visibilitychange',()=>{ if(document.hidden) { stopAudio(); cancelPracticeTimers(); } });
document.querySelectorAll("[data-vocab-view]").forEach((button)=>button.addEventListener("click",()=>{ const recordPanel=$("#learning-record"); recordPanel.hidden=true; $("#learning-record-toggle").setAttribute("aria-expanded","false"); $("#learning-record-toggle").classList.remove("active"); learningState.vocabView=button.dataset.vocabView; try { localStorage.setItem("little-ear:vocabulary-view",learningState.vocabView); } catch (_) {} document.querySelectorAll("[data-vocab-view]").forEach((entry)=>entry.classList.toggle("active",entry===button)); if(learningState.vocabView==="study") { vocabPractice.hidden=true; vocabStudy.hidden=false; renderStudyCard(); } else { vocabStudy.hidden=true; vocabPractice.hidden=false; returnUnansweredQuestion(); learningState.question=null; if(learningState.vocabView==="choice") renderChoicePractice(); else if(learningState.vocabView==="listen-choice") renderListeningChoicePractice(); else renderDictationPractice(); } }));
$("#learning-record-toggle").addEventListener("click",()=>{ const panel=$("#learning-record"), expanded=panel.hidden; panel.hidden=!expanded; $("#learning-record-toggle").setAttribute("aria-expanded",String(expanded)); $("#learning-record-toggle").classList.toggle("active",expanded); vocabStudy.hidden=expanded||learningState.vocabView!=="study"; vocabPractice.hidden=expanded||learningState.vocabView==="study"; document.querySelectorAll("[data-vocab-view]").forEach((button)=>button.classList.toggle("active",!expanded&&button.dataset.vocabView===learningState.vocabView)); if(expanded) { if(state.practiceAutoTimer)clearTimeout(state.practiceAutoTimer); state.practiceAutoTimer=null; renderLearningRecord(); } });
const bookModal = $("#book-modal");
const closeBook = () => { bookModal.hidden = true; $("#book-preview").focus(); };
$("#book-preview").addEventListener("click", () => { bookModal.hidden = false; $("#close-book").focus(); });
$("#close-book").addEventListener("click", closeBook);
$("#close-book-backdrop").addEventListener("click", closeBook);
document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !bookModal.hidden) closeBook(); });
function setupAppInstall() {
  const installButton = $("#install-app"); if (!installButton) return;
  const isStandalone = window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone;
  if (isStandalone) return;
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  let deferredPrompt;
  window.addEventListener("beforeinstallprompt", (event) => { event.preventDefault(); deferredPrompt = event; installButton.hidden = false; });
  if (isIos) installButton.hidden = false;
  installButton.addEventListener("click", async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; installButton.hidden = true; return;
    }
    if (isIos) { showToast("Safari 中点“分享”，再选择“添加到主屏幕”。"); return; }
    showToast("请使用浏览器菜单中的“安装应用”或“添加到主屏幕”。");
  });
}
function formatBytes(bytes) { return `${(bytes/1024/1024).toFixed(1)} MB`; }
const offlineCacheName="little-ear-offline";
const stored=(key)=>{ try { return localStorage.getItem(key); } catch (_) { return null; } };
const saveStored=(key,value)=>{ try { localStorage.setItem(key,value); } catch (_) {} };
const removeStored=(key)=>{ try { localStorage.removeItem(key); } catch (_) {} };
const selectedCourseId=()=>$("#curriculum-select")?.value||window.ENGLISH_OFFLINE_COURSE_ID;
const selectedOfflinePack=()=>window.ENGLISH_OFFLINE_COURSES?.[selectedCourseId()];
function applyCourseSelection() {
  const selected=courseCatalog.find((entry)=>entry.id===selectedCourseId())||courseCatalog.find((entry)=>entry.id===readyCourseId);
  document.title=`小耳朵英语 · ${selected.label.replace(" · ","")}`;
  const empty=$("#course-empty"), ready=selected.ready;
  empty.hidden=ready;
  $("#top").hidden=!ready;
  $(".unit-dock").hidden=!ready;
  if(ready) { $("#reader").hidden=false; render(unit); return; }
  stopAudio();
  $("#reader").hidden=true;
  $("#vocabulary").hidden=true;
  $("#video-section").hidden=true;
  $("#course-empty-title").textContent=selected.label.replace(" · ","");
  $("#download-offline").hidden=true;
  $("#download-unit-video").hidden=true;
}
function setupCurriculumSelect() {
  const select=$("#curriculum-select");
  select.innerHTML=courseCatalog.map((entry)=>`<option value="${entry.id}">${entry.label}</option>`).join("");
  const remembered=stored("little-ear:last-course");
  select.value=courseCatalog.some((entry)=>entry.id===remembered)?remembered:readyCourseId;
  select.addEventListener("change",()=>{
    if(!courseCatalog.some((entry)=>entry.id===select.value))return;
    saveStored("little-ear:last-course",select.value);
    applyCourseSelection();
  });
}
async function loadOfflinePack(courseId) {
  if(window.ENGLISH_OFFLINE_COURSES?.[courseId])return;
  if(!/^[a-z0-9-]+$/.test(courseId))return;
  const script=document.createElement("script");
  script.src=`./resources/curricula/${courseId}/offline-assets.js`;
  await new Promise((resolve)=>{ script.onload=resolve; script.onerror=resolve; document.head.append(script); });
}
async function cachedFileMatches(response,expected) {
  if(response?.status!==200||!expected||!window.crypto?.subtle)return false;
  const digest=await crypto.subtle.digest("SHA-256",await response.clone().arrayBuffer());
  return Array.from(new Uint8Array(digest),(byte)=>byte.toString(16).padStart(2,"0")).join("")===expected;
}
function setupOfflineDownload() {
  const button=$("#download-offline");
  if (!button || !("caches" in window)) { button?.setAttribute("hidden",""); return; }
  const label=()=>{
    const pack=selectedOfflinePack(); button.hidden=!pack?.assets?.length;
    if(!pack)return;
    const completeKey=`little-ear:offline-version:${pack.courseId}`, progressKey=`little-ear:offline-progress:${pack.courseId}`;
    button.textContent=stored(completeKey)===pack.version?"✓ 已离线":stored(progressKey)===pack.version?"⇩ 继续离线下载":`⇩ 离线下载 ${formatBytes(pack.bytes)}`;
  };
  window.addEventListener("offline-audio-missing",()=>{ removeStored(`little-ear:offline-version:${selectedCourseId()}`); label(); });
  $("#curriculum-select")?.addEventListener("change",async()=>{ label(); if(!courseCatalog.some((entry)=>entry.id===selectedCourseId()&&entry.ready))return; await loadOfflinePack(selectedCourseId()); label(); updateVideoOfflineButton(unit); });
  label();
  button.addEventListener("click",async()=>{
    const pack=selectedOfflinePack(); if(!pack)return;
    const {assets,version,courseId,hashes,sizes}=pack;
    const completeKey=`little-ear:offline-version:${courseId}`, progressKey=`little-ear:offline-progress:${courseId}`;
    if(stored(completeKey)===version) { showToast("本册资源已可离线使用。"); return; }
    button.disabled=true;
    try {
      const cache=await caches.open(offlineCacheName);
      let finished=0, finishedBytes=0, cursor=0, downloaded=0, failed=false;
      const update=()=>{ if(selectedCourseId()===courseId)button.textContent=`检查更新 ${Math.round(pack.bytes?finishedBytes/pack.bytes*100:finished/assets.length*100)}% · 下载 ${downloaded} 项`; };
      const worker=async()=>{ try { while(!failed&&cursor<assets.length) {
        const asset=assets[cursor++], expected=hashes[asset];
        // Hash cached bytes, so older installations without per-file metadata
        // can also reuse unchanged downloads. The generated manifest excludes
        // its own hash and is fetched afresh to avoid a self-reference cycle.
        if(!expected&&!asset.endsWith("/offline-assets.js"))throw new Error(`Missing hash: ${asset}`);
        if(!expected||!await cachedFileMatches(await cache.match(asset),expected)) {
          const response=await fetch(asset,{cache:"reload"});
          if(response.status!==200||(expected&&!await cachedFileMatches(response,expected)))throw new Error(asset);
          await cache.put(asset,response); downloaded++;
        }
        finished++; finishedBytes+=sizes[asset]||0; if(finished%8===0||finished===assets.length)update();
      } } catch(error) { failed=true; throw error; } };
      saveStored(progressKey,version); update();
      const results=await Promise.allSettled(Array.from({length:4},worker));
      const rejected=results.find((result)=>result.status==="rejected");
      if(rejected)throw rejected.reason;
      saveStored(completeKey,version); removeStored(progressKey); button.disabled=false; label(); showToast(`本册离线资源已就绪，更新 ${downloaded} 项。`);
    }
    catch(error) { button.disabled=false; label(); showToast(error?.name==="QuotaExceededError"?"浏览器存储空间不足，请清理空间后重试。":"下载中断，请检查网络后重试。"); }
  });
}
const videoDownloads=new Map();
async function updateVideoOfflineButton(activeUnit) {
  const button=$("#download-unit-video"); if(!button)return;
  const courseId=selectedCourseId(), pack=selectedOfflinePack()?.videoPacks?.[activeUnit.id];
  const visibleVideoUrls=(window.ENGLISH_UNIT_VIDEOS?.[activeUnit.id]||[]).map((entry)=>entry.src);
  button.hidden=!("caches" in window)||!pack?.assets?.length||pack.assets.some((asset)=>!visibleVideoUrls.includes(asset));
  if(button.hidden)return;
  const key=`${courseId}:${activeUnit.id}`, running=videoDownloads.get(key);
  button.disabled=!!running;
  if(running) { button.textContent=running; return; }
  const completeKey=`little-ear:offline-video:${key}`, progressKey=`little-ear:offline-video-progress:${key}`;
  const label=stored(completeKey)===pack.version?"✓ 已离线缓存":stored(progressKey)===pack.version?"⇩ 继续离线缓存":`⇩ 离线缓存 ${formatBytes(pack.bytes)}`;
  button.textContent=label;
  if(stored(completeKey)===pack.version) {
    const cache=await caches.open(offlineCacheName);
    if(selectedCourseId()!==courseId||unit.id!==activeUnit.id)return;
    const present=await Promise.all(pack.assets.map((asset)=>cache.match(asset).then((response)=>response?.status===200)));
    if(present.some((entry)=>!entry)&&!videoDownloads.has(key)) { removeStored(completeKey); button.textContent=`⇩ 离线缓存 ${formatBytes(pack.bytes)}`; }
  }
}
function setupVideoOfflineDownload() {
  const button=$("#download-unit-video"); if(!button)return;
  button.addEventListener("click",async()=>{
    const courseId=selectedCourseId(), unitId=unit.id, pack=selectedOfflinePack()?.videoPacks?.[unitId];
    if(!pack?.assets?.length||!("caches" in window))return;
    const key=`${courseId}:${unitId}`; if(videoDownloads.has(key))return;
    const completeKey=`little-ear:offline-video:${key}`, progressKey=`little-ear:offline-video-progress:${key}`;
    videoDownloads.set(key,"离线缓存 0%"); updateVideoOfflineButton(unit);
    try {
      const cache=await caches.open(offlineCacheName);
      let done=0, downloaded=0;
      saveStored(progressKey,pack.version);
      for(const asset of pack.assets) {
        if(!await cachedFileMatches(await cache.match(asset),pack.hashes[asset])) {
          const response=await fetch(asset,{cache:"reload"});
          if(!await cachedFileMatches(response,pack.hashes[asset]))throw new Error(asset);
          await cache.put(asset,response); downloaded++;
        }
        done+=pack.sizes[asset]||0;
        videoDownloads.set(key,`离线缓存 ${Math.round(done/pack.bytes*100)}%`);
        if(selectedCourseId()===courseId&&unit.id===unitId)updateVideoOfflineButton(unit);
      }
      // Remove an older URL revision of the same video, keeping other units.
      const paths=new Set(pack.assets.map((asset)=>new URL(asset,location.href).pathname));
      const current=new Set(pack.assets.map((asset)=>new URL(asset,location.href).href));
      for(const request of await cache.keys()) {
        const url=new URL(request.url);
        if(paths.has(url.pathname)&&!current.has(url.href))await cache.delete(request);
      }
      saveStored(completeKey,pack.version); removeStored(progressKey);
      showToast(downloaded?"本单元视频离线缓存完成。":"本单元视频已在离线缓存中。");
    } catch(error) { showToast(error?.name==="QuotaExceededError"?"浏览器存储空间不足，请清理空间后重试。":"视频离线缓存中断，请检查网络后重试。"); }
    finally { videoDownloads.delete(key); if(selectedCourseId()===courseId&&unit.id===unitId)updateVideoOfflineButton(unit); }
  });
}
if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
setupAppInstall();
setupCurriculumSelect();
setupOfflineDownload();
setupVideoOfflineDownload();
setupRecording();
try { const remembered = localStorage.getItem("little-ear:last-unit"); const rememberedUnit = units.find((entry) => entry.id === remembered); if (rememberedUnit) unit = rememberedUnit; } catch (_) {}
if (unit) applyCourseSelection();
else showToast("课程内容加载失败，请刷新页面后重试。");
window.addEventListener("resize",()=>requestAnimationFrame(fitHeroTitle));
