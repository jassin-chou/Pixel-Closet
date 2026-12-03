import './style.css';
import { CATS as CAT_LIST, MATERIALS } from '../shared/catalog.js';
import { hasFirebase, userSpace, watchAuth, login, logout, idToken } from './cloud.js';

const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const CATS=CAT_LIST;
const CK=new Set(CATS.map(c=>c[0]));
const ALIAS={hoodie:'sweater'};
const catOf=it=>ALIAS[it.cat]||it.cat;
const catName=k=>(CATS.find(c=>c[0]===(ALIAS[k]||k))||[0,'其他'])[1];
const ORDER=CATS.map(c=>c[0]);
const byOrder=(a,b)=>ORDER.indexOf(catOf(a))-ORDER.indexOf(catOf(b));
const catOpts=sel=>CATS.map(c=>`<option value="${c[0]}"${c[0]===(ALIAS[sel]||sel)?' selected':''}>${c[1]}</option>`).join('');
const svgSrc=s=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(s);
const artSrc=it=>it.src||it.pix||it.toon||(it.svg?svgSrc(it.svg):'');

/* ---------- starter materials (the owner's pixel sprites) ---------- */
const MAT=MATERIALS;
const DEMO=new Map(MAT.map(([id,name,cat],i)=>[id,{id,name,cat,src:`/sprites/${id}.png`,created:100-i}]));
const DEMO_M={};
[[0,['a10','a05','a16','a26','a25','a23'],'今天去看展'],[1,['a20','a13','a27','a25','a30'],'學院風的一天'],[2,['a10','a11','a14','a25','a22'],''],[3,['a02','a28','a15','a26','a25','a29','a24'],''],[5,['a18','a26','a25','a23','a31'],'下雨天'],[7,['a12','a17','a25'],''],[9,['a08','a05','a14','a25'],'']].forEach(([o,ids,note])=>{const d=new Date();d.setDate(d.getDate()-o);const s=ymd(d);(DEMO_M[s.slice(0,7)]??={days:{}}).days[s.slice(8)]={ids,note};});

/* ---------- state ---------- */
let items=new Map(),months={},mode='local',loaded=false,ai=false,user=null,unsubs=[];
let itemsCol,photosCol,monthsCol,lp={},warnedLS=false;
const photoCache={},dirty=new Set(),tmr={},chains={};
let view=location.hash==='#calendar'?'calendar':'closet',filter='all',pickF='all';
const now=new Date();let calY=now.getFullYear(),calM=now.getMonth(),sel=ymd(now);
let A=null,D=null;
const isDemo=()=>loaded&&items.size===0;
const SRC=()=>isDemo()?DEMO:items;
const MON=()=>isDemo()?DEMO_M:months;
let tt;function toast(m){const el=$('#toast');el.textContent=m;el.hidden=false;clearTimeout(tt);tt=setTimeout(()=>{el.hidden=true;},2800);}

/* ---------- storage ---------- */
const LS='pixel-closet-v1',LSP='pixel-closet-photos-v1';
function loadLocal(){mode='local';try{const j=JSON.parse(localStorage.getItem(LS)||'null');if(j){items=new Map((j.items||[]).map(i=>[i.id,i]));months=j.months||{};}lp=JSON.parse(localStorage.getItem(LSP)||'{}')||{};}catch(e){}loaded=true;render();}
function saveLocal(){try{localStorage.setItem(LS,JSON.stringify({items:[...items.values()],months}));}catch(e){if(!warnedLS){warnedLS=true;toast('瀏覽器空間不足，部分資料可能沒存到');}}}
function enqueue(key,fn){return chains[key]=(chains[key]||Promise.resolve()).then(fn).then(()=>true,e=>{toast(e&&e.code==='quota_exceeded'?'衣櫥空間滿了，刪掉一些衣服再試':'儲存失敗，請稍後再試');return false;});}
const plain=o=>JSON.parse(JSON.stringify(o));
function putItem(it,quiet){items.set(it.id,it);if(mode==='db')enqueue('i'+it.id,()=>itemsCol.doc(it.id).set(plain(it)));else saveLocal();if(!quiet)render();}
function putPhoto(id,d){photoCache[id]=d;if(mode==='db')enqueue('p'+id,()=>photosCol.doc(id).set({d}));else{lp[id]=d;try{localStorage.setItem(LSP,JSON.stringify(lp));}catch(e){}}}
async function getPhoto(id){if(photoCache[id])return photoCache[id];if(mode==='db'){try{const s=await photosCol.doc(id).get();return s.exists?(photoCache[id]=s.data().d):null;}catch(e){return null;}}return lp[id]||null;}
function delItem(id){items.delete(id);delete photoCache[id];if(mode==='db'){enqueue('i'+id,()=>itemsCol.doc(id).delete());enqueue('p'+id,()=>photosCol.doc(id).delete());}else{delete lp[id];try{localStorage.setItem(LSP,JSON.stringify(lp));}catch(e){}saveLocal();}render();}
function savedT(t){const el=$('#savedT');if(el)el.textContent=t;}
function markMonth(mk){dirty.add(mk);clearTimeout(tmr[mk]);savedT('儲存中…');tmr[mk]=setTimeout(()=>{tmr[mk]=0;flushMonth(mk);},600);}
function flushMonth(mk){const mo=months[mk];const empty=!mo||!Object.keys(mo.days||{}).length;
 if(mode==='db'){enqueue('m'+mk,()=>empty?monthsCol.doc(mk).delete():monthsCol.doc(mk).set(plain(mo))).then(ok=>{if(!tmr[mk]){dirty.delete(mk);savedT(ok?'已儲存':'');}});}
 else{if(empty)delete months[mk];saveLocal();dirty.delete(mk);savedT('已儲存');}}
function startDb(uid){
 const base=userSpace(uid);
 setDoc=base;base.get().then(d=>{const v=d.exists&&d.data().settings;if(v&&typeof v==='object'){S=Object.assign({},DEF_S,{fs:v.fs,acc:v.acc,ink:v.ink});applyS();try{localStorage.setItem('px-settings',JSON.stringify(S));}catch(e){}paintS();}}).catch(()=>{});
 itemsCol=base.collection('items');photosCol=base.collection('photos');monthsCol=base.collection('months');mode='db';
 const tm=setTimeout(()=>{if(!loaded)$('#grid').innerHTML='<p class="empty">衣櫥資料還在連線中，網路恢復後會自動出現。</p>';},10000);
 unsubs.push(itemsCol.onSnapshot(s=>{if(!s.metadata.fromCache)clearTimeout(tm);items=new Map(s.docs.map(d=>[d.id,Object.assign({},d.data(),{id:d.id})]));loaded=true;render();},
  ()=>{clearTimeout(tm);toast('讀取衣櫥資料失敗');if(!loaded){loaded=true;render();}}));
 unsubs.push(monthsCol.onSnapshot(s=>{const nx={};s.docs.forEach(d=>{nx[d.id]=plain(d.data()||{days:{}});});for(const k of dirty)if(months[k])nx[k]=months[k];months=nx;
  if(view==='calendar')renderCal(document.activeElement&&document.activeElement.id==='note');else renderCloset();},()=>{}));
}
function stopDb(){unsubs.forEach(u=>{try{u();}catch(e){}});unsubs=[];items=new Map();months={};loaded=false;setDoc=null;mode='local';for(const k in photoCache)delete photoCache[k];dirty.clear();}
function importMaterials(){
 if(!loaded)return;const t=Date.now();
 MAT.forEach(([id,name,cat],i)=>{if(!items.has('m'+id))putItem({id:'m'+id,name,cat,src:`/sprites/${id}.png`,created:t-i},true);});
 render();toast(`已把 ${MAT.length} 件素材收進衣櫥`);
}

/* ---------- photo → pixel sprite ---------- */
const dimW=i=>i.naturalWidth||i.width,dimH=i=>i.naturalHeight||i.height;
function cv(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function loadImg(src){return new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=src;});}
function photoData(img){let m=640,q=.8,u;do{const s=Math.min(1,m/Math.max(dimW(img),dimH(img))),c=cv(Math.round(dimW(img)*s),Math.round(dimH(img)*s));c.getContext('2d').drawImage(img,0,0,c.width,c.height);u=c.toDataURL('image/jpeg',q);m=Math.round(m*.8);q=Math.max(.5,q-.08);}while(u.length>230000&&m>200);return u;}
function aiBlob(img,max=1024){const s=Math.min(1,max/Math.max(dimW(img),dimH(img))),c=cv(Math.round(dimW(img)*s),Math.round(dimH(img)*s));c.getContext('2d').drawImage(img,0,0,c.width,c.height);return new Promise(r=>c.toBlob(b=>r(b),'image/jpeg',.85));}
const cl=v=>v<0?0:v>255?255:v;
function pixelize(img,o){
 const iw=dimW(img),ih=dimH(img);let sx=0,sy=0,sw=iw,sh=ih;
 if(o.crop){const [a,b,c2,d]=o.crop,m=.04;sx=Math.max(0,(a-m)*iw);sy=Math.max(0,(b-m)*ih);sw=Math.min(iw,(c2+m)*iw)-sx;sh=Math.min(ih,(d+m)*ih)-sy;if(sw<20||sh<20){sx=0;sy=0;sw=iw;sh=ih;}}
 let w0=sw,h0=sh,s0=Math.min(1,1024/Math.max(w0,h0));let c=cv(Math.round(w0*s0),Math.round(h0*s0));c.getContext('2d').drawImage(img,sx,sy,sw,sh,0,0,c.width,c.height);
 const g=o.grid,W=Math.max(4,Math.round(c.width*g/Math.max(c.width,c.height))),H=Math.max(4,Math.round(c.height*g/Math.max(c.width,c.height)));
 while(c.width/2>W*1.2){const n=cv(Math.round(c.width/2),Math.round(c.height/2)),nx=n.getContext('2d');nx.imageSmoothingQuality='high';nx.drawImage(c,0,0,n.width,n.height);c=n;}
 const f=cv(W,H),fx=f.getContext('2d',{willReadFrequently:true});fx.imageSmoothingQuality='high';fx.drawImage(c,0,0,W,H);
 const id=fx.getImageData(0,0,W,H),p=id.data,n=W*H,R=new Float32Array(n),G=new Float32Array(n),B=new Float32Array(n);
 for(let i=0;i<n;i++){R[i]=p[i*4];G[i]=p[i*4+1];B[i]=p[i*4+2];}
 const keep=new Uint8Array(n).fill(1);
 if(o.tol>0){const br=[],bg=[],bb=[];for(let x=0;x<W;x++)for(const y of [0,H-1]){const i=y*W+x;br.push(R[i]);bg.push(G[i]);bb.push(B[i]);}for(let y=0;y<H;y++)for(const x of [0,W-1]){const i=y*W+x;br.push(R[i]);bg.push(G[i]);bb.push(B[i]);}
  const med=a=>a.sort((u,v)=>u-v)[a.length>>1],mr=med(br),mg=med(bg),mb=med(bb),T=o.tol*2.4;
  const isBg=i=>Math.hypot(R[i]-mr,G[i]-mg,B[i]-mb)<T,q=[],seen=new Uint8Array(n);
  const push=i=>{if(!seen[i]&&isBg(i)){seen[i]=1;q.push(i);}};
  for(let x=0;x<W;x++){push(x);push((H-1)*W+x);}for(let y=0;y<H;y++){push(y*W);push(y*W+W-1);}
  while(q.length){const i=q.pop();keep[i]=0;const x=i%W,y=(i/W)|0;if(x>0)push(i-1);if(x<W-1)push(i+1);if(y>0)push(i-W);if(y<H-1)push(i+W);}
  let k=0;for(let i=0;i<n;i++)k+=keep[i];if(k<n*.05)keep.fill(1);
  const lab=new Int32Array(n).fill(-1);for(let i=0;i<n;i++){if(!keep[i]||lab[i]>=0)continue;const st=[i],comp=[];lab[i]=i;while(st.length){const j=st.pop();comp.push(j);const x=j%W,y=(j/W)|0;for(const t of [x>0?j-1:-1,x<W-1?j+1:-1,y>0?j-W:-1,y<H-1?j+W:-1])if(t>=0&&keep[t]&&lab[t]<0){lab[t]=i;st.push(t);}}if(comp.length<Math.max(6,n*.004))comp.forEach(j=>{keep[j]=0;});}}
 const L=new Float32Array(n);for(let i=0;i<n;i++){const m=(R[i]+G[i]+B[i])/3;R[i]=cl(m+(R[i]-m)*1.2);G[i]=cl(m+(G[i]-m)*1.2);B[i]=cl(m+(B[i]-m)*1.2);R[i]=cl((R[i]-128)*1.08+128);G[i]=cl((G[i]-128)*1.08+128);B[i]=cl((B[i]-128)*1.08+128);L[i]=.299*R[i]+.587*G[i]+.114*B[i];}
 const K=o.colors,idx=[];for(let i=0;i<n;i++)if(keep[i])idx.push(i);
 const samp=idx.slice().sort((a,b)=>L[a]-L[b]),cs=[];for(let k=0;k<K;k++){const j=samp[Math.min(samp.length-1,Math.floor((k+.5)/K*samp.length))];cs.push(j===undefined?[128,128,128]:[R[j],G[j],B[j]]);}
 const near=i=>{let bi=0,bd=1e9;for(let k=0;k<K;k++){const c2=cs[k],a=R[i]-c2[0],b=G[i]-c2[1],d=B[i]-c2[2],dd=a*a+b*b+d*d;if(dd<bd){bd=dd;bi=k;}}return bi;};
 for(let it=0;it<8;it++){const s=cs.map(()=>[0,0,0,0]);for(const i of idx){const k=near(i);s[k][0]+=R[i];s[k][1]+=G[i];s[k][2]+=B[i];s[k][3]++;}s.forEach((v,k)=>{if(v[3])cs[k]=[v[0]/v[3],v[1]/v[3],v[2]/v[3]];});}
 const lb=new Int16Array(n).fill(-1);for(const i of idx)lb[i]=near(i);
 const cL=cs.map(c2=>.299*c2[0]+.587*c2[1]+.114*c2[2]);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=y*W+x;if(!keep[i]){p[i*4+3]=0;continue;}const c2=cs[lb[i]];let f2=1;
  const out=x===0||y===0||x===W-1||y===H-1||!keep[i-1]||!keep[i+1]||!keep[i-W]||!keep[i+W];
  if(out)f2=.32;else{for(const t of [i+1,i+W]){if(keep[t]&&lb[t]!==lb[i]&&cL[lb[i]]<cL[lb[t]]-38){f2=.7;break;}}}
  p[i*4]=c2[0]*f2;p[i*4+1]=c2[1]*f2;p[i*4+2]=c2[2]*f2;p[i*4+3]=255;}
 fx.putImageData(id,0,0);
 let x0=W,y0=H,x1=-1,y1=-1;for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(keep[y*W+x]){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;}
 if(x1<0)return f.toDataURL('image/png');const o2=cv(x1-x0+3,y1-y0+3);o2.getContext('2d').drawImage(f,x0,y0,x1-x0+1,y1-y0+1,1,1,x1-x0+1,y1-y0+1);return o2.toDataURL('image/png');
}

/* ---------- import ready-made pixel art: keep its pixels, remove a white/plain background ---------- */
function pixSource(img,max=256){const W=dimW(img),H=dimH(img),s=Math.min(1,max/Math.max(W,H)),c=cv(Math.max(1,Math.round(W*s)),Math.max(1,Math.round(H*s))),x=c.getContext('2d');x.imageSmoothingEnabled=false;x.drawImage(img,0,0,c.width,c.height);return c;}
function importSprite(img,o){
 const W0=dimW(img),H0=dimH(img),s=Math.min(1,o.grid/Math.max(W0,H0)),W=Math.max(1,Math.round(W0*s)),H=Math.max(1,Math.round(H0*s));
 const c=cv(W,H),x=c.getContext('2d',{willReadFrequently:true});x.imageSmoothingEnabled=false;x.drawImage(img,0,0,W,H);
 const id=x.getImageData(0,0,W,H),p=id.data,n=W*H,keep=new Uint8Array(n).fill(1);
 const lim=255-(10+o.tol*1.6),spread=12+o.tol*.6;
 const isBg=i=>{const a=p[i*4+3];if(a<128)return true;const r=p[i*4],g=p[i*4+1],b=p[i*4+2],mn=Math.min(r,g,b),mx=Math.max(r,g,b);return mn>=lim&&mx-mn<=spread;};
 if(o.tol>0){const seen=new Uint8Array(n),st=[];const push=i=>{if(!seen[i]&&isBg(i)){seen[i]=1;st.push(i);}};
  for(let xx=0;xx<W;xx++){push(xx);push((H-1)*W+xx);}for(let y=0;y<H;y++){push(y*W);push(y*W+W-1);}
  while(st.length){const i=st.pop();keep[i]=0;const xx=i%W,y=(i/W)|0;if(xx>0)push(i-1);if(xx<W-1)push(i+1);if(y>0)push(i-W);if(y<H-1)push(i+W);}}
 for(let i=0;i<n;i++)if(p[i*4+3]<128)keep[i]=0;
 if(o.fill!==false&&o.tol>0){// seal small gaps in the outline, then give back white areas enclosed by the garment (white shirts, socks)
  const r=Math.max(1,Math.round(Math.max(W,H)/64)),grow=(m,v)=>{let a=m;for(let k=0;k<r;k++){const b=new Uint8Array(n);for(let y=0;y<H;y++)for(let xx=0;xx<W;xx++){const i=y*W+xx;let q=a[i];if(q!==v){if((xx>0&&a[i-1]===v)||(xx<W-1&&a[i+1]===v)||(y>0&&a[i-W]===v)||(y<H-1&&a[i+W]===v))q=v;}b[i]=q;}a=b;}return a;};
  const closed=grow(grow(keep,1),0),out=new Uint8Array(n),st=[];const push=i=>{if(!out[i]&&!closed[i]){out[i]=1;st.push(i);}};
  for(let xx=0;xx<W;xx++){push(xx);push((H-1)*W+xx);}for(let y=0;y<H;y++){push(y*W);push(y*W+W-1);}
  while(st.length){const i=st.pop();const xx=i%W,y=(i/W)|0;if(xx>0)push(i-1);if(xx<W-1)push(i+1);if(y>0)push(i-W);if(y<H-1)push(i+W);}
  for(let i=0;i<n;i++)if(!keep[i]&&!out[i]&&p[i*4+3]>=128){keep[i]=1;}}
 const lab=new Int32Array(n).fill(-1);for(let i=0;i<n;i++){if(!keep[i]||lab[i]>=0)continue;const st=[i],comp=[];lab[i]=i;while(st.length){const j=st.pop();comp.push(j);const xx=j%W,y=(j/W)|0;for(const t of [xx>0?j-1:-1,xx<W-1?j+1:-1,y>0?j-W:-1,y<H-1?j+W:-1])if(t>=0&&keep[t]&&lab[t]<0){lab[t]=i;st.push(t);}}if(comp.length<Math.max(4,n*.002))comp.forEach(j=>{keep[j]=0;});}
 let x0=W,y0=H,x1=-1,y1=-1;for(let y=0;y<H;y++)for(let xx=0;xx<W;xx++){const i=y*W+xx;p[i*4+3]=keep[i]?255:0;if(keep[i]){if(xx<x0)x0=xx;if(xx>x1)x1=xx;if(y<y0)y0=y;if(y>y1)y1=y;}}
 x.putImageData(id,0,0);if(x1<0)return c.toDataURL('image/png');
 const o2=cv(x1-x0+3,y1-y0+3);o2.getContext('2d').drawImage(c,x0,y0,x1-x0+1,y1-y0+1,1,1,x1-x0+1,y1-y0+1);return o2.toDataURL('image/png');}

/* ---------- AI (Gemini via our Vercel API): name + category + where the item is ---------- */
function aiMsg(e){const c=e&&e.code;
 if(c==='ai_off'){ai=false;return 'AI 辨識還沒設定好（缺少 Gemini 金鑰），請自己選類型和取名';}
 if(c==='not_signed_in')return '登入已過期，請重新登入';
 if(c==='rate_limited')return 'AI 今天的免費額度用完或太忙了，先自己選類型，晚點再試';
 return 'AI 這次沒成功，可以自己選類型和取名';}
function blobB64(blob){return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result).split(',')[1]||'');r.onerror=rej;r.readAsDataURL(blob);});}
async function postAI(path,payload,signal){
 const token=await idToken();if(!token)throw {code:'not_signed_in'};
 let r;try{r=await fetch(path,{method:'POST',signal,headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify(payload)});}
 catch(e){if(e&&e.name==='AbortError')throw {code:'cancelled'};throw {code:'network'};}
 if(r.status===503)throw {code:path==='/api/render'?'render_off':'ai_off'};if(r.status===401)throw {code:'not_signed_in'};if(r.status===429)throw {code:'rate_limited'};if(r.status===422)throw {code:'refused'};if(!r.ok)throw {code:'upstream_error'};
 return await r.json();}
async function detectAI(blob,cat,signal){const j=await postAI('/api/detect',{image:await blobB64(blob),mime:blob.type||'image/jpeg',cat:cat||null},signal);return Array.isArray(j.items)?j.items:[];}
async function classifyAI(blob,cat,signal){return postAI('/api/classify',{image:await blobB64(blob),mime:blob.type||'image/jpeg',cat:cat||null},signal);}
async function renderAI(src,cat,name,signal){const blob=await aiBlob(src,512);return postAI('/api/render',{image:await blobB64(blob),cat,name},signal);}

/* ---------- closet ---------- */
function wearStats(M){const st={};for(const [mk,mv] of Object.entries(M))for(const [dd,v] of Object.entries(mv.days||{}))for(const id of v.ids||[]){const d=mk+'-'+dd,s=st[id]||(st[id]={n:0,last:''});s.n++;if(d>s.last)s.last=d;}return st;}
function renderCloset(){
 const g=$('#grid'),ch=$('#chips'),bn=$('#banner');
 if(!loaded){ch.innerHTML='';bn.hidden=true;return;}
 const demo=isDemo(),src=SRC(),st=wearStats(MON());
 const all=[...src.values()].sort((a,b)=>(b.created||0)-(a.created||0)),cnt={};all.forEach(i=>{const k=catOf(i);cnt[k]=(cnt[k]||0)+1;});
 if(filter!=='all'&&!cnt[filter])filter='all';
 ch.innerHTML=`<button class="chip${filter==='all'?' on':''}" data-f="all">全部 <b>${all.length}</b></button>`+ORDER.filter(k=>cnt[k]).map(k=>`<button class="chip${filter===k?' on':''}" data-f="${k}">${catName(k)} <b>${cnt[k]}</b></button>`).join('');
 const msg=[];if(demo)msg.push(`衣櫥還是空的，先看看內建的 ${MAT.length} 件像素素材。<button class="lnk" data-import>全部收進我的衣櫥</button>，之後就能改名、記錄穿搭；也可以按「＋ 加衣服」拍自己的衣服。`);
 if(mode==='local')msg.push('本機預覽模式：還沒設定 Firebase，資料只存在這個瀏覽器裡。');
 bn.hidden=!msg.length;bn.innerHTML=msg.join('<br>');
 g.innerHTML=all.filter(i=>filter==='all'||catOf(i)===filter).map(it=>{const s=st[it.id];
  return `<button class="slot" data-id="${esc(it.id)}"><span class="sq"><img class="px" src="${esc(artSrc(it))}" alt="" loading="lazy"></span><span class="nm">${esc(it.name)}</span><span class="meta"><span class="tag">${catName(it.cat)}</span><span class="cnt">${s?`穿過 ${s.n} 次`:''}</span></span></button>`;}).join('')||'<p class="empty">這個類型還沒有衣服</p>';
}
/* ---------- calendar ---------- */
function dayRec(M,ds){const mo=M[ds.slice(0,7)];return (mo&&mo.days&&mo.days[ds.slice(8)])||{ids:[],note:''};}
function renderCal(skipDay){
 const src=SRC(),M=MON();$('#mTitle').textContent=`${calY} 年 ${calM+1} 月`;
 const mk=`${calY}-${pad(calM+1)}`,days=(M[mk]&&M[mk].days)||{};
 const first=new Date(calY,calM,1).getDay(),nd=new Date(calY,calM+1,0).getDate(),today=ymd(new Date());
 let h='';for(let i=0;i<first;i++)h+='<span class="day blank"></span>';
 for(let d=1;d<=nd;d++){const ds=`${mk}-${pad(d)}`,v=days[pad(d)],its=((v&&v.ids)||[]).map(id=>src.get(id)).filter(Boolean);
  h+=`<button class="day${ds===today?' today':''}${ds===sel?' sel':''}${its.length?' has':''}" data-d="${ds}" aria-label="${calM+1}月${d}日${its.length?`，穿了 ${its.length} 件`:''}"><span class="dn">${d}</span>${its.length?`<span class="th">${its.sort(byOrder).slice(0,4).map(it=>`<img class="px" src="${esc(artSrc(it))}" alt="">`).join('')}${its.length>4?`<em>+${its.length-4}</em>`:''}</span>`:''}</button>`;}
 $('#cal').innerHTML=h;
 const c={};let logged=0;Object.values(days).forEach(v=>{const ids=(v.ids||[]).filter(id=>src.has(id));if(ids.length)logged++;ids.forEach(id=>{c[id]=(c[id]||0)+1;});});
 const top=Object.entries(c).sort((a,b)=>b[1]-a[1])[0];
 $('#mstat').innerHTML=logged?`本月記錄了 ${logged} 天${top?`・最常穿：${esc(src.get(top[0]).name)}（${top[1]} 次）`:''}`:'這個月還沒有記錄，點一天開始吧。';
 if(!skipDay)renderDay();
}
function eqList(its){return its.length?`<ul class="eq">${its.map(it=>`<li><img class="px" src="${esc(artSrc(it))}" alt=""><span>${esc(it.name)}<small>${catName(it.cat)}</small></span></li>`).join('')}</ul>`:'<p class="note">這天還沒有記錄穿搭。</p>';}
function renderDay(){
 const ed=$('#dayed');if(!loaded){ed.innerHTML='<p class="empty">載入中…</p>';return;}
 const demo=isDemo(),src=SRC(),v=dayRec(MON(),sel);
 const [y,m,d]=sel.split('-').map(Number),wd='日一二三四五六'[new Date(y,m-1,d).getDay()];
 const on=new Set(v.ids||[]),its=[...on].map(id=>src.get(id)).filter(Boolean).sort(byOrder);
 const head=`<h3>${m} 月 ${d} 日（${wd}）</h3>${eqList(its)}`;
 if(demo){ed.innerHTML=`${head}${v.note?`<p>${esc(v.note)}</p>`:''}<p class="banner">這是範例記錄。把衣服收進衣櫥後，就能每天記錄自己的穿搭。<button class="lnk" data-import>全部收進我的衣櫥</button></p>`;return;}
 const all=[...items.values()],cnt={};all.forEach(i=>{const k=catOf(i);cnt[k]=(cnt[k]||0)+1;});if(pickF!=='all'&&!cnt[pickF])pickF='all';
 const list=all.filter(i=>pickF==='all'||catOf(i)===pickF).sort((a,b)=>byOrder(a,b)||(b.created||0)-(a.created||0));
 ed.innerHTML=`${head}<label class="lbl" for="note">備註</label><textarea class="in-f" id="note" rows="2" maxlength="200" placeholder="場合、天氣、心情…">${esc(v.note||'')}</textarea>
 <div class="row"><button class="btn sm" id="copyPrev">套用上一次的穿搭</button><button class="btn sm" id="clearDay"${its.length||v.note?'':' disabled'}>清除這天</button><span class="saved" id="savedT"></span></div>
 <h4>這天穿了什麼？</h4>
 <div class="chips" id="pchips"><button class="chip${pickF==='all'?' on':''}" data-f="all">全部</button>${ORDER.filter(k=>cnt[k]).map(k=>`<button class="chip${pickF===k?' on':''}" data-f="${k}">${catName(k)}</button>`).join('')}</div>
 <div class="pick">${list.map(it=>`<button class="pt${on.has(it.id)?' on':''}" data-p="${esc(it.id)}" aria-pressed="${on.has(it.id)}"><img class="px" src="${esc(artSrc(it))}" alt=""><span>${esc(it.name)}</span></button>`).join('')||'<p class="note">衣櫥還是空的</p>'}</div>`;
}
function dayObj(){const mk=sel.slice(0,7),dd=sel.slice(8),mo=months[mk]??={days:{}};mo.days=mo.days||{};return [mk,dd,mo,mo.days[dd]??={ids:[],note:''}];}
function tidy(mo,dd){const v=mo.days[dd];if(v&&!(v.ids||[]).length&&!v.note)delete mo.days[dd];}
function togglePick(id){const [mk,dd,mo,v]=dayObj();v.ids=v.ids||[];const i=v.ids.indexOf(id);if(i<0)v.ids.push(id);else v.ids.splice(i,1);tidy(mo,dd);markMonth(mk);renderCal();}
function noteInput(t){const [mk,dd,mo,v]=dayObj();v.note=t.slice(0,200);tidy(mo,dd);markMonth(mk);}
function clearDay(){const [mk,dd,mo]=dayObj();delete mo.days[dd];markMonth(mk);renderCal();}
function setDay(ds,ids){const keep=sel;sel=ds;const [mk,dd,mo,v]=dayObj();v.ids=[...ids];tidy(mo,dd);markMonth(mk);sel=keep;}
function copyPrev(){let last='';for(const [mk,mo] of Object.entries(months))for(const [dd,v] of Object.entries(mo.days||{})){const ds=mk+'-'+dd;if(ds<sel&&ds>last&&(v.ids||[]).some(id=>items.has(id)))last=ds;}
 if(!last)return toast('之前還沒有穿搭記錄');setDay(sel,dayRec(months,last).ids.filter(id=>items.has(id)));renderCal();toast(`已套用 ${Number(last.slice(5,7))}/${Number(last.slice(8))} 的穿搭`);}
function shiftM(n){calM+=n;if(calM<0){calM=11;calY--;}if(calM>11){calM=0;calY++;}renderCal(true);}
/* ---------- settings: font size + colours ---------- */
const DEF_S={fs:16,acc:'#f7c3cf',ink:'#262a46'};
const ACCS=[['櫻花粉','#f7c3cf'],['天空藍','#b9d9f5'],['薄荷綠','#bfe8d3'],['薰衣草','#d8cdf5'],['奶油黃','#fbe3a1'],['蜜桃橘','#fcc9a8'],['簡約灰','#dcdcdc']];
const INKS=[['深藍','#262a46'],['黑色','#1d1d1f'],['深咖啡','#4a3428'],['深綠','#24453a'],['酒紅','#5a2333']];
const FSS=[['小',14],['標準',16],['大',18],['特大',20]];
let S=Object.assign({},DEF_S);try{const j=JSON.parse(localStorage.getItem('px-settings')||'null');if(j)S=Object.assign(S,j);}catch(e){}
let setDoc=null,sT;
const hexOk=h=>/^#[0-9a-f]{6}$/i.test(h||'');
const lumH=h=>{const n=parseInt(h.slice(1),16);return .299*(n>>16)+.587*(n>>8&255)+.114*(n&255);};
function applyS(){if(!hexOk(S.acc))S.acc=DEF_S.acc;if(!hexOk(S.ink))S.ink=DEF_S.ink;S.fs=Math.max(13,Math.min(24,+S.fs||16));
 const r=document.documentElement.style;r.fontSize=S.fs+'px';r.setProperty('--accent',S.acc);r.setProperty('--ink',S.ink);r.setProperty('--on-accent',lumH(S.acc)<140?'#fff':S.ink);}
function saveS(){applyS();try{localStorage.setItem('px-settings',JSON.stringify(S));}catch(e){}clearTimeout(sT);if(setDoc)sT=setTimeout(()=>enqueue('s',()=>setDoc.set({settings:Object.assign({},S)},true)),500);paintS();}
applyS();
function openSettings(){showSheet(`<div class="sh-h"><h2>設定</h2><button class="x" data-close aria-label="關閉">×</button></div>
 ${user?`<h3 class="sth">帳號</h3><div class="acct">${user.photoURL&&/^https:\/\//.test(user.photoURL)?`<img src="${esc(user.photoURL)}" alt="" referrerpolicy="no-referrer">`:''}<div><b>${esc(user.displayName||'我的帳號')}</b><small>${esc(user.email||'')}</small></div><button class="btn sm" data-logout>登出</button></div>`:''}
 <h3 class="sth">字體大小</h3><div class="segs" id="fsSeg">${FSS.map(([n,v])=>`<button data-fs="${v}">${n}</button>`).join('')}</div>
 <label class="sl" style="margin-top:10px">微調<input type="range" id="fsR" min="13" max="24" step="1"><span id="fsV"></span></label>
 <p class="pv">預覽：咖色白邊麻花針織背心・穿過 3 次</p>
 <h3 class="sth">介面顏色</h3><div class="sw">${ACCS.map(([n,v])=>`<button data-acc="${v}"><i style="background:${v}"></i>${n}</button>`).join('')}</div>
 <label class="clr">自訂顏色<input type="color" id="accC"></label>
 <h3 class="sth">文字和框線顏色</h3><div class="sw">${INKS.map(([n,v])=>`<button data-ink="${v}"><i style="background:${v}"></i>${n}</button>`).join('')}</div>
 <div class="sh-f"><span class="note">設定會自動儲存${mode==='db'?'，換裝置登入也會跟著你':''}</span><button class="btn" id="resetS">恢復預設</button><button class="btn pri" data-close>完成</button></div>`);paintS();}
function paintS(){if($('#fsR')){$('#fsR').value=S.fs;$('#fsV').textContent=S.fs;$('#accC').value=S.acc;
 document.querySelectorAll('[data-fs]').forEach(b=>b.classList.toggle('on',+b.dataset.fs===S.fs));
 document.querySelectorAll('[data-acc]').forEach(b=>b.classList.toggle('on',b.dataset.acc.toLowerCase()===S.acc.toLowerCase()));
 document.querySelectorAll('[data-ink]').forEach(b=>b.classList.toggle('on',b.dataset.ink.toLowerCase()===S.ink.toLowerCase()));}}

/* ---------- views & sheets ---------- */
function render(){$('#vCloset').hidden=view!=='closet';$('#vCal').hidden=view!=='calendar';
 document.querySelectorAll('.tabs a').forEach(a=>{if(a.dataset.v===view)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
 if(view==='closet')renderCloset();else renderCal(document.activeElement&&document.activeElement.id==='note');}
function showSheet(html){$('#sheet').innerHTML=html;$('#ov').hidden=false;document.body.style.overflow='hidden';}
function closeSheet(force){
 if(A&&!force){const n=A.pend.filter(p=>p.pix&&!p.saved).length;if(n&&!A.warned){A.warned=true;$('#addMsg').textContent=`還有 ${n} 件沒存入，再按一次「完成」就不存了`;return;}}
 if(A){A.pend.forEach(p=>{p.dead=true;try{p.ctl.abort();}catch(e){}URL.revokeObjectURL(p.url);});A=null;}
 D=null;$('#ov').hidden=true;$('#sheet').innerHTML='';document.body.style.overflow='';}

/* ---------- add clothes: find every item in the photo, AI redraws each as a sprite ---------- */
let prepChain=Promise.resolve();const aiChains=[Promise.resolve(),Promise.resolve()];let aiN=0,canRender=true;
const newId=()=>'c'+Date.now().toString(36)+Math.random().toString(36).slice(2,7);
function openAdd(){
 A={mode:ai?'auto':'manual',cat:'tee',pend:[],warned:false};
 showSheet(`<div class="sh-h"><h2>新增衣服</h2><button class="x" data-close aria-label="關閉">×</button></div>
 <div class="modes"><button class="mode" data-mode="auto"${ai?'':' disabled'}><b>拍照自動辨識</b><span>AI 找出照片裡的每一件衣服和配件，逐件重畫成像素素材</span></button>
 <button class="mode" data-mode="manual"><b>我自己選類型</b><span>先選好是哪種衣物，AI 只找那一件</span></button>
 <button class="mode" data-mode="import"><b>匯入像素素材</b><span>已經是像素風的圖：自動去掉白底，保留原本的像素${ai?'，AI 幫忙分類取名':''}</span></button></div>
 ${ai?'':'<p class="note banner">AI 現在不能用。照片一樣會直接轉成像素圖，類型和名字自己填。</p>'}
 <div id="catPick" class="chips wrap" hidden></div>
 <label class="drop" id="drop"><input id="file" type="file" accept="image/*" multiple aria-label="選擇衣服照片"><b id="dropT">拍照或選照片</b><span id="dropS">穿在身上、掛著、平放都可以；一張照片裡有好幾件也會分開找出來</span></label>
 <div id="pend" class="pend"></div>
 <div class="sh-f"><span id="addMsg" class="note"></span><button class="btn" data-close>完成</button><button class="btn pri" id="saveAll" disabled>全部存入衣櫥</button></div>`);
 updModes();}
function updModes(){document.querySelectorAll('.mode').forEach(b=>b.classList.toggle('on',b.dataset.mode===A.mode));const imp=A.mode==='import';$('#dropT').textContent=imp?'選擇像素素材圖片':'拍照或選照片';$('#dropS').textContent=imp?'PNG 或 JPG 都可以，白底或純色底會自動去掉；可以一次選很多張':'穿在身上、掛著、平放都可以；一張照片裡有好幾件也會分開找出來';const cp=$('#catPick');cp.hidden=A.mode!=='manual';
 cp.innerHTML=A.mode==='manual'?CATS.map(c=>`<button class="chip${A.cat===c[0]?' on':''}" data-c="${c[0]}">${c[1]}</button>`).join(''):'';}
const sliders=(o,pre)=>`<label class="sl">像素大小<input type="range" min="40" max="128" step="8" value="${o.grid}" data-${pre}="grid"><span>${o.grid}</span></label><label class="sl">去背強度<input type="range" min="0" max="60" step="2" value="${o.tol}" data-${pre}="tol"><span>${o.tol}</span></label><label class="sl">顏色數量<input type="range" min="6" max="32" step="1" value="${o.colors}" data-${pre}="colors"><span>${o.colors}</span></label>`;
const curO=p=>p.mode==='gen'?p.og:p.o;
const impSliders=(o,pre)=>`<label class="sl">像素大小<input type="range" min="32" max="256" step="8" value="${o.grid}" data-${pre}="grid"><span>${o.grid}</span></label><label class="sl">去背強度<input type="range" min="0" max="60" step="2" value="${o.tol}" data-${pre}="tol"><span>${o.tol}</span></label><label class="sl"><input type="checkbox" data-${pre}f="fill"${o.fill!==false?' checked':''}>保留衣服裡面的白色（白襯衫、白襪）<span></span></label>`;
function rowHTML(p){return `<div class="prow" id="r${p.pid}"><div class="pimg"><img src="${p.thumb}" alt="照片裡的這一件"><span>照片</span></div>
 <div class="pwell"><div class="spin"></div><img class="px" alt="像素素材預覽" hidden></div>
 <div class="pf">${p.kind==='import'?'':'<div class="seg"><button data-m="gen" disabled>AI 重畫</button><button data-m="pix">直接像素化</button></div>'}
 <input class="in-f" data-k="name" maxlength="24" placeholder="幫它取個名字" aria-label="名稱">
 <select class="in-f" data-k="cat" aria-label="類型">${catOpts(p.cat)}</select>
 <details class="tune"><summary>微調像素圖</summary><div class="sls">${p.kind==='import'?impSliders(p.o,'po'):sliders(curO(p),'po')}</div></details>
 <p class="st"></p><button class="btn sm pri" data-save disabled>存入衣櫥</button></div></div>`;}
function upd(p){const r=document.getElementById('r'+p.pid);if(!r)return;const im=r.querySelector('.pwell img');
 if(p.pix){im.src=p.pix;im.hidden=false;}r.querySelector('.spin').hidden=!!p.pix&&!p.busy;
 r.querySelectorAll('[data-m]').forEach(b=>{b.classList.toggle('on',b.dataset.m===p.mode);b.disabled=b.dataset.m==='gen'?!p.gen:false;});
 const ni=r.querySelector('[data-k=name]'),cs=r.querySelector('[data-k=cat]');if(document.activeElement!==ni)ni.value=p.name||'';if(document.activeElement!==cs)cs.value=p.cat;
 r.querySelector('.st').textContent=p.st||'';
 const b=r.querySelector('[data-save]');b.disabled=!p.pix||p.busy||p.saved;b.textContent=p.saved?'已存入 ✓':p.busy?'AI 畫圖中…':'存入衣櫥';
 const sa=$('#saveAll');if(sa&&A)sa.disabled=!A.pend.some(q=>q.pix&&!q.busy&&!q.saved);}
function paintSliders(p){const r=document.getElementById('r'+p.pid);if(r)r.querySelector('.sls').innerHTML=p.kind==='import'?impSliders(p.o,'po'):sliders(curO(p),'po');}
function repix(p){if(p.kind==='import'){p.pix=importSprite(p.src,p.o);upd(p);return;}const src=p.mode==='gen'?p.gen:p.src;if(!src)return;p.pix=pixelize(src,curO(p));upd(p);}
function jobRow(id,msg){$('#pend').insertAdjacentHTML('beforeend',`<div class="prow job" id="${id}"><div class="spin"></div><p class="st">${esc(msg)}</p></div>`);}
function addFiles(files){
 const fs=[...files].filter(f=>/^image\//.test(f.type)||/\.(heic|heif|jpe?g|png|webp)$/i.test(f.name));if(!fs.length)return toast('請選擇照片檔');
 for(const f of fs){const jid='j'+newId();jobRow(jid,'讀取照片中…');prepChain=prepChain.then(()=>ingest(f,jid));}
 A.warned=false;$('#addMsg').textContent='';}
function cropOf(img,box){const W=dimW(img),H=dimH(img);let x=0,y=0,w=W,h=H;
 if(box){const m=.05;x=Math.max(0,(box[0]-m)*W);y=Math.max(0,(box[1]-m)*H);w=Math.min(W,(box[2]+m)*W)-x;h=Math.min(H,(box[3]+m)*H)-y;if(w<24||h<24){x=0;y=0;w=W;h=H;}}
 const s=Math.min(1,1024/Math.max(w,h)),c=cv(Math.max(1,Math.round(w*s)),Math.max(1,Math.round(h*s)));const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(img,x,y,w,h,0,0,c.width,c.height);return c;}
async function ingest(f,jid){if(!A)return;const job=()=>document.getElementById(jid);const say=t=>{const j=job();if(j)j.querySelector('.st').textContent=t;};
 const url=URL.createObjectURL(f);let img;try{img=await loadImg(url);}catch(e){say('這張照片讀不到，換一張試試（iPhone 可改用 JPG）');job()?.querySelector('.spin')?.remove();URL.revokeObjectURL(url);return;}
 if(A.mode==='import'){job()?.remove();URL.revokeObjectURL(url);const src=pixSource(img);
  const p={pid:newId(),kind:'import',src,thumb:src.toDataURL('image/png'),name:(f.name||'').replace(/\.[^.]+$/,'').replace(/[<>]/g,'').slice(0,24),cat:'tee',locked:false,nameEdited:false,mode:'pix',o:{grid:128,tol:24},st:'',ctl:new AbortController()};
  A.pend.push(p);$('#pend').insertAdjacentHTML('beforeend',rowHTML(p));$('#r'+p.pid+' .pimg span').textContent='原圖';repix(p);
  if(ai){p.busy=true;p.st='AI 正在判斷類型和名字…';upd(p);const k=aiN++%2;aiChains[k]=aiChains[k].then(()=>runClassify(p,img));}
  else{p.st='已去背，可以拉滑桿微調；類型和名字自己選';upd(p);}
  return;}
 let dets=[],note='';const lockCat=A.mode==='manual'?A.cat:null;
 if(ai){say('AI 正在找照片裡的衣服…');try{const blob=await aiBlob(img);dets=await detectAI(blob,lockCat);if(!dets.length)note='AI 在這張照片裡沒找到衣服，先整張轉成像素圖';}catch(e){if(e&&e.code==='cancelled')return;note=aiMsg(e);}}
 if(!A){URL.revokeObjectURL(url);return;}
 if(!dets.length)dets=[{cat:lockCat||'tee',name:'',box:null}];
 job()?.remove();URL.revokeObjectURL(url);
 for(const d of dets){const src=cropOf(img,d.box);
  const p={pid:newId(),src,thumb:src.toDataURL('image/jpeg',.8),name:d.name||'',cat:d.cat,locked:!!lockCat,nameEdited:false,mode:'pix',o:{grid:72,tol:26,colors:14},og:{grid:96,tol:16,colors:28},st:note,ctl:new AbortController()};
  A.pend.push(p);$('#pend').insertAdjacentHTML('beforeend',rowHTML(p));repix(p);
  if(ai&&canRender){p.busy=true;p.st='AI 正在把它重畫成完整的像素素材…（約 10–30 秒）';upd(p);const k=aiN++%2;aiChains[k]=aiChains[k].then(()=>runRender(p));}
  else{if(!p.st)p.st=d.box?`AI 判斷：${catName(p.cat)}，可以直接存，或拉滑桿微調`:'已轉成像素圖，可以拉滑桿微調';upd(p);}}
 if(dets.length>1)toast(`這張照片找到 ${dets.length} 件`);}
async function runClassify(p,img){if(p.dead)return;
 try{const r=await classifyAI(await aiBlob(img),null,p.ctl.signal);if(p.dead)return;if(r&&r.cat&&r.cat!=='none'){p.cat=r.cat;if(r.name){p.name=r.name;}p.st=`AI 判斷：${catName(p.cat)}，不對可以直接改`;}else p.st='已去背；AI 看不出是什麼，類型和名字自己選';}
 catch(e){if(e&&e.code==='cancelled')return;p.st='已去背；'+aiMsg(e);}
 p.busy=false;upd(p);}
async function runRender(p){if(p.dead)return;if(!canRender||!ai){p.busy=false;upd(p);return;}
 try{const r=await renderAI(p.src,p.cat,p.name,p.ctl.signal);const g=await loadImg(`data:${r.mime};base64,${r.image}`);
  if(p.dead)return;p.gen=g;p.mode='gen';paintSliders(p);repix(p);p.st='AI 重畫完成；覺得不像可以切到「直接像素化」比較';}
 catch(e){if(e&&e.code==='cancelled')return;
  if(e&&e.code==='render_off'){canRender=false;p.st='AI 重畫還沒設定好（缺少 Cloudflare 金鑰），先用直接像素化';}
  else if(e&&e.code==='rate_limited')p.st='今天的免費重畫額度用完了，先用直接像素化，明天再試';
  else if(e&&e.code==='refused')p.st='AI 沒辦法重畫這張，先用直接像素化';
  else p.st='AI 重畫這次沒成功，先用直接像素化';}
 p.busy=false;upd(p);}
function savePend(p){if(!p||!p.pix||p.saved||p.busy)return;
 const it={id:p.pid,name:(p.name||'').trim().slice(0,24)||('我的'+catName(p.cat)),cat:p.cat,pix:p.pix,o:Object.assign({},curO(p)),box:null,ai:p.mode==='gen',kind:p.kind||'photo',created:Date.now()};
 putPhoto(p.pid,p.kind==='import'?p.src.toDataURL('image/png'):photoData(p.mode==='gen'?p.gen:p.src));putItem(it);p.saved=true;upd(p);toast(`「${it.name}」收進衣櫥了`);}
const pp=el=>{const r=el.closest('.prow');return A&&r?A.pend.find(p=>'r'+p.pid===r.id):null;};

/* ---------- item detail ---------- */
function detItem(){return D?(D.demo?DEMO:items).get(D.id):null;}
function openDetail(id){
 const demo=isDemo(),it=SRC().get(id);if(!it)return;D={id,demo,confirm:false,o:Object.assign(it.kind==='import'?{grid:128,tol:24}:{grid:72,tol:26,colors:14},it.o||{}),img:null};
 const s=wearStats(MON())[id];
 showSheet(`<div class="sh-h"><h2 id="dTitle">${esc(it.name)}</h2><button class="x" data-close aria-label="關閉">×</button></div>
 <div class="det"><div><div class="dsq"><img class="px" id="dImg" src="${esc(artSrc(it))}" alt="${esc(it.name)}"></div><div id="dTune"></div></div>
 <div><label class="lbl" for="dName">名稱</label><input class="in-f" id="dName" maxlength="24" value="${esc(it.name)}"${demo?' disabled':''}>
 <label class="lbl" for="dCat">類型</label><select class="in-f" id="dCat"${demo?' disabled':''}>${catOpts(it.cat)}</select>
 <p class="note">${s?`穿過 ${s.n} 次・上次是 ${Number(s.last.slice(5,7))}/${Number(s.last.slice(8))}`:'還沒有穿搭記錄'}</p>
 <p class="note" id="dMsg">${demo?'這是預覽中的素材，收進衣櫥後就能改名、換類型。':''}</p>
 <div class="row">${!demo&&it.pix?'<button class="btn sm" id="dRetune">調整像素圖</button>':''}${demo?'':'<button class="btn sm danger" id="dDel">刪除</button>'}</div></div></div>`);}
async function retune(){const m=$('#dMsg');m.textContent='讀取原圖中…';const ph=await getPhoto(D.id);if(!D)return;if(!ph){m.textContent='找不到這件的原圖';return;}
 D.img=await loadImg(ph);m.textContent='拉滑桿調整，滿意再按儲存';$('#dTune').innerHTML=`<div class="pf" style="margin-top:10px">${detItem().kind==='import'?impSliders(D.o,'do'):sliders(D.o,'do')}<button class="btn sm pri" id="dTuneSave">儲存這個像素圖</button></div>`;dRedo();}
function dRedo(){if(!D||!D.img)return;const it=detItem();D.pix=it.kind==='import'?importSprite(D.img,D.o):pixelize(D.img,Object.assign({},D.o,{crop:it.box||null}));$('#dImg').src=D.pix;}
function delDet(){const b=$('#dDel');if(!D.confirm){D.confirm=true;b.textContent='確定刪除？再按一次';return;}const nm=detItem().name;delItem(D.id);closeSheet(true);toast(`已把「${nm}」移出衣櫥`);}

/* ---------- events ---------- */
let slT;
document.addEventListener('click',e=>{
 const t=e.target,q=s=>t.closest(s);let el;
 if(t===$('#ov')||q('[data-close]'))return closeSheet();
 if(q('[data-login]'))return doLogin();
 if(q('[data-logout]')){closeSheet(true);return logout();}
 if(q('[data-settings]')){if(D||A)closeSheet(true);return openSettings();}
 if(el=q('[data-fs]')){S.fs=+el.dataset.fs;return saveS();}
 if(el=q('[data-acc]')){S.acc=el.dataset.acc;return saveS();}
 if(el=q('[data-ink]')){S.ink=el.dataset.ink;return saveS();}
 if(q('#resetS')){S=Object.assign({},DEF_S);return saveS();}
 if(q('[data-add]')){if(D)closeSheet(true);return openAdd();}
 if(q("[data-import]"))return importMaterials();
 if(el=q('#chips .chip')){filter=el.dataset.f;return renderCloset();}
 if(el=q('.slot[data-id]'))return openDetail(el.dataset.id);
 if(el=q('.day[data-d]')){sel=el.dataset.d;renderCal();if(innerWidth<900)$('#dayed').scrollIntoView({block:'start'});return;}
 if(el=q('#pchips .chip')){pickF=el.dataset.f;return renderDay();}
 if(el=q('.pt[data-p]'))return togglePick(el.dataset.p);
 if(q('#copyPrev'))return copyPrev();
 if(q('#clearDay'))return clearDay();
 if(q('#prevM'))return shiftM(-1);
 if(q('#nextM'))return shiftM(1);
 if(q('#todayB')){const n=new Date();calY=n.getFullYear();calM=n.getMonth();sel=ymd(n);return renderCal();}
 if(A){
  if(el=q('.mode[data-mode]')){A.mode=el.dataset.mode;return updModes();}
  if(el=q('#catPick .chip')){A.cat=el.dataset.c;return updModes();}
  if(el=q('.prow [data-m]')){const p=pp(el);if(p&&!el.disabled){p.mode=el.dataset.m;paintSliders(p);repix(p);}return;}
  if(el=q('.prow [data-save]'))return savePend(pp(el));
  if(q('#saveAll'))return A.pend.slice().forEach(savePend);
 }
 if(D){
  if(q('#dRetune'))return retune();
  if(q('#dTuneSave')){const it=detItem();if(it&&D.pix){putItem(Object.assign({},it,{pix:D.pix,o:Object.assign({},D.o)}));$('#dMsg').textContent='已更新像素圖';}return;}
  if(q('#dDel'))return delDet();
 }
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#ov').hidden)closeSheet();});
document.addEventListener('input',e=>{const t=e.target;
 if(t.id==='note')return noteInput(t.value);
 if(t.id==='fsR'){S.fs=+t.value;return saveS();}
 if(t.id==='accC'){S.acc=t.value;return saveS();}
 if(t.dataset&&t.dataset.k==='name'){const p=pp(t);if(p){p.name=t.value;p.nameEdited=true;}return;}
 if(t.dataset&&(t.dataset.po||t.dataset.do)){t.nextElementSibling.textContent=t.value;clearTimeout(slT);
  if(t.dataset.po){const p=pp(t);if(p){curO(p)[t.dataset.po]=+t.value;slT=setTimeout(()=>repix(p),120);}}
  else if(D){D.o[t.dataset.do]=+t.value;slT=setTimeout(dRedo,120);}}});
document.addEventListener('change',e=>{const t=e.target;
 if(t.id==='file'){addFiles(t.files);t.value='';return;}
 if(t.dataset&&t.dataset.pof){const p=pp(t);if(p){p.o.fill=t.checked;repix(p);}return;}
 if(t.dataset&&t.dataset.dof&&D){D.o.fill=t.checked;dRedo();return;}
 if(t.dataset&&t.dataset.k==='cat'){const p=pp(t);if(p){p.cat=t.value;p.locked=true;}return;}
 if(D&&!D.demo&&(t.id==='dName'||t.id==='dCat')){const it=detItem();if(!it)return;
  if(t.id==='dName'){const nm=t.value.trim().slice(0,24);if(!nm||nm===it.name){t.value=it.name;return;}putItem(Object.assign({},it,{name:nm}));$('#dTitle').textContent=nm;$('#dMsg').textContent='已改名';}
  else{putItem(Object.assign({},it,{cat:t.value}));$('#dMsg').textContent=`已改成「${catName(t.value)}」`;}}});
document.addEventListener('dragover',e=>{const d=e.target.closest&&e.target.closest('#drop');if(d){e.preventDefault();d.classList.add('over');}});
document.addEventListener('dragleave',e=>{const d=e.target.closest&&e.target.closest('#drop');if(d)d.classList.remove('over');});
document.addEventListener('drop',e=>{const d=e.target.closest&&e.target.closest('#drop');if(d&&A){e.preventDefault();d.classList.remove('over');addFiles(e.dataTransfer.files);}});
addEventListener('hashchange',()=>{view=location.hash==='#calendar'?'calendar':'closet';render();});

/* ---------- boot: sign in with Google, then open this user's own closet ---------- */
function showApp(on){$('#login').hidden=on;$('#app').hidden=!on;}
async function doLogin(){const b=$('[data-login]'),m=$('#loginMsg');b.disabled=true;m.textContent='';
 try{await login();}catch(e){const c=(e&&e.code)||'unknown';const M={'auth/unauthorized-domain':`這個網址（${location.hostname}）還沒加進 Firebase 的授權網域：Firebase 主控台 → Authentication → 設定 → 授權網域 → 新增網域。`,'auth/operation-not-allowed':'Firebase 還沒開啟 Google 登入：Authentication → 登入方式 → 啟用 Google。','auth/invalid-api-key':'Firebase 的 API 金鑰不對：檢查 Vercel 的 VITE_FIREBASE_API_KEY，改完要重新部署。','auth/api-key-not-valid.-please-pass-a-valid-api-key.':'Firebase 的 API 金鑰不對：檢查 Vercel 的 VITE_FIREBASE_API_KEY，改完要重新部署。','auth/configuration-not-found':'Firebase 專案還沒啟用 Authentication，或 VITE_FIREBASE_PROJECT_ID / AUTH_DOMAIN 填錯。','auth/network-request-failed':'網路連不到 Google，請檢查網路後再試。','auth/internal-error':'Google 登入發生內部錯誤，通常是 Firebase 設定值填錯（authDomain / apiKey）。'};m.textContent=(M[c]||'登入沒有成功，請再試一次。')+`（錯誤代碼：${c}）`;console.error(e);}
 b.disabled=false;}
function setUserChip(){const c=$('#who');if(!c)return;c.textContent='';if(!user)return;
 if(user.photoURL&&/^https:\/\//.test(user.photoURL)){const i=new Image();i.src=user.photoURL;i.alt='';i.referrerPolicy='no-referrer';c.append(i);}
 const n=document.createElement('span');n.textContent=user.displayName||user.email||'';c.append(n);}
function boot(){
 if(!hasFirebase){showApp(true);ai=!!import.meta.env.VITE_TEST_AI;loadLocal();return;}
 showApp(false);
 watchAuth(u=>{
  if(u){if(user&&user.uid===u.uid)return;stopDb();user=u;ai=true;setUserChip();showApp(true);render();startDb(u.uid);}
  else{closeSheet(true);stopDb();user=null;ai=false;setUserChip();showApp(false);}
 });
}
boot();