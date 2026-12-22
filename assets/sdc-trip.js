/*
 * Carpe Diem – trip calendars (6.13): [trip_calendar trip="…"]
 *
 * Month view: a round cover photo for days with an album, 📝 for days with a story.
 * On phones: a list of the days, with a List / Calendar switch (6.13.1).
 * Day window: title, collage (sdc-album.js) and story. Only the owner gets the editor.
 * The data comes with the page in data-trip; there is no PIN and no private data here.
 */
(function () {
    'use strict';

    function el(tag, cls, text) {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        return n;
    }
    function button(cls, text, onClick) {
        const b = el('button', cls, text);
        b.type = 'button';
        b.addEventListener('click', onClick);
        return b;
    }
    function shiftDate(dateStr, days) {
        const t = new Date(dateStr + 'T12:00:00Z');
        t.setUTCDate(t.getUTCDate() + days);
        return t.toISOString().slice(0, 10);
    }
    function longDate(dateStr) {
        return new Date(dateStr + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    }

    function startTrip(root) {
        const cfg = JSON.parse(root.dataset.trip);
        const canEdit = cfg.can_edit;
        let days = {};
        function setDays(list) { days = {}; list.forEach(d => { days[d.date] = d; }); }
        setDays(cfg.days);
        const filled = () => Object.keys(days).sort();

        // ---------- month view ----------
        const events = () => filled().map(date => ({ start: date, allDay: true, classNames: ['sdc-trip-event'], extendedProps: { date: date } }));

        const calendar = new window.FullCalendar.Calendar(root.querySelector('.sdc-trip-calendar'), {
            initialView: 'dayGridMonth',
            initialDate: cfg.start || filled()[0] || undefined,
            firstDay: 1,
            height: 'auto',
            fixedWeekCount: false,
            headerToolbar: { left: 'prev', center: 'title', right: 'next' },
            events: events(),
            eventBackgroundColor: 'transparent',
            eventBorderColor: 'transparent',
            dayCellClassNames: arg => {
                const d = calendarDate(arg.date);
                return (cfg.start && d < cfg.start) || (cfg.end && d > cfg.end) ? ['sdc-trip-outside'] : [];
            },
            dateClick: info => { if (canEdit || days[info.dateStr]) openDay(info.dateStr); },
            eventContent: arg => ({ domNodes: [dayMarks(days[arg.event.extendedProps.date])] }),
            eventClick: info => {
                info.jsEvent.preventDefault();
                openDay(info.event.extendedProps.date, !!info.jsEvent.target.closest('.sdc-trip-pen'));
            }
        });

        function calendarDate(d) {
            return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        }

        function dayMarks(day) {
            const row = el('div', 'sdc-trip-marks');
            // One real button per mark, so the days can be opened from the keyboard too.
            const mark = (cls, label) => { const b = el('button', cls); b.type = 'button'; b.title = label; b.setAttribute('aria-label', longDate(day.date) + ': ' + label); row.appendChild(b); return b; };
            const cover = day.photos[0];
            if (cover) {
                const pic = mark('sdc-trip-pic', day.title || 'Photos');
                const img = el('img');
                if (cover.yt) img.referrerPolicy = 'no-referrer';
                img.alt = '';
                img.loading = 'lazy';
                img.src = cover.thumb || cover.large || cover.url;
                pic.appendChild(img);
            }
            if (day.story) mark('sdc-trip-pen', 'Read the story').textContent = '📝';
            if (!cover && !day.story) mark('sdc-trip-dot', day.title);
            return row;
        }

        // ---------- list of days (phones; the stylesheet hides it on wider screens) ----------
        const calendarEl = root.querySelector('.sdc-trip-calendar');
        const list = el('div', 'sdc-trip-list');
        const toggle = el('div', 'sdc-trip-switch');
        const listBtn = button('', 'List', () => showList(true));
        const monthBtn = button('', 'Calendar', () => showList(false));
        toggle.append(listBtn, monthBtn);
        calendarEl.before(toggle, list);

        function showList(on) {
            root.classList.toggle('is-list', on);
            listBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
            monthBtn.setAttribute('aria-pressed', on ? 'false' : 'true');
            if (!on) calendar.updateSize(); // it could not measure itself while hidden
        }

        // The story as plain text; a parsed document never runs or loads anything.
        function plainText(html) {
            const doc = new DOMParser().parseFromString(html.replace(/<(\/p|\/li|\/h\d|br)[^>]*>/gi, ' $&'), 'text/html');
            return doc.body.textContent.replace(/\s+/g, ' ').trim();
        }

        function renderList() {
            list.innerHTML = '';
            filled().forEach(date => {
                const day = days[date];
                const card = button('sdc-trip-card', undefined, () => openDay(date));
                const cover = day.photos[0];
                if (cover) {
                    const pic = el('span', 'sdc-trip-card-pic');
                    const img = el('img');
                    if (cover.yt) img.referrerPolicy = 'no-referrer';
                    img.alt = '';
                    img.loading = 'lazy';
                    img.src = cover.large || cover.url;
                    pic.appendChild(img);
                    if (cover.yt) pic.appendChild(el('span', 'sdc-play'));
                    if (day.photos.length > 1) pic.appendChild(el('span', 'sdc-trip-card-count', '+' + (day.photos.length - 1)));
                    card.appendChild(pic);
                }
                const text = el('span', 'sdc-trip-card-text');
                const nth = cfg.start && date >= cfg.start && (!cfg.end || date <= cfg.end)
                    ? 'Day ' + (Math.round((new Date(date + 'T12:00:00Z') - new Date(cfg.start + 'T12:00:00Z')) / 86400000) + 1) + ' · ' : '';
                text.appendChild(el('span', 'sdc-trip-card-date', nth + new Date(date + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long' })));
                if (day.title) text.appendChild(el('span', 'sdc-trip-card-title', day.title));
                if (day.story) text.appendChild(el('span', 'sdc-trip-card-story', plainText(day.story).slice(0, 400)));
                card.appendChild(text);
                list.appendChild(card);
            });
        }

        // ---------- day window ----------
        // On <body>, not in the page text: the theme keeps that on a layer below its menu.
        let current = '';
        let dirty = false;
        let version = 0;   // goes up with every change, so a save knows if you kept typing
        let editing = null; // { photos, story, title } while the form is open
        let opener = null;

        const pop = el('div', 'sdc-trip sdc-modal sdc-trip-pop');
        pop.tabIndex = -1;
        pop.setAttribute('role', 'dialog');
        pop.setAttribute('aria-modal', 'true');
        const box = el('div', 'sdc-modal-content');
        const bar = el('div', 'sdc-modal-topbar');
        const heading = el('h3', 'sdc-trip-pop-title');
        const actions = el('div', 'sdc-modal-actions');
        const prevBtn = button('button', 'Previous', () => step(-1));
        const nextBtn = button('button', 'Next', () => step(1));
        const editBtn = button('button button-primary', 'Edit', () => showEdit());
        const saveBtn = button('button button-primary sdc-trip-save', 'SAVE', save);
        const cancelBtn = button('button sdc-cancel-top-btn', 'Cancel', () => { if (mayLeave()) showView(); });
        const closeBtn = button('button sdc-close-btn', 'Close', () => closeDay());
        actions.append(prevBtn, nextBtn);
        if (canEdit) actions.append(editBtn, saveBtn, cancelBtn);
        actions.append(closeBtn);
        bar.append(heading, actions);
        const body = el('div', 'sdc-trip-body');
        box.append(bar, body);
        pop.appendChild(box);
        document.body.appendChild(pop);

        // A press that starts inside (selecting text) and ends outside must not close the window.
        let pressedOutside = false;
        pop.addEventListener('mousedown', e => { pressedOutside = e.target === pop; });
        pop.addEventListener('click', e => { if (e.target === pop && pressedOutside) closeDay(); });
        document.addEventListener('keydown', e => {
            if (pop.style.display !== 'block') return;
            // The photo viewer and the media library handle their own keys.
            if (document.querySelector('.sdc-viewer.is-open') || document.body.classList.contains('modal-open')) return;
            if (e.key === 'Escape') closeDay();
            else if (!editing && e.key === 'ArrowLeft') step(-1);
            else if (!editing && e.key === 'ArrowRight') step(1);
        });
        window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

        const mayLeave = () => !dirty || window.confirm('You have unsaved changes on this day. Leave without saving?');

        // The owner steps day by day; visitors jump between days that have something in them.
        function neighbour(dir) {
            if (canEdit) return shiftDate(current, dir);
            const list = filled();
            return list[list.indexOf(current) + dir] || '';
        }
        function step(dir) {
            const next = neighbour(dir);
            if (next && mayLeave()) openDay(next);
        }

        function openDay(date, atStory) {
            if (pop.style.display !== 'block') opener = document.activeElement;
            current = date;
            heading.textContent = longDate(date);
            pop.setAttribute('aria-label', longDate(date));
            pop.style.display = 'block';
            document.documentElement.classList.add('sdc-trip-open');
            if (!canEdit) {
                prevBtn.disabled = !neighbour(-1);
                nextBtn.disabled = !neighbour(1);
            }
            // The window is on screen before the collage is built, so it can measure its width.
            if (canEdit && !days[date]) showEdit(); else showView(atStory);
            pop.focus({ preventScroll: true });
        }

        function closeDay() {
            if (!mayLeave()) return;
            leaveEdit();
            pop.style.display = 'none';
            body.innerHTML = '';
            document.documentElement.classList.remove('sdc-trip-open');
            if (opener && opener.isConnected) opener.focus({ preventScroll: true });
        }

        function leaveEdit() { editing = null; dirty = false; setSave('SAVE'); }

        function showButtons(isEdit) {
            editBtn.style.display = isEdit ? 'none' : '';
            saveBtn.style.display = cancelBtn.style.display = isEdit ? '' : 'none';
        }

        function showView(atStory) {
            leaveEdit();
            showButtons(false);
            body.innerHTML = '';
            box.scrollTop = 0;
            const day = days[current];
            if (!day) { body.appendChild(el('p', 'sdc-trip-empty', 'Nothing here yet.')); return; }
            if (day.photos.length) {
                const album = el('div', 'sdc-trip-album');
                body.appendChild(album);
                window.sdcAlbum.renderCollage(album, day.photos, { date: day.date, title: day.title });
            } else if (day.title) {
                body.appendChild(el('h4', 'sdc-trip-day-title', day.title));
            }
            if (day.story) {
                const story = el('div', 'sdc-trip-story');
                story.innerHTML = day.story; // cleaned by WordPress (wp_kses_post) when it was saved
                body.appendChild(story);
                // The collage settles its height on the next frame; scroll after that.
                if (atStory && day.photos.length) requestAnimationFrame(() => requestAnimationFrame(() => {
                    box.scrollTop += story.getBoundingClientRect().top - bar.getBoundingClientRect().bottom - 16;
                }));
            }
        }

        // ---------- editing (owner only) ----------
        const markDirty = () => { dirty = true; version++; };
        let frame = null;
        function addPhotos() {
            if (!frame) {
                frame = window.wp.media({ title: 'Add photos to this day', button: { text: 'Add to album' }, library: { type: 'image' }, multiple: 'add' });
                frame.on('select', () => {
                    const picked = frame.state().get('selection');
                    if (editing) editing.photos.addAttachments(picked.toJSON());
                    picked.reset();
                });
            }
            frame.open();
        }

        function showEdit() {
            leaveEdit();
            showButtons(true);
            body.innerHTML = '';
            box.scrollTop = 0;
            const day = days[current] || { title: '', photos: [], story: '' };

            const album = el('div', 'sdc-form-group sdc-album-editor');
            const head = el('div', 'sdc-album-editor-head');
            const title = el('input', 'sdc-album-title-input');
            title.type = 'text';
            title.maxLength = 120;
            title.placeholder = 'Title of the day (optional) – e.g. Valparaíso';
            title.setAttribute('aria-label', 'Title of the day');
            title.value = day.title;
            title.addEventListener('input', markDirty);
            head.append(el('label', '', '📷 Photos & videos'), title);
            const hidden = el('input');
            hidden.type = 'hidden';
            const grid = el('div', 'sdc-photo-grid');
            const foot = el('div', 'sdc-album-editor-foot');
            foot.append(button('button', '+ Add photos', addPhotos), el('span', 'sdc-album-hint', 'Select several at once. Drag to reorder – the first photo is the cover.'));
            album.append(head, hidden, grid, foot);

            const storyBox = el('div', 'sdc-form-group sdc-trip-story-editor');
            const area = el('textarea');
            area.value = day.story;
            storyBox.append(el('label', '', '📝 Story'), area);
            body.append(album, storyBox);

            const photos = window.sdcAlbum.createEditor(grid, hidden, markDirty, { onAdd: addPhotos });
            photos.set(day.photos);
            editing = { photos: photos, title: title, story: window.sdcEditor.create(area, markDirty) };
        }

        function setSave(text) {
            saveBtn.textContent = text;
            saveBtn.disabled = text === 'SAVING…';
            saveBtn.classList.toggle('is-saved', text === 'SAVED ✓');
        }

        function save() {
            if (!editing || saveBtn.disabled) return;
            const form = editing, date = current, sentVersion = version;
            const sent = form.photos.get();
            setSave('SAVING…');
            const data = new URLSearchParams({
                action: 'sdc_trip_save', security: cfg.nonce, trip: cfg.trip, date: date,
                title: form.title.value, photos: JSON.stringify(sent), story: form.story.getData()
            });
            fetch(cfg.ajax_url, { method: 'POST', credentials: 'same-origin', body: data })
                .then(r => r.json())
                .then(res => {
                    if (!res || !res.success) throw new Error(res && typeof res.data === 'string' ? res.data : '');
                    setDays(res.data.days);
                    calendar.removeAllEvents();
                    calendar.addEventSource(events());
                    renderList();
                    const kept = days[date] ? days[date].photos.length : 0;
                    if (kept < sent.length) window.alert('Only the first ' + kept + ' photos were saved – that is the most one day can hold.');
                    if (editing !== form) return; // moved to another day meanwhile
                    if (version === sentVersion) dirty = false;
                    setSave('SAVED ✓');
                    setTimeout(() => { if (editing === form && !saveBtn.disabled) setSave('SAVE'); }, 1800);
                })
                .catch(err => {
                    if (editing === form) setSave('SAVE');
                    window.alert('Could not save ' + longDate(date) + '. ' + (err.message && !(err instanceof SyntaxError) ? err.message + ' ' : '') +
                        'If you were logged out, log in again in another tab. Copy your text before reloading this page.');
                });
        }

        // On phones the calendar runs edge to edge, whatever side margins the theme gives the page (6.13.1).
        const phone = window.matchMedia('(max-width: 700px)');
        function fitPhone() {
            ['margin-left', 'width', 'max-width'].forEach(k => root.style.removeProperty(k));
            if (!phone.matches) return;
            let left = 0, right = document.documentElement.clientWidth;
            // A box that cuts off its overflow is as far as we can go.
            for (let n = root.parentElement; n && n !== document.body; n = n.parentElement) {
                if (getComputedStyle(n).overflowX === 'visible') continue;
                const b = n.getBoundingClientRect();
                left = Math.max(left, b.left);
                right = Math.min(right, b.right);
            }
            const own = root.getBoundingClientRect();
            if (right - left <= own.width) return;
            // "important", because block themes centre page content with !important margins.
            const set = (k, v) => root.style.setProperty(k, v, 'important');
            set('max-width', 'none');
            set('width', (right - left) + 'px');
            set('margin-left', '0px');
            set('margin-left', (left - root.getBoundingClientRect().left) + 'px');
        }
        let lastWidth = window.innerWidth;
        window.addEventListener('resize', () => {
            if (window.innerWidth === lastWidth) return; // the address bar sliding away is not a real resize
            lastWidth = window.innerWidth;
            fitPhone();
            calendar.updateSize();
        });

        fitPhone();
        calendar.render();
        renderList();
        showList(filled().length > 0); // an empty trip starts on the calendar, where days are added
    }

    function init() { document.querySelectorAll('.sdc-trip[data-trip]').forEach(startTrip); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
