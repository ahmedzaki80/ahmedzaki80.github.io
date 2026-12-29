/* Assertions over the published antibiotic data and the calculator logic.
   Every test states what it protects. Failures are shown, never swallowed. */
(function () {
    'use strict';

    var results = [];
    function ok(name, cond, detail) { results.push({ name: name, pass: !!cond, detail: detail || '' }); }
    function eq(name, a, b) { ok(name, a === b, 'expected ' + b + ', got ' + a); }
    function close(name, a, b, tol) { ok(name, Math.abs(a - b) <= (tol == null ? 0.01 : tol), 'expected ' + b + ', got ' + a); }

    function walk(node, path, out) {
        if (node === null || typeof node !== 'object') return;
        if (Object.prototype.hasOwnProperty.call(node, 'status') && Object.prototype.hasOwnProperty.call(node, 'value')) {
            out.push({ path: path, node: node });
            return;
        }
        if (Array.isArray(node)) {
            node.forEach(function (v, i) { walk(v, path + '[' + i + ']', out); });
            return;
        }
        Object.keys(node).forEach(function (k) { walk(node[k], path ? path + '.' + k : k, out); });
    }

    function run(data) {
        // ---- data integrity ----
        ok('data loads', !!data && !!data.drugs, 'no data');
        if (!data || !data.drugs) return finish();

        eq('eleven records', (data.drug_order || []).length, 11);
        (data.drug_order || []).forEach(function (id) {
            var d = data.drugs[id];
            ok('record exists: ' + id, !!d);
            if (!d) return;
            eq(id + ': has id', d.id, id);
            ok(id + ': has generic name', !!d.generic_name);
            ok(id + ': has last verified date', /^\d{4}-\d{2}-\d{2}$/.test(d.last_verified || ''), d.last_verified);
            ok(id + ': has Egyptian products', (d.egyptian_products || []).length > 0);
            ok(id + ': institutional slot is empty', !!(d.renal && d.renal.institutional && d.renal.institutional.status === 'not_supplied'),
                'institutional slot must stay empty until a protocol is supplied');

            var fields = [];
            walk(d, '', fields);
            ok(id + ': has fields', fields.length > 0);

            // every verified field names a source that exists
            var missing = fields.filter(function (f) {
                if (f.node.status !== 'verified') return false;
                var src = f.node.source;
                if (!src) return true;
                var ids = Array.isArray(src) ? src : [src];
                return ids.some(function (s) { return !data.sources[s]; });
            });
            ok(id + ': every verified field has a resolvable source', missing.length === 0,
                missing.slice(0, 3).map(function (f) { return f.path; }).join(', '));

            // unverified fields must carry a note explaining what is missing
            var noNote = fields.filter(function (f) { return f.node.status === 'unverified' && !f.node.note; });
            ok(id + ': every unverified field explains itself', noNote.length === 0,
                noNote.slice(0, 3).map(function (f) { return f.path; }).join(', '));

            // no field may be verified with a null value
            var nullVerified = fields.filter(function (f) { return f.node.status === 'verified' && (f.node.value === null || f.node.value === undefined); });
            ok(id + ': no verified field is empty', nullVerified.length === 0,
                nullVerified.slice(0, 3).map(function (f) { return f.path; }).join(', '));
        });

        // ---- calculator support block ----
        (data.drug_order || []).forEach(function (id) {
            var c = data.drugs[id] && data.drugs[id].calc;
            ok(id + ': has calculator block', !!c);
            if (!c) return;
            ok(id + ': vial strengths are positive', c.vial_strengths.every(function (v) { return v > 0; }));
            ok(id + ': calculator source resolves', !!data.sources[c.source], c.source);
            if (c.reconstituted_concentration !== null) {
                ok(id + ': reconstituted concentration is positive', c.reconstituted_concentration > 0);
            }
            if (c.infusion_min !== null && c.infusion_max !== null) {
                ok(id + ': concentration range is ordered', c.infusion_min <= c.infusion_max);
            }
        });

        // ---- calculator logic ----
        var C = window.CalcCore;
        var r = C.ivPreparation({ dose: 1000, vialStrength: 500, reconstitutedConcentration: 50, finalVolume: 100, concentrationRange: { min: 1, max: 20 } });
        ok('iv: meropenem 1 g in 100 mL calculates', r.ok);
        close('iv: drug volume 20 mL', r.drugVolume, 20);
        eq('iv: two 500 mg vials', r.vials, 2);
        close('iv: diluent 80 mL', r.diluentVolume, 80);
        close('iv: final concentration 10 mg/mL', r.finalConcentration, 10);
        eq('iv: no warning inside the label range', r.warnings.length, 0);

        var r2 = C.ivPreparation({ dose: 3000, vialStrength: 500, reconstitutedConcentration: 50, finalVolume: 100, concentrationRange: { min: 1, max: 20 } });
        ok('iv: warns above the label concentration range', r2.ok && r2.warnings.length === 1, JSON.stringify(r2.warnings));
        var r2b = C.ivPreparation({ dose: 2000, vialStrength: 500, reconstitutedConcentration: 50, finalVolume: 100, concentrationRange: { min: 1, max: 20 } });
        ok('iv: does not warn exactly at the upper bound', r2b.ok && r2b.warnings.length === 0);

        var r3 = C.ivPreparation({ dose: 1000, vialStrength: 500, reconstitutedConcentration: 50, finalVolume: 10, concentrationRange: { min: 1, max: 20 } });
        ok('iv: refuses a final volume smaller than the drug volume', !r3.ok);

        var r4 = C.ivPreparation({ dose: 0, vialStrength: 500, reconstitutedConcentration: 50, finalVolume: 100 });
        ok('iv: refuses a zero dose', !r4.ok);
        var r5 = C.ivPreparation({ dose: 500, vialStrength: 500, reconstitutedConcentration: 0, finalVolume: 100 });
        ok('iv: refuses a zero concentration', !r5.ok);

        var c1 = C.creatinineClearance({ age: 60, weight: 70, serumCreatinine: 1.0, sex: 'male' });
        close('renal: Cockcroft-Gault male 60 y 70 kg SCr 1.0', c1.crcl, 77.78, 0.05);
        var c2 = C.creatinineClearance({ age: 60, weight: 70, serumCreatinine: 1.0, sex: 'female' });
        close('renal: female applies the 0.85 factor', c2.crcl, 66.11, 0.05);
        ok('renal: refuses a zero creatinine', !C.creatinineClearance({ age: 60, weight: 70, serumCreatinine: 0, sex: 'male' }).ok);
        ok('renal: warns in a child', C.creatinineClearance({ age: 8, weight: 25, serumCreatinine: 0.5, sex: 'male' }).warnings.length > 0);

        var i1 = C.infusionRate({ volume: 100, durationMinutes: 30 });
        close('rate: 100 mL over 30 min is 200 mL/h', i1.mlPerHour, 200, 0.001);
        var i2 = C.infusionRate({ volume: 100, durationMinutes: 60, dose: 1000 });
        close('rate: 1000 mg over 60 min is 1000 per hour', i2.dosePerHour, 1000, 0.001);
        var i3 = C.infusionRate({ volume: r.diluentVolume + r.drugVolume, durationMinutes: 30, dose: 1000 });
        close('rate: preparation volume of 100 mL over 30 min is 200 mL/h', i3.mlPerHour, 200, 0.001);
        close('rate: dose rate follows the same duration', i3.dosePerHour, 2000, 0.001);
        ok('rate: refuses a zero duration', !C.infusionRate({ volume: 100, durationMinutes: 0 }).ok);
        ok('rate: refuses a zero volume', !C.infusionRate({ volume: 0, durationMinutes: 30 }).ok);

        finish();
    }

    function finish() {
        var pass = results.filter(function (r) { return r.pass; }).length;
        var fail = results.length - pass;
        var summary = document.getElementById('tSummary');
        var counts = document.getElementById('tCounts');
        if (summary) {
            summary.textContent = fail === 0 ? 'All ' + pass + ' checks passed' : fail + ' of ' + results.length + ' checks failed';
            summary.className = fail === 0 ? 't-pass' : 't-fail';
        }
        if (counts) counts.textContent = ' ' + pass + ' passed, ' + fail + ' failed';
        var list = document.getElementById('tResults');
        if (list) {
            list.innerHTML = results.map(function (r) {
                return '<li class="' + (r.pass ? 't-pass' : 't-fail') + '">' + (r.pass ? 'PASS' : 'FAIL') + ' · ' +
                    r.name + (r.pass ? '' : ' — ' + r.detail) + '</li>';
            }).join('');
        }
        window.__testResults = results;
    }

    document.addEventListener('DOMContentLoaded', function () {
        fetch('/data/antibiotics.json').then(function (r) { return r.json(); })
            .then(run)
            .catch(function (e) {
                results.push({ name: 'data fetch', pass: false, detail: e.message });
                finish();
            });
    });
})();
