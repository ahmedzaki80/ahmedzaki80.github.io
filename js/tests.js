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

    function run(data, labelPageOk) {
        // ---- data integrity ----
        ok('data loads', !!data && !!data.drugs, 'no data');
        if (!data || !data.drugs) return finish();

        ok('the published list has records behind every entry', (data.drug_order || []).every(function (id) { return !!data.drugs[id]; }));
        ok('every record is in the published list', Object.keys(data.drugs).every(function (id) { return (data.drug_order || []).indexOf(id) >= 0; }),
            Object.keys(data.drugs).filter(function (id) { return (data.drug_order || []).indexOf(id) < 0; }).join(', '));
        eq('the summary counts the same number of drugs', data.summary && data.summary.drugs, (data.drug_order || []).length);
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

            // every field is in one of the four states, and every field that is
            // not verified must say why it is empty
            var STATES = ['verified', 'pending', 'no_data', 'not_applicable', 'not_supplied'];
            var badState = fields.filter(function (f) { return STATES.indexOf(f.node.status) < 0; });
            ok(id + ': every field is in one of the four states', badState.length === 0,
                JSON.stringify(badState.slice(0, 3).map(function (f) { return f.path + '=' + f.node.status; })));
            var noNote = fields.filter(function (f) { return f.node.status !== 'verified' && !f.node.note; });
            ok(id + ': every field that is not verified explains itself', noNote.length === 0,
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

        // Egyptian products: every row carries its provenance and no junk fields.
        (function () {
            var allowedAvail = ['Available', 'Unavailable', 'Availability unknown'];
            Object.keys(data.drugs).forEach(function (id) {
                var prods = data.drugs[id].egyptian_products || [];
                var seen = {};
                prods.forEach(function (p, i) {
                    var tag = 'products: ' + id + ' row ' + i;
                    ok(tag + ' has a name', !!p.name);
                    ok(tag + ' has an arabic name', !!p.name_ar);
                    ok(tag + ' names a source that exists', !!data.sources[p.source], p.source);
                    ok(tag + ' availability is one of the three recorded states', allowedAvail.indexOf(p.availability) >= 0, p.availability);
                    ok(tag + ' price is null or a positive number', p.price_egp === null || parseFloat(p.price_egp) > 0, String(p.price_egp));
                    ok(tag + ' manufacturer is null or a name, never a pack size',
                        p.manufacturer === null || (typeof p.manufacturer === 'string' && !/^\d+\s*(amps|ampoules)/i.test(p.manufacturer)),
                        String(p.manufacturer));
                    var key = (p.name + '|' + (p.manufacturer || '') + '|' + p.price_egp).toLowerCase();
                    ok(tag + ' is not an exact duplicate', !seen[key], p.name);
                    seen[key] = true;
                });
            });
        })();

        // Where a value belongs to one manufacturer's product and not another's,
        // every line must name its own product and its own document.
        (function () {
            var found = 0;
            Object.keys(data.drugs).forEach(function (id) {
                (function walk(node, path) {
                    if (!node || typeof node !== 'object') return;
                    if (Array.isArray(node)) { node.forEach(function (x) { walk(x, path); }); return; }
                    if (Array.isArray(node.by_product)) {
                        found += 1;
                        var tag = 'per product: ' + id + '.' + path;
                        ok(tag + ' lists more than one product', node.by_product.length > 1, String(node.by_product.length));
                        var names = {};
                        node.by_product.forEach(function (p, i) {
                            var t = tag + ' line ' + (i + 1);
                            ok(t + ' names its product', typeof p.product === 'string' && p.product.length > 0, String(p.product));
                            ok(t + ' names its manufacturer', typeof p.manufacturer === 'string' && p.manufacturer.length > 0, String(p.manufacturer));
                            ok(t + ' names a document that exists', !!data.sources[p.source], String(p.source));
                            ok(t + ' states what that product says', typeof p.value === 'string' && p.value.length > 0, String(p.value));
                            names[p.product + '|' + p.manufacturer] = true;
                        });
                        // Two lines may share a generic name, but never a manufacturer as well:
                        // that would be the same product stated twice.
                        ok(tag + ' does not repeat one product', Object.keys(names).length === node.by_product.length, Object.keys(names).join(', '));
                    }
                    Object.keys(node).forEach(function (k) { walk(node[k], path ? path + '.' + k : k); });
                })(data.drugs[id], '');
            });
            ok('per product: the record carries per-product values', found >= 9, String(found));
        })();

        // Every document a per-product line points at names its holder and its read date,
        // so a reader can tell which company's leaflet the figure came from.
        (function () {
            var ids = {};
            Object.keys(data.drugs).forEach(function (id) {
                (function walk(node) {
                    if (!node || typeof node !== 'object') return;
                    if (Array.isArray(node)) { node.forEach(walk); return; }
                    (node.by_product || []).forEach(function (p) { ids[p.source] = true; });
                    Object.keys(node).forEach(function (k) { if (k !== 'by_product') walk(node[k]); });
                })(data.drugs[id]);
            });
            Object.keys(ids).forEach(function (id) {
                var s = data.sources[id];
                if (!s) return;
                ok('per-product source ' + id + ': names its holder', typeof s.holder === 'string' && s.holder.length > 0, String(s.holder));
                ok('per-product source ' + id + ': has a url', /^https:\/\//.test(s.url || ''), String(s.url));
                ok('per-product source ' + id + ': has a read date', /^\d{4}-\d{2}-\d{2}$/.test(s.read || ''), String(s.read));
            });
        })();

        // Y-site compatibility is held as results from one named database, one row per study,
        // and the summary counts on each field are recomputed here from the rows themselves.
        (function () {
            var allNames = Object.keys(data.drugs).map(function (k) { return data.drugs[k].generic_name; });
            ok('y-site: the database is a source in the record', !!data.sources.stabilis, 'stabilis');
            ok('y-site: the database source has a url and a read date',
                /^https:\/\//.test((data.sources.stabilis || {}).url || '') && /^\d{4}-\d{2}-\d{2}$/.test((data.sources.stabilis || {}).read || ''));
            Object.keys(data.drugs).forEach(function (id) {
                var dr = data.drugs[id];
                var f = (dr.compatibility || {}).y_site;
                var tag = 'y-site ' + id;
                if (!f) { ok(tag + ': present', false); return; }
                if (f.status === 'no_data') {
                    // The database has no entry for this drug; the field must say so rather than sit empty.
                    ok(tag + ': says the database holds no entry', typeof f.note === 'string' && /no entry/i.test(f.note), String(f.note));
                    return;
                }
                ok(tag + ': is verified from the database', f.status === 'verified' && f.source === 'stabilis', f.status + '/' + f.source);
                var studies = f.studies || [];
                ok(tag + ': carries results', studies.length > 0, String(studies.length));
                var citedIds = {};
                (f.citations || []).forEach(function (c) {
                    ok(tag + ': citation ' + c.record + ' names its record and its text',
                        !!c.record && typeof c.citation === 'string' && c.citation.length > 0, String(c.record));
                    citedIds[c.record] = true;
                });
                var comp = 0, others = {};
                studies.forEach(function (s, i) {
                    var t = tag + ' row ' + (i + 1);
                    ok(t + ': names another drug', allNames.indexOf(s.other_drug) >= 0 && s.other_drug !== dr.generic_name, String(s.other_drug));
                    ok(t + ': gives a result', /^(Compatible|Incompatible)/.test(s.y_site_result || ''), String(s.y_site_result));
                    ok(t + ': names the study it came from', typeof s.reference === 'string' && s.reference.length > 0, String(s.reference));
                    ok(t + ': a concentration is a number when present',
                        s.this_concentration === null || /^[<>]?\s*[\d.]+/.test(s.this_concentration), String(s.this_concentration));
                    ok(t + ': carries a short reference for the table', typeof s.reference_short === 'string' && s.reference_short.length > 0, String(s.reference_short));
                    (s.stabilis_bibliography || []).forEach(function (r) {
                        ok(t + ': its record ' + r + ' has a citation listed', citedIds[r] === true, String(r));
                    });
                    if (s.y_site_result.indexOf('Compatible') === 0) comp += 1;
                    others[s.other_drug] = true;
                });
                var cov = f.coverage || {};
                ok(tag + ': the stated number of results matches the rows', cov.entries === studies.length, cov.entries + ' vs ' + studies.length);
                ok(tag + ': the stated compatible count matches the rows', cov.compatible === comp, cov.compatible + ' vs ' + comp);
                ok(tag + ': the stated incompatible count matches the rows', cov.incompatible === studies.length - comp, String(cov.incompatible));
                ok(tag + ': the stated number of pairs matches the rows', cov.pairs_with_data === Object.keys(others).length, cov.pairs_with_data + ' vs ' + Object.keys(others).length);
                var without = cov.pairs_without_data || [];
                var expectedWithout = allNames.filter(function (n) { return n !== dr.generic_name && !others[n]; }).sort();
                ok(tag + ': the pairs without a study are exactly the ones missing from the rows',
                    JSON.stringify(without.slice().sort()) === JSON.stringify(expectedWithout), JSON.stringify(without));
                var overlaps = expectedWithout.filter(function (n) { return Object.keys(others).indexOf(n) >= 0; });
                ok(tag + ': no pair is both listed and missing', overlaps.length === 0, overlaps.join(', '));
            });
        })();

        // The stored counts must equal the fields they claim to count.
        (function () {
            function tally(node, acc) {
                if (!node || typeof node !== 'object') return acc;
                if (Array.isArray(node)) { node.forEach(function (x) { tally(x, acc); }); return acc; }
                if (typeof node.status === 'string') { acc[node.status] = (acc[node.status] || 0) + 1; return acc; }
                Object.keys(node).forEach(function (k) { if (k !== 'verification') tally(node[k], acc); });
                return acc;
            }
            Object.keys(data.drugs).forEach(function (id) {
                var dr = data.drugs[id];
                var c = tally(dr, {});
                var v = dr.verification || {};
                eq('counts: ' + id + ' verified fields match the stored count', v.fields_verified, c.verified || 0);
                eq('counts: ' + id + ' pending fields match the stored count', v.fields_pending, c.pending || 0);
                eq('counts: ' + id + ' no-data fields match the stored count', v.fields_no_data, c.no_data || 0);
                eq('counts: ' + id + ' not-applicable fields match the stored count', v.fields_not_applicable, c.not_applicable || 0);
            });
            var totals = { verified: 0, pending: 0, no_data: 0, not_applicable: 0 };
            Object.keys(data.drugs).forEach(function (id) {
                var c = tally(data.drugs[id], {});
                Object.keys(totals).forEach(function (st) { totals[st] += (c[st] || 0); });
            });
            eq('counts: the summary verified total matches the records', data.summary.fields_verified, totals.verified);
            eq('counts: the summary pending total matches the records', data.summary.fields_pending, totals.pending);
            eq('counts: the summary no-data total matches the records', data.summary.fields_no_data, totals.no_data);
            eq('counts: the summary not-applicable total matches the records', data.summary.fields_not_applicable, totals.not_applicable);
        })();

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

        // Dose units: a gram is a thousand milligrams, and IU never converts to
        // anything. The selector offers only the units the drug carries.
        var u1 = C.convertDose('1', 'g', 'mg');
        ok('units: 1 g is 1000 mg', u1.ok && u1.value === 1000, JSON.stringify(u1));
        var u2 = C.convertDose('1000', 'mg', 'mg');
        ok('units: milligrams pass through unchanged', u2.ok && u2.value === 1000);
        var u3 = C.convertDose('1', 'IU', 'mg');
        ok('units: IU does not convert to mg', !u3.ok);
        var u4 = C.convertDose('1000000', 'IU', 'IU');
        ok('units: IU passes through unchanged', u4.ok && u4.value === 1000000);
        ok('units: a zero dose is refused', !C.convertDose('0', 'g', 'mg').ok);
        ok('units: an unknown unit is refused', !C.convertDose('1', 'g', 'drams').ok);
        (data.drug_order || Object.keys(data.drugs)).forEach(function (id) {
            var c = data.drugs[id].calc || {};
            var units = c.dose_units || [];
            ok('units: ' + id + ' offers at least one dose unit', units.length > 0);
            ok('units: ' + id + ' offers only units the record can convert',
                units.every(function (u) { return !!C.DOSE_UNITS[u]; }), JSON.stringify(units));
            ok('units: ' + id + ' can convert its own unit list to the record unit',
                units.every(function (u) { return C.convertDose('1', u, c.unit).ok; }), JSON.stringify(units) + ' -> ' + c.unit);
            if (c.unit === 'IU') {
                ok('units: ' + id + ' does not offer grams', units.indexOf('g') < 0, JSON.stringify(units));
            }
        });
        var conv1g = C.ivPreparation({ dose: C.convertDose('1', 'g', 'mg').value, vialStrength: 500, reconstitutedConcentration: 50, finalVolume: 100, concentrationRange: { min: 1, max: 20 }, unit: 'mg' });
        close('units: meropenem 1 g gives a 20 mL drug volume', conv1g.drugVolume, 20);
        eq('units: meropenem 1 g needs two 500 mg vials', conv1g.vials, 2);

        // Every drug must be preparable from the values its own record carries.
        // This is the guard for the two drugs that could not calculate at all
        // before the audit.
        (data.drug_order || Object.keys(data.drugs)).forEach(function (id) {
            var c = data.drugs[id].calc || {};
            var vial = (c.vial_strengths || [])[0];
            var res = C.ivPreparation({
                dose: vial, vialStrength: vial,
                reconstitutedConcentration: c.reconstituted_concentration,
                finalVolume: 100,
                concentrationRange: { min: c.infusion_min, max: c.infusion_max },
                rangeBasis: c.range_basis || null,
                unit: c.unit,
            });
            if (c.calculable === false) {
                // The record says it cannot be prepared from what it holds; it must say why.
                ok('calc: ' + id + ' says why it cannot be calculated from the record', typeof c.note === 'string' && c.note.length > 0, String(c.note));
                return;
            }
            if (c.ready_to_use === true) {
                // A solution supplied ready to use has no reconstitution step; the volume is the solution given.
                var asSupplied = typeof c.concentration_as_supplied === 'number' ? c.concentration_as_supplied : c.reconstituted_concentration;
                ok('calc: ' + id + ' records the concentration as supplied', typeof asSupplied === 'number' && asSupplied > 0, String(asSupplied));
                return;
            }
            ok('calc: ' + id + ' can be prepared from its record', res.ok, JSON.stringify(res.errors));
            ok('calc: ' + id + ' gives a positive drug volume', res.ok && res.drugVolume > 0);
        });

        // C9: a single stated infusion concentration is a ceiling, not a band.
        var s1 = C.ivPreparation({ dose: 1000, vialStrength: 1000, reconstitutedConcentration: 100, finalVolume: 100, concentrationRange: { min: 50, max: 50 }, unit: 'mg' });
        ok('iv: 1 g in 100 mL under a single stated 50 mg/mL is not flagged', s1.ok && s1.warnings.length === 0, JSON.stringify(s1.warnings));
        close('iv: 1 g in 100 mL is 10 mg/mL', s1.finalConcentration, 10);
        ok('iv: the single stated concentration is reported as a note', s1.notes.length === 1 && /50 mg\/mL/.test(s1.notes[0]), JSON.stringify(s1.notes));
        var s2 = C.ivPreparation({ dose: 1000, vialStrength: 1000, reconstitutedConcentration: 100, finalVolume: 12, concentrationRange: { min: 50, max: 50 }, unit: 'mg' });
        ok('iv: warns above a single stated concentration', s2.ok && s2.warnings.some(function (w) { return /above the 50 mg\/mL/.test(w); }), JSON.stringify(s2.warnings));

        // C10: a dose typed in grams into a milligram field.
        var g1 = C.ivPreparation({ dose: 1, vialStrength: 80, reconstitutedConcentration: 40, finalVolume: 100, unit: 'mg' });
        ok('iv: a 1 mg gentamicin preparation warns that the volume cannot be measured', g1.ok && g1.warnings.some(function (w) { return /cannot be measured accurately/.test(w); }), JSON.stringify(g1.warnings));
        var g2 = C.ivPreparation({ dose: 80, vialStrength: 80, reconstitutedConcentration: 40, finalVolume: 100, unit: 'mg' });
        ok('iv: a normal 80 mg gentamicin preparation carries no volume warning', g2.ok && !g2.warnings.some(function (w) { return /cannot be measured accurately/.test(w); }), JSON.stringify(g2.warnings));

        // C11: the total volume is reported as the drug volume plus the diluent.
        ok('iv: total volume equals drug volume plus diluent', Math.abs(s1.totalVolume - (s1.drugVolume + s1.diluentVolume)) < 1e-9);

        // C2: a stability range says so in the warning.
        var v1 = C.ivPreparation({ dose: 1000, vialStrength: 500, reconstitutedConcentration: 50, finalVolume: 250, concentrationRange: { min: 5, max: 10 }, rangeBasis: 'stability', unit: 'mg' });
        ok('iv: 1 g vancomycin in 250 mL names the stability basis', v1.ok && v1.warnings.some(function (w) { return /states stability/.test(w); }), JSON.stringify(v1.warnings));

        var c1 = C.creatinineClearance({ age: 60, weight: 70, serumCreatinine: 1.0, sex: 'male' });
        close('renal: Cockcroft-Gault male 60 y 70 kg SCr 1.0', c1.crcl, 77.78, 0.05);
        var c2 = C.creatinineClearance({ age: 60, weight: 70, serumCreatinine: 1.0, sex: 'female' });
        close('renal: female applies the 0.85 factor', c2.crcl, 66.11, 0.05);
        ok('renal: refuses a zero creatinine', !C.creatinineClearance({ age: 60, weight: 70, serumCreatinine: 0, sex: 'male' }).ok);
        ok('renal: warns in a child', C.creatinineClearance({ age: 8, weight: 25, serumCreatinine: 0.5, sex: 'male' }).warnings.length > 0);

        // C12: a value in micromol/L is rejected with a message that names the unit.
        var cBad = C.creatinineClearance({ age: 60, weight: 70, serumCreatinine: 88.4, sex: 'male' });
        ok('renal: rejects 88.4 with a message that names micromol/L', !cBad.ok && /\u00b5mol\/L/.test(cBad.errors.join(' ')), JSON.stringify(cBad.errors));

        var i1 = C.infusionRate({ volume: 100, durationMinutes: 30 });
        close('rate: 100 mL over 30 min is 200 mL/h', i1.mlPerHour, 200, 0.001);
        var i2 = C.infusionRate({ volume: 100, durationMinutes: 60, dose: 1000 });
        close('rate: 1000 mg over 60 min is 1000 per hour', i2.dosePerHour, 1000, 0.001);
        var i3 = C.infusionRate({ volume: r.diluentVolume + r.drugVolume, durationMinutes: 30, dose: 1000 });
        close('rate: preparation volume of 100 mL over 30 min is 200 mL/h', i3.mlPerHour, 200, 0.001);
        close('rate: dose rate follows the same duration', i3.dosePerHour, 2000, 0.001);
        ok('rate: refuses a zero duration', !C.infusionRate({ volume: 100, durationMinutes: 0 }).ok);
        ok('rate: refuses a zero volume', !C.infusionRate({ volume: 0, durationMinutes: 30 }).ok);

        // ---- labels ----
        var L = window.LabelCore;
        ok('labels: label logic is loaded', !!L);
        ok('labels: the label page is published', !!labelPageOk, 'GET /antibiotics/labels.html failed');
        if (L) {
            var base = {
                patientName: 'Test Patient', patientId: 'A-1001', drugName: 'Meropenem',
                dose: '1000', doseUnit: 'mg', finalVolume: '200', concentration: '5',
                diluent: '0.9% sodium chloride', rate: '100', expiry: '29/12/2026 21:00'
            };
            var lm = L.model(base);
            ok('labels: a complete label builds', lm.ok, JSON.stringify(lm.errors));
            var markup = L.html(lm.model);
            ok('labels: the patient name is on the label', markup.indexOf('Test Patient') >= 0);
            ok('labels: the patient number is on the label', markup.indexOf('A-1001') >= 0);
            ok('labels: the drug is on the label', markup.indexOf('Meropenem') >= 0);
            ok('labels: the concentration is on the label', markup.indexOf('5 mg/mL') >= 0);
            ok('labels: the diluent is on the label', markup.indexOf('0.9% sodium chloride') >= 0);
            ok('labels: the rate is on the label', markup.indexOf('100 mL/hour') >= 0);
            ok('labels: the expiry is on the label', markup.indexOf('29/12/2026 21:00') >= 0);

            var port = L.dims('50x70', 'portrait');
            var land = L.dims('50x70', 'landscape');
            ok('labels: portrait 50x70 is 50 by 70 mm', port.widthMm === 50 && port.heightMm === 70);
            ok('labels: landscape swaps width and height', land.widthMm === 70 && land.heightMm === 50);
            ok('labels: the page size follows the label', L.pageCss(land).indexOf('70mm 50mm') >= 0, L.pageCss(land));
            var landModel = L.model(Object.assign({}, base, { orientation: 'landscape' }));
            ok('labels: landscape markup differs from portrait', L.html(landModel.model).indexOf('label--landscape') >= 0);

            ok('labels: refuses a label without a patient name', !L.model(Object.assign({}, base, { patientName: '' })).ok);
            ok('labels: refuses a label without a patient number', !L.model(Object.assign({}, base, { patientId: '' })).ok);
            ok('labels: refuses a label without a rate', !L.model(Object.assign({}, base, { rate: '' })).ok);
            ok('labels: refuses a label without a diluent', !L.model(Object.assign({}, base, { diluent: '' })).ok);
            ok('labels: refuses a label without a concentration', !L.model(Object.assign({}, base, { concentration: '' })).ok);

            (data.drug_order || []).forEach(function (id) {
                var d = data.drugs[id];
                var du = (d.calc && d.calc.unit) || 'mg';
                var m = L.model({
                    patientName: 'Test', patientId: '1', drugName: d.generic_name,
                    dose: '1', doseUnit: du, finalVolume: '100', concentration: '1',
                    diluent: '0.9% sodium chloride', rate: '100'
                });
                ok(id + ': a label builds from the record', m.ok, JSON.stringify(m.errors));
                ok(id + ': the label carries the record unit', L.html(m.model).indexOf(du) >= 0);
            });

            // The expiry must carry its basis on the face of the label, so an
            // unverified stability cannot print as a confirmed discard time.
            var withPending = L.model(Object.assign({}, base, { expiryBasis: { state: 'pending', text: 'The in-use stability source is UNVERIFIED; confirm the discard time before use.' } }));
            var pendingMarkup = L.html(withPending.model);
            ok('labels: an unverified expiry basis is printed on the label', pendingMarkup.indexOf('UNVERIFIED') >= 0);
            ok('labels: the expiry basis row is present', pendingMarkup.indexOf('Expiry basis') >= 0);
            ok('labels: an unverified expiry basis is marked in the markup', pendingMarkup.indexOf('label-row--warn') >= 0);
            ok('labels: an unverified expiry raises a warning', withPending.warnings.some(function (w) { return /not verified/i.test(w); }), JSON.stringify(withPending.warnings));
            var withVerified = L.model(Object.assign({}, base, { expiryBasis: { state: 'verified', text: 'From the label in-use stability, verified.' } }));
            ok('labels: a verified expiry basis is not marked as a warning', L.html(withVerified.model).indexOf('label-row--warn') < 0);
            ok('labels: the label says it is not a validated dispensing system', /not a validated dispensing system/i.test(pendingMarkup) >= 0);
            ok('labels: a label with no basis still states one', L.html(L.model(base).model).indexOf('Expiry basis') >= 0);

            close('labels: concentration is dose over volume', L.concentration(1000, 200), 5, 0.001);
            ok('labels: no concentration without a volume', L.concentration(1000, '') === null);
            var out = L.model(Object.assign({}, base, { concentration: '40', concentrationRange: { min: 1, max: 20 } }));
            ok('labels: flags a concentration outside the record range', out.ok && out.warnings.length > 0);
        }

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
        var dataPromise = fetch('/data/antibiotics.json').then(function (r) { return r.json(); });
        var pagePromise = fetch('/antibiotics/labels.html').then(function (r) { return r.ok; })
            .catch(function () { return false; });
        Promise.all([dataPromise, pagePromise]).then(function (out) {
            run(out[0], out[1]);
        }).catch(function (e) {
            results.push({ name: 'data fetch', pass: false, detail: e.message });
            finish();
        });
    });
})();
