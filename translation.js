'use strict';
const translationWideScreen=window.matchMedia('(min-width:1100px)');
function translationAvailable(){return Boolean(D.translation?.records?.length);}
function translationLink(n,label='Read this section in translation'){return translationAvailable()?link(`translation/${n}`,label,'translation-crosslink'):'';}
function translationIndex(){
 if(!translationAvailable())return missing();
 const t=D.translation;
 setMain(`<main id="main" class="shell prose"><p class="eyebrow">THE COMPLETE SOURCE IN ENGLISH</p><h1>Read Shaar Hayichud</h1><p class="lead">A flowing translation of the Mitteler Rebbe’s Hebrew, with explanations where the argument needs them.</p>${t.partial?'<aside class="uncertainty">Local working edition. Translation and source review are still in progress.</aside>':''}<p>Square brackets contain editorial explanation. Expansions from the Rebbe Rashab and clarifications from Rabbi Menachem Mendel Schneerson carry their own attribution and Hebrew source evidence. The author’s own asides remain in round parentheses.</p><div class="actions">${link('translation/intro','Begin with the introduction','button')}${link('translation/1','Begin section 1','button secondary')}</div>${translationDownloads()}<p>${link('translation/glossary','Explore key terms in the translation')}</p><ol class="translation-contents"><li>${link('translation/intro','Introduction to part two')}</li>${D.chapters.map(c=>`<li value="${c.number}">${link(`translation/${c.number}`,`${c.number} · ${c.title}`)} <span lang="he" dir="rtl">${E(c.hebrewNumber)}</span></li>`).join('')}</ol><details class="source-block"><summary>About this translation</summary><p>Prepared and compared using GPT-6.1 and Google’s Hydrogen, with the original Hebrew and checked primary sources guiding the editorial choices.</p><p>${E(t.editorialPolicy)}</p></details><p class="small muted">Content revision ${E(D.revision)}.</p></main>`,'translation');
 document.title='Read the translation · Shaar Hayichud';
}
function translationDownloads(){return D.translation?.partial?'':`<div class="download-list"><a class="button secondary" href="downloads/shaar-hayichud-translation.pdf" download>Translation PDF</a><a class="button secondary" href="downloads/shaar-hayichud-translation.docx" download>Editable Word edition</a></div>`;}
function translationNote(note){
 const role={'rashab-expansion':'Rashab expansion','rebbe-clarification':'Rebbe clarification','textual-uncertainty':'Reading under study',clarification:'Explanation'}[note.role]||'Explanation';
 const locators=note.checkedPassageLocators||[];
 const quotes=note.sourceQuotes|| (note.sourceHebrew?[{sourceHebrew:note.sourceHebrew}]:[]);
 const evidence=locators.length?`<details class="translation-citation"><summary>Hebrew source · ${E(role)}</summary>${quotes.map(q=>`<blockquote lang="he" dir="rtl" class="hebrew">${E(q.sourceHebrew)}</blockquote>`).join('')}${locators.map((s,i)=>{const canonical=D.translation.sources.find(x=>x.id===(s.id||note.sourceIds?.[i]))||{};return `<p>${E([s.author||canonical.author,canonical.workEnglish||s.work,canonical.locatorEnglish||s.locator].filter(Boolean).join(' · '))}${s.reviewStatus?` · ${E(s.reviewStatus)}`:''} ${s.url?`<a href="${E(s.url)}" target="_blank" rel="noopener">Read source</a>`:''}</p>`}).join('')}${note.relevance?`<p class="small">${E(note.relevance)}</p>`:''}</details>`:'';
 return {text:`<span class="editorial-note ${E(note.role)}">[${E(note.text)}]</span>`,evidence};
}
function translationParagraph(paragraph,record){
 const notes=new Map((record.notes||[]).map(n=>[n.id,n]));let en='',after='',citations='';
 for(const segment of paragraph.segments||[]){
  if(segment.type==='translation'){const part=E(segment.text);if(en.endsWith('</span>')&&part&&!/^\s|^[,.;:!?)]/.test(segment.text))en+=' ';en+=part;}
  else if(segment.type==='note'){
   const note=notes.get(segment.noteId);if(!note)continue;
   const display=translationNote(note);citations+=display.evidence;
   if(note.placement==='after-paragraph')after+=`<aside class="translation-expansion">${display.text}</aside>`;
   else en+=(en&&!/\s$/.test(en)?' ':'')+display.text;
  }
 }
 return `<section class="translation-row" id="${E(paragraph.id)}"><div class="translation-english"><p>${en}</p>${after}${citations}</div><details class="translation-hebrew"><summary>Corresponding Hebrew</summary><div lang="he" dir="rtl" class="hebrew">${E(paragraph.sourceHebrew)}</div></details></section>`;
}
function translationRead(section){
 if(section==='glossary')return translationGlossary();
 if(!translationAvailable())return missing();
 const n=section==='intro'?0:Number(section),intro=n===0;
 const c=chapterMap.get(n);
 if(!intro&&!c)return missing();
 const records=D.translation.records.filter(r=>intro?r.passageId==='sy-intro-part-two':r.chapterNumber===n);
 const title=intro?'Introduction to part two':c.title;
 const previous=intro?'':link(`translation/${n===1?'intro':n-1}`,n===1?'Previous · Introduction':`Previous · Section ${n-1}`);
 const next=n<54?link(`translation/${n+1}`,`Next · Section ${n+1}`):link('translation','Translation contents');
 const nav=`<div class="chapter-nav">${previous||'<span></span>'}${next}</div>`;
 const related=intro?[]:c.concepts;
 setMain(`<main id="main" class="shell translation-reader"><aside class="translation-sidebar"><h2>Read in order</h2><label for="translation-section">Go to a section</label><select id="translation-section"><option value="intro" ${intro?'selected':''}>Introduction</option>${D.chapters.map(ch=>`<option value="${ch.number}" ${ch.number===n?'selected':''}>${ch.number} · ${E(ch.title)}</option>`).join('')}</select><p>${link('translation','Full contents')} · ${link('translation/glossary','Glossary')}</p><label class="hebrew-toggle"><input type="checkbox" id="parallel-hebrew" ${localStorage.getItem('shaar-parallel-hebrew')==='true'?'checked':''}> Show Hebrew alongside</label>${!intro?`<p>${link(`chapter/${n}`,'Study guide and concepts')}</p>`:''}${translationDownloads()}<p class="small muted">Content revision ${E(D.revision)}</p></aside><article class="translation-reading ${localStorage.getItem('shaar-parallel-hebrew')==='true'?'parallel':''}">${nav}<p class="eyebrow">${intro?'INTRODUCTION':`SECTION ${n} · ${E(c.hebrewNumber)}`} · EXPLANATORY TRANSLATION</p><h1>${E(title)}</h1>${D.translation.partial?'<aside class="uncertainty">Local working edition; review continues.</aside>':''}<p class="intro-note">[Square brackets] are added explanations. Open “Hebrew source” beneath an attributed explanation to inspect its evidence.</p>${records.length?records.map(r=>{const src=passageMap.get(r.passageId)||D.introductions.find(i=>i.id===r.passageId);return `<section class="translation-unit" id="tr-${E(r.passageId)}"><div class="translation-source-label"><span>${E(r.sourceLocator.folio||src?.printedPage||'Introduction')}</span><a href="${E(D.edition.scanUrl)}#page=${r.sourceLocator.pdfPages?.[0]||src?.pdfPage}" target="_blank" rel="noopener">Kehot scan · PDF ${(r.sourceLocator.pdfPages||[src?.pdfPage]).join('–')}</a>${src?.url?`<a href="${E(src.url)}" target="_blank" rel="noopener">Hebrew reader</a>`:''}</div>${r.paragraphs.map(p=>translationParagraph(p,r)).join('')}${src?witnessNotes(src):''}</section>`}).join(''):'<p>This section is awaiting translation in the local working edition.</p>'}${related.length?`<section class="translation-related"><h2>Continue through the concepts</h2><div class="concept-list">${related.map(conceptCard).join('')}</div></section>`:''}${nav}</article></main>`,'translation');
 document.title=`${intro?'Introduction':`Section ${n}`} · Translation · Shaar Hayichud`;
 document.querySelectorAll('.translation-reading.parallel .translation-hebrew').forEach(d=>d.open=translationWideScreen.matches);
}
document.addEventListener('change',e=>{
 if(e.target.id==='translation-section')location.hash=`/translation/${e.target.value}`;
 if(e.target.id==='parallel-hebrew'){localStorage.setItem('shaar-parallel-hebrew',e.target.checked);document.querySelector('.translation-reading')?.classList.toggle('parallel',e.target.checked);document.querySelectorAll('.translation-hebrew').forEach(d=>d.open=e.target.checked&&translationWideScreen.matches);}
});
translationWideScreen.addEventListener('change',()=>{if(localStorage.getItem('shaar-parallel-hebrew')==='true')document.querySelectorAll('.translation-hebrew').forEach(d=>d.open=translationWideScreen.matches);});

function translationGlossary(){
 if(!translationAvailable())return missing();
 const entries=[...(D.translation.glossary||[])].sort((a,b)=>a.english.localeCompare(b.english));
 setMain(`<main id="main" class="shell prose"><p class="eyebrow">TERMS IN CONTEXT</p><h1>A glossary for the translation</h1><p class="lead">Each meaning belongs to the argument in which it appears. The source links return you to its use in the book.</p><p>${link('translation','Translation contents')}</p>${entries.map(g=>`<section class="glossary-entry" id="glossary-${E(g.id)}"><p lang="he" dir="rtl" class="he-label">${E(g.hebrew)}</p><h2>${E(g.english)} <span class="small muted">${E(g.transliteration)}</span></h2>${P(g.definition)}${g.distinctions?P(g.distinctions):''}<div class="path-links">${(g.passageIds||[]).map(pid=>{const r=D.translation.records.find(x=>x.passageId===pid);return r?link(`translation/${r.chapterNumber||'intro'}?passage=${encodeURIComponent(pid)}`,r.chapterNumber?`Section ${r.chapterNumber} · ${r.passageId.match(/-f(\d+[ab])-p/)?.[1]||''}`:'Introduction'):''}).join('')}</div></section>`).join('')}</main>`,'translation');
 document.title='Translation glossary · Shaar Hayichud';
}
