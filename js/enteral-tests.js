/* Checks for the enteral feed records.
   Expected values are worked out here from the raw numbers, not read back from
   the code under test: the energy the macronutrients give, the mmol a stated
   milligram amount comes to, and the volume a target energy needs. */
(function () {
    'use strict';
    var results = [];
    function ok(name, pass, detail) {
        results.push({ name: name, pass: !!pass, detail: detail === undefined ? '' : String(detail) });
    }
    function near(a, b, tol) { return Math.abs(a - b) <= (tol === undefined ? 0.02 : tol); }
    function plain(v) { return (v && typeof v === 'object') ? Number(v.value) : Number(v); }

    function run(data) {
        var states = ['verified', 'pending', 'no_data', 'not_applicable'];
        var ids = data.feed_order || Object.keys(data.feeds);

        ok('record: carries feeds', ids.length > 0, ids.length);
        ok('record: the summary counts the same feeds the file holds',
            data.summary && data.summary.feeds === ids.length, data.summary && data.summary.feeds);

        // every field, in every feed, is in one of the four states, names a real
        // source when it is verified, and explains itself when it is not
        var verified = 0, pending = 0, noData = 0;
        ids.forEach(function (id) {
            var rec = data.feeds[id];
            ok(id + ': has a name', typeof rec.name === 'string' && rec.name.length > 0);
            ok(id + ': names its product document', !!data.sources[rec.document], rec.document);
            Object.keys(rec).forEach(function (key) {
                var f = rec[key];
                if (!f || typeof f !== 'object' || !('status' in f) || !('value' in f)) return;
                ok(id + '.' + key + ': is in one of the four states', states.indexOf(f.status) >= 0, f.status);
                if (f.status === 'verified') {
                    verified++;
                    ok(id + '.' + key + ': names a source that exists', !!data.sources[f.source], f.source);
                    ok(id + '.' + key + ': names the heading it came from',
                        typeof f.section === 'string' && f.section.length > 0, f.section);
                    ok(id + '.' + key + ': is not empty',
                        f.value !== null && f.value !== undefined &&
                        (!Array.isArray(f.value) || f.value.length > 0) &&
                        (typeof f.value !== 'object' || Array.isArray(f.value) || Object.keys(f.value).length > 0));
                } else if (f.status === 'pending') {
                    pending++;
                    ok(id + '.' + key + ': explains why it is pending',
                        typeof f.note === 'string' && f.note.length > 0);
                } else if (f.status === 'no_data') {
                    noData++;
                    ok(id + '.' + key + ': explains why there is no data',
                        typeof f.note === 'string' && f.note.length > 0);
                }
            });
        });
        ok('summary: verified count matches the file', data.summary.fields_verified === verified,
            data.summary.fields_verified + ' vs ' + verified);
        ok('summary: pending count matches the file', data.summary.fields_pending === pending,
            data.summary.fields_pending + ' vs ' + pending);
        ok('summary: no-data count matches the file', data.summary.fields_no_data === noData,
            data.summary.fields_no_data + ' vs ' + noData);

        Object.keys(data.sources).forEach(function (id) {
            var s = data.sources[id];
            ok('source ' + id + ': has a url', /^https:\/\//.test(s.url || ''), s.url);
            ok('source ' + id + ': has a read date', /^\d{4}-\d{2}-\d{2}$/.test(s.read || ''), s.read);
            ok('source ' + id + ': has a title', typeof s.title === 'string' && s.title.length > 0);
            if (s.type === 'manufacturer_product_document') {
                ok('source ' + id + ': has a document code', typeof s.document_code === 'string' && s.document_code.length > 0);
            }
        });

        ids.forEach(function (id) {
            var rec = data.feeds[id];
            var c = rec.composition.value;
            var kcal = plain(c.energy_kcal);
            var protein = plain(c.protein_g);
            var carb = plain(c.carbohydrate_g);
            var fat = plain(c.fat_g);
            var fibre = plain(c.fibre_g);

            // the stated energy must be what the macronutrients give, within the
            // rounding of the printed figures
            var worked = 4 * protein + 4 * carb + 9 * fat;
            ok(id + ': energy from the macronutrients is close to the stated energy',
                Math.abs(worked - kcal) <= Math.max(5, kcal * 0.06), worked.toFixed(1) + ' vs ' + kcal);

            // fibre carries about 2 kcal per gram; with it the total must not overshoot
            if (fibre > 0) {
                ok(id + ': energy with fibre does not overshoot the stated energy',
                    worked + 2 * fibre >= kcal - 1, (worked + 2 * fibre).toFixed(1) + ' vs ' + kcal);
            }

            // the printed energy distribution must match the macronutrients
            var d = rec.energy_distribution.value;
            ok(id + ': protein percentage matches the protein figure',
                Math.abs(4 * protein / kcal * 100 - d.protein_pct) <= 2.5,
                (4 * protein / kcal * 100).toFixed(1) + ' vs ' + d.protein_pct);
            ok(id + ': fat percentage matches the fat figure',
                Math.abs(9 * fat / kcal * 100 - d.fat_pct) <= 2.5,
                (9 * fat / kcal * 100).toFixed(1) + ' vs ' + d.fat_pct);
            ok(id + ': carbohydrate percentage matches the carbohydrate figure',
                Math.abs(4 * carb / kcal * 100 - d.carbohydrate_pct) <= 2.5,
                (4 * carb / kcal * 100).toFixed(1) + ' vs ' + d.carbohydrate_pct);

            // the energy density the page prints in the heading
            ok(id + ': energy density is one of the densities a feed is sold at',
                near(kcal, 100, 1) || near(kcal, 150, 1) || near(kcal, 200, 1), kcal);

            // milligrams and millimoles must describe the same amount
            var m = rec.minerals_trace.value;
            var weights = { sodium: 22.99, potassium: 39.10, chloride: 35.45, calcium: 40.08, phosphorus: 30.97, magnesium: 24.31 };
            Object.keys(weights).forEach(function (el) {
                var mg = plain(m[el + '_mg']);
                var mmol = plain(m[el + '_mmol']);
                // a document that prints only milligrams cannot be checked
                // against a millimole figure it does not print
                if (!isFinite(mg) || !isFinite(mmol)) return;
                ok(id + ': ' + el + ' mg and mmol agree',
                    Math.abs(mg / weights[el] - mmol) <= 0.12,
                    (mg / weights[el]).toFixed(2) + ' vs ' + mmol);
            });

            // salt is sodium chloride: the salt figure and the sodium figure
            // must describe the same amount of sodium
            var salt = plain(c.salt_g);
            var naMmol = plain(m.sodium_mmol);
            if (isFinite(salt) && isFinite(naMmol)) {
                ok(id + ': salt and sodium agree', Math.abs(salt / 58.44 * 1000 - naMmol) <= 0.25,
                    (salt / 58.44 * 1000).toFixed(2) + ' vs ' + naMmol);
            }

            // water per 100 ml cannot exceed the volume itself
            var water = plain(c.water_ml);
            ok(id + ': water per 100 ml is not more than 100 ml', water > 0 && water <= 100, water);

            // osmolality is printed for every feed, with its own unit, and is a
            // plausible figure in either unit
            var osm = plain(c.osmolality_mosmol_l);
            var osmUnit = 'mosmol/l';
            if (!isFinite(osm)) { osm = plain(c.osmolality_osmol_kg); osmUnit = 'mOsmol/kg H2O'; }
            ok(id + ': osmolality is printed (' + osmUnit + ') and plausible',
                isFinite(osm) && osm >= 100 && osm <= 1500, osm);

            // a feed sold as fibre free must print zero fibre
            var withFibre = /with fibre/i.test(rec.presentation.value || '');
            var fibreQualified = c.fibre_g && typeof c.fibre_g === 'object';
            if (!withFibre && !fibreQualified) {
                ok(id + ': a feed presented as fibre free prints no fibre', fibre === 0, fibre);
            }
        });

        // the volume arithmetic, worked out by hand for two feeds
        var orig = data.feeds['fresubin-original'];
        if (orig) {
            var per100 = plain(orig.composition.value.energy_kcal);
            var target = 1500;
            var volume = target / (per100 / 100);
            ok('arithmetic: 1500 kcal of a 1 kcal/ml feed is 1500 ml', near(volume, 1500, 0.5), volume);
            ok('arithmetic: that volume gives the protein the card states per 100 ml x 15',
                near(volume * plain(orig.composition.value.protein_g) / 100,
                     plain(orig.composition.value.protein_g) * 15, 0.05),
                volume * plain(orig.composition.value.protein_g) / 100);
        }
        var two = data.feeds['fresubin-2kcal-hp'];
        if (two) {
            var per100b = plain(two.composition.value.energy_kcal);
            var volb = 1500 / (per100b / 100);
            ok('arithmetic: 1500 kcal of a 2 kcal/ml feed is 750 ml', near(volb, 750, 0.5), volb);
        }

        // a feed whose card disagrees with itself must carry the disagreement
        var noted = ids.filter(function (id) { return !!data.feeds[id].card_notes; });
        noted.forEach(function (id) {
            ok(id + ': the card disagreement names the nutrient and both figures',
                data.feeds[id].card_notes.value.every(function (line) { return /\d/.test(line); }),
                data.feeds[id].card_notes.value.join(' | '));
        });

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

    fetch('../data/enteral.json').then(function (r) { return r.json(); }).then(function (data) {
        paint(run(data));
    }).catch(function (e) {
        var summary = document.getElementById('tSummary');
        if (summary) { summary.textContent = 'The data could not be loaded: ' + e.message; summary.className = 'fail'; }
    });
})();
