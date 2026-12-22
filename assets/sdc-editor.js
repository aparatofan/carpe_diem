/*
 * Carpe Diem – text editor (moved out of sdc-script.js in 6.13)
 *
 *   sdcEditor.create(textarea, onType) → { getData, setData, updateSourceElement, destroy, quill }
 *
 * Used by the private calendar and by the trip calendars.
 */
(function () {
    'use strict';

    // --- TEXT EDITORS (Quill 2 – the same editor as TBT Notes) ---
    // Each .sdc-editor textarea gets a Quill editor with: bold, italic,
    // strikethrough and five highlighter colours. The colours keep the order
    // used in Notes, so Alt+1…5 mean the same colour in both places.
    const HL_COLORS = [
        { key: 'blue',   label: 'Blue' },
        { key: 'red',    label: 'Red' },
        { key: 'yellow', label: 'Yellow' },
        { key: 'pink',   label: 'Pink' },
        { key: 'green',  label: 'Green' }
    ];
    // Formats the editor keeps. Lists, links, headings and quotes are not on the
    // toolbar but stay allowed, so older entries written in CKEditor keep them.
    // Anything else (pasted colours, fonts, sizes) is dropped on paste.
    const EDITOR_FORMATS = ['bold', 'italic', 'strike', 'underline', 'link', 'list', 'indent', 'header', 'blockquote', 'highlight'];

    let highlightRegistered = false;
    function registerHighlight() {
        if (highlightRegistered || !window.Quill) return;
        const Parchment = window.Quill.import('parchment');
        // Stored as <span class="sdc-hl-yellow">…</span>.
        window.Quill.register(new Parchment.ClassAttributor('highlight', 'sdc-hl', {
            scope: Parchment.Scope.INLINE,
            whitelist: HL_COLORS.map(c => c.key)
        }), true);
        highlightRegistered = true;
    }

    function buildEditorToolbar() {
        const bar = document.createElement('div');
        bar.className = 'sdc-rte-toolbar';
        const group = () => { const g = document.createElement('span'); g.className = 'ql-formats'; bar.appendChild(g); return g; };
        const button = (g, cls, title) => {
            const b = document.createElement('button');
            b.type = 'button'; // never submit the day form
            b.className = cls;
            b.title = title;
            b.setAttribute('aria-label', title);
            g.appendChild(b);
            return b;
        };
        const g1 = group();
        button(g1, 'ql-bold', 'Bold (Ctrl+B)');
        button(g1, 'ql-italic', 'Italic (Ctrl+I)');
        button(g1, 'ql-strike', 'Strikethrough');
        const g2 = group();
        g2.classList.add('sdc-hl-group');
        HL_COLORS.forEach((c, i) => {
            const b = button(g2, 'sdc-hl-btn', 'Highlight: ' + c.label + ' (Alt+' + (i + 1) + ')');
            b.dataset.color = c.key;
        });
        const clear = button(g2, 'sdc-hl-clear', 'No highlight (Alt+0)');
        clear.dataset.color = '';
        clear.textContent = '✕';
        return bar;
    }

    // Wraps one textarea in a Quill editor. `onType` runs whenever the user types.
    // Returns a small interface: getData / setData / updateSourceElement / destroy.
    function createEditor(textarea, onType) {
        registerHighlight();
        const wrap = document.createElement('div');
        wrap.className = 'sdc-rte';
        const bar = buildEditorToolbar();
        const box = document.createElement('div');
        wrap.appendChild(bar);
        wrap.appendChild(box);
        textarea.style.display = 'none';
        textarea.insertAdjacentElement('afterend', wrap);

        const quill = new window.Quill(box, {
            theme: 'snow',
            modules: { toolbar: bar },
            formats: EDITOR_FORMATS
        });

        function setHtml(html) {
            const delta = (html && String(html).trim()) ? quill.clipboard.convert({ html: String(html) }) : [];
            quill.setContents(delta, 'silent');
            quill.history.clear();
        }

        function getHtml() {
            if (!quill.getText().trim()) return '';
            // Quill 2.0.3 writes every space as &nbsp;, which would stop long
            // lines from wrapping in the day view – turn them back into spaces.
            // Empty lines keep a <br> so they still show as blank lines.
            return quill.getSemanticHTML()
                .replace(/&nbsp;/g, ' ')
                .replace(/<p><\/p>/g, '<p><br></p>');
        }

        setHtml(textarea.value);

        // Highlighting: with text selected, colour it (same colour again removes it);
        // with nothing selected, the next words you type come out in that colour.
        let lastRange = null;
        function applyHighlight(color) {
            const range = quill.getSelection() || lastRange;
            if (!range) return;
            if (range.length > 0) {
                let value = color || false;
                if (color && quill.getFormat(range.index, range.length).highlight === color) value = false;
                quill.formatText(range.index, range.length, 'highlight', value, 'user');
                quill.setSelection(range.index, range.length, 'silent');
            } else {
                quill.focus();
                quill.setSelection(range.index, 0, 'silent');
                quill.format('highlight', color || false, 'user');
            }
            syncSwatches();
        }

        const swatches = bar.querySelectorAll('.sdc-hl-btn, .sdc-hl-clear');
        swatches.forEach(b => {
            b.addEventListener('mousedown', e => e.preventDefault()); // keep the text selection
            b.addEventListener('click', () => applyHighlight(b.dataset.color));
        });
        function syncSwatches() {
            const range = quill.getSelection();
            const current = range ? (quill.getFormat(range).highlight || '') : '';
            swatches.forEach(b => b.classList.toggle('is-active', !!b.dataset.color && b.dataset.color === current));
        }

        // Alt+1…5 = colours, Alt+0 = no highlight. Keyed off the physical key, so
        // it works whatever character Alt would type; Ctrl+Alt (AltGr) is left alone.
        const shortcut = {};
        HL_COLORS.forEach((c, i) => { shortcut['Digit' + (i + 1)] = c.key; shortcut['Numpad' + (i + 1)] = c.key; });
        shortcut.Digit0 = ''; shortcut.Numpad0 = '';
        quill.root.addEventListener('keydown', e => {
            if (!e.altKey || e.ctrlKey || e.metaKey || !(e.code in shortcut)) return;
            e.preventDefault();
            e.stopPropagation();
            applyHighlight(shortcut[e.code]);
        });

        quill.on('selection-change', range => { if (range) lastRange = range; syncSwatches(); });
        quill.on('text-change', (delta, old, source) => {
            syncSwatches();
            if (source === 'user' && onType) onType();
        });

        return {
            quill: quill,
            getData: getHtml,
            setData: setHtml,
            updateSourceElement: () => { textarea.value = getHtml(); },
            destroy: () => {
                textarea.value = getHtml();
                wrap.remove();
                textarea.style.display = '';
                return Promise.resolve();
            }
        };
    }

    window.sdcEditor = { create: createEditor };
})();
