/* Oral antibacterials: list, search and record rendering.
   Same rule as the intravenous module: render what the record carries, and mark
   anything that is not verified rather than leaving it looking blank. */
(function () {
    'use strict';

    var DATA_URL = '../data/oral.json';

    var LABELS = {
        atc: 'ATC code',
        drug_class: 'Drug class',
        forms: 'Dosage forms and strengths in Egypt',
        indications: 'Indications',
        dosing: 'Dosing',
        adult: 'Adults',
        paediatric: 'Children',
        renal: 'Renal dose adjustment',
        label: 'Label',
        institutional: 'Institutional protocol',
        administration: 'Administration',
        food: 'Food',
        method: 'Method',
        interactions: 'Interactions',
        stability: 'Storage',
        shelf_life: 'Shelf life',
        storage: 'Storage conditions',
        egyptian_products: 'Egyptian products',
        indication: 'Indication',
        dose: 'Dose',
        interval: 'Interval',
        group: 'Group',
        creatinine_clearance_ml_min: 'Creatinine clearance (mL/min)',
        generic_name: 'Generic name',
        route: 'Route'
    };

    var SECTION_ORDER = ['forms', 'indications', 'dosing', 'renal', 'administration',
        'interactions', 'stability', 'egyptian_products'];

    var STATE_META = {
        pending: { tag: 'tag-warn', label: 'Data pending verification' },
        no_data: { tag: 'tag-neutral', label: 'No available data' },
        not_applicable: { tag: 'tag-muted', label: 'Not applicable' },
        not_supplied: { tag: 'tag-muted', label: 'Not supplied' }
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

    function renderTable(rs) {
        if (!rs.length) return '';
        var keys = [];
        rs.forEach(function (r) { Object.keys(r).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); }); });
        keys = keys.filter(function (k) {
            return rs.some(function (r) { return r[k] !== null && r[k] !== undefined && r[k] !== ''; });
        });
        var head = keys.map(function (k) { return '<th>' + esc(label(k)) + '</th>'; }).join('');
        var body = rs.map(function (r) {
            return '<tr>' + keys.map(function (k) {
                var v = r[k];
                if (v === null || v === undefined) return '<td class="muted">—</td>';
                return '<td data-label="' + esc(label(k)) + '">' + esc(v) + '</td>';
            }).join('') + '</tr>';
        }).join('');
        return '<div class="table-wrap"><table class="rec-table"><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div>';
    }

    function renderValue(v) {
        if (Array.isArray(v)) {
            if (!v.length) return '';
            if (typeof v[0] === 'object' && v[0] !== null) return renderTable(v);
            return '<ul class="plain">' + v.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
        }
        if (v === null || v === undefined || v === '') return '';
        return '<p>' + esc(v) + '</p>';
    }

    function sourceNote(id, data) {
        var s = (data.sources || {})[id];
        if (!s) return '';
        return '<p class="field-note">Source: ' + esc(s.title) + (s.read ? ', read ' + esc(s.read) : '') + '.</p>';
    }

    function renderField(key, field, data) {
        if (field === null || field === undefined) return '';
        if (!isField(field)) {
            var plain = renderValue(field);
            if (!plain) return '';
            return '<div class="field"><div class="field-title">' + esc(label(key)) + '</div>' + plain + '</div>';
        }
        if (field.status !== 'verified') {
            var st = STATE_META[field.status] || STATE_META.pending;
            return '<div class="field state-pending">' +
                '<div class="field-title">' + esc(label(key)) + '<span class="tag ' + st.tag + '">' + st.label + '</span></div>' +
                '<p>' + esc(field.note || 'Not verified.') + '</p></div>';
        }
        var body = renderValue(field.value);
        if (!body) return '';
        return '<div class="field">' +
            '<div class="field-title">' + esc(label(key)) + '</div>' + body +
            (field.note ? '<p class="field-note">' + esc(field.note) + '</p>' : '') +
            (typeof field.source === 'string' ? sourceNote(field.source, data) : '') +
            '</div>';
    }

    function renderRecord(rec, data) {
        var out = '<h1>' + esc(rec.generic_name) + '</h1>' +
            '<p class="lead">' + esc(rec.drug_class && rec.drug_class.value ? rec.drug_class.value : '') +
            (rec.atc && rec.atc.value ? ' · ATC ' + esc(rec.atc.value) : '') + '</p>' +
            '<p class="muted">Last verified ' + esc(rec.last_verified) + '. Every figure names the document it came from.</p>';
        SECTION_ORDER.forEach(function (key) {
            var node = rec[key];
            if (!node) return;
            var inner = '';
            if (isField(node)) {
                // A section that holds one field is rendered under the section heading
                // itself, so the same title is not printed twice.
                if (node.status === 'verified') {
                    inner = renderValue(node.value) +
                        (node.note ? '<p class="field-note">' + esc(node.note) + '</p>' : '') +
                        (typeof node.source === 'string' ? sourceNote(node.source, data) : '');
                } else {
                    var st = STATE_META[node.status] || STATE_META.pending;
                    inner = '<div class="field state-pending"><div class="field-title">' +
                        '<span class="tag ' + st.tag + '">' + st.label + '</span></div><p>' +
                        esc(node.note || 'Not verified.') + '</p></div>';
                }
            } else {
                inner = Object.keys(node).map(function (k) { return renderField(k, node[k], data); }).join('');
            }
            if (inner) out += '<section class="rec-section"><h2>' + esc(label(key)) + '</h2>' + inner + '</section>';
        });
        return out;
    }

    function renderList(data) {
        var list = document.getElementById('oralList');
        var count = document.getElementById('oralCount');
        var input = document.getElementById('oralSearch');
        if (!list) return;
        var ids = data.drug_order || Object.keys(data.drugs);

        // Every count on the page comes from the data, so a fixed number in the
        // copy can never fall out of step with the records.
        var banner = document.getElementById('oralBannerCounts');
        if (banner && data.summary) {
            var sm = data.summary;
            banner.textContent = sm.drugs + (sm.drugs === 1 ? ' record is' : ' records are') +
                ' published: ' + sm.fields_verified + ' fields verified from a named document, ' +
                sm.fields_pending + ' still marked pending' +
                (sm.fields_no_data ? ', ' + sm.fields_no_data + ' with no data in the source' : '') + '.';
        }

        function draw(q) {
            q = (q || '').trim().toLowerCase();
            var shown = ids.filter(function (id) {
                var r = data.drugs[id];
                return !q || (r.generic_name + ' ' + id).toLowerCase().indexOf(q) >= 0;
            });
            list.innerHTML = shown.map(function (id) {
                var r = data.drugs[id];
                return '<li><a href="/antibiotics/oral-drug.html?id=' + encodeURIComponent(id) + '">' +
                    esc(r.generic_name) + '</a> <span class="muted">' +
                    esc(r.drug_class && r.drug_class.value ? r.drug_class.value : '') + '</span></li>';
            }).join('');
            if (count) count.textContent = shown.length + ' of ' + ids.length + ' oral records';
        }
        draw('');
        if (input) input.addEventListener('input', function () { draw(input.value); });
    }

    function boot() {
        fetch(DATA_URL).then(function (r) { return r.json(); }).then(function (data) {
            var rec = document.getElementById('oralRecord');
            if (rec) {
                var id = new URLSearchParams(location.search).get('id');
                var record = data.drugs[id];
                if (!record) {
                    rec.innerHTML = '<h1>Record not found</h1><p>The record <code>' + esc(id || '') +
                        '</code> is not in the oral module. <a href="/antibiotics/oral.html">See the list</a>.</p>';
                    return;
                }
                rec.innerHTML = renderRecord(record, data);
                document.title = record.generic_name + ' — oral — MedInfo';
            }
            renderList(data);
        }).catch(function (e) {
            var rec = document.getElementById('oralRecord');
            if (rec) rec.innerHTML = '<p class="muted">The oral data could not be loaded: ' + esc(e.message) + '</p>';
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
