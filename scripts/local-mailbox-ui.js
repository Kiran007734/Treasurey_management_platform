const messagesNode=document.querySelector("#messages"), reader=document.querySelector("#reader");
const search=document.querySelector("#search"), filter=document.querySelector("#filter"), date=document.querySelector("#date");
let messages=[], selected="", folder="inbox";
const read=new Set(JSON.parse(localStorage.getItem("flow-mail-read")||"[]"));
const stars=new Set(JSON.parse(localStorage.getItem("flow-mail-stars")||"[]"));
const save=()=>{localStorage.setItem("flow-mail-read",JSON.stringify([...read]));localStorage.setItem("flow-mail-stars",JSON.stringify([...stars]));};
const escapeText=value=>String(value||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const format=value=>new Date(value).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"medium"});
function renderList(){
 const query=search.value.toLowerCase();
 const shown=messages.filter(m=>(folder!=="starred"||stars.has(m.id))&&(filter.value==="all"||(filter.value==="read")===read.has(m.id))&&(!date.value||new Date(m.received).toLocaleDateString("sv-SE")===date.value)&&[m.from,m.to,m.subject,messageText(m)].some(v=>String(v||"").toLowerCase().includes(query)));
 document.querySelector("#count").textContent=messages.filter(m=>!read.has(m.id)).length;
 messagesNode.innerHTML=shown.length?shown.map(m=>'<button class="mail '+(read.has(m.id)?"":"unread ")+(m.id===selected?"selected":"")+'" data-id="'+m.id+'"><div class="line"><span class="sender">'+escapeText(m.from||"FLOW")+'</span><span class="muted">'+escapeText(format(m.received))+'</span></div><div class="recipient">To '+escapeText(m.to)+'</div><div class="line"><span class="subject">'+escapeText(m.subject)+'</span><span class="star '+(stars.has(m.id)?"on":"")+'" data-star="'+m.id+'" role="button" aria-label="Toggle star">'+(stars.has(m.id)?"★":"☆")+'</span></div><div class="preview">'+escapeText(preview(m))+'</div>'+(m.attachments?.length?'<span class="badge">Attachment</span>':"")+'</button>').join(""):'<p class="aside-note">No messages found.</p>';
}
function messageText(message) {
 return message.text || message.html?.replace(/<[^>]*>/g, " ") || "";
}
function preview(message) {
 return messageText(message).replace(/https?:\/\/[^\s<>"']+/gi, "[link]")
  .replace(/\b\d{6}\b/g, "[code]").slice(0, 160);
}
function plainBody(message) {
 const container = document.createElement("div");
 for (const part of messageText(message).split(/(https?:\/\/[^\s<>"']+)/gi)) {
  if (!/^https?:\/\//i.test(part) || !URL.canParse(part)) {
   container.append(part);
   continue;
  }
  const url = new URL(part);
  const link = document.createElement("a");
  link.href = url.href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "Open link on " + url.host;
  container.append(link);
 }
 return container.innerHTML;
}
function openMessage(id){
 const m=messages.find(item=>item.id===id);if(!m)return;selected=id;read.add(id);save();renderList();
 const body=plainBody(m);
 const attachments=(m.attachments||[]).filter(a=>/^[A-Za-z0-9+/]+={0,2}$/.test(a.content)).map(a=>'<a download="'+escapeText(a.filename)+'" href="data:application/octet-stream;base64,'+a.content+'">'+escapeText(a.filename)+'</a>').join("");
 reader.innerHTML='<h2>'+escapeText(m.subject)+'</h2><div class="details"><strong>'+escapeText(m.from||"Sender unavailable")+'</strong><br>To '+escapeText(m.to)+'<br>'+escapeText(format(m.received))+'</div><div class="body">'+body+'</div><div class="attach">'+attachments+'</div>';
 if(m.html){
  const frame=document.createElement("iframe");
  frame.title="Email content";
  frame.setAttribute("sandbox","allow-popups allow-popups-to-escape-sandbox");
  frame.style.cssText="width:100%;min-height:320px;border:0;margin-top:20px";
  frame.srcdoc=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'"><base target="_blank">`+m.html;
  const fallback=reader.querySelector(".body");
  fallback.before(frame);
  fallback.hidden=true;
  const toggle=document.createElement("button");
  toggle.textContent="Show plain text";
  toggle.onclick=()=>{fallback.hidden=!fallback.hidden;frame.hidden=!frame.hidden;toggle.textContent=fallback.hidden?"Show plain text":"Show formatted email";};
  frame.before(toggle);
 }

}
messagesNode.addEventListener("click",e=>{const star=e.target.closest("[data-star]");if(star){e.stopPropagation();const id=star.dataset.star;if(stars.has(id)) stars.delete(id); else stars.add(id);save();renderList();return;}const row=e.target.closest("[data-id]");if(row)openMessage(row.dataset.id);});
document.querySelectorAll("[data-folder]").forEach(button=>button.addEventListener("click",()=>{folder=button.dataset.folder;document.querySelectorAll("[data-folder]").forEach(b=>b.classList.toggle("active",b===button));document.querySelector(".top h1").textContent=folder==="starred"?"Starred":"Inbox";renderList();}));
[search,filter,date].forEach(el=>el.addEventListener("input",renderList));
async function refresh(){try{const response=await fetch("/api/messages",{cache:"no-store"});if(!response.ok)throw Error();messages=await response.json();renderList();}catch{messagesNode.textContent="Could not load the inbox. Retrying…";}}
refresh();setInterval(refresh,5000);
