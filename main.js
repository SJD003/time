const $ = id=>document.getElementById(id);
const LS = {
  j:k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}},
  g:(k,d=null)=>localStorage.getItem(k)??d,
  s:(k,v)=>localStorage.setItem(k, typeof v==='object'?JSON.stringify(v):v)
};
const NAJAF = {lat:32.0273,lng:44.3393};
const KAABA = {lat:21.422507,lng:39.826209};
const P_AR = {Fajr:'الفجر',Dhuhr:'الظهر',Maghrib:'المغرب',Layl:'صلاة الليل'};

let db = LS.j('mizan_pro_v5') || {sins:[{n:"الغيبة",d:false,nt:""}],obeys:[{n:"الصلوات الخمس",d:false,nt:""}],lastUpdate:new Date().toLocaleDateString()};
let activeTab='sins', editIdx=null, prayerTimes=null;
let notifiedCache = LS.j('mizan_notified_today') || {};

class AstroPrayer{
  constructor(lat,lng,tz=3){ this.lat=lat; this.lng=lng; this.tz=tz; this.D2R=Math.PI/180; this.R2D=180/Math.PI; this.angles={Fajr:16,Maghrib:4,Sunrise:0.833} }
  fixA(a){a%=360;return a<0?a+360:a}
  fixH(h){h%=24;return h<0?h+24:h}
  julian(date){ let y=date.getFullYear(), m=date.getMonth()+1, d=date.getDate()+date.getHours()/24+date.getMinutes()/1440+date.getSeconds()/86400; if(m<=2){y--;m+=12} let A=Math.floor(y/100), B=2-A+Math.floor(A/4); return Math.floor(365.25*(y+4716))+Math.floor(30.6001*(m+1))+d+B-1524.5; }
  sunPos(jd){
    let D=jd-2451545.0;
    let g=this.fixA(357.529+0.98560028*D);
    let q=this.fixA(280.459+0.98564736*D);
    let L=this.fixA(q+1.915*Math.sin(g*this.D2R)+0.020*Math.sin(2*g*this.D2R));
    let e=23.439-0.00000036*D;
    // تم إصلاح الخطأ هنا - الحساب الصحيح لـ RA
    let sinL=Math.sin(L*this.D2R);
    let cosL=Math.cos(L*this.D2R);
    let y=Math.cos(e*this.D2R)*sinL;
    let x=cosL;
    let RA=this.fixA(Math.atan2(y,x)*this.R2D);
    let decl=Math.asin(Math.sin(e*this.D2R)*sinL)*this.R2D;
    let eqt=q/15-this.fixA(RA)/15;
    return {decl,eqt};
  }
  midDay(jd){ let s=this.sunPos(jd); return this.fixH(12+this.tz-this.lng/15-s.eqt); }
  sunAngleTime(angle,jd,isMorning){ let s=this.sunPos(jd); let noon=this.midDay(jd); let cosH=(Math.sin(-angle*this.D2R)-Math.sin(this.lat*this.D2R)*Math.sin(s.decl*this.D2R))/(Math.cos(this.lat*this.D2R)*Math.cos(s.decl*this.D2R)); if(cosH<-1||cosH>1) return null; let H=Math.acos(cosH)*this.R2D/15; return isMorning?noon-H:noon+H; }
  toHM(f){ if(f==null) return null; f=this.fixH(f); let h=Math.floor(f); let m=Math.round((f-h)*60); if(m>=60){h++;m-=60} if(h>=24)h-=24; if(h<0)h+=24; return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`; }
  toMins(t){ if(!t) return null; let [h,m]=t.split(':').map(Number); return h*60+m; }
  addMinsHM(t,mins){ let total=this.toMins(t); if(total==null) return null; total+=mins; total=(total%1440+1440)%1440; let h=Math.floor(total/60), m=total%60; return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`; }
  calc(date=new Date()){
    let jd=this.julian(date);
    let sunriseRaw=this.sunAngleTime(this.angles.Sunrise,jd,true);
    let sunsetRaw=this.sunAngleTime(this.angles.Sunrise,jd,false);
    let dhuhrRaw=this.midDay(jd);
    let maghribBaseRaw=this.sunAngleTime(this.angles.Maghrib,jd,false);
    let dayHours=(sunriseRaw!=null&&sunsetRaw!=null)?sunsetRaw-sunriseRaw:null;
    if(dayHours!=null&&dayHours<0) dayHours+=24;
    let fajrOffsetHours=dayHours!=null?(24-dayHours)/12:1;
    return {
      Fajr: this.toHM(sunriseRaw!=null? sunriseRaw - fajrOffsetHours : null), // قبل الشروق بساعة ليلية واحدة: طول الليل ÷ 12
      Dhuhr: this.toHM(dhuhrRaw!=null? dhuhrRaw + 10/60 : null), // +10 دقائق
      Maghrib: this.toHM(maghribBaseRaw!=null? maghribBaseRaw + 10/60 : null), // +10 دقائق
      Layl: this.toHM(sunriseRaw!=null? sunriseRaw - 220/60 : null), // <-- المطلوب: قبل الشروق بـ 220 دقيقة (3س و40د)
      Sunrise: this.toHM(sunriseRaw)
    };
  }
}

class QiblaEngine{
  constructor(){this.D2R=Math.PI/180;this.R2D=180/Math.PI}
  bearing(lat,lng){ let φ1=lat*this.D2R, λ1=lng*this.D2R, φ2=KAABA.lat*this.D2R, λ2=KAABA.lng*this.D2R; let Δλ=λ2-λ1; let y=Math.sin(Δλ)*Math.cos(φ2); let x=Math.cos(φ1)*Math.sin(φ2)-Math.sin(φ1)*Math.cos(φ2)*Math.cos(Δλ); return (Math.atan2(y,x)*this.R2D+360)%360; }
  distance(lat,lng){ let φ1=lat*this.D2R, φ2=KAABA.lat*this.D2R; let Δφ=(KAABA.lat-lat)*this.D2R, Δλ=(KAABA.lng-lng)*this.D2R; let a=Math.sin(Δφ/2)**2+Math.cos(φ1)*Math.cos(φ2)*Math.sin(Δλ/2)**2; return 6371*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a)); }
  directionText(b){ if(b>=337.5||b<22.5)return 'شمال'; if(b<67.5)return 'شمال شرقي'; if(b<112.5)return 'شرق'; if(b<157.5)return 'جنوب شرقي'; if(b<202.5)return 'جنوب'; if(b<247.5)return 'جنوب غربي'; if(b<292.5)return 'غرب'; return 'شمال غربي'; }
}
const qiblaEngine=new QiblaEngine();
let qiblaState={bearing:null,distance:null,heading:null,headingFiltered:null,active:false,listener:null};
function circularLerp(prev,next,alpha){ if(prev==null) return next; let diff=((next-prev+540)%360)-180; return (prev+diff*alpha+360)%360; }
const qiblaFilter={alpha:0.15};
function updateCompassVisual(){
  if(qiblaState.bearing==null||qiblaState.heading==null) return;
  let rose=$('compassRose'), arrow=$('qiblaArrow'); if(!rose||!arrow) return;
  qiblaState.headingFiltered=circularLerp(qiblaState.headingFiltered,qiblaState.heading,qiblaFilter.alpha);
  let h=qiblaState.headingFiltered;
  rose.style.transform=`rotate(${-h}deg)`;
  let relative=(qiblaState.bearing-h+360)%360;
  arrow.style.transform=`translate(-50%, -100%) rotate(${relative}deg)`;
  let diffEl=$('qiblaDiff'), hint=$('qiblaHint');
  if(diffEl){ let diff=((relative+540)%360)-180; if(Math.abs(diff)<3){ diffEl.textContent='✅ أنت باتجاه القبلة تماماً'; diffEl.style.color='#2ecc71'; if(hint) hint.textContent='ثبت على هذا الاتجاه'; } else if(diff>0){ diffEl.textContent=`➡️ ${Math.abs(diff).toFixed(0)}° يميناً`; diffEl.style.color='#d6c7a1'; if(hint) hint.textContent='استدر يميناً قليلاً'; } else { diffEl.textContent=`⬅️ ${Math.abs(diff).toFixed(0)}° يساراً`; diffEl.style.color='#d6c7a1'; if(hint) hint.textContent='استدر يساراً قليلاً'; } }
}

// === نظام الإشعارات المطور ===
function canNotify(){return 'Notification' in window}
function notifyOn(){return LS.g('mizan_notify_enabled')==='true'}

// جديد: إرسال الأوقات للـ Service Worker ليعمل في الخلفية
function syncToSW(){
  if(!prayerTimes) return;
  if(!('serviceWorker' in navigator)) return;
  const prefs={};
  Object.keys(P_AR).forEach(k=> prefs[k] = LS.g('notify-'+k)!=='false');
  navigator.serviceWorker.ready.then(reg=>{
    if(reg.active){
      reg.active.postMessage({type:'UPDATE_PRAYER_TIMES', timings:prayerTimes, prefs, date:new Date().toDateString()});
    }
  }).catch(()=>{});
}

async function doRequestNotify(){
  if(!canNotify()){alert('المتصفح لا يدعم الإشعارات');return}
  try{ let perm=await Notification.requestPermission(); if(perm==='granted'){ LS.s('mizan_notify_enabled','true'); alert('✅ تم تفعيل الإشعارات - ستعمل حتى لو أغلقت التطبيق'); render(); updNotifyUI(); syncToSW(); setTimeout(()=>testNotification(),800); } else alert('❌ تم رفض الإشعارات'); }catch(e){alert(e.message)}
}
async function testNotification(){
  if(!canNotify()) return; let perm=Notification.permission; if(perm!=='granted'){ perm=await Notification.requestPermission(); if(perm!=='granted') return; }
  try{ let reg=await navigator.serviceWorker.ready; await reg.showNotification('🕌 ميزان المحاسبة',{body:'الإشعارات تعمل بنجاح حتى في الخلفية ✅',icon:'./icons/icon-192.png',badge:'./icons/icon-192.png',vibrate:[200,100,200],tag:'test'});}catch(e){alert(e.message)}
}
async function doSendNotify(en){
  if(!canNotify()||Notification.permission!=='granted'||!notifyOn()||LS.g('notify-'+en)==='false') return;
  try{ let reg=await navigator.serviceWorker.ready; await reg.showNotification('حان وقت صلاة '+P_AR[en],{body: en==='Layl'?'قم الليل ولو بركعة - قبل الشروق بـ 220 دقيقة':'حان الآن موعد الأذان',icon:'./icons/icon-192.png',badge:'./icons/icon-192.png',vibrate:[300,100,300],tag:'prayer-'+en, requireInteraction:true}); }catch{}
}
function checkNotify(curMins){
  if(!prayerTimes||!notifyOn()||Notification.permission!=='granted')return;
  let today=new Date().toDateString();
  if(LS.g('mizan_notify_date')!==today){notifiedCache={};LS.s('mizan_notify_date',today);LS.s('mizan_notified_today',{});}
  for(let [en,t] of Object.entries(prayerTimes)){
    if(!t||en==='Sunrise'||en.startsWith('_'))continue; // الآن نسمح لـ Layl
    if(en==='Asr'||en==='Isha') continue; // حماية: تجاهل أي بيانات قديمة للعصر/العشاء
    let [h,m]=t.split(':').map(Number); if(isNaN(h))continue;
    let target=h*60+m;
    // نافذة دقيقة واحدة بدل مطابقة ثانية واحدة
    if(Math.abs(curMins - target) <= 1){
      let k=today+'_'+en;
      if(!notifiedCache[k]){doSendNotify(en);notifiedCache[k]=1;LS.s('mizan_notified_today',notifiedCache);}
    }
  }
}
function to12(t){if(!t||!t.includes(':'))return '--:--';let [h,m]=t.split(':').map(Number);let suf=h>=12?'م':'ص';h=h%12||12;return `${h}:${String(m).padStart(2,'0')} ${suf}`}
function applyTimes(times){
  if(!times) return;
  // تنظيف أي بيانات قديمة مخزنة للعصر/العشاء قبل التطبيق
  delete times.Asr; delete times.Isha;
  prayerTimes=times;
  const map={fajr:'Fajr',dhuhr:'Dhuhr',maghrib:'Maghrib',layl:'Layl'};
  Object.entries(map).forEach(([k,en])=>{ let el=$(`t-${k}`); if(el&&times[en]) el.innerText=to12(times[en]) });
  if(window.prayerInt) clearInterval(window.prayerInt);
  window.prayerInt=setInterval(tick,1000); tick();
  syncToSW(); // إرسال للخلفية
}
function fetchTimes(lat,lng,isPrecise=false){
  let astro=new AstroPrayer(lat,lng,3);
  let calc=astro.calc(new Date());
  LS.s('mizan_cached_timings',{timings:calc,lat,lng,isPrecise,date:new Date().toLocaleDateString(),ts:Date.now(),src:'astro-v21-220'});
  applyTimes(calc);
  let ls=$('locStatus'); if(ls) ls.innerText=isPrecise?`موقعك المحفوظ (${lat.toFixed(3)}, ${lng.toFixed(3)})`:'(دقيق بدون نت)';
  if(navigator.onLine){
    let ts=Math.floor(Date.now()/1000);
    fetch(`https://api.aladhan.com/v1/timings/${ts}?latitude=${lat}&longitude=${lng}&method=0`,{signal:AbortSignal.timeout(4000)}).then(r=>r.json()).then(d=>{
      if(!d?.data?.timings) return;
      let raw=d.data.timings;
      let sunriseMins=astro.toMins(raw.Sunrise);
      let sunsetMins=astro.toMins(raw.Sunset);
      let dayMins=(sunriseMins!=null&&sunsetMins!=null)?sunsetMins-sunriseMins:null;
      if(dayMins!=null&&dayMins<0) dayMins+=1440;
      let fajrOffsetMins=dayMins!=null?Math.round((1440-dayMins)/12):60;
      let final={
        Fajr:astro.addMinsHM(raw.Sunrise,-fajrOffsetMins),
        Dhuhr:astro.addMinsHM(raw.Dhuhr,10),
        Maghrib:astro.addMinsHM(raw.Maghrib,10),
        Layl:astro.addMinsHM(raw.Sunrise,-220), // قبل الشروق بـ 220 دقيقة
        Sunrise:raw.Sunrise
      };
      LS.s('mizan_cached_timings',{timings:final,lat,lng,isPrecise,date:new Date().toLocaleDateString(),ts:Date.now(),src:'api-v21-220'});
      applyTimes(final);
    }).catch(()=>{});
  }
}
function initPrayer(){
  try{ let hijri=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-civil',{day:'numeric',month:'long',year:'numeric'}).format(Date.now()); $('hijriDateDisplay').innerText=hijri }catch{ $('hijriDateDisplay').innerText=new Date().toLocaleDateString('ar-IQ') }
  updOffline();
  let loc=LS.j('mizan_last_loc');
  let cache=LS.j('mizan_cached_timings');
  if(cache?.timings &&!cache.timings.Layl){ localStorage.removeItem('mizan_cached_timings'); cache=null; }
  if(!navigator.onLine && cache?.timings){ applyTimes(cache.timings); return; }
  if(loc&&typeof loc.lat==='number'){ fetchTimes(loc.lat,loc.lng,true); } else { fetchTimes(NAJAF.lat,NAJAF.lng,false); }
  updNotifyUI();
}
function updOffline(){let el=$('offlineIndicator');if(!el)return;if(!navigator.onLine){el.style.display='block'}else el.style.display='none'}
function updNotifyUI(){let el=$('notifyStatus');if(!el)return;el.textContent=Notification.permission==='granted'&&notifyOn()?'✅ مفعلة (خلفية)':'🔕 غير مفعلة';el.style.color=Notification.permission==='granted'&&notifyOn()?'#2ecc71':'#aaa'}
function doRequestLocation(){
  if(!window.isSecureContext){alert('الموقع يحتاج https'); fetchTimes(NAJAF.lat,NAJAF.lng,false); return}
  if(!navigator.geolocation){$('locStatus').textContent='لا يدعم الموقع'; return}
  $('nextPrayerCounter').textContent='جاري تحديد موقعك...';
  navigator.geolocation.getCurrentPosition(pos=>{ let {latitude:lat,longitude:lng}=pos.coords; LS.s('mizan_last_loc',{lat,lng}); $('locStatus').textContent='تم ✓'; fetchTimes(lat,lng,true); updateQiblaUI(); },()=>{ fetchTimes(NAJAF.lat,NAJAF.lng,false) }, {enableHighAccuracy:true,timeout:12000});
}
function tick(){
  if(!prayerTimes)return; let now=new Date(),cur=now.getHours()*60+now.getMinutes();
  let toM=t=>{if(!t||!t.includes(':'))return NaN;let [h,m]=t.split(':').map(Number);return h*60+m};
  // أضفنا صلاة الليل للعد التنازلي
  let order=[['Layl','الليل'],['Fajr','الصبح'],['Dhuhr','الظهر'],['Maghrib','المغرب']].map(([en,ar])=>({en,ar,m:toM(prayerTimes[en])})).filter(x=>!isNaN(x.m)).sort((a,b)=>a.m-b.m);
  if(!order.length)return; let next=order.find(o=>cur<o.m)||{...order[0],m:order[0].m+1440}; let diff=next.m-cur;if(diff<0)diff+=1440; $('nextPrayerCounter').textContent=`باقي على ${next.ar}: ${Math.floor(diff/60)}س ${diff%60}د`; checkNotify(cur);
}
function togglePrayerMenu(){let m=$('prayerMenu');if(!m)return;m.style.display=m.style.display==='block'?'none':'block'}
function getPosForQibla(){return LS.j('mizan_last_loc')||NAJAF}
function updateQiblaUI(){ let pos=getPosForQibla(); let b=qiblaEngine.bearing(pos.lat,pos.lng); let d=qiblaEngine.distance(pos.lat,pos.lng); qiblaState.bearing=b; qiblaState.distance=d; let bEl=$('qiblaBearing'),dEl=$('qiblaDistance'),dirEl=$('qiblaDir'); if(bEl) bEl.textContent=`${b.toFixed(1)}°`; if(dEl) dEl.textContent=`${d.toFixed(0)} كم`; if(dirEl) dirEl.textContent=qiblaEngine.directionText(b); }
function startQiblaCompass(){
  let btn=$('qiblaCompassBtn'); if(qiblaState.active){stopQiblaCompass();return}
  const initCompass=()=>{ qiblaState.active=true; qiblaState.headingFiltered=null; if(btn) btn.textContent='⏹ إيقاف البوصلة'; const handler=(e)=>{ let heading=null; if(e.webkitCompassHeading!==undefined) heading=e.webkitCompassHeading; else if(e.alpha!==null){ heading=360-e.alpha; let orient=window.screen?.orientation?.angle||window.orientation||0; heading=(heading+orient)%360; } if(heading==null||isNaN(heading)) return; qiblaState.heading=heading; updateCompassVisual(); }; qiblaState.listener=handler; window.addEventListener('deviceorientation',handler,true); window.addEventListener('deviceorientationabsolute',handler,true); };
  if(typeof DeviceOrientationEvent!=='undefined'&&typeof DeviceOrientationEvent.requestPermission==='function'){ DeviceOrientationEvent.requestPermission().then(s=>{ if(s==='granted') initCompass(); else alert('يجب السماح للبوصلة') }).catch(()=>alert('جهازك لا يدعم البوصلة')); } else initCompass();
}
function stopQiblaCompass(){ try{ qiblaState.active=false; if(qiblaState.listener){ window.removeEventListener('deviceorientation',qiblaState.listener,true); window.removeEventListener('deviceorientationabsolute',qiblaState.listener,true); qiblaState.listener=null; } let btn=$('qiblaCompassBtn'); if(btn) btn.textContent='🧭 تفعيل البوصلة'; }catch{} }
function checkDay(){let today=new Date().toLocaleDateString();let opts={weekday:'long',year:'numeric',month:'numeric',day:'numeric'};let dt=$('dateText');if(dt)dt.textContent=new Date().toLocaleDateString('ar-EG',opts);if(db.lastUpdate!==today){db.sins.forEach(i=>i.d=false);db.obeys.forEach(i=>i.d=false);db.lastUpdate=today;sync()}}
function setTab(t){ try{ if(activeTab==='qibla'&&t!=='qibla') stopQiblaCompass(); }catch{} activeTab=t; document.querySelectorAll('.tab').forEach(b=>b.classList.remove('active')); let tabEl=$(`tab-${t}`); if(tabEl) tabEl.classList.add('active'); let fab=$('fab'); if(fab) fab.style.display=(t==='cfg'||t==='qibla')?'none':'flex'; render(); }
function render(){
  let list=$('list');if(!list)return;list.innerHTML='';
  if(activeTab==='cfg'){
    list.innerHTML=`<div class="item-card col"><b>🔔 إشعارات الصلاة (خلفية)</b><div class="row"><button onclick="doRequestNotify()" class="btn-save">تفعيل الإشعارات الخلفية</button><span class="notify-status" id="notifyStatus2"></span></div><div class="stack">${Object.entries(P_AR).map(([en,ar])=>`<label class="check-row"><span>${ar}</span><input type="checkbox" ${LS.g(`notify-${en}`)!=='false'?'checked':''} onchange="localStorage.setItem('notify-${en}',this.checked); syncToSW();"></label>`).join('')}</div><button onclick="testNotification()" class="btn-save" style="margin-top:10px;width:100%">🧪 تجربة إشعار الآن</button></div><div class="item-card col"><b>📴 بدون إنترنت</b><small class="dim">يعمل بدون نت - صلاة الليل قبل الشروق 220د</small><div class="row"><button class="btn-cancel" onclick="localStorage.removeItem('mizan_last_loc');localStorage.removeItem('mizan_cached_timings');alert('تم الرجوع للنجف');location.reload()">🔄 العودة للنجف</button></div></div><div class="item-card" onclick="exportData()"><b>📥 تصدير نسخة</b></div><div class="item-card" onclick="fullReset()" style="color:var(--sin)"><b>🔄 تهيئة شاملة</b></div><p class="ver">ميزان V21 - 220 دقيقة قبل الشروق - إشعارات خلفية</p>`;
    setTimeout(()=>{updNotifyUI();updOffline();},100);return;
  }
  if(activeTab==='qibla'){
    let pos=getPosForQibla();let bearing=qiblaEngine.bearing(pos.lat,pos.lng);let dist=qiblaEngine.distance(pos.lat,pos.lng);
    list.innerHTML=`
      <div class="item-card col">
        <div class="qibla-wrap">
          <div class="compass-box">
            <div id="compassRose" class="compass-rose">
              <div class="compass-marks">${Array.from({length:36}).map((_,i)=>`<span style="--r:${i*10}deg"></span>`).join('')}</div>
            </div>
            <div id="qiblaArrow" class="qibla-arrow"></div>
            <div class="compass-center"></div>
          </div>
          <div id="qiblaDiff" class="qibla-hint">اضغط تفعيل البوصلة</div>
          <div id="qiblaHint" class="qibla-sub-hint">ثبت الهاتف أفقياً بعيداً عن المغناطيس</div>
          <div class="qibla-info">
            <div class="qibla-stat"><span>اتجاه القبلة</span><b id="qiblaBearing">${bearing.toFixed(1)}°</b></div>
            <div class="qibla-stat"><span>الاتجاه</span><b id="qiblaDir">${qiblaEngine.directionText(bearing)}</b></div>
            <div class="qibla-stat"><span>المسافة للكعبة</span><b id="qiblaDistance">${dist.toFixed(0)} كم</b></div>
          </div>
          <button id="qiblaCompassBtn" class="qibla-btn" onclick="startQiblaCompass()">🧭 تفعيل البوصلة الدقيقة</button>
        </div>
      </div>`;
    setTimeout(()=>{updateQiblaUI()},100);return;
  }
  db[activeTab].forEach((it,i)=>{ let card=document.createElement('div');card.className=`item-card ${it.d?'done':''}`; let cls=it.d?(activeTab==='sins'?'active-s':'active-o'):'',mark=it.d?(activeTab==='sins'?'✕':'✓'):''; card.innerHTML=`<div class="item-info"><b>${it.n}</b><span>${it.nt||'لا ملاحظات'}</span></div><div class="btns"><button class="btn" onclick="openEdit(${i})">📝</button><button class="btn btn-check ${cls}" onclick="toggleItem(${i})">${mark}</button></div>`; list.appendChild(card); });updProgress();
}
const toggleItem=i=>{db[activeTab][i].d=!db[activeTab][i].d;sync();render()};
function updProgress(){let s=db.sins.filter(x=>x.d).length,o=db.obeys.filter(x=>x.d).length,p=Math.min(100,Math.max(5,50+o*8-s*10));let b=$('pBar');if(b){b.style.width=p+'%';b.style.background=p<45?'var(--sin)':p>55?'var(--ok)':'var(--p)'}}
function openAdd(){editIdx=null;$('mTitle').innerText='إضافة';$('mName').value='';$('mNote').value='';$('deleteBtn').style.display='none';$('overlay').style.display='flex';$('overlay').classList.add('show')}
function openEdit(i){editIdx=i;let it=db[activeTab][i];$('mTitle').innerText='تعديل';$('mName').value=it.n;$('mNote').value=it.nt;$('deleteBtn').style.display='block';$('overlay').style.display='flex';$('overlay').classList.add('show')}
function saveData(){let n=$('mName').value.trim(),nt=$('mNote').value.trim();if(!n)return;if(editIdx!==null){db[activeTab][editIdx].n=n;db[activeTab][editIdx].nt=nt}else db[activeTab].push({n,d:false,nt});sync();closeModal();render()}
function deleteCurrent(){if(confirm('حذف؟')){db[activeTab].splice(editIdx,1);sync();closeModal();render()}}
const closeModal=()=>{let o=$('overlay');if(o){o.style.display='none';o.classList.remove('show')}}
const sync=()=>LS.s('mizan_pro_v5',db);
const exportData=()=>{ try{ let now=new Date(); let dateStr=now.toLocaleDateString('ar-EG',{weekday:'long',year:'numeric',month:'long',day:'numeric'}); let txt=`ميزان المحاسبة\n${dateStr}\n\n`; txt+=`--- الذنوب ---\n`; db.sins.forEach((it,i)=>{ txt+=`${i+1}. [${it.d?'✓':' '}] ${it.n}${it.nt?' - '+it.nt:''}\n`; }); txt+=`\n--- الطاعات ---\n`; db.obeys.forEach((it,i)=>{ txt+=`${i+1}. [${it.d?'✓':' '}] ${it.n}${it.nt?' - '+it.nt:''}\n`; }); let blob=new Blob(["\uFEFF"+txt],{type:'text/plain;charset=utf-8'}); let url=URL.createObjectURL(blob); let a=document.createElement('a'); a.href=url; a.download='mizan.txt'; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){alert(e.message);} };
async function fullReset(){ if(!confirm('تهيئة كاملة؟ سيمسح كل شيء')) return; localStorage.clear(); location.reload(); }
window.addEventListener('online',()=>{updOffline();initPrayer()}); window.addEventListener('offline',updOffline);
window.onload=()=>{checkDay();render();initPrayer()};
