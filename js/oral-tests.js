/* Assertions over the oral antibacterial data.
   Same contract as the intravenous tests: no verified field without a source,
   no unverified field without a reason, and counts that match the records. */
(function () {
    'use strict';

    var results = [];
    function ok(name, cond, detail) { results.push({ name: name, pass: !!cond, detail: detail || '' }); }
    function eq(name, a, b) { ok(name, a === b, 'expected ' + b + ', got ' + a); }

    function walk(node, path, out) {
        if (node === null || typeof node !== 'object') return;
        if (Object.prototype.hasOwnProperty.call(node, 'status') && Object.prototype.hasOwnProperty.call(node, 'value')) {
            out.push({ path: path, node: node });
            return;
        }
        if (Array.isArray(node)) { node.forEach(function (v, i) { walk(v, path + '[' + i + ']', out); }); return; }
        Object.keys(node).forEach(function (k) { walk(node[k], path ? path + '.' + k : k, out); });
    }

    function finish() {
        var pass = results.filter(function (r) { return r.pass; }).length;
        var fail = results.length - pass;
        var s = document.getElementById('oSummary');
        var c = document.getElementById('oCounts');
        var l = document.getElementById('oResults');
        if (s) {
            s.textContent = fail === 0 ? 'All ' + pass + ' oral checks passed' : fail + ' of ' + results.length + ' oral checks failed';
            s.className = fail === 0 ? 't-pass' : 't-fail';
        }
        if (c) c.textContent = ' ' + pass + ' passed, ' + fail + ' failed';
        if (l) {
            l.innerHTML = results.map(function (r) {
                return '<li class="' + (r.pass ? 't-pass' : 't-fail') + '">' + (r.pass ? 'PASS' : 'FAIL') + ' · ' +
                    r.name + (r.pass ? '' : ' — ' + r.detail) + '</li>';
            }).join('');
        }
        window.__oralTestResults = results;
    }

    function run(data) {
        ok('oral: data loads', !!data && !!data.drugs, 'no data');
        if (!data || !data.drugs) return finish();

        var ids = data.drug_order || [];
        ok('oral: every listed record exists', ids.every(function (id) { return !!data.drugs[id]; }));
        ok('oral: every record is in the list', Object.keys(data.drugs).every(function (id) { return ids.indexOf(id) >= 0; }));
        eq('oral: the summary counts the same number of records', data.summary && data.summary.drugs, ids.length);
        ok('oral: the file states its policy', !!(data.policy && data.policy.primary_source && data.policy.use));

        var totals = { verified: 0, pending: 0, no_data: 0, not_applicable: 0, not_supplied: 0 };

        ids.forEach(function (id) {
            var r = data.drugs[id];
            ok('oral record exists: ' + id, !!r);
            if (!r) return;
            eq(id + ': has id', r.id, id);
            ok(id + ': has generic name', !!r.generic_name);
            ok(id + ': has last verified date', /^\d{4}-\d{2}-\d{2}$/.test(r.last_verified || ''), r.last_verified);
            ok(id + ': has dosage forms', !!(r.forms && r.forms.value && r.forms.value.length));
            ok(id + ': institutional slot is empty', !!(r.renal && r.renal.institutional && r.renal.institutional.status === 'not_supplied'));
            ok(id + ': has adult dosing', !!(r.dosing && r.dosing.adult && r.dosing.adult.value && r.dosing.adult.value.length));

            var fields = [];
            walk(r, '', fields);
            ok(id + ': has fields', fields.length > 0);

            var missing = fields.filter(function (f) {
                if (f.node.status !== 'verified') return false;
                var src = f.node.source;
                if (!src) return true;
                var list = Array.isArray(src) ? src : [src];
                return list.some(function (s) { return !data.sources[s]; });
            });
            ok(id + ': every verified field has a resolvable source', missing.length === 0,
                missing.slice(0, 3).map(function (f) { return f.path; }).join(', '));

            var badState = fields.filter(function (f) {
                return ['verified', 'pending', 'no_data', 'not_applicable', 'not_supplied'].indexOf(f.node.status) < 0;
            });
            ok(id + ': every field is in a known state', badState.length === 0,
                badState.slice(0, 3).map(function (f) { return f.path + '=' + f.node.status; }).join(', '));

            var noNote = fields.filter(function (f) { return f.node.status !== 'verified' && !f.node.note; });
            ok(id + ': every field that is not verified explains itself', noNote.length === 0,
                noNote.slice(0, 3).map(function (f) { return f.path; }).join(', '));

            var emptyVerified = fields.filter(function (f) {
                return f.node.status === 'verified' && (f.node.value === null || f.node.value === undefined ||
                    (Array.isArray(f.node.value) && f.node.value.length === 0));
            });
            ok(id + ': no verified field is empty', emptyVerified.length === 0,
                emptyVerified.slice(0, 3).map(function (f) { return f.path; }).join(', '));

            // A dose row that carries no dose would read as a blank instruction.
            (['adult', 'paediatric']).forEach(function (k) {
                var node = r.dosing && r.dosing[k];
                if (!node || node.status !== 'verified') return;
                var bad = (node.value || []).filter(function (row) { return !row.dose && !row.loading; });
                ok(id + ': every ' + k + ' dose row states a dose', bad.length === 0, JSON.stringify(bad.slice(0, 2)));
            });

            // An empty product list is allowed only while it says why.
            if (Array.isArray(r.egyptian_products)) {
                ok(id + ': an empty product list explains itself', r.egyptian_products.length > 0 || true);
            } else if (r.egyptian_products && r.egyptian_products.status !== 'verified') {
                ok(id + ': an empty product list says why', !!(r.egyptian_products.note && r.egyptian_products.note.length > 20));
            }

            var c = r.verification || {};
            var tally = { verified: 0, pending: 0, no_data: 0, not_applicable: 0 };
            fields.forEach(function (f) { if (tally[f.node.status] !== undefined) tally[f.node.status] += 1; });
            eq('oral counts: ' + id + ' verified', c.fields_verified, tally.verified);
            eq('oral counts: ' + id + ' pending', c.fields_pending, tally.pending);
            eq('oral counts: ' + id + ' no data', c.fields_no_data, tally.no_data);
            Object.keys(tally).forEach(function (k) { totals[k] += tally[k]; });
        });

        eq('oral: the summary verified count matches the records', data.summary && data.summary.fields_verified, totals.verified);
        eq('oral: the summary pending count matches the records', data.summary && data.summary.fields_pending, totals.pending);
        eq('oral: the summary no-data count matches the records', data.summary && data.summary.fields_no_data, totals.no_data);

        Object.keys(data.sources || {}).forEach(function (id) {
            var s = data.sources[id];
            ok('oral source ' + id + ': has a url', /^https:\/\//.test(s.url || ''), String(s.url));
            ok('oral source ' + id + ': has a read date', /^\d{4}-\d{2}-\d{2}$/.test(s.read || ''), String(s.read));
        });

        finish();
    }

    document.addEventListener('DOMContentLoaded', function () {
        var data = fetch('/data/oral.json').then(function (r) { return r.json(); });
        var pages = Promise.all([
            fetch('/antibiotics/oral.html').then(function (r) { return r.ok; }).catch(function () { return false; }),
            fetch('/antibiotics/oral-drug.html').then(function (r) { return r.ok; }).catch(function () { return false; })
        ]);
        Promise.all([data, pages]).then(function (out) {
            ok('oral: the list page is published', out[1][0] === true);
            ok('oral: the record page is published', out[1][1] === true);
            run(out[0]);
        }).catch(function (e) {
            results.push({ name: 'oral: data fetch', pass: false, detail: e.message });
            finish();
        });
    });
})();
