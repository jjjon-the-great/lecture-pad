// Lecture Pad — PDF Reader, Library, Storage, Controls, Rosetta & Roadmap Engine
/* ---------- PDF reader ---------- */
let BOOK=null,bio=null,OUT=[];const bq=new Set(),near=new Set();let bBusy=false;
const isBook=()=>!!(lec&&lec.kind==='book');
const needW=()=>Math.min(3600,Math.max(1800,Math.round(W*scale*Math.max(2,window.devicePixelRatio||1)*1.25)));
function makeBookPage(i,ratio){
  const pw=document.createElement('div');pw.className='pw bkp';pw.dataset.i=i;
  const sh=document.createElement('div');sh.className='sheet bk';
  const ct=document.createElement('div');ct.className='ct';ct.dataset.n=i+1;ct.style.height=Math.round(W*ratio)+'px';
  const cv=document.createElement('canvas');cv.className='ink';
  sh.append(ct,cv);pw.append(sh);docEl.append(pw);
  const p={pw,sh,ct,cv,ctx:cv.getContext('2d'),strokes:[],texts:[],dirty:false,r:1,book:true,active:false,ratio,pc:null,pw0:0,txt:null};
  P[i]=p;attachInk(p,i);layout(i);return p;
}
async function activate(i,force){
  const p=P[i],doc=BOOK;if(!p||!doc)return;const need=needW();
  if(p.active&&!force&&p.pw0>=need*.87)return;
  const pg=await doc.getPage(i+1);if(BOOK!==doc||!P[i])return;
  const v1=pg.getViewport({scale:1}),ratio=v1.height/v1.width;
  if(Math.abs(ratio-p.ratio)>.002){p.ratio=ratio;p.ct.style.height=Math.round(W*ratio)+'px'}
  const vp=pg.getViewport({scale:need/v1.width}),c=document.createElement('canvas');c.width=Math.round(vp.width);c.height=Math.round(vp.height);
  const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);
  await pg.render({canvasContext:g,viewport:vp}).promise;if(BOOK!==doc||!P[i])return;
  if(p.pc){p.pc.width=0;p.pc.remove()}p.ct.append(c);p.pc=c;p.pw0=need;p.ct.classList.add('loaded');p.active=true;layout(i);
  try{pg.cleanup()}catch(e){}
}
function deactivate(i){const p=P[i];if(!p||!p.active)return;p.active=false;if(p.pc){p.pc.width=0;p.pc.height=0;p.pc.remove();p.pc=null}p.pw0=0;p.ct.classList.remove('loaded');p.cv.width=0;p.cv.height=0}
async function pump(){if(bBusy)return;bBusy=true;try{while(bq.size&&BOOK){const v=visiblePage(),i=[...bq].sort((a,b)=>Math.abs(a-v)-Math.abs(b-v))[0];bq.delete(i);try{await activate(i);if(!near.has(i))deactivate(i)}catch(e){console.warn(e)}}}finally{bBusy=false}}
function bookObserve(){if(bio)bio.disconnect();bio=new IntersectionObserver(es=>{for(const e of es){const i=+e.target.dataset.i;if(e.isIntersecting){near.add(i);bq.add(i)}else{near.delete(i);bq.delete(i);deactivate(i)}}pump()},{root:viewer,rootMargin:'1400px 0px'});P.forEach(p=>bio.observe(p.pw))}
async function snapBook(i,sc){
  const p=P[i];if(!p.pc)await activate(i,true);if(!p.pc)throw new Error('page');
  const h=Math.round(W*p.ratio),c=document.createElement('canvas');c.width=Math.round(W*sc);c.height=Math.round(h*sc);
  const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(p.pc,0,0,c.width,c.height);
  g.setTransform(sc,0,0,sc,0,0);
  for(const t of p.texts){if(!t.t.trim())continue;g.font='16px Assistant,Arial,sans-serif';const lines=[];
    for(const para of t.t.split('\n')){let ln='';for(const w of para.split(' ')){const tr=ln?ln+' '+w:w;if(g.measureText(tr).width>t.w-16&&ln){lines.push(ln);ln=w}else ln=tr}lines.push(ln)}
    const isR=dirOf(t.t)==='rtl';g.fillStyle='rgba(255,255,255,.9)';g.fillRect(t.x,t.y,t.w,lines.length*24+10);g.fillStyle=t.c;g.textBaseline='top';g.direction=isR?'rtl':'ltr';g.textAlign=isR?'right':'left';
    lines.forEach((l,k)=>g.fillText(l,isR?t.x+t.w-8:t.x+8,t.y+6+k*24));g.textAlign='left';g.direction='ltr'}
  g.globalCompositeOperation='multiply';for(const s of p.strokes)drawStroke(g,s);return c;
}
async function bookText(i){const p=P[i];if(p.txt!=null)return p.txt;try{const pg=await BOOK.getPage(i+1),tc=await pg.getTextContent();p.txt=tc.items.map(it=>(it.str||'')+(it.hasEOL?'\n':' ')).join('').replace(/[ \t]+\n/g,'\n').trim()}catch(e){p.txt=''}return p.txt}
function updAnn(i){const p=P[i];if(!p||!isBook())return;const has=!!(p.strokes.length||p.texts.length),a=new Set(lec.annotated||[]);if(a.has(i)===has)return;if(has)a.add(i);else a.delete(i);lec.annotated=[...a].sort((x,y)=>x-y);saveCurSoon()}
let navT={n:0,t:0};const curPage=()=>(pgAnim.raf||Date.now()-navT.t<250)?navT.n-1:visiblePage();
/* page jumps: our own glide, so repeated presses keep moving instead of restarting */
const pgAnim={raf:0,from:0,to:0,t0:0,dur:0,v:0,
  go(to){const vw=viewer,cur=vw.scrollTop,vh=vw.clientHeight,max=Math.max(0,vw.scrollHeight-vw.clientHeight);to=Math.max(0,Math.min(max,to));
    if(Math.abs(to-cur)>vh*2.5){vw.scrollTop=to-Math.sign(to-cur)*vh*.9}
    this.from=vw.scrollTop;this.to=to;this.t0=performance.now()-16;this.dur=Math.max(240,Math.min(420,Math.abs(to-this.from)*.32));
    if(!this.raf)this.raf=requestAnimationFrame(t=>this.step(t))},
  step(t){const k=Math.max(0,Math.min(1,(t-this.t0)/this.dur)),e=1-Math.pow(1-k,3);viewer.scrollTop=this.from+(this.to-this.from)*e;
    if(k<1)this.raf=requestAnimationFrame(t2=>this.step(t2));else this.raf=0},
  stop(){if(this.raf)cancelAnimationFrame(this.raf);this.raf=0}};
viewer.addEventListener('wheel',()=>pgAnim.stop(),{passive:true});
viewer.addEventListener('pointerdown',()=>pgAnim.stop(),true);
function goToPage(n,instant){if(!lec||!P.length)return;n=Math.max(1,Math.min(P.length,n|0));navT={n,t:instant?0:Date.now()};jk.stop();fling.stop();const p=P[n-1];if(!p)return;const top=p.pw.offsetTop-12;if(instant){pgAnim.stop();viewer.scrollTop=top}else pgAnim.go(top);$('#pgIn').value=n}
let bnT=null;viewer.addEventListener('scroll',()=>{if(!lec||bnT)return;bnT=setTimeout(()=>{bnT=null;if(!lec||!P.length)return;const v=visiblePage();if(document.activeElement!==$('#pgIn'))$('#pgIn').value=v+1;if(isBook()&&lec.lastPage!==v){lec.lastPage=v;saveCurSoon()}},150)},{passive:true});
function updPgTot(){if(!lec)return;$('#pgTot').textContent='/ '+P.length;if(document.activeElement!==$('#pgIn'))$('#pgIn').value=P.length?visiblePage()+1:''}
$('#pgIn').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();goToPage(parseInt(e.target.value,10)||1);viewer.focus({preventScroll:true})}else if(e.key==='Escape'){e.preventDefault();e.target.value=visiblePage()+1;viewer.focus({preventScroll:true})}});
$('#pgIn').addEventListener('focus',e=>{const t=e.target;setTimeout(()=>{if(document.activeElement===t&&!/^\d$/.test(t.value))t.select()},0)});
$('#pgPrev').onclick=()=>goToPage(curPage());$('#pgNext').onclick=()=>goToPage(curPage()+2);
async function renderOutline(){
  const box=$('#bookToc'),doc=BOOK;box.innerHTML='<p class="mut">Loading table of contents…</p>';OUT=[];
  let o=null;try{o=await doc.getOutline()}catch(e){}if(BOOK!==doc)return;
  if(!o||!o.length){box.innerHTML='<p class="mut">No embedded outline in this PDF — jump to any page above.</p>';return}
  const walk=(items,d)=>{for(const it of items){if(OUT.length>=800)return;OUT.push({t:String(it.title||'').trim()||'—',dest:it.dest,d});if(it.items&&it.items.length&&d<4)walk(it.items,d+1)}};walk(o,0);
  if(!Array.isArray(lec.tocCol))lec.tocCol=OUT.map((x,k)=>OUT[k+1]&&OUT[k+1].d>x.d?k:-1).filter(k=>k>=0);
  drawOutline();
}
const CHEV='<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>';
function drawOutline(){
  const box=$('#bookToc');if(!OUT.length||!isBook())return;
  if(!Array.isArray(lec.tocCol))lec.tocCol=OUT.map((x,k)=>OUT[k+1]&&OUT[k+1].d>x.d?k:-1).filter(k=>k>=0);
  const col=new Set(lec.tocCol);let html='',hide=Infinity;
  OUT.forEach((x,k)=>{if(x.d>hide)return;hide=Infinity;const kids=!!(OUT[k+1]&&OUT[k+1].d>x.d),closed=kids&&col.has(k);if(closed)hide=x.d;
    html+='<div class="orow" style="padding-inline-start:'+(x.d*14)+'px">'+(kids?'<button class="oc" data-c="'+k+'" aria-expanded="'+!closed+'" aria-label="'+(closed?'Expand':'Collapse')+' '+esc(x.t)+'">'+CHEV+'</button>':'<span class="oc sp"></span>')+'<button class="ot d'+x.d+'" data-o="'+k+'">'+esc(x.t)+'</button></div>'});
  box.innerHTML=html;
}
function setCollapsed(ks){lec.tocCol=ks;drawOutline();saveCurSoon()}
$('#ocAll').onclick=()=>{if(isBook())setCollapsed(OUT.map((x,k)=>OUT[k+1]&&OUT[k+1].d>x.d?k:-1).filter(k=>k>=0))};
$('#oeAll').onclick=()=>{if(isBook())setCollapsed([])};
$('#bookToc').addEventListener('click',async e=>{const tg=e.target.closest('[data-c]');if(tg&&isBook()){const k=+tg.dataset.c,c=new Set(lec.tocCol||[]);if(c.has(k))c.delete(k);else c.add(k);setCollapsed([...c]);return}
  const b=e.target.closest('[data-o]');if(!b||!BOOK)return;const it=OUT[+b.dataset.o];if(!it)return;
  try{let d=it.dest;if(typeof d==='string')d=await BOOK.getDestination(d);if(!d)return;const ref=d[0];const idx=typeof ref==='number'?ref:await BOOK.getPageIndex(ref);goToPage(idx+1);$('#toc').classList.remove('open')}catch(err){console.warn(err)}});
async function openBook(b,doc){
  status('Opening "'+clip(b.title,45)+'"…',true);
  try{
    if(!doc){let data=null;
      if(LOCAL_AGY&&b.studioPdfUrl){try{const r=await fetch(b.studioPdfUrl);if(r.ok)data=new Uint8Array(await r.arrayBuffer())}catch(e){console.warn(e)}}
      if(!data&&LOCAL_AGY&&b.diskPdf){try{const r=await fetch('/api/store/book-pdf/'+encodeURIComponent(b.id));if(r.ok)data=new Uint8Array(await r.arrayBuffer())}catch(e){console.warn(e)}}
      if(!data&&b.asset){try{const r=await fetch('/_blob/'+b.asset);if(r.ok)data=new Uint8Array(await r.arrayBuffer())}catch(e){console.warn(e)}}
      if(!data&&b.local){try{const bl=await idb.get(b.id);if(bl)data=new Uint8Array(await bl.arrayBuffer())}catch(e){}}
      if(!data){status(b.local?'This PDF was stored in another browser. Please re-add it.':'Could not load PDF file.',false);return}
      doc=await openPdfData(data)}
  }catch(e){console.warn(e);status('Could not open PDF file.',false);return}
  if(BOOK&&BOOK!==doc)try{BOOK.destroy()}catch(e){}
  BOOK=doc;lec=b;b.n=doc.numPages;b.chat=b.chat||[];b.annotated=b.annotated||[];
  document.body.classList.remove('home');document.body.classList.add('bookmode');$('#home').hidden=true;L=LBL.en;
  stopPrefetch();if(chatOp)chatOp.stop();P.forEach(p=>p.ro&&p.ro.disconnect());docEl.innerHTML='';P=[];resetTree();updUndo();
  const defBM=LOCAL_AGY?'gemini-4-neon-medium':'claude-sonnet-5-5';
  $('#chatModel').value=MODELS.some(m=>m[0]===b.mChat)?b.mChat:defBM;renderChat();
  let ratio=1.414;try{const p1=await doc.getPage(1),v=p1.getViewport({scale:1});ratio=v.height/v.width}catch(e){}
  for(let i=0;i<b.n;i++)makeBookPage(i,ratio);
  active=Math.min(b.n-1,b.lastPage||0);$('#pgTot').textContent='/ '+b.n;
  renderToc();relayout();bookObserve();
  const id=b.id;b.annotated.forEach(i=>store.getInk(id,i).then(v=>{if(v&&lec===b&&P[i]){P[i].strokes=v.s||[];P[i].texts=v.t||[];P[i].dirty=!!v.d;redraw(i);renderTexts(i)}}).catch(()=>{}));
  requestAnimationFrame(()=>goToPage((b.lastPage||0)+1,true));
  status('');saveCur(b);
}
function closeBook(){if(bio){bio.disconnect();bio=null}bq.clear();near.clear();if(BOOK){try{BOOK.destroy()}catch(e){}BOOK=null}OUT=[];$('#bookToc').innerHTML='';document.body.classList.remove('bookmode')}
/* ---------- home: library of PDFs ---------- */
let BOOKS=[],BOOK_VIEW='smart';
try{BOOK_VIEW=localStorage.getItem('lecpad:bview')||'smart'}catch(e){}
const DEFAULT_OPEN_SHELVES=['continue_reading','active_research','lecture_studios','core_books','recent_drops'];
let OPEN_GRPS=new Set(DEFAULT_OPEN_SHELVES);
try{const sv=JSON.parse(localStorage.getItem('lecpad:openGrps')||'null');if(Array.isArray(sv))OPEN_GRPS=new Set(sv)}catch(e){}
const saveOpenGrps=()=>{try{localStorage.setItem('lecpad:openGrps',JSON.stringify([...OPEN_GRPS]))}catch(e){}};
function syncViewBtns(){
  $('#bvSmart').setAttribute('aria-pressed',BOOK_VIEW==='smart');
  $('#bvTree').setAttribute('aria-pressed',BOOK_VIEW==='tree');
}
syncViewBtns();
$('#bvSmart').onclick=()=>{BOOK_VIEW='smart';try{localStorage.setItem('lecpad:bview','smart')}catch(e){}syncViewBtns();drawBooks()};
$('#bvTree').onclick=()=>{BOOK_VIEW='tree';try{localStorage.setItem('lecpad:bview','tree')}catch(e){}syncViewBtns();drawBooks()};
$('#bvExpAll').onclick=()=>{
  document.querySelectorAll('#books [data-grp]').forEach(el=>OPEN_GRPS.add(el.dataset.grp));
  saveOpenGrps();drawBooks();
};
$('#bvColAll').onclick=()=>{OPEN_GRPS.clear();saveOpenGrps();drawBooks()};

async function renderBooks(){
  await store.ready;let list=[];try{list=await store.listBooks()}catch(e){}
  if(!document.body.classList.contains('home'))return;BOOKS=list;
  $('#bookCount').textContent=list.length?'· '+list.length:'';
  $('#bookQ').hidden=list.length<=3;
  $('#bookViews').hidden=list.length<=3;
  const as=await cu('assets');
  $('#bookNote').innerHTML=store.disk?'<p class="mut">Auto-indexed from <code>~/Documents</code> (strictly read-only; annotations save to <code>lecture_pad/data/</code>).</p>':!store.db?'<p class="mut">Files and annotations are stored in this browser.</p>':!as?'<p class="mut">PDFs stored locally; annotations synced.</p>':'';
  drawBooks();
}
function renderBookCard(b,showPath){
  const n=b.n||0,at=(b.lastPage||0)+1,pc=n?Math.round(100*at/n):0,an=(b.annotated||[]).length;
  return '<div class="li bkc"><div><b>'+esc(b.title)+(b.studioBook?'<span class="st-badge">🎓 Studio</span>':'')+(b.roadmapScope?'<span class="st-badge">🗺️ Roadmap</span>':'')+'</b>'+
    (showPath&&b.folderPath?'<div class="fpath">📂 '+esc(b.folderPath)+'</div>':'')+
    '<div class="meta">'+n+' pp. · p. '+at+(an?' · ✍️ ink on '+an+' pp.':'')+' · '+esc(new Date(b.updated||0).toLocaleDateString('en-GB'))+'</div></div>'+
    (at>1||an?'<div class="pbar" aria-hidden="true"><i style="width:'+pc+'%"></i></div>':'')+
    '<div class="acts"><button class="btn" data-bopen="'+esc(b.id)+'">'+(b.lastPage||an?'Resume':'Open')+'</button>'+
    (b.studioPdfUrl?'<button class="btn sec" data-buse="'+esc(b.id)+'" title="Attach this PDF as source material in the Lecture Composer">🎓 To Lecture</button>':'')+
    '<button class="delb" data-bdel="'+esc(b.id)+'" data-t="'+esc(b.title)+'" data-n="'+n+'" aria-label="Hide '+esc(b.title)+'">'+(b.docBook||b.studioBook?'Hide…':'Delete…')+'</button></div></div>';
}
function buildFolderTree(list){
  const root={name:'',path:'',books:[],kids:new Map(),total:0};
  for(const b of list){
    const fp=(b.folderPath||'').trim();
    const segs=fp?fp.split('/').filter(Boolean):['(Documents Root)'];
    let cur=root;cur.total++;
    let acc='';
    for(const seg of segs){
      acc=acc?acc+'/'+seg:seg;
      if(!cur.kids.has(seg))cur.kids.set(seg,{name:seg,path:'tree:'+acc,books:[],kids:new Map(),total:0});
      cur=cur.kids.get(seg);cur.total++;
    }
    cur.books.push(b);
  }
  return root;
}
function renderTreeNode(node,forceOpen,depth){
  const open=forceOpen||OPEN_GRPS.has(node.path)||(depth===0&&node.name==='math-hw'&&OPEN_GRPS.size===DEFAULT_OPEN_SHELVES.length);
  const kidsHtml=[...node.kids.values()].sort((a,b)=>a.name.localeCompare(b.name)).map(k=>renderTreeNode(k,forceOpen,depth+1)).join('');
  const booksHtml=node.books.slice().sort((a,b)=>(b.updated||0)-(a.updated||0)).map(b=>renderBookCard(b,false)).join('');
  return '<div class="grp'+(open?'':' closed')+'" data-grp="'+esc(node.path)+'">'+
    '<button type="button" class="grp-h" data-gtog="'+esc(node.path)+'"><span class="arw">▼</span><span>📁 <span>'+esc(node.name)+'</span></span><span class="cnt">'+node.total+'</span></button>'+
    '<div class="grp-b">'+(kidsHtml?'<div class="fsub">'+kidsHtml+'</div>':'')+booksHtml+'</div></div>';
}
function drawBooks(){
  const box=$('#books'),q=$('#bookQ').value.trim().toLowerCase();
  if(!BOOKS.length){box.innerHTML='<p class="mut lib-empty">No PDFs in library yet.</p>';return}
  const list=q?BOOKS.filter(b=>(String(b.title||'')+' '+String(b.name||'')+' '+String(b.relPath||'')+' '+String(b.folderPath||'')).toLowerCase().includes(q)):BOOKS;
  if(!list.length){box.innerHTML='<p class="mut lib-empty">No matching PDF or folder.</p>';return}
  const forceOpen=q.length>0;
  if(BOOK_VIEW==='tree'){
    const tree=buildFolderTree(list);
    box.innerHTML=[...tree.kids.values()].sort((a,b)=>b.total-a.total).map(n=>renderTreeNode(n,forceOpen,0)).join('');
    return;
  }
  const groups=[];
  const touched=list.filter(b=>b.userTouched||(b.annotated&&b.annotated.length));
  if(touched.length&&!q){
    groups.push({id:'continue_reading',label:'✍️ Continue Reading & Annotated',books:touched.slice().sort((a,b)=>(b.updated||0)-(a.updated||0))});
  }
  const byShelf=new Map();
  for(const b of list){
    const sid=b.shelfId||'other_docs',lbl=b.shelfLabel||'📄 Other Documents',rk=b.shelfRank||99;
    if(!byShelf.has(sid))byShelf.set(sid,{id:sid,label:lbl,rank:rk,books:[]});
    byShelf.get(sid).books.push(b);
  }
  [...byShelf.values()].sort((a,b)=>a.rank-b.rank).forEach(g=>groups.push(g));
  box.innerHTML=groups.map(g=>{
    const open=forceOpen||OPEN_GRPS.has(g.id);
    return '<div class="grp'+(open?'':' closed')+'" data-grp="'+esc(g.id)+'">'+
      '<button type="button" class="grp-h" data-gtog="'+esc(g.id)+'"><span class="arw">▼</span><span>'+esc(g.label)+'</span><span class="cnt">'+g.books.length+'</span></button>'+
      '<div class="grp-b">'+g.books.map(b=>renderBookCard(b,true)).join('')+'</div></div>';
  }).join('');
}
$('#bookQ').addEventListener('input',drawBooks);
$('#books').addEventListener('click',async e=>{
  const tog=e.target.closest('[data-gtog]');
  if(tog){
    const k=tog.dataset.gtog;
    if(OPEN_GRPS.has(k))OPEN_GRPS.delete(k);else OPEN_GRPS.add(k);
    saveOpenGrps();drawBooks();return;
  }
  const useBtn=e.target.closest('[data-buse]');
  if(useBtn){
    const b=BOOKS.find(x=>x.id===useBtn.dataset.buse)||await store.getBook(useBtn.dataset.buse).catch(()=>null);
    if(!b||!b.studioPdfUrl)return;
    status('Attaching "'+clip(b.title,40)+'" to Lecture Composer…',true);
    try{
      const r=await fetch(b.studioPdfUrl);if(!r.ok)throw new Error('fetch');
      const bl=await r.blob();
      const f=new File([bl],b.name||(b.title+'.pdf'),{type:'application/pdf'});
      await addRefs([f]);
      if(!$('#topic').value.trim())$('#topic').value=b.title.replace(/\s*—\s*.+$/,'');
      $('#topic').scrollIntoView({behavior:'smooth',block:'center'});
      $('#topic').focus();
      status('Attached to Lecture Composer! Pick duration and click "Start Lecture".',false);
    }catch(err){status('Could not attach PDF.',false)}
    return;
  }
  const o=e.target.closest('[data-bopen]'),d=e.target.closest('[data-bdel]');
  if(o){const b=BOOKS.find(x=>x.id===o.dataset.bopen)||await store.getBook(o.dataset.bopen).catch(()=>null);if(!b){status('PDF not found.',false);return}openBook(b);return}
  if(d)openDel(d.dataset.bdel,d.dataset.t,+d.dataset.n,'book');
});
async function addBook(f){
  if(!f)return;if(!/pdf/i.test(f.type||'')&&!/\.pdf$/i.test(f.name||'')){status('Only PDF files can be added to the library.',false);return}
  status('Reading PDF…',true);
  let buf,doc;try{buf=new Uint8Array(await f.arrayBuffer());doc=await openPdfData(buf)}catch(e){console.warn(e);status('Could not open PDF file.',false);return}
  let title=(f.name||'Document').replace(/\.pdf$/i,'');try{const m=await doc.getMetadata();const t=m&&m.info&&String(m.info.Title||'').trim();if(t&&t.length>2&&!/^untitled|^microsoft word/i.test(t))title=t}catch(e){}
  const b={id:'b_'+uid(),kind:'book',title:clip(title,160),name:f.name||'',n:doc.numPages,size:f.size,lastPage:0,annotated:[],chat:[],created:Date.now(),lang:'en'};
  status('Saving PDF…',true);
  await store.ready;let ok=false;
  if(LOCAL_AGY){try{const r=await fetch('/api/store/book-pdf/'+encodeURIComponent(b.id),{method:'PUT',headers:{'Content-Type':'application/pdf'},body:buf});if(r.ok){b.diskPdf=true;ok=true}}catch(e){console.warn('disk pdf upload',e)}}
  const as=!ok?await cu('assets'):null;
  if(!ok&&as&&store.db&&f.size<=20*1024*1024){try{const r=await as.upload(f,{type:'application/pdf'});b.asset=r.id;ok=true}catch(e){console.warn('asset upload',e)}}
  if(!ok){try{await idb.put(b.id,new Blob([buf],{type:'application/pdf'}));b.local=true;ok=true}catch(e){console.warn(e)}}
  await store.putBook(b).catch(saveErr);
  if(!ok)status('Opened temporarily (could not persist file).',false);
  openBook(b,doc);
}
$('#bookIn').onchange=e=>{const f=e.target.files&&e.target.files[0];e.target.value='';addBook(f)};
{const bd=$('#bdrop');bd.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('#bookIn').click()}});
 bd.addEventListener('dragover',e=>{e.preventDefault();bd.classList.add('over')});bd.addEventListener('dragleave',()=>bd.classList.remove('over'));
 bd.addEventListener('drop',e=>{e.preventDefault();bd.classList.remove('over');addBook(e.dataTransfer.files&&e.dataTransfer.files[0])});}
let libTab='road';try{libTab=localStorage.getItem('lecpad:tab')||'road';if(!['road','lec','book'].includes(libTab))libTab='road'}catch(e){}
function setTab(t){
  libTab=t;
  $('#tabRoad').setAttribute('aria-selected',t==='road');
  $('#tabLec').setAttribute('aria-selected',t==='lec');
  $('#tabBook').setAttribute('aria-selected',t==='book');
  $('#roadSec').hidden=t!=='road';
  $('#lecSec').hidden=t!=='lec';
  $('#bookSec').hidden=t!=='book';
  try{localStorage.setItem('lecpad:tab',t)}catch(e){}
  if(t==='road'&&typeof centerRoadmapOnActive==='function')requestAnimationFrame(()=>centerRoadmapOnActive(false));
}
$('#tabRoad').onclick=()=>setTab('road');$('#tabLec').onclick=()=>setTab('lec');$('#tabBook').onclick=()=>setTab('book');setTab(libTab);

/* ---------- views ---------- */
function openUI(){
  closeBook();
  document.body.classList.remove('home');$('#home').hidden=true;L=LBL[lec.lang]||LBL.en;
  const defM=LOCAL_AGY?'gemini-4-carbon-medium':'claude-sonnet-5-5';
  if(!lec.mTeach||!MODELS.some(m=>m[0]===lec.mTeach))lec.mTeach=defM;
  $('#popModel').value=lec.mTeach;$('#tocModel').value=lec.mTeach;$('#tocEff').value=lec.effort||'';$('#tocSetNote').textContent='';
  $('#rosBtn').disabled=!(lec.rosetta||lec.hasRosettaPdf||lec.conventions||lec.runningExample);
  if($('#tocDoneBtn'))$('#tocDoneBtn').textContent=lec.done?'↺ Reopen Lecture (Completed)':'✓ Mark Completed';
  updRevealBtn();renderTocRoadmap();if(typeof renderTocLiterature==='function')renderTocLiterature();
  stopPrefetch();if(chatOp)chatOp.stop();P.forEach(p=>p.ro&&p.ro.disconnect());docEl.innerHTML='';P=[];resetTree();updUndo();
  const defChat=LOCAL_AGY?'gemini-4-neon-medium':lec.mTeach;
  lec.chat=lec.chat||[];$('#chatModel').value=MODELS.some(m=>m[0]===lec.mChat)?lec.mChat:defChat;renderChat();if(typeof abortBeatPrefetch==='function')abortBeatPrefetch();if(typeof refreshBeatIndex==='function')refreshBeatIndex();
  lec.pages.forEach((pg,i)=>makePage(i));$('#aheadChk').checked=lec.ahead!==false;active=Math.max(0,P.length-1);
  renderToc();relayout();viewer.scrollTop=0;
  const id=lec.id;
  lec.pages.forEach((pg,i)=>store.getInk(id,i).then(v=>{if(v&&lec&&lec.id===id&&P[i]){P[i].strokes=v.s||[];P[i].texts=v.t||[];P[i].dirty=!!v.d;redraw(i);renderTexts(i)}}).catch(()=>{}));
  requestAnimationFrame(()=>{const last=P[P.length-1];if(last)last.pw.scrollIntoView({block:'start'})});
  setTool('hand');
  if(window.innerWidth>1020)toggleChat(true);
  // Automatically pre-fetch the next page in the background while reading
  if(lec.ahead!==false&&!lec.done&&!lec.blankMode&&lec.pages.length){
    sampleP.then(()=>{if(lec&&lec.id===id)setTimeout(()=>{if(lec&&lec.id===id)warmUp()},900)});
  }
}
function goHome(){
  if(busy)busy.stop();if(chatOp)chatOp.stop();stopPrefetch();$('#pop').hidden=true;
  deliveredInSession=false;
  if(typeof closeSplitPdf==='function')closeSplitPdf();
  if(isBook()){lec.lastPage=visiblePage();saveCur(lec)}closeBook();
  lec=null;P.forEach(p=>p.ro&&p.ro.disconnect());docEl.innerHTML='';P=[];resetTree();updUndo();toggleTree(false);
  document.body.classList.add('home');$('#home').hidden=false;$('#toc').classList.remove('open');viewer.scrollTop=0;renderRoadmap();renderLib();renderBooks();
}
function renderToc(){
  if(!lec)return;
  updPgTot();
  if(isBook()){$('#tocTitle').textContent=lec.title;$('#tocMeta').textContent=lec.n+' pages'+(lec.local?' · Stored in browser':'');renderOutline();return}
  const cur=lec.pages.length?lec.pages[lec.pages.length-1].part||1:1;
  $('#tocTitle').innerHTML=renderInlineMath(lec.title);
  typeset($('#tocTitle'));
  $('#tocMeta').textContent=lec.pages.length+' pages'+(lec.minutes?' of ~'+plan(lec.minutes).pages+' · '+durTxt(lec.minutes):'')+(lec.researchMode?' · 🔬 Research Pad':'')+(lec.done?' · Completed':'')+' · '+mName(lec.mTeach);
  let lastGrp='',partsHtml='';
  lec.outline.parts.forEach((x,k)=>{
    const n=k+1,st=lec.done||n<cur?'done':n===cur?'cur':'',first=lec.pages.findIndex(p=>(p.part||1)===n);
    const partPages=lec.pages.filter(p=>(p.part||1)===n);
    const sbCnt=partPages.filter(p=>p.kind==='clarify').length;
    const coreCnt=partPages.length-sbCnt;
    const pips=(coreCnt||sbCnt||st==='done')
      ?'<span class="toc-pips">'+(st==='done'?'<span class="pip-done" title="Mastered / Completed">✓</span>':(coreCnt?'<span class="pip-core" title="'+coreCnt+' core page(s)"></span>':''))+(sbCnt?'<span class="pip-sb" title="'+sbCnt+' Side-Board / On-the-spot slide(s)">✦'+sbCnt+'</span>':'')+'</span>'
      :'';
    const grp=(x.group||'').trim();
    if(grp&&grp!==lastGrp){lastGrp=grp;partsHtml+='<li class="pgrp">'+renderInlineMath(grp)+'</li>'}
    const badge=x.code||String(n);
    partsHtml+='<li class="'+st+'"><button data-go="'+first+'"'+(first<0?' disabled':'')+'><span class="n" style="width:auto;min-width:26px;padding:0 5px;border-radius:99px;font-size:11.5px">'+esc(badge)+'</span><span><b>'+renderInlineMath(x.title)+pips+'</b><small>'+renderInlineMath(x.summary)+'</small></span></button></li>';
  });
  $('#parts').innerHTML=partsHtml;
  typeset($('#parts'));
}
$('#parts').onclick=e=>{const b=e.target.closest('[data-go]');if(!b||b.disabled)return;const p=P[+b.dataset.go];if(p)p.pw.scrollIntoView({behavior:'smooth',block:'start'});$('#toc').classList.remove('open')};
let LIB=[];
let showDoneLecs=false;
try{showDoneLecs=localStorage.getItem('lecpad:showDone')==='1'}catch(e){}
if($('#showDoneChk'))$('#showDoneChk').checked=showDoneLecs;
async function toggleLecDone(id){
  const full=await store.getLec(id).catch(()=>null);
  if(!full){status('Could not update lecture.',false);return}
  full.done=!full.done;
  full.updated=Date.now();
  await store.putLec(full).catch(saveErr);
  if(lec&&lec.id===id){
    lec.done=full.done;
    if($('#tocDoneBtn'))$('#tocDoneBtn').textContent=lec.done?'↺ Reopen Lecture (Completed)':'✓ Mark Completed';
  }
  status(full.done?'Marked "'+clip(latexToUnicode(full.title),40)+'" as completed!':'Reopened "'+clip(latexToUnicode(full.title),40)+'"',false);
  if(document.body.classList.contains('home'))renderLib();
}
async function renderLib(){
  await store.ready;
  let list=[];try{list=await store.list()}catch(e){}
  if(!document.body.classList.contains('home'))return;
  LIB=list;
  $('#libNote').innerHTML=store.db?'':'<p class="mut">Lectures are stored in this browser.</p>';
  const activeCnt=list.filter(x=>!x.done).length,doneCnt=list.length-activeCnt;
  $('#libCount').textContent=activeCnt?'· '+activeCnt:(list.length?'· 0':'');
  if($('#doneCnt'))$('#doneCnt').textContent=doneCnt;
  $('#libQ').hidden=list.length<=4;
  drawLib();
}
function branchLecture(l){
  if(!l)return;
  if(!document.body.classList.contains('home'))goHome();
  const vg=l.versionGroup||l.roadmapNodeId||l.studioSlug||l.id;
  const siblings=(LIB||[]).filter(x=>(x.versionGroup||x.roadmapNodeId||x.studioSlug||x.id)===vg);
  const nextV=siblings.reduce((m,x)=>Math.max(m,+(x.versionNumber||1)),1)+1;
  $('#topic').value=latexToUnicode(l.topic||l.title||'');
  const existingTopics=(l.topics||'').trim()||((l.outline&&l.outline.parts||[]).map(p=>latexToUnicode(p.title)).join('\n'));
  $('#topics').value=existingTopics;
  $('#bg').value=l.bg||'';
  $('#verGroup').value=vg;
  $('#linkedNodeId').value=l.roadmapNodeId||'';
  $('#resModeChk').checked=!!l.researchMode;
  $('#verNote').value='';
  $('#verNote').placeholder='e.g., v'+nextV+' — New angle, tighter pacing, or different examples';
  $('#formHeading').textContent='🔀 New Version (v'+nextV+') of "'+clip(latexToUnicode(l.title),38)+'"';
  durHint();
  $('#verNote').scrollIntoView({behavior:'smooth',block:'center'});
  $('#verNote').focus();
  status('Ready to compose v'+nextV+' — existing version stays 100% intact!',false);
}
function findRoadmapNodeForLec(l){
  if(!l||!ROADMAP||!Array.isArray(ROADMAP.nodes))return null;
  return ROADMAP.nodes.find(n=>(l.roadmapNodeId&&n.id===l.roadmapNodeId)||(l.studioSlug&&n.linkedStudioSlug===l.studioSlug)||(Array.isArray(n.linkedLectures)&&n.linkedLectures.some(w=>w.id===l.id)))||null;
}
function renderLecCard(l){
  const pg=Array.isArray(l.pages)?l.pages:[],qLen=Array.isArray(l.prebuiltQueue)?l.prebuiltQueue.length:0,np=(l.outline&&l.outline.parts||[]).length,at=pg.reduce((m,p)=>Math.max(m,p.part||1),0),pc=l.done?100:np?Math.round(100*Math.max(0,at-1)/np+100/np*.5):0;
  const vNum=+(l.versionNumber||1),vBadge='<span class="ver-pill">v'+vNum+(l.versionNote?' · '+esc(clip(l.versionNote,28)):'')+'</span>';
  const rmNode=findRoadmapNodeForLec(l);
  const rmId=(rmNode&&rmNode.id)||l.roadmapNodeId||'';
  const rmBadge=rmId?'<span class="ver-pill" style="background:rgba(91,127,38,.22);color:var(--accT);border-color:var(--acc)" title="'+(rmNode?esc('Roadmap '+rmNode.id+': '+latexToUnicode(rmNode.title)):'Linked to roadmap.md')+'">🗺️ '+esc(rmId)+'</span>':'';
  return '<div class="li"><div><b>'+renderInlineMath(l.title)+vBadge+rmBadge+(l.studioSlug?'<span class="st-badge">🎓 Synced Studio</span>':'')+(l.blankMode?'<span class="st-badge">📝 Blank Lecture</span>':'')+(l.researchMode?'<span class="st-badge">🔬 Research Pad</span>':'')+(l.done?'<span class="ver-pill">✓ Completed</span>':'')+'</b><div class="meta">'+pg.length+' pages'+(qLen?' (+'+qLen+' pre-built slides queued)':'')+' · Section '+at+' of '+np+(l.minutes?' · '+esc(durTxt(l.minutes)):'')+(l.done?' · Completed':'')+' · '+esc(new Date(l.updated||0).toLocaleDateString('en-GB'))+'</div></div><div class="pbar" aria-hidden="true"><i style="width:'+pc+'%"></i></div><div class="acts"><button class="btn" data-open="'+esc(l.id)+'">'+(l.done?'Open':'Resume')+'</button><button class="btn sec" data-done="'+esc(l.id)+'" title="'+(l.done?'Move back to active lectures':'Mark completed and hide from active list')+'">'+(l.done?'↺ Reopen':'✓ Complete')+'</button><button class="btn sec" data-branch="'+esc(l.id)+'" title="Re-generate with new guidelines while keeping this version">🔀 New Version</button><button class="delb" data-del="'+esc(l.id)+'" data-t="'+esc(latexToUnicode(l.title))+'" data-n="'+pg.length+'" aria-label="Delete '+esc(latexToUnicode(l.title))+'">Delete…</button></div></div>';
}
function drawLib(){
  const box=$('#lib'),q=$('#libQ').value.trim().toLowerCase();
  if(!LIB.length){box.innerHTML='<p class="mut lib-empty">No lectures yet — start one on the left or launch from the Roadmap tab.</p>';return}
  const vis=showDoneLecs?LIB:LIB.filter(l=>!l.done);
  const list=q?vis.filter(l=>(String(l.title||'')+' '+String(l.topic||'')+' '+String(l.versionNote||'')).toLowerCase().includes(q)):vis;
  if(!list.length){
    box.innerHTML=vis.length?'<p class="mut lib-empty">No matching lectures.</p>':'<p class="mut lib-empty">All lectures are marked completed! Tick "Show completed" above to view them.</p>';
    return;
  }
  // Group lectures that share a versionGroup so v1/v2/v3 appear cleanly together
  const groups=new Map();
  for(const l of list){
    const key=l.versionGroup||l.roadmapNodeId||l.studioSlug||l.id;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(l);
  }
  box.innerHTML=[...groups.values()].map(arr=>{
    arr.sort((a,b)=>(b.versionNumber||1)-(a.versionNumber||1)||(b.updated||0)-(a.updated||0));
    if(arr.length===1)return renderLecCard(arr[0]);
    const headTitle=arr[arr.length-1].title||arr[0].title;
    return '<div class="ver-grp"><div class="ver-grp-h"><span>📚 '+renderInlineMath(headTitle)+'</span><span class="ver-pill">'+arr.length+' versions</span></div>'+arr.map(renderLecCard).join('')+'</div>';
  }).join('');
  typeset(box);
}
$('#libQ').addEventListener('input',drawLib);
if($('#showDoneChk'))$('#showDoneChk').onchange=e=>{showDoneLecs=e.target.checked;try{localStorage.setItem('lecpad:showDone',showDoneLecs?'1':'0')}catch(err){}drawLib()};
$('#lib').onclick=async e=>{
  const dn=e.target.closest('[data-done]');
  if(dn){toggleLecDone(dn.dataset.done);return}
  const br=e.target.closest('[data-branch]');
  if(br){const l=LIB.find(x=>x.id===br.dataset.branch)||await store.getLec(br.dataset.branch).catch(()=>null);if(l)branchLecture(l);return}
  const o=e.target.closest('[data-open]'),d=e.target.closest('[data-del]');
  if(o){const l=await store.getLec(o.dataset.open).catch(()=>null);if(!l||!l.outline||!Array.isArray(l.pages)){status('Could not open lecture.',false);return}lec=l;openUI();return}
  if(d)openDel(d.dataset.del,d.dataset.t,+d.dataset.n);
};
$('#tocBranchBtn').onclick=()=>{if(lec&&!isBook())branchLecture(lec)};
if($('#tocDoneBtn'))$('#tocDoneBtn').onclick=()=>{if(lec&&!isBook())toggleLecDone(lec.id)};
if($('#tocRenameBtn'))$('#tocRenameBtn').onclick=()=>{if(lec&&!isBook())openRenameLectureModal(lec)};

async function startBlankLecture(){
  const lang=document.querySelector('[name=lang]:checked')?.value||'en';
  const usePedMem=!$('#pedMemWrap').hidden&&$('#usePedMem').checked;
  const mBuild=$('#mBuild').value||'gemini-4-carbon-medium';
  const mTeach=$('#mTeach').value||'gemini-4-carbon-medium';
  const mChat=$('#chatModel').value||'gemini-4-neon-medium';
  const effort=$('#effort').value||'';
  const dt=new Date().toLocaleDateString('en-GB');
  lec={
    id:uid(),kind:'lec',blankMode:true,
    title:'Blank Lecture · '+dt,topic:'Interactive Q&A Blank Lecture',
    usePedMem,researchMode:false,lang,mBuild,mTeach,mChat,effort,
    conventions:'',runningExample:'',rosetta:null,refNotes:'',refText:'',refNames:[],bg:'',topics:'',
    minutes:60,outline:{parts:[{group:'Blank Lecture',code:'1',title:'1. Ready for your first question',summary:'Ask anything in Side Chat to generate slides on the spot.'}]},
    pages:[{
      md:'# Blank Lecture\n\nAsk any question in the **Live Chat** on the right — every answer gives you both a conversational explanation *and* generates a clean monograph slide right here on the spot.\n\n:::note Saving & Naming\nWhen you finish, click **✨ Rename / Auto-Name** in the left sidebar to either type your own title or let the AI generate an accurate title from the slides you created. Everything is saved automatically to disk.\n:::',
      fb:'',rt:'',part:1,isWelcome:true
    }],
    chat:[],done:false,created:Date.now(),updated:Date.now()
  };
  await store.putLec(lec).catch(saveErr);
  openUI();
  toggleChat(true);
  setTimeout(()=>{if($('#cq'))$('#cq').focus()},120);
  status('Blank Lecture ready! Ask your first question in Side Chat to generate Slide 1.',false);
}
if($('#blankLecBtn'))$('#blankLecBtn').onclick=startBlankLecture;

function openRenameLectureModal(L){
  const h=$('#rosTitle'),b=$('#rosBody'),m=$('#rosMdl');
  if(!h||!b||!m||!L)return;
  h.textContent='✨ Name & Save Lecture';
  b.innerHTML='<div style="display:grid;gap:12px">'
    +'<label style="display:grid;gap:6px"><span style="font:600 13px var(--mono);color:var(--mut)">Lecture Title</span>'
    +'<input type="text" id="renLecIn" value="'+esc(L.title||'')+'" maxlength="140" style="width:100%;padding:9px 11px;border:1px solid var(--line);border-radius:4px;background:var(--well);color:var(--ink);font:600 14px Inter,sans-serif"></label>'
    +'<div style="display:flex;gap:8px;flex-wrap:wrap">'
    +'<button type="button" class="btn pri" id="renSaveBtn" style="height:36px">💾 Save Title</button>'
    +'<button type="button" class="btn" id="renAutoBtn" style="height:36px;border-color:var(--gold);color:var(--gold)">✨ Auto-Generate Name from Slides</button>'
    +'</div><div id="renMsg" style="font:12px var(--mono);color:var(--mut)"></div></div>';
  m.hidden=false;
  const inp=$('#renLecIn');if(inp){inp.focus();inp.select()}
  const applyTitle=async t=>{
    t=(t||'').replace(/^["'`]+|["'`]+$/g,'').trim();
    if(!t)return;
    L.title=clip(t,140);L.topic=clip(t,300);L.updated=Date.now();
    await store.putLec(L).catch(saveErr);
    if(lec&&lec.id===L.id){$('#tocTitle').textContent=latexToUnicode(L.title);if(typeof updateArazBar==='function')updateArazBar()}
    if(document.body.classList.contains('home'))renderLib();
    status('Saved lecture title: "'+latexToUnicode(L.title)+'"',false);
    m.hidden=true;
  };
  if($('#renSaveBtn'))$('#renSaveBtn').onclick=()=>applyTitle(inp.value);
  if(inp)inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();applyTitle(inp.value)}};
  if($('#renAutoBtn'))$('#renAutoBtn').onclick=async()=>{
    const msg=$('#renMsg');if(msg)msg.textContent='Generating title from your slides & questions…';
    const slideTitles=(L.pages||[]).filter(p=>!p.isWelcome).map((pg,k)=>(k+1)+'. '+((pg.md.match(/^#{1,3}\s+(.+)$/m)||[])[1]||clip(pg.md,120))).join('\n');
    const qs=(L.chat||[]).filter(x=>x.role==='user').map(x=>'- '+clip(x.content,140)).slice(0,12).join('\n');
    if(!slideTitles&&!qs){if(msg)msg.textContent='Ask at least one question first so I know what the lecture is about!';return}
    try{
      const prompt='Generate ONE concise, crisp academic lecture title (4 to 9 words, plain text, no quotes, no LaTeX) summarizing this Q&A lecture:\n\nSLIDES:\n'+(slideTitles||'(none)')+'\n\nQUESTIONS:\n'+(qs||'(none)');
      const r=await ask(prompt,{...modelOpts($('#chatModel').value||'gemini-4-neon-medium','low'),cache:false});
      const cand=(r&&r.text||'').split('\n')[0].replace(/^["'`#\s*]+|["'`\s*]+$/g,'').trim();
      if(cand){inp.value=cand;if(msg)msg.textContent='Suggested! Press Save Title or edit it above.'}
      else if(msg)msg.textContent='Could not generate a title — type a custom one above.';
    }catch(e){if(msg)msg.textContent='Error: '+errMsg(e)}
  };
}

/* ---------- delete / hide confirmation ---------- */
let delId=null;
let delKind='lec';
function openDel(id,title,n,kind){
  delId=id;delKind=kind||'lec';
  const isExternal=String(id).startsWith('st_')||String(id).startsWith('doc_')||String(id).startsWith('b_st_');
  $('#delH').textContent=(isExternal?'Hide "':'Delete "')+title+'"?';
  $('#delInfo').textContent=isExternal
    ?'Original files in ~/Documents remain 100% untouched; this only hides the item in Lecture Pad (use Refresh to restore anytime).'
    :(delKind==='book'?'Deletes the uploaded PDF ('+n+' pages), your ink annotations, and chat history.':'Deletes '+n+' pages, your ink annotations, and chat history permanently.');
  $('#delIn').value='';$('#delGo').disabled=true;$('#delDlg').hidden=false;setTimeout(()=>$('#delIn').focus(),30);
}
function closeDel(){$('#delDlg').hidden=true;delId=null}
const isDelConfirmed=v=>['delete','מחק'].includes(v.trim().toLowerCase());
$('#delIn').addEventListener('input',e=>{$('#delGo').disabled=!isDelConfirmed(e.target.value)});
$('#delIn').addEventListener('keydown',e=>{if(e.key==='Enter'&&!$('#delGo').disabled)$('#delGo').click();if(e.key==='Escape')closeDel()});
$('#delNo').onclick=closeDel;
$('#delDlg').addEventListener('click',e=>{if(e.target.id==='delDlg')closeDel()});
$('#delGo').onclick=async()=>{if(!delId||!isDelConfirmed($('#delIn').value))return;const id=delId;$('#delGo').disabled=true;$('#delGo').textContent='Working…';
  if(delKind==='book')await store.delBook(id).catch(saveErr);else await store.del(id).catch(saveErr);$('#delGo').textContent='Confirm';const k=delKind;closeDel();if(k==='book')renderBooks();else renderLib()};

/* ---------- help window ---------- */
const HELP=[
 ['Navigation & Scrolling',[
  ['','Smooth scroll down / up (hold key)',['j','k']],
  ['','Jump to top / bottom of document',['gg','G']],
  ['[data-tool=hand]','Pan tool: drag page with inertia',['D']],
  ['','Temporary pan while using any tool',['Space + Drag']],
  ['#zIn','Zoom in / out · click % to fit width',['Ctrl+Wheel','Ctrl + / −','Ctrl+0']],
  ['#tocBtn','Show / hide outline sidebar',[]]]],
 ['Writing & Annotating',[
  ['[data-tool=pen]','Freehand Pen',['P']],
  ['[data-tool=hl]','Highlighter',['H']],
  ['[data-tool=eraser]','Eraser: drag over stroke or click text box',['E']],
  ['[data-tool=text]','Text box: click page & type',['T']],
  ['[data-tool=sel]','Snip region & ask about it in Side Chat',['S']],
  ['[data-c]','Ink color (blue, red, green, black)',[]],
  ['#clearBtn','Clear all ink & text boxes on current page (undoable)',[]],
  ['#fingerBtn','Touchscreen toggle: finger draws vs. scrolls',[]]]],
 ['Text Boxes',[
  ['','Exit text box',['Escape']],
  ['','Delete empty text box',['Backspace']],
  ['','Move: top blue handle · Width: right edge bar · Delete: ×',[]]]],
 ['Vim-Style Undo Tree',[
  ['#undoBtn','Undo last action',['u','Ctrl+Z']],
  ['#redoBtn','Redo along latest branch',['Ctrl+R','Ctrl+Y']],
  ['','Step chronologically across branches',['g-','g+']],
  ['#treeBtn','Visual Undo Tree: click any state to jump',['Shift+U']]]],
 ['Side Chat',[
  ['#chatBtn','Open & focus Side Chat',['i','/']],
  ['','Send message / newline',['Enter','Shift+Enter']],
  ['','Return focus to page · second Escape closes chat',['Escape']],
  ['#attBtn','Attach visual snapshot of current page',[]],
  ['#popBtn','Float / dock chat window · A− A+ font size',[]]]],
 ['Pages & Outline',[
  ['#pgNext','Next / previous page',['Shift+J','Shift+K']],
  ['','Jump to page number',['0-9',':']],
  ['#tocBtn','Outline sidebar: jump to parts, collapse chapters, drag edge to resize',[]]]],
 ['Lecture Controls',[
  ['#sendBtn','Submit page: "Reply & Advance" or "Unpack on Side-Board"',['Ctrl+Enter']],
  ['#pdfBtn','Export lecture with your ink to PDF',[]],
  ['#homeBtn','Return to Home, Roadmap & Library',[]],
  ['#testBtn2','Test Antigravity connection',[]],
  ['#helpBtn','Show this help dialog',['?']]]]];
function renderHelp(){
  const ic=sel=>{if(!sel)return'<span class="ic"></span>';const el=document.querySelector(sel);if(!el)return'<span class="ic"></span>';
    if(sel==='[data-c]')return'<span class="ic"><i style="background:#1f5fd1"></i></span>';const sv=el.querySelector('svg');const tx=el.textContent.trim();return'<span class="ic">'+(sv?sv.outerHTML:tx.length<=4?'<b style="font-size:12px">'+esc(tx)+'</b>':'')+'</span>'};
  $('#helpBody').innerHTML=HELP.map(([h,rows])=>'<section class="hp-sec"><h4>'+esc(h)+'</h4>'+rows.map(([s,t,k])=>'<div class="hp-row">'+ic(s)+'<span class="tx">'+esc(t)+'</span><span class="ks">'+k.map(x=>'<kbd>'+esc(x)+'</kbd>').join('')+'</span></div>').join('')+'</section>').join('')+
    '<p class="hp-note">Single-key shortcuts work regardless of keyboard layout whenever you are not typing in an input or text box.</p>';
}
function toggleHelp(on){const d=$('#helpDlg');d.hidden=on===undefined?!d.hidden:!on;jkKeys.KeyJ=jkKeys.KeyK=false;jk.stop();if(!d.hidden){renderHelp();$('#helpBody').scrollTop=0;$('#helpX').focus()}else viewer.focus({preventScroll:true})}
$('#helpBtn').onclick=()=>toggleHelp(true);$('#helpX').onclick=()=>toggleHelp(false);
$('#helpDlg').addEventListener('click',e=>{if(e.target.id==='helpDlg')toggleHelp(false)});

/* ---------- storage ---------- */
const pre=id=>String(id).startsWith('b_')?'book_':'lec_';
const store={db:null,disk:false,uid:null,q:{},
  async init(){
    await sampleP;
    if(LOCAL_AGY){this.disk=true;this.db=true;return}
    try{const[d,u]=await Promise.all([cu('db'),cu('user')]);const id=u?await u.id():null;if(d&&id){this.db=d;this.uid=id}}catch(e){}
  },
  col(){return this.db.collection('data/users/'+this.uid)},
  ls(k,v){try{if(v===undefined)return JSON.parse(localStorage.getItem('lecpad:'+k)||'null');if(v===null)localStorage.removeItem('lecpad:'+k);else localStorage.setItem('lecpad:'+k,JSON.stringify(v))}catch(e){return null}},
  w(key,fn,local){const p=(this.q[key]||Promise.resolve()).then(fn,fn).catch(e=>{
      if(e&&(e.code==='invalid_argument'||e.code==='not_granted')&&this.db&&!this.disk&&local){this.goLocal();return local()}throw e});
    this.q[key]=p.catch(()=>{});return p},
  goLocal(){if(!this.db||this.disk)return;this.db=null;this.local=true;status('Cloud storage unavailable — saving locally in this browser.',false)},
  async list(){
    if(this.disk){const r=await fetch('/api/store/lectures',{cache:'no-store'});const j=await r.json();return j.items||[]}
    if(this.db){const q=await this.col().get();return q.docs.map(d=>d.data()).filter(x=>x&&x.kind==='lec').sort((a,b)=>(b.updated||0)-(a.updated||0))}
    return(this.ls('index')||[]).map(id=>this.ls('lec_'+id)).filter(Boolean).sort((a,b)=>(b.updated||0)-(a.updated||0))},
  async getLec(id){
    if(this.disk){const r=await fetch('/api/store/lectures/'+encodeURIComponent(id),{cache:'no-store'});if(!r.ok)return null;return(await r.json()).item||null}
    if(this.db){const d=await this.col().doc('lec_'+id).get();return d.exists?JSON.parse(JSON.stringify(d.data())):null}return this.ls('lec_'+id)},
  putLec(l){l.updated=Date.now();const body=JSON.parse(JSON.stringify(l));body.kind='lec';
    if(this.disk)return this.w('lec_'+l.id,()=>fetch('/api/store/lectures/'+encodeURIComponent(l.id),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));
    const local=()=>{this.ls('lec_'+l.id,body);const ix=this.ls('index')||[];if(!ix.includes(l.id)){ix.push(l.id);this.ls('index',ix)}return Promise.resolve()};
    if(this.db)return this.w('lec_'+l.id,()=>this.col().doc('lec_'+l.id).set(body),local);
    return local()},
  async getInk(id,i){
    if(this.disk){const r=await fetch('/api/store/ink/'+encodeURIComponent(id)+'/'+i,{cache:'no-store'});if(!r.ok)return null;return(await r.json()).item||null}
    if(this.db){const d=await this.col().doc(pre(id)+id).collection('ink').doc('p'+i).get();if(!d.exists)return null;const v=d.data();return{s:JSON.parse(v.s||'[]'),t:JSON.parse(v.t||'[]'),d:v.d}}return this.ls('ink_'+id+'_'+i)},
  putInk(id,i,strokes,dirty,texts){const tt=JSON.stringify(texts||[]);let s=JSON.stringify(strokes),st=strokes;
    while(s.length>240000&&st.some(x=>x.p.length>6)){st=st.map(x=>({...x,p:x.p.filter((v,k)=>Math.floor(k/3)%2===0||k>=x.p.length-3)}));s=JSON.stringify(st)}
    if(this.disk)return this.w('ink_'+id+'_'+i,()=>fetch('/api/store/ink/'+encodeURIComponent(id)+'/'+i,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({s:st,t:texts||[],d:!!dirty})}));
    const local=()=>{this.ls('ink_'+id+'_'+i,{s:st,t:texts||[],d:!!dirty});return Promise.resolve()};
    if(this.db)return this.w('ink_'+id+'_'+i,()=>this.col().doc(pre(id)+id).collection('ink').doc('p'+i).set({s,t:tt,d:!!dirty}),local);
    return local()},
  async listBooks(){
    if(this.disk){const r=await fetch('/api/store/books',{cache:'no-store'});const j=await r.json();return j.items||[]}
    if(this.db){const q=await this.col().get();return q.docs.map(d=>d.data()).filter(x=>x&&x.kind==='book').map(x=>JSON.parse(JSON.stringify(x))).sort((a,b)=>(b.updated||0)-(a.updated||0))}
    return(this.ls('bindex')||[]).map(id=>this.ls('book_'+id)).filter(Boolean).sort((a,b)=>(b.updated||0)-(a.updated||0))},
  async getBook(id){
    if(this.disk){const r=await fetch('/api/store/books/'+encodeURIComponent(id),{cache:'no-store'});if(!r.ok)return null;return(await r.json()).item||null}
    if(this.db){const d=await this.col().doc('book_'+id).get();return d.exists?JSON.parse(JSON.stringify(d.data())):null}return this.ls('book_'+id)},
  putBook(b){b.updated=Date.now();const body=JSON.parse(JSON.stringify(b));body.kind='book';
    if(this.disk)return this.w('book_'+b.id,()=>fetch('/api/store/books/'+encodeURIComponent(b.id),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));
    const local=()=>{this.ls('book_'+b.id,body);const ix=this.ls('bindex')||[];if(!ix.includes(b.id)){ix.push(b.id);this.ls('bindex',ix)}return Promise.resolve()};
    if(this.db)return this.w('book_'+b.id,()=>this.col().doc('book_'+b.id).set(body),local);
    return local()},
  async delBook(id){const b=await this.getBook(id);const ann=b&&Array.isArray(b.annotated)?b.annotated:[];
    if(b&&b.asset){try{const as=await cu('assets');if(as)await as.delete(b.asset)}catch(e){console.warn(e)}}
    if(b&&b.local)await idb.del(id).catch(()=>{});
    if(this.disk){await fetch('/api/store/books/'+encodeURIComponent(id),{method:'DELETE'});return}
    if(this.db){for(const i of ann)await this.col().doc('book_'+id).collection('ink').doc('p'+i).delete().catch(()=>{});await this.col().doc('book_'+id).delete();return}
    for(const i of ann)this.ls('ink_'+id+'_'+i,null);this.ls('book_'+id,null);this.ls('bindex',(this.ls('bindex')||[]).filter(x=>x!==id))},
  async del(id){const l=await this.getLec(id);const n=l&&Array.isArray(l.pages)?l.pages.length:0;
    if(this.disk){await fetch('/api/store/lectures/'+encodeURIComponent(id),{method:'DELETE'});return}
    if(this.db){for(let i=0;i<n;i++)await this.col().doc('lec_'+id).collection('ink').doc('p'+i).delete();await this.col().doc('lec_'+id).delete();return}
    for(let i=0;i<n;i++)this.ls('ink_'+id+'_'+i,null);this.ls('lec_'+id,null);this.ls('index',(this.ls('index')||[]).filter(x=>x!==id))}
};
store.ready=store.init();
/* PDF files that are only kept in this browser */
const idb={p:null,open(){return this.p||(this.p=new Promise((res,rej)=>{try{const r=indexedDB.open('lecpad',1);r.onupgradeneeded=()=>r.result.createObjectStore('pdf');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}catch(e){rej(e)}}))},
  async put(k,v){const d=await this.open();return new Promise((res,rej)=>{const t=d.transaction('pdf','readwrite');t.objectStore('pdf').put(v,k);t.oncomplete=()=>res();t.onerror=()=>rej(t.error)})},
  async get(k){const d=await this.open();return new Promise((res,rej)=>{const q=d.transaction('pdf').objectStore('pdf').get(k);q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)})},
  async del(k){const d=await this.open();return new Promise((res,rej)=>{const t=d.transaction('pdf','readwrite');t.objectStore('pdf').delete(k);t.oncomplete=()=>res();t.onerror=()=>rej(t.error)})}};
function saveCur(o){return(o&&o.kind==='book'?store.putBook(o):store.putLec(o)).catch(saveErr)}
let scT=null;function saveCurSoon(){clearTimeout(scT);const o=lec;scT=setTimeout(()=>{if(o)saveCur(o)},1500)}
function saveErr(e){console.warn(e);if(e&&e.code==='quota_exceeded')status('Storage quota exceeded.',false)}

/* ---------- PDF ---------- */
function loadScript(src,g){return new Promise((res,rej)=>{if(window[g||'jspdf'])return res();const s=document.createElement('script');s.src=src;s.onload=res;s.onerror=rej;document.head.append(s)})}
$('#pdfBtn').onclick=async()=>{
  if(!dl||!lec||busy)return;setBusy(true);status('Exporting annotated PDF…',true);
  try{
    await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
    const{jsPDF}=window.jspdf;let pdf=null;
    for(let i=0;i<P.length;i++){
      const c=await snap(i,1.6),w=595.28,h=w*c.height/c.width,o=h>=w?'p':'l';
      if(!pdf)pdf=new jsPDF({unit:'pt',format:[w,h],orientation:o});else pdf.addPage([w,h],o);
      pdf.addImage(c.toDataURL('image/jpeg',.9),'JPEG',0,0,w,h);
    }
    status('');
    await dl.save({filename:(lec.title.replace(/[\\/:*?"<>|]+/g,' ').trim()||'lecture')+'.pdf',data:pdf.output('blob')});
  }catch(e){status(e&&e.code==='declined'?'':'Could not generate PDF export.',false)}
  finally{setBusy(false)}
};

/* ---------- controls ---------- */
$('#goBtn').addEventListener('click',startLecture);
$('#topic').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();startLecture(e)}});
$('#homeBtn').onclick=goHome;
let TL={w:270,fs:15};try{Object.assign(TL,JSON.parse(localStorage.getItem('lecpad:toc')||'{}'))}catch(e){}
function applyTL(){TL.w=Math.max(200,Math.min(Math.round(window.innerWidth*.45),TL.w));TL.fs=Math.max(12,Math.min(22,TL.fs));document.body.style.setProperty('--tocW',TL.w+'px');$('#toc').style.setProperty('--tfs',TL.fs+'px')}
const saveTL=()=>{try{localStorage.setItem('lecpad:toc',JSON.stringify(TL))}catch(e){}};applyTL();
$('#tfsUp').onclick=()=>{TL.fs++;applyTL();saveTL()};$('#tfsDn').onclick=()=>{TL.fs--;applyTL();saveTL()};
{const g=$('#tocGrip');let d=null;
 g.addEventListener('pointerdown',e=>{e.preventDefault();g.setPointerCapture(e.pointerId);g.classList.add('on');d={left:$('#toc').getBoundingClientRect().left}});
 g.addEventListener('pointermove',e=>{if(!d)return;TL.w=Math.round(e.clientX-d.left);applyTL()});
 const up=()=>{if(!d)return;d=null;g.classList.remove('on');saveTL();relayout()};g.addEventListener('pointerup',up);g.addEventListener('pointercancel',up);
 g.addEventListener('dblclick',()=>{TL.w=270;applyTL();saveTL();relayout()});}
let tocHidden=false;try{tocHidden=localStorage.getItem('lecpad:tocHidden')==='1'}catch(e){}
document.body.classList.toggle('toc-hidden',tocHidden);
renderBooks();
$('#tocBtn').onclick=()=>{
  if(window.matchMedia('(max-width:900px)').matches){$('#toc').classList.toggle('open');return}
  tocHidden=!tocHidden;document.body.classList.toggle('toc-hidden',tocHidden);try{localStorage.setItem('lecpad:tocHidden',tocHidden?'1':'0')}catch(e){}relayout();
};
function setTool(t){tool=t;document.body.classList.toggle('t-hand',t==='hand');document.body.classList.toggle('t-draw',t==='pen'||t==='hl');document.body.classList.toggle('t-sel',t==='sel');if(t!=='sel')prevTool=t;document.querySelectorAll('[data-tool]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tool===t));document.body.classList.toggle('t-eraser',t==='eraser');document.body.classList.toggle('t-text',t==='text')}
setTool('hand');
if($('#barMoreBtn')&&$('#barMorePop')){
  $('#barMoreBtn').onclick=e=>{e.stopPropagation();$('#barMorePop').hidden=!$('#barMorePop').hidden};
  document.addEventListener('click',e=>{if(!e.target.closest('.bar-more-wrap'))$('#barMorePop').hidden=true});
}
document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.tool));
document.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>{color=b.dataset.c;document.querySelectorAll('[data-c]').forEach(x=>x.setAttribute('aria-pressed',x===b));if(tool!=='pen')setTool('pen')});
$('#undoBtn').onclick=undo;$('#redoBtn').onclick=redo;$('#treeBtn').onclick=()=>toggleTree();$('#utX').onclick=()=>toggleTree(false);
$('#utBody').addEventListener('click',e=>{const b=e.target.closest('[data-n]');if(!b)return;const n=allNodes().find(x=>x.id===+b.dataset.n);gotoNode(n)});$('#clearBtn').onclick=clearPage;
/* hand tool: drag anywhere on the document to scroll */
let spaceDown=false;
{let d=null;
 viewer.addEventListener('pointerdown',e=>{
   if(!lec||(tool!=='hand'&&!spaceDown))return;
   if(e.pointerType==='mouse'&&e.button!==0)return;
   if(e.target.closest('#home'))return;
   // Let native typing, text selection, collapsible proofs/hints, and buttons work naturally in Pan/Scroll mode!
   if(!spaceDown&&e.target.closest('textarea.ans-in,.tbox,summary,button,a,input,select'))return;
   e.preventDefault();e.stopPropagation();blurText();
   d={id:e.pointerId,x:e.clientX,y:e.clientY};viewer.setPointerCapture(e.pointerId);document.body.classList.add('panning');fling.begin(e.clientX,e.clientY);
 },true);
 viewer.addEventListener('pointermove',e=>{if(!d||e.pointerId!==d.id)return;viewer.scrollBy(d.x-e.clientX,d.y-e.clientY);d.x=e.clientX;d.y=e.clientY;fling.track(e.clientX,e.clientY)},true);
 const up=e=>{if(!d||e.pointerId!==d.id)return;d=null;document.body.classList.remove('panning');if(e.type==='pointerup')fling.release();else fling.s=[]};
 viewer.addEventListener('pointerup',up,true);viewer.addEventListener('pointercancel',up,true);}
document.addEventListener('keydown',e=>{if(e.code==='Space'&&lec&&!/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)&&!e.target.isContentEditable&&!e.target.closest('#chat,#pop')){e.preventDefault();if(e.target.tagName==='BUTTON')e.target.blur();if(!spaceDown){spaceDown=true;document.body.classList.add('space-pan')}}});
document.addEventListener('keyup',e=>{if(e.code==='Space'&&spaceDown){e.preventDefault();spaceDown=false;document.body.classList.remove('space-pan')}});
window.addEventListener('blur',()=>{spaceDown=false;document.body.classList.remove('space-pan','panning')});
if(navigator.maxTouchPoints>0||window.matchMedia('(pointer: coarse)').matches)$('#fingerBtn').hidden=false;
$('#fingerBtn').onclick=e=>{finger=!finger;e.currentTarget.setAttribute('aria-pressed',finger)};
$('#zIn').onclick=()=>{zoom=Math.min(2.5,Math.round((scale+.1)*10)/10);relayout()};
$('#zOut').onclick=()=>{zoom=Math.max(.3,Math.round((scale-.1)*10)/10);relayout()};
$('#zl').onclick=()=>{zoom='fit';relayout()};
let prefGradeInk=false;
try{prefGradeInk=localStorage.getItem('lecpad:gradeInk')==='1'}catch(e){}
if($('#gradeInkChk')){
  $('#gradeInkChk').checked=prefGradeInk;
  $('#gradeInkChk').onchange=e=>{prefGradeInk=e.target.checked;try{localStorage.setItem('lecpad:gradeInk',prefGradeInk?'1':'0')}catch(err){}};
}
$('#sendBtn').onclick=()=>{
  const pop=$('#pop');if(!pop.hidden){pop.hidden=true;return}
  if(!lec||busy)return;
  const n=lec.pages.length,hasCurInk=!!(P[n-1]&&P[n-1].strokes.length);
  if($('#gradeInkChk'))$('#gradeInkChk').checked=prefGradeInk;
  $('#popInfo').textContent=pf&&pf.lec===lec.id&&pf.done&&!pf.err
    ?'⚡ Page '+(n+1)+' is pre-fetched and ready!'+(hasCurInk?' (Check below to grade your handwriting.)':'')
    :(hasCurInk?'Page '+n+' has ink annotations (optional grading below).':'Page '+n+' is blank — advancing will skip handwriting reply.');
  $('#aheadChk').checked=lec.ahead!==false;pop.hidden=false;$('#note').focus();warmUp();
};
$('#goNext').onclick=()=>send('next');
$('#aheadChk').onchange=e=>{if(!lec)return;lec.ahead=e.target.checked;if(!lec.ahead)stopPrefetch()};
function setTeach(m,eff){if(!lec||isBook())return;const ch=(m!=null&&m!==lec.mTeach)||(eff!=null&&eff!==(lec.effort||''));
  if(m!=null)lec.mTeach=m;if(eff!=null)lec.effort=eff;$('#popModel').value=lec.mTeach;$('#tocModel').value=lec.mTeach;$('#tocEff').value=lec.effort||'';
  if(!ch)return;saveCurSoon();renderToc();
  $('#tocSetNote').textContent=pf&&!busy?'Re-prefetching next page with your new selection.':busy?'Current page finishes with previous selection; next page uses the new one.':'Next page will use your new selection.';
  if(pf&&!busy&&lec.ahead!==false)startPrefetch(lec.mTeach)}
$('#popModel').onchange=()=>setTeach($('#popModel').value,null);
$('#tocModel').onchange=()=>setTeach($('#tocModel').value,null);
$('#tocEff').onchange=()=>setTeach(null,$('#tocEff').value);
$('#goClar').onclick=()=>send('clarify');
$('#note').addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();send('next')}});
let gWait=false,gT=null;
/* j / k: smooth scrolling while the key is held, like Vim; only in browsing mode */
const jk={dir:0,v:0,raf:0,last:0,pos:0,trav:0,held:false,SPEED:1.3,el:null,
  start(d,el){el=el||viewer;pgAnim.stop();if(this.el!==el){cancelAnimationFrame(this.raf);this.raf=0;this.v=0;this.el=el}if(this.held&&this.dir===d)return;fling.stop();if(this.v*d<0)this.v=0;this.held=true;this.dir=d;this.trav=0;
    if(!this.raf){this.pos=el.scrollTop;this.last=performance.now();this.raf=requestAnimationFrame(t=>this.step(t))}},
  stop(){this.held=false},
  step(t){
    const E=this.el||viewer,dt=Math.max(1,Math.min(40,t-this.last));this.last=t;
    const want=(this.held||this.trav<100)?this.dir*this.SPEED:0;
    this.v+=(want-this.v)*(1-Math.pow(want?.84:.78,dt/16));
    if(Math.abs(E.scrollTop-this.pos)>2)this.pos=E.scrollTop;
    const max=Math.max(0,E.scrollHeight-E.clientHeight);
    this.pos=Math.max(0,Math.min(max,this.pos+this.v*dt));if((this.pos>=max&&this.v>0)||(this.pos<=0&&this.v<0))this.v=0;E.scrollTop=this.pos;this.trav+=Math.abs(this.v*dt);
    const atEdge=(this.pos<=0&&this.v<=0)||(this.pos>=max&&this.v>=0);
    if(!want&&(Math.abs(this.v)<.02||atEdge)||(!this.held&&atEdge)){this.v=0;this.raf=0;return}
    this.raf=requestAnimationFrame(t2=>this.step(t2))}};
const browsing=e=>!/INPUT|TEXTAREA|SELECT|BUTTON/.test(e.target.tagName)&&!e.target.isContentEditable&&!e.target.closest('#chat,#pop,#utree,#delDlg,#helpDlg,#rosDlg,#fbDlg,#profDlg')&&$('#pop').hidden&&$('#delDlg').hidden&&$('#helpDlg').hidden&&$('#rosDlg').hidden&&$('#fbDlg').hidden&&$('#profDlg').hidden;
const jkKeys={KeyJ:false,KeyK:false};
function jkDown(c,el){jkKeys[c]=true;jk.start(c==='KeyJ'?1:-1,el)}
document.addEventListener('keyup',e=>{if(e.code!=='KeyJ'&&e.code!=='KeyK')return;jkKeys[e.code]=false;
  const other=e.code==='KeyJ'?'KeyK':'KeyJ';if(jkKeys[other])jk.start(other==='KeyJ'?1:-1,jk.el);else jk.stop()});
window.addEventListener('blur',()=>{jkKeys.KeyJ=jkKeys.KeyK=false;jk.stop()});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&e.target.closest&&e.target.closest('#chat')&&!e.isComposing){e.preventDefault();if(e.target.blur)e.target.blur();viewer.focus({preventScroll:true});return}
  if(e.key==='Escape'&&!$('#rosDlg').hidden){e.preventDefault();$('#rosDlg').hidden=true;return}
  if(e.key==='Escape'&&!$('#profDlg').hidden){e.preventDefault();$('#profDlg').hidden=true;return}
  if(e.key==='Escape'&&!$('#fbDlg').hidden){e.preventDefault();$('#fbDlg').hidden=true;return}
  if(e.key==='Escape'&&!$('#helpDlg').hidden){e.preventDefault();toggleHelp(false);return}
  if(e.key==='Escape'){
    const typing=/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||e.target.isContentEditable;
    const other=tool==='sel'||!$('#pop').hidden||!$('#utree').hidden||$('#toc').classList.contains('open')||!$('#delDlg').hidden;
    if(tool==='sel')setTool(prevTool||'hand');$('#pop').hidden=true;$('#toc').classList.remove('open');$('#utree').hidden=true;
    if(!typing&&!other&&lec&&document.body.classList.contains('chat-open')){toggleChat(false);viewer.focus({preventScroll:true});return}}
  if(!e.ctrlKey&&!e.metaKey&&!e.altKey){const c=e.code,okT=browsing(e)||(e.target.tagName==='BUTTON'&&!e.target.closest('#chat,#pop,#utree,#delDlg,#helpDlg')&&$('#pop').hidden&&$('#delDlg').hidden&&$('#helpDlg').hidden);
    if(okT&&(e.key==='?'||c==='Slash'&&e.shiftKey)){e.preventDefault();toggleHelp();return}
    if(!$('#helpDlg').hidden&&!/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)){const hb=$('#helpBody');
      if(!e.shiftKey&&(c==='KeyJ'||c==='KeyK')){e.preventDefault();jkDown(c,hb);return}
      if(gWait&&c==='KeyG'&&!e.shiftKey){gWait=false;clearTimeout(gT);e.preventDefault();hb.scrollTo({top:0,behavior:'smooth'});return}
      if(c==='KeyG'&&e.shiftKey){e.preventDefault();hb.scrollTo({top:hb.scrollHeight,behavior:'smooth'});return}
      if(c==='KeyG'){gWait=true;clearTimeout(gT);gT=setTimeout(()=>gWait=false,900);return}
      return}
    if(okT&&lec&&e.shiftKey&&(c==='KeyJ'||c==='KeyK')){e.preventDefault();goToPage(curPage()+1+(c==='KeyJ'?1:-1));return}
    if(okT&&lec&&(e.key===':'||(c==='Semicolon'&&e.shiftKey))){e.preventDefault();$('#pgIn').focus();return}
    if(okT&&lec&&!e.shiftKey&&/^Digit\d$/.test(c)){e.preventDefault();const pi=$('#pgIn');pi.focus();pi.value=c.slice(5);return}
    if(okT&&!e.shiftKey&&(c==='KeyJ'||c==='KeyK')){e.preventDefault();if(e.target.tagName==='BUTTON')e.target.blur();jkDown(c,viewer);return}
    if(okT&&gWait&&c==='KeyG'&&!e.shiftKey){gWait=false;clearTimeout(gT);e.preventDefault();viewer.scrollTo({top:0,behavior:'smooth'});return}
    if(okT&&c==='KeyG'&&e.shiftKey){e.preventDefault();viewer.scrollTo({top:viewer.scrollHeight,behavior:'smooth'});return}
    if(okT&&!lec&&c==='KeyG'&&!e.shiftKey){gWait=true;clearTimeout(gT);gT=setTimeout(()=>gWait=false,900);return}}
  if(!lec||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||e.target.isContentEditable)return;
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&(e.code==='Equal'||e.code==='NumpadAdd'||e.key==='+'||e.code==='Minus'||e.code==='NumpadSubtract'||e.code==='Digit0'||e.code==='Numpad0')){e.preventDefault();if(e.code==='Digit0'||e.code==='Numpad0'){zoom='fit';relayout()}else zoomAt(e.code==='Minus'||e.code==='NumpadSubtract'?1/1.12:1.12);return}
  if(e.ctrlKey||e.metaKey){const k=e.key.toLowerCase(),c=e.code;
    if((k==='z'||c==='KeyZ')&&e.shiftKey||k==='y'||c==='KeyY'){e.preventDefault();redo();return}
    if(k==='z'||c==='KeyZ'){e.preventDefault();undo();return}}
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  const c=e.code;
  if(['Shift','Control','Alt','Meta','CapsLock'].includes(e.key))return;
  if(gWait){gWait=false;clearTimeout(gT);if(e.key==='-'||c==='Minus'){e.preventDefault();chrono(-1);return}if(e.key==='+'||e.key==='='||c==='Equal'){e.preventDefault();chrono(1);return}}
  if(c==='KeyG'&&!e.shiftKey){gWait=true;clearTimeout(gT);gT=setTimeout(()=>gWait=false,900);return}
  if(!e.shiftKey&&(c==='KeyI'||c==='Slash')){e.preventDefault();jkKeys.KeyJ=jkKeys.KeyK=false;jk.stop();if(!document.body.classList.contains('chat-open'))toggleChat(true);setTimeout(()=>$('#cq').focus(),60);return}
  if(c==='KeyU'){e.preventDefault();if(e.shiftKey)toggleTree();else undo();return}
  if(e.shiftKey)return;
  if(c==='KeyP')setTool('pen');else if(c==='KeyH')setTool('hl');else if(c==='KeyE')setTool('eraser');else if(c==='KeyT')setTool('text');else if(c==='KeyS')setTool('sel');else if(c==='KeyD')setTool('hand');
});
document.addEventListener('pointerdown',e=>{const pop=$('#pop');if(!pop.hidden&&!pop.contains(e.target)&&!e.target.closest('#sendBtn'))pop.hidden=true});

/* ---------- Rosetta Stone, Retrospective, Profile & Roadmap Hyperlecture ---------- */
function openRosetta(){
  if(!lec)return;
  const body=$('#rosBody');
  let h='';
  if(lec.rosettaImgUrl){
    h+='<div style="display:grid;gap:8px"><div style="display:flex;justify-content:space-between;align-items:center"><b>Studio Rosetta Stone Sheet (<code>rosetta_stone.pdf</code>):</b>'+(lec.rosettaPdfUrl?'<a href="'+esc(lec.rosettaPdfUrl)+'" target="_blank" rel="noopener" class="btn" style="height:34px;line-height:32px;text-decoration:none;font-size:13px">Open Full PDF ↗</a>':'')+'</div><img src="'+esc(lec.rosettaImgUrl)+'" alt="Rosetta Stone" style="width:100%;height:auto;border-radius:10px;border:1px solid var(--line);background:#fff"></div>';
  }
  if(lec.runningExample||lec.conventions){
    h+='<div class="ros-meta">';
    if(lec.runningExample)h+='<div><b>Unified Running Example:</b> '+mdRender(lec.runningExample)+'</div>';
    if(lec.conventions)h+='<div><b>Locked Course Conventions & Offsets:</b> '+mdRender(lec.conventions)+'</div>';
    h+='</div>';
  }
  const r=lec.rosetta;
  if(r&&Array.isArray(r.columns)&&Array.isArray(r.rows)&&r.rows.length){
    h+='<div style="overflow-x:auto"><table class="ros-tbl"><thead><tr>'+r.columns.map(c=>'<th>'+esc(c)+'</th>').join('')+'</tr></thead><tbody>'+
      r.rows.map(row=>'<tr>'+r.columns.map((_,k)=>'<td>'+mdRender(String(row&&row[k]!=null?row[k]:''))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  }else if(!h){
    h='<p class="mut">No Rosetta Stone saved for this lecture.</p>';
  }
  body.innerHTML=h;setDirs(body);typeset(body);
  $('#rosDlg').hidden=false;
}
$('#rosBtn').onclick=openRosetta;
$('#rosX').onclick=()=>{$('#rosDlg').hidden=true};
$('#rosDlg').addEventListener('click',e=>{if(e.target.id==='rosDlg')$('#rosDlg').hidden=true});

$('#revealAllBtn').onclick=()=>{
  if(!lec||!hasPrebuiltQueue()||busy)return;
  const startIdx=lec.pages.length;
  while(lec.prebuiltQueue.length){
    const s=lec.prebuiltQueue.shift();
    lec.pages.push({...s,fb:'',rt:''});
    makePage(lec.pages.length-1);
  }
  updRevealBtn();renderToc();relayout();
  store.putLec(lec).catch(saveErr);
  if(P[startIdx])P[startIdx].pw.scrollIntoView({behavior:'smooth',block:'start'});
};

$('#resyncBtn').onclick=async()=>{
  if(!LOCAL_AGY){status('Folder sync requires running locally via ./start_lecture_pad.sh.',false);return}
  status('Refreshing studios, roadmap.md, and ~/Documents…',true);
  try{
    const r=await fetch('/api/studios/resync',{method:'POST'}).then(x=>x.json());
    await renderRoadmap();await renderLib();await renderBooks();
    status('Synced '+r.count+' Lecture Studios + roadmap.md + ~/Documents (read-only).',false);
  }catch(e){status('Sync error: '+errMsg(e),false)}
};

function openFeedback(){
  if(!lec)return;
  $('#fbOut').hidden=true;$('#fbOut').textContent='';
  $('#fbDlg').hidden=false;
  setTimeout(()=>$('#fbHit').focus(),40);
}
$('#fbBtn').onclick=openFeedback;
$('#fbX').onclick=()=>{$('#fbDlg').hidden=true};
$('#fbCancel').onclick=()=>{$('#fbDlg').hidden=true};
$('#fbDlg').addEventListener('click',e=>{if(e.target.id==='fbDlg')$('#fbDlg').hidden=true});

$('#fbSave').onclick=async()=>{
  if(!lec)return;
  const hit=$('#fbHit').value.trim(),miss=$('#fbMiss').value.trim(),pace=$('#fbPace').value.trim(),arc=$('#fbArc').value.trim();
  if(!hit&&!miss&&!pace&&!arc){$('#fbHit').focus();return}
  const btn=$('#fbSave');btn.disabled=true;btn.textContent='Extracting & saving…';
  try{
    const pagesSummary=lec.pages.map((pg,k)=>'Page '+(k+1)+': '+((pg.md.match(/^#{1,3}\s+(.+)$/m)||[])[1]||'')).join('; ');
    const prompt=
      'Extract concise, transferable structural pedagogical rules from this 4-axis post-lecture student debrief (generalize WHY examples/explanations clicked or failed, not just surface labels).\n'+
      'Lecture: '+lec.title+' ('+lec.topic+')\nPages covered: '+pagesSummary+'\n\n'+
      '1. Hit Examples: '+(hit||'—')+'\n'+
      '2. Miss / Weak Examples: '+(miss||'—')+'\n'+
      '3. Pace & Proof/Diagram Clarity: '+(pace||'—')+'\n'+
      '4. Missing Canonical Examples / Arc: '+(arc||'—')+'\n\n'+
      'Output 3–6 crisp Markdown bullet points grouped under **Hits to Repeat**, **Vetoes / Avoid**, and **Explanation & Pacing Rules**.';
    let distilled='';
    if(sample){
      const r=await ask(prompt,{...modelOpts(lec.mBuild||'gemini-4-carbon-medium','medium'),cache:false});
      distilled=(r&&r.text||'').trim();
    }
    if(!distilled){
      distilled=[hit&&'- **Hit:** '+hit,miss&&'- **Avoid:** '+miss,pace&&'- **Pace/Clarity:** '+pace,arc&&'- **Arc:** '+arc].filter(Boolean).join('\n');
    }
    if(LOCAL_AGY){
      await fetch('/api/pedagogical-notes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:lec.title,entry:distilled})});
      PED_NOTES=(PED_NOTES?PED_NOTES+'\n':'')+'\n## '+lec.title+'\n'+distilled;
    }
    $('#fbOut').textContent=distilled;$('#fbOut').hidden=false;
    $('#fbHit').value='';$('#fbMiss').value='';$('#fbPace').value='';$('#fbArc').value='';
    status('Saved pedagogical takeaways — future lectures will apply them automatically!',false);
  }catch(e){
    status('Could not save feedback: '+errMsg(e),false);
  }finally{
    btn.disabled=false;btn.textContent='Extract Lessons & Save to Memory';
  }
};

/* ---------- Personal Background & Preferences Profile ---------- */
async function saveProfileToServer(name,content,reset){
  if(LOCAL_AGY){
    const r=await fetch('/api/profile',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(reset?{reset:true}:{name,content})});
    if(!r.ok)throw new Error('HTTP '+r.status);
    const j=await r.json();
    PED_PROFILE=j.profile||'';PED_PROFILE_NAME=j.profileName||'profile.example.md';PED_IS_CUSTOM=!!j.isCustomProfile;
  }else{
    PED_PROFILE=content||'';PED_PROFILE_NAME=name||'imported_profile.md';PED_IS_CUSTOM=!reset;
  }
  $('#profNameLbl').textContent=PED_PROFILE_NAME;
  $('#usePedMem').checked=true;
}
async function handleProfileFile(f){
  if(!f)return;
  try{
    const txt=(await f.text()).trim();
    if(!txt){status('Profile file is empty.',false);return}
    await saveProfileToServer(f.name||'imported_profile.md',txt,false);
    if(!$('#profDlg').hidden){$('#profNameIn').value=PED_PROFILE_NAME;$('#profTxt').value=PED_PROFILE}
    status('Imported & activated profile "'+PED_PROFILE_NAME+'"!',false);
  }catch(e){status('Could not import profile: '+errMsg(e),false)}
}
$('#profFileIn').onchange=e=>{const f=e.target.files&&e.target.files[0];e.target.value='';handleProfileFile(f)};
$('#profFileIn2').onchange=e=>{const f=e.target.files&&e.target.files[0];e.target.value='';handleProfileFile(f)};
$('#profEditBtn').onclick=()=>{
  $('#profNameIn').value=PED_PROFILE_NAME;
  $('#profTxt').value=PED_PROFILE;
  $('#profDlg').hidden=false;
  setTimeout(()=>$('#profTxt').focus(),40);
};
$('#profX').onclick=()=>{$('#profDlg').hidden=true};
$('#profCancelBtn').onclick=()=>{$('#profDlg').hidden=true};
$('#profDlg').addEventListener('click',e=>{if(e.target.id==='profDlg')$('#profDlg').hidden=true});
$('#profSaveBtn').onclick=async()=>{
  const txt=$('#profTxt').value.trim(),nm=$('#profNameIn').value.trim()||'custom_profile.md';
  if(!txt){$('#profTxt').focus();return}
  try{
    await saveProfileToServer(nm,txt,false);
    $('#profDlg').hidden=true;
    status('Active profile saved!',false);
  }catch(e){status('Could not save profile.',false)}
};
$('#profResetBtn').onclick=async()=>{
  try{
    await saveProfileToServer('','',true);
    $('#profNameIn').value=PED_PROFILE_NAME;
    $('#profTxt').value=PED_PROFILE;
    status('Reset to default profile ('+PED_PROFILE_NAME+').',false);
  }catch(e){status('Could not reset profile.',false)}
};

/* ---------- Overarching Hyperlecture (`roadmap.md`) Engine ---------- */
function b64ToBytes(b64){
  const bin=atob(b64),u8=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++)u8[i]=bin.charCodeAt(i);
  return u8;
}
function pickNearestDurRadio(mins){
  const opts=[...document.querySelectorAll('[name=dur]')].filter(r=>r.value!=='auto');
  let best=opts[0],bestDiff=Infinity;
  for(const r of opts){const d=Math.abs((+r.value)-mins);if(d<bestDiff){bestDiff=d;best=r}}
  if(best){best.checked=true;durHint()}
}
async function renderRoadmap(){
  await sampleP;
  const frontEl=$('#roadFront'),listEl=$('#roadList');
  if(!LOCAL_AGY){
    listEl.innerHTML='<p class="mut lib-empty">Roadmap Hyperlecture requires running locally via <code>./start_lecture_pad.sh</code>.</p>';
    return;
  }
  try{
    const r=await fetch('/api/roadmap',{cache:'no-store'});
    if(!r.ok)throw new Error('HTTP '+r.status);
    ROADMAP=await r.json();
    if(ROADMAP.spine)PED_SPINE=ROADMAP.spine;
  }catch(e){
    listEl.innerHTML='<p class="mut lib-empty">Could not load roadmap.md.</p>';
    return;
  }
  if(!ROADMAP||!ROADMAP.ok||!Array.isArray(ROADMAP.nodes)){
    listEl.innerHTML='<p class="mut lib-empty">No roadmap nodes found.</p>';
    return;
  }
  const nodes=ROADMAP.nodes;
  $('#roadCount').textContent='· '+nodes.length;
  const fr=ROADMAP.frontier||{};
  frontEl.innerHTML='<div class="rm-front"><small>Study Roadmap · Active Frontier</small><b>'+esc(fr.activeProject||'Active Study & Research Roadmap')+'</b>'+
    (fr.activeItem?'<div style="font-size:13px;color:rgba(238,242,251,.85)">🎯 Current Focus: <b>'+esc(fr.activeItem)+'</b></div>':'')+
    '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px"><button type="button" class="rm-sync" id="rmCenterBtn" style="background:rgba(10,14,9,.45);border-color:rgba(201,165,78,.5);color:#f5d580">🎯 Center on Frontier</button><button type="button" class="rm-sync" id="rmSyncBtn" '+(ROADMAP.hasPendingSync?'':'hidden')+'>💾 Sync Checkbox Updates to roadmap.md</button></div></div>';
  const syncB=$('#rmSyncBtn');
  if(syncB)syncB.onclick=syncRoadmapToDisk;
  const cenB=$('#rmCenterBtn');
  if(cenB)cenB.onclick=()=>centerRoadmapOnActive(true);

  const renderNode=n=>{
    const pillLbl=n.status==='done'?'🟢 Mastered':n.status==='active'?'🟡 Active':n.status==='research'?'🔬 Open Thesis Goal':'⚪ Queued';
    const chksHtml=(n.checks||[]).map(c=>
      '<label class="rm-chk"><input type="checkbox" data-rmchk="'+esc(c.key)+'" '+(c.done?'checked':'')+'>'+
      (c.level?'<span class="lv">'+esc(c.level)+'</span>':'')+
      '<span>'+renderInlineMath(c.text)+'</span></label>'
    ).join('');
    const skipsHtml=(n.skips&&n.skips.length)?'<div class="rm-skip">⚠️ <b>Skip for now:</b> '+renderInlineMath(n.skips.join(' · '))+'</div>':'';
    const litHtml=n.literatureNotes?'<details style="font-size:12.5px;color:rgba(238,242,251,.75)"><summary style="cursor:pointer;font-weight:600">📚 Focused Literature & Page Offsets ('+(n.refs?n.refs.length:0)+' PDFs)</summary><div class="rm-lit" style="margin-top:6px">'+renderInlineMath(n.literatureNotes)+'</div></details>':'';
    const acts=[];
    if(n.linkedStudioSlug){
      acts.push('<button type="button" class="btn" data-rmopen="'+esc(n.linkedStudioSlug)+'">▶ Open Studio</button>');
      if(n.studioLinks&&n.studioLinks.boardPdfUrl)acts.push('<a href="'+esc(n.studioLinks.boardPdfUrl)+'" target="_blank" rel="noopener" class="btn sec" style="display:inline-flex;align-items:center;text-decoration:none;background:rgba(91,141,255,.16);color:#e6eeff;border:1px solid rgba(141,177,255,.3)">📄 Slides PDF</a>');
      if(n.studioLinks&&n.studioLinks.rosettaPdfUrl)acts.push('<a href="'+esc(n.studioLinks.rosettaPdfUrl)+'" target="_blank" rel="noopener" class="btn sec" style="display:inline-flex;align-items:center;text-decoration:none;background:rgba(16,185,129,.18);color:#d1fae5;border:1px solid rgba(110,231,183,.35)">🗿 Rosetta PDF</a>');
      acts.push('<button type="button" class="btn sec" style="background:rgba(91,141,255,.2);color:#e6eeff;border:1px solid rgba(141,177,255,.35)" data-rmspawn="'+esc(n.id)+'" title="Populate Composer with sliced PDFs from this node">🚀 Re-Compose</button>');
    }
    for(const wl of(n.linkedLectures||[])){
      const vt=wl.versionNumber>1?'v'+wl.versionNumber+(wl.versionNote?' · '+wl.versionNote:''):clip(wl.title,30);
      acts.push('<button type="button" class="btn" data-rmopen="'+esc(wl.id)+'">'+(wl.researchMode?'🔬 ':'▶ ')+esc(vt)+' ('+wl.pages+'p)</button>');
    }
    if(!n.linkedStudioSlug){
      if(n.phase==='B'){
        acts.push('<button type="button" class="btn" style="background:#ede9fe;color:#3b0764" data-rmspawn="'+esc(n.id)+'" data-res="1">🔬 Launch Research Pad</button>');
      }else{
        acts.push('<button type="button" class="btn" data-rmspawn="'+esc(n.id)+'">🚀 Compose Lecture (Slice PDFs)</button>');
      }
    }
    return '<div class="rm-card '+esc(n.status)+'">'+
      '<div class="rm-top"><div style="display:flex;gap:8px;align-items:baseline;flex-wrap:wrap"><span class="rm-id">'+esc(n.id)+'</span><b style="font-size:15.5px;color:#fff">'+renderInlineMath(n.title)+'</b></div><span class="rm-pill '+esc(n.status)+'">'+pillLbl+'</span></div>'+
      (n.estimatedText?'<div class="meta" style="margin-top:-2px">⏱️ '+renderInlineMath(n.estimatedText)+'</div>':'')+
      skipsHtml+litHtml+
      (chksHtml?'<div class="rm-chks">'+chksHtml+'</div>':'')+
      '<div class="acts" style="margin-top:2px">'+acts.join('')+'</div></div>';
  };

  const phaseA=nodes.filter(n=>n.phase==='A'),phaseB=nodes.filter(n=>n.phase==='B');
  let out='';
  if(phaseA.length)out+='<div class="rm-sec-h">Phase A · Preliminaries & Foundations (P1.1–P1.7)</div>'+phaseA.map(renderNode).join('');
  if(phaseB.length)out+='<div class="rm-sec-h" style="margin-top:14px">Phase B · Open MSc Thesis Goals (G1.1–G1.6)</div>'+phaseB.map(renderNode).join('');
  if(Array.isArray(ROADMAP.paradigms)&&ROADMAP.paradigms.length){
    out+='<details class="rm-card" style="margin-top:8px"><summary style="cursor:pointer;font-weight:700;color:#fff">🏛️ Foundational 3D/4D Paradigm Frameworks (Options A–D)</summary><div style="display:grid;gap:8px;margin-top:8px;font-size:13px;color:rgba(238,242,251,.84)">'+
      ROADMAP.paradigms.map(p=>'<div><b>'+renderInlineMath(p.title)+'</b><div style="white-space:pre-wrap;opacity:.85">'+renderInlineMath(p.body)+'</div></div>').join('')+'</div></details>';
  }
  listEl.innerHTML=out;
  typeset(listEl);
  if(LIB&&LIB.length)drawLib();
  requestAnimationFrame(()=>centerRoadmapOnActive(false));
}

function centerRoadmapOnActive(smooth){
  const listEl=$('#roadList');if(!listEl||$('#roadSec').hidden)return;
  const target=listEl.querySelector('.rm-card.active')||listEl.querySelector('.rm-card:not(.done)')||listEl.querySelector('.rm-card');
  if(!target)return;
  const top=target.offsetTop - listEl.offsetTop - Math.max(0,(listEl.clientHeight - target.offsetHeight)/2);
  listEl.scrollTo({top:Math.max(0,top),behavior:smooth?'smooth':'auto'});
}

async function toggleRoadmapCheck(key,checked){
  if(!LOCAL_AGY)return;
  await fetch('/api/roadmap/check',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key,checked})});
  if(ROADMAP){
    ROADMAP.hasPendingSync=true;
    (ROADMAP.nodes||[]).forEach(n=>(n.checks||[]).forEach(c=>{if(c.key===key)c.done=checked}));
  }
  const sb=$('#rmSyncBtn');if(sb)sb.hidden=false;
  const tsb=$('#tocRmSync');if(tsb)tsb.hidden=false;
}

async function syncRoadmapToDisk(){
  if(!LOCAL_AGY)return;
  status('Syncing checkboxes to roadmap.md (with .bak backup)…',true);
  try{
    const r=await fetch('/api/roadmap/sync-md',{method:'POST'}).then(x=>x.json());
    await renderRoadmap();
    renderTocRoadmap();
    status('Synced '+r.updatedLines+' checkbox change(s) to roadmap.md!',false);
  }catch(e){status('Could not sync roadmap.md: '+errMsg(e),false)}
}

function renderTocRoadmap(){
  const box=$('#tocRoadBox');if(!box)return;
  if(!lec||isBook()||!ROADMAP||!Array.isArray(ROADMAP.nodes)){box.hidden=true;return}
  const node=ROADMAP.nodes.find(n=>(lec.roadmapNodeId&&n.id===lec.roadmapNodeId)||(lec.studioSlug&&n.linkedStudioSlug===lec.studioSlug));
  if(!node||!node.checks||!node.checks.length){box.hidden=true;return}
  box.hidden=false;
  box.innerHTML='<b>🗺️ Roadmap Checklist ('+esc(node.id)+')</b>'+
    node.checks.map(c=>'<label><input type="checkbox" data-tocchk="'+esc(c.key)+'" '+(c.done?'checked':'')+'><span>'+(c.level?'<b>['+esc(c.level)+']</b> ':'')+renderInlineMath(c.text)+'</span></label>').join('')+
    '<button type="button" class="btn ghost" id="tocRmSync" '+(ROADMAP.hasPendingSync?'':'hidden')+' style="height:30px;font-size:12px;margin-top:2px">💾 Save to roadmap.md</button>';
  box.querySelectorAll('[data-tocchk]').forEach(inp=>{
    inp.onchange=()=>toggleRoadmapCheck(inp.dataset.tocchk,inp.checked);
  });
  const tsb=$('#tocRmSync');if(tsb)tsb.onclick=syncRoadmapToDisk;
  typeset(box);
}

function findBookMatch(nameOrPath){
  if(!nameOrPath||!Array.isArray(BOOKS))return null;
  const raw=String(nameOrPath).trim();
  const base=raw.split('/').pop().toLowerCase();
  const stem=base.replace(/_pp\d+[-–]\d+(?:_\d+[-–]\d+)*\.pdf$/i,'').replace(/\.pdf$/i,'').replace(/[_\-\s]+/g,' ');
  return BOOKS.find(b=>b.path&&raw.includes('/')&&b.path===raw)
    ||BOOKS.find(b=>(b.name||'').toLowerCase()===base)
    ||BOOKS.find(b=>{const bn=(b.name||b.title||'').toLowerCase().replace(/\.pdf$/i,'').replace(/[_\-\s]+/g,' ');return bn&&stem&&(bn===stem||bn.includes(stem)||stem.includes(bn))})
    ||null;
}

function renderTocLiterature(){
  const box=$('#tocLitBox');if(!box)return;
  if(!lec||isBook()){box.hidden=true;return}
  const items=[];const seen=new Set();
  const node=(ROADMAP&&Array.isArray(ROADMAP.nodes))
    ?ROADMAP.nodes.find(n=>(lec.roadmapNodeId&&n.id===lec.roadmapNodeId)||(lec.studioSlug&&n.linkedStudioSlug===lec.studioSlug))
    :null;
  if(node&&Array.isArray(node.refs)){
    for(const rf of node.refs){
      const b=findBookMatch(rf.path||rf.name||rf.label);
      const key=b?b.id:(rf.name||rf.label||'').toLowerCase();
      if(!key||seen.has(key))continue;seen.add(key);
      let rangeTxt='',startPg=1;
      if(Array.isArray(rf.bookRanges)&&rf.bookRanges.length){
        rangeTxt='pp. '+rf.bookRanges.map(r=>r[0]+'–'+r[1]).join(', ');
        startPg=Math.max(1,(+rf.bookRanges[0][0]||1)+(+rf.offset||0));
      }else if(Array.isArray(rf.pdfRanges)&&rf.pdfRanges.length){
        rangeTxt='PDF pp. '+rf.pdfRanges.map(r=>r[0]+'–'+r[1]).join(', ');
        startPg=Math.max(1,+rf.pdfRanges[0][0]||1);
      }
      items.push({label:rf.label||rf.name||(b&&b.title)||'Source PDF',rangeTxt,startPg,book:b});
    }
  }
  if(Array.isArray(lec.refNames)){
    for(const rn of lec.refNames){
      const b=findBookMatch(rn);
      const key=b?b.id:String(rn).toLowerCase();
      if(!key||seen.has(key))continue;seen.add(key);
      const mPg=String(rn).match(/_pp(\d+)[-–](\d+)/i);
      items.push({label:(b&&b.title)||String(rn).replace(/\.pdf$/i,''),rangeTxt:mPg?('sliced pp. '+mPg[1]+'–'+mPg[2]):'Attached source',startPg:mPg?Math.max(1,+mPg[1]):1,book:b});
    }
  }
  if(!items.length){box.hidden=true;return}
  box.hidden=false;
  box.innerHTML='<b>📚 Source Literature</b>'+items.map(it=>{
    if(it.book){
      const basePdfUrl=(it.book.docBook?'/api/docs-pdf/':'/api/store/book-pdf/')+encodeURIComponent(it.book.id);
      const pdfUrl=basePdfUrl+(it.startPg>1?'#page='+it.startPg:'');
      return '<div class="toc-lit-row">'+
        '<button type="button" class="toc-lit-btn" data-toclit="'+esc(it.book.id)+'" data-toclitpg="'+it.startPg+'" data-tocliturl="'+esc(basePdfUrl)+'" data-toclitlbl="'+esc(it.label)+'" title="Open side-by-side next to this lecture (p.'+it.startPg+')">'+
          '<span class="ln">📖 '+esc(it.label)+'</span>'+
          (it.rangeTxt?'<span class="lr">'+esc(it.rangeTxt)+' · split view</span>':'')+
        '</button>'+
        '<a class="toc-lit-ext" href="'+esc(pdfUrl)+'" target="_blank" rel="noopener" title="Open PDF in new browser tab">↗</a>'+
      '</div>';
    }
    return '<div class="toc-lit-row"><div class="toc-lit-btn" style="cursor:default;opacity:.8"><span class="ln">📄 '+esc(it.label)+'</span>'+(it.rangeTxt?'<span class="lr">'+esc(it.rangeTxt)+'</span>':'')+'</div></div>';
  }).join('');
  box.querySelectorAll('[data-toclit]').forEach(btn=>{
    btn.onclick=()=>{
      const url=btn.dataset.tocliturl,lbl=btn.dataset.toclitlbl||'Source PDF',pg=Math.max(1,+btn.dataset.toclitpg||1);
      if(url)openSplitPdf(url,lbl,pg);
    };
  });
}

/* ---------- Side-by-Side Split PDF View (#6) ---------- */
let splitPdfBaseUrl='';
function openSplitPdf(baseUrl,title,page){
  const pane=$('#splitPdf'),frame=$('#splitPdfFrame');if(!pane||!frame)return;
  const pg=Math.max(1,+page||1);
  splitPdfBaseUrl=baseUrl;
  const full=baseUrl+'#page='+pg;
  $('#spdfTitle').textContent='📖 '+title;
  $('#spdfPg').value=String(pg);
  $('#spdfExt').href=full;
  pane.hidden=false;
  frame.src='about:blank';
  requestAnimationFrame(()=>{frame.src=full;relayout()});
  $('#toc').classList.remove('open');
}
function closeSplitPdf(){
  const pane=$('#splitPdf'),frame=$('#splitPdfFrame');if(!pane)return;
  if(!pane.hidden){pane.hidden=true;if(frame)frame.src='about:blank';relayout()}
}
if($('#spdfClose'))$('#spdfClose').onclick=closeSplitPdf;
if($('#spdfGo'))$('#spdfGo').onclick=()=>{
  if(!splitPdfBaseUrl)return;
  const pg=Math.max(1,parseInt($('#spdfPg').value,10)||1);
  const full=splitPdfBaseUrl+'#page='+pg;
  $('#spdfExt').href=full;
  const f=$('#splitPdfFrame');f.src='about:blank';requestAnimationFrame(()=>{f.src=full});
};
if($('#spdfPg'))$('#spdfPg').onkeydown=e=>{if(e.key==='Enter')$('#spdfGo').click()};
{const g=$('#splitGrip'),pane=$('#splitPdf');
 if(g&&pane){
   let d=null;
   g.addEventListener('pointerdown',e=>{e.preventDefault();g.setPointerCapture(e.pointerId);g.classList.add('on');d={right:pane.getBoundingClientRect().right}});
   g.addEventListener('pointermove',e=>{if(!d)return;const w=Math.max(280,Math.min(Math.round(window.innerWidth*0.72),Math.round(d.right-e.clientX)));pane.style.setProperty('--splitW',w+'px')});
   const up=()=>{if(!d)return;d=null;g.classList.remove('on');relayout()};
   g.addEventListener('pointerup',up);g.addEventListener('pointercancel',up);
   g.addEventListener('dblclick',()=>{pane.style.removeProperty('--splitW');relayout()});
 }}

$('#roadList').addEventListener('change',e=>{
  const chk=e.target.closest('[data-rmchk]');
  if(chk)toggleRoadmapCheck(chk.dataset.rmchk,chk.checked);
});

$('#roadList').addEventListener('click',async e=>{
  const openB=e.target.closest('[data-rmopen]');
  if(openB){
    const slug=openB.dataset.rmopen;
    const l=await store.getLec(slug).catch(()=>null);
    if(!l){status('Could not open studio.',false);return}
    lec=l;openUI();return;
  }
  const spawnB=e.target.closest('[data-rmspawn]');
  if(spawnB){
    const nid=spawnB.dataset.rmspawn,isRes=spawnB.dataset.res==='1';
    status('Slicing focused PDF page ranges for '+nid+' from roadmap.md…',true);
    try{
      const r=await fetch('/api/roadmap/slice/'+encodeURIComponent(nid));
      if(!r.ok)throw new Error('HTTP '+r.status);
      const data=await r.json();
      const node=data.node;
      clearRefs();
      const files=[];
      for(const att of(data.attachments||[])){
        const u8=b64ToBytes(att.pdfBytesB64);
        files.push(new File([u8],att.name,{type:'application/pdf'}));
      }
      if(files.length)await addRefs(files);
      $('#topic').value=latexToUnicode(node.id+': '+node.title);
      const reqLines=(node.checks||[]).map(c=>latexToUnicode((c.level?'['+c.level+'] ':'')+c.text));
      if(node.skips&&node.skips.length)reqLines.push('SKIP / OUT OF SCOPE FOR NOW: '+latexToUnicode(node.skips.join('; ')));
      $('#topics').value=reqLines.join('\n');
      $('#linkedNodeId').value=node.id;
      $('#verGroup').value=node.id;
      $('#resModeChk').checked=isRes;
      if(document.querySelector('[name=dur]:checked')?.value==='auto')durHint();
      else pickNearestDurRadio(node.estimatedMinutes||120);
      $('#formHeading').textContent=isRes?'🔬 Launch Research Exploration Pad ('+node.id+')':'🚀 Compose Lecture for '+node.id;
      $('#topic').scrollIntoView({behavior:'smooth',block:'center'});
      $('#goBtn').focus();
      const sliceDesc=(data.attachments||[]).map(a=>a.sourceName+' ('+a.pagesExtracted+' sliced pp.)').join(', ');
      status('Loaded '+node.id+' into Composer'+(sliceDesc?' with sliced PDFs: '+sliceDesc:'')+'! Click "Start Lecture" when ready.',false);
    }catch(err){status('Could not slice roadmap PDFs: '+errMsg(err),false)}
  }
});

