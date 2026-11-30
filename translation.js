'use strict';
const translationWideScreen=window.matchMedia('(min-width:1100px)');
const readingToolsWideScreen=window.matchMedia('(min-width:901px)');
function readableCitationText(value){return String(value||'').replaceAll('_',' ').replace(/([A-Za-z])(?=\d)/g,'$1 ').replace(/(?<=\d)(?=[A-Z])/g,' ').replace(/\b(Vol\.|Volume|Part)(?=[IVX])/g,'$1 ').replace(/\bp\.(?=\d)/g,'p. ').replace(/\bPDFp\s*(?=\d)/g,'PDF p. ').replace(/,(?=[A-Za-z0-9])/g,', ').replace(/\)(?=\d)/g,') ').replace(/(?<=[A-Za-z]):(?=\d)/g,': ').replace(/;(?=[A-Za-z])/g,'; ').replace(/\[\*?[_\s]*ednref[_\s]+[^\]]+\]/gi,'').replaceAll('RoshChodeshNisan','Rosh Chodesh Nisan').replaceAll('letterNun','letter Nun');}
function readableTranslationSource(source){const aliases={'rambam-prayer4-16-intention':'Maimonides, Mishneh Torah, Prayer and the Priestly Blessing 4:16','tur-oc98-intention':'Rabbi Jacob ben Asher, Tur, Orach Chaim, section 98','psalm19-13-errors':'Psalms 19:13','proverbs24-3-tevunah':'Proverbs 24:3'};if(aliases[source.id])return aliases[source.id];let author=readableCitationText(source.author),work=readableCitationText(source.workEnglish||source.work),locator=readableCitationText(source.locatorEnglish||source.locator);if(locator===work)locator='';else if(work&&locator.startsWith(work+' '))locator=locator.slice(work.length).replace(/^[ ,]+/,'');if(author===work)author='';return [author,work,locator].filter(Boolean).join(' · ');}
function translationAvailable(){return Boolean(D.translation?.records?.length);}
function translationLink(n,label='Read this section in translation'){return translationAvailable()?link(`translation/${n}`,label,'translation-crosslink'):'';}
function translationIndex(){
 if(!translationAvailable())return missing();
 const t=D.translation;
 setMain(`<main id="main" class="shell prose"><p class="eyebrow">ENGLISH TRANSLATION</p><h1>Shaar Hayichud</h1><p class="lead">The Mitteler Rebbe’s work in English, including its introduction and all 54 sections, with the Hebrew text and added explanations.</p>${t.partial?'<aside class="uncertainty">Local working edition. Translation and source review are still in progress.</aside>':''}${typeof readingAvailable==='function'&&readingAvailable()?'<p>Read the primary argument continuously. Switch to Explanation for teaching at your chosen level. Help &amp; sources keeps the original Hebrew, editorial explanations, Walters and complete bilingual discussions within reach.</p>':'<p>Square brackets contain added explanations, including attributed passages from the Rebbe Rashab and clarifications from Rabbi Menachem Mendel Schneerson. The author’s own asides remain in round parentheses.</p>'}<div class="actions">${link('translation/intro','Begin with the introduction','button')}${link('translation/1','Begin section 1','button secondary')}</div><nav class="reading-links" aria-label="Translation reference tools">${link('translation/glossary','Glossary')}${translationDownloadLinks()}</nav><h2>Contents</h2><ol class="translation-contents"><li>${link('translation/intro','Introduction')}</li>${D.chapters.map(c=>`<li value="${c.number}">${link(`translation/${c.number}`,typeof readingDescriptor==='function'?(readingDescriptor(c.number)?.title||c.title):c.title)} <span lang="he" dir="rtl">${E(c.hebrewNumber)}</span></li>`).join('')}</ol><details class="source-block"><summary>About this translation</summary><p>The introduction is headed “Introduction to part two” in the Hebrew edition: Shaar Hayichud is the second part of <i>Ner Mitzvah VeTorah Or</i>.</p><p>Prepared and compared using GPT-6.1 and Google’s Hydrogen, with the original Hebrew and checked primary sources guiding the editorial choices.</p><p>${E(t.editorialPolicy)}</p></details><p class="small muted">Content revision ${E(D.translationEdition?.revision||D.revision)}.</p></main>`,'translation');
 document.title='Read the translation · Shaar Hayichud';
}
function translationDownloadLinks({archive=false}={}){if(!archive&&D.reading?.schemaVersion===1){const item=D.reading.deliveries?.items?.find(x=>x.id==='primary-reading');return item?readingDeliveryFormatLinks(item,{pdf:'Primary text PDF',docx:'Editable Word edition',html:'Read the edition'}):'';}return '<a href="downloads/shaar-hayichud-translation.pdf" download>Translation PDF</a> · <a href="downloads/shaar-hayichud-translation.docx" download>Editable Word edition</a>';}
function translationDownloads({archive=false}={}){if(D.translation?.partial)return '';const links=translationDownloadLinks({archive});return links?`<div class="download-list">${links}</div>${sourceDocumentNote('translation',{archive})}`:'';}
function translationNote(note){
 const role={'rashab-expansion':'Rashab expansion','rebbe-clarification':'Rebbe clarification','textual-uncertainty':'Textual question',clarification:'Explanation'}[note.role]||'Explanation';
 const locators=note.checkedPassageLocators||[];
 const quotes=note.sourceQuotes|| (note.sourceHebrew?[{sourceHebrew:note.sourceHebrew}]:[]);
 const evidence=locators.length?`<details class="translation-citation"><summary>Sources for this explanation · ${E(role)}</summary>${quotes.map(q=>`<blockquote lang="he" dir="rtl" class="hebrew">${E(q.sourceHebrew)}</blockquote>`).join('')}${locators.map((s,i)=>{const canonical=D.translation.sources.find(x=>x.id===(s.id||note.sourceIds?.[i]))||{};return `<p>${E(readableTranslationSource({...canonical,author:s.author||canonical.author,workEnglish:canonical.workEnglish||s.work,locatorEnglish:canonical.locatorEnglish||s.locator}))} ${discussionFor(s.id||note.sourceIds?.[i]||'')?sourceDiscussionButton(s.id||note.sourceIds[i],'Read Hebrew and English here'):s.url?`<a href="${E(s.url)}" target="_blank" rel="noopener">Read source</a>`:''}</p>`}).join('')}${note.relevance?`<p class="small">${E(note.relevance)}</p>`:''}</details>`:'';
 return {text:`<span class="editorial-note ${E(note.role)}">[${E(readableCitationText(note.text))}]</span>`,evidence};
}
function translationParagraph(paragraph,record,includeCommentary=true){
 const notes=new Map((record.notes||[]).map(n=>[n.id,n]));let en='',after='',citations='';
 for(const segment of paragraph.segments||[]){
  if(segment.type==='translation'){const part=E(segment.text);if(en.endsWith('</span>')&&part&&!/^\s|^[,.;:!?)]/.test(segment.text))en+=' ';en+=part;}
  else if(segment.type==='note'){
   const note=notes.get(segment.noteId);if(!note)continue;
   const display=translationNote(note);
   if(note.placement==='after-paragraph')after+=`<aside class="translation-expansion">${display.text}</aside>${display.evidence}`;
   else{en+=(en&&!/\s$/.test(en)?' ':'')+display.text;citations+=display.evidence;}
  }
 }
 return `<section class="translation-row" id="${E(paragraph.id)}"><div class="translation-english"><p>${en}</p>${after}${citations}${typeof paragraphReferenceSources==='function'?paragraphReferenceSources(paragraph):''}${includeCommentary&&typeof commentaryForParagraph==='function'?commentaryForParagraph(paragraph.id):''}</div><details class="translation-hebrew"><summary>Hebrew text</summary><div lang="he" dir="rtl" class="hebrew">${E(paragraph.sourceHebrew)}</div></details></section>`;
}
function translationRead(section){
 if(section==='glossary')return translationGlossary();
 if(!translationAvailable())return missing();
 const n=section==='intro'?0:Number(section),intro=n===0;
 const c=chapterMap.get(n);
 if(!intro&&!c)return missing();
 const records=D.translation.records.filter(r=>intro?r.passageId==='sy-intro-part-two':r.chapterNumber===n);
 const title=intro?'Introduction':c.title;
 studyStorageSet('shaar-last-section',intro?'intro':String(n));
 const previous=intro?'':link(`translation/${n===1?'intro':n-1}`,n===1?'Previous · Introduction':`Previous · Section ${n-1}`);
 const next=n<54?link(`translation/${n+1}`,`Next · Section ${n+1}`):link('translation','Translation contents');
 const nav=`<div class="chapter-nav">${previous||'<span></span>'}${next}</div>`;
 const related=intro?[]:c.concepts;
 setMain(`<main id="main" class="shell translation-reader"><header class="translation-heading">${nav}<p class="eyebrow">${intro?'INTRODUCTION':`SECTION ${n} · ${E(c.hebrewNumber)}`} · TRANSLATION</p><h1>${E(title)}</h1><nav class="section-tabs" aria-label="Section reading options"><a href="#/translation/${intro?'intro':n}" aria-current="page">Translation</a>${!intro?link(`chapter/${n}`,'Study guide'):''}</nav></header><aside class="translation-sidebar"><details class="reading-tools"><summary>Contents & reading options</summary><div class="reading-tools-body"><label for="translation-section">Go to a section</label><select id="translation-section"><option value="intro" ${intro?'selected':''}>Introduction</option>${D.chapters.map(ch=>`<option value="${ch.number}" ${ch.number===n?'selected':''}>${ch.number} · ${E(ch.title)}</option>`).join('')}</select><p>${link('translation','Full contents')} · ${link('translation/glossary','Glossary')}</p><label class="hebrew-toggle"><input type="checkbox" id="parallel-hebrew" ${studyStorageGet('shaar-parallel-hebrew')==='true'?'checked':''}> Show Hebrew alongside</label>${translationDownloads()}</div></details></aside><article class="translation-reading ${studyStorageGet('shaar-parallel-hebrew')==='true'?'parallel':''}">${D.translation.partial?'<aside class="uncertainty">Local working edition; review continues.</aside>':''}<p class="intro-note">Square brackets contain added explanations. Their sources appear beneath the paragraph.</p>${intro?'<p class="intro-note">The Hebrew edition calls this “Introduction to part two”: Shaar Hayichud is the second part of <i>Ner Mitzvah VeTorah Or</i>.</p>':''}${typeof commentarySection==='function'?commentarySection(n):''}${records.length?records.map(r=>{const src=passageMap.get(r.passageId)||D.introductions.find(i=>i.id===r.passageId);return `<section class="translation-unit" id="tr-${E(r.passageId)}"><div class="translation-source-label"><span>${E(r.sourceLocator.folio||src?.printedPage||'Introduction')}</span><a href="${E(D.edition.scanUrl)}#page=${r.sourceLocator.pdfPages?.[0]||src?.pdfPage}" target="_blank" rel="noopener">Kehot scan · PDF ${(r.sourceLocator.pdfPages||[src?.pdfPage]).join('–')}</a>${src?.url&&!intro?`<a href="${E(src.url)}" target="_blank" rel="noopener">Hebrew reader</a>`:''}</div>${r.paragraphs.map(p=>translationParagraph(p,r)).join('')}${src?witnessNotes(src):''}</section>`}).join(''):'<p>This section is awaiting translation in the local working edition.</p>'}${nav}${related.length?`<section class="translation-related"><h2>Key ideas in this section</h2><div class="concept-list">${related.map(conceptCard).join('')}</div></section>`:''}</article></main>`,'translation');
 document.title=`${intro?'Introduction':`Section ${n}`} · Translation · Shaar Hayichud`;
 document.querySelector('.reading-tools').open=readingToolsWideScreen.matches;
 document.querySelectorAll('.translation-reading.parallel .translation-hebrew').forEach(d=>d.open=translationWideScreen.matches);
}
document.addEventListener('change',e=>{
 if(e.target.id==='translation-section')location.hash=`/translation/${e.target.value}`;
 if(e.target.id==='parallel-hebrew'){studyStorageSet('shaar-parallel-hebrew',e.target.checked);document.querySelector('.translation-reading')?.classList.toggle('parallel',e.target.checked);document.querySelectorAll('.translation-hebrew').forEach(d=>d.open=e.target.checked&&translationWideScreen.matches);}
});
translationWideScreen.addEventListener('change',()=>{if(studyStorageGet('shaar-parallel-hebrew')==='true')document.querySelectorAll('.translation-hebrew').forEach(d=>d.open=translationWideScreen.matches);});
readingToolsWideScreen.addEventListener('change',()=>{const tools=document.querySelector('.reading-tools');if(tools)tools.open=readingToolsWideScreen.matches;});

function translationGlossary(){
 if(!translationAvailable())return missing();
 const entries=[...(D.translation.glossary||[])].sort((a,b)=>a.english.localeCompare(b.english));
 setMain(`<main id="main" class="shell prose"><p class="eyebrow">TERMS IN CONTEXT</p><h1>Glossary</h1><p class="lead">Key Hebrew terms, with definitions and links to the passages where they appear.</p><p>${link('translation','Translation contents')}</p><div class="glossary-filter"><label for="glossary-filter">Find a term</label><input id="glossary-filter" type="search" placeholder="English, Hebrew, or transliteration" autocomplete="off"><p class="small muted" id="glossary-count" role="status">${entries.length} terms</p></div>${entries.map(g=>`<section class="glossary-entry" id="glossary-${E(g.id)}" data-glossary-search="${E(norm([g.english,g.hebrew,g.transliteration].join(' ')))}"><p lang="he" dir="rtl" class="he-label">${E(g.hebrew)}</p><h2>${E(g.english)} <span class="small muted">${E(g.transliteration)}</span></h2>${P(readableCitationText(g.definition))}${g.distinctions?P(readableCitationText(g.distinctions)):''}<div class="path-links">${(g.passageIds||[]).map(pid=>{const r=D.translation.records.find(x=>x.passageId===pid);return r?link(`translation/${r.chapterNumber||'intro'}?passage=${encodeURIComponent(pid)}`,r.chapterNumber?`Section ${r.chapterNumber} · ${r.passageId.match(/-f(\d+[ab])-p/)?.[1]||''}`:'Introduction'):''}).join('')}</div></section>`).join('')}<p id="glossary-empty" class="empty" hidden>No matching term. Try another spelling or a shorter word.</p></main>`,'translation');
 document.title='Translation glossary · Shaar Hayichud';
}
document.addEventListener('input',e=>{
 if(e.target.id!=='glossary-filter')return;
 const query=norm(e.target.value);let count=0;
 document.querySelectorAll('[data-glossary-search]').forEach(entry=>{entry.hidden=!entry.dataset.glossarySearch.includes(query);if(!entry.hidden)count++;});
 document.getElementById('glossary-count').textContent=`${count} ${count===1?'term':'terms'}`;
 document.getElementById('glossary-empty').hidden=count!==0;
});
