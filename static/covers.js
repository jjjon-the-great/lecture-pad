// Cover selection is a pure function of the requested topic. The order of
// results, device, current theme and generated lecture title cannot reshuffle it.
const lectureCovers=(()=>{
  const library=typeof module!=='undefined'&&module.exports?require('./cover-art.js'):coverArt;
  const samples=[
    {motif:'fourier',tone:0,seed:0},
    {motif:'graph',tone:1,seed:0},
    {motif:'orbit',tone:2,seed:0}
  ];
  const sampleTopics=['fourier series','graph theory','orbital mechanics'];
  const collections={
    biology:'cells division organelle membrane helix protein branch petals network sunflower lattice synapse',
    medicine:'pulse cells network division branch helix membrane bell',
    neuroscience:'synapse network spectrum branch interference pulse',
    chemistry:'atom molecule lattice helix protein spectrum prism',
    mathematics:'chords grid rose spiral conic bell wave knot lens fan',
    physics:'field prism wave interference atom conic lens spectrum',
    astronomy:'constellation eclipse spiral conic moonrise',
    computing:'network binary circuit lattice branch grid steps',
    earth:'topography terrain compass tides routes moonrise',
    history:'arches routes compass pages moonrise rosette',
    language:'script pages staves branch spectrum ribbon',
    humanities:'pages arches balance script rosette lens knot',
    society:'network market steps routes bell balance grid',
    arts:'rosette staves spectrum script petals arches fold fan',
    general:'ribbon fan fold moonrise shell loom lens knot sunflower tides rose conic spiral balance'
  };
  // Match the narrower subject before a course prefix such as “Cellular biology”.
  const details=[
    [/membrane|ion channel|osmosis|endocyt|exocyt|ממברנ|קרום התא|мембран/,'membrane'],
    [/mitochond|organelle|golgi|lysosom|chloroplast|endoplasmic|מיטוכונדר|אברונ|митохондр|органелл/,'organelle'],
    [/mitos|meios|cell (division|cycle)|cytokinesis|מיטוז|חלוקת התא|деление клет|митоз/,'division'],
    [/\bdna\b|\brna\b|genom|gene expression|genetic|chromosom|transcription|גנטי|דנ.?א|генет|днк/,'helix'],
    [/cytoskele|microtub|actin filament|שלד התא|цитоскелет/,'lattice'],
    [/protein|enzym|peptide|ribosom|חלבונ|белк/,'protein'],
    [/cell(ular)? signal|signal transduction|receptor|איתות תא|сигнализац/,'synapse'],
    [/stem cell|differentiat.*cell|תאי גזע|стволов.*клет/,'branch'],
    [/cell adhesion|epithel|tissue|רקמות|ткан[еи]/,'cells'],
    [/neural circuits?|neurons?|synap|נוירון|סינפס|нейрон|синапс/,collections.neuroscience],
    [/logistic regression|normal distribution|binomial distribution|התפלגות נורמלית|нормальное распределение/,'bell'],
    [/conservation of (?:energy|momentum|mass)|laws? of motion|newton.?s laws?|חוקי ניוטון|законы ньютона/,collections.physics],
  ];
  const subjects=[
    [/neural net|machine learning|deep learning|למידת מכונה|машинное обуч/,'network binary grid'],
    [/neur|synap|brain|cogniti|perception|memory and learning|מוח|עצב|нейро|мозг|синапс/,collections.neuroscience],
    [/botan|photosynth|plant|flora|צמח|בוטני|ботан|растени/,'petals branch sunflower'],
    [/cardio|heart|heartbeat|לב וכלי|сердц/,'pulse'],
    [/medic|clinical|anatom|immun|health|epidemi|physiol|nutrition|pharmac|disease|patholo|רפוא|בריאות|אנטומי|медиц|анатом|здоров/,collections.medicine],
    [/biolog|ecolog|\bevolution|\bcells?\b|cellular|metaboli|ביולוג|אקולוג|אבולוצ|התא|ביוכימ|биолог|клет|эволюц/,collections.biology],
    [/chemical bond|functional group|organic chem|קשר כימי|химическая связь/,'molecule lattice'],
    [/chemist|molecul|chemical|organic|polymer|acid|crystal|כימי|מולקול|хими|молекул/,collections.chemistry],
    [/astro|solar system|planet|stellar|galax|cosmol|orbital|אסטרונומ|כוכב|קוסמול|астроном|планет/,collections.astronomy],
    [/optic|refraction|אופטי|оптик/,'prism lens interference'],
    [/electr|magnet|חשמל|אלקטר|электр/,'field circuit interference'],
    [/fourier|harmonic|oscillat|waves?\b|פורייה|גלים|фурье|волн/,'wave interference spectrum loom'],
    [/physic|mechanic|quantum|thermo|thermal|relativity|gravity|kinematic|פיזיק|מכני|קוונט|физик|механик|квант/,collections.physics],
    [/probabili|statistic|bayes|regression|הסתבר|סטטיסט|вероят|статист/,'bell spectrum steps'],
    [/graph theory|תורת הגרפים|теория граф/,'chords network branch'],
    [/linear algebra|vector space|matri(x|ces)|אלגברה לינארית|линейная алгебра/,'grid lattice fan'],
    [/comput|program|algorithm|data(base| science| structure)|operating system|software|javascript|python|artificial intelligence|מחשב|תכנות|אלגורית|מבני נתונים|алгорит|программ|информатик/,collections.computing],
    [/math|algebra|calculus|integral|derivative|number theory|geometr|topology|equation|analysis|matrix|vector|combinator|מתמטי|חשבון|אלגבר|גאומטר|אנליזה|математ|алгебр|геометр|теория чисел/,collections.mathematics],
    [/geogra|geolog|map\b|cartograph|climate|landscape|coast|ocean|river|environment|גאוגרפ|גיאוגרפ|אקלים|географ|картограф|геолог/,collections.earth],
    [/linguist|language|grammar|phonetic|translation|speech|hebrew|english|שפה|בלשנו|עברית|язык|лингвист/,collections.language],
    [/ancient|medieval|century|empire|revolution|colonial|עתיק|революц/,collections.history],
    [/supply|demand|market|financ|финанс/,'market steps routes'],
    [/econom|societ|sociolog|trade|business|politic|psycholog|law\b|כלכל|חברה|פסיכול|משפט|эконом|психолог/,collections.society],
    [/music|rhythm|harmon(y|ies)|jazz|composer|מוזיק|מוסיק|קצב|музык|джаз/,'staves spectrum wave script'],
    [/\bart\b|photo|paint|architect|design|אמנות|אומנות|אדריכל|искусств|архитект/,collections.arts],
    [/histor|היסטורי|истори/,collections.history],
    [/philosoph|poe(tr|m)|ethic|literatur|fiction|narrative|myth|novel|religio|theolog|story|stories|moral|פילוסופ|ספרות|שירה|философ|литератур/,collections.humanities],
  ];
  const additional=library.books.filter(book=>!book.id.startsWith('general'));
  const general=collections.general.split(' ').concat(library.books
    .filter(book=>book.id.startsWith('general')).flatMap(book=>book.motifs));
  const labels=new Map();
  for(const {motifs} of additional)for(const id of motifs){
    const label=library.label(id).toLowerCase();
    if(!labels.has(label))labels.set(label,[]);
    labels.get(label).push(id);
  }
  // Recognize a named plate inside longer requests such as "How coral reefs form".
  // Reserve ambiguous single words like "growth" for within-subject matches.
  const phrases=[...labels.keys()].filter(label=>label.includes(' ')).sort((a,b)=>b.length-a.length);
  function candidates(key){
    const detail=details.find(([test])=>test.test(key));
    if(detail)return detail[1].split(' ');
    if(labels.has(key))return labels.get(key);
    const phrase=phrases.find(label=>key.includes(label));
    if(phrase)return labels.get(phrase);
    // Specific multi-word matches win over a broad subject in a course title.
    let best=null,score=0;
    for(const book of additional){
      const hit=key.match(book.match)?.[0];
      // A course prefix such as "History of jazz" carries less information than its subject.
      const weight=book.id==='history'&&/^(history|היסטורי|истори)$/.test(hit)?1:hit?.length;
      if(weight>score){best=book;score=weight}
    }
    if(best){
      const words=key.split(/[^\p{L}\p{N}]+/u);
      const named=best.motifs.filter(id=>words.includes(library.label(id).toLowerCase()));
      return named.length?named:best.motifs;
    }
    return subjects.find(([test])=>test.test(key))?.[1].split(' ')||general;
  }
  function fingerprint(text){
    let h=2166136261;
    for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);
    h=Math.imul(h^(h>>>16),0x7feb352d);
    h=Math.imul(h^(h>>>15),0x846ca68b);
    return (h^(h>>>16))>>>0;
  }
  function select(item){
    const normalize=value=>String(value||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' ');
    const topic=normalize(item.topic), title=normalize(item.title)||normalize(item.name);
    let key=topic||title;
    if(topic==='interactive q&a blank lecture')key=title.startsWith('notes ·')?'':title;
    if(!key){
      // A fresh blank has no subject. Its identity survives reloads and edits.
      key='blank '+item.id;
    }
    const sample=Number.isInteger(item.starter)?item.starter:sampleTopics.indexOf(key);
    if(samples[sample])return samples[sample];
    const pool=candidates(key);
    // Independent choices keep two related topics from receiving identical
    // artwork even if both call for the same recognizable motif.
    // Neighboring numbered lessons walk the pool instead of independently
    // drawing the same plate. Other requests keep the full topic as the key.
    const series=key.match(/^(.*\D)\s*(\d{1,6})$/);
    const offset=series?Number(series[2]):0;
    const index=(fingerprint('motif '+(series?series[1]:key))+offset)%pool.length;
    return {motif:pool[index],tone:fingerprint('tone '+key)%5,seed:fingerprint(key)};
  }
  return {select, samples, collections};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=lectureCovers;
