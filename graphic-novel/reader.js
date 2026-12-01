(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const main = $('#main');
  const sourceDialog = $('#source-dialog');
  const chaptersDialog = $('#chapters-dialog');
  const STORAGE_KEY = 'what-holds-us:reading-place:v1';
  const WIDTH = 1024;
  const HEIGHT = 1536;
  const state = {
    book: null, current: null, renderedKey: null, saved: null,
    storageAvailable: true, pageRequest: 0, sourceRequest: 0,
    svgCache: new Map(), sourceCache: new Map(), sourceReturn: null, svgInstance: 0,
    sourceHistory: false, sourceId: null, sourceChoices: [], sourceOriginPanelId: null, transcriptOpen: false,
    chapterReturn: null, touch: null,
    plateReturn: null,
  };

  function el(tag, className, content) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined && content !== null) node.textContent = content;
    return node;
  }

  function button(text, className, action, label) {
    const node = el('button', className, text);
    node.type = 'button';
    if (label) node.setAttribute('aria-label', label);
    if (action) node.addEventListener('click', action);
    return node;
  }

  function labelSourceChoice(target, source, arrow = false) {
    const rawTitle = source.title || source.workEnglish || 'Source discussion';
    const title = window.GNSourcePresentation.english(rawTitle);
    const attribution = [...new Set([source.authorName, source.workEnglish].filter(value => value && value !== rawTitle))].map(window.GNSourcePresentation.english).join(' · ');
    target.replaceChildren(el('span', 'source-choice-title', title));
    if (attribution) target.append(el('span', 'source-choice-attribution', attribution));
  }

  function link(text, href, className) {
    const node = el('a', className, text);
    node.href = href;
    return node;
  }

  const padded = value => String(value).padStart(2, '0');
  const volumeLabel = volume => `Volume ${padded(volume.number)}`;
  const panelsOf = page => Array.isArray(page.panels) ? page.panels : [];
  const pagesOf = volume => Array.isArray(volume.pages) ? volume.pages : [];
  const mobile = () => window.matchMedia('(max-width: 720px)').matches;
  const safeUrl = value => {
    if (!value || typeof value !== 'string') return null;
    try {
      const url = new URL(value, location.href);
      return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
    } catch (_) { return null; }
  };

  function editionUrl(value) {
    if (!value) return null;
    const url = new URL(value, location.href);
    const revision = state.book?.revision;
    if (revision !== undefined && revision !== null && revision !== '') url.searchParams.set('edition', String(revision));
    return url.href;
  }

  function say(message) {
    $('#announcement').textContent = '';
    requestAnimationFrame(() => { $('#announcement').textContent = message; });
  }

  function updateStorageNote() {
    $('#storage-note').textContent = state.storageAvailable
      ? 'Your place is saved in this browser, on this site only.'
      : 'Browser storage is unavailable. You can keep your place with a reading link.';
  }

  function readSavedPlace() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && Number.isFinite(saved.volume) && typeof saved.location === 'string') state.saved = saved;
    } catch (_) { state.storageAvailable = false; }
    updateStorageNote();
  }

  function savePlace(current) {
    const record = { volume: current.volume.number, location: current.panel?.id || current.page.id };
    state.saved = record;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(record)); }
    catch (_) { state.storageAvailable = false; updateStorageNote(); }
  }

  function readHref(volume, locationId) {
    return `#read/v${padded(volume.number)}/${encodeURIComponent(locationId)}`;
  }

  function startHref(volume) {
    const page = pagesOf(volume)[0];
    if (!page) return `#volume/v${padded(volume.number)}`;
    return readHref(volume, mobile() ? (panelsOf(page)[0]?.id || page.id) : page.id);
  }

  function firstReadableVolume() {
    return state.book.volumes.find(volume => pagesOf(volume).length);
  }

  function savedHref() {
    if (!state.saved) return null;
    const volume = state.book.volumes.find(item => item.number === state.saved.volume);
    return volume && findPlace(volume, state.saved.location) ? readHref(volume, state.saved.location) : null;
  }

  function groupsOf(page) {
    const groups = [];
    let group = [];
    const panels = panelsOf(page);
    panels.forEach((panel, index) => {
      group.push(panel);
      if (!panel.keepWithNext || index === panels.length - 1) {
        groups.push(group);
        group = [];
      }
    });
    return groups;
  }

  function findPlace(volume, id) {
    const page = pagesOf(volume).find(item => item.id === id);
    if (page) return { volume, page, panel: null, group: null };
    const indexed = volume.panelIndex?.[id];
    const containingPage = indexed
      ? pagesOf(volume).find(item => item.id === indexed.pageId)
      : pagesOf(volume).find(item => panelsOf(item).some(panel => panel.id === id));
    const panel = containingPage && panelsOf(containingPage).find(item => item.id === id);
    if (!panel) return null;
    return { volume, page: containingPage, panel, group: groupsOf(containingPage).find(group => group.includes(panel)) };
  }

  function parseRoute() {
    const hash = location.hash.slice(1).replace(/^\//, '');
    const [path, query = ''] = hash.split('?');
    const segments = path.split('/').filter(Boolean);
    const view = segments[0] || 'home';
    if (view === 'home' || view === 'volumes') return { view: 'home' };
    const number = Number((segments[1] || '').replace(/^v/, ''));
    const volume = state.book.volumes.find(item => item.number === number);
    if (!volume) return { view: 'missing' };
    if (view === 'volume') return { view, volume };
    if (view !== 'read') return { view: 'missing' };
    let id;
    try { id = decodeURIComponent(segments.slice(2).join('/')); }
    catch (_) { return { view: 'missing' }; }
    const current = id ? findPlace(volume, id) : findPlace(volume, pagesOf(volume)[0]?.id);
    if (!current) return { view: 'missing', volume };
    const parameters = new URLSearchParams(query);
    return { view, ...current, source: parameters.get('source'), sourceOriginPanelId: parameters.get('from') };
  }

  function navigate(href, { replace = false } = {}) {
    if (location.hash === href) return;
    if (replace) { history.replaceState(null, '', href); route(); }
    else location.hash = href;
  }

  function setView(view) {
    document.body.dataset.view = view;
    main.replaceChildren();
    main.setAttribute('aria-busy', 'false');
    state.current = null;
  }

  function editionNotice() {
    if (state.book.releaseReady === true) return null;
    const notice = el('p', 'edition-notice');
    notice.append(el('span', 'notice-mark', 'Reading edition'), document.createTextNode(' This collection is still under review. Text and artwork may change.'));
    return notice;
  }

  function addDownloads(parent, volume, compact = false) {
    const entries = [
      ['screen', 'Reading PDF'], ['print', 'Print PDF'], ['editable', 'Editable layout ZIP'],
    ].filter(([key]) => volume.downloads?.[key]);
    if (!entries.length) return;
    const downloads = el('div', compact ? 'downloads downloads-compact' : 'downloads');
    if (!compact) downloads.append(el('span', 'eyebrow', 'TAKE THE BOOK WITH YOU'));
    const links = el('div', 'download-links');
    for (const [key, label] of entries) {
      const url = safeUrl(volume.downloads[key]);
      if (!url) continue;
      const item = link(label, url);
      item.setAttribute('download', '');
      links.append(item);
    }
    downloads.append(links);
    parent.append(downloads);
  }

  function renderHome() {
    setView('home');
    document.title = `${state.book.seriesTitle || 'What Holds Us'} · A family story through Shaar Hayichud`;
    const hero = el('section', 'hero');
    const copy = el('div', 'hero-copy');
    copy.append(el('p', 'eyebrow', 'A GRAPHIC NOVEL IN NINE VOLUMES'));
    const heading = el('h1', 'hero-title');
    heading.append(document.createTextNode('What '), el('br'), document.createTextNode('Holds Us'));
    copy.append(heading, el('p', 'hero-subtitle', state.book.subtitle || 'A family story through Shaar Hayichud'));
    copy.append(el('p', 'hero-description', 'A Brooklyn family has twelve weeks to decide the future of its bookbindery. A damaged building, an unfinished film, and a shared study table change what they are willing to hear.'));
    const actions = el('div', 'hero-actions');
    const first = firstReadableVolume();
    const resume = savedHref();
    if (resume) actions.append(link('Continue reading', resume, 'button primary'));
    else if (first) actions.append(link('Begin the story', startHref(first), 'button primary'));
    actions.append(link(resume ? 'From the beginning' : 'Explore the volumes', resume && first ? startHref(first) : '#volumes', 'text-link'));
    copy.append(actions);
    const notice = editionNotice();
    if (notice) copy.append(notice);
    const artwork = el('div', 'hero-art');
    const openingPage = first && pagesOf(first)[0];
    if (openingPage?.svg) {
      const frame = el('div', 'hero-page');
      frame.setAttribute('aria-label', 'The opening page of What Holds Us. Open the reader for its full text.');
      frame.setAttribute('role', 'img');
      pageSvg(openingPage.svg).then(svg => {
        if (!frame.isConnected) return;
        preparePreview(svg);
        frame.append(svg);
      }).catch(() => { frame.classList.add('preview-unavailable'); frame.append(el('p', '', 'The story begins at Levin Bindery.')); });
      artwork.append(el('div', 'paper-behind'), frame, el('p', 'art-caption', 'Levin Bindery · Brooklyn · Early autumn'));
    }
    hero.append(copy, artwork);
    const intro = el('section', 'collection-intro');
    intro.append(el('p', 'eyebrow', 'A FAMILY, A WORKSHOP, A SHARED QUESTION'), el('p', '', 'An original contemporary story in conversation with Shaar Hayichud, the Mitteler Rebbe’s exploration of Divine unity. Follow the family through the story, then open the complete Hebrew and English discussions wherever a source enters the page.'));
    const collection = el('section', 'collection');
    collection.id = 'volumes';
    collection.append(el('div', 'section-heading'));
    $('.section-heading', collection).append(el('h2', '', 'The volumes'), el('p', '', 'Read in order. Return at your own pace.'));
    const grid = el('div', 'volume-grid');
    for (const volume of state.book.volumes) grid.append(volumeCard(volume));
    collection.append(grid);
    const readingNote = el('section', 'reading-note');
    readingNote.append(el('h2', '', 'Two ways into every page'), el('p', '', 'Take in the whole composed page, or move through its panels at a comfortable size. Comparisons stay together. A selectable transcript carries the dialogue, narration, and what the images show. Sources open beside the story’s place, and return you there when you close them.'));
    main.append(hero, intro, collection, readingNote);
    if (location.hash === '#volumes') requestAnimationFrame(() => collection.scrollIntoView());
  }

  function volumeCard(volume) {
    const card = el('article', `volume-card volume-tone-${(volume.number - 1) % 3}`);
    const href = `#volume/v${padded(volume.number)}`;
    const cover = link('', href, 'volume-cover');
    cover.setAttribute('tabindex', '-1');
    cover.setAttribute('aria-hidden', 'true');
    const page = pagesOf(volume)[0];
    const coverPath=volume.cover || page?.svg;
    if (coverPath) {
      pageSvg(coverPath).then(svg => {
        if (!cover.isConnected) return;
        preparePreview(svg);
        cover.prepend(svg);
      }).catch(() => { /* A numbered volume cover still links to its contents. */ });
    }
    if (!volume.cover) cover.append(el('span', 'cover-number', padded(volume.number)));
    const info = el('div', 'volume-card-copy');
    info.append(el('p', 'eyebrow', volumeLabel(volume)), el('h3'));
    $('h3', info).append(link(volume.title, href));
    const chapterTitles = (volume.chapters || []).map(item => item.sectionNumber).filter(item => Number.isFinite(item) && item > 0);
    if (chapterTitles.length) info.append(el('p', 'volume-range', `Shaar Hayichud · Sections ${Math.min(...chapterTitles)}–${Math.max(...chapterTitles)}`));
    info.append(link(pagesOf(volume).length ? 'Open volume' : 'View volume', href, 'text-link'));
    card.append(cover, info);
    return card;
  }

  function chapterList(volume, closeOnChoose = false) {
    const list = el('ol', 'chapter-list');
    for (const chapter of volume.chapters || []) {
      const page = pagesOf(volume).find(item => item.number === chapter.page || item.id === chapter.page);
      const target = chapter.firstPanelId || page?.id;
      const item = el('li');
      if (target) {
        const chapterLink = link('', readHref(volume, target));
        const number = chapter.sectionNumber === 0 ? 'Opening' : Number.isFinite(chapter.sectionNumber) ? `Section ${chapter.sectionNumber}` : 'Story';
        chapterLink.append(el('span', 'chapter-section', number), el('span', 'chapter-name', chapter.title), el('span', 'chapter-page', page ? `p. ${page.number}` : ''));
        if (closeOnChoose) chapterLink.addEventListener('click', () => chaptersDialog.close());
        item.append(chapterLink);
      } else item.append(el('span', 'chapter-name', chapter.title));
      list.append(item);
    }
    return list;
  }

  function renderVolume(volume) {
    setView('volume');
    document.title = `${volume.title} · What Holds Us`;
    const section = el('section', 'volume-detail');
    section.append(link('The collection', '#home', 'back-link'));
    const heading = el('div', 'volume-heading');
    heading.append(el('p', 'eyebrow', volumeLabel(volume)), el('h1', '', volume.title));
    const notice = editionNotice();
    if (notice) heading.append(notice);
    if (pagesOf(volume).length) heading.append(link('Read this volume', startHref(volume), 'button primary'));
    else heading.append(el('p', '', 'This volume is not yet available in this reading edition.'));
    addDownloads(heading, volume);
    section.append(heading);
    if(volume.cover){
      const illustration=el('div','volume-overview-cover');
      pageSvg(volume.cover).then(svg=>{if(illustration.isConnected){preparePreview(svg);illustration.append(svg);}}).catch(()=>{});
      section.append(illustration);
    }
    const contents = el('section', 'volume-contents');
    contents.append(el('h2', '', 'In this volume'), chapterList(volume));
    section.append(contents);
    if (volume.commentary?.units?.length) {
      const commentary = el('section', 'volume-commentary');
      commentary.append(el('h2', '', 'Read with Walters’s commentary'), el('p', '', 'The complete chapter presentations, their notes, and the original Hebrew sources are available beside the story.'));
      const list = el('ul', 'commentary-contents');
      for (const unit of volume.commentary.units) {
        const panel = pagesOf(volume).flatMap(panelsOf).find(item => (item.commentaryBindings || []).some(binding => binding.unitId === unit.id));
        if (!panel) continue;
        const item = el('li');
        item.append(link(unit.chapterNumber === 0 ? 'Introduction and prelude' : `Chapter ${unit.chapterNumber}`, `${readHref(volume, panel.id)}?source=${encodeURIComponent('commentary-' + unit.id)}&from=${encodeURIComponent(panel.id)}`));
        list.append(item);
      }
      commentary.append(list); section.append(commentary);
    }
    main.append(section);
  }

  function boundsOf(group, page) {
    const rects = group.map(panel => panel.rect).filter(rect => Array.isArray(rect) && rect.length === 4 && rect.every(Number.isFinite));
    if (!rects.length) return [0, 0, WIDTH, HEIGHT];
    const minX = Math.max(0, Math.min(...rects.map(rect => rect[0])) - 12);
    const minY = Math.max(0, Math.min(...rects.map(rect => rect[1])) - 12);
    const maxX = Math.min(page?.viewBox?.[2] || WIDTH, Math.max(...rects.map(rect => rect[0] + rect[2])) + 12);
    const maxY = Math.min(page?.viewBox?.[3] || HEIGHT, Math.max(...rects.map(rect => rect[1] + rect[3])) + 12);
    return [minX, minY, maxX - minX, maxY - minY];
  }

  function groupLabel(page, group) {
    const panels = panelsOf(page);
    const first = panels.indexOf(group[0]) + 1;
    const last = panels.indexOf(group[group.length - 1]) + 1;
    return first === last ? `Panel ${first}` : `Panels ${first}–${last}`;
  }

  function readingSequence(volume, focused) {
    return pagesOf(volume).flatMap(page => focused
      ? groupsOf(page).map(group => ({ page, id: group[0].id, group }))
      : [{ page, id: page.id, group: null }]);
  }

  function currentSequenceIndex(current, sequence) {
    return sequence.findIndex(item => item.page.id === current.page.id && (!current.panel || item.group?.includes(current.panel)));
  }

  function adjacent(current, direction) {
    const sequence = readingSequence(current.volume, !!current.panel);
    const index = currentSequenceIndex(current, sequence);
    const next = sequence[index + direction];
    if (next) return readHref(current.volume, next.id);
    const volumes = state.book.volumes.filter(volume => pagesOf(volume).length);
    const volumeIndex = volumes.indexOf(current.volume);
    const neighbor = volumes[volumeIndex + direction];
    if (!neighbor) return null;
    if (direction === 1) return startHref(neighbor);
    const previousSequence = readingSequence(neighbor, !!current.panel);
    return readHref(neighbor, previousSequence[previousSequence.length - 1].id);
  }

  function move(direction) {
    if (!state.current || sourceDialog.open || chaptersDialog.open) return;
    const href = adjacent(state.current, direction);
    if (href) navigate(href);
  }

  function showChapters() {
    if (!state.current) return;
    state.chapterReturn = document.activeElement;
    const volume = state.current.volume;
    $('#chapters-title').textContent = `${volumeLabel(volume)} · ${volume.title}`;
    $('#chapters-content').replaceChildren(chapterList(volume, true));
    addDownloads($('#chapters-content'), volume);
    chaptersDialog.showModal();
    $('#close-chapters').focus({ preventScroll: true });
  }

  function renderReader(current) {
    const previous = state.current;
    const preserveTranscript = previous && state.transcriptOpen;
    setView('read');
    state.current = current;
    const { volume, page, panel, group } = current;
    document.title = `${volume.title} · Page ${page.number} · What Holds Us`;
    savePlace(current);

    const reader = el('section', 'reader');
    const bar = el('div', 'reader-heading');
    const title = el('div');
    title.append(link(volumeLabel(volume), `#volume/v${padded(volume.number)}`, 'reader-volume-label'), el('h1', '', volume.title));
    const tools = el('div', 'reader-tools');
    tools.append(button('Contents', 'quiet-button', showChapters), button('Copy reading link', 'quiet-button', copyReadingLink));
    bar.append(title, tools);
    reader.append(bar);

    const controls = el('div', 'reading-controls');
    const modes = el('div', 'view-switch', null);
    modes.setAttribute('role', 'group');
    modes.setAttribute('aria-label', 'Reading view');
    const whole = button('Whole page', panel ? 'mode-button' : 'mode-button selected', () => navigate(readHref(volume, page.id)));
    whole.setAttribute('aria-pressed', String(!panel));
    const focus = button('Panel view', panel ? 'mode-button selected' : 'mode-button', () => navigate(readHref(volume, panelsOf(page)[0]?.id || page.id)));
    focus.setAttribute('aria-pressed', String(!!panel));
    if (!panelsOf(page).length) focus.disabled = true;
    modes.append(whole, focus);
    const indicator = el('p', 'page-indicator', `Page ${page.number} of ${pagesOf(volume).length}${panel ? ` · ${groupLabel(page, group).toLowerCase()}` : ''}`);
    controls.append(modes, indicator);
    reader.append(controls);

    const share = el('div', 'share-field');
    share.hidden = true;
    share.id = 'share-field';
    const shareLabel = el('label', '', 'Link to this reading place');
    shareLabel.htmlFor = 'reading-link';
    const shareInput = el('input');
    shareInput.type = 'text'; shareInput.id = 'reading-link'; shareInput.readOnly = true;
    share.append(shareLabel, shareInput, button('Close', 'quiet-button', () => { share.hidden = true; }));
    reader.append(share);

    const layout = el('div', `reader-layout ${panel ? 'is-focused' : 'is-whole'}`);
    const visualColumn = el('div', 'visual-column');
    const sizeTools=el('nav','artwork-tools');
    sizeTools.setAttribute('aria-label','Artwork size');
    const fitArt=button(page.studyPlate?'Fit plate':panel?'Fit panel':'Fit page','quiet-button',()=>setArtworkZoom(false));
    const enlargeArt=button('Read larger','quiet-button',()=>setArtworkZoom(true));
    for (const [control,size] of [[fitArt,'fit'],[enlargeArt,'larger']]) {
      control.dataset.artSize=size;control.setAttribute('aria-controls','artboard');
      control.setAttribute('aria-pressed',String(size==='fit'));control.disabled=true;sizeTools.append(control);
    }
    sizeTools.append(button('Read text','quiet-button',()=>openTranscript()));
    visualColumn.append(sizeTools);
    const figure = el('figure', 'page-figure');
    const artboard = el('div', 'artboard loading');
    artboard.id = 'artboard';
    artboard.setAttribute('aria-busy', 'true');
    artboard.setAttribute('aria-label', panel ? `${groupLabel(page, group)}, page ${page.number}` : `Page ${page.number}`);
    artboard.append(el('p', 'art-loading', 'Opening the page…'));
    figure.append(artboard);
    const caption = el('figcaption', 'page-caption', panel && group.length > 1 ? 'These panels form one comparison and stay together.' : panel ? 'The whole page is always one tap away.' : 'English story reads from left to right, then down. Choose a panel below to read closer.');
    figure.append(caption);
    visualColumn.append(figure);
    if (page.studyPlate) {
      const tools=el('nav','plate-tools'); tools.setAttribute('aria-label','Study plate view');
      tools.append(button('Return to the discussion','quiet-button',()=>returnFromPlate(current)));
      visualColumn.append(tools);
      caption.textContent='The complete diagram stays here. Enlarge it to read closely, then return to the discussion.';
    }
    caption.dataset.fitText=caption.textContent;

    const groupNav = el('nav', 'panel-navigation');
    groupNav.setAttribute('aria-label', 'Panels on this page');
    groupsOf(page).forEach(item => {
      const a = link(groupLabel(page, item), readHref(volume, item[0].id), panel && item.includes(panel) ? 'panel-chip active' : 'panel-chip');
      if (panel && item.includes(panel)) a.setAttribute('aria-current', 'location');
      groupNav.append(a);
    });
    visualColumn.append(groupNav);
    const pager = el('nav', 'page-navigation');
    pager.setAttribute('aria-label', 'Story navigation');
    for (const [direction, label] of [[-1, 'Previous'], [1, 'Next']]) {
      const href = adjacent(current, direction);
      if (href) pager.append(link(label, href, 'button secondary'));
      else pager.append(button(label, 'button secondary', null));
      if (!href) pager.lastElementChild.disabled = true;
    }
    visualColumn.append(pager);
    const shortcuts = el('p', 'keyboard-hint', '← → to turn · F for page / panel · T for text · Esc for whole page');
    visualColumn.append(shortcuts);
    layout.append(visualColumn);

    const companion = el('aside', 'reading-companion');
    companion.setAttribute('aria-label', 'Reading text and sources');
    const text = el('details', 'transcript');
    text.id = 'transcript';
    text.open = !!preserveTranscript;
    const summary = el('summary');
    summary.append(el('span', '', 'Read the text'), el('span', 'summary-note', 'Dialogue, narration & image descriptions'));
    text.append(summary);
    const transcriptContent = el('div', 'transcript-content');
    for (const item of panel ? group : panelsOf(page)) transcriptContent.append(renderPanelTranscript(item, page));
    text.append(transcriptContent);
    text.addEventListener('toggle', () => { state.transcriptOpen = text.open; });
    companion.append(text);
    const commentaryBindings = (panel ? group : panelsOf(page)).flatMap(item => item.commentaryBindings || []);
    const commentaryUnits = [...new Set(commentaryBindings.map(binding => binding.unitId))];
    if (commentaryUnits.length) {
      const commentary = el('section', 'page-commentary');
      commentary.append(el('h2', '', 'Walters’s commentary'), el('p', '', 'Read the passages beside this scene, or continue through the complete chapter. Hebrew sources stay within reach.'));
      for (const unitId of commentaryUnits) {
        const unit = volume.commentary?.units?.find(item => item.id === unitId);
        const origin = commentaryBindings.find(binding => binding.unitId === unitId)?.panelId;
        const action = button(unit?.chapterNumber === 0 ? 'Introduction and prelude' : `Commentary on Chapter ${unit?.chapterNumber || ''}`, 'source-button commentary-button', () => openSource('commentary-' + unitId, ['commentary-' + unitId], origin));
        action.dataset.commentaryUnitId = unitId;
        action.append(el('span', 'source-choice-attribution', volume.commentary?.authorName || 'Benyomin Walters · English rendering and explanation'));
        commentary.append(action);
      }
      companion.append(commentary);
    }
    const sourceIds = [...new Set((panel ? group : panelsOf(page)).flatMap(item => item.discussionIds || []))];
    const sources = el('section', 'page-sources');
    sources.append(el('h2', '', 'Alongside the story'));
    if (sourceIds.length) {
      sources.append(el('p', '', 'Open the complete Hebrew and English discussion. Close it to return to this exact place.'));
      sourceIds.forEach((id, index) => {
        const sourceButton = button(`Source discussion ${sourceIds.length > 1 ? index + 1 : ''}`.replace('  ', ' '), 'source-button', () => openSource(id));
        sourceButton.dataset.sourceId = id;
        sources.append(sourceButton);
        loadSource(id).then(source => {
          if (sourceButton.isConnected) labelSourceChoice(sourceButton, source, true);
        }).catch(() => { /* The dialog supplies a retriable failure with the reading place intact. */ });
      });
    } else sources.append(el('p', '', 'This part of the family story has no linked source discussion.'));
    companion.append(sources);
    if (state.book.releaseReady !== true) companion.append(el('p', 'reader-edition-note', 'Reading edition · Text and artwork under review.'));
    layout.append(companion);
    reader.append(layout);
    const isLast = pagesOf(volume).indexOf(page) === pagesOf(volume).length - 1;
    if (isLast) {
      const end = el('div', 'volume-end');
      end.append(el('p', 'eyebrow', `${volumeLabel(volume)} · ${panel ? 'LAST PAGE' : 'END OF VOLUME'}`));
      addDownloads(end, volume, true);
      reader.append(end);
    }
    main.append(reader);
    loadPageArt(current, artboard);
    installTouch(artboard);
    const panelName = panel ? `, ${groupLabel(page, group).toLowerCase()}` : '';
    say(`${volume.title}. Page ${page.number}${panelName}.`);
  }

  function renderPanelTranscript(panel, page) {
    const section = el('section', `panel-transcript register-${panel.register || 'story'}`);
    section.append(el('h3', '', `${groupLabel(page, [panel])}${panel.register === 'diagram' ? ' · Diagram' : panel.register === 'study' ? ' · Study' : ''}`));
    if (panel.sceneTitle) section.append(el('p', 'scene-title', panel.sceneTitle));
    const names = { noa: 'Noa', maya: 'Maya', eli: 'Eli', yosef: 'Yosef', rivka: 'Rivka' };
    for (const entry of panel.text || []) {
      const paragraph = el('p', `transcript-line ${entry.kind || 'caption'}`);
      if (entry.speaker) paragraph.append(el('strong', 'speaker', `${names[entry.speaker] || entry.speaker}: `));
      else if (entry.kind === 'quote') paragraph.append(el('span', 'text-kind', 'Quotation · '));
      else if (entry.kind === 'caption') paragraph.append(el('span', 'sr-only', 'Narration: '));
      const words = el('span', '', entry.text || '');
      words.dir = 'auto';
      paragraph.append(words);
      section.append(paragraph);
    }
    if (panel.art) {
      const description = el('div', 'image-description');
      description.append(el('h4', '', 'In the image'), el('p', '', panel.visualDescription || panel.art));
      section.append(description);
    }
    if (panel.analogyLimits) {
      const limits = Array.isArray(panel.analogyLimits) ? panel.analogyLimits.join(' ') : panel.analogyLimits;
      section.append(el('p', 'analogy-limit', limits));
    }
    return section;
  }

  async function pageSvg(path) {
    const url = editionUrl(safeUrl(path));
    if (!url) throw new Error('The page artwork has no usable address.');
    if (!state.svgCache.has(url)) {
      const promise = fetch(url).then(response => {
        if (!response.ok) throw new Error('The page artwork could not be loaded.');
        return response.text();
      });
      state.svgCache.set(url, promise);
      promise.catch(() => state.svgCache.delete(url));
      if (state.svgCache.size > 12) state.svgCache.delete(state.svgCache.keys().next().value);
    }
    const xml = await state.svgCache.get(url);
    const parsed = new DOMParser().parseFromString(xml, 'image/svg+xml');
    if (parsed.querySelector('parsererror') || parsed.documentElement.localName !== 'svg') throw new Error('The page artwork is not a readable SVG.');
    const svg = document.importNode(parsed.documentElement, true);
    for (const node of svg.querySelectorAll('script, foreignObject, iframe, object, embed, audio, video')) node.remove();
    for (const node of [svg, ...svg.querySelectorAll('*')]) {
      for (const attr of [...node.attributes]) {
        if (/^on/i.test(attr.name)) node.removeAttribute(attr.name);
        if (/^(?:xlink:)?href$/i.test(attr.name) && !attr.value.startsWith('#')) {
          try {
            const resolved = new URL(attr.value, url);
            if (['http:', 'https:'].includes(resolved.protocol)) node.setAttribute(attr.name, node.localName === 'image' ? editionUrl(resolved.href) : resolved.href);
            else if (node.localName === 'image' && /^data:image\/(?:png|jpe?g|webp);base64,/i.test(attr.value)) node.setAttribute(attr.name, resolved.href);
            else node.removeAttribute(attr.name);
          } catch (_) { node.removeAttribute(attr.name); }
        }
      }
    }
    for (const style of svg.querySelectorAll('style')) {
      style.textContent = style.textContent.replace(/@import\s+(?:url\([^)]*\)|["'][^"']*["'])[^;]*;/gi, '').replace(/url\(\s*(["']?)([^)"']+)\1\s*\)/gi, (match, quote, value) => {
        if (value.startsWith('#') || value.startsWith('data:')) return match;
        try { return `url("${new URL(value, url).href}")`; } catch (_) { return 'none'; }
      });
    }
    // Several previews can share a page. Keep their SVG identifiers and styles local.
    const scope = `gn-page-${++state.svgInstance}`;
    const ids = new Map();
    for (const node of [svg, ...svg.querySelectorAll('[id]')]) {
      if (!node.id) continue;
      const id = `${scope}-${node.id}`;
      ids.set(node.id, id); node.id = id;
    }
    svg.id = scope;
    const localReferences = value => value.replace(/url\(\s*(["']?)#([^\s)"']+)\1\s*\)/g, (match, quote, id) => ids.has(id) ? `url(#${ids.get(id)})` : match);
    for (const node of [svg, ...svg.querySelectorAll('*')]) {
      for (const attr of [...node.attributes]) {
        if (/^(?:xlink:)?href$/i.test(attr.name) && attr.value.startsWith('#') && ids.has(attr.value.slice(1))) node.setAttribute(attr.name, `#${ids.get(attr.value.slice(1))}`);
        else if (attr.value.includes('url(')) node.setAttribute(attr.name, localReferences(attr.value));
      }
    }
    for (const style of svg.querySelectorAll('style')) {
      style.textContent = localReferences(style.textContent).replace(/(^|})([^{}]+)\{/g, (match, boundary, selectors) => {
        if (selectors.trim().startsWith('@')) return match;
        const scoped = selectors.split(',').map(selector => {
          let result = selector.trim();
          for (const [id, replacement] of ids) result = result.replace(new RegExp(`#${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'g'), `#${replacement}`);
          return `#${scope} ${result}`;
        }).join(',');
        return `${boundary}${scoped}{`;
      });
    }
    svg.removeAttribute('width'); svg.removeAttribute('height');
    svg.setAttribute('focusable', 'false');
    return svg;
  }

  function preparePreview(svg) {
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('viewBox', `0 0 ${WIDTH} ${HEIGHT}`);
    svg.querySelectorAll('a').forEach(anchor => { anchor.removeAttribute('href'); anchor.removeAttribute('tabindex'); anchor.style.pointerEvents = 'none'; });
  }

  async function loadPageArt(current, artboard) {
    const request = ++state.pageRequest;
    if (!current.page.svg) {
      artboard.classList.remove('loading');
      artboard.classList.add('art-unavailable', 'art-preparing');
      artboard.setAttribute('aria-busy', 'false');
      const message = el('div', 'art-error');
      message.append(el('h2', '', 'This page’s artwork is in preparation.'), el('p', '', 'The dialogue, narration, and planned image descriptions are available below.'), button('Read the text', 'button primary', openTranscript));
      artboard.replaceChildren(message);
      openTranscript(false);
      return;
    }
    try {
      const svg = await pageSvg(current.page.svg);
      if (request !== state.pageRequest || !artboard.isConnected) return;
      const bounds = current.panel ? boundsOf(current.group,current.page) : current.page.viewBox || [0, 0, WIDTH, HEIGHT];
      svg.setAttribute('viewBox', bounds.join(' '));
      svg.setAttribute('preserveAspectRatio', 'xMidYMin meet');
      svg.setAttribute('role', 'group');
      svg.setAttribute('aria-label', 'Page artwork and selectable story lettering. A complete transcript follows the page.');
      svg.querySelectorAll('image').forEach(image => image.setAttribute('aria-hidden', 'true'));
      if (current.panel) svg.querySelectorAll('[data-panel-id]').forEach(node => {
        if (!current.group.some(panel => panel.id === node.getAttribute('data-panel-id'))) node.setAttribute('aria-hidden', 'true');
      });
      artboard.style.aspectRatio = `${bounds[2]} / ${bounds[3]}`;
      artboard.replaceChildren(svg);
      artboard.classList.toggle('study-plate-board',!!current.page.studyPlate);
      artboard.classList.remove('loading');
      artboard.setAttribute('aria-busy', 'false');
      document.querySelectorAll('[data-art-size]').forEach(control=>{control.disabled=false;});
      svg.querySelectorAll('image').forEach(image => image.addEventListener('error', () => artErrorNote(artboard), { once: true }));
      for (const anchor of svg.querySelectorAll('[data-source-panel]')) {
        const sourcePanel = panelsOf(current.page).find(item => item.id === anchor.getAttribute('data-source-panel'));
        if (!sourcePanel?.discussionIds?.length) continue;
        if (current.panel && !current.group.includes(sourcePanel)) { anchor.removeAttribute('href'); anchor.setAttribute('tabindex', '-1'); continue; }
        anchor.setAttribute('role', 'button'); anchor.setAttribute('tabindex', '0');
        anchor.setAttribute('aria-label', `Open sources for ${groupLabel(current.page, [sourcePanel]).toLowerCase()}`);
        const open = event => { event.preventDefault(); openSource(sourcePanel.discussionIds[0], sourcePanel.discussionIds, sourcePanel.id); };
        anchor.addEventListener('click', open);
        anchor.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') open(event); });
      }
      for (const anchor of svg.querySelectorAll('[data-study-plate]')) {
        anchor.setAttribute('tabindex','0');
        const open=event=>{event.preventDefault();state.plateReturn={hash:location.hash,x:scrollX,y:scrollY,plateId:anchor.dataset.studyPlate,
          artZoomed:artboard.classList.contains('art-enlarged'),artX:artboard.scrollLeft,artY:artboard.scrollTop};navigate(readHref(current.volume,anchor.dataset.studyPlate));};
        anchor.addEventListener('click',open);anchor.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' ')open(event);});
      }
      for (const anchor of svg.querySelectorAll('[data-return-panel]')) anchor.addEventListener('click',event=>{event.preventDefault();returnFromPlate(current);});
      if (state.plateReturn?.restoring && state.plateReturn.hash===location.hash) {
        const saved=state.plateReturn;
        requestAnimationFrame(()=>{if(saved.artZoomed){setArtworkZoom(true,false);artboard.scrollTo(saved.artX,saved.artY);}svg.querySelector(`[data-study-plate="${CSS.escape(saved.plateId)}"]`)?.focus({preventScroll:true});window.scrollTo({left:saved.x,top:saved.y,behavior:'instant'});});
        state.plateReturn=null;
      }
    } catch (_) {
      if (request !== state.pageRequest || !artboard.isConnected) return;
      artboard.classList.remove('loading');
      artboard.classList.add('art-unavailable');
      artboard.setAttribute('aria-busy', 'false');
      const message = el('div', 'art-error');
      message.append(el('h2', '', 'The artwork could not be opened.'), el('p', '', 'The full dialogue, narration, and description of the image are available below.'));
      message.append(button('Read the text', 'button primary', openTranscript), button('Try the artwork again', 'quiet-button', () => { artboard.classList.remove('art-unavailable'); artboard.classList.add('loading'); loadPageArt(current, artboard); }));
      artboard.replaceChildren(message);
      openTranscript(false);
    }
  }

  function setArtworkZoom(enlarged,focus=true) {
    const board=$('#artboard');const svg=board?.querySelector('svg');if(!board||!svg)return;
    const bounds=svg.viewBox.baseVal;
    board.classList.toggle('art-enlarged',enlarged);
    board.classList.toggle('plate-enlarged',enlarged&&!!state.current?.page.studyPlate);
    state.touch=null;
    if(enlarged){
      const width=state.current?.page.studyPlate?Math.max(1100,board.clientWidth):Math.max(bounds.width,board.clientWidth*1.7);
      svg.style.width=`${width}px`;svg.style.height=`${width*bounds.height/bounds.width}px`;
      board.style.height=`${Math.min(700,innerHeight*.7)}px`;board.tabIndex=0;
      if(focus)board.focus({preventScroll:true});
    } else {
      svg.style.width='100%';svg.style.height='100%';board.style.height='';board.scrollTo(0,0);board.removeAttribute('tabindex');
    }
    document.querySelectorAll('[data-art-size]').forEach(control=>control.setAttribute('aria-pressed',String((control.dataset.artSize==='larger')===enlarged)));
    const caption=board.closest('figure')?.querySelector('.page-caption');
    const fitLabel=document.querySelector('[data-art-size="fit"]')?.textContent||'Fit page';
    if(caption)caption.textContent=enlarged?`Scroll within the artwork to read closely. Choose ${fitLabel} for the full view.`:caption.dataset.fitText;
  }

  function returnFromPlate(current) {
    if(state.plateReturn){state.plateReturn.restoring=true;navigate(state.plateReturn.hash);}
    else if(current.page.parentPanelId)navigate(readHref(current.volume,current.page.parentPanelId));
  }

  function artErrorNote(artboard) {
    if ($('.art-error-note', artboard)) return;
    const note = el('div', 'art-error-note');
    note.append(document.createTextNode('Some artwork did not load. '), button('Read the image descriptions', 'inline-button', openTranscript));
    artboard.append(note);
  }

  function openTranscript(scroll = true) {
    const text = $('#transcript');
    if (!text) return;
    text.open = true;
    state.transcriptOpen = true;
    if (scroll !== false) text.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function installTouch(artboard) {
    artboard.addEventListener('touchstart', event => {
      if(state.current?.page.studyPlate||artboard.classList.contains('art-enlarged')){state.touch=null;return;}
      if (event.touches.length !== 1) { state.touch = null; return; }
      const touch = event.touches[0];
      state.touch = { x: touch.clientX, y: touch.clientY, time: Date.now() };
    }, { passive: true });
    artboard.addEventListener('touchend', event => {
      if (!state.touch || event.changedTouches.length !== 1) return;
      const start = state.touch; state.touch = null;
      if (window.getSelection()?.toString().trim()) return;
      const touch = event.changedTouches[0];
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (Math.abs(dx) > 75 && Math.abs(dx) > Math.abs(dy) * 1.8 && Date.now() - start.time < 800) {
        move(dx < 0 ? 1 : -1);
      }
    }, { passive: true });
    artboard.addEventListener('touchcancel', () => { state.touch = null; }, { passive: true });
  }

  async function copyReadingLink() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(location.href);
      say('Reading link copied. It returns to this place.');
    } catch (_) {
      const field = $('#share-field');
      if (!field) return;
      field.hidden = false;
      $('#reading-link').value = location.href;
      $('#reading-link').focus({ preventScroll: true });
      $('#reading-link').select();
      say('The reading link is selected. Copy it to keep this place.');
    }
  }

  async function loadSource(id) {
    if (typeof id !== 'string' || !id || id.includes('/') || id.includes('\\')) throw new Error('This source address is unavailable.');
    if (!state.sourceCache.has(id)) {
      const path = id.startsWith('commentary-') ? `./commentary/${encodeURIComponent(id.slice('commentary-'.length))}.json` : `./sources/${encodeURIComponent(id)}.json`;
      const promise = fetch(editionUrl(path)).then(response => {
        if (!response.ok) throw new Error('This discussion could not be opened.');
        return response.json();
      });
      state.sourceCache.set(id, promise);
      promise.catch(() => state.sourceCache.delete(id));
    }
    return state.sourceCache.get(id);
  }

  function sourceContextPanels(originPanelId = state.sourceOriginPanelId) {
    if (!state.current) return [];
    const origin = panelsOf(state.current.page).find(panel => panel.id === originPanelId);
    return origin ? [origin] : state.current.panel ? state.current.group : panelsOf(state.current.page);
  }

  function sourceHref(id, originPanelId = state.sourceOriginPanelId) {
    const base = readHref(state.current.volume, state.current.panel?.id || state.current.page.id);
    return `${base}?source=${encodeURIComponent(id)}${originPanelId ? `&from=${encodeURIComponent(originPanelId)}` : ''}`;
  }

  function openSource(id, choices = null, originPanelId = null) {
    if (!state.current) return;
    const artwork=$('#artboard');
    const artPan=artwork?{x:artwork.scrollLeft,y:artwork.scrollTop}:null;
    if(artPan)artwork.scrollTo({left:artPan.x,top:artPan.y,behavior:'instant'});
    state.sourceReturn = { focus: document.activeElement, x: window.scrollX, y: window.scrollY,
      artPan };
    state.sourceChoices = choices || [...new Set(sourceContextPanels(originPanelId).flatMap(panel => panel.discussionIds || []))];
    state.sourceHistory = true;
    navigate(sourceHref(id, originPanelId));
  }

  function closeSource() {
    if (!sourceDialog.open && !state.sourceId) return;
    if (state.sourceHistory) {
      state.sourceHistory = false;
      history.back();
    } else {
      const base = state.current ? readHref(state.current.volume, state.current.panel?.id || state.current.page.id) : '#home';
      navigate(base, { replace: true });
    }
  }

  function finishSourceClose(restore = true) {
    ++state.sourceRequest;
    state.sourceId = null;
    state.sourceChoices = [];
    state.sourceOriginPanelId = null;
    if (sourceDialog.open) sourceDialog.close();
    const saved = state.sourceReturn;
    state.sourceReturn = null;
    if (saved && restore) requestAnimationFrame(() => {
      if (saved.focus?.isConnected) saved.focus.focus({ preventScroll: true });
      if(saved.artPan)$('#artboard')?.scrollTo({left:saved.artPan.x,top:saved.artPan.y,behavior:'instant'});
      window.scrollTo({left:saved.x,top:saved.y,behavior:'instant'});
    });
  }

  function textSection(title, content) {
    if (!content || (Array.isArray(content) && !content.length)) return null;
    content = window.GNSourcePresentation.prose(content);
    const section = el('section', 'source-context-section');
    section.append(el('h3', '', title));
    if (Array.isArray(content)) {
      const list = el('ul');
      for (const item of content) list.append(el('li', '', typeof item === 'string' ? item : JSON.stringify(item)));
      section.append(list);
    } else section.append(el('p', '', String(content)));
    return section;
  }

  function manuscriptText(value) {
    return Array.from(String(value ?? '')).map(char => {
      const code = char.codePointAt(0);
      return (code >= 0xE000 && code <= 0xF8FF) || (code >= 0xF0000 && code <= 0xFFFFD) || (code >= 0x100000 && code <= 0x10FFFD)
        ? `[unresolved manuscript glyph U+${code.toString(16).toUpperCase().padStart(4, '0')}]` : char;
    }).join('');
  }

  function manuscriptRole(paragraph, source) {
    return ({ rendering: source.attribution?.renderingLabel || 'Walters’s rendering of the Mitteler Rebbe',
      translation: source.attribution?.renderingLabel || 'Walters’s rendering of the Mitteler Rebbe',
      commentary: 'Supplied commentary', quotation: 'Quotation in the supplied manuscript',
      mixed: 'Manuscript text · rendering and explanation', heading: 'Supplied heading',
      uncertain: 'Manuscript text · role not separately established' })[paragraph.contentRole] || 'Supplied manuscript text';
  }

  function appendManuscriptRuns(target, paragraph, noteMap, openNote, focusSpans = []) {
    const raw = String(paragraph.text || ''), chars = Array.from(raw);
    const supplied = Array.isArray(paragraph.runs) ? paragraph.runs : [];
    const runs = supplied.map(run => String(run.text || '')).join('') === raw ? supplied : [{ text: raw }];
    let cursor = 0;
    const ranges = runs.map(run => { const start = cursor; cursor += Array.from(String(run.text || '')).length; return { ...run, start, end: cursor }; });
    const references = (paragraph.noteRefs || []).filter(ref => typeof ref === 'object' && Number.isInteger(ref.charOffset) && ref.charOffset >= 0 && ref.charOffset <= chars.length);
    const fields = (paragraph.inlineItems || []).filter(item => item.kind === 'source-field-hyperlink' && safeUrl(item.href)).map(item => ({ ...item, start: item.beginChar ?? item.charOffset, end: item.endChar }));
    const marks = references.filter(ref => ref.customMarkFollows).map(ref => {
      const mark = ref.displayMark || noteMap.get(ref.id)?.displayMark || String(ref.displayNumber || '');
      return chars.slice(ref.charOffset, ref.charOffset + Array.from(mark).length).join('') === mark ? { start: ref.charOffset, end: ref.charOffset + Array.from(mark).length } : null;
    }).filter(Boolean);
    const breaks = [...new Set([0, chars.length, ...ranges.flatMap(run => [run.start, run.end]), ...references.map(ref => ref.charOffset), ...marks.map(mark => mark.end), ...fields.flatMap(field => [field.start, field.end]), ...focusSpans.flatMap(span => [span.startChar, span.endChar])].filter(value => Number.isInteger(value) && value >= 0 && value <= chars.length))].sort((a, b) => a - b);
    for (let index = 0; index < breaks.length; index++) {
      const start = breaks[index], end = breaks[index + 1];
      for (const ref of references.filter(ref => ref.charOffset === start)) {
        const note = noteMap.get(ref.id), mark = ref.displayMark || note?.displayMark || String(ref.displayNumber ?? note?.displayNumber ?? note?.sourceId ?? '†');
        const marker = button('', 'manuscript-note-marker', () => openNote(ref.id, marker));
        marker.setAttribute('aria-label', `Read supplied ${ref.kind === 'endnote' ? 'endnote' : 'footnote'} ${mark}`);
        marker.append(el('sup', '', mark)); marker.dataset.manuscriptNoteRef = ref.id; target.append(marker);
      }
      if (end === undefined || marks.some(mark => mark.start <= start && mark.end >= end)) continue;
      const run = ranges.find(item => item.start <= start && item.end >= end) || {};
      let part = document.createTextNode(manuscriptText(chars.slice(start, end).join('')));
      if (run.effectiveItalic ?? run.italic) { const wrapper = el('em'); wrapper.append(part); part = wrapper; }
      if (run.effectiveBold ?? run.bold) { const wrapper = el('strong'); wrapper.append(part); part = wrapper; }
      const field = fields.find(item => item.start <= start && item.end >= end);
      if (field) { const wrapper = link('', safeUrl(field.href)); wrapper.target = '_blank'; wrapper.rel = 'noopener noreferrer'; wrapper.append(part); part = wrapper; }
      if (focusSpans.some(span => span.startChar <= start && span.endChar >= end)) { const wrapper = el('mark', 'manuscript-focus'); wrapper.append(part); part = wrapper; }
      target.append(part);
    }
  }

  function appendCurrentSourceStatus(target, source) {
    const note = window.GNSourcePresentation.sourceStatusNote(source);
    if (!note) return null;
    const section = textSection(note.title, note.text);
    section.dataset.currentSourceStatus = note.id;
    for (const item of note.links || []) section.append(button(item.label, 'inline-button', () => navigate(sourceHref(item.id), { replace: true })));
    target.append(section);
    return note;
  }

  function historicalSourceValue(note, field, value) {
    const claims = (note?.historicalClaims || []).filter(item => item.field === field);
    if (!claims.length) return value;
    if (Array.isArray(value)) return value.map((item, index) => claims.some(claim => claim.index === index)
      ? `Historical research note (source availability updated above): ${item}` : item);
    return value;
  }

  function inlineSourceBody(source, id, returnToPassage) {
    const body = el('div', 'commentary-source-body');
    body.append(el('p', 'source-attribution', source.authorName || ''), el('p', 'source-works', source.workEnglish || source.title || ''));
    if (source.workHebrew) { const work = el('p', 'source-work-he', source.workHebrew); work.lang = 'he'; work.dir = 'rtl'; body.append(work); }
    if (source.locatorHebrew) { const hebrewLocator = el('p', 'source-locators', source.locatorHebrew); hebrewLocator.lang = 'he'; hebrewLocator.dir = 'rtl'; body.append(hebrewLocator); }
    const locator = window.GNSourcePresentation.locator(source); body.append(el('p', 'source-locators', locator.text));
    if (locator.note) body.append(el('p', 'bibliographic-correction', locator.note));
    const statusNote = appendCurrentSourceStatus(body, source);
    for (const [label, value] of [['Source status', source.status], ['Scope', source.scope], ['Witness', source.witnessLabel], ['Source attribution', source.publicationAttribution]]) { const section = textSection(label, value); if (section) body.append(section); }
    const passage = el('section', 'bilingual-passage'); passage.dataset.language = 'both';
    const nav = el('nav', 'source-passage-navigation source-language-navigation'); nav.setAttribute('aria-label', 'Read this supporting discussion');
    const controls = [];
    for (const [language, label] of [['english', 'English'], ['hebrew', 'Hebrew'], ['both', 'Both languages']]) {
      const action = button(label, 'inline-button', () => { passage.dataset.language = language; controls.forEach(([value, control]) => control.setAttribute('aria-pressed', String(value === language))); });
      action.setAttribute('aria-pressed', String(language === 'both')); controls.push([language, action]); nav.append(action);
    }
    body.append(nav);
    const labels = el('div', 'language-labels'); labels.append(el('span', '', 'HEBREW'), el('span', '', 'ENGLISH')); passage.append(labels);
    for (const paragraph of source.paragraphs || []) {
      const row = el('div', 'bilingual-row'); row.dataset.sourceParagraphId = paragraph.id || '';
      const hebrew = el('p', 'hebrew', paragraph.hebrew || ''); hebrew.lang = 'he'; hebrew.dir = 'rtl';
      const english = el('p', 'english', window.GNSourcePresentation.english(paragraph.english || '')); english.lang = 'en';
      row.append(hebrew, english); passage.append(row);
    }
    body.append(passage);
    for (const [label, value] of [['Editorial notes', historicalSourceValue(statusNote, 'editorialNotes', source.editorialNotes)], ['Limits and unresolved questions', source.limitations]]) { const section = textSection(label, value); if (section) body.append(section); }
    const footer = el('div', 'source-footer');
    if (safeUrl(source.url)) { const original = link('Open the cited edition ↗', safeUrl(source.url), 'text-link'); original.target = '_blank'; original.rel = 'noopener noreferrer'; footer.append(original); }
    footer.append(button('Back to the commentary passage', 'button secondary', returnToPassage)); body.append(footer);
    body.dataset.completeSupportingSource = id;
    return body;
  }

  async function showNativeCommentary(source, content, request) {
    // A reviewed bibliographic correction is bound to the complete source
    // record. Compact metadata must not bypass that check or display its old
    // locator; resolve only those guarded records before constructing labels.
    const sourceLocators = new Map(await Promise.all((source.sourceMetadata || []).map(async metadata => {
      let locator;
      try { locator = window.GNSourcePresentation.locator(metadata); }
      catch (_) { locator = window.GNSourcePresentation.locator(await loadSource(metadata.id)); }
      return [metadata.id, locator];
    })));
    if (request !== state.sourceRequest || !sourceDialog.open) return;
    $('.dialog-bar > .eyebrow', sourceDialog).textContent = 'COMMENTARY & SOURCES';
    const title = el('h2', '', source.title || 'Walters’s commentary'); title.id = 'source-title';
    const credit = el('p', 'source-attribution', `${source.authorName || 'Benyomin Walters'} · Author-supplied 2025 revision`);
    content.replaceChildren(title, credit, el('p', 'commentary-introduction', 'English as supplied, with its original Hebrew quotations, notes and draft wording. The verified Hebrew text and its English translation are identified separately below.'));
    if (source.locatorEnglish) content.append(el('p', 'source-locators', source.locatorEnglish));
    const relevant = (source.bindings || []).filter(binding => sourceContextPanels().some(panel => panel.id === binding.panelId));
    const selected = new Set(relevant.flatMap(binding => binding.manuscriptParagraphIds || []));
    const selectedComparisons = new Set(relevant.flatMap(binding => binding.comparisonIds || []));
    const selectedCitations = new Set(relevant.flatMap(binding => binding.citationIds || []));
    const selectedPrimary = new Set(relevant.flatMap(binding => binding.baseParagraphIds || []));
    const selectedNotes = new Set(relevant.flatMap(binding => binding.noteIds || []));
    const selectedSources = new Set(relevant.flatMap(binding => binding.sourceDiscussionIds || []));
    const paragraphs = [...(source.paragraphs || []), ...(source.contextParagraphs || [])];
    const paragraphMap = new Map(paragraphs.map(paragraph => [paragraph.id, paragraph]));
    for (const paragraph of paragraphs) if (selected.has(paragraph.id)) for (const ref of paragraph.noteRefs || []) selectedNotes.add(typeof ref === 'string' ? ref : ref.id);
    for (const citation of source.citations || []) if (selectedCitations.has(citation.id) || (citation.manuscriptParagraphIds || []).some(id => selected.has(id)) || (citation.noteIds || []).some(id => selectedNotes.has(id))) {
      selectedCitations.add(citation.id);
      for (const id of citation.noteIds || []) selectedNotes.add(id);
      for (const id of citation.sourceDiscussionIds || []) selectedSources.add(id);
    }
    for (const comparison of source.comparisons || []) if (selectedComparisons.has(comparison.id)) for (const id of comparison.sourceDiscussionIds || []) selectedSources.add(id);
    for (const anchor of source.primaryHebrewAnchors || []) if (selectedPrimary.has(anchor.id)) selectedSources.add(anchor.discussionId);
    for (const addendum of source.sourceStatusAddenda || []) if ((addendum.targetComparisonIds || []).some(id => selectedComparisons.has(id))) for (const id of addendum.sourceDiscussionIds || []) selectedSources.add(id);
    const noteMap = new Map((source.notes || []).map(note => [note.id, note]));
    const annotationMap = new Map(), noteViews = new Map(), citationViews = new Map(), comparisonViews = new Map(), sourceViews = new Map();
    const start = target => { target.tabIndex = -1; target.scrollIntoView({ block: 'start', behavior: 'instant' }); target.focus({ preventScroll: true }); };
    const jump = (details, origin) => { if (!details) return; details._return = { origin, top: sourceDialog.scrollTop }; if (details.tagName === 'DETAILS') details.open = true; start(details); };
    const returnFrom = details => {
      const saved = details._return; if (details.tagName === 'DETAILS') details.open = false;
      if (saved) { sourceDialog.scrollTo({ top: saved.top, behavior: 'instant' }); saved.origin?.focus({ preventScroll: true }); }
      else start(details.dataset.manuscriptNoteId ? content.querySelector(`[data-manuscript-note-ref="${CSS.escape(details.dataset.manuscriptNoteId)}"]`) || manuscriptHeading : manuscriptHeading);
    };
    const sourceButtons = (ids, originLabel = 'Read the complete source') => {
      const holder = el('div', 'commentary-source-links');
      for (const id of [...new Set(ids || [])]) {
        const metadata = (source.sourceMetadata || []).find(item => item.id === id);
        const action = button(`${metadata?.workEnglish || metadata?.title || originLabel}${sourceLocators.get(id)?.text ? ' · ' + sourceLocators.get(id).text : ''}`, 'inline-button', () => jump(sourceViews.get(id), action));
        action.dataset.commentarySupportingSource = id; holder.append(action);
      }
      return holder;
    };
    const navigation = el('nav', 'source-passage-navigation commentary-reading-navigation'); navigation.setAttribute('aria-label', 'Within this commentary');
    const manuscript = el('section', 'native-manuscript'); manuscript.dataset.readingMode = selected.size ? 'passages' : 'chapter';
    content.dataset.commentaryReadingMode = manuscript.dataset.readingMode;
    const manuscriptHeading = el('h3', 'passage-title', selected.size ? 'Alongside this scene' : 'The complete chapter'); manuscript.append(manuscriptHeading);
    const modeButtons = [];
    const setMode = mode => { manuscript.dataset.readingMode = mode; content.dataset.commentaryReadingMode = mode; manuscriptHeading.textContent = mode === 'passages' ? 'Alongside this scene' : 'The complete chapter'; modeButtons.forEach(([value, control]) => control.setAttribute('aria-pressed', String(value === mode))); start(manuscriptHeading); };
    if (selected.size) { const action = button('Passages for this scene', 'inline-button', () => setMode('passages')); modeButtons.push(['passages', action]); navigation.append(action); }
    const complete = button('Read the complete chapter', 'inline-button', () => setMode('chapter')); modeButtons.push(['chapter', complete]); navigation.append(complete);
    modeButtons.forEach(([value, control]) => control.setAttribute('aria-pressed', String(value === manuscript.dataset.readingMode)));
    content.append(navigation);
    if (relevant.length) {
      const context = el('div', 'source-context commentary-scene-note');
      context.append(el('p', 'eyebrow', 'BESIDE THIS PASSAGE'));
      const relation = el('details', 'commentary-binding-notes'); relation.append(el('summary', '', 'How these passages relate'));
      for (const text of [...new Set(relevant.map(binding => binding.rationale).filter(Boolean))]) relation.append(el('p', '', text));
      context.append(relation);
      content.append(context);
    }
    const noteSection = el('section', 'commentary-apparatus'); noteSection.append(el('h3', 'passage-title', 'Notes in the supplied manuscript'));
    for (const note of source.notes || []) {
      const details = el('details', 'commentary-note'); details.dataset.manuscriptNoteId = note.id; details.classList.toggle('is-relevant', selectedNotes.has(note.id));
      details.append(el('summary', '', `${note.container === 'endnote' ? 'Endnote' : 'Footnote'} ${note.displayMark || note.displayNumber || note.sourceId || ''} · supplied manuscript`));
      const body = el('div', 'manuscript-note-text');
      const noteParagraphs = note.paragraphs?.length && note.paragraphs.map(paragraph => paragraph.text || '').join('\n') === note.text ? note.paragraphs : [{ text: note.text || '' }];
      for (const paragraph of noteParagraphs) { const text = el('p', 'manuscript-original'); text.dir = 'auto'; appendManuscriptRuns(text, paragraph, noteMap, (id, origin) => jump(noteViews.get(id), origin)); body.append(text); }
      body.append(button('Back to the note marker', 'inline-button', () => returnFrom(details))); details.append(body); noteViews.set(note.id, details); noteSection.append(details);
    }
    const appendParagraph = (paragraph, parent) => {
      const article = el('article', 'manuscript-paragraph'); article.dataset.manuscriptParagraphId = paragraph.id; article.dataset.contentRole = paragraph.contentRole || 'uncertain';
      if (!String(paragraph.text || '').trim() && !(paragraph.noteRefs || []).length && !(source.annotations || []).some(annotation => annotation.containerId === paragraph.id || (annotation.anchorParagraphIds || []).includes(paragraph.id))) { article.classList.add('manuscript-blank'); parent.append(article); return; }
      if (selected.has(paragraph.id)) article.classList.add('is-cited');
      const references = (paragraph.noteRefs || []).map(ref => typeof ref === 'string' ? ref : ref.id);
      const meta = el('p', 'manuscript-paragraph-locator', `¶ ${paragraph.sourceParagraph || ''}`); meta.title = manuscriptRole(paragraph, source); article.append(meta);
      const role = el('span', paragraph.contentRole === 'uncertain' ? 'sr-only' : 'manuscript-role', manuscriptRole(paragraph, source)); article.append(role);
      const text = el(paragraph.contentRole === 'heading' ? 'h4' : 'p', 'manuscript-original'); text.dir = 'auto'; text.lang = paragraph.language === 'Hebrew' ? 'he' : 'en';
      const focusSpans = relevant.flatMap(binding => binding.manuscriptSpans || []).filter(span => span.paragraphId === paragraph.id);
      appendManuscriptRuns(text, paragraph, noteMap, (id, origin) => jump(noteViews.get(id), origin), focusSpans); article.append(text);
      const tools = el('div', 'manuscript-passage-tools');
      for (const id of references) { const note = noteMap.get(id); const action = button(`Footnote ${note?.displayMark || note?.displayNumber || ''}`, 'inline-button', () => jump(noteViews.get(id), action)); tools.append(action); }
      const relatedCitations = (source.citations || []).filter(citation => (citation.manuscriptParagraphIds || []).includes(paragraph.id) || (citation.noteIds || []).some(id => references.includes(id)));
      for (const citation of relatedCitations) { const action = button('Source note', 'inline-button', () => jump(citationViews.get(citation.id), action)); action.dataset.manuscriptCitationRef = citation.id; tools.append(action); }
      const relatedAnnotations = (source.annotations || []).filter(annotation => annotation.containerId === paragraph.id || annotation.paragraphId === paragraph.id || (annotation.anchorParagraphIds || []).includes(paragraph.id));
      for (const annotation of relatedAnnotations) { const action = button('Manuscript annotation', 'inline-button', () => jump(annotationMap.get(annotation.id), action)); tools.append(action); }
      if (tools.childNodes.length) article.append(tools);
      parent.append(article);
    };
    for (const paragraph of source.paragraphs || []) appendParagraph(paragraph, manuscript);
    const firstMark = manuscript.querySelector('mark.manuscript-focus');
    if (firstMark) {
      const destination = el('span', 'manuscript-focus-destination');
      destination.setAttribute('role', 'group'); destination.setAttribute('aria-label', 'Marked commentary passage');
      firstMark.before(destination);
      destination.append(button('Back to commentary navigation', 'inline-button manuscript-focus-return', () => returnFrom(destination)), firstMark);
      const markedPassage = button('Marked passage', 'inline-button', () => jump(destination, markedPassage));
      markedPassage.dataset.commentaryMarkedPassage = 'true'; navigation.append(markedPassage);
    }
    content.append(manuscript);
    if (source.contextParagraphs?.length) {
      const related = el('details', 'commentary-related-context'); related.classList.toggle('is-relevant', source.contextParagraphs.some(paragraph => selected.has(paragraph.id))); related.append(el('summary', '', 'Related passages from other chapters'));
      related.append(el('p', '', 'These retain their original chapter and paragraph identities; they are context for the comparisons, not additional paragraphs of this chapter.'));
      for (const paragraph of source.contextParagraphs) { const unit = source.contextUnits?.find(item => item.id === paragraph.unitId); const holder = el('div', 'related-manuscript-passage'); holder.classList.toggle('is-relevant', selected.has(paragraph.id)); holder.append(el('p', 'manuscript-role', unit?.chapterNumber === 0 ? 'Introduction and prelude' : `Chapter ${unit?.chapterNumber || paragraph.chapterNumber}`)); appendParagraph(paragraph, holder); related.append(holder); }
      content.append(related);
    }
    if (noteViews.size) { noteSection.classList.toggle('has-scene-content', [...noteViews.values()].some(node => node.classList.contains('is-relevant'))); content.append(noteSection); }
    const comparisons = el('section', 'commentary-comparisons'); comparisons.append(el('h3', 'passage-title', 'Reading the explanations together'));
    for (const comparison of source.comparisons || []) {
      const details = el('details', 'commentary-comparison'); details.dataset.commentaryComparison = comparison.id; details.classList.toggle('is-relevant', selectedComparisons.has(comparison.id));
      details.append(el('summary', '', comparison.title || 'Compare the explanations'), el('p', 'manuscript-role', 'Project editorial comparison · separately attributed'));
      for (const addendum of source.sourceStatusAddenda || []) if ((addendum.targetComparisonIds || []).includes(comparison.id)) {
        const note = el('aside', 'commentary-source-status'); note.dataset.sourceStatusAddendum = addendum.id; note.append(el('h4', '', addendum.title || 'Current source status'), el('p', '', manuscriptText(addendum.text || ''))); if (addendum.attribution) note.append(el('p', 'manuscript-role', addendum.attribution)); note.append(sourceButtons(addendum.sourceDiscussionIds)); details.append(note);
      }
      const body = comparison.text || comparison.explanation || comparison.paragraphs || '';
      details.append(el('p', 'commentary-editorial-text', manuscriptText(Array.isArray(body) ? body.map(item => typeof item === 'string' ? item : item.text || item.english || '').join('\n\n') : body)), sourceButtons(comparison.sourceDiscussionIds));
      for (const external of comparison.externalSources || []) { const item = el('div', 'commentary-external-source'); item.append(el('p', 'manuscript-role', [external.author, external.title].filter(Boolean).join(' · '))); if (external.explanation) item.append(el('p', '', manuscriptText(external.explanation))); if (safeUrl(external.url)) { const action = link('Read the supporting witness ↗', safeUrl(external.url), 'text-link'); action.target = '_blank'; action.rel = 'noopener noreferrer'; item.append(action); } details.append(item); }
      details.append(button('Back to the commentary passage', 'inline-button', () => returnFrom(details))); comparisonViews.set(comparison.id, details); comparisons.append(details);
    }
    if (comparisonViews.size) { const action = button('Compare the explanations', 'inline-button', () => start(comparisons)); action.classList.toggle('has-scene-content', selectedComparisons.size > 0); action.classList.add('commentary-scoped-navigation'); comparisons.classList.toggle('has-scene-content', selectedComparisons.size > 0); navigation.append(action); content.append(comparisons); }
    const citations = el('section', 'commentary-citations'); citations.append(el('h3', 'passage-title', 'Citations and their scope'));
    for (const citation of source.citations || []) {
      const details = el('details', 'commentary-citation'); details.dataset.manuscriptCitationId = citation.id; details.classList.toggle('is-relevant', selectedCitations.has(citation.id));
      const status = ({ located: 'Source located', 'located-parallel': 'Related source · exact citation not established', 'partially-located': 'Partly located · remaining scope qualified', 'intended-source-unidentified': 'Intended source not identified', 'identified-incomplete': 'Witness incomplete', uncertain: 'Intended citation uncertain', 'internal-reference': 'Internal manuscript reference' })[citation.status] || String(citation.status || '').replaceAll('-', ' ');
      const firstSourceId = (citation.sourceDiscussionIds || [])[0];
      const metadata = (source.sourceMetadata || []).find(item => item.id === firstSourceId);
      const component = (citation.sourceComponents || []).find(item => item.id === firstSourceId);
      const locus = component?.locator || sourceLocators.get(firstSourceId)?.text;
      const topic = metadata ? [metadata.workEnglish || metadata.title, locus].filter(Boolean).join(' · ')
        : String(citation.explanation || 'Reference in the supplied manuscript').split(/(?<=[.!?])\s/u)[0];
      const summary = el('summary'); summary.append(el('span', 'commentary-citation-title', manuscriptText(topic)), el('span', 'commentary-citation-status', status)); details.append(summary);
      const original = String(citation.originalCitation || '');
      const containers = [...(citation.manuscriptParagraphIds || []).map(id => paragraphMap.get(id)?.text || ''), ...(citation.noteIds || []).map(id => noteMap.get(id)?.text || '')];
      const normalized = value => value.replace(/\s+/gu, ' ').trim();
      if (original && !containers.some(text => normalized(text).includes(normalized(original)))) details.append(el('blockquote', 'manuscript-original-citation', manuscriptText(original)));
      else details.append(el('p', 'manuscript-role', 'The supplied citation wording is retained in the manuscript passage or note above.'));
      details.append(el('p', 'commentary-editorial-text', manuscriptText(citation.explanation || '')), sourceButtons(citation.sourceDiscussionIds));
      details.append(button('Back to the commentary passage', 'inline-button', () => returnFrom(details))); citationViews.set(citation.id, details); citations.append(details);
    }
    if (citationViews.size) { citations.classList.toggle('has-scene-content', [...citationViews.values()].some(node => node.classList.contains('is-relevant'))); content.append(citations); }
    const primary = el('details', 'commentary-primary-anchors'); primary.classList.toggle('has-scene-content', selectedPrimary.size > 0); primary.append(el('summary', '', 'The primary Hebrew and its English translation'));
    primary.append(el('p', '', 'These are exact passages of the Mitteler Rebbe’s text, with the accepted English translation. They are separate from Walters’s English rendering and explanations.'));
    for (const anchor of source.primaryHebrewAnchors || []) {
      const row = el('div', 'bilingual-row'); row.dataset.commentaryPrimaryId = anchor.id; if (selectedPrimary.has(anchor.id)) row.classList.add('is-cited');
      row.append(el('p', 'primary-anchor-locator', `${anchor.authorName} · ${anchor.workEnglish} · ${anchor.locatorEnglish}`));
      const hebrew = el('p', 'hebrew', anchor.hebrew || ''); hebrew.lang = 'he'; hebrew.dir = 'rtl';
      const english = el('p', 'english', anchor.english || ''); english.lang = 'en';
      row.append(hebrew, english, sourceButtons([anchor.discussionId], 'Read the complete primary discussion')); primary.append(row);
    }
    const primaryAction = button('Primary Hebrew', 'inline-button commentary-scoped-navigation', () => { primary.open = true; start(primary.querySelector('.is-cited') || primary); }); primaryAction.classList.toggle('has-scene-content', selectedPrimary.size > 0); navigation.append(primaryAction); content.append(primary);
    const annotations = el('section', 'commentary-annotations'); annotations.append(el('h3', 'passage-title', 'Annotations retained from the manuscript'));
    for (const annotation of source.annotations || []) {
      const details = el('details', 'commentary-annotation'); details.dataset.manuscriptAnnotationId = annotation.id; details.classList.toggle('is-relevant', selected.has(annotation.containerId) || selected.has(annotation.paragraphId) || selectedNotes.has(annotation.containerId) || (annotation.anchorParagraphIds || []).some(id => selected.has(id)));
      const label = ({ 'word-comment': 'Word comment', 'source-field-hyperlink': 'Source hyperlink in the supplied file', 'unresolved-private-use-glyph': 'Unresolved manuscript glyph', 'draft-braces': 'Draft wording', 'unresolved-question-mark-run': 'Unresolved manuscript wording' })[annotation.kind] || 'Manuscript annotation';
      details.append(el('summary', '', label));
      for (const [label, text] of [['Preceding words', annotation.contextBefore], ['Annotation', annotation.text || annotation.comment || annotation.body], ['Following words', annotation.contextAfter], ['Attribution', annotation.attribution]]) if (text) { details.append(el('p', 'manuscript-role', label), el('p', 'commentary-editorial-text', manuscriptText(text))); }
      if (annotation.font || annotation.code) details.append(el('p', 'manuscript-role', [annotation.font, annotation.code ? 'Character code ' + annotation.code : ''].filter(Boolean).join(' · ')));
      if (safeUrl(annotation.href)) { const action = link('Inspect the manuscript’s source hyperlink ↗', safeUrl(annotation.href), 'text-link'); action.target = '_blank'; action.rel = 'noopener noreferrer'; details.append(action, el('p', 'manuscript-role', 'The destination is not part of the supplied manuscript body.')); }
      if (annotation.metadataAuthor || annotation.author) details.append(el('p', 'manuscript-role', `File metadata credit: ${annotation.metadataAuthor || annotation.author}. Metadata does not establish authorship of every explanation.`));
      details.append(button('Back to the commentary passage', 'inline-button', () => returnFrom(details))); annotationMap.set(annotation.id, details); annotations.append(details);
    }
    if (annotationMap.size) { annotations.classList.toggle('has-scene-content', [...annotationMap.values()].some(node => node.classList.contains('is-relevant'))); content.append(annotations); }
    const sources = el('section', 'commentary-supporting-sources'); sources.append(el('h3', 'passage-title', 'Complete supporting discussions'));
    for (const metadata of source.sourceMetadata || []) {
      const details = el('details', 'commentary-supporting-source'); details.dataset.supportingSourceId = metadata.id; details.classList.toggle('is-relevant', selectedSources.has(metadata.id));
      details.append(el('summary', '', [metadata.authorName, metadata.workEnglish || metadata.title, sourceLocators.get(metadata.id)?.text].filter(Boolean).join(' · ')));
      let loading = false, loaded = false;
      details.addEventListener('toggle', async () => {
        if (!details.open || loading || loaded) return;
        loading = true; const pending = el('p', 'source-loading', 'Opening the complete discussion…'); details.append(pending);
        try {
          const full = await loadSource(metadata.id);
          if (request !== state.sourceRequest || !sourceDialog.open) return;
          pending.remove(); details.append(inlineSourceBody(full, metadata.id, () => returnFrom(details))); loaded = true;
        } catch (_) { pending.replaceChildren(document.createTextNode('This source could not be opened. '), button('Try again', 'inline-button', () => { pending.remove(); details.open = false; requestAnimationFrame(() => { details.open = true; }); })); }
        finally { loading = false; }
      });
      sourceViews.set(metadata.id, details); sources.append(details);
    }
    const supportingAction = button('Supporting discussions', 'inline-button commentary-scoped-navigation', () => start(sources)); supportingAction.classList.toggle('has-scene-content', selectedSources.size > 0); sources.classList.toggle('has-scene-content', selectedSources.size > 0); navigation.append(supportingAction); content.append(sources);
    const guidance = textSection('Reading notes', source.editorialNotes); if (guidance) content.append(guidance);
    const witness = el('details', 'commentary-manuscript-context'); witness.append(el('summary', '', 'About this manuscript'));
    for (const [label, value] of [['Source', source.source?.originalFilename], ['Revision provenance', source.attribution?.revisionProvenance], ['Attribution limits', source.attribution?.limits], ['Publication basis', source.publication?.basis]]) { const section = textSection(label, value); if (section) witness.append(section); }
    content.append(witness, button('Return to the story', 'button primary', closeSource));
    for (const id of selectedComparisons) {
      const details = comparisonViews.get(id); if (!details) continue;
      const action = button(details.querySelector('summary').textContent, 'inline-button', () => jump(details, action));
      const context = content.querySelector('.commentary-scene-note'); if (context) context.append(action);
    }
  }

  async function showSource(id, originPanelId = null) {
    const validOrigin = panelsOf(state.current?.page || {}).some(panel => panel.id === originPanelId) ? originPanelId : null;
    if (state.sourceId === id && state.sourceOriginPanelId === validOrigin && sourceDialog.open) return;
    const request = ++state.sourceRequest;
    state.sourceId = id;
    state.sourceOriginPanelId = validOrigin;
    const content = $('#source-content');
    $('.dialog-bar > .eyebrow', sourceDialog).textContent = id.startsWith('commentary-') ? 'COMMENTARY & SOURCES' : 'SOURCES & DISCUSSION';
    const heading = el('h2', '', 'Opening the discussion…'); heading.id = 'source-title';
    content.replaceChildren(heading);
    if (!sourceDialog.open) {
      if (!state.sourceReturn) state.sourceReturn = { focus: document.activeElement, x: window.scrollX, y: window.scrollY };
      sourceDialog.showModal();
      $('#close-source').focus({ preventScroll: true });
    }
    sourceDialog.scrollTop = 0;
    try {
      const source = await loadSource(id);
      if (request !== state.sourceRequest || !sourceDialog.open) return;
      if (source.type === 'native-commentary') { await showNativeCommentary(source, content, request); return; }
      const citedIds = new Set(sourceContextPanels().flatMap(panel => panel.sourceParagraphIds || []));
      const citedParagraphs = id.startsWith('primary-sy-') ? (source.paragraphs || []).filter(paragraph => citedIds.has(paragraph.id)) : [];
      const title = el('h2', '', window.GNSourcePresentation.english(source.title || 'Source discussion')); title.id = 'source-title';
      const attribution = el('p', 'source-attribution', window.GNSourcePresentation.english(source.authorName || ''));
      const works = el('div', 'source-works');
      if (source.workHebrew) { const he = el('p', 'source-work-he', source.workHebrew); he.lang = 'he'; he.dir = 'rtl'; works.append(he); }
      if (source.workEnglish) works.append(el('p', '', window.GNSourcePresentation.english(source.workEnglish)));
      const locators = el('div', 'source-locators');
      if (source.locatorHebrew) { const he = el('p', '', source.locatorHebrew); he.lang = 'he'; he.dir = 'rtl'; locators.append(he); }
      if (source.locatorEnglish) {
        const locator=window.GNSourcePresentation.locator(source);
        locators.append(el('p', '', locator.text));
        if (locator.note) locators.append(el('p', 'bibliographic-correction', locator.note));
      }
      content.replaceChildren(title, attribution, works, locators);
      // Long Hebrew paragraphs otherwise put their English several phone
      // screens below the source details. Keep both complete texts available
      // and let the reader go straight to the language they want to study.
      const readingChoices = el('nav', 'source-passage-navigation source-language-navigation');
      readingChoices.setAttribute('aria-label', 'Read this discussion');
      const languageChoices = [];
      for (const [language, label] of [['english', 'Read in English'], ['hebrew', 'Read in Hebrew'], ['both', 'Read both languages']]) {
        const choice = button(label, 'inline-button', () => {
          const passage = content.querySelector('.bilingual-passage');
          if (!passage) return;
          passage.dataset.language = language;
          for (const [value, control] of languageChoices) control.setAttribute('aria-pressed', String(value === language));
          passage.tabIndex = -1;
          passage.scrollIntoView({ block: 'start', behavior: 'instant' });
          passage.focus({ preventScroll: true });
        });
        choice.setAttribute('aria-pressed', String(language === 'both'));
        languageChoices.push([language, choice]);
        readingChoices.append(choice);
      }
      content.append(readingChoices);
      const startOfDiscussion = () => {
        sourceDialog.scrollTo({ top: 0, behavior: 'instant' });
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
      };
      if (citedParagraphs.length) {
        const passageNavigation = el('nav', 'source-passage-navigation');
        passageNavigation.setAttribute('aria-label', 'Within this source discussion');
        const citedJump = button('Cited passage', 'inline-button', () => {
          const first = content.querySelector('.bilingual-row.is-cited');
          if (first) { first.scrollIntoView({ block: 'start', behavior: 'instant' }); first.focus({ preventScroll: true }); }
        });
        passageNavigation.append(citedJump, button('Start of discussion', 'inline-button', startOfDiscussion), el('span', 'citation-context-note', 'The cited text is marked within the complete chapter.'));
        content.append(passageNavigation);
      }
      const available = state.sourceChoices.length ? state.sourceChoices : [...new Set(sourceContextPanels().flatMap(panel => panel.discussionIds || []))];
      if (available.length > 1) {
        const sourceNav = el('nav', 'source-discussion-nav');
        sourceNav.setAttribute('aria-label', 'Discussions for this part of the story');
        sourceNav.append(el('p', 'eyebrow', 'DISCUSSIONS FOR THIS PART OF THE STORY'));
        const list = el('div');
        available.forEach((sourceId, index) => {
          const tab = button(`Discussion ${index + 1}`, sourceId === id ? 'source-tab active' : 'source-tab', () => {
            navigate(sourceHref(sourceId), { replace: true });
          });
          if (sourceId === id) tab.setAttribute('aria-current', 'true');
          list.append(tab);
          loadSource(sourceId).then(other => { if (tab.isConnected) labelSourceChoice(tab, other); }).catch(() => {});
        });
        sourceNav.append(list); content.append(sourceNav);
      }
      const context = el('div', 'source-context');
      const statusNote = appendCurrentSourceStatus(context, source);
      const relationLabel = statusNote?.historicalClaims?.some(item => item.field === 'relation') ? 'Historical source-context note (source availability updated above)' : 'How it relates to the story’s study';
      for (const [label, value] of [['Source status', source.status], ['Scope of this discussion', source.scope], [relationLabel, source.relation], ['Witness', source.witnessLabel], ['Source attribution', source.publicationAttribution]]) {
        const block = textSection(label, value);
        if (block) context.append(block);
      }
      content.append(context);
      const passage = el('section', 'bilingual-passage');
      passage.dataset.language = 'both';
      passage.append(el('h3', 'passage-title', 'The discussion'));
      const languageLabels = el('div', 'language-labels');
      languageLabels.append(el('span', '', 'HEBREW'), el('span', '', 'ENGLISH'));
      passage.append(languageLabels);
      for (const paragraph of source.paragraphs || []) {
        const row = el('div', 'bilingual-row');
        row.dataset.sourceParagraphId = paragraph.id || '';
        if (id.startsWith('primary-sy-') && citedIds.has(paragraph.id)) {
          row.classList.add('is-cited');
          row.tabIndex = -1;
          const citation = el('div', 'cited-passage-label');
          citation.append(el('span', '', 'Cited in this passage'), button('Start of discussion', 'inline-button', startOfDiscussion));
          row.append(citation);
        }
        const hebrew = el('p', 'hebrew', paragraph.hebrew || ''); hebrew.lang = 'he'; hebrew.dir = 'rtl';
        const english = el('p', 'english', window.GNSourcePresentation.english(paragraph.english || '')); english.lang = 'en'; english.dir = 'ltr';
        row.append(hebrew, english); passage.append(row);
      }
      content.append(passage);
      for (const [label, value] of [['Editorial notes', historicalSourceValue(statusNote, 'editorialNotes', source.editorialNotes)], ['Limits and unresolved questions', source.limitations]]) {
        const block = textSection(label, value); if (block) content.append(block);
      }
      const footer = el('div', 'source-footer');
      const external = safeUrl(source.url);
      if (external) {
        const original = link('Open the cited edition ↗', external, 'text-link');
        original.target = '_blank'; original.rel = 'noopener noreferrer';
        footer.append(original);
      }
      footer.append(button('Return to the story', 'button primary', closeSource));
      content.append(footer);
    } catch (_) {
      if (request !== state.sourceRequest || !sourceDialog.open) return;
      const title = el('h2', '', 'The discussion could not be opened.'); title.id = 'source-title';
      content.replaceChildren(title, el('p', '', 'Your place in the story is preserved. You can try this source again or return to reading.'), button('Try again', 'button primary', () => { state.sourceId = null; showSource(id, validOrigin); }));
    }
  }

  function renderMissing(routeInfo) {
    setView('missing');
    const message = el('section', 'missing-state');
    message.append(el('p', 'eyebrow', 'A PLACE IN THE STORY'), el('h1', '', 'This reading place is unavailable.'), el('p', '', 'The link may belong to another edition. You can find the volume and choose a chapter below.'));
    if (routeInfo.volume) message.append(link(`Open ${volumeLabel(routeInfo.volume)}`, `#volume/v${padded(routeInfo.volume.number)}`, 'button primary'));
    message.append(link('Return to the collection', '#home', 'text-link'));
    main.append(message);
  }

  function route() {
    if (!state.book) return;
    const info = parseRoute();
    const key = info.view === 'read' ? `${info.view}/${info.volume.number}/${info.panel?.id || info.page.id}` : `${info.view}/${info.volume?.number || ''}`;
    const changed = key !== state.renderedKey;
    if(changed && state.current?.page.studyPlate && state.plateReturn?.hash===location.hash)state.plateReturn.restoring=true;
    if (changed) {
      if (sourceDialog.open || state.sourceId) finishSourceClose(false);
      state.sourceHistory = false;
      if (chaptersDialog.open) chaptersDialog.close();
      state.renderedKey = key;
      if (info.view === 'home') renderHome();
      else if (info.view === 'volume') renderVolume(info.volume);
      else if (info.view === 'read') renderReader(info);
      else renderMissing(info);
      window.scrollTo({left:0,top:0,behavior:'instant'});
      main.focus({ preventScroll: true });
    }
    if (info.view === 'read' && info.source) showSource(info.source, info.sourceOriginPanelId);
    else if (sourceDialog.open || state.sourceId) { finishSourceClose(); state.sourceHistory = false; }
    if (location.hash === '#volumes') requestAnimationFrame(() => $('#volumes')?.scrollIntoView());
  }

  $('#close-source').addEventListener('click', closeSource);
  $('.skip-link').addEventListener('click', event => { event.preventDefault(); main.focus(); main.scrollIntoView({ block: 'start' }); });
  sourceDialog.addEventListener('cancel', event => { event.preventDefault(); closeSource(); });
  sourceDialog.addEventListener('click', event => {
    if (event.target !== sourceDialog) return;
    const rect = sourceDialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeSource();
  });
  $('#close-chapters').addEventListener('click', () => chaptersDialog.close());
  chaptersDialog.addEventListener('close', () => { if (state.chapterReturn?.isConnected) state.chapterReturn.focus({ preventScroll: true }); });
  window.addEventListener('hashchange', route);
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || sourceDialog.open || chaptersDialog.open || !state.current) return;
    if (event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    const key = event.key.toLowerCase();
    const enlarged=$('#artboard.art-enlarged');
    if(enlarged&&key==='escape'){event.preventDefault();setArtworkZoom(false);document.querySelector('[data-art-size="fit"]')?.focus({preventScroll:true});return;}
    if(enlarged&&event.target.closest('#artboard')&&['arrowright','arrowleft','arrowup','arrowdown','pageup','pagedown','home','end'].includes(key))return;
    if (['arrowright', 'pagedown'].includes(key)) { event.preventDefault(); move(1); }
    else if (['arrowleft', 'pageup'].includes(key)) { event.preventDefault(); move(-1); }
    else if (key === 'f') {
      event.preventDefault();
      const { volume, page, panel } = state.current;
      navigate(readHref(volume, panel ? page.id : panelsOf(page)[0]?.id || page.id));
    } else if (key === 't') {
      event.preventDefault(); const text = $('#transcript'); if (text) { text.open = !text.open; state.transcriptOpen = text.open; }
    } else if (key === 'escape' && state.current.panel) {
      event.preventDefault(); navigate(readHref(state.current.volume, state.current.page.id));
    } else if (key === 'home' || key === 'end') {
      event.preventDefault();
      const sequence = readingSequence(state.current.volume, !!state.current.panel);
      const item = sequence[key === 'home' ? 0 : sequence.length - 1];
      if (item) navigate(readHref(state.current.volume, item.id));
    }
  });

  async function boot() {
    readSavedPlace();
    try {
      const response = await fetch('./book.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error('The collection could not be opened.');
      const book = await response.json();
      if (!book || !Array.isArray(book.volumes)) throw new Error('The collection is not readable.');
      state.book = book;
      route();
    } catch (_) {
      main.setAttribute('aria-busy', 'false');
      const message = el('section', 'missing-state');
      message.append(el('p', 'eyebrow', 'WHAT HOLDS US'), el('h1', '', 'The collection could not be opened.'), el('p', '', 'Please try again. Your reading place in this browser has been kept.'), button('Try again', 'button primary', boot), link('Visit the study resource', '../', 'text-link'));
      main.replaceChildren(message);
    }
  }

  boot();
})();
