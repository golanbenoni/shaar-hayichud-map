'use strict';

let commentaryParagraphMap=new Map(),commentaryUnitMap=new Map(),commentaryNoteMap=new Map();
let commentaryRenderSequence=0;
let commentaryLazySources=0;
function commentaryForReading(render){commentaryLazySources++;try{return render();}finally{commentaryLazySources--;}}

function commentaryAvailable(){return Boolean(D.commentary?.paragraphs?.length);}
function prepareCommentary(){
 const c=D.commentary||{};
 commentaryParagraphMap=new Map((c.paragraphs||[]).map(p=>[p.id,p]));
 commentaryUnitMap=new Map((c.units||[]).map(u=>[u.id,u]));
 commentaryNoteMap=new Map((c.notes||[]).map(n=>[n.id,n]));
 commentaryRenderSequence=0;
}
function commentaryList(value){return Array.isArray(value)?value:[];}
function commentaryUnique(items){return [...new Map(items.filter(Boolean).map(x=>[x.id,x])).values()];}
function commentaryIntersects(a,b){return commentaryList(a).some(id=>b.has(id));}
function commentaryChapter(n){return n==='intro'||n==='front-matter'?0:Number(n)||0;}
function commentaryUnitsForChapter(n){return (D.commentary?.units||[]).filter(u=>Number(u.chapterNumber||0)===Number(n));}
function commentaryChapters(){return [...new Set(commentaryList(D.commentary?.units).map(u=>Number(u.chapterNumber)).filter(n=>Number.isInteger(n)&&n>0))];}
function commentaryNumberRanges(values){
 const numbers=[...new Set(commentaryList(values).map(Number).filter(n=>Number.isInteger(n)&&n>0))].sort((a,b)=>a-b),ranges=[];
 for(let i=0;i<numbers.length;i++){const start=numbers[i];let end=start;while(numbers[i+1]===end+1)end=numbers[++i];ranges.push(start===end?String(start):`${start}–${end}`);}
 return ranges.join(', ');
}
function commentaryAuthor(){const c=D.commentary||{},a=c.attribution||{},name=a.translator||a.author||a.commentator;return [name,a.lectureCredit?`based on classes credited to ${a.lectureCredit}`:''].filter(Boolean).join(' · ')||c.title||'Supplied commentary';}
function commentaryEditionStatus(){const c=D.commentary||{};return commentaryText(c.attribution?.editionStatus||c.source?.editionStatus).trim();}
function commentaryCoverageSummary(){
 const c=D.commentary||{},coverage=c.coverage||{};
 if(commentaryText(coverage.summary).trim())return commentaryText(coverage.summary).trim();
 const chapters=commentaryList(coverage.chapters).length?coverage.chapters:commentaryChapters(),parts=[];
 if(chapters.length)parts.push(`The supplied document contains ${commentaryUnitsForChapter(0).length?'introductory material and ':''}chapter presentations ${commentaryNumberRanges(chapters)}.`);
 else if(commentaryUnitsForChapter(0).length)parts.push('The supplied document contains introductory material.');
 const repeated=commentaryChapters().filter(n=>commentaryUnitsForChapter(n).length>1);
 for(const n of repeated)parts.push(`It includes ${commentaryUnitsForChapter(n).length} supplied presentations of chapter ${n}; their headings and source order are retained.`);
 if(commentaryList(coverage.missingChapters).length)parts.push(`Chapter presentations ${commentaryNumberRanges(coverage.missingChapters)} are absent from this supplied document.`);
 return parts.join(' ');
}
function commentaryEditionGuidance(){const status=commentaryEditionStatus();return [status?`Source status: ${status}.`:'',commentaryCoverageSummary()].filter(Boolean).join(' ');}
function commentaryWitnessLimitation(){return D.commentary?.source?.sha256==='133fa85b657736b38b141463d47d5b31126f3ff7c2020db9c2e1e3ecb363822f'?'Occasional reversed Hebrew words and gaps in the supplied file are retained.':'';}
function commentaryRole(p){
 const a=D.commentary?.attribution||{},rendering=a.renderingLabel||(a.translator?`${a.translator}’s rendering of ${a.baseAuthor||'the Mitteler Rebbe'}`:'Supplied rendering of the Mitteler Rebbe');
 const roles={rendering,translation:rendering,commentary:'Supplied commentary',quotation:'Quotation in the supplied manuscript',mixed:'Manuscript text · translation and explanation',uncertain:'Supplied text',heading:'Supplied heading'};
 return roles[p.contentRole]||roles.uncertain;
}
function commentaryRoleGuidance(paragraphs){
 const identified=new Set(['rendering','translation','commentary','quotation','mixed','heading']);
 return commentaryList(paragraphs).some(p=>!identified.has(p.contentRole))?'<p class="scope-note commentary-role-guidance">Some passages have not been securely identified as translation, commentary or quotation. They are labelled “Supplied text” below; this preserves the manuscript without assigning those words to a particular voice.</p>':'';
}
function commentaryText(value){
 if(Array.isArray(value))return value.map(commentaryText).join(' ');
 if(value&&typeof value==='object')return value.text||value.english||'';
 return String(value||'');
}
function commentaryNoteMark(note,reference={}){return reference.displayMark||note?.displayMark||String(note?.displayNumber??reference.displayNumber??note?.sourceId??'†');}
function commentaryTextOffset(text,sourceOffset){return Array.from(text).slice(0,sourceOffset).join('').length;}
function commentaryRuns(p){
 const text=String(p.text||'');
 let runs=commentaryList(p.runs);
 if(!runs.length||runs.map(r=>r.text||'').join('')!==text)runs=[{text}];
 let offset=0;
 const spans=runs.map(r=>{const span={...r,start:offset,end:offset+String(r.text||'').length};offset=span.end;return span;});
 const references=commentaryList(p.noteRefs).filter(r=>typeof r==='object'&&Number.isInteger(r.charOffset)&&r.charOffset>=0&&r.charOffset<=Array.from(text).length).map(r=>({...r,charOffset:commentaryTextOffset(text,r.charOffset)}));
 const symbols=commentaryList(p.inlineItems).filter(e=>e.kind==='legacy-symbol').map(e=>({...e,charOffset:commentaryTextOffset(text,e.charOffset)}));
 const fields=commentaryList(p.inlineItems).filter(e=>e.kind==='source-field-hyperlink'&&/^https?:\/\/[^<>\s]+$/i.test(e.href||'')).map(e=>({...e,start:commentaryTextOffset(text,e.beginChar??e.charOffset),end:commentaryTextOffset(text,e.endChar)}));
 const customMarks=references.flatMap(r=>{const mark=commentaryNoteMark(commentaryNoteMap.get(r.id),r);return r.customMarkFollows&&text.startsWith(mark,r.charOffset)?[{start:r.charOffset,end:r.charOffset+mark.length}]:[];});
 const breaks=[...new Set([0,text.length,...spans.flatMap(r=>[r.start,r.end]),...references.map(r=>r.charOffset),...symbols.map(s=>s.charOffset),...customMarks.map(m=>m.end),...fields.flatMap(f=>[f.start,f.end])])].sort((a,b)=>a-b);
 let html='';
 for(let i=0;i<breaks.length;i++){
  const at=breaks[i];
  html+=references.filter(r=>r.charOffset===at).map(r=>{const n=commentaryNoteMap.get(r.id);return `<button type="button" class="commentary-note-marker" data-commentary-note-open="${E(r.id)}" aria-label="Open supplied ${r.kind==='footnote'?'footnote':'endnote'} ${E(commentaryNoteMark(n,r))}"><sup>${E(commentaryNoteMark(n,r))}</sup></button>`;}).join('');
  html+=symbols.filter(s=>s.charOffset===at).map(()=>'<span class="commentary-symbol-marker"> [unresolved manuscript symbol] </span>').join('');
  if(i===breaks.length-1)continue;
  if(customMarks.some(m=>m.start<=at&&m.end>=breaks[i+1]))continue;
  let part=E(text.slice(at,breaks[i+1]));
  const run=spans.find(r=>r.start<=at&&r.end>=breaks[i+1])||{};
  if(run.effectiveItalic??run.italic)part=`<em>${part}</em>`;
  if(run.effectiveBold??run.bold)part=`<strong>${part}</strong>`;
  const field=fields.find(f=>f.start<=at&&f.end>=breaks[i+1]);
  if(field)part=`<a href="${E(field.href)}" target="_blank" rel="noopener" aria-label="Supplied source hyperlink ${E(field.displayText)}">${part}</a>`;
  html+=part;
 }
 return html;
}
function commentarySourceBodies(ids,prefix){
 const requested=commentaryList(ids),sources=commentaryUnique(requested.flatMap(id=>typeof discussionsFor==='function'?discussionsFor(id):[]));
 const missing=requested.some(id=>typeof discussionsFor!=='function'||!discussionsFor(id).length);
 return sources.map(s=>commentaryLazySources?`<p class="commentary-source-link">${sourceDiscussionButton(s.id,[s.authorName||'Source',s.workEnglish||s.title,typeof readableCitationText==='function'?readableCitationText(s.locatorEnglish):s.locatorEnglish].join(' · '))}</p>`:`<details class="commentary-source commentary-expandable"><summary>${E(s.authorName||'Source')} · ${E(s.workEnglish||s.title)} · ${E(typeof readableCitationText==='function'?readableCitationText(s.locatorEnglish):s.locatorEnglish)}</summary>${sourceDiscussionBody(s,`${prefix}-${s.id}`)}</details>`).join('')+(missing?'<p class="scope-note">A cited bilingual discussion is unavailable in this reading collection.</p>':'');
}
function commentaryCitationStatus(c){
 const labels={located:'Intended source located',verified:'Intended source located','located-exact':'Intended source located','exact-match':'Intended source located',unresolved:'Citation unresolved','intended-source-unidentified':'Intended source unresolved','identified-incomplete':'Witness incomplete','identified-incomplete-witness':'Witness incomplete','located-parallel':'Relevant parallel · exact citation not established','verified-parallel':'Relevant parallel · exact citation not established','uncertain':'Intended citation uncertain'};
 return labels[c.status]||String(c.status||'Citation under study').replaceAll('-',' ');
}
function commentaryCitations(paragraphIds,noteIds=[]){
 const p=new Set(paragraphIds),n=new Set(noteIds);
 return (D.commentary?.citations||[]).filter(c=>commentaryIntersects(c.manuscriptParagraphIds,p)||commentaryIntersects(c.noteIds,n));
}
function commentaryRetainedContext(paragraphs){
 const noteIds=new Set(paragraphs.flatMap(p=>commentaryList(p.noteRefs).map(r=>typeof r==='string'?r:r.id)));
 return {paragraphs,notes:commentaryList(D.commentary?.notes).filter(n=>noteIds.has(n.id))};
}
function commentaryCitationIsRetained(c,context){
 const wording=commentaryText(c.originalCitation||c.label||c.title),signature=value=>String(value||'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 const original=signature(wording);if(!original)return false;
 const containers=[['manuscriptParagraphIds','paragraphs'],['noteIds','notes']];
 const selected=containers.flatMap(([field,collection])=>commentaryList(context?.[collection]).filter(item=>commentaryList(c[field]).includes(item.id)));
 if(selected.some(item=>signature(item.text).includes(original)))return true;
 const normalized=value=>String(value||'').replace(/\s+/gu,' ').trim();
 for(const [field,collection] of containers){
  const ids=commentaryList(c[field]);if(ids.length<2||new Set(ids).size!==ids.length)continue;
  const parts=commentaryList(context?.[collection]).filter(item=>ids.includes(item.id));
  if(parts.length===ids.length&&new Set(parts.map(item=>item.id)).size===ids.length&&ids.every(id=>parts.some(item=>item.id===id))&&normalized(wording.replaceAll('\\n','\n'))===normalized(parts.map(item=>item.text).join('\n')))return true;
 }
 return false;
}
function commentaryCitation(c,prefix,retained={paragraphs:[],notes:[]}){
 const original=commentaryText(c.originalCitation||c.label||c.title||'Manuscript citation');
 const explanations=commentaryText(c.explanation||c.finding||c.limitations);
 const repeated=commentaryCitationIsRetained(c,retained);
 return `<details class="commentary-citation commentary-expandable"><summary>Source citation · ${E(commentaryCitationStatus(c))}</summary>${repeated?'<p class="small muted">The citation wording is retained in the supplied passages or notes in this reading view.</p>':`<p class="commentary-original-citation">${E(original)}</p>`}${explanations?P(explanations):''}${commentarySourceBodies(c.sourceDiscussionIds||c.discussionIds,`${prefix}-${c.id}`)}${c.url?`<p><a href="${E(c.url)}" target="_blank" rel="noopener">Inspect the cited witness</a></p>`:''}</details>`;
}
function commentaryAnnotationsFor(id){
 return (D.commentary?.annotations||[]).filter(a=>a.containerId===id||a.anchorParagraphId===id||a.paragraphId===id||commentaryList(a.anchorParagraphIds).includes(id)||commentaryList(a.manuscriptParagraphIds).includes(id));
}
function commentaryHasContent(p){return Boolean(String(p.text||'').trim()||commentaryList(p.noteRefs).length||commentaryList(p.inlineItems).some(e=>e.kind==='legacy-symbol')||commentaryAnnotationsFor(p.id).length);}
function commentaryParagraph(p,prefix='cw',canonical=false,retained=null){
 const id=canonical?p.id:`${prefix}-${p.id}`;
 if(!commentaryHasContent(p))return canonical?`<span id="${E(id)}" aria-hidden="true"></span>`:'';
 const refs=commentaryList(p.noteRefs).map(r=>commentaryNoteMap.get(typeof r==='string'?r:r.id)).filter(Boolean);
 const citationContext=retained||commentaryRetainedContext([p]);
 const citations=commentaryCitations([p.id],refs.map(n=>n.id));
 const annotations=commentaryAnnotationsFor(p.id);
 const symbols=commentaryList(p.inlineItems).filter(e=>e.kind==='legacy-symbol');
 const draft=p.textualState==='draft'||p.textualState==='incomplete'||p.textualState==='placeholder'||/\{[^}]+\}/.test(p.text||'');
 const locator=p.sourceParagraph?`Paragraph ${p.sourceParagraph}`:'';
 const text=p.contentRole==='heading'?`<h3 dir="auto">${commentaryRuns(p)}</h3>`:`<p class="commentary-original-text" dir="auto">${commentaryRuns(p)}</p>`;
 return `<section class="commentary-paragraph${draft?' commentary-draft':''}" id="${E(id)}" data-commentary-paragraph="${E(p.id)}"><p class="commentary-role">${E(commentaryRole(p))}${locator?` <span>· ${E(locator)}</span>`:''}${p.textualState==='variant'?' · Supplied parallel presentation':''}</p>${draft?'<p class="commentary-draft-label">Unfinished manuscript wording retained below.</p>':''}${text}${symbols.map(s=>`<details class="commentary-note commentary-expandable"><summary>Unresolved symbol in the supplied manuscript</summary><p>${s.sourceRepresentation?E(s.sourceRepresentation)+'. ':'The original font encodes a symbol at the recorded position. '}Its interpretation has not been established; the original text and surrounding manuscript words are preserved.</p><p class="small">Recorded font: ${E(s.font)} · character code: ${E(s.code)}.</p></details>`).join('')}${refs.map(n=>`<details class="commentary-note commentary-expandable" data-commentary-note-id="${E(n.id)}"><summary>${n.container==='footnote'?'Footnote':'Endnote'} ${E(commentaryNoteMark(n))} · supplied manuscript</summary><div class="commentary-note-text" dir="auto">${P(n.text)}</div><button type="button" class="text-link" data-commentary-note-return="${E(n.id)}">Return to the note marker</button></details>`).join('')}${annotations.map(a=>`<details class="commentary-note commentary-expandable"><summary>${a.kind==='unexplained-marker'?'Unexplained manuscript marker':a.kind==='word-comment'?'Word comment in the supplied file':a.kind==='unresolved-private-use-glyph'?'Unresolved private-use glyph':a.kind==='source-field-hyperlink'?'Source hyperlink embedded in the supplied file':'Draft annotation in the supplied file'}</summary>${a.contextBefore?`<p class="small">Preceding manuscript words: ${E(a.contextBefore)}</p>`:''}${P(commentaryText(a.text||a.comment||a.body))}${a.kind==='source-field-hyperlink'&&/^https?:\/\/[^<>\s]+$/i.test(a.href||'')?`<p><a href="${E(a.href)}" target="_blank" rel="noopener">Inspect supplied source hyperlink</a></p><p class="small">This is an embedded source link, separate from the document’s Word footnotes. Destination content is not part of the supplied body.</p>`:''}${a.contextAfter?`<p class="small">Following manuscript words: ${E(a.contextAfter)}</p>`:''}${a.metadataAuthor||a.author?`<p class="small muted">File metadata credit: ${E(a.metadataAuthor||a.author)}. Scholarly authorship is not established by this metadata.</p>`:''}</details>`).join('')}${citations.map(c=>commentaryCitation(c,`${prefix}-${p.id}`,citationContext)).join('')}<p class="commentary-permalink">${link(`commentary/${encodeURIComponent(p.unitId||'')}?paragraph=${encodeURIComponent(p.id)}`,'Read this in the continuous manuscript')}</p></section>`;
}
function commentaryComparisonsFor(baseIds=[],conceptIds=[]){
 const base=new Set(baseIds),concepts=new Set(conceptIds);
 return (D.commentary?.comparisons||[]).filter(c=>commentaryIntersects(c.baseParagraphIds,base)||commentaryIntersects(c.conceptIds,concepts));
}
function commentaryComparison(c,prefix){
 const kinds={terminology:'Terminology comparison',emphasis:'Difference in emphasis',disagreement:'Interpretive disagreement',tension:'Unresolved interpretive tension',qualification:'Qualification','textual-variant':'Reported textual variant','factual-correction':'Factual correction'};
 const body=c.paragraphs||c.text||c.explanation||'';
 const unit=commentaryParagraphMap.get(commentaryList(c.manuscriptParagraphIds)[0])?.unitId||String(c.chapterNumber||'');
 const external=commentaryList(c.externalSources).map(s=>`<details class="commentary-citation commentary-expandable"><summary>${E([s.author,s.title].filter(Boolean).join(' · ')||'Supporting source')}</summary>${s.explanation?P(commentaryText(s.explanation)):''}<p><a href="${E(s.url)}" target="_blank" rel="noopener">${E(s.title||'Read the supporting source')}</a></p></details>`).join('');
 return `<details class="commentary-comparison commentary-expandable" data-commentary-comparison="${E(c.id)}"><summary>${E(c.title||'Compare the explanations')}</summary><p class="commentary-role">Comparison note · ${E(kinds[c.kind]||String(c.kind||'Explanation').replaceAll('-',' '))}</p>${P(Array.isArray(body)?body.map(commentaryText).join('\n\n'):commentaryText(body))}${c.limitations?`<p class="scope-note">${E(commentaryText(c.limitations))}</p>`:''}${commentaryList(c.manuscriptParagraphIds).length?`<p class="small">Walters’s wording: ${commentaryList(c.manuscriptParagraphIds).map(id=>{const p=commentaryParagraphMap.get(id);return p?link(`commentary/${encodeURIComponent(p.unitId)}?paragraph=${encodeURIComponent(id)}`,`paragraph ${p.sourceParagraph||id}`):'';}).filter(Boolean).join(' · ')}</p>`:''}${commentaryList(c.baseParagraphIds).length?`<p class="small">Shaar Hayichud: ${commentaryList(c.baseParagraphIds).map(id=>`<button type="button" class="text-link" data-base-paragraph="${E(id)}">${E(typeof lessonParagraphLabel==='function'?lessonParagraphLabel(id)||id:id)}</button>`).join(' · ')}</p>`:''}${commentarySourceBodies(c.sourceDiscussionIds,`${prefix}-${c.id}`)}${external}<p class="commentary-permalink">${link(`commentary/${encodeURIComponent(unit)}?comparison=${encodeURIComponent(c.id)}`,'Link to this comparison')}</p></details>`;
}
function commentarySelection(alignments,comparisons,options={}){
 const selected=new Set([...commentaryList(options.paragraphIds),...alignments.flatMap(a=>commentaryList(a.manuscriptParagraphIds))]);
 for(const c of comparisons)for(const id of commentaryList(c.manuscriptParagraphIds))selected.add(id);
 const paragraphs=(D.commentary?.paragraphs||[]).filter(p=>selected.has(p.id)&&commentaryHasContent(p));
 if(!paragraphs.length&&!comparisons.length)return '';
 const retained=commentaryRetainedContext(paragraphs);
 const prefix=`commentary-view-${++commentaryRenderSequence}`;
 const guidance=[...new Set(comparisons.map(c=>commentaryText(c.guidance)).filter(Boolean))];
 const context=alignments.filter(a=>(a.type!=='exact'&&a.type!=='direct-gloss')||commentaryList(a.manuscriptNoteIds).length||a.alignmentScope);
 const exact=alignments.some(a=>a.type==='exact'||a.type==='direct-gloss');
 const guidanceText=guidance.length?guidance.slice(0,2).map(P).join(''):`<p>${exact?'Read Walters’s explanation of this passage below.':'These supplied passages offer related discussion; their relationship is identified below.'} Open the full wording and comparisons when you want to study more closely.</p>`;
 return `<section class="commentary-context" data-commentary-scope aria-label="${E(options.label||'Additional commentary')}"><h${options.headingLevel||3}>${E(options.title||'Additional commentary')}</h${options.headingLevel||3}><p class="commentary-credit">${E(commentaryAuthor())}</p>${options.guidance===false?'':`<div class="commentary-guidance">${guidanceText}</div>`}${context.length?`<details class="commentary-alignment"><summary>How these passages relate</summary>${context.map(a=>`<p><strong>${E(commentaryList(a.manuscriptNoteIds).length?'Attached-note alignment':a.type==='thematic'?'Thematic connection':a.type==='chapter-discussion'?'Section discussion':String(a.type||'Relationship').replaceAll('-',' '))}.</strong> ${E(a.explanation||a.rationale||'A discussion of this section; an exact gloss on each selected paragraph is not established.')}${a.confidence?` <span class="small">Alignment: ${E(a.confidence)}.</span>`:''}</p>`).join('')}</details>`:''}<div class="commentary-controls"><button type="button" class="text-link" data-commentary-expand="true">Expand all commentary</button><button type="button" class="text-link" data-commentary-expand="false">Collapse commentary</button></div>${paragraphs.length?`<details class="commentary-full commentary-expandable"><summary>Read Walters’s full discussion · ${paragraphs.length} ${paragraphs.length===1?'passage':'passages'}</summary><p class="scope-note">Walters’s wording and notes are given in full. Unfinished passages are marked.${commentaryWitnessLimitation()?` ${E(commentaryWitnessLimitation())}`:''}</p>${commentaryRoleGuidance(paragraphs)}${paragraphs.map(p=>commentaryParagraph(p,prefix,false,retained)).join('')}</details>`:''}${comparisons.length?`<div class="commentary-comparisons"><p class="commentary-group-label">Compare the explanations</p>${commentaryUnique(comparisons).map(c=>commentaryComparison(c,prefix)).join('')}</div>`:''}${options.footer||''}</section>`;
}
function commentaryForParagraph(id){
 if(!commentaryAvailable())return '';
 const matched=(D.commentary.alignments||[]).filter(a=>a.type!=='chapter-discussion'&&commentaryList(a.baseParagraphIds).includes(id));
 const compared=commentaryComparisonsFor([id]);
 const alignments=matched.filter(a=>a.baseParagraphIds[0]===id),comparisons=compared.filter(c=>c.baseParagraphIds[0]===id);
 const elsewhere=[...new Set([...matched,...compared].map(x=>x.baseParagraphIds[0]).filter(target=>target&&target!==id))];
 const references=elsewhere.length?`<aside class="commentary-shared"><p class="small">A supplied discussion or comparison also addresses this passage. Its full text appears once at the first aligned passage:</p>${elsewhere.map(target=>{const record=(D.translation?.records||[]).find(r=>r.paragraphs.some(p=>p.id===target));return `<p>${link(`translation/${record?.chapterNumber||'intro'}?paragraph=${encodeURIComponent(target)}`,'Read the shared commentary','commentary-jump').replace('<a ','<a data-commentary-jump="'+E(target)+'" ')}</p>`;}).join('')}</aside>`:'';
 return commentarySelection(alignments,comparisons,{label:'Additional commentary for this passage'})+references;
}
function commentarySection(n){
 if(!commentaryAvailable())return '';
 const units=commentaryUnitsForChapter(n);
 if(!units.length){const chapters=commentaryList(D.commentary.coverage?.chapters).length?D.commentary.coverage.chapters:commentaryChapters(),last=chapters.length?Math.max(...chapters.map(Number)):null;return `<aside class="commentary-coverage"><p>The supplied commentary has no ${Number(n)?`chapter ${Number(n)}`:'introduction'} presentation in this collection.${last?` Its numbered coverage ends at chapter ${last}.`:''}</p>${link('commentary','About the supplied commentary')}</aside>`;}
 const alignments=(D.commentary.alignments||[]).filter(a=>Number(a.chapterNumber)===Number(n)&&(a.type==='chapter-discussion'||!commentaryList(a.baseParagraphIds).length));
 const comparisons=(D.commentary.comparisons||[]).filter(c=>Number(c.chapterNumber)===Number(n)&&!commentaryList(c.baseParagraphIds).length);
 const context=commentarySelection(alignments,comparisons,{title:'Commentary on this section',headingLevel:2});
 return `<aside class="commentary-section-intro"><p class="commentary-group-label">Additional commentary: ${link(`commentary/${Number(n)||'front-matter'}`,units.length===2?'both supplied presentations':units.length>2?`all ${units.length} supplied presentations`:'continuous supplied discussion')} · ${link('commentary','attribution and coverage')}</p>${context?`<details class="commentary-section-context"><summary>Section-wide guidance and commentary</summary>${context}</details>`:''}</aside>`;
}
function commentaryForConcept(concept){
 if(!commentaryAvailable())return '';
 const manifests=D.commentary.selections?.items||D.commentary.selections||{},selection=manifests['concept:'+concept.id];
 if(selection){const aids=new Set(selection.alignmentIds||[]),cids=new Set(selection.comparisonIds||[]);return commentarySelection((D.commentary.alignments||[]).filter(a=>aids.has(a.id)),(D.commentary.comparisons||[]).filter(c=>cids.has(c.id)),{title:'Study this idea with the additional commentary',headingLevel:2,paragraphIds:selection.paragraphIds});}
 const alignments=(D.commentary.alignments||[]).filter(a=>commentaryList(a.conceptIds).includes(concept.id));
 const comparisons=commentaryComparisonsFor([],[concept.id]);
 return commentarySelection(alignments,comparisons,{title:'Study this idea with the additional commentary',headingLevel:2});
}
function commentaryForLesson(lesson,options={}){
 if(!commentaryAvailable())return '';
 const manifests=D.commentary.selections?.items||D.commentary.selections||{},selection=manifests['lesson:'+lesson.id];
 if(selection){const aids=new Set(selection.alignmentIds||[]),cids=new Set(selection.comparisonIds||[]);return commentarySelection((D.commentary.alignments||[]).filter(a=>aids.has(a.id)),(D.commentary.comparisons||[]).filter(c=>cids.has(c.id)),{...options,title:'Additional commentary for this lesson',headingLevel:2,label:'Additional commentary for the assigned readings',paragraphIds:selection.paragraphIds});}
 const base=[...new Set(commentaryList(lesson.readings).flatMap(r=>commentaryList(r.paragraphIds)))];
 const b=new Set(base),c=new Set(commentaryList(lesson.conceptIds));
 const alignments=(D.commentary.alignments||[]).filter(a=>commentaryIntersects(a.baseParagraphIds,b)||commentaryIntersects(a.conceptIds,c));
 const comparisons=commentaryComparisonsFor(base,[...c]);
 return commentarySelection(alignments,comparisons,{...options,title:'Additional commentary for this lesson',headingLevel:2,label:'Additional commentary for the assigned readings'});
}
function commentaryIndex(){
 if(!commentaryAvailable())return missing();
 const c=D.commentary,chapters=commentaryChapters();
 setMain(`<main id="main" class="shell prose commentary-reader"><p class="eyebrow">ADDITIONAL COMMENTARY</p><h1>${E(c.title||'The supplied commentary')}</h1><p class="lead">${E(commentaryAuthor())}</p><p>Read Benyomin Walters’s commentary alongside the Mitteler Rebbe’s Hebrew text and its English translation. Comparison notes explore where the explanations meet or differ.</p><p class="scope-note">${E(commentaryEditionGuidance())}</p><p>Bold and italic text preserve manuscript formatting. Role labels distinguish the translator’s rendering, commentary, quotations and passages whose boundary remains uncertain. Draft wording and incomplete citations remain visible with their qualifications.${commentaryWitnessLimitation()?` ${E(commentaryWitnessLimitation())}`:''}</p><p>${link('translation','Read the accepted Hebrew and English edition')}</p><h2>Supplied contents</h2><ul class="commentary-contents">${commentaryUnitsForChapter(0).map(u=>`<li>${link(`commentary/${encodeURIComponent(u.id)}`,u.suppliedHeading||'Front matter and introduction')}</li>`).join('')}${chapters.map(n=>`<li>${link(`commentary/${n}`,`Chapter ${n}`)}<ul>${commentaryUnitsForChapter(n).map(u=>`<li>${link(`commentary/${encodeURIComponent(u.id)}`,u.suppliedHeading||u.id)}${u.version?` <span class="small muted">· supplied presentation ${E(u.version)}</span>`:''}</li>`).join('')}</ul></li>`).join('')}</ul><h2>Reading the commentary</h2><p>Brief guidance appears beside the accepted passages. Open the full supplied commentary, project comparisons and complete relevant bilingual source arguments within that reading context. The continuous manuscript view preserves its own sequence and notes.</p>${c.source?.sha256?`<details class="commentary-provenance"><summary>Source identity</summary><p>${E(c.source.originalFilename||'Supplied Word manuscript')}</p><p class="small">Original file SHA-256: <code>${E(c.source.sha256)}</code></p>${c.attribution?.copyright?P(c.attribution.copyright):''}${c.attribution?.signedDate?`<p>Signed in the manuscript: ${E(c.attribution.signedDate)}.</p>`:''}${c.source.hebrewEdition?`<p>Stated Hebrew edition: ${E(c.source.hebrewEdition)}.</p>`:''}${c.source.baseTextStatus?P(c.source.baseTextStatus):''}${commentaryList(c.attribution?.limits).map(P).join('')}</details>`:''}${c.revision?`<p class="small muted">Commentary revision ${E(c.revision)}</p>`:''}</main>`,'commentary');
 document.title='Additional commentary · Shaar Hayichud';
}
function commentaryRead(id,query=new URLSearchParams()){
 if(!commentaryAvailable())return missing();
 if(!id)return commentaryIndex();
 const units=commentaryUnitMap.has(id)?[commentaryUnitMap.get(id)]:/^(?:\d+|intro|front-matter)$/.test(id)?commentaryUnitsForChapter(commentaryChapter(id)):[];
 if(!units.length)return missing();
 const unitIds=new Set(units.map(u=>u.id)),n=Number(units[0].chapterNumber||0);
 const paragraphs=(D.commentary.paragraphs||[]).filter(p=>unitIds.has(p.unitId));
 const retainedContexts=new Map(units.map(u=>[u.id,commentaryRetainedContext(paragraphs.filter(p=>p.unitId===u.id))]));
 const paragraphIds=new Set(paragraphs.map(p=>p.id));
 const comparisons=(D.commentary.comparisons||[]).filter(c=>commentaryIntersects(c.manuscriptParagraphIds,paragraphIds)||(!commentaryList(c.manuscriptParagraphIds).length&&Number(c.chapterNumber)===n));
 const title=units.length>1?`Chapter ${n} · ${units.length===2?'Both':units.length} supplied presentations`:units[0].suppliedHeading||'Front matter';
 const chapters=commentaryChapters(),at=chapters.indexOf(n),previous=chapters[at-1],next=chapters[at+1];
 const prefix=`manuscript-${++commentaryRenderSequence}`;
 setMain(`<main id="main" class="shell prose commentary-reader" data-commentary-scope><nav class="chapter-nav" aria-label="Manuscript navigation">${link('commentary','Commentary contents')}${link(`translation/${n||'intro'}`,n?`Accepted edition · Section ${n}`:'Accepted introduction')}</nav><p class="eyebrow">SUPPLIED COMMENTARY DOCUMENT</p><h1>${E(title)}</h1><p class="commentary-credit">${E(commentaryAuthor())}</p><p class="scope-note">${commentaryEditionStatus()?`${E(commentaryEditionStatus())}. `:''}Source wording, notes and any draft annotations are retained. The accepted Hebrew and English edition keeps its separate identity.${commentaryWitnessLimitation()?` ${E(commentaryWitnessLimitation())}`:''}</p>${commentaryRoleGuidance(paragraphs)}${units.length>1?`<p class="scope-note">The file supplies ${units.length} presentations below. Their headings and source order are preserved. ${E(D.commentary.coverage?.order||'No revision priority is inferred from their placement here.')}</p><nav class="path-links" aria-label="Supplied presentations">${units.map(u=>`<a href="#/commentary/${E(encodeURIComponent(u.id))}">${E(u.suppliedHeading)}</a>`).join('')}</nav>`:''}<div class="commentary-controls"><button type="button" class="text-link" data-commentary-expand="true">Expand all notes and sources</button><button type="button" class="text-link" data-commentary-expand="false">Collapse notes and sources</button></div>${comparisons.length?`<details class="commentary-reading-comparisons commentary-expandable"><summary>Project comparisons for this chapter</summary>${comparisons.map(c=>commentaryComparison(c,prefix)).join('')}</details>`:''}${units.map(u=>`<section class="commentary-unit" id="commentary-unit-${E(u.id)}">${units.length>1?`<h2>${E(u.suppliedHeading)}</h2>`:''}${paragraphs.filter(p=>p.unitId===u.id).map(p=>commentaryParagraph(p,prefix,true,retainedContexts.get(u.id))).join('')}</section>`).join('')}<nav class="chapter-nav" aria-label="Continue in the manuscript">${previous?link(`commentary/${previous}`,`Previous · Chapter ${previous}`):link('commentary','Commentary contents')}${next?link(`commentary/${next}`,`Next · Chapter ${next}`):link('commentary','End of the supplied numbered commentary')}</nav></main>`,'commentary');
 document.title=`${title} · Additional commentary · Shaar Hayichud`;
}
function commentaryRevealTarget(query){
 let target=null;
 if(query.has('paragraph'))target=document.getElementById(query.get('paragraph'));
 if(query.has('comparison'))target=[...document.querySelectorAll('[data-commentary-comparison]')].find(n=>n.dataset.commentaryComparison===query.get('comparison'))||target;
 if(query.has('note'))target=[...document.querySelectorAll('[data-commentary-note-id]')].find(n=>n.dataset.commentaryNoteId===query.get('note'))||target;
 if(!target)return false;
 if(target.tagName==='DETAILS')target.open=true;
 for(let p=target.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
 const align=()=>{if(target.isConnected!==false)target.scrollIntoView({block:'start',behavior:'instant'});};
 const settled=()=>{if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>requestAnimationFrame(align));else align();};
 align();
 if(document.fonts?.ready)document.fonts.ready.then(settled);else settled();
 return true;
}
function commentarySearchResults(query){
 if(!commentaryAvailable()||!query)return [];
 const hits=[];
 for(const p of D.commentary.paragraphs||[])if(norm(p.text).includes(query))hits.push({type:'Additional commentary',title:`${p.chapterNumber?'Chapter '+p.chapterNumber:'Front matter'} · ${commentaryRole(p)}`,body:p.text,url:`commentary/${encodeURIComponent(p.unitId)}?paragraph=${encodeURIComponent(p.id)}`});
 for(const c of D.commentary.comparisons||[]){const body=commentaryText(c.paragraphs||c.text||c.explanation||'');if(norm([c.title,c.guidance,body].join(' ')).includes(query)){const u=commentaryParagraphMap.get(commentaryList(c.manuscriptParagraphIds)[0])?.unitId||String(c.chapterNumber||'');hits.push({type:'Comparison note',title:c.title||'Project comparison',body,url:`commentary/${encodeURIComponent(u)}?comparison=${encodeURIComponent(c.id)}`});}}
 for(const note of D.commentary.notes||[])if(norm(note.text).includes(query)){const p=commentaryParagraphMap.get(commentaryList(note.anchorParagraphIds)[0]);if(p)hits.push({type:'Manuscript note',title:`${note.container==='footnote'?'Footnote':'Endnote'} ${commentaryNoteMark(note)} · supplied manuscript`,body:note.text,url:`commentary/${encodeURIComponent(p.unitId)}?note=${encodeURIComponent(note.id)}`});}
 return hits;
}
document.addEventListener('click',event=>{
 const jump=event.target.closest('[data-commentary-jump]');
 if(jump){const target=document.getElementById(jump.dataset.commentaryJump);if(target){event.preventDefault();const full=target.querySelector('details.commentary-full');if(full)full.open=true;target.scrollIntoView({block:'start'});(full?.querySelector('summary')||target.querySelector('a,button,summary'))?.focus({preventScroll:true});}return;}
 const note=event.target.closest('[data-commentary-note-open]');
 if(note){const paragraph=note.closest('[data-commentary-paragraph]');const target=paragraph&&[...paragraph.querySelectorAll('[data-commentary-note-id]')].find(n=>n.dataset.commentaryNoteId===note.dataset.commentaryNoteOpen);if(target){target.open=true;target.querySelector('summary')?.focus({preventScroll:true});target.scrollIntoView({block:'nearest'});}return;}
 const back=event.target.closest('[data-commentary-note-return]');
 if(back){const paragraph=back.closest('[data-commentary-paragraph]');const marker=paragraph&&[...paragraph.querySelectorAll('[data-commentary-note-open]')].find(n=>n.dataset.commentaryNoteOpen===back.dataset.commentaryNoteReturn);if(marker){marker.focus({preventScroll:true});marker.scrollIntoView({block:'center'});}return;}
 const button=event.target.closest('[data-commentary-expand]');if(!button)return;
 const scope=button.closest('[data-commentary-scope]');if(!scope)return;
 const open=button.dataset.commentaryExpand==='true';
 for(const item of scope.querySelectorAll('details.commentary-expandable,details.commentary-alignment,details.source-editorial-context'))item.open=open;
});
