"use strict";
const el=(id)=>document.getElementById(id);
const set=(id,value)=>{const node=el(id);if(node)node.textContent=value??""};
const menu=document.querySelector(".menu-toggle");
const nav=document.querySelector(".nav-links");
if(menu&&nav){menu.addEventListener("click",()=>menu.setAttribute("aria-expanded",String(nav.classList.toggle("open"))));nav.querySelectorAll("a").forEach(a=>a.addEventListener("click",()=>{nav.classList.remove("open");menu.setAttribute("aria-expanded","false")}))}
async function request(url,method="GET"){const res=await fetch("/api"+url,{method,credentials:"same-origin",cache:"no-store"});const data=await res.json().catch(()=>({}));if(!res.ok)throw Object.assign(new Error(data.error||"Server request failed"),{status:res.status});return data}
function linkFor(url){try{const parsed=new URL(url);return ["http:","https:"].includes(parsed.protocol)?parsed.href:null}catch{return null}}
function fillRecords(id,items,emptyMessage,isApplication){
 const parent=el(id);parent.replaceChildren();
 if(!items.length){const p=document.createElement("p");p.className="dashboard-muted";p.textContent=emptyMessage;parent.append(p);return}
 items.slice(0,5).forEach(item=>{
  const card=document.createElement("div");card.className="dashboard-record";
  const title=document.createElement("strong");title.textContent=item.job?.title||"Opportunity";card.append(title);
  const meta=document.createElement("p");meta.textContent=isApplication?(item.status||"Tracked inside CareerBridge"):(item.job?.location||"Saved opportunity");card.append(meta);
  const actions=document.createElement("div");actions.className="record-actions";
  const href=linkFor(item.job?.link);
  if(href){const a=document.createElement("a");a.href=href;a.target="_blank";a.rel="noopener noreferrer";a.className="text-link";a.textContent="Open vacancy ↗";actions.append(a)}
  const remove=document.createElement("button");remove.type="button";remove.className="record-remove";remove.textContent="Remove";remove.setAttribute("aria-label","Remove "+(item.job?.title||"opportunity")+" from "+(isApplication?"tracked applications":"saved opportunities"));
  remove.addEventListener("click",async()=>{
    const kind=isApplication?"tracked application":"saved opportunity";
    if(!window.confirm("Remove this "+kind+" from your CareerBridge account? This cannot be undone."))return;
    remove.disabled=true;remove.textContent="Removing…";
    try{
      const endpoint=isApplication?"/applications/":"/saved-jobs/";
      await request(endpoint+encodeURIComponent(item.id),"DELETE");
      items.splice(items.findIndex(entry=>String(entry.id)===String(item.id)),1);
      fillRecords(id,items,emptyMessage,isApplication);
      set(isApplication?"metric-actions":"metric-saved",String(items.length));
      set("dashboard-status","Record removed from your account.");
    }catch(err){
      remove.disabled=false;remove.textContent="Remove";
      set("dashboard-status",err.message||"Unable to remove the record. Please try again.");
    }
  });
  actions.append(remove);card.append(actions);parent.append(card);
 })
}
function renderOnboarding(profile,match,saved,applications){
 const steps=[
  {done:!!profile,label:"Complete your student profile",href:"student-profile.html",action:"Complete my profile"},
  {done:!!match,label:"Compare your skills with a role",href:"eligibility-check.html",action:"Check a job or internship"},
  {done:saved.length>0,label:"Save a matching opportunity",href:"match-result.html",action:"Save an opportunity"},
  {done:applications.length>0,label:"Track your next application step",href:"match-result.html",action:"Track an opportunity"}
 ];
 const complete=steps.filter(s=>s.done).length,host=el("onboarding-steps"),panel=el("onboarding-panel");
 host.replaceChildren();
 for(const step of steps){const li=document.createElement("li");li.className=step.done?"onboarding-done":"";
  const mark=document.createElement("span");mark.setAttribute("aria-hidden","true");mark.textContent=step.done?"✓":"○";
  const content=document.createElement(step.done?"span":"a");content.textContent=step.label;if(!step.done)content.href=step.href;
  li.append(mark,content);host.append(li)
 }
 set("onboarding-progress",complete+" of 4 steps");
 const next=steps.find(s=>!s.done);
 if(next){set("onboarding-guidance","Follow the next step to get more value from CareerBridge. CV upload is optional.");const a=el("onboarding-next");a.hidden=false;a.href=next.href;a.textContent=next.action;panel.hidden=false}
 else{set("onboarding-guidance","You've completed the core workflow! Keep your skills and opportunities up to date.");el("onboarding-next").hidden=true;panel.hidden=false}
}
function skillTags(skills){const wrap=el("dashboard-skills");wrap.replaceChildren();String(skills||"").split(",").map(x=>x.trim()).filter(Boolean).slice(0,20).forEach(skill=>{const tag=document.createElement("span");tag.className="skill-chip";tag.textContent=skill;wrap.append(tag)})}
async function init(){try{
 const user=(await request("/auth/me")).user;
 const [profileData,matchData,jobsData,appsData]=await Promise.all([request("/profile"),request("/matches/latest"),request("/saved-jobs"),request("/applications")]);
 const p=profileData.profile,m=matchData.result,saved=jobsData.jobs||[],apps=appsData.applications||[];
 set("welcome-name",user.name||"student");const completed=p?["degree","semester","city","interest","skills"].filter(k=>String(p[k]||"").trim()).length:0;
 const percent=Math.round(completed/5*100);set("metric-profile",percent+"%");el("metric-profile-fill").style.width=percent+"%";set("metric-match",m?m.match.percentage+"%":"—");set("metric-saved",String(saved.length));set("metric-actions",String(apps.length));
 set("dashboard-profile",p? [p.degree,p.semester,p.city,p.interest].filter(Boolean).join(" · "):"You haven't created a student profile yet. Start with your degree, location and skills.");
 skillTags(p?.skills);
 renderOnboarding(p,m,saved,apps);
 set("dashboard-match-title",m?.job?.title||"No checks yet");set("dashboard-match-detail",m?m.match.matched.length+" of "+m.match.total+" entered skills matched.":"Once you check a role, your latest comparison will appear here.");
 fillRecords("dashboard-saved",saved,"No saved opportunities yet. Save one from your match results.",false);
 fillRecords("dashboard-applications",apps,"No tracked actions yet. Use your action plan to start tracking.",true);
 try{
   const {cv}=await request("/cv");
   set("dashboard-cv-status",cv?"Uploaded: "+cv.file_name:"No CV uploaded yet. You can add one at any time.");
 }catch{set("dashboard-cv-status","CV status is currently unavailable.")}
 el("admin-dashboard-link").hidden=user.isAdmin!==true;
 el("dashboard-content").hidden=false;set("dashboard-status","");
 }catch(e){if(e.status===401){location.replace("auth.html?next=dashboard.html");return}set("dashboard-status","We couldn't load your dashboard. Please refresh and try again.")}}
el("invite-student-btn").addEventListener("click",async()=>{
 const url=new URL("/",location.origin).href;
 const title="CareerBridge PK — student career readiness";
 const message="Explore jobs and internships, compare skills and save your career progress with CareerBridge PK.";
 try{
  if(typeof navigator.share==="function"){
   await navigator.share({title,text:message,url});set("invite-result","Share options opened. Thanks for inviting another student!");
  }else if(navigator.clipboard?.writeText){
   await navigator.clipboard.writeText(message+" "+url);set("invite-result","Invitation copied. Paste it into a student group or send it to a classmate.");
  }else{set("invite-result","Share this link with a classmate: "+url)}
 }catch(err){if(err.name!=="AbortError")set("invite-result","Share manually: "+url)}
});
el("logout-btn").addEventListener("click",async()=>{try{await request("/auth/logout","POST");location.assign("index.html")}catch{set("dashboard-status","Sign-out failed. Please try again.")}});
init();
