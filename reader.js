'use strict';

// Reading prose is an independently reviewed overlay. Canonical records remain
// available in the source view; only declared display boundaries may change.
const READING_LEVELS=['beginner','intermediate','advanced'];
const READING_LABELS={beginner:'Foundations',intermediate:'Closer study',advanced:'In depth'};
let readingGeneration=0,readingCurrent=null;
let readingLoadedSearch=[],readingSearchError='';
const readingPacks=new Map();
let readingParagraphs=new Map(),readingGroups=new Map();
let readingCorrections=new Map();
let readingWitnessNotes=new Map();

function readingAvailable(){return D?.reading?.schemaVersion===1;}
function prepareReading(){
 readingPacks.clear();readingCurrent=null;readingLoadedSearch=[];readingSearchError='';
 readingParagraphs=new Map((D.translation?.records||[]).flatMap(record=>record.paragraphs.map(paragraph=>[paragraph.id,{paragraph,record}])));
 readingGroups=new Map();readingCorrections=new Map();readingWitnessNotes=new Map();
}
async function prepareReadingWitnessNotes(){
 const compiled=new Map(),pack=D.reading?.witnessNotes;
 if(!pack){readingWitnessNotes=compiled;return;}
 if(pack.schemaVersion!==1||!Array.isArray(pack.items)||pack.items.length>1)throw new Error('The source-witness reading notes are invalid.');
 for(const item of pack.items){
  const found=readingParagraphs.get(item.paragraphId),url='https://media.col.org.il/files/uploads/original/2019/03/5c9cc0d177eb2_1553776849.pdf#page=228';
  if(item.id!=='yiddish-alef-print-111b'||item.paragraphId!=='sy-f111b-p001-en-002'||!found||item.sourceUrl!==url||item.printedPage!==222||item.pdfPage!==228||item.sourcePdfSha256!=='8dcb68f5244a1073ad00f6e68da315c17764f222462670ed02e4de9e5f04a353'||JSON.stringify(item.printedReading)!==JSON.stringify(['אז','אליין','פאר'])||JSON.stringify(item.onlineReading)!==JSON.stringify(['„ז','„ליין','פ„ר'])||typeof item.title!=='string'||!item.title.trim()||typeof item.text!=='string'||!item.text.trim())throw new Error('A source-witness note lacks its reviewed identity.');
  const raw=found.paragraph.sourceHebrew,digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),n=>n.toString(16).padStart(2,'0')).join('');
  if(digest!==item.sourceHebrewSha256)throw new Error('A source-witness note does not match the original Hebrew.');
  compiled.set(item.paragraphId,{...item,rawHebrew:raw});
 }
 readingWitnessNotes=compiled;
}
function readingWitnessNoteBody(id){
 const item=readingWitnessNotes.get(id);if(!item)return '';
 if(readingParagraphs.get(id)?.paragraph.sourceHebrew!==item.rawHebrew)throw new Error('The Hebrew source changed after its reading note was checked.');
 return `<section class="reading-witness-note"><p class="small muted">Project reading note · ${E(item.title)}</p><p>${E(item.text)}</p><p><a href="${E(item.sourceUrl)}" target="_blank" rel="noopener">Inspect the printed Kehot page</a></p></section>`;
}
function readingWitnessNote(id){const body=readingWitnessNoteBody(id);return body?`<details class="source-editorial-context"><summary>Project reading note · ${E(readingWitnessNotes.get(id).title)}</summary>${body}</details>`:'';}
function readingDescriptor(n){return D.reading?.chapters?.find(c=>Number(c.chapterNumber)===Number(n));}
function readingChapterNumber(value){return value==='intro'?0:Number(value);}
function readingPath(descriptor){
 if(!descriptor||!/^reading\/[a-zA-Z0-9_./-]+\.json$/.test(descriptor.path||'')||descriptor.path.includes('..')||!/^([a-f0-9]{64})$/.test(descriptor.sha256||''))throw new Error('This reading edition has an invalid file reference.');
 return descriptor.path;
}
async function readingLoad(descriptor){
 const path=readingPath(descriptor),key=path+':'+descriptor.sha256;
 if(!readingPacks.has(key))readingPacks.set(key,(async()=>{
  const response=await fetch(versionedFile(path),{cache:'no-cache'});
  if(!response.ok)throw new Error('The reading text could not be loaded.');
  const bytes=await response.arrayBuffer();
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
  if(digest!==descriptor.sha256)throw new Error('The reading file does not match this edition. Please reload before continuing.');
  const pack=JSON.parse(new TextDecoder().decode(bytes));
  if(pack.schemaVersion!==1)throw new Error('This reading file uses an unsupported edition format.');
  return pack;
 })().catch(error=>{readingPacks.delete(key);throw error;}));
 return readingPacks.get(key);
}
function readingPrimaryText(p){return (p.segments||[]).filter(s=>s.type==='translation').map(s=>s.text).join('');}
function readingApprovedCorrection(join){
 if(!join?.correctionId&&!join?.elideRightPrefix)return null;
 const item=readingCorrections.get(join.correctionId);
 if(join.correctionId!=='reading-ch04-duplicate-predicate'||join.elideRightPrefix!=='appears to him'||join.leftParagraphId!=='sy-f111b-p002-en-009'||join.rightParagraphId!=='sy-f112a-p001-en-001'||!item||item.leftParagraphId!==join.leftParagraphId||item.rightParagraphId!==join.rightParagraphId||item.elideRightPrefix!==join.elideRightPrefix)throw new Error('A reading correction lacks its approved source record.');
 return item;
}
async function readingLoadCorrections(){
 if(!D.reading.corrections)return;
 const pack=await readingLoad(D.reading.corrections);readingCorrections=new Map((pack.items||[]).map(item=>[item.id,item]));
}
function readingDisplayPieces(group){
 const joins=new Map((group.joins||[]).map(j=>[j.leftParagraphId+'|'+j.rightParagraphId,j]));
 return group.paragraphIds.map((id,index)=>{
  const found=readingParagraphs.get(id);if(!found)throw new Error('A passage in this reading edition is missing.');
  let text=readingPrimaryText(found.paragraph);
  const left=joins.get(group.paragraphIds[index-1]+'|'+id),right=joins.get(id+'|'+group.paragraphIds[index+1]);
  if(left?.suppressRightDash){if(!/^\s*—/.test(text))throw new Error('A declared reading boundary does not match its source.');text=text.replace(/^(\s*)—/,'$1');}
  if(right?.suppressLeftDash){if(!/—\s*$/.test(text))throw new Error('A declared reading boundary does not match its source.');text=text.replace(/—(\s*)$/,'$1');}
  if(left)text=text.replace(/^\s+/,'');if(right)text=text.replace(/\s+$/,'');
  if(left?.correctionId||left?.elideRightPrefix){const correction=readingApprovedCorrection(left);if(!text.startsWith(correction.elideRightPrefix))throw new Error('A reading correction does not match the original words.');text=text.slice(correction.elideRightPrefix.length);}
  return {id,text,before:index?(left?.space==='none'?'':' '):'',found};
 });
}
function readingValidateFlows(pack){
 const chapters=new Map();
 for(const c of pack.chapters||[]){
  if(chapters.has(c.chapterNumber))throw new Error('The reading flow repeats a chapter.');
  const expected=[...readingParagraphs].filter(([,v])=>Number(v.record.chapterNumber||0)===Number(c.chapterNumber)).map(([id])=>id);
  const actual=(c.groups||[]).flatMap(g=>g.paragraphIds||[]);
  if(JSON.stringify(actual)!==JSON.stringify(expected))throw new Error('The reading flow does not preserve the complete ordered text.');
  const groupIds=new Set();
  for(const g of c.groups||[]){
   if(!g.id||groupIds.has(g.id))throw new Error('The reading flow repeats a group.');groupIds.add(g.id);
   if((g.joins||[]).length!==Math.max(0,g.paragraphIds.length-1))throw new Error('A reading boundary has not been declared.');
   for(let i=1;i<g.paragraphIds.length;i++){
    const j=g.joins.find(j=>j.leftParagraphId===g.paragraphIds[i-1]&&j.rightParagraphId===g.paragraphIds[i]);
    if(!j||!['space','none'].includes(j.space)||!j.reason)throw new Error('A reading boundary is invalid.');
   }
   readingDisplayPieces(g);
  }
  chapters.set(Number(c.chapterNumber),c.groups);
 }
 return chapters;
}
async function readingFlow(n){
 if(!readingGroups.size){const [pack]=await Promise.all([readingLoad(D.reading.primaryFlows),readingLoadCorrections()]);readingGroups=readingValidateFlows(pack);}
 if(!readingGroups.has(n))throw new Error('The continuous text for this section is unavailable.');
 return readingGroups.get(n);
}
function readingValidateChapter(pack,n){
 if(Number(pack.chapterNumber)!==n||!pack.title||!pack.levels)throw new Error('The explanation does not match this section.');
 for(const code of READING_LEVELS){const article=pack.levels[code];if(!article?.id||!article.orientation||!article.sections?.length)throw new Error('This section does not yet have its complete explanations.');const ids=new Set();for(const s of article.sections){if(!s.id||ids.has(s.id)||!s.paragraphs?.length||s.paragraphs.some(p=>typeof p!=='string'||!p.trim()))throw new Error('An explanation section is incomplete.');ids.add(s.id);for(const id of s.baseParagraphIds||[])if(!readingParagraphs.has(id))throw new Error('An explanation refers to a missing passage.');}}
 return pack;
}
function readingLink(n,view,query=new URLSearchParams(),extra={}){
 const q=new URLSearchParams(query);q.set('view',view);q.set('level',extra.level||level);
 for(const [key,value]of Object.entries(extra))if(key!=='level'){if(value===null)q.delete(key);else q.set(key,value);}
 return `translation/${n||'intro'}?${q}`;
}
function readingNavigation(n,view,query){return `<nav class="chapter-nav" aria-label="Sections">${n?link(readingLink(n-1,view,query,{paragraph:null,passage:null,explanation:null}),n===1?'Previous · Introduction':`Previous · Section ${n-1}`):'<span></span>'}${n<54?link(readingLink(n+1,view,query,{paragraph:null,passage:null,explanation:null}),`Next · Section ${n+1}`):link('translation','Contents')}</nav>`;}
function readingArticle(pack,code){const article=pack.levels[code];return `<article class="reading-prose teaching-prose" aria-label="${READING_LABELS[code]} explanation"><p class="reading-credit">Project teaching · ${READING_LABELS[code]}</p>${article.sections.map(s=>`<section class="reading-teaching-section" id="${E(s.id)}" data-reading-section="${E(s.id)}" data-reading-anchor="${E(s.primaryAnchorId||(s.baseParagraphIds||[]).find(id=>Number(readingParagraphs.get(id)?.record.chapterNumber||0)===pack.chapterNumber)||'')}">${s.heading?`<h2>${E(s.heading)}</h2>`:''}${s.paragraphs.map(p=>`<p dir="auto">${E(p)}</p>`).join('')}</section>`).join('')}</article>`;}
function readingPrimary(groups){return `<article class="reading-prose primary-prose" aria-label="The primary argument in English"><p class="reading-credit">Rabbi Dovber of Lubavitch · The Mitteler Rebbe<br><span>English translation; editorial additions available in help</span></p>${groups.map(g=>`<p class="reading-primary-group" data-reading-group="${E(g.id)}">${readingDisplayPieces(g).map(piece=>`${piece.before}<span id="${E(piece.id)}" data-reading-paragraph="${E(piece.id)}">${E(piece.text)}</span>`).join('')}</p>`).join('')}</article>`;}
async function readingRead(n,query,view='text',scroll=true){
 const generation=++readingGeneration,descriptor=readingDescriptor(n);
 if(!descriptor)return missing();
 sourceCloseAll();
 setMain('<main id="main" class="shell reading-shell"><p class="loading" role="status">Opening this section…</p></main>','translation');document.getElementById('app').setAttribute('aria-busy','true');
 try{
  const [chapter,groups]=await Promise.all([readingLoad(descriptor).then(p=>readingValidateChapter(p,n)),readingFlow(n)]);
  if(generation!==readingGeneration)return;
  readingCurrent={n,view,query:new URLSearchParams(query),chapter,groups};
  const q=readingCurrent.query,article=chapter.levels[level],nav=readingNavigation(n,view,q);
  const tabs=['text','explanation'].map(v=>link(readingLink(n,v,q),v==='text'?'Text':'Explanation',v===view?'current':'')).join('');
  setMain(`<main id="main" class="shell reading-shell"><header class="reading-heading">${nav}<p class="eyebrow">${n?'SECTION '+n:'INTRODUCTION'}</p><h1>${E(chapter.title)}</h1><p class="reading-orientation">${E(article.orientation)}</p></header><div class="reading-controls"><nav class="reading-views" aria-label="Read the text or its explanation">${tabs}</nav><label class="reading-level-control" for="reading-level">Explanation level<select id="reading-level">${READING_LEVELS.map(code=>`<option value="${code}"${code===level?' selected':''}>${READING_LABELS[code]}</option>`).join('')}</select></label><button type="button" class="button secondary" data-reading-help>Help & sources</button></div><div class="reading-body">${view==='explanation'?readingArticle(chapter,level):readingPrimary(groups)}</div><footer class="reading-end">${nav}<p>${link('translation','Contents')} · ${link('translation/glossary','Glossary')}</p></footer></main>`,'translation');
  document.querySelector(`.reading-views a.${view==='text'?'current':'current'}`)?.setAttribute('aria-current','page');
  studyStorageSet('shaar-last-section',n?String(n):'intro');
  document.title=`${n?'Section '+n:'Introduction'} · ${view==='text'?'Text':READING_LABELS[level]} · Shaar Hayichud`;
  if(q.has('lesson'))courseReturnToLesson(q);
 if(scroll){
  const target=readingTarget(q),focus=target||document.getElementById('main');
  await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
  if(generation!==readingGeneration||!focus?.isConnected||document.getElementById('source-dialog')?.open)return;
  focus.tabIndex=-1;focus.focus({preventScroll:true});if(target)readingScrollTarget(target);else window.scrollTo({top:0,behavior:'instant'});
 }
 }catch(error){if(generation!==readingGeneration)return;setMain(`<main id="main" class="shell prose"><h1>This section could not be opened</h1><p role="alert">${E(error.message)}</p><button type="button" class="button" data-reading-retry>Try again</button><p>${link('translation','Return to contents')}</p></main>`,'translation');}
}
function readingScrollTarget(target){
 target.scrollIntoView({block:'start',behavior:'instant'});
 const top=(document.querySelector('.reading-controls')?.getBoundingClientRect().bottom||0)+16,actual=target.getBoundingClientRect().top;
 if(actual<top)window.scrollBy({top:actual-top,behavior:'instant'});
}
function readingTarget(query){
 let target=document.getElementById(query.get('explanation')||'');
 if(!target&&readingCurrent?.view==='explanation'&&query.get('frame')){const s=readingCurrent.chapter.levels[level].sections.find(s=>s.continuityKey===query.get('frame'));target=s&&document.getElementById(s.id);}
 const paragraph=query.get('paragraph');
 if(!target&&readingCurrent?.view==='explanation'&&paragraph){const sections=readingCurrent.chapter.levels[level].sections;const s=sections.find(s=>(s.baseParagraphIds||[]).includes(paragraph));target=s&&document.getElementById(s.id);}
 if(!target&&paragraph)target=document.getElementById(paragraph);
 if(!target&&query.has('passage')){const record=(D.translation?.records||[]).find(r=>r.passageId===query.get('passage'));target=record&&document.getElementById(record.paragraphs[0]?.id);}
 if(target)target.tabIndex=-1;return target;
}
function readingVisibleContext(){
 if(!readingCurrent)return {};
 const selector=readingCurrent.view==='text'?'[data-reading-paragraph]':'[data-reading-section]';
 const elements=[...document.querySelectorAll(selector)];
 const toolbar=document.querySelector('.reading-controls'),top=Math.max(0,toolbar?.getBoundingClientRect().bottom||0)+20,point=top+Math.max(0,innerHeight-top)*.28;
 const selected=elements.find(e=>{const r=e.getBoundingClientRect();return r.top<=point&&r.bottom>=point;})||elements.filter(e=>e.getBoundingClientRect().bottom>top).sort((a,b)=>Math.abs(a.getBoundingClientRect().top-point)-Math.abs(b.getBoundingClientRect().top-point))[0]||elements.at(-1);
 if(!selected)return {};
 if(readingCurrent.view==='text'){
  const paragraph=selected.dataset.readingParagraph,prior=Object.values(readingCurrent.chapter.levels).flatMap(a=>a.sections).find(s=>s.id===readingCurrent.query.get('explanation'));
  return prior?.baseParagraphIds?.includes(paragraph)?{paragraph,explanation:prior.id,frame:prior.continuityKey||null}:{paragraph,explanation:null,frame:null};
 }
 const section=readingCurrent.chapter.levels[level].sections.find(s=>s.id===selected.dataset.readingSection);
 return {paragraph:selected.dataset.readingAnchor||null,explanation:selected.dataset.readingSection,frame:section?.continuityKey||null};
}
function readingSectionContext(){
 const position=readingVisibleContext(),article=readingCurrent?.chapter.levels[level];
 return article?.sections.find(s=>s.id===position.explanation)||article?.sections.find(s=>position.frame&&s.continuityKey===position.frame)||article?.sections.find(s=>(s.baseParagraphIds||[]).includes(position.paragraph))||(readingCurrent?.view==='explanation'?article?.sections[0]:undefined);
}
function readingHelp(trigger){
 if(!readingCurrent)return;
 const section=readingSectionContext(),position=readingVisibleContext();
 const primaryIds=[...new Set([position.paragraph,...(section?.baseParagraphIds||[])].filter(Boolean))];
 const hasCorrection=readingCurrent.groups.some(g=>g.joins.some(j=>j.correctionId)||g.paragraphIds.some(id=>readingWitnessNotes.has(id)));
 const body=`<p class="reading-help-location">${readingCurrent.n?'Section '+readingCurrent.n:'Introduction'} · ${E(section?.heading||'The current passage')}</p><p>Read another explanation or inspect its sources here. Closing help returns to your place.</p><div class="reading-help-options"><button class="button secondary" data-reading-help-kind="primary">Hebrew, translation & editorial notes</button><button class="button secondary" data-reading-help-kind="commentary">Walters & comparisons</button><button class="button secondary" data-reading-help-kind="sources">Sources for this explanation</button>${hasCorrection?'<button class="text-link" data-reading-help-kind="reading-notes">Reading notes on this section</button>':''}</div>`;
 readingCurrent.helpSection=section;readingCurrent.helpBaseIds=primaryIds;
 openStudySource('Help with this passage',body,trigger);
}
function readingHelpContent(kind,trigger){
 const c=readingCurrent;if(!c)return;const s=c.helpSection,ids=c.helpBaseIds||[];
 if(kind==='primary'){
  const found=ids.map(id=>readingParagraphs.get(id)).filter(Boolean);
  openStudySource('The primary text and editorial explanations',`<p>The original records remain unchanged. Square brackets identify editorial explanations; their complete sources are available below.</p>${found.length?found.map(x=>baseSourceParagraph(x.paragraph,x.record,false,'reading-help-')).join(''):'<p>Choose a passage in this section.</p>'}`,trigger);
 }else if(kind==='sources'){
  const sourceIds=[...new Set(s?.sourceDiscussionIds||[])];
  openStudySource('Sources for this explanation',sourceIds.length?`<p>These sources support the current movement of the explanation. Their scope and qualifications belong to each discussion.</p><ul>${sourceIds.map(id=>{const d=discussionFor(id);return d?`<li>${sourceDiscussionButton(id,d.title)}</li>`:'';}).join('')}</ul>`:'<p>No separate source discussion is attached to this part of the project teaching. The primary passage remains available in help.</p>',trigger);
 }else if(kind==='commentary'){
  const base=new Set(ids),explicit=new Set(s?.manuscriptParagraphIds||[]),compIds=new Set(s?.comparisonIds||[]);
  const alignments=(D.commentary?.alignments||[]).filter(a=>(a.baseParagraphIds||[]).some(id=>base.has(id))||(a.manuscriptParagraphIds||[]).some(id=>explicit.has(id)));
  const comparisons=(D.commentary?.comparisons||[]).filter(a=>compIds.has(a.id)||(a.baseParagraphIds||[]).some(id=>base.has(id)));
  const relevant=commentaryForReading(()=>commentarySelection(alignments,comparisons,{title:'Additional commentary',paragraphIds:[...explicit],guidance:false}));
  openStudySource('Walters and project comparisons',`${relevant||'<p>No passage-level alignment is recorded here.</p>'}<p><button class="button secondary" data-reading-help-kind="manuscript">Read Walters’s complete section here</button></p>`,trigger);
 }else if(kind==='manuscript'){
  readingOpenManuscript(String(c.n),new URLSearchParams(),trigger);
 }else if(kind==='reading-notes'){
  const corrections=c.groups.flatMap(g=>g.joins).filter(j=>j.correctionId).map(j=>readingApprovedCorrection(j));
  const notes=c.groups.flatMap(g=>g.paragraphIds).filter(id=>readingWitnessNotes.has(id)).map(readingWitnessNoteBody).join('');
  openStudySource('Reading notes',corrections.map(readingCorrectionBody).join('')+notes,trigger);
 }
}
function readingCorrectionBody(item){
 const left=readingParagraphs.get(item.leftParagraphId),right=readingParagraphs.get(item.rightParagraphId);
 return `<section class="reading-correction"><h3>Joining the folio continuation</h3><p>${E(item.reason)}</p><p>The reading view corrects this recorded overlap. The original source records remain verbatim below.</p><blockquote>${E(readingPrimaryText(left.paragraph))}</blockquote><blockquote>${E(readingPrimaryText(right.paragraph))}</blockquote><p><button class="text-link" data-base-paragraph="${E(item.leftParagraphId)}">Inspect the original Hebrew and English</button></p></section>`;
}
function readingBoundaryNote(id){const item=[...readingCorrections.values()].find(item=>[item.leftParagraphId,item.rightParagraphId].includes(id));return item?`<details class="source-editorial-context reading-boundary-note"><summary>A recorded overlap in the continuous reading view</summary>${readingCorrectionBody(item)}</details>`:'';}
function readingOpenManuscript(id,query,trigger){
 const exact=commentaryUnitMap.get(id),units=exact?[exact]:commentaryUnitsForChapter(commentaryChapter(id));
 const paragraphs=(D.commentary?.paragraphs||[]).filter(p=>units.some(u=>u.id===p.unitId)),retained=commentaryRetainedContext(paragraphs),prefix='reading-manuscript-'+(++commentaryRenderSequence);
 const comparisons=(D.commentary?.comparisons||[]).filter(c=>c.id===query.get('comparison'));
 openStudySource('Walters · supplied manuscript',`<p class="commentary-credit">${E(commentaryAuthor())}</p><p>Supplied wording, notes and unfinished passages are preserved. The manuscript has its own voice, distinct from the primary text and project teaching.</p>${commentaryForReading(()=>comparisons.map(c=>commentaryComparison(c,prefix)).join('')+paragraphs.map(p=>commentaryParagraph(p,prefix,false,retained)).join(''))}`,trigger);
 const target=query.get('paragraph');if(target)document.getElementById(prefix+'-'+target)?.scrollIntoView({block:'start',behavior:'instant'});
}
async function readingEnsureCourse(id){
 const descriptor=D.reading?.courses?.find(c=>c.courseId===id);if(!descriptor)return;
 const pack=await readingLoad(descriptor),course=pack.course;
 const current=D.courses?.items?.find(c=>c.id===id);
 if(!current||course?.id!==id||JSON.stringify(course.lessons?.map(l=>l.id))!==JSON.stringify(current.lessons.map(l=>l.id)))throw new Error('The course reading file does not preserve its lesson identities.');
 D.courses.items[D.courses.items.indexOf(current)]=course;prepareCourses();
}
async function readingSearchEntries(){
 if(!D.reading?.search)return [];
 const pack=await readingLoad(D.reading.search);return pack.entries||[];
}
function readingSearchResults(entries,query){return entries.filter(e=>norm(e.text+' '+e.title).includes(query)).map(e=>({type:e.lessonId?'Course lesson':'Explanation',title:e.title,body:e.text,url:e.lessonId?'lesson/'+encodeURIComponent(e.lessonId):readingLink(e.chapterNumber,'explanation',new URLSearchParams(),{level:e.level,explanation:e.sectionId})}));}
function readingDeliveryURL(format){
 if(!/^downloads\/(?:reading\/[a-f0-9]{16}\/)?[a-zA-Z0-9._-]+\.(pdf|docx|pptx|zip|html)$/.test(format?.path||''))return '';
 const canonical='https://www.benonionline.com/shaar-hayichud/'+format.path;
 return format.url===undefined?versionedFile(format.path):format.url===canonical?canonical:'';
}
function readingDeliveryFormatLinks(item,labels={}){return Object.entries(item?.formats||{}).map(([name,format])=>{const url=readingDeliveryURL(format);return url?`<a href="${E(url)}"${['pdf','html'].includes(name)?' target="_blank" rel="noopener"':' download'}>${E(labels[name]||(name==='html'?(item.kind==='presentation'?'Read slides':'Read edition'):name.toUpperCase()))}</a>`:'';}).filter(Boolean).join(' · ');}
function readingDeliveryCards(items){return items.map(item=>`<section class="card reading-download" id="download-${E(item.id)}"><h3>${E(item.title)}</h3>${item.summary?P(item.summary):''}<p class="reading-download-formats">${readingDeliveryFormatLinks(item)}</p>${item.companionIds?.length?`<details class="reading-download-companions"><summary>Complete supporting companions · ${item.companionIds.length}</summary><p>${item.companionIds.map(id=>{const companion=D.reading.deliveries.items.find(x=>x.id===id);return companion?`<a href="#/reference?download=${encodeURIComponent(id)}">${E(companion.title)}</a>`:'';}).filter(Boolean).join(' · ')}</p></details>`:''}</section>`).join('');}
function readingDownloadGroups(items){
 const readings=items.filter(x=>x.kind==='reading'),companions=items.filter(x=>x.kind==='companion'),bundles=items.filter(x=>x.kind==='companion-bundle');
 const courseIds=['foundations','closer-study','in-depth'],labels={foundations:'Foundations','closer-study':'Closer study','in-depth':'In depth'};
 const courses=courseIds.map(id=>{const entries=items.filter(x=>x.courseId===id&&['course','offline-bundle'].includes(x.kind));return entries.length?`<section class="reading-course-downloads"><h3>${labels[id]}</h3><ul>${entries.map(item=>`<li><strong>${E(item.title)}</strong><p>${readingDeliveryFormatLinks(item)}</p>${item.summary?P(item.summary):''}</li>`).join('')}</ul></section>`:'';}).join('');
 const lessons=courseIds.map(id=>{const entries=items.filter(x=>x.kind==='presentation'&&x.courseId===id);return entries.length?`<details class="source-block reading-lesson-downloads"><summary>${labels[id]} · ${entries.length} lessons</summary>${readingDeliveryCards(entries)}</details>`:'';}).join('');
 const known=new Set(['reading','course','offline-bundle','companion','companion-bundle','presentation']),other=items.filter(x=>!known.has(x.kind));
 return `${readings.length?'<h2>Reading editions</h2><div class="reading-download-list">'+readingDeliveryCards(readings)+'</div>':''}${courses?'<h2>Course collections</h2><p>Choose a workbook or teacher guide, or download its matched offline collection with complete companions.</p>'+courses:''}${bundles.length||companions.length?'<h2>Complete supporting sources</h2>'+readingDeliveryCards(bundles)+(companions.length?`<details class="source-block reading-companion-downloads"><summary>Individual source companions · ${companions.length} books</summary>${readingDeliveryCards(companions)}</details>`:''):''}${lessons?'<h2>Individual lesson presentations</h2>'+lessons:''}${other.length?'<details class="source-block"><summary>Other editions</summary>'+readingDeliveryCards(other)+'</details>':''}`;
}
function readingDownloads(query){
 const items=D.reading.deliveries.items,focus=query.get('download'),shown=focus?items.filter(x=>x.id===focus):items;
 setMain(`<main id="main" class="shell prose"><p class="eyebrow">SOURCES & DOWNLOADS</p><h1>Continue your study on paper</h1><p class="lead">The reading editions and course materials follow the argument. Their linked companions preserve the full Walters commentary, comparisons and relevant bilingual sources.</p><p>For working source and return links offline, download a complete collection and keep its extracted files together. Individual files link to companions stored beside them.</p>${focus?`<p>${link('reference','All downloads')}</p><div class="reading-download-list">${shown.length?readingDeliveryCards(shown):'<p>This edition is not included in the current downloads.</p>'}</div>`:readingDownloadGroups(items)}<h2>Read the sources here</h2><p>${link('translation','Primary text and explanations')} · ${link('commentary','The complete Walters manuscript')} · ${link('later-sources','Bilingual source discussions')}</p><p>${link('reference?view=archive','Earlier editions, source witnesses and the editorial reference indexes')}</p></main>`,'reference');
 document.title='Sources & downloads · Shaar Hayichud';
}
async function readingRoute(type,id,query,scroll){
 if(!readingAvailable())return false;
 if(type==='reference'&&query.get('view')!=='archive'&&D.reading.deliveries?.items?.length){readingCurrent=null;readingDownloads(query);if(scroll)window.scrollTo({top:0,behavior:'instant'});return true;}
 if(type==='source')await readingLoadCorrections();
 if(['translation','chapter','read'].includes(type)&&id&&id!=='glossary'){
  const n=readingChapterNumber(id);if(!Number.isInteger(n)||n<0||n>54)return false;
  await readingRead(n,query,query.get('view')==='explanation'||type==='chapter'?'explanation':'text',scroll);return true;
 }
 if(['course','lesson'].includes(type)){
  const courseId=type==='course'?id:lessonMap.get(id)?.course.id;if(!courseId)return false;
  const generation=++readingGeneration;
  sourceCloseAll();setMain('<main id="main" class="shell prose"><p class="loading" role="status">Opening the course…</p></main>','courses');document.getElementById('app').setAttribute('aria-busy','true');
  try{await readingEnsureCourse(courseId);await readingFlow(0);}catch(error){if(generation===readingGeneration)setMain(`<main id="main" class="shell prose"><h1>This course could not be opened</h1><p role="alert">${E(error.message)}</p><button class="button" data-reading-retry>Try again</button></main>`);return true;}
  if(generation!==readingGeneration)return true;
 }
 readingCurrent=null;return false;
}
document.addEventListener('click',event=>{
 const manuscriptLink=event.target.closest('#source-dialog a[href^="#/commentary/"]');if(manuscriptLink){event.preventDefault();event.stopImmediatePropagation();const [path,qs='']=manuscriptLink.hash.slice(2).split('?');readingOpenManuscript(decodeURIComponent(path.slice('commentary/'.length)),new URLSearchParams(qs),manuscriptLink);return;}
 const help=event.target.closest('[data-reading-help]');if(help){readingHelp(help);return;}
 const kind=event.target.closest('[data-reading-help-kind]');if(kind){readingHelpContent(kind.dataset.readingHelpKind,kind);return;}
 if(event.target.closest('[data-reading-retry]')){route();return;}
 const l=event.target.closest('[data-level]');if(l&&readingCurrent){event.stopImmediatePropagation();level=l.dataset.level;studyStorageSet('shaar-study-level',level);const context=readingVisibleContext();location.hash=readingLink(readingCurrent.n,readingCurrent.view,readingCurrent.query,{...context,level});return;}
 const tab=event.target.closest('.reading-views a');if(tab&&readingCurrent){event.preventDefault();const q=new URLSearchParams(tab.hash.split('?')[1]||'');const view=q.get('view')||'text';location.hash=readingLink(readingCurrent.n,view,readingCurrent.query,readingVisibleContext());}
},true);

document.addEventListener('change',event=>{
 if(event.target.id!=='reading-level'||!readingCurrent)return;
 const context=readingVisibleContext();level=event.target.value;studyStorageSet('shaar-study-level',level);
 location.hash=readingLink(readingCurrent.n,readingCurrent.view,readingCurrent.query,{...context,level});
});
