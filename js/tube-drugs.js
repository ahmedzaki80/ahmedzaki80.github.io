/* Drugs through a feeding tube: the comparison table and the per-drug entries.
   Renders what the record carries and marks what the label does not state. */
(function () {
    'use strict';

    var DATA_URL = '../data/tube-drugs.json';

    var LABELS = {
        crushing: 'Crushing, opening or dispersing',
        tube_route: 'Administration through a tube',
        feed_interaction: 'Binding to, or interaction with, enteral feed',
        flush: 'Water flush',
        dose_adjustment: 'Dose adjustment for tube administration',
        hazards: 'Hazards the label names',
        alternative_form: 'A form the module records that may suit better',
        in_module: 'Record in',
        form_read: 'Form read'
    };

    var ORDER = ['crushing', 'tube_route', 'feed_interaction', 'flush', 'dose_adjustment', 'hazards', 'alternative_form'];

    var STATE_META = {
        pending: { tag: 'tag-warn', label: 'Data pending verification' },
        no_data: { tag: 'tag-neutral', label: 'The label does not state it' },
        not_applicable: { tag: 'tag-muted', label: 'Not applicable' }
    };

    function esc(v) {
        return String(v === undefined || v === null ? '' : v)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function label(k) {
        return LABELS[k] || k.replace(/_/g, ' ').replace(/^./, function (c) { return c.toUpperCase(); });
    }

    function isField(o) {
        return o && typeof o === 'object' && !Array.isArray(o) &&
            Object.prototype.hasOwnProperty.call(o, 'status') &&
            Object.prototype.hasOwnProperty.call(o, 'value');
    }

    function sourceNote(id, data) {
        var s = (data.sources || {})[id];
        if (!s) return '';
        return '<p class="field-note">Source: ' + esc(s.title) + (s.revision ? ', ' + esc(s.revision) : '') +
            (s.read ? '; read ' + esc(s.read) : '') + '.</p>';
    }

    function renderField(key, f, data) {
        if (!isField(f)) return '';
        var title = '<div class="field-title">' + esc(label(key));
        if (f.status === 'verified') {
            return '<div class="field">' + title + '</div>' +
                '<p>' + esc(f.value) + '</p>' +
                (f.note ? '<p class="field-note">' + esc(f.note) + '</p>' : '') +
                (typeof f.source === 'string' ? sourceNote(f.source, data) : '') + '</div>';
        }
        if (f.status === 'verified' && f.source === 'module-cross-reference') {
            return '<div class="field">' + title +
                '<span class="tag tag-plan">Cross-reference, not the label</span></div>' +
                '<p>' + esc(f.value) + '</p>' +
                '<p class="field-note">' + esc((data.sources[f.source] || {}).note || '') + '</p></div>';
        }
        var st = STATE_META[f.status] || STATE_META.pending;
        return '<div class="field state-pending">' + title +
            '<span class="tag ' + st.tag + '">' + st.label + '</span></div>' +
            '<p>' + esc(f.note || 'Not stated.') + '</p></div>';
    }

    /* One short answer per drug for the table: what the label says it will and
       will not allow, in the field's own words, trimmed to the first sentence. */
    function shortAnswer(f) {
        if (!isField(f)) return '—';
        if (f.status !== 'verified') return 'The label does not state it';
        var v = String(f.value);
        var cut = v.split(/(?<=\.)\s/)[0];
        return cut.length > 120 ? cut.slice(0, 117) + '…' : cut;
    }

    function renderTable(data) {
        var host = document.getElementById('tubeTable');
        if (!host) return;
        var ids = data.drug_order || Object.keys(data.drugs);
        var head = '<tr><th scope="col">Drug</th><th scope="col">Crushing or opening</th>' +
            '<th scope="col">Through a tube</th><th scope="col">With feed</th></tr>';
        var body = ids.map(function (id) {
            var d = data.drugs[id];
            return '<tr><th scope="row"><a href="#drug-' + esc(id) + '">' + esc(d.generic_name) + '</a></th>' +
                '<td data-label="Crushing or opening">' + esc(shortAnswer(d.crushing)) + '</td>' +
                '<td data-label="Through a tube">' + esc(shortAnswer(d.tube_route)) + '</td>' +
                '<td data-label="With feed">' + esc(shortAnswer(d.feed_interaction)) + '</td></tr>';
        }).join('');
        host.innerHTML = '<div class="table-wrap"><table class="rec-table rec-table--compare">' +
            '<thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>';
    }

    function renderCards(data) {
        var host = document.getElementById('tubeCards');
        if (!host) return;
        var ids = data.drug_order || Object.keys(data.drugs);
        host.innerHTML = ids.map(function (id) {
            var d = data.drugs[id];
            var body = ORDER.map(function (k) { return renderField(k, d[k], data); }).join('');
            return '<section class="rec-section" id="drug-' + esc(id) + '">' +
                '<h2>' + esc(d.generic_name) + '</h2>' +
                '<p class="muted">' + esc(d.form_read) + ' · from the ' + esc(d.in_module) + ' module</p>' +
                body + '</section>';
        }).join('');
    }

    function renderCounts(data) {
        var host = document.getElementById('tubeCounts');
        if (!host || !data.summary) return;
        var s = data.summary;
        var cov = data.coverage;
        var coverage = '';
        if (cov) {
            coverage = ' That is ' + cov.intravenous_covered + ' of the ' + cov.intravenous_records +
                ' intravenous records and ' + cov.oral_covered + ' of the ' + cov.oral_records +
                ' oral records' + (cov.intravenous_covered === cov.intravenous_records && cov.oral_covered === cov.oral_records
                    ? ', so the section covers the whole module.' : ', so part of the module is still to come.');
        }
        host.textContent = s.drugs + (s.drugs === 1 ? ' drug is' : ' drugs are') + ' recorded: ' +
            s.fields_verified + ' fields the label states, ' +
            s.fields_no_data + ' where the label read says nothing on the point' +
            (s.fields_pending ? ', ' + s.fields_pending + ' still open because the part of the label that would carry them was not in the document read here' : '') +
            (s.fields_not_applicable ? ', ' + s.fields_not_applicable + ' not applicable (an infusion has no solid form to crush)' : '') + '.' +
            coverage;
    }

    function boot() {
        fetch(DATA_URL).then(function (r) { return r.json(); }).then(function (data) {
            renderCounts(data);
            renderTable(data);
            renderCards(data);
        }).catch(function (e) {
            var host = document.getElementById('tubeCards');
            if (host) host.innerHTML = '<p class="muted">The tube data could not be loaded: ' + esc(e.message) + '</p>';
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
