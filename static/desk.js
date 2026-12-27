// Shared workspace navigation and library views.
const workspacePages={home:'Home',lec:'Lectures',book:'PDF library',road:'Roadmap',search:'Search',appearance:'Appearance',compose:'New lecture'};
const sidebarQuery=matchMedia('(max-width: 780px)');
function showSidebar(open){
  $('#home').classList.toggle('side-open',open && sidebarQuery.matches);
  $('#navShade').hidden=!open||!sidebarQuery.matches;
}
function showPage(key){
  if(!Object.hasOwn(workspacePages,key))key='home';
  if(libTab!==key&&!busy)status('');
  libTab=key;
  document.title=key==='home'?'Lecture Pad':workspacePages[key]+' · Lecture Pad';
  document.querySelectorAll('.screen').forEach(el=>el.hidden=el.id!==key+'Sec');
  document.querySelectorAll('.side [data-page]').forEach(el=>{
    if(el.dataset.page===key)el.setAttribute('aria-current','page');
    else el.removeAttribute('aria-current');
  });
  $('#resyncBtn').hidden=!['road','lec','book'].includes(key);
  showSidebar(false);
  $('.workspace').scrollTop=0;
  viewer.scrollTop=0;
  if(key==='search'){$('#queryAll').focus();renderMatches()}
  if(key==='compose')$('#topic').focus({preventScroll:true});
  if(key==='lec')typeset($('#lib'));
  if(key==='road')typeset($('#roadList'));
}
function emptyView(symbol,title,body,files=false){
  return `<div class="empty-view">${icon(symbol,32)}<h2>${title}</h2><p>${body}</p>${files?'<button class="action" data-files>Connect folder</button>':''}</div>`;
}
const shortDate=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric'});
function itemRow(item,book,withPath=false,compact=false){
  const title=esc(latexToUnicode(item.title||item.name||'Untitled'));
  const id=esc(item.id), n=book?item.n:item.pages?.length;
  const page=book&&item.lastPage?'Page '+(item.lastPage+1)+' of '+n:n?n+(n===1?' page':' pages'):'';
  const kind=book?'PDF':item.done?'Completed':item.researchMode?'Research':item.blankMode?'Notes':'Lecture';
  const meta=[compact||!['Lecture','PDF'].includes(kind)?kind:'',page,item.versionNumber>1?'Version '+item.versionNumber:'',withPath?item.folderPath:''].filter(Boolean).map(esc).join(' · ');
  const action=(name,label,sym,extra='')=>`<button class="quiet" data-${name}="${id}" ${extra} aria-label="${label}" title="${label}">${icon(sym,17)}</button>`;
  const open=book?'bopen':'open';
  const actions=book?(item.studioPdfUrl||item.diskPdf?action('buse','Use as source','file-plus-2'):''):action('branch','Create version','git-branch')+action('done',item.done?'Reopen':'Complete',item.done?'rotate-ccw':'circle-check');
  return `<div class="item-row">
    <button class="item-open" data-${open}="${id}">${coverSlot(lectureCovers.select(item))}
      <span><strong dir="auto">${title}</strong><small>${meta}</small></span>
      <time>${item.updated?shortDate.format(new Date(item.updated)):''}</time>${compact?icon('chevron-right',16):''}
    </button>${compact?'':actions+action(book?'bdel':'del',item.docBook||item.studioBook?'Hide':'Delete','trash-2',`data-t="${title}" data-n="${n||0}"`)}
  </div>`;
}
function deskItems(){
  return LIB.map(item=>({item,book:false})).concat(BOOKS.map(item=>({item,book:true})))
    .sort((a,b)=>(b.item.updated||0)-(a.item.updated||0));
}
function renderMatches(){
  const q=$('#queryAll').value.trim().toLowerCase();
  const list=deskItems().filter(({item})=>[item.title,item.topic,item.name,item.folderPath].some(x=>x&&x.toLowerCase().includes(q)));
  $('#matches').innerHTML=list.map(({item,book})=>itemRow(item,book,false,true)).join('')||emptyView('search',q?'No matches':'Nothing to search yet',q?'Try another title or folder.':'Add a lecture or import a PDF first.');
  paintCovers($('#matches'));
}
function refreshDesk(){
  const recent=deskItems().filter(({item,book})=> !book||item.userTouched||item.lastPage||item.annotated?.length||(!item.docBook&&!item.studioBook)).slice(0,4);
  $('#recentBlock').hidden=!recent.length;
  $('#recentRows').innerHTML=recent.map(({item,book})=>itemRow(item,book,false,true)).join('');
  paintCovers($('#recentRows'));
  if(libTab==='search')renderMatches();
}
function resetComposer(){
  for(const id of ['topic','bg','topics','linkedNodeId','verGroup','verNote'])$('#'+id).value='';
  $('#verNote').placeholder='Specific examples, pacing or style';
  $('#resModeChk').checked=false;
  $('#usePedMem').checked=true;
  for(const name of ['dur','lang'])document.querySelector('[name='+name+']').checked=true;
  $('#formHeading').textContent='New lecture';
  $('#advanced').open=false;
  clearRefs();durHint();
}
document.addEventListener('click',async e=>{
  const jump=e.target.closest('[data-page]');
  if(jump){showPage(jump.dataset.page);return}
  const trigger=e.target.closest('[data-trigger]');
  if(trigger){showSidebar(false);$('#barMorePop').hidden=true;document.getElementById(trigger.dataset.trigger).click();return}
  if(e.target.closest('[data-files]')){
    $('#cfgBtn').click();$('[data-settings-tab="files"]').click();
    $(libTab==='book'?'#cfgDocsDir':'#cfgRoadmapPath').focus();return;
  }
  const row=e.target.closest('#recentRows button,#matches button');
  if(row){
    if(row.dataset.bopen){const b=BOOKS.find(x=>x.id===row.dataset.bopen);if(b)openBook(b)}
    else if(row.dataset.open){const full=await store.getLec(row.dataset.open);if(full){lec=full;openUI()}}
  }
});
$('#clearDraft').onclick=()=>{resetComposer();$('#topic').focus()};
$('#queryAll').oninput=renderMatches;
$('#sideToggle').onclick=()=>sidebarQuery.matches?showSidebar(true):$('#home').classList.toggle('collapsed');
$('#navShade').onclick=()=>showSidebar(false);
sidebarQuery.onchange=()=>showSidebar(false);
$('#bookSec').ondragover=e=>e.preventDefault();
$('#bookSec').ondrop=e=>{
  e.preventDefault();
  if(!e.target.closest('#bdrop'))addBook(e.dataTransfer.files[0]);
};

// The expensive paths are drawn only when an item approaches the viewport.
// Replacing a list disconnects its old observer, including unvisited items.
function coverSlot({motif,tone,seed},immediate=false){
  const view=`<svg class="lesson-art" data-motif="${motif}" data-tone="${tone}" data-seed="${seed}" viewBox="0 0 360 150" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.2" preserveAspectRatio="xMidYMid slice">`;
  return view+(immediate?coverArt.draw(motif,seed):'')+'</svg>';
}
const coverObservers=new WeakMap();
function paintCovers(root){
  coverObservers.get(root)?.disconnect();
  const render=el=>{el.innerHTML=coverArt.draw(el.dataset.motif,Number(el.dataset.seed))};
  const covers=root.querySelectorAll('svg[data-motif]');
  if(!window.IntersectionObserver){covers.forEach(render);return}
  const observer=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries)if(isIntersecting){
      observer.unobserve(target);
      render(target);
    }
  },{rootMargin:'240px'});
  coverObservers.set(root,observer);
  covers.forEach(tile=>observer.observe(tile));
}
function lectureLayout(layout){
  $('#lib').classList.toggle('gallery',layout==='gallery');
  for(const btn of $('#lectureView').children)btn.setAttribute('aria-pressed',btn.dataset.layout===layout);
}
lectureLayout(store.ls('lectureLayout')==='list'?'list':'gallery');
$('#lectureView').onclick=e=>{
  const layout=e.target.closest('[data-layout]')?.dataset.layout;
  if(layout){lectureLayout(layout);store.ls('lectureLayout',layout)}
};
$('#examples').innerHTML=starterLessons.map(({title},i)=>`<button class="lesson" data-lesson="${i}">${coverSlot(lectureCovers.samples[i],true)}<strong>${esc(title)}</strong></button>`).join('');
$('#examples').onclick=async e=>{
  const btn=e.target.closest('[data-lesson]');if(!btn||btn.disabled)return;
  btn.disabled=true;
  try{
    await store.ready;
    const starter=Number(btn.dataset.lesson), {title,parts}=starterLessons[starter];
    const id='sample-'+starter;
    let record=LIB.find(x=>x.id===id);
    if(!record && !libraryReady)record=await store.getLec(id);
    if(!record){
      record={id,kind:'lec',starter,title,topic:title,lang:'en',ahead:false,chat:[],created:Date.now(),
        outline:{parts:parts.map(({title,summary})=>({title,summary}))},
        pages:parts.map(({md},i)=>({part:i+1,md,fb:'',rt:''}))};
      await store.putLec(record);
    }
    lec=record;openUI();
  }catch(err){status('Could not open sample. '+errMsg(err),false)}
  finally{btn.disabled=false}
};

// Theme tokens are shared by the entire app, including the PDF recoloring filter.
const surfaces={
  dark:{desk:'#191919',bar:'#131313',panel:'#222222',line:'#353535',ink:'#e3e3e3',mut:'#a5a5a5','on-accent':'#161616'},
  light:{desk:'#fafafa',bar:'#f2f2f2',panel:'#ffffff',line:'#e1e1e1',ink:'#242424',mut:'#646464','on-accent':'#ffffff'}
};
const treeThemes={
  Erez: {scheme:'dark',acc:'#8fc7a1',gold:'#d6b586',art:'cedar'},
  Alon: {scheme:'dark',acc:'#e4ad7d',gold:'#c7be8c',art:'oak'},
  Oren: {scheme:'dark',acc:'#90bde2',gold:'#c9b59a',art:'pine'},
  Brosh:{scheme:'dark',acc:'#d2d2d2',gold:'#a5a5a5',art:'cypress',mono:true},
  Zayit:{scheme:'light',acc:'#556d34',gold:'#865d2b',art:'olive'},
  Shaked:{scheme:'light',acc:'#9c4263',gold:'#886023',art:'almond'},
  Tamar:{scheme:'light',acc:'#995429',gold:'#735126',art:'palm'},
  Shita:{scheme:'light',acc:'#383838',gold:'#656565',art:'acacia',mono:true},
  Pancratium:{scheme:'dark',acc:'#d7b4ff',gold:'#ffd3a3',art:'pancratium',
    surface:{desk:'#17142a',bar:'#100e20',panel:'#24203a',line:'#3d3552',ink:'#f7edff',mut:'#bbb1cc','on-accent':'#221433'}}
};
function applyTree(el,name){
  const {scheme,acc,gold,art,mono,surface}=treeThemes[name];
  const revision=art==='olive'||art==='cypress'?'?v=4':'';
  const tokens={...surfaces[scheme],...surface,acc,gold,botanical:`url("/static/${art}.png${revision}")`};
  for(const [key,value] of Object.entries(tokens))el.style.setProperty('--'+key,value);
  el.dataset.tree=name;
  el.dataset.scheme=scheme;
  el.style.colorScheme=scheme;
  el.classList.toggle('monochrome',!!mono);
}

const penButtons=[...document.querySelectorAll('.ink-sws .sw')];
const normalInks=penButtons.map(b=>[b.dataset.c,b.getAttribute('aria-label')]);
function setInkSwatches({mono,scheme}){
  const grays=['#d5d5d5','#adadad','#868686','#626262','#333333'];
  if(scheme==='light')grays.reverse();
  penButtons.forEach((b,index)=>{
    const [ink,label]=mono?[grays[index],'Gray '+(index+1)]:normalInks[index];
    b.dataset.c=ink;
    b.setAttribute('aria-label',label);
    b.firstElementChild.style.backgroundColor=ink;
    if(b.getAttribute('aria-pressed')==='true')color=ink;
  });
}
let bloomed=store.ls('bloom')===true, taps=0;
function preloadBloom(){
  bloomEffect.prepare();
  for(const file of ['pancratium.png','flower.svg','stars.svg']){
    const image=new Image();
    image.src='/static/'+file;
    image.decode().catch(()=>{});
  }
}
function chooseTree(name){
  if(!Object.hasOwn(treeThemes,name)||(!bloomed&&name==='Pancratium'))name='Erez';
  applyTree(document.documentElement,name);
  setInkSwatches(treeThemes[name]);
  $('.side [data-page="appearance"]').title='Appearance ('+name+')';
  store.ls('tree',name);
  const names=Object.keys(treeThemes).filter(x=>bloomed||x!=='Pancratium');
  const grid=$('#themeGrid');
  if(grid.childElementCount!==names.length){
    $('#themeSel').replaceChildren(...names.map(x=>new Option(x,x)));
    for(const x of names.slice(grid.childElementCount)){
      const button=document.createElement('button');
      button.className='theme-option';
      applyTree(button,x);
      button.innerHTML=`<span class="tree-print" aria-hidden="true"></span><span>${x}${icon('check',16)}</span>`;
      grid.append(button);
    }
  }
  $('#themeSel').value=name;
  for(const tile of grid.children)tile.setAttribute('aria-pressed',tile.dataset.tree===name);
  updateZathuraFilter();
}

// Animate deliberate switches to Pancratium, including the first unlock.
// Restoring a saved theme on load still happens immediately.
async function selectTree(name){
  if($('.bloom-glitch'))return;
  if(name!=='Pancratium'||document.documentElement.dataset.tree===name)return chooseTree(name);
  const reveal=()=>{
    chooseTree(name);
    if(libTab==='appearance'&&!lec){
      $('.theme-option[data-tree="Pancratium"]').scrollIntoView({block:'nearest',behavior:'instant'});
    }
  };
  return bloomEffect.play(reveal);
}
$('#themeSel').onchange=e=>selectTree(e.target.value);
$('#themeGrid').onclick=e=>{
  const key=e.target.closest('.theme-option')?.dataset.tree;
  if(!key||$('.bloom-glitch'))return;
  taps=!bloomed&&key==='Erez'?taps+1:0;
  if(taps===5)preloadBloom();
  if(!bloomed&&taps>=7){
    bloomed=true;
    store.ls('bloom',true);
    return selectTree('Pancratium');
  }
  selectTree(key);
};
chooseTree(store.ls('tree')||'Erez');
showPage('home');
document.querySelectorAll('[data-lucide]').forEach(el=>el.outerHTML=icon(el.dataset.lucide));
document.addEventListener('keydown',e=>{
  // The open picker handles Escape, Space and type-ahead before reader shortcuts.
  if(e.target.closest('option')){e.stopPropagation();return}
  const dialog=document.querySelector('[aria-modal="true"]:not([hidden])');
  if(dialog){
    if(e.key==='Tab'){
      const items=[...dialog.querySelectorAll('button:not([disabled]),input:not([disabled]),textarea,select,a[href],summary')].filter(el=>el.getClientRects().length);
      if(items.length){
        const first=items[0],last=items.at(-1);
        if(!dialog.contains(e.target)||(e.shiftKey?e.target===first:e.target===last)){
          e.preventDefault();(e.shiftKey?last:first).focus();
        }
      }
    }
    if(e.key==='Escape'&&dialog.matches('.pref-overlay')){
      e.preventDefault();e.stopImmediatePropagation();dialog.querySelector('.pref-header button').click();
    }else if(e.key!=='Escape' && !e.target.closest('input,textarea,select') && e.key!=='Enter')e.stopImmediatePropagation();
    return;
  }
  if(!document.body.classList.contains('home')){
    if(e.key==='Escape'&&!$('#barMorePop').hidden){
      $('#barMorePop').hidden=true;$('#barMoreBtn').focus();e.stopImmediatePropagation();
    }
    return;
  }
  if(e.key==='Escape'){
    if($('#home').classList.contains('side-open'))showSidebar(false);
    else if(libTab==='search')showPage('home');
  }
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyK'){e.preventDefault();showPage('search')}
},true);
