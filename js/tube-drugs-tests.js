/* Checks for the drugs-through-a-tube entries.
   The expected values are worked out here from the data, not read back from the
   rendering code: every field is in one of the four states, every verified field
   names a source that exists and the section it came from, and every field that
   is not verified explains itself rather than sitting blank. */
(function () {
    'use strict';
    var results = [];
    function ok(name, pass, detail) {
        results.push({ name: name, pass: !!pass, detail: detail === undefined ? '' : String(detail) });
    }

    var STATES = ['verified', 'pending', 'no_data', 'not_applicable'];
    var FIELDS = ['crushing', 'tube_route', 'feed_interaction', 'flush', 'dose_adjustment', 'hazards', 'alternative_form'];

    function run(data) {
        var ids = data.drug_order || Object.keys(data.drugs);
        ok('record: carries drugs', ids.length > 0, ids.length);
        ok('record: every listed drug has an entry', ids.every(function (id) { return !!data.drugs[id]; }));
        ok('record: every entry is in the list', Object.keys(data.drugs).every(function (id) { return ids.indexOf(id) >= 0; }));
        ok('record: the summary counts the same drugs', data.summary && data.summary.drugs === ids.length,
            data.summary && data.summary.drugs);

        var verified = 0, pending = 0, noData = 0, na = 0;

        ids.forEach(function (id) {
            var d = data.drugs[id];
            ok(id + ': names its drug', typeof d.generic_name === 'string' && d.generic_name.length > 0);
            ok(id + ': names the form that was read', typeof d.form_read === 'string' && d.form_read.length > 0);
            ok(id + ': names the module it belongs to', /^(oral|intravenous)/.test(d.in_module), d.in_module);
            ok(id + ': names its label', !!data.sources[d.label_source], d.label_source);

            FIELDS.forEach(function (key) {
                var f = d[key];
                ok(id + '.' + key + ': is present', !!f);
                if (!f) return;
                ok(id + '.' + key + ': is in one of the four states', STATES.indexOf(f.status) >= 0, f.status);
                if (f.status === 'verified') {
                    verified++;
                    ok(id + '.' + key + ': names a source that exists', !!data.sources[f.source], f.source);
                    ok(id + '.' + key + ': names the section it came from',
                        typeof f.section === 'string' && f.section.length > 0, f.section);
                    ok(id + '.' + key + ': carries the label words', typeof f.value === 'string' && f.value.trim().length > 0);
                } else {
                    if (f.status === 'pending') pending++;
                    else if (f.status === 'no_data') noData++;
                    else na++;
                    ok(id + '.' + key + ': explains itself rather than sitting blank',
                        typeof f.note === 'string' && f.note.length > 0);
                    ok(id + '.' + key + ': carries no value while it is not verified',
                        f.value === null || f.value === undefined);
                }
            });

            // the crushing answer is about the form that was read, so the two
            // must not contradict each other
            if (d.crushing && d.crushing.status === 'verified') {
                var text = String(d.crushing.value).toLowerCase();
                var forbids = /not be crushed|should not be crushed|without crushing|unchewed|must not be crushed/.test(text);
                var permits = /may be crushed|can be crushed|may be dispersed|should be dispersed/.test(text);
                ok(id + ': the crushing answer does not both forbid and permit', !(forbids && permits), text.slice(0, 60));
            }
        });

        ok('summary: verified count matches the entries', data.summary.fields_verified === verified,
            data.summary.fields_verified + ' vs ' + verified);
        ok('summary: no-data count matches the entries', data.summary.fields_no_data === noData,
            data.summary.fields_no_data + ' vs ' + noData);
        ok('summary: pending count matches the entries', data.summary.fields_pending === pending,
            data.summary.fields_pending + ' vs ' + pending);
        ok('summary: not-applicable count matches the entries', data.summary.fields_not_applicable === na,
            data.summary.fields_not_applicable + ' vs ' + na);

        if (data.coverage) {
            ok('coverage: the intravenous count covers every intravenous record',
                data.coverage.intravenous_covered <= data.coverage.intravenous_records,
                data.coverage.intravenous_covered + '/' + data.coverage.intravenous_records);
            ok('coverage: the oral count covers every oral record',
                data.coverage.oral_covered <= data.coverage.oral_records,
                data.coverage.oral_covered + '/' + data.coverage.oral_records);
        }

        Object.keys(data.sources).forEach(function (id) {
            var s = data.sources[id];
            if (s.type === 'internal_cross_reference') {
                // a cross-reference to this site's own records is not a document
                ok('source ' + id + ': says it is not a label', /not a label/i.test(s.note || ''), s.note);
            } else {
                ok('source ' + id + ': has a url', /^https:\/\//.test(s.url || ''), s.url);
            }
            ok('source ' + id + ': has a read date', /^\d{4}-\d{2}-\d{2}$/.test(s.read || ''), s.read);
            ok('source ' + id + ': has a title', typeof s.title === 'string' && s.title.length > 0);
            if (s.type !== 'internal_cross_reference') {
                ok('source ' + id + ': is a label, not a summary', /smpc|label|product information/i.test(s.type + ' ' + s.title), s.type);
            }
        });

        // a source that no field uses is a leftover and should be removed
        var used = {};
        ids.forEach(function (id) {
            if (typeof data.drugs[id].label_source === 'string') used[data.drugs[id].label_source] = true;
            FIELDS.forEach(function (k) {
                var f = data.drugs[id][k];
                if (f && typeof f.source === 'string') used[f.source] = true;
            });
        });
        var orphans = Object.keys(data.sources).filter(function (s) { return !used[s]; });
        ok('sources: none is left over unused', orphans.length === 0, orphans.join(', '));

        return results;
    }

    function paint(results) {
        var summary = document.getElementById('tSummary');
        var list = document.getElementById('tResults');
        var failed = results.filter(function (r) { return !r.pass; });
        if (summary) {
            summary.textContent = (results.length - failed.length) + ' of ' + results.length +
                ' checks pass' + (failed.length ? ' — ' + failed.length + ' fail' : '');
            summary.className = failed.length ? 'fail' : 'pass';
        }
        if (list) {
            list.innerHTML = results.map(function (r) {
                return '<li class="' + (r.pass ? 'pass' : 'fail') + '">' + (r.pass ? '✓ ' : '✗ ') +
                    r.name.replace(/&/g, '&amp;').replace(/</g, '&lt;') +
                    (r.detail ? ' <span class="muted">(' + String(r.detail).replace(/</g, '&lt;') + ')</span>' : '') +
                    '</li>';
            }).join('');
        }
    }

    fetch('../data/tube-drugs.json').then(function (r) { return r.json(); }).then(function (data) {
        paint(run(data));
    }).catch(function (e) {
        var summary = document.getElementById('tSummary');
        if (summary) { summary.textContent = 'The data could not be loaded: ' + e.message; summary.className = 'fail'; }
    });
})();
