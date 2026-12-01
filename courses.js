'use strict';
let courseMap=new Map(),lessonMap=new Map(),courseParagraphMap=new Map();
let courseProgressCache=new Map(),courseStorageUnavailable=false;
function coursesAvailable(){return Boolean(D.courses?.items?.length);}
function courseSourceNote({archive=false}={}){if(!archive&&D.reading?.schemaVersion===1)return '<p>Course books follow the lessons. Their linked companions retain the complete supporting commentary and bilingual sources.</p>';return D.courseMaterials?.sourceDiscussionRevision?'<p>The complete Hebrew and English sources are included inside each course book, with links from the lessons.</p>':'';}
function lessonSlideDownloads(id){
 if(D.reading?.schemaVersion===1){const focused=(D.reading.deliveries?.items||[]).filter(x=>x.lessonId===id);return focused.length?'<details class="source-block"><summary>Use this lesson offline</summary>'+readingDeliveryCards(focused)+'</details>':'';}
 const deck=D.lessonDecks?.items?.find(x=>x.lessonId===id);if(!deck)return '';
 return `<details class="source-block"><summary>Download this lesson with its sources</summary><p>The slides include the teaching, review questions, teacher notes, and complete Hebrew and English source discussions. Source labels and return links work inside both files.</p><div class="download-list"><a href="downloads/${E(deck.files.pptx.file)}" download>PowerPoint</a><a href="downloads/${E(deck.files.pdf.file)}" download>PDF</a></div></details>`;
}
function courseSlideDownloads(id,{archive=false}={}){
 if(!archive&&D.reading?.schemaVersion===1){const focused=(D.reading.deliveries?.items||[]).filter(x=>x.courseId===id&&!x.lessonId&&x.formats?.zip);return focused.length?readingDeliveryCards(focused):'';}
 const item=D.lessonDecks?.courseFiles?.find(x=>x.courseId===id);if(!item)return '';
 const url=courseArchiveDownloadURL(item);if(!url)return '';
 return `<p><a href="${E(url)}" download>Download all lesson slides for this course</a> <span class="small muted">ZIP · PowerPoint and PDF, with complete bilingual sources</span></p>`;
}
function courseArchiveDownloadURL(item){
 if(!['foundations','closer-study','in-depth'].includes(item.courseId)||item.file!==`shaar-hayichud-${item.courseId}-lesson-slides.zip`)return '';
 const canonical=`https://www.benonionline.com/shaar-hayichud/downloads/${item.file}`;
 return item.url===undefined?`downloads/${item.file}`:item.url===canonical?canonical:'';
}
function courseBooks(id,lessonId=null,compact=false,{archive=false}={}){
 if(!archive&&D.reading?.schemaVersion===1){const focused=(D.reading.deliveries?.items||[]).filter(x=>x.courseId===id&&!x.lessonId);return focused.length?'<details class="source-block"><summary>Course books and complete companions</summary>'+readingDeliveryCards(focused)+'</details>':'';}
 const item=D.courseMaterials?.items?.find(x=>x.courseId===id);if(!item)return '';
 const books=[['Student workbook',item.workbook],['Teacher guide',item.teacherGuide]];
 const body=`${compact?'':'<p>The workbook includes the lesson teaching, Hebrew excerpts, exercises and writing space. The teacher guide adds timed plans, teaching notes and answer keys.</p>'}${compact?'':courseSourceNote({archive})}<dl class="course-book-list">${books.map(([label,b])=>{const page=lessonId?b.lessonPages[lessonId]:null;return `<div><dt>${E(label)} <span class="small muted">· ${b.pages} pages</span></dt><dd><a href="downloads/${E(b.files.pdf.file)}${page?'#page='+page:''}" ${page?'target="_blank" rel="noopener"':'download'}>${page?'Open PDF at lesson '+lessonMap.get(lessonId).lesson.number:'Download PDF'}</a> <span aria-hidden="true">·</span> <a href="downloads/${E(b.files.docx.file)}" download>Download Word</a></dd></div>`;}).join('')}</dl>${lessonId?'':courseSlideDownloads(id,{archive})}${compact?'':`<p class="small muted">Course books edition ${E(D.courseMaterials.revision)}. Files cover the complete ${E(courseMap.get(id)?.level||id)} course.</p>`}`;
 return compact?body:lessonId?`<details class="source-block course-books"><summary>Use this lesson on paper</summary>${body}</details>`:`<section class="course-books"><h2>Workbooks and teacher guides</h2>${body}</section>`;
}
function courseBooksReference({archive=false}={}){if(!archive&&D.reading?.schemaVersion===1){const items=(D.reading.deliveries?.items||[]).filter(x=>x.courseId&&!x.lessonId);return items.length?'<h2>Course books and complete offline collections</h2>'+courseSourceNote()+readingDeliveryCards(items):'';}return D.courseMaterials?.items?.length?'<h2>Course workbooks and teacher guides</h2><p>The student books include teaching, Hebrew excerpts, exercises and writing space. The separate teacher guides add timed plans, teaching notes and answer keys. Each download covers its complete course.</p>'+courseSourceNote({archive})+D.courseMaterials.items.map(x=>`<h3>${link('course/'+x.courseId,courseMap.get(x.courseId)?.level||x.courseId)}</h3>`+courseBooks(x.courseId,null,true,{archive})).join('')+`<p class="small muted">Course books edition ${E(D.courseMaterials.revision)}</p>`:'';}
function prepareCourses(){
 courseMap=new Map((D.courses?.items||[]).map(c=>[c.id,c]));
 lessonMap=new Map((D.courses?.items||[]).flatMap(c=>c.lessons.map(l=>[l.id,{course:c,lesson:l}])));
 courseParagraphMap=new Map((D.translation?.records||[]).flatMap(r=>r.paragraphs.map(p=>[p.id,{record:r,paragraph:p}])));
}
function courseProgressKey(c){return `shaar-course-progress:v2:${c.id}`;}
function readCourseProgress(c){
 if(courseProgressCache.has(c.id))return courseProgressCache.get(c.id);
 let raw={},stored=null;
 try{
  stored=localStorage.getItem(courseProgressKey(c));
  if(stored===null){
   const revisions=[...new Set([...(D.reading?.priorCourseRevisions||[]),D.courses.revision])];
   for(const revision of revisions){const value=localStorage.getItem(`shaar-course-progress:${revision}:${c.id}`);if(value!==null){stored=value;break;}}
  }
 }catch(e){courseStorageUnavailable=true;}
 try{raw=JSON.parse(stored||'{}')||{};}catch(e){raw={};}
 const ids=new Set(c.lessons.map(l=>l.id));
 const progress={complete:(Array.isArray(raw.complete)?raw.complete:[]).filter(id=>ids.has(id)),last:ids.has(raw.last)?raw.last:null};
 progress.complete=[...new Set(progress.complete)];courseProgressCache.set(c.id,progress);if(stored!==null){try{localStorage.setItem(courseProgressKey(c),JSON.stringify(progress));}catch(e){courseStorageUnavailable=true;}}return progress;
}
function saveCourseProgress(c,progress){courseProgressCache.set(c.id,progress);try{localStorage.setItem(courseProgressKey(c),JSON.stringify(progress));courseStorageUnavailable=false;return true;}catch(e){courseStorageUnavailable=true;return false;}}
function courseProgressText(c){return `${readCourseProgress(c).complete.length} of ${c.lessons.length} lessons marked complete`;}
function courseStorageText(){return courseStorageUnavailable?'Progress is available for this visit; this browser could not save it.':'Progress is saved in this browser. No sign-in is needed.';}
function courseResume(c){const p=readCourseProgress(c);return c.lessons.find(l=>l.id===p.last)||c.lessons.find(l=>!p.complete.includes(l.id))||c.lessons[0];}
function courseRange(chapters){if(!chapters.length)return '';const ordered=[...new Set(chapters)].sort((a,b)=>a-b);if(ordered.every((n,i)=>i===0||n===ordered[i-1]+1))return `Sections ${ordered[0]}${ordered.length>1?'–'+ordered.at(-1):''}`;return `Sections ${ordered.join(', ')}`;}
function courseMinutes(c){const total=c.lessons.reduce((n,l)=>n+l.minutes,0);return D.reading?.schemaVersion===1?`${Math.round(total/60)} hours in meetings, approximately; preparation and further reading are additional`:`${Math.round(total/60)} hours of study, approximately`;}

// Current-reader introductions. Match exact catalogue wording so another
// edition or an unfamiliar course is never rewritten by a broad substitution.
const COURSE_READER_TEXT={
  "foundations": {
    "readingPolicy": {
      "original": "This course surveys all 54 numbered sections in their original order. Required readings are selected paragraphs, not a claim to complete or line-by-line reading of every section. The separate introduction is included in lesson 1. Read the listed paragraphs in the order shown, including a continuation when supplied. Linked later Hebrew sources are optional enrichment; their authorship and witness qualifications remain those of the source catalogue. Time estimates are editorial estimates, not measured completion times.",
      "display": "This course visits all 54 numbered sections in book order through selected paragraphs; it does not assign the whole text. Lesson 1 includes the introduction. Read the assigned paragraphs in order, including any continuation. The linked later Hebrew sources are optional further reading, with their author and source notes beside them. Lesson times are estimates; allow more time for reading and discussion when you need it."
    }
  },
  "closer-study": {
    "readingPolicy": {
      "original": "Read all three numbered sections assigned to each lesson before its teaching and exercises. Lesson 1 also includes the separate introduction. The linked passage groups cover the complete assigned sections; their Hebrew excerpts identify useful argument anchors. Later-source comparisons are focused enrichment, with full source reading optional. Time estimates are editorial guides and will vary.",
      "display": "Before each lesson, read its three assigned sections in full. Lesson 1 also includes the introduction. The linked passages cover the complete readings, and the Hebrew excerpts draw your attention to words worth considering closely. Later-source comparisons offer further study; reading those sources in full is optional. Lesson times are a guide and will vary."
    }
  },
  "in-depth": {
    "description": {
      "original": "An advanced comparative seminar on how Shaar Hayichud connects unity, differentiated manifestation, and contemplative understanding. Eighteen lessons reorganize all 54 numbered sections around shared problems, testing precise Hebrew formulations against one another and against the verified explanations of the Rebbe Rashab and relevant clarifications of Rabbi Menachem Mendel Schneerson. The course treats analogy, terminology, and source scope as part of the argument, preserving unresolved tensions rather than supplying a forced reconciliation.",
      "display": "Where does an analogy illuminate a difficult passage, and where does it stop working? Eighteen seminars revisit all 54 numbered sections through the questions they raise together. Read the precise Hebrew alongside the Rebbe Rashab and the Rebbe, following each voice where it sharpens the difficulty. When their formulations differ, the difference becomes something to understand rather than something to smooth away."
    },
    "readingPolicy": {
      "original": "Read the selected complete paragraphs linked in each lesson in Hebrew and English. The numbered sections provide their context; this thematic course represents all 54 sections through genuine selected readings, without assigning every section in full. Read the cited later-source context when making a primary-source comparison.",
      "display": "Read each linked paragraph in full, in Hebrew and English, and return to its section for context. Across the course, the selected readings reach all 54 sections; they do not assign every section in full. When comparing a later commentary with Shaar Hayichud, read the surrounding passage supplied with that commentary too."
    }
  }
};
function courseReaderText(course,field){
 const display=COURSE_READER_TEXT[course.id]?.[field];
 return D.reading?.schemaVersion===1&&display&&course[field]===display.original?display.display:course[field];
}
function courseIndexSummary(c){const summaries={foundations:'Begin with the vocabulary and overall argument through selected passages. Twelve lessons explain the main distinctions with concrete examples.', 'closer-study':'Read all 54 sections in book order. Eighteen lessons trace the full argument, with focused Hebrew readings and questions for review.', 'in-depth':'Compare concepts across chapters. Eighteen seminars examine fine distinctions, the limits of analogies, and relevant Rashab and Rebbe sources.'};return summaries[c.id]||c.description;}
function coursesIndex(){
 if(!coursesAvailable())return missing();
 setMain(`<main id="main" class="shell course-index"><header class="course-intro"><p class="eyebrow">STUDY COURSES</p><h1>Study Shaar Hayichud</h1><p class="lead">Choose a course that suits your background. Each lesson brings together teaching, Hebrew passages, an activity, and review questions with answer guides.</p><p>The courses follow the Mitteler Rebbe’s work. The lessons also bring you into passages from the Rebbe Rashab and clarifications from the Rebbe.</p></header><div class="course-options">${D.courses.items.map(c=>{const p=readCourseProgress(c),resume=courseResume(c);return `<article class="course-option"><p class="eyebrow">${E(c.level)}</p><h2>${link(`course/${c.id}`,c.title)}</h2><p>${E(courseIndexSummary(c))}</p><p class="course-audience">${E(c.audience)}</p><p class="small muted">${c.lessons.length} lessons · ${E(courseMinutes(c))}</p><p class="small">${E(courseProgressText(c))}</p><div class="actions">${link(`course/${c.id}`,'View the course','button secondary')}${link(`lesson/${resume.id}`,p.last?'Continue studying':'Begin lesson 1','course-begin')}</div></article>`;}).join('')}</div><section class="course-guidance"><h2>Choosing a starting point</h2><p>Foundations introduces the vocabulary and the shape of the whole book through selected passages. Closer study follows every numbered section in order. In depth opens the hardest passages and follows the later Hebrew commentaries closely.</p><p>Lesson times are estimates. Pause to revisit a passage or discuss a question with a study partner. Marking a lesson complete records your own progress.</p><p class="small muted">${E(courseStorageText())}</p><p>${link('paths','Prefer a shorter thematic path? Browse the reading paths.')} · ${link('translation','Read the translation independently.')}</p></section></main>`,'courses');
 document.title='Study courses · Shaar Hayichud';
}
function courseOverview(id){
 const c=courseMap.get(id);if(!c)return missing();const progress=readCourseProgress(c),resume=courseResume(c);
 setMain(`<main id="main" class="shell course-overview"><p class="course-breadcrumb">${link('courses','Study courses')} / ${E(c.level)}</p><header class="course-intro"><p class="eyebrow">${E(c.level)} · ${c.lessons.length} LESSONS</p><h1>${E(c.title)}</h1><p class="lead">${E(courseReaderText(c,'description'))}</p><p>${E(c.audience)}</p><div class="actions">${link(`lesson/${resume.id}`,progress.last?'Continue studying':'Begin lesson 1','button')}</div><p class="small muted">${E(courseMinutes(c))}. ${E(courseProgressText(c))}.</p></header><div class="course-overview-guide"><section><h2>Before you begin</h2><ul>${c.prerequisites.map(s=>`<li>${E(s)}</li>`).join('')}</ul><p>${E(courseReaderText(c,'readingPolicy'))}</p></section><section><h2>What you will learn</h2><ul>${c.outcomes.map(s=>`<li>${E(s)}</li>`).join('')}</ul></section></div><section class="course-method"><h2>How to use the lessons</h2><ol>${c.studyMethod.map(s=>`<li>${E(s)}</li>`).join('')}</ol><p class="small muted">${E(courseStorageText())}</p></section>${courseBooks(c.id)}<h2>Lessons</h2><ol class="course-lesson-list">${c.lessons.map(l=>`<li><div><p class="small muted">Lesson ${l.number} · ${E(courseRange(l.chapters))} · about ${l.minutes} minutes${progress.complete.includes(l.id)?' · <span class="course-completed">Completed</span>':''}</p><h3>${link(`lesson/${l.id}`,l.title)}</h3><p>${E(l.summary)}</p></div></li>`).join('')}</ol><section class="course-capstone"><h2>Putting the course together</h2><p>${E(c.completionTask)}</p></section><details class="source-block"><summary>About the course sources</summary><p>Teaching and answer guides are editorial explanations based on the translation and concept map. Every lesson links to exact translation paragraphs and the original Hebrew; selected later passages retain their own author, locator and qualifications.</p><p>Translation edition ${E(D.courses.translationRevision)} · Concept companion ${E(D.courses.conceptRevision)} · Courses ${E(D.courses.revision)}</p></details></main>`,'courses');
 document.title=`${c.title} · Study course · Shaar Hayichud`;
}
function lessonParagraphLabel(id){const x=courseParagraphMap.get(id);if(!x)return '';const folio=x.record.passageId.match(/-f(\d+[ab])-p/)?.[1];return `${x.record.chapterNumber?'Section '+x.record.chapterNumber:'Introduction'}${folio?' · '+folio:''} · paragraph ${Number(id.match(/-en-(\d+)$/)?.[1]||1)}`;}
function lessonParagraphRoute(id,lessonId){const x=courseParagraphMap.get(id);return x?`translation/${x.record.chapterNumber||'intro'}?paragraph=${encodeURIComponent(id)}&lesson=${encodeURIComponent(lessonId)}`:'translation';}
function lessonSourceRefs(refs,lessonId){
 const unique=[...new Set(refs||[])];
 return `<details class="lesson-source-refs"><summary>Sources · ${unique.length} ${unique.length===1?'reference':'references'}</summary><ul>${unique.map(ref=>{
  if(ref.startsWith('later:')){const id=ref.slice(6),sources=lessonDiscussionRecords(id);if(sources.length)return sources.map(s=>'<li>'+sourceDiscussionButton(s.id,lessonDiscussionLabel(s))+'</li>').join('');const s=typeof laterSourceMap!=='undefined'?laterSourceMap.get(id):null;if(!s)return '<li>Assigned source unavailable in this edition.</li>';return '<li>'+link(`later-sources?source=${encodeURIComponent(id)}&lesson=${encodeURIComponent(lessonId)}`,lessonDiscussionLabel(s))+'</li>';}
  return `<li><button type="button" class="text-link" data-base-paragraph="${E(ref)}">${E(lessonParagraphLabel(ref))}</button></li>`;
 }).join('')}</ul></details>`;
}

function lessonDiscussionRecords(id){
 const key=String(id).replace(/^later:/,'');
 return typeof discussionsFor==='function'?discussionsFor(key):(D.sourceDiscussions?.items||[]).filter(s=>s.id===key||(s.aliases||[]).includes(key));
}
function lessonDiscussionLabel(source){return [source.authorName,source.workEnglish,readableCitationText(source.locatorEnglish)].filter(Boolean).join(' · ');}
function lessonLaterSources(ids){
 const sources=new Map();for(const id of ids||[])for(const source of lessonDiscussionRecords(id))sources.set(source.id,source);
 return sources.size?'<ul class="lesson-assigned-source-discussions">'+[...sources.values()].map(source=>'<li>'+sourceDiscussionButton(source.id,lessonDiscussionLabel(source))+'</li>').join('')+'</ul>':'<p class="small">The assigned discussion is unavailable in this edition.</p>';
}

function lessonReadingParts(reading){return (reading.paragraphIds||[]).map(id=>courseParagraphMap.get(id)).filter(Boolean);}
function lessonReadingLabel(reading){const ids=reading.paragraphIds||[];if(!ids.length)return 'Assigned passage';const records=lessonReadingParts(reading);if(new Set(records.map(x=>x.record.passageId)).size>1)return records.map(x=>lessonParagraphLabel(x.paragraph.id)).join(' → ');return ids.length===1?lessonParagraphLabel(ids[0]):lessonParagraphLabel(ids[0]).replace(/paragraph \d+$/,'paragraphs '+ids.map(id=>Number(id.match(/-en-(\d+)$/)?.[1]||1)).join(', '));}
function lessonSelectedEnglish(reading){
 const ids=reading.paragraphIds||[],result=[];
 for(let i=0;i<ids.length;){
  const found=courseParagraphMap.get(ids[i]);if(!found){i++;continue;}
  const groups=typeof readingGroups!=='undefined'?readingGroups.get(Number(found.record.chapterNumber||0))||[]:[];
  const joined=groups.find(g=>g.paragraphIds[0]===ids[i]&&g.paragraphIds.every((id,j)=>id===ids[i+j]));
  if(joined){result.push({paragraphIds:joined.paragraphIds,text:readingDisplayPieces(joined).map(p=>p.before+p.text).join('')});i+=joined.paragraphIds.length;}
  else{result.push({paragraphIds:[ids[i]],text:found.paragraph.segments.filter(s=>s.type==='translation').map(s=>s.text).join('')});i++;}
 }
 return result;
}
function lessonOriginalLinks(reading,lesson){return lessonReadingParts(reading).map(({paragraph,record})=>`<button type="button" class="text-link" data-base-paragraph="${E(paragraph.id)}">Hebrew and editorial notes · ${E(lessonParagraphLabel(paragraph.id))}</button> ${link(lessonParagraphRoute(paragraph.id,lesson.id),'Read in context')}`).join(' · ');}
function lessonSelectedHebrew(parts){
 let text='',body='';
 for(const {paragraph} of parts){
  text+=(text?' ':'')+`<span data-reading-hebrew="${E(paragraph.id)}">${E(paragraph.sourceHebrew)}</span>`;
  const note=typeof readingWitnessNote==='function'?readingWitnessNote(paragraph.id):'';
  if(note){body+=`<div class="hebrew" lang="he" dir="rtl">${text}</div>`+note;text='';}
 }
 return body+(text?`<div class="hebrew" lang="he" dir="rtl">${text}</div>`:'');
}
function lessonReading(reading,lesson,core=false){
 const parts=lessonReadingParts(reading);if(!parts.length)return '';
 const hebrew=parts.map(x=>x.paragraph.sourceHebrew).join(' '),at=hebrew.indexOf(reading.hebrewQuote||''),quote=reading.hebrewQuote||'',excerpt=at<0?quote:(hebrew.slice(0,at).trim()?'…':'')+quote+(hebrew.slice(at+quote.length).trim()?'…':'');
 const english=lessonSelectedEnglish(reading).map(g=>`<p data-primary-ids="${E(g.paragraphIds.join(' '))}">${E(g.text)}</p>`).join('');
 const selectedHebrew=lessonSelectedHebrew(parts);
 const body=core?`<div class="lesson-primary-selection" lang="en">${english}</div><details class="lesson-excerpt"><summary>Read the selected Hebrew</summary>${selectedHebrew}</details>`:`<blockquote class="hebrew" lang="he" dir="rtl">${E(excerpt)}</blockquote><details class="lesson-excerpt"><summary>Read the selected English and Hebrew</summary>${english}${selectedHebrew}</details>`;
 return `<section class="lesson-reading" data-reading-role="${core?'core':reading.role||'legacy'}"><h3>${E(lessonReadingLabel(reading))}</h3><p class="lesson-reading-purpose">${E(reading.purpose)}</p>${body}<p class="lesson-source-links">${lessonOriginalLinks(reading,lesson)}</p></section>`;
}
function lessonAssignedReadings(course,lesson){
 const plan=lesson.readingPlan;
 if(!plan)return `<section class="lesson-preparation"><h2>Assigned readings</h2><details class="lesson-reading-list"><summary>Open the assigned passages · ${lesson.readings.length} readings</summary>${lesson.readings.map(r=>lessonReading(r,lesson)).join('')}</details></section>`;
 const core=lesson.readings.filter(r=>r.role==='core'),further=lesson.readings.filter(r=>r.role==='further'),unclassified=lesson.readings.filter(r=>!['core','further'].includes(r.role));
 return `<section class="lesson-preparation"><h2>Reading for this lesson</h2><p>${E(plan.preparation)}</p><p>${E(plan.inSession)}</p><div class="lesson-core-readings"><h2>Core passages</h2>${core.map(r=>lessonReading(r,lesson,true)).join('')}</div>${further.length?`<details class="lesson-further-readings"><summary>Further reading and complete book context · ${further.length} ${further.length===1?'reading':'readings'}</summary><p>${E(plan.furtherStudy)}</p>${further.map(r=>lessonReading(r,lesson)).join('')}</details>`:typeof plan.furtherStudy==='string'&&plan.furtherStudy.trim()?`<details class="lesson-after-guidance"><summary>After this lesson</summary><p>${E(plan.furtherStudy)}</p></details>`:''}${unclassified.length?`<details class="lesson-reading-list"><summary>Other assigned passages in this working course</summary>${unclassified.map(r=>lessonReading(r,lesson)).join('')}</details>`:''}</section>`;
}
function lessonNavigation(c,l){const i=l.number-1;return `<nav class="chapter-nav lesson-navigation" aria-label="Lesson navigation">${i?link(`lesson/${c.lessons[i-1].id}`,`Previous · Lesson ${i}`):link(`course/${c.id}`,'Course overview')}${i<c.lessons.length-1?link(`lesson/${c.lessons[i+1].id}`,`Next · Lesson ${i+2}`):link(`course/${c.id}`,'Return to the course')}</nav>`;}
function lessonRead(id){
 const entry=lessonMap.get(id);if(!entry)return missing();const {course:c,lesson:l}=entry;
 const p=readCourseProgress(c);p.last=l.id;saveCourseProgress(c,p);const complete=p.complete.includes(l.id);
 setMain(`<main id="main" class="shell lesson-layout"><header class="lesson-heading"><p class="course-breadcrumb">${link('courses','Study courses')} / ${link(`course/${c.id}`,c.level)} / Lesson ${l.number}</p>${lessonNavigation(c,l)}<p class="eyebrow">LESSON ${l.number} OF ${c.lessons.length} · ${E(c.level)}</p><h1>${E(l.title)}</h1><p class="lead">${E(l.summary)}</p><p class="small muted">${E(courseRange(l.chapters))} · about ${l.minutes} minutes${l.readingPlan?' in the meeting':''}</p></header><aside class="lesson-sidebar"><details class="reading-tools"><summary>Course contents and progress</summary><div class="reading-tools-body"><label for="course-lesson">Go to a lesson</label><select id="course-lesson">${c.lessons.map(x=>`<option value="${E(x.id)}"${x.id===l.id?' selected':''}>${x.number} · ${E(x.title)}</option>`).join('')}</select><p>${link(`course/${c.id}`,'Course overview')} · ${link('courses','All courses')}</p><p data-course-progress="${E(c.id)}" aria-live="polite">${E(courseProgressText(c))}</p><p class="small muted" data-course-save>${E(courseStorageText())}</p></div></details></aside><article class="lesson-body"><section class="lesson-objectives"><h2>In this lesson</h2><ul>${l.objectives.map(x=>`<li>${E(x)}</li>`).join('')}</ul></section>${lessonAssignedReadings(c,l)}<div class="lesson-teaching">${l.teaching.map(t=>`<section><h2>${E(t.title)}</h2>${t.paragraphs.map(P).join('')}${lessonSourceRefs(t.sourceRefs,l.id)}</section>`).join('')}</div><p class="lesson-help-entry"><button class="button secondary" data-lesson-help="${E(l.id)}">Help & sources for this lesson</button></p><section class="lesson-activity"><p class="eyebrow">WORK WITH THE TEXT</p><h2>${E(l.activity.title)}</h2><ol>${l.activity.instructions.map(x=>`<li>${E(x)}</li>`).join('')}</ol><details class="lesson-answer"><summary>Compare your work with these checkpoints</summary><ul>${l.activity.answerGuide.map(x=>`<li>${E(x)}</li>`).join('')}</ul>${lessonSourceRefs(l.activity.sourceRefs,l.id)}</details></section><section class="lesson-review"><h2>Review questions</h2><p>Try answering from the source before opening the guide. Discuss another defensible reading when the text leaves a question open.</p><ol>${l.review.map((q,i)=>`<li><h3>${E(q.question)}</h3><details class="lesson-answer"><summary>Show answer guide ${i+1}</summary><p>${E(q.answer)}</p>${lessonSourceRefs(q.sourceRefs,l.id)}</details></li>`).join('')}</ol></section><section class="lesson-connections"><h2>Keep these ideas connected</h2><ul>${l.connections.map(r=>`<li>${link(`concept/${r.conceptId}?lesson=${l.id}`,conceptMap.get(r.conceptId)?.label||r.conceptId)}<p>${E(r.reason)}</p></li>`).join('')}</ul><p>${l.conceptIds.map(cid=>link(`concept/${cid}?lesson=${l.id}`,conceptMap.get(cid)?.label||cid)).join(' · ')}</p></section>${l.laterSourceIds.length?`<section class="lesson-later"><h2>${l.readingPlan?'Later source discussions':c.id==='foundations'?'Optional further study':'Study the later Hebrew sources'}</h2><p>The later passages develop, parallel, or qualify the discussion. Read the lesson’s explanation of their connection before identifying their wording with the Mitteler Rebbe’s.</p>${lessonLaterSources(l.laterSourceIds)}</section>`:''}${courseBooks(c.id,l.id)}${lessonSlideDownloads(l.id)}<section class="lesson-finish"><h2>${l.number===c.lessons.length?'Bring the course together':'Before the next lesson'}</h2><p>${E(l.nextPreparation)}</p>${l.number===c.lessons.length?`<p>${E(c.completionTask)}</p>`:''}<button class="button secondary" type="button" data-lesson-complete="${E(l.id)}" aria-pressed="${complete}">${complete?'Marked complete · undo':'Mark lesson complete'}</button><p class="small" data-course-progress="${E(c.id)}" aria-live="polite">${E(courseProgressText(c))}</p><p class="small muted" data-course-save>${E(courseStorageText())}</p></section>${lessonNavigation(c,l)}</article></main>`,'courses');
 document.title=`Lesson ${l.number} · ${l.title} · ${c.level} · Shaar Hayichud`;
}
function courseReturnToLesson(query){const id=query.get('lesson');const entry=lessonMap.get(id);if(!entry)return;document.getElementById('main')?.insertAdjacentHTML('beforebegin',`<p class="shell course-return">${link(`lesson/${id}`,`Return to ${entry.course.level} · Lesson ${entry.lesson.number}: ${entry.lesson.title}`)}</p>`);}
function courseSearchResults(query){const hits=[];for(const c of courseMap.values())for(const l of c.lessons){if(!l.teaching)continue;const text=[l.title,l.summary,...l.objectives,...l.teaching.flatMap(t=>[t.title,...t.paragraphs]),...l.review.flatMap(q=>[q.question,q.answer]),...l.readings.map(r=>r.hebrewQuote)].join(' ');if(norm(text).includes(query))hits.push({type:'Course lesson',title:`${c.level} · Lesson ${l.number}: ${l.title}`,body:text,url:`lesson/${l.id}`});}return hits;}
document.addEventListener('change',e=>{if(e.target.id==='course-lesson')location.hash=`/lesson/${e.target.value}`;});
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-lesson-complete]');if(!button)return;
 const x=lessonMap.get(button.dataset.lessonComplete);if(!x)return;const c=x.course,p=readCourseProgress(c),done=p.complete.includes(x.lesson.id);
 p.complete=done?p.complete.filter(id=>id!==x.lesson.id):[...p.complete,x.lesson.id];saveCourseProgress(c,p);
 button.setAttribute('aria-pressed',String(!done));button.textContent=done?'Mark lesson complete':'Marked complete · undo';
 document.querySelectorAll('[data-course-progress]').forEach(n=>{if(n.dataset.courseProgress===c.id)n.textContent=courseProgressText(c);});
 document.querySelectorAll('[data-course-save]').forEach(n=>n.textContent=courseStorageText());
});

document.addEventListener('click',event=>{
 const button=event.target.closest('[data-lesson-help]');if(!button)return;
 const entry=lessonMap.get(button.dataset.lessonHelp);if(!entry)return;
 const lesson=entry.lesson;
 openStudySource('Study help for this lesson',`<p>${E(lesson.title)}</p><details><summary>Assigned primary passages in Hebrew and English</summary>${lesson.readings.map(r=>lessonReading(r,lesson)).join('')}</details>${typeof commentaryForLesson==='function'?commentaryForReading(()=>commentaryForLesson(lesson,{guidance:false})):''}`,button);
});
