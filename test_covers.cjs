// Offline tests for the gallery. Run with node --test test_covers.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {draw,books} = require('./static/cover-art.js');
// Load the same books, in the same order, as the page.
const page=readFileSync(__dirname+'/index.html','utf8');
for(const [,file] of page.matchAll(/src="\/static\/(cover-[\w-]+\.js)"/g))require('./static/'+file);
const {select, collections, samples} = require('./static/covers.js');

test('matching requests have identical covers across titles, versions and devices', () => {
  const cover=select({id:'a',topic:'  Cellular biology:   membrane transport ',title:'Diffusion'});
  assert.deepEqual(cover,select({id:'b',topic:'Cellular Biology: Membrane Transport',title:'Chapter 2',versionNumber:2}));
  assert.equal(cover.motif,'membrane');
  assert.deepEqual(select({name:'New discoveries'}),select({title:'NEW DISCOVERIES'}));
  assert.deepEqual(select({topic:'Fourier series'}),select({starter:0,title:'Renamed sample'}));
  assert.deepEqual(select({topic:'Graph theory'}),samples[1]);
  assert.deepEqual(select({topic:'Orbital mechanics'}),samples[2]);
});

test('narrow subtopics take priority over a shared field', () => {
  const topics=['membrane transport','cell cycle','gene expression','cytoskeleton',
    'organelle dynamics','cell signaling','protein trafficking','stem cell differentiation'];
  const covers=topics.map(t=>select({topic:'Cellular biology: '+t}));
  assert.equal(new Set(covers.map(c=>c.motif)).size,topics.length);
  assert.equal(select({topic:'חלוקת התא ומיטוזה'}).motif,'division');
  assert.equal(select({topic:'Мембранные белки'}).motif,'membrane');
  const first=select({topic:'Protein structure'}), second=select({topic:'Protein trafficking'});
  assert.notEqual(draw(first.motif,first.seed),draw(second.motif,second.seed));
});

test('blank notes, fallback designs and untrusted titles', () => {
  const blank={blankMode:true,id:'note-a',topic:'Interactive Q&A Blank Lecture'};
  assert.notDeepEqual(select(blank),select({...blank,id:'note-b'}));
  assert.deepEqual(select(blank),select({...blank,updated:10}));
  assert.deepEqual(select(blank),select({...blank,title:'Notes · Jan 10'}));
  assert.deepEqual(select({...blank,title:'Graph theory'}),samples[1]);
  const item={topic:'<img src=x onerror="bad()">',id:'a'};
  const {motif,seed}=select(item);
  assert(collections.general.split(' ').includes(motif)||motif.startsWith('general'));
  assert(!draw(motif,seed).includes('<img'));
});

test('subjects are reachable by name and distinguish overlapping course terms', () => {
  const fields=books.filter(b=>!b.id.startsWith('general'));
  for(const book of fields){
    const result=select({topic:book.title});
    assert(book.motifs.includes(result.motif),book.title+' gave '+result.motif);
  }
  const topics={
    'Archaeological excavation':'archaeology', 'Botany':'botany', 'History of photography':'photography',
    'History of jazz':'music', 'Mental health':'psychology', 'Binary trees':'algorithms',
    'Behavioral economics':'economics', 'Machine learning':'ai', 'Database design':'computing',
    'Geology and minerals':'geology', 'Urban planning':'urban', 'Environmental law':'law',
    'Political science':'politics', 'Public policy':'publicpolicy', 'Intro to logistics':'logistics',
    'מבני נתונים':'algorithms', 'Машинное обучение':'ai', 'תולדות האמנות':'visualarts'
  };
  for(const [topic,field] of Object.entries(topics)){
    const {motif}=select({topic});
    assert(motif.startsWith(field+'-'),topic+' gave '+motif);
  }
  assert.equal(select({topic:'How coral reefs form'}).motif,'oceans-coral-reef');
  assert(!select({topic:'Brain development'}).motif.startsWith('weather-'));
  assert(!select({topic:'Electricity'}).motif.startsWith('politics-'));
  assert(!select({topic:'Transportation'}).motif.startsWith('sports-'));
  assert(collections.physics.split(' ').includes(select({topic:'Kinematics'}).motif));
});

test('numbered requests vary while keeping assignments independent of library order', () => {
  const topics=Array.from({length:24},(_,i)=>({topic:'Untitled seminar '+(i+1)}));
  const first=topics.map(select);
  assert.equal(new Set(first.map(r=>r.motif)).size,24);
  const series=Array.from({length:10},(_,i)=>select({topic:'Archaeology '+(i+1)}));
  assert.equal(new Set(series.map(r=>r.motif)).size,10);
  assert.deepEqual(topics.reverse().map(select).reverse(),first);
});

test('every cover renders finite geometry at both ends of the seed range', () => {
  const names=new Set([...Object.values(collections).join(' ').split(' '),...samples.map(s=>s.motif)]);
  for(const book of books){
    assert(book.motifs.length>0&&book.match instanceof RegExp&&!book.match.global&&!book.match.sticky);
    for(const name of book.motifs){
      assert.match(name,/^[a-z0-9-]+$/);
      assert(!names.has(name),name);
      names.add(name);
    }
  }
  assert(names.size>=500);
  const distinct=new Set();
  for(const name of names)for(const seed of [0, 0xffffffff, 8432545]){
    const svg=draw(name,seed);
    assert.match(svg,/<(circle|path|ellipse|polyline|polygon|rect|line)\s/);
    assert.doesNotMatch(svg,/NaN|undefined|Infinity|href|<script|\son\w+=|<image/);
    if(seed===8432545){
      assert(!distinct.has(svg),'Duplicate drawing '+name);
      distinct.add(svg);
    }
  }
});
