'use strict';
let sourceDiscussionMap = new Map();
let referenceDiscussionMap = new Map();
let paragraphReferenceMap = new Map();
let referenceResolutionMap = new Map();
let sourceReturnFocus = null;
let sourceFrames=[];
let sourceHistoryHash=null;
let sourceMetadataTypography=new Map();
let sourceProjectCopies=new Map();
const SOURCE_PROJECT_COPY_RULES=Object.freeze([
 {
  "kind": "concept",
  "ownerId": "ch36-gathering-small-vav",
  "fieldPath": [
   "relatedConcepts",
   0,
   "explanation"
  ],
  "sourceTextSha256": "66203dda072c5914ead8df0367fc466e8caddbaf67f12d5235941ffcbef94a05",
  "rawText": "Concentrating an influence is for the connective relation to a recipient;the function supports the symbol without independently proving it.",
  "displayText": "Concentrating an influence is for the connective relation to a recipient; the function supports the symbol without independently proving it."
 },
 {
  "kind": "source",
  "ownerId": "middle-ab-160",
  "fieldPath": [
   "relation"
  ],
  "sourceTextSha256": "de1b11c4d7749656cb82271837925f224fc42d00a4e0c89d1dc0b7984d53e709",
  "rawText": "Distinguishes the light invested in a vessel from the vessel own sustaining vitality and explains the source of the relevant Divine names.",
  "displayText": "Distinguishes the light invested in a vessel from the vessel’s own sustaining vitality and explains the source of the relevant Divine names."
 },
 {
  "kind": "source",
  "ownerId": "middle-ab-1660",
  "fieldPath": [
   "scope"
  ],
  "sourceTextSha256": "65adfc3ccc887631fd9644ab64b749b941a2b3583be369292942165eb2400280",
  "rawText": "Complete explanation of the singular covenant and its two suggested senses of middle, concluding with the reason Tiferet compassion escapes interruption. Ends before a distinct explanation of answering Kaddish with all ones power.",
  "displayText": "Complete explanation of the singular covenant and its two suggested senses of middle, concluding with the reason Tiferet compassion escapes interruption. Ends before a distinct explanation of answering Kaddish with all one’s power."
 },
 {
  "kind": "source",
  "ownerId": "final-four-ch12-rashab5647-published-autograph-note",
  "fieldPath": [
   "editorialNotes",
   1
  ],
  "sourceTextSha256": "3caf604c77ae4c40023ea58bdc323e343189103b1c3e8f11bc1c95a332bb49b6",
  "rawText": "לה׳ is expanded as the discourse incipit להבין; שעה״י here identifies Shaar HaYichud: its chapter 12 supplies the same distinctive intellectual-light, recipient and concise-teaching argument. It is not silently identified with Tanya’s Shaar HaYichud VehaEmunah.",
  "displayText": "לה׳ is expanded as the discourse incipit להבין. The abbreviation שעה״י here identifies Shaar HaYichud: its chapter 12 supplies the same distinctive intellectual-light, recipient and concise-teaching argument. It is not silently identified with Tanya’s Shaar HaYichud VehaEmunah."
 }
].map(item=>Object.freeze({...item,fieldPath:Object.freeze(item.fieldPath)})));
function sourceProjectCopyKey(kind,id,path){return kind+'|'+id+'|'+JSON.stringify(path);}
async function prepareSourceProjectCopies(){
 const compiled=new Map();
 for(const item of SOURCE_PROJECT_COPY_RULES){
  const owner=item.kind==='source'?(D.sourceDiscussions?.items||[]).find(s=>s.id===item.ownerId):(D.conceptExpansion?.entries||[]).find(e=>e.conceptId===item.ownerId);
  if(!owner)continue;
  const raw=item.fieldPath.reduce((value,key)=>value?.[key],owner);
  if(typeof raw!=='string'||raw!==item.rawText)throw new Error('A project display correction differs from this source edition.');
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),n=>n.toString(16).padStart(2,'0')).join('');
  if(digest!==item.sourceTextSha256)throw new Error('A project display correction has a mismatched source identity.');
  compiled.set(sourceProjectCopyKey(item.kind,item.ownerId,item.fieldPath),item);
 }
 sourceProjectCopies=compiled;
}
function sourceProjectCopyItems(kind,id){return SOURCE_PROJECT_COPY_RULES.filter(item=>item.kind===kind&&item.ownerId===id&&sourceProjectCopies.has(sourceProjectCopyKey(kind,id,item.fieldPath)));}
function sourceProjectConceptView(entry){
 if(!entry)return entry;
 const items=sourceProjectCopyItems('concept',entry.conceptId);if(!items.length)return entry;
 const view={...entry,relatedConcepts:[...entry.relatedConcepts]};
 for(const item of items){
  const [field,index,key]=item.fieldPath,raw=item.fieldPath.reduce((value,part)=>value?.[part],entry);
  if(raw!==item.rawText)throw new Error('Project concept text changed after its display correction was checked.');
  view[field][index]={...entry[field][index],[key]:item.displayText};
 }
 return view;
}


function sourceMetadataCharacters(text){return text.replace(/[\p{White_Space}\u001c-\u001f]/gu,'');}
function sourceMetadataFieldAllowed(parts){return Array.isArray(parts)&&((parts.length===1&&['locatorEnglish','locatorHebrew','scope','status','relation'].includes(parts[0]))||(parts.length===2&&['editorialNotes','limitations'].includes(parts[0])&&Number.isInteger(parts[1])&&parts[1]>=0));}
async function prepareSourceTypography(){
 await prepareSourceProjectCopies();
 const compiled=new Map(),pack=D.reading?.metadataTypography;
 if(!pack){sourceMetadataTypography=compiled;return;}
 if(pack.schemaVersion!==1||!Array.isArray(pack.items))throw new Error('The source metadata display ledger is invalid.');
 const identities=new Set(),fields=new Set();
 for(const item of pack.items){
  const source=sourceDiscussionMap.get(item.sourceId),parts=item.fieldPath;
  if(!source||source.id!==item.sourceId||!sourceMetadataFieldAllowed(parts)||!/^metadata-spacing-[1-9]\d*$/.test(item.id||'')||identities.has(item.id))throw new Error('A source metadata correction is not an approved metadata field.');
  const value=parts.reduce((v,key)=>v?.[key],source),key=item.sourceId+'|'+JSON.stringify(parts);
  if(sourceProjectCopies.has(sourceProjectCopyKey('source',item.sourceId,parts)))throw new Error('Two display policies target the same metadata field.');
  if(fields.has(key)||typeof value!=='string'||value!==item.originalText||typeof item.displayText!=='string'||item.displayText===value||sourceMetadataCharacters(value)!==sourceMetadataCharacters(item.displayText)||!/^([a-f0-9]{64})$/.test(item.sourceValueSha256||''))throw new Error('A source metadata correction does not conserve its original text.');
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),n=>n.toString(16).padStart(2,'0')).join('');
  if(digest!==item.sourceValueSha256)throw new Error('A source metadata correction differs from this source edition.');
  if(!compiled.has(source.id))compiled.set(source.id,[]);compiled.get(source.id).push({...item,fieldPath:[...parts]});identities.add(item.id);fields.add(key);
 }
 sourceMetadataTypography=compiled;
}
function sourceMetadataView(source){
 const items=sourceMetadataTypography.get(source.id)||[],projectItems=sourceProjectCopyItems('source',source.id);if(!items.length&&!projectItems.length)return source;
 const view={...source};
 for(const item of items){
  const [field,index]=item.fieldPath,value=item.fieldPath.reduce((v,key)=>v?.[key],source);
  if(value!==item.originalText)throw new Error('Source metadata changed after its display ledger was checked.');
  if(item.fieldPath.length===1)view[field]=item.displayText;
  else {if(view[field]===source[field])view[field]=[...source[field]];view[field][index]=item.displayText;}
 }
 for(const item of projectItems){
  const [field,index]=item.fieldPath,value=item.fieldPath.reduce((v,key)=>v?.[key],source);
  if(value!==item.rawText)throw new Error('Project source text changed after its display correction was checked.');
  if(item.fieldPath.length===1)view[field]=item.displayText;
  else {if(view[field]===source[field])view[field]=[...source[field]];view[field][index]=item.displayText;}
 }
 return view;
}

function sourceScrollElement(){return document.getElementById('source-content');}
function sourceActionLabel(){
 const back=document.getElementById('close-source'),close=document.getElementById('close-all-source');
 if(back)back.textContent=sourceFrames.length?'Back to previous view':'Return to reading';
 if(close){close.hidden=!sourceFrames.length;close.textContent='Return to reading';}
}
function sourceReturn(){
 if(document.getElementById('source-dialog').open&&sourceHistoryHash===location.hash&&history.state?.shaarSourceDepth===sourceFrames.length+1){history.back();return;}
 sourcePopFrame();
}
function sourcePopFrame(){
 const dialog=document.getElementById('source-dialog');
 if(!sourceFrames.length){dialog.close();return;}
 const frame=sourceFrames.pop(),content=document.getElementById('source-content');
 content.replaceChildren(...frame.nodes);sourceScrollElement().scrollTop=frame.scrollTop;
 sourceActionLabel();
 if(frame.focus?.isConnected)frame.focus.focus({preventScroll:true});
 else document.getElementById('source-title')?.focus({preventScroll:true});
}
function sourceCloseAll(rewind=false){const depth=sourceFrames.length+1,own=document.getElementById('source-dialog')?.open&&sourceHistoryHash===location.hash&&history.state?.shaarSourceDepth===depth;if(rewind&&own){history.go(-depth);return;}sourceFrames=[];document.getElementById('source-dialog')?.close();sourceActionLabel();}
function sourcePopState(event){
 const dialog=document.getElementById('source-dialog');
 if(!dialog?.open||sourceHistoryHash!==location.hash)return;
 const depth=Number(event.state?.shaarSourceDepth)||0;
 while(dialog.open&&sourceFrames.length+1>depth)sourcePopFrame();
}

function prepareSourceDiscussions() {
  sourceDiscussionMap = new Map();
  for (const source of D.sourceDiscussions?.items || []) {
    for (const id of [source.id, ...(source.aliases || [])]) sourceDiscussionMap.set(id, source);
  }
  referenceDiscussionMap = new Map((D.referenceDiscussions?.entries || []).map(r => [r.referenceId, r.discussionIds]));
  paragraphReferenceMap = new Map();
  referenceResolutionMap = new Map((D.referenceResolutions?.entries || []).map(r => [r.referenceId, r]));
  for (const reference of D.referenceResolutions?.entries || []) {
    const paragraph = reference.paragraphIds.at(-1);
    if (!paragraph) continue;
    if (!paragraphReferenceMap.has(paragraph)) paragraphReferenceMap.set(paragraph, []);
    paragraphReferenceMap.get(paragraph).push(reference);
  }
}

function referenceResolutionFor(id) { return referenceResolutionMap.get(id); }

function sourceClarificationsIndex() {
  const references = D.referenceResolutions?.entries || [];
  if (!references.length) return '';
  const sections = [...new Set(references.map(r => r.chapterNumber))];
  return `<h2>Sources cited in the book</h2><p>Follow a citation back to its passage, or read its complete Hebrew and English discussion here. The notes distinguish the original wording from later explanations and state any limits to the attribution.</p>${sections.map(number => `<details class="source-editorial-context"><summary>Section ${number}</summary>${references.filter(r => r.chapterNumber === number).map(r => `<section><h3>${E(r.label)}</h3><p>[${E(r.finding)}]</p>${r.remainingLimit ? `<p class="scope-note">${E(r.remainingLimit)}</p>` : ''}<p>${link(`translation/${number}?paragraph=${encodeURIComponent(r.paragraphIds.at(-1))}`, 'Read the passage in the book')}</p><p>${sourceDiscussionButton(r.referenceId, 'Read the complete Hebrew and English here')}</p></section>`).join('')}</details>`).join('')}`;
}

function paragraphReferenceSources(paragraph, anchorPrefix = '', inline = false) {
  return (paragraphReferenceMap.get(paragraph.id) || []).map(reference => {
    const sources = reference.discussionIds.map(id => sourceDiscussionMap.get(id)).filter(Boolean);
    const content = inline
      ? sources.map(source => `<section><h3>${E(source.title)}</h3>${sourceDiscussionBody(source, `${anchorPrefix}${paragraph.id}-${reference.referenceId}`)}</section>`).join('')
      : `<ul>${sources.map(source => `<li>${sourceDiscussionButton(source.id, source.authorName + ' · ' + source.workEnglish + ' · ' + readableCitationText(source.locatorEnglish))}</li>`).join('')}</ul>`;
    const status = reference.identificationType === 'qualified' ? 'Attribution qualified · ' : reference.identificationType === 'corrected' ? 'Citation corrected · ' : '';
    return `<details class="source-editorial-context chapter-reference-discussion"${reference.identificationType === 'corrected' ? ' open' : ''}><summary>Source clarification · ${status}${E(reference.label)}</summary><p class="source-editorial">[${E(reference.finding)}]</p>${reference.remainingLimit ? `<p class="scope-note">${E(reference.remainingLimit)}</p>` : ''}${content}</details>`;
  }).join('');
}

function discussionsFor(id) {
  if (typeof id !== 'string') return [];
  const exact = sourceDiscussionMap.get(id) || sourceDiscussionMap.get(id.replace(/^cx-/, ''));
  if (exact) return [exact];
  return [...new Set((referenceDiscussionMap.get(id) || []).map(target => sourceDiscussionMap.get(target)).filter(Boolean))];
}

function discussionFor(id) { return discussionsFor(id)[0]; }

function sourceDiscussionButton(id, label) {
  return `<button type="button" class="text-link" data-discussion="${E(id)}">${E(label)}</button>`;
}

function sourceDocumentNote(kind,{archive=false}={}) {
  if(!archive&&D.reading?.schemaVersion===1)return '<p class="small muted">This edition links to the complete supporting companions.</p>';
  const edition = D.sourceDocuments?.items?.find(x => x.kind === kind);
  return edition ? '<p class="small muted">This edition includes the complete Hebrew and English source discussions, with links inside the file.</p>' : '';
}

function baseSourceParagraph(paragraph, record, selected = false, anchorPrefix = '') {
  const notes = new Map((record.notes || []).map(n => [n.id, n]));
  const discussions = new Map();
  let english = '';
  for (const segment of paragraph.segments || []) {
    if (segment.type === 'translation') {
      if (english.endsWith('</span>') && segment.text && !/^[\s,.;:!?)]/.test(segment.text)) english += ' ';
      english += E(segment.text);
    } else if (segment.type === 'note' && notes.has(segment.noteId)) {
      const note = notes.get(segment.noteId);
      english += ` <span class="source-editorial">[${E(readableCitationText(note.text))}]</span>`;
      for (const id of note.sourceIds || []) {
        for (const source of discussionsFor(id)) discussions.set(source.id, source);
      }
    }
  }
  const number = Number(paragraph.id.match(/-en-(\d+)$/)?.[1] || 1);
  const evidence = [...discussions.values()].map(source => `<details class="source-editorial-context"><summary>Source for the explanation · ${E(source.authorName)} · ${E(source.workEnglish)} · ${E(readableCitationText(source.locatorEnglish))}</summary>${sourceDiscussionBody(source, `note-${anchorPrefix}${paragraph.id}`)}</details>`).join('');
  return `<section class="source-pair${selected ? ' source-selected' : ''}" id="${E(anchorPrefix)}source-pair-${E(paragraph.id)}"><p class="small muted source-pair-label">Paragraph ${number}${selected ? ' · cited passage' : ''}</p><div class="source-pair-text"><div lang="he" dir="rtl" class="hebrew">${E(paragraph.sourceHebrew)}</div><div lang="en" dir="ltr">${english}</div></div>${typeof readingWitnessNote==='function'?readingWitnessNote(paragraph.id):''}${evidence}${paragraphReferenceSources(paragraph, anchorPrefix, true)}${typeof readingBoundaryNote==='function'?readingBoundaryNote(paragraph.id):''}</section>`;
}

function sourceDiscussionBody(source, anchorPrefix = 'discussion', options={}) {
  source=sourceMetadataView(source);
  const statusText = source.status?.startsWith('official-reader-')
    ? 'Checked in the Chabad Library Hebrew reader. The printed scan has not been collated.'
    : source.status;
  const scopeText = source.scope.replace('separately covered by opening-trace-two.', 'covered separately in the discussion of primordial reshimu and the vessel residue of Akudim.');
  if(options.reading){
    const header=`<p class="source-author">${E(source.authorName)}</p><p lang="he" dir="rtl">${E(source.workHebrew)} · ${E(readableCitationText(source.locatorHebrew))}</p><p>${E(readableCitationText(source.locatorEnglish))}</p>`;
    const context=`${statusText&&statusText!=='authorial text'?`<p class="scope-note">${E(readableCitationText(statusText))}</p>`:''}<p>${E(scopeText)}</p><p class="source-relation">${E(source.relation)}</p>${(source.editorialNotes||[]).map(n=>P(typeof n==='string'?n:n.text)).join('')}${(source.limitations||[]).map(n=>`<p class="scope-note">${E(n)}</p>`).join('')}`;
    const pairs=source.paragraphs.map((p,i)=>`<section class="source-pair" id="${E(anchorPrefix)}-${E(source.id)}-${E(p.id)}"><p class="small muted source-pair-label">Passage ${i+1}</p><div class="source-pair-text"><div lang="he" dir="rtl" class="hebrew">${E(p.hebrew)}</div><div lang="en" dir="ltr">${E(p.english)}</div></div></section>`).join('');
    return `${header}<details class="source-editorial-context"><summary>About this passage</summary>${context}</details><div class="source-alignment">${pairs}</div>${source.publicationAttribution?`<p class="source-provenance source-publication">${E(source.publicationAttribution)}</p>`:''}<p class="source-provenance"><a href="${E(source.url)}" target="_blank" rel="noopener">${E(source.witnessLabel||'Open the original Hebrew')}</a></p>`;
  }
  return `<p class="source-author">${E(source.authorName)}</p><p lang="he" dir="rtl">${E(source.workHebrew)} · ${E(readableCitationText(source.locatorHebrew))}</p><p>${E(readableCitationText(source.locatorEnglish))}</p>${statusText && statusText !== 'authorial text' ? `<p class="scope-note">${E(readableCitationText(statusText))}</p>` : ''}<p>${E(scopeText)}</p><p class="source-relation">${E(source.relation)}</p><div class="source-alignment">${source.paragraphs.map((p, i) => `<section class="source-pair" id="${E(anchorPrefix)}-${E(source.id)}-${E(p.id)}"><p class="small muted source-pair-label">Passage ${i + 1}</p><div class="source-pair-text"><div lang="he" dir="rtl" class="hebrew">${E(p.hebrew)}</div><div lang="en" dir="ltr">${E(p.english)}</div></div></section>`).join('')}</div>${(source.editorialNotes || []).length ? `<details class="source-editorial-context"><summary>Notes on this discussion</summary>${source.editorialNotes.map(n => `<p>${E(typeof n === 'string' ? n : n.text)}</p>`).join('')}</details>` : ''}${(source.limitations || []).map(n => `<p class="scope-note">${E(n)}</p>`).join('')}${source.publicationAttribution ? `<p class="source-provenance source-publication">${E(source.publicationAttribution)}</p>` : ''}<p class="source-provenance"><a href="${E(source.url)}" target="_blank" rel="noopener">${E(source.witnessLabel || 'Open the original Hebrew')}</a></p>`;
}

function openStudySource(title, body, trigger) {
  const dialog = document.getElementById('source-dialog');
  if(dialog.open){sourceFrames.push({nodes:[...document.getElementById('source-content').childNodes],scrollTop:sourceScrollElement().scrollTop,focus:trigger||document.activeElement});}
  else {sourceFrames=[];sourceReturnFocus = trigger || document.activeElement;}
  document.getElementById('source-content').innerHTML = `<h2 id="source-title" tabindex="-1">${E(title)}</h2>${body}`;
  if (!dialog.open) dialog.showModal();
  sourceHistoryHash=location.hash;
  history.pushState({...history.state,shaarSourceDepth:sourceFrames.length+1},'',location.href);
  sourceActionLabel();
  document.getElementById('source-title').focus({ preventScroll: true });
  sourceScrollElement().scrollTop = 0;
}

function openDiscussion(id, trigger) {
  const sources = discussionsFor(id);
  const options={reading:typeof readingAvailable==='function'&&readingAvailable()};
  if (sources.length === 1) openStudySource(sources[0].title || sources[0].workEnglish, sourceDiscussionBody(sources[0],'discussion',options), trigger);
  else if (sources.length) openStudySource('Sources for this citation', sources.map(source => `<section><h3>${E(source.title)}</h3>${sourceDiscussionBody(source,'discussion',options)}</section>`).join(''), trigger);
}

function sourceDiscussionPage(id) {
  const sources = discussionsFor(id);
  if (!sources.length) return missing();
  const title = sources.length === 1 ? sources[0].title : 'Sources for this citation';
  setMain(`<main id="main" class="shell prose"><p>${link('reference', 'Sources and downloads')}</p><h1>${E(title)}</h1>${sources.map(source => `${sources.length > 1 ? `<h2>${E(source.title)}</h2>` : ''}${sourceDiscussionBody(source)}`).join('')}</main>`, 'reference');
  document.title = title + ' · Source discussion · Shaar Hayichud';
}

function sourceDiscussionSearch(query) {
  return (D.sourceDiscussions?.items || []).filter(s => norm([s.title, s.authorName, s.workHebrew, s.workEnglish, s.locatorHebrew, s.locatorEnglish, ...s.paragraphs.flatMap(p => [p.hebrew, p.english])].join(' ')).includes(query)).map(s => ({
    type: 'Source discussion', title: s.title + ' · ' + readableCitationText(s.locatorEnglish),
    body: s.paragraphs.map(p => p.english).join(' '), url: 'discussion/' + encodeURIComponent(s.id),
  }));
}

function openBaseSource(passageId, paragraphId = '', quote = '', trigger = null) {
  const passage = passageMap.get(passageId) || (D.introductions || []).find(p => p.id === passageId);
  const record = D.translation?.records?.find(r => r.passageId === passageId);
  if (!passage && !record) return;
  const chapter = record?.chapterNumber || passage?.chapterNumber;
  const title = chapter ? `Section ${chapter} · ${passage?.folio || 'Hebrew and English'}` : 'Introduction to part two';
  const loc = record?.sourceLocator;
  const body = `<p class="source-author">Rabbi Dovber of Lubavitch · The Mitteler Rebbe</p><p lang="he" dir="rtl">שער היחוד</p><p class="small">The original Hebrew and its explanatory English translation. Square brackets contain editorial explanations.</p>${quote ? `<blockquote class="hebrew" lang="he" dir="rtl">${E(quote)}</blockquote>` : ''}${record ? record.paragraphs.map(p => baseSourceParagraph(p, record, p.id === paragraphId, 'modal-')).join('') : `<div class="source-text hebrew" lang="he" dir="rtl">${E(passage.text || '')}</div>`}${passage && typeof witnessNotes === 'function' ? witnessNotes(passage) : ''}<details class="source-neighbors"><summary>Continue in the surrounding section</summary>${(D.translation?.records || []).filter(r => r.chapterNumber === (record?.chapterNumber ?? chapter) && r.passageId !== passageId).map(r => `<section><h3>${E(r.sourceLocator?.folio || r.passageId.match(/-f(\d+[ab])-/)?.[1] || 'Adjacent passage')}</h3>${r.paragraphs.map(p => baseSourceParagraph(p, r, false, 'modal-')).join('')}</section>`).join('') || '<p>This passage contains the complete section.</p>'}</details><div class="source-links">${loc?.url || passage?.url ? `<a href="${E(loc?.url || passage.url)}" target="_blank" rel="noopener">Inspect the Hebrew reader</a>` : ''}${loc?.pdfPages?.length || passage?.pdfPage ? `<a href="${E(D.edition.scanUrl)}#page=${loc?.pdfPages?.[0] || passage.pdfPage}" target="_blank" rel="noopener">Inspect the Kehot scan</a>` : ''}</div>`;
  openStudySource(title, body, trigger);
  if (paragraphId) document.getElementById(`modal-source-pair-${paragraphId}`)?.scrollIntoView({ block: 'start' });
}

document.addEventListener('click', event => {
  const section = event.target.closest('[data-source-chapter]');
  if (section) {
    event.preventDefault();
    const record = D.translation?.records?.find(r => r.chapterNumber === Number(section.dataset.sourceChapter));
    if (record) openBaseSource(record.passageId, '', '', section);
    return;
  }
  const later = event.target.closest('[data-discussion]');
  if (later) {
    event.preventDefault();
    openDiscussion(later.dataset.discussion, later);
    return;
  }
  const base = event.target.closest('[data-base-paragraph]');
  if (base) {
    event.preventDefault();
    const found = D.translation?.records?.find(r => r.paragraphs.some(p => p.id === base.dataset.baseParagraph));
    if (found) openBaseSource(found.passageId, base.dataset.baseParagraph, '', base);
  }
});

document.addEventListener('DOMContentLoaded', () => {
  window.addEventListener('popstate',sourcePopState);
  document.getElementById('close-all-source')?.addEventListener('click',()=>sourceCloseAll(true));
  document.getElementById('source-dialog').addEventListener('cancel',event=>{event.preventDefault();sourceReturn();});
  document.getElementById('source-dialog').addEventListener('close', () => {
    sourceFrames=[];
    if (sourceReturnFocus?.isConnected) sourceReturnFocus.focus({ preventScroll: true });
    sourceReturnFocus = null;
  });
});
