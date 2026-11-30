'use strict';
let sourceDiscussionMap = new Map();
let referenceDiscussionMap = new Map();
let paragraphReferenceMap = new Map();
let referenceResolutionMap = new Map();
let sourceReturnFocus = null;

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

function sourceDocumentNote(kind) {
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
  return `<section class="source-pair${selected ? ' source-selected' : ''}" id="${E(anchorPrefix)}source-pair-${E(paragraph.id)}"><p class="small muted source-pair-label">Paragraph ${number}${selected ? ' · cited passage' : ''}</p><div class="source-pair-text"><div lang="he" dir="rtl" class="hebrew">${E(paragraph.sourceHebrew)}</div><div lang="en" dir="ltr">${english}</div></div>${evidence}${paragraphReferenceSources(paragraph, anchorPrefix, true)}</section>`;
}

function sourceDiscussionBody(source, anchorPrefix = 'discussion') {
  const statusText = source.status?.startsWith('official-reader-')
    ? 'Checked in the Chabad Library Hebrew reader. The printed scan has not been collated.'
    : source.status;
  const scopeText = source.scope.replace('separately covered by opening-trace-two.', 'covered separately in the discussion of primordial reshimu and the vessel residue of Akudim.');
  return `<p class="source-author">${E(source.authorName)}</p><p lang="he" dir="rtl">${E(source.workHebrew)} · ${E(readableCitationText(source.locatorHebrew))}</p><p>${E(readableCitationText(source.locatorEnglish))}</p>${statusText && statusText !== 'authorial text' ? `<p class="scope-note">${E(readableCitationText(statusText))}</p>` : ''}<p>${E(scopeText)}</p><p class="source-relation">${E(source.relation)}</p><div class="source-alignment">${source.paragraphs.map((p, i) => `<section class="source-pair" id="${E(anchorPrefix)}-${E(source.id)}-${E(p.id)}"><p class="small muted source-pair-label">Passage ${i + 1}</p><div class="source-pair-text"><div lang="he" dir="rtl" class="hebrew">${E(p.hebrew)}</div><div lang="en" dir="ltr">${E(p.english)}</div></div></section>`).join('')}</div>${(source.editorialNotes || []).length ? `<details class="source-editorial-context"><summary>Notes on this discussion</summary>${source.editorialNotes.map(n => `<p>${E(typeof n === 'string' ? n : n.text)}</p>`).join('')}</details>` : ''}${(source.limitations || []).map(n => `<p class="scope-note">${E(n)}</p>`).join('')}${source.publicationAttribution ? `<p class="source-provenance source-publication">${E(source.publicationAttribution)}</p>` : ''}<p class="source-provenance"><a href="${E(source.url)}" target="_blank" rel="noopener">${E(source.witnessLabel || 'Inspect the original Hebrew witness')}</a></p>`;
}

function openStudySource(title, body, trigger) {
  const dialog = document.getElementById('source-dialog');
  sourceReturnFocus = trigger || document.activeElement;
  document.getElementById('source-content').innerHTML = `<h2 id="source-title" tabindex="-1">${E(title)}</h2>${body}`;
  if (!dialog.open) dialog.showModal();
  document.getElementById('source-title').focus({ preventScroll: true });
  dialog.scrollTop = 0;
}

function openDiscussion(id, trigger) {
  const sources = discussionsFor(id);
  if (sources.length === 1) openStudySource(sources[0].title || sources[0].workEnglish, sourceDiscussionBody(sources[0]), trigger);
  else if (sources.length) openStudySource('Sources for this citation', sources.map(source => `<section><h3>${E(source.title)}</h3>${sourceDiscussionBody(source)}</section>`).join(''), trigger);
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
  document.getElementById('source-dialog').addEventListener('close', () => {
    if (sourceReturnFocus?.isConnected) sourceReturnFocus.focus({ preventScroll: true });
    sourceReturnFocus = null;
  });
});
