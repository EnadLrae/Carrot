/* jsdom tests for Carrot. Run from anywhere: npm i jsdom@24, then
     node beta/tests/jsdom.test.js        (tests /beta/)
     node beta/tests/jsdom.test.js main   (tests the main app at /)
   Section 6 opens the data in the old v1 app (fixtures/carrot-v1.html): phones that haven't updated yet. */
const {JSDOM}=require("jsdom");const fs=require("fs");const path=require("path");
const ROOT=path.join(__dirname,"..","..");
const TARGET=process.argv[2]==="main"?"main":"beta";
const DIR=TARGET==="main"?"":"beta/",APPURL="https://x.github.io/Carrot/"+DIR,CACHE=TARGET==="main"?"carrot-":"carrotbeta-";
const BETA=fs.readFileSync(path.join(ROOT,DIR+"index.html"),"utf8"); // the app under test
const MAIN=fs.readFileSync(path.join(__dirname,"fixtures/carrot-v1.html"),"utf8"); // the old v1 app
console.log("Testing "+(TARGET==="main"?"the main app":"the beta")+" ("+DIR+"index.html)");
let pass=0,fail=0;
function ok(c,m){if(c){pass++;console.log("  ✓ "+m)}else{fail++;console.log("  ✗ "+m)}}
const clock={now:new Date(2026,11,2,9,0,0).getTime()}; // Wed Dec 2 2026, local
function setDay(y,m,d){clock.now=new Date(y,m,d,9,0,0).getTime()}
function nextDay(){clock.now+=864e5}
let store={}; // shared localStorage contents across "page loads"
function load(html,url){const errors=[];
  const dom=new JSDOM(html,{url:url||APPURL,runScripts:"dangerously",pretendToBeVisual:true,
    beforeParse(w){
      const RD=w.Date;class FD extends RD{constructor(...a){if(a.length===0)super(clock.now);else super(...a)}static now(){return clock.now}}
      w.Date=FD;
      for(const k in store)w.localStorage.setItem(k,store[k]);
      w.addEventListener("error",e=>errors.push(e.message));
      w.scrollTo=()=>{};w.matchMedia=()=>({matches:false});
    }});
  const w=dom.window,d=w.document;
  function sync(){store={};for(let i=0;i<w.localStorage.length;i++){const k=w.localStorage.key(i);store[k]=w.localStorage.getItem(k)}}
  return {w,d,errors,sync,
    $:id=>d.getElementById(id),
    S:()=>JSON.parse(w.localStorage.getItem("rewardgoals")||"null"),
    click(el){if(!el)throw new Error("click: no element");el.dispatchEvent(new w.MouseEvent("click",{bubbles:true}))},
    byText(sel,t){return [...d.querySelectorAll(sel)].find(e=>e.textContent.trim()===t)},
    byLabel(sel,t){return [...d.querySelectorAll(sel)].find(e=>e.getAttribute("aria-label")===t)},
    type(el,v){el.value=v;el.dispatchEvent(new w.Event("input",{bubbles:true}))},
    enter(el){el.dispatchEvent(new w.KeyboardEvent("keydown",{key:"Enter",bubbles:true}))},
    change(el,v){if(v!==undefined)el.value=v;el.dispatchEvent(new w.Event("change",{bubbles:true}))},
    toggle(el){el.checked=!el.checked;el.dispatchEvent(new w.Event("change",{bubbles:true}))},
    toast(){return d.getElementById("toast").textContent},
    tick(){d.dispatchEvent(new w.Event("visibilitychange"))}};
}

/* ---------- 1. old-save migration ---------- */
console.log("1. Old save loads (first-version format)");
const OLD={goals:[
  {id:"g1",name:"Learn piano",reward:"New headphones",claimed:"",why:"Fun",steps:[{id:"s1",text:"Buy keyboard",done:true},{id:"s2",text:"Learn scales",done:false,due:"2026-12-10"}]},
  {id:"g2",name:"Drink water",ongoing:true,steps:[],tiers:[]}],
 habits:[{id:"h1",name:"Practice",goal:"g1",target:30,last:"2026-12-01",streak:3,best:5,total:12},
         {id:"h2",name:"Drink water",goal:"g2",kind:"streak",target:30,sched:{type:"daily"},log:["2026-11-30","2026-12-01"]}]};
const OLDRAW=JSON.stringify(OLD);
store={"rewardgoals":OLDRAW};
let A=load(BETA);
ok(!A.errors.length,"no script errors"+(A.errors.length?": "+A.errors.join(" | "):""));
const pre=JSON.parse(A.w.localStorage.getItem("rewardgoals-prebeta"));
ok(pre&&pre.state===OLDRAW&&pre.day==="2026-12-02","pre-beta snapshot holds the untouched original");
const snaps=JSON.parse(A.w.localStorage.getItem("rewardgoals-snaps"));
ok(snaps&&snaps[0].state===OLDRAW,"daily snapshot taken before the migration save");
let s=A.S();
ok(s.goals[0].tiers.length===1&&s.goals[0].tiers[0].name==="New headphones"&&!("reward" in s.goals[0]),"old single reward became a tier");
ok(s.habits[0].log.join()==="2026-11-29,2026-11-30,2026-12-01"&&s.habits[0].bestBase===5,"old streak rebuilt as a day log");
ok(s.goals.every(g=>g.kind==="goal"&&Array.isArray(g.phases)&&g.status==="active"),"goals got kind/phases/status defaults");
ok(Array.isArray(s.away)&&Array.isArray(s.someday)&&s.plan&&s.plan.week,"top-level beta fields defaulted");
ok(s.settings&&s.settings.weekStart===1,"settings default: week starts Monday");
{const sw=fs.readFileSync(path.join(ROOT,DIR+"sw.js"),"utf8").match(/const VERSION = "([^"]+)"/)[1],av=BETA.match(/const APP_VERSION="([^"]+)"/)[1];
 ok(sw===CACHE+av,"sw.js VERSION matches APP_VERSION ("+sw+" / "+av+")");
 ok(BETA.includes('{v:"'+av+'"'),"What's new has an entry for "+av);}
ok(A.$("tday").textContent.includes("Wednesday, Dec 2"),"header date is local: "+A.$("tday").textContent);
ok(A.byText("#dashBody h2","Today")&&A.byText("#dashBody .name","Practice"),"Dashboard shows Today with habits");
ok(A.byText("#dashBody h2","In motion")&&A.d.querySelector("#open-g1"),"Learn piano is In motion");
ok(A.$("askCard").hidden,"Ask Carrot placeholder exists and is hidden");
ok(A.d.querySelector('#dashBody .cnext:not(.last) span').textContent==="Next: Learn scales","next step shown");
ok(A.d.querySelector('#dashBody .cnext.last span').textContent==="Last: Buy keyboard","last step shown for an old save (no tick time stored)");

/* ---------- 2. add a project with phases ---------- */
console.log("2. Build: add a project, phase, steps, phase reward, colour");
A.click(A.$("p-build"));
A.$("goalName").value="Renovate shed";A.click(A.$("addProjectBtn"));
s=A.S();let P=s.goals.find(g=>g.name==="Renovate shed");
ok(P&&P.kind==="project"&&P.start==="2026-12-02"&&P.status==="active","project created with start today, status Active");
ok(!A.$("modal").hidden&&A.$("popTitle").textContent==="Renovate shed","project sheet opened");
A.$("phn-"+P.id).value="Plan";A.enter(A.$("phn-"+P.id));
A.$("phn-"+P.id).value="Build";A.click(A.byText("#modal button","Add phase"));
s=A.S();P=s.goals.find(g=>g.id===P.id);
ok(P.phases.map(p=>p.name).join()==="Plan,Build","two phases added");
const ph1=P.phases[0].id,ph2=P.phases[1].id;
A.$("sn-"+P.id+"-"+ph1).value="Measure";A.enter(A.$("sn-"+P.id+"-"+ph1));
A.$("sn-"+P.id+"-"+ph1).value="Draw plan";A.enter(A.$("sn-"+P.id+"-"+ph1));
A.$("sn-"+P.id+"-"+ph2).value="Buy timber";A.enter(A.$("sn-"+P.id+"-"+ph2));
A.$("sn-"+P.id).value="Tidy up";A.enter(A.$("sn-"+P.id));
s=A.S();P=s.goals.find(g=>g.id===P.id);
ok(P.steps.length===4&&P.steps.filter(x=>x.phase===ph1).length===2&&P.steps.find(x=>x.text==="Tidy up").phase==="","steps land in their phases");
A.click(A.$("ped-"+ph1));
A.$("ephr-"+ph1).value="Pizza night";A.$("ephw-"+ph1).value="Sam";A.$("ephd-"+ph1).value="2026-12-06";A.enter(A.$("ephn-"+ph1));
s=A.S();P=s.goals.find(g=>g.id===P.id);
ok(P.phases[0].reward==="Pizza night"&&P.phases[0].waiting==="Sam"&&P.phases[0].due==="2026-12-06","phase reward / waiting on / due saved");
A.click(A.$("sw-6C5CE7"));s=A.S();P=s.goals.find(g=>g.id===P.id);
ok(P.color==="#6C5CE7","colour swatch saved");
A.click(A.$("pdue"));A.change(A.$("pdue"),"2026-12-31");s=A.S();P=s.goals.find(g=>g.id===P.id);
ok(P.due==="2026-12-31"&&A.d.querySelector("#modal .pacebar .mk"),"due date set, pace bar with today marker shows");
ok(/On pace|Behind/.test(A.$("modal").textContent),"pace text shows");
A.click(A.$("saveTpl"));s=A.S();
ok(s.templates.length===1&&s.templates[0].phases.length===2&&s.templates[0].steps.length===4,"saved as template");
A.click(A.$("pclose"));
ok(A.$("modal").hidden,"sheet closes");
ok(A.d.querySelectorAll("#buildBody .gtile").length===4,"Build lists project, goal and both habits");
ok(A.d.querySelectorAll("#buildBody .gtile .strip").length===2,"habit tiles in Build have a 7-day strip");
A.click(A.$("flt-projects"));ok(A.d.querySelectorAll("#buildBody .gtile").length===1,"filter Projects");
A.click(A.$("flt-habits"));ok(A.d.querySelectorAll("#buildBody .gtile").length===2,"filter Habits shows linked and stand-alone habits");
A.click(A.$("flt-all"));
/* habit pop-up */
console.log("2b. Habit pop-up");
A.click(A.$("openh-h2"));
ok(!A.$("modal").hidden&&A.$("popTitle").textContent==="Drink water"&&A.$("hgoal"),"habit opens its own pop-up (not the goal sheet)");
ok(A.$("modal").querySelector(".strip")&&/Current streak/.test(A.$("modal").textContent),"pop-up shows strip and streak stats");
A.click(A.$("hsw-D9568F"));s=A.S();ok(s.habits.find(h=>h.id==="h2").color==="#D9568F"&&s.goals.find(g=>g.id==="g2").color==="#D9568F","habit colour saved (and on its holder for the main app)");
A.$("hrn-h2").value="Spa day";A.$("hrc-h2").value="2";A.$("hrk-h2").value="total";A.click(A.byText("#modal button","+ Add reward"));
s=A.S();ok(s.goals.find(g=>g.id==="g2").tiers[0].trig.habit==="h2","habit reward added");
ok(A.byText("#modal button","Claim Spa day"),"reward already met (2 check-ins) shows Claim");
A.click(A.$("flt-habits"));A.click(A.$("pclose"));
ok(A.d.querySelectorAll("#buildBody .gtile").length===2,"a habit with a reward still lists as a habit, not a goal");
A.click(A.$("flt-all"));
A.click(A.$("openh-h2"));A.change(A.$("hgoal"),P.id);
s=A.S();ok(s.habits.find(h=>h.id==="h2").goal===P.id&&!s.goals.some(g=>g.id==="g2"),"linked to the project; empty holder removed");
ok(s.goals.find(g=>g.id===P.id).tiers.some(t=>t.name==="Spa day"),"its reward moved with it");
A.change(A.$("hgoal"),"");
s=A.S();const h2=s.habits.find(h=>h.id==="h2"),hold=s.goals.find(g=>g.id===h2.goal);
ok(hold&&hold.hab&&hold.name==="Drink water"&&hold.ongoing&&hold.tiers.some(t=>t.name==="Spa day"),"unlinked: stand-alone again with its reward");
ok(!s.goals.find(g=>g.id===P.id).tiers.length,"project no longer holds that reward");
A.click(A.$("pclose"));
A.click(A.$("open-g1"));A.click(A.$("hab-h1"));
ok(A.$("popTitle").textContent==="Practice"&&/Back to Learn piano/.test(A.$("modal").textContent),"habit opened from its goal, with a Back link");
A.click(A.$("pclose"));ok(A.$("popTitle").textContent==="Learn piano","closing returns to the goal");
A.click(A.$("pclose"));
A.$("goalName").value="Stretch";A.click(A.$("addHabitBtn"));s=A.S();const st=s.habits.find(h=>h.name==="Stretch");
A.click(A.$("openh-"+st.id));A.click(A.byText("#modal button","Delete habit"));
ok(/Delete this habit/.test(A.$("modal").textContent)&&A.S().habits.some(h=>h.id===st.id),"delete asks first (inline)");
A.click(A.$("cfYes"));s=A.S();ok(!s.habits.some(h=>h.id===st.id)&&!s.goals.some(g=>g.name==="Stretch"),"habit and its holder deleted");

/* ---------- 3. schedule a step, check it off, unlock and claim ---------- */
console.log("3. Plan week: schedule, Today checklist, unlock + claim");
A.click(A.$("p-plan"));
ok(A.$("pv-week").getAttribute("aria-selected")==="true","Week is the default view");
ok(A.byText("#page-plan h2","This week's top 3"),"top 3 card");
A.$("top3in").value="Finish shed plan";A.enter(A.$("top3in"));
ok(A.S().plan.week["2026-11-30"][0].text==="Finish shed plan","top 3 saved under Monday Nov 30");
ok(A.d.querySelectorAll("#page-plan .day").length===7,"seven day rows");
const days=[...A.d.querySelectorAll("#page-plan .dname b")].map(b=>b.textContent);
ok(days.join()==="Mon,Tue,Today,Thu,Fri,Sat,Sun","Mon–Sun with today marked: "+days.join());
ok(A.byText("#page-plan button","Weekly review"),"Sunday has Weekly review");
const sel=A.byLabel("select","Schedule Measure");A.change(sel,"2026-12-02");
s=A.S();P=s.goals.find(g=>g.id===P.id);ok(P.steps.find(x=>x.text==="Measure").sched==="2026-12-02","scheduled from the tray");
A.click(A.$("plus-2026-12-02"));
const pick=A.$("wkPick");const opt=[...pick.querySelectorAll("option")].find(o=>o.textContent==="Draw plan");
pick.value=opt.value;A.click(A.byText("#page-plan button","Schedule"));
s=A.S();P=s.goals.find(g=>g.id===P.id);ok(P.steps.find(x=>x.text==="Draw plan").sched==="2026-12-02","scheduled with the + picker");
A.click(A.$("plus-2026-12-03"));A.$("wkNew").value="Call Sam";A.$("wkGoal").value=P.id;A.enter(A.$("wkNew"));
s=A.S();P=s.goals.find(g=>g.id===P.id);const cs=P.steps.find(x=>x.text==="Call Sam");
ok(cs&&cs.sched==="2026-12-03"&&cs.phase===ph1,"new step added on Thursday into the current phase");
A.change(A.byLabel("select","Schedule Buy timber"),"2026-12-03");
A.click(A.$("p-dash"));
const rows=[...A.d.querySelectorAll("#dashBody .card:first-child .row .name")].map(n=>n.textContent);
ok(rows.includes("Measure")&&rows.includes("Draw plan")&&!rows.includes("Call Sam"),"Today has today's steps only: "+rows.join(", "));
ok(A.d.querySelector("#dashBody .card:first-child .row .dot").style.background!=="","rows have colour dots");
A.toggle(A.byLabel("#dashBody input","Measure"));clock.now+=60000;
A.toggle(A.byLabel("#dashBody input","Draw plan"));clock.now+=60000;
ok(/Next up: Call Sam/.test(A.toast()),"phase still has Call Sam open: "+A.toast());
A.click(A.$("p-plan"));A.toggle(A.byLabel("#page-plan input","Call Sam"));clock.now+=60000;
ok(A.toast().includes("Unlocked: Pizza night"),"phase reward unlocks: "+A.toast());
A.click(A.$("p-dash"));
ok(A.byText("#dashBody h2","Ready to claim"),"Ready to claim card shows");
A.click(A.byLabel("#dashBody button","Claim Pizza night"));
s=A.S();P=s.goals.find(g=>g.id===P.id);ok(P.phases[0].claimed==="2026-12-02","phase reward claimed");
ok(!A.byLabel("#dashBody button","Claim Pizza night")&&A.byLabel("#dashBody button","Claim Spa day"),"claimed reward leaves the card; other ready ones stay");
ok(A.byText("#dashBody .name","Measure")&&A.d.querySelector("#dashBody .row.done"),"checked steps stay in Today, struck through");
{function mot(){const m=[...A.d.querySelectorAll("#dashBody .mot")].find(x=>x.querySelector(".mname").textContent==="Renovate shed");
   return {last:m.querySelector(".cnext.last span"),lastBox:m.querySelector(".cnext.last input"),next:m.querySelector(".cnext:not(.last) span"),nextBox:m.querySelector(".cnext:not(.last) input")}}
 let m=mot();ok(m.last&&m.last.textContent==="Last: Call Sam"&&m.lastBox.checked,"In motion shows the last step done (ticked): "+(m.last&&m.last.textContent));
 ok(m.next&&m.next.textContent==="Next: Buy timber","…and the next step: "+(m.next&&m.next.textContent));
 A.toggle(m.lastBox);m=mot();s=A.S();P=s.goals.find(g=>g.id===P.id);
 ok(!P.steps.find(x=>x.text==="Call Sam").done,"unticking Last undoes that step");
 ok(m.last.textContent==="Last: Draw plan"&&m.next.textContent==="Next: Call Sam","after undo: Last falls back, the undone step is Next again");
 A.toggle(m.nextBox);m=mot();ok(m.last.textContent==="Last: Call Sam","ticking it again puts it back as Last");}

/* ---------- 4. streaks across fake days, away days excused ---------- */
console.log("4. Streaks across days, away excused");
A.sync();
setDay(2026,11,2);A=load(BETA);
A.toggle(A.byLabel("#dashBody input","Drink water"));                // Wed Dec 2 -> 3 days (Nov 30, Dec 1, Dec 2)
ok(/3-day streak/.test(A.toast()),"streak 3 after today: "+A.toast());
nextDay();A.tick();                                                  // Thu Dec 3
ok(A.$("tday").textContent.startsWith("Thursday, Dec 3"),"day rolled over to Thursday");
A.toggle(A.byLabel("#dashBody input","Drink water"));ok(/4-day streak/.test(A.toast()),"streak 4: "+A.toast());
// add away for Fri Dec 4 via Settings
A.click(A.$("setBtn"));A.click(A.$("awayAddBtn"));A.$("awFrom").value="2026-12-04";A.change(A.$("awFrom"));A.$("awNote").value="Trip";A.click(A.byText("#modal button","Add away dates"));A.click(A.$("pclose"));
s=A.S();ok(s.away.length===1&&s.away[0].from==="2026-12-04"&&s.away[0].to==="2026-12-04","away day saved (to = from)");
nextDay();A.tick();A.click(A.$("p-dash"));                           // Fri Dec 4 (away)
ok(A.$("tday").textContent.includes("Away"),"header says Away");
ok(A.d.querySelector("#dashBody .awaynote"),"Today shows habits excused note");
ok(!A.byLabel("#dashBody input","Drink water"),"habit not listed as due on an away day");
nextDay();A.tick();                                                  // Sat Dec 5
A.toggle(A.byLabel("#dashBody input","Practice"));A.toggle(A.byLabel("#dashBody input","Drink water"));ok(/5-day streak/.test(A.toast()),"away day did not break the streak: "+A.toast());
nextDay();A.tick();nextDay();A.tick();                               // Mon Dec 7, missed Sun
A.toggle(A.byLabel("#dashBody input","Drink water"));ok(/1-day streak/.test(A.toast()),"a missed normal day does break it: "+A.toast());
{const row=[...A.d.querySelectorAll("#dashBody .row")].find(r=>r.querySelector(".name").textContent==="Drink water");
 const ks=[...row.querySelectorAll(".strip i")].map(i=>i.className).join("");
 ok(ks==="dddadmd","7-day strip Tue–Mon = done,done,done,away,done,missed,done: "+ks);
 ok(/5 done, 1 missed/.test(row.querySelector(".strip").getAttribute("aria-label")),"strip has a spoken summary");
 ok(row.querySelector(".strip > :last-child").textContent==="M","today is last, labelled M");}
/* tap days in the strip: clear -> done -> pass -> clear */
{function cls(d){return A.$("sd-h2-"+d).querySelector("i").className}
 A.click(A.$("sd-h2-2026-12-06"));ok(cls("2026-12-06")==="d"&&/7-day streak/.test(A.toast()),"tap a missed day: done, streak repaired: "+A.toast());
 A.click(A.$("sd-h2-2026-12-06"));ok(cls("2026-12-06")==="p"&&/6-day streak/.test(A.toast())&&A.S().habits.find(h=>h.id==="h2").pass.includes("2026-12-06"),"tap again: passed, excused (streak skips it): "+A.toast());
 A.click(A.$("sd-h2-2026-12-06"));ok(cls("2026-12-06")==="m"&&/1-day streak/.test(A.toast()),"tap again: cleared back to missed: "+A.toast());
 A.click(A.$("sd-h2-2026-12-04"));A.click(A.$("sd-h2-2026-12-04"));ok(cls("2026-12-04")==="a","away day cycles done -> clear (no pass needed)");
 /* pass today from the habit pop-up */
 A.click(A.$("openh-h2"));A.click(A.$("passToday"));let hh=A.S().habits.find(h=>h.id==="h2");
 ok(hh.pass.includes("2026-12-07")&&!hh.log.includes("2026-12-07")&&/Passed today/.test(A.$("modal").textContent),"Pass today: excused, replaces the check-off");
 ok(A.$("passToday").textContent==="Undo pass","button turns into Undo pass");
 A.click(A.$("pclose"));
 const pr=[...A.d.querySelectorAll("#dashBody .row")].find(r=>r.querySelector(".name").textContent==="Drink water");
 ok(pr&&pr.classList.contains("passed")&&!pr.querySelector(".check").checked,"Today keeps the passed habit, marked passed");
 A.toggle(pr.querySelector(".check"));hh=A.S().habits.find(h=>h.id==="h2");ok(!hh.pass.length&&!hh.log.includes("2026-12-07"),"ticking a passed habit undoes the pass");
 A.toggle(A.byLabel("#dashBody input","Drink water"));ok(A.S().habits.find(h=>h.id==="h2").log.includes("2026-12-07"),"ticking again checks it off");
 const ny=A.$("sd-h2-2026-12-08");ok(!ny,"no future days in the strip");}
// carried-over steps: Buy timber was Thu Dec 3, not done -> shows on Mon with "from"
const cm=[...A.d.querySelectorAll("#dashBody .row")].find(r=>r.querySelector(".name").textContent==="Buy timber");
ok(cm&&/from/.test(cm.querySelector(".meta").textContent),"unfinished step carries over: "+(cm?cm.querySelector(".meta").textContent:"missing"));

/* ---------- 5. month / year / review / someday / template ---------- */
console.log("5. Month, Year, review, someday, template");
A.click(A.$("p-plan"));A.click(A.$("pv-month"));
ok(A.d.querySelectorAll("#page-plan .cell").length%7===0&&A.d.querySelector("#page-plan .cell.today"),"month grid in whole weeks, today outlined");
ok(A.$("cell-2026-12-04").classList.contains("away"),"away day is gold");
ok(A.$("cell-2026-12-05").classList.contains("full"),"Sat Dec 5 (all habits done) tinted teal");
ok(!A.$("cell-2026-12-07").classList.contains("full"),"Mon Dec 7 (Practice not done) not tinted");
ok(A.$("cell-2026-12-31").querySelector(".dot"),"project due date dot on Dec 31");
A.type(A.$("mfocus"),"Ship the shed");ok(A.S().plan.month["2026-12"]==="Ship the shed","monthly focus saved");
ok(A.byText("#page-plan h2","Coming up this month"),"coming up list");
A.click(A.$("cell-2026-12-03"));ok(/Buy timber/.test(A.$("page-plan").textContent),"tapping a day lists it");
A.click(A.$("pv-year"));
A.type(A.$("yword"),"Build");ok(A.S().plan.year["2026"].word==="Build","word for the year saved");
ok(A.d.querySelectorAll("#page-plan .tlr").length===1&&A.d.querySelector("#page-plan .track i"),"timeline bar for the project");
A.click(A.$("pickBig"));A.click(A.$("big-"+P.id));ok(A.S().goals.find(g=>g.id===P.id).big===true,"picked a big goal");
A.type(A.$("q3"),"Shed done");ok(A.S().plan.year["2026"].q[3]==="Shed done","Q4 focus saved");
ok(A.d.querySelector("#page-plan .qc.cur b").textContent.startsWith("Q4"),"current quarter highlighted");
A.$("sdYin").value="Learn Spanish";A.enter(A.$("sdYin"));ok(A.S().someday[0].text==="Learn Spanish","someday item added");
A.click(A.$("pv-week"));A.click(A.byText("#page-plan .pager button","›"));A.click(A.byText("#page-plan .pager button","‹"));
setDay(2026,11,6);A.tick();                                          // Sun Dec 6
A.click(A.$("pv-week"));
A.click(A.$("rev-2026-11-30"));ok(/Weekly review/.test(A.$("popTitle").textContent),"weekly review opens");
ok(/Buy timber/.test(A.$("modal").textContent),"review lists what slipped");
A.click(A.byText("#modal button","Move to next week"));
s=A.S();P=s.goals.find(g=>g.id===P.id);ok(P.steps.find(x=>x.text==="Buy timber").sched==="2026-12-10","slipped step moved a week on");
A.type(A.$("nt0"),"Start building");ok(A.S().plan.week["2026-12-07"][0].text==="Start building","next week's top 3 from the review");
A.click(A.byText("#modal button","Finish review"));ok(A.S().plan.reviews["2026-11-30"].done==="2026-12-06","review marked done");
A.click(A.$("p-build"));A.click(A.byText("#buildBody button","Project"));
s=A.S();const np=s.goals.find(g=>g.name==="Learn Spanish");ok(np&&np.kind==="project"&&!s.someday.length,"someday promoted to a project");
A.click(A.byLabel("#modal button","Use template Renovate shed"));
s=A.S();const np2=s.goals.find(g=>g.id===np.id);ok(np2.phases.length===2&&np2.steps.length===4&&np2.steps.every(x=>!x.done&&!x.sched),"template applied (fresh steps)");
A.click(A.byText("#modal .seg button","Done"));
s=A.S();ok(s.goals.find(g=>g.id===np.id).claimed==="2026-12-06","status Done finishes the project");
console.log("5a. Not started projects on the Dashboard");
A.click(A.$("p-build"));A.$("goalName").value="Garden";A.click(A.$("addProjectBtn"));
{let gd=A.S().goals.find(g=>g.name==="Garden");A.click(A.$("st-todo"));A.change(A.$("pstart"),"2026-12-20");A.click(A.$("pclose"));A.click(A.$("p-dash"));
 const nsCard=[...A.d.querySelectorAll("#dashBody .card")].find(c=>c.querySelector("h2")&&c.querySelector("h2").textContent==="Not started");
 ok(nsCard&&/Garden/.test(nsCard.textContent)&&/Starts Sun, Dec 20/.test(nsCard.textContent),"Not started card lists Garden with its start date: "+(nsCard?nsCard.textContent:"missing"));
 ok(![...A.d.querySelectorAll("#dashBody .mot .mname")].some(b=>b.textContent==="Garden"),"not in In motion yet");
 A.click(A.byLabel("#dashBody button","Start Garden"));gd=A.S().goals.find(g=>g.id===gd.id);
 ok(gd.status==="active"&&gd.start==="2026-12-06","Start makes it Active and starts it today");
 ok([...A.d.querySelectorAll("#dashBody .mot .mname")].some(b=>b.textContent==="Garden")&&![...A.d.querySelectorAll("#dashBody h2")].some(h=>h.textContent==="Not started"),"moves to In motion; empty card hides");}
console.log("5b. Settings pop-up");
A.click(A.$("setBtn"));ok(!A.$("modal").hidden&&A.$("popTitle").textContent==="Settings","⚙ opens Settings");
ok(/Carrot 2\.0\.0(-beta\.\d+)?/.test(A.$("modal").textContent)&&A.$("modal").querySelector(".whatsnew li"),"About shows the version and What's new");
ok(/Account/.test(A.$("modal").textContent)&&/Coming later/.test(A.$("modal").textContent),"Account placeholder");
A.click(A.$("th-dark"));ok(A.d.documentElement.getAttribute("data-theme")==="dark","dark theme applied");
A.click(A.$("th-auto"));ok(!A.d.documentElement.hasAttribute("data-theme"),"back to device theme");
A.click(A.$("ac-6C5CE7"));ok(A.d.documentElement.style.getPropertyValue("--teal")==="#6C5CE7"&&A.w.localStorage.getItem("rewardgoals-accent")==="#6C5CE7","app colour applied and saved on the device");
A.click(A.$("ac-169C93"));ok(A.d.documentElement.style.getPropertyValue("--teal")===""&&A.w.localStorage.getItem("rewardgoals-accent")==="","default colour restores the original");
A.change(A.$("weekStartSel"),"0");ok(A.S().settings.weekStart===0,"week start set to Sunday (saved with the data)");
A.click(A.$("pclose"));ok(A.$("modal").hidden,"Settings closes");
A.click(A.$("p-plan"));A.click(A.$("pv-month"));
{const hs=[...A.d.querySelectorAll("#page-plan .cal .wh")].map(x=>x.title);ok(hs[0]==="Sunday"&&hs[6]==="Saturday","month header starts Sunday: "+hs.join(","));
 const c0=A.d.querySelector("#page-plan .cell").id.slice(5);ok(c0==="2026-11-29","first cell is Sunday Nov 29: "+c0);}
A.click(A.$("setBtn"));A.change(A.$("weekStartSel"),"3");A.click(A.$("pclose"));
{const c0=A.d.querySelector("#page-plan .cell").id.slice(5);ok(c0==="2026-11-25"&&A.d.querySelector("#page-plan .cal .wh").title==="Wednesday","any day works: Wednesday start, first cell Nov 25");
 ok(A.d.querySelectorAll("#page-plan .cell").length%7===0,"still whole weeks");}
/* Week view follows the week start too (today is Sun Dec 6 here) */
A.click(A.$("setBtn"));A.change(A.$("weekStartSel"),"0");A.click(A.$("pclose"));A.click(A.$("pv-week"));
{const dn=[...A.d.querySelectorAll("#page-plan .dname b")].map(b=>b.textContent);ok(dn.join()==="Today,Mon,Tue,Wed,Thu,Fri,Sat","Sunday start: week runs Sun–Sat: "+dn.join());
 ok(/Dec 6 – Dec 12/.test(A.$("page-plan").textContent),"week label Dec 6 – Dec 12");
 ok(/Start building/.test(A.$("page-plan").textContent),"top 3 saved under Monday Dec 7 still shows in this week");
 ok(A.$("rev-2026-12-06")&&A.$("rev-2026-12-06").closest(".day").querySelector(".dname b").textContent==="Sat","weekly review sits on the last day (Saturday)");
 A.click(A.byText("#page-plan .pager button","‹"));
 ok(/Finish shed plan/.test(A.$("page-plan").textContent)&&A.$("rev-2026-11-29").textContent==="Weekly review ✓","previous week keeps its top 3 and finished review");
 A.click(A.byText("#page-plan .pager button","This week"));
 A.$("top3in").value="Sunday thing";A.enter(A.$("top3in"));const wk=A.S().plan.week;
 ok(wk["2026-12-07"].length===2&&!wk["2026-12-06"],"adding goes into the existing list for that week (no duplicate list)");}
A.click(A.$("setBtn"));A.change(A.$("weekStartSel"),"1");A.click(A.$("pclose"));A.click(A.$("p-build"));
console.log("5c. Trophy button + latest win");
A.click(A.$("p-dash"));
{const n=+A.$("trophyCount").textContent;ok(n===2&&/2 trophies/.test(A.$("trophyBtn").getAttribute("aria-label")),"header 🏆 shows the trophy count: "+n);
 ok(A.$("latestWin")&&/Learn Spanish/.test(A.$("latestWin").textContent),"Dashboard shows the latest win: "+(A.$("latestWin")&&A.$("latestWin").textContent));
 A.click(A.$("latestWin"));ok(/Trophy shelf · 2/.test(A.$("popTitle").textContent)&&A.d.querySelectorAll("#modal .trophy").length===2,"latest win opens the trophy shelf with all trophies");
 A.click(A.byLabel("#modal button","Put back Pizza night"));ok(A.$("trophyCount").textContent==="1"&&A.d.querySelectorAll("#modal .trophy").length===1,"Put back updates the shelf and the count");
 A.click(A.$("pclose"));A.click(A.$("trophyBtn"));ok(!A.$("modal").hidden&&/Trophy shelf/.test(A.$("popTitle").textContent),"🏆 button opens the shelf from the header");
 A.click(A.$("pclose"));ok(A.$("modal").hidden,"closes");
 ok(!/Trophy shelf/.test(A.$("buildBody").textContent),"no duplicate trophy card in Build");
 A.click(A.byLabel("#dashBody button","Claim Pizza night"));ok(A.$("trophyCount").textContent==="2","claiming again counts it");}
// tier unlock + claim on the old goal (everything done)
A.click(A.$("open-g1"));
A.toggle(A.byLabel("#modal input","Learn scales"));
ok(A.S().goals.find(g=>g.id==="g1").steps.every(x=>x.done),"old goal steps done");
ok(!A.errors.length,"no script errors through all flows"+(A.errors.length?": "+A.errors.join(" | "):""));
A.sync();

/* ---------- 6. main app still opens beta's data and keeps beta fields ---------- */
console.log("6. Old v1 app (phones not updated yet) with the new data");
const M=load(MAIN,"https://x.github.io/Carrot/v1/");
ok(!M.errors.length,"main app loads beta data without errors"+(M.errors.length?": "+M.errors.join(" | "):""));
ok(M.d.querySelector("#page-next").textContent.includes("Renovate shed"),"main shows the project as a goal");
M.click(M.$("p-next"));const mcb=M.byLabel("#page-next input","Drink water");if(mcb)M.toggle(mcb); // forces a save in main
const ms=M.S();const mp=ms.goals.find(g=>g.id===P.id);
ok(mp.phases.length===2&&mp.phases[0].reward==="Pizza night"&&mp.kind==="project"&&mp.color==="#6C5CE7","phases/kind/colour survive a main-app save");
ok(mp.steps.find(x=>x.text==="Buy timber").sched==="2026-12-10"&&ms.away.length===1&&ms.plan.year["2026"].word==="Build","step days, away, plans survive");
M.sync();
const B2=load(BETA);ok(!B2.errors.length&&B2.d.querySelector("#dashBody"),"beta reopens after main saved");

/* ---------- 7. backup round-trip + import of old backup wrapper ---------- */
console.log("7. Backup import");
B2.click(B2.$("backupLink"));ok(/Before (beta|Carrot 2\.0)/.test(B2.$("backupArea").textContent),"copy from before the update offered in Backup");
B2.click(B2.$("importBtn"));B2.$("bkIn").value=JSON.stringify({app:"rewardgoals",exported:"2026-10-01",state:OLD});
B2.click(B2.byText("#backupArea button","Use pasted text"));B2.click(B2.$("bkReplace"));
const bs=B2.S();ok(bs.goals.length===2&&bs.goals[0].tiers[0].name==="New headphones"&&bs.plan&&Array.isArray(bs.away),"old tagged backup imports through merge()");
ok(!B2.errors.length,"no errors");

console.log("\n"+pass+" passed, "+fail+" failed");process.exit(fail?1:0);
