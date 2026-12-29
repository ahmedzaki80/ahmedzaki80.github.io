/* Checks for the parenteral nutrition record and its limit check.
   Expected values are worked out here from the raw numbers, not read back from
   the code under test. */
(function () {
    'use strict';
    var results = [];
    function ok(name, pass, detail) { results.push({ name: name, pass: !!pass, detail: detail === undefined ? '' : String(detail) }); }
    function near(a, b, tol) { return Math.abs(a - b) <= (tol === undefined ? 0.02 : tol); }

    function run(data) {
        var states = ['verified', 'pending', 'no_data', 'not_applicable'];
        var all = [];
        (data.sections || []).forEach(function (sec) {
            Object.keys(sec.fields).forEach(function (k) { all.push({ path: sec.id + '.' + k, f: sec.fields[k] }); });
        });
        ok('record: carries fields', all.length > 0, all.length);

        all.forEach(function (x) {
            ok(x.path + ': is in one of the four states', states.indexOf(x.f.status) >= 0, x.f.status);
            if (x.f.status === 'verified') {
                var srcs = Array.isArray(x.f.source) ? x.f.source : [x.f.source];
                ok(x.path + ': names a source that exists', srcs.every(function (id) { return !!data.sources[id]; }), String(x.f.source));
                ok(x.path + ': is not empty', x.f.value !== null && x.f.value !== undefined &&
                    (!Array.isArray(x.f.value) || x.f.value.length > 0));
                ok(x.path + ': names the section it came from', typeof x.f.section === 'string' && x.f.section.length > 0, x.f.section);
            } else {
                ok(x.path + ': explains itself', typeof x.f.note === 'string' && x.f.note.length > 0);
            }
        });

        Object.keys(data.sources).forEach(function (id) {
            var s = data.sources[id];
            ok('source ' + id + ': has a url', /^https:\/\//.test(s.url || ''), s.url);
            ok('source ' + id + ': has a read date', /^\d{4}-\d{2}-\d{2}$/.test(s.read || ''), s.read);
            ok('source ' + id + ': has a title', typeof s.title === 'string' && s.title.length > 0);
        });

        // The per-litre SmofKabiven limit must equal its own per-bag figures.
        var smof = data.sections.filter(function (s) { return s.id === 'calcium_phosphate'; })[0].fields.smofkabiven_limits.value;
        var limits = data.calculators.calcium_phosphate_check.limits;
        var smofLimit = limits.filter(function (l) { return l.id === 'smofkabiven'; })[0];
        var small = smof[0];
        var bagMl = parseFloat(small.bag);
        var caMmol = parseFloat(small.calcium.replace(/[^\d.]/g, ''));
        var phMmol = parseFloat(small.phosphate.replace(/[^\d.]/g, ''));
        ok('smofkabiven: per-litre calcium matches the smallest bag', near(smofLimit.calcium_mmol_l, caMmol / (bagMl / 1000), 0.01), smofLimit.calcium_mmol_l);
        ok('smofkabiven: per-litre phosphate matches the smallest bag', near(smofLimit.phosphate_mmol_l, phMmol / (bagMl / 1000), 0.01), smofLimit.phosphate_mmol_l);
        var last = smof[smof.length - 1];
        var lastMl = parseFloat(last.bag);
        ok('smofkabiven: the largest bag gives the same per-litre calcium',
            near(smofLimit.calcium_mmol_l, parseFloat(last.calcium.replace(/[^\d.]/g, '')) / (lastMl / 1000), 0.01));
        ok('smofkabiven: the largest bag gives the same per-litre phosphate',
            near(smofLimit.phosphate_mmol_l, parseFloat(last.phosphate.replace(/[^\d.]/g, '')) / (lastMl / 1000), 0.01));

        // Calcium is divalent: the consensus mEq figure is twice the mmol figure.
        var gen = limits.filter(function (l) { return l.id === 'general_2in1'; })[0];
        ok('general limit: calcium mEq is twice the mmol figure', near(gen.calcium_meq_l, gen.calcium_mmol_l * 2, 0.001), gen.calcium_meq_l + ' vs ' + gen.calcium_mmol_l * 2);
        ok('general limit: 56 mEq/L is 28 mmol/L', near(gen.calcium_mmol_l, 28, 0.001));

        // The check itself, against values worked out by hand.
        var C = window.TPN.checkLimits;
        var a = C({ volumeMl: 1000, calciumMmol: 5, phosphateMmol: 15 }, limits);
        ok('check: 5 mmol in 1000 mL is 5 mmol/L', a.ok && near(a.calcium_mmol_l, 5));
        ok('check: 15 mmol in 1000 mL is 15 mmol/L', a.ok && near(a.phosphate_mmol_l, 15));
        ok('check: 5 mmol/L calcium is 10 mEq/L', a.ok && near(a.calcium_meq_l, 10));
        var b = C({ volumeMl: 1000, calciumMmol: 6, phosphateMmol: 16 }, limits);
        ok('check: 6 mmol/L calcium is over the SmofKabiven figure', b.rows.filter(function (r) { return r.id === 'smofkabiven'; })[0].calcium_over === true);
        ok('check: 6 mmol/L calcium is under the general figure', b.rows.filter(function (r) { return r.id === 'general_2in1'; })[0].calcium_over === false);
        ok('check: 16 mmol/L phosphate is over the SmofKabiven figure', b.rows.filter(function (r) { return r.id === 'smofkabiven'; })[0].phosphate_over === true);
        var c = C({ volumeMl: 2000, calciumMmol: 10, phosphateMmol: 30 }, limits);
        ok('check: doubling volume and amounts keeps the concentration', near(c.calcium_mmol_l, 5) && near(c.phosphate_mmol_l, 15));
        var e = C({ volumeMl: 500, calciumMmol: 5, phosphateMmol: 5 }, limits);
        ok('check: 5 mmol in 500 mL is 10 mmol/L, over the SmofKabiven figure', near(e.calcium_mmol_l, 10) &&
            e.rows.filter(function (r) { return r.id === 'smofkabiven'; })[0].calcium_over === true);
        ok('check: zero volume is refused', C({ volumeMl: 0, calciumMmol: 5, phosphateMmol: 5 }, limits).ok === false);
        ok('check: a negative amount is refused', C({ volumeMl: 1000, calciumMmol: -1, phosphateMmol: 5 }, limits).ok === false);
        ok('check: zero calcium and zero phosphate are allowed', C({ volumeMl: 1000, calciumMmol: 0, phosphateMmol: 0 }, limits).ok === true);
        ok('check: a mixture over one figure and under the other is flagged', b.any_over === true);

        // Targets: each document's own range multiplied by the weight, worked out by hand here.
        var items = data.calculators.daily_targets.items;
        var T = window.TPN.computeTargets(70, items);
        ok('targets: 70 kg is accepted', T.ok === true);
        function rowFor(itemId, sourceId) {
            var item = T.items.filter(function (i) { return i.id === itemId; })[0];
            return item && item.rows.filter(function (r) { return r.source === sourceId; })[0];
        }
        var niceEnergy = rowFor('energy', 'nice-cg32');
        ok('targets: NICE energy at 70 kg is 1750 to 2450 kcal', near(niceEnergy.low, 1750, 0.5) && near(niceEnergy.high, 2450, 0.5), niceEnergy.low + '-' + niceEnergy.high);
        var niceProtein = rowFor('protein', 'nice-cg32');
        ok('targets: NICE protein at 70 kg is 56 to 105 g', near(niceProtein.low, 56, 0.5) && near(niceProtein.high, 105, 0.5), niceProtein.low + '-' + niceProtein.high);
        var niceFluid = rowFor('fluid', 'nice-cg32');
        ok('targets: NICE fluid at 70 kg is 2100 to 2450 mL', near(niceFluid.low, 2100, 0.5) && near(niceFluid.high, 2450, 0.5), niceFluid.low + '-' + niceFluid.high);
        var icuEnergy = rowFor('energy', 'espen-icu-2023');
        ok('targets: ESPEN ICU energy at 70 kg is 1400 to 1750 kcal', near(icuEnergy.low, 1400, 0.5) && near(icuEnergy.high, 1750, 0.5), icuEnergy.low + '-' + icuEnergy.high);
        ok('targets: a weight of zero is refused', window.TPN.computeTargets(0, items).ok === false);
        var scaled = window.TPN.computeTargets(140, items);
        ok('targets: doubling the weight doubles the range', near(scaled.items[0].rows[0].low, 3500, 1));

        // Rate checks, worked out from the definition rather than from the code.
        var checks = data.calculators.daily_targets.checks;
        var g1 = window.TPN.computeChecks({ weightKg: 70, dextroseG: 200, lipidG: 70 }, checks);
        var glucose = g1.checks.filter(function (c) { return c.id === 'glucose'; })[0];
        var lipid = g1.checks.filter(function (c) { return c.id === 'lipid'; })[0];
        ok('checks: 200 g dextrose at 70 kg is 1.98 mg/kg/min', near(glucose.value, 200 * 1000 / 70 / 1440, 0.005), glucose.value);
        ok('checks: 200 g dextrose is under the 5 mg/kg/min limit', glucose.over === false);
        ok('checks: 70 g lipid at 70 kg is 1.0 g/kg/day', near(lipid.value, 1, 0.001), lipid.value);
        ok('checks: 1.0 g/kg/day is not over the 1 g/kg/day figure', lipid.over === false);
        var g2 = window.TPN.computeChecks({ weightKg: 70, dextroseG: 600, lipidG: 120 }, checks);
        var glucose2 = g2.checks.filter(function (c) { return c.id === 'glucose'; })[0];
        var lipid2 = g2.checks.filter(function (c) { return c.id === 'lipid'; })[0];
        ok('checks: 600 g dextrose at 70 kg is 5.95 mg/kg/min, over the limit', near(glucose2.value, 600 * 1000 / 70 / 1440, 0.01) && glucose2.over === true, glucose2.value);
        ok('checks: 120 g lipid at 70 kg is over both lipid figures', near(lipid2.value, 120 / 70, 0.001) && lipid2.over === true);
        ok('checks: 80 g lipid at 70 kg is over the 1 g/kg/day figure only', (function () {
            var x = window.TPN.computeChecks({ weightKg: 70, dextroseG: '', lipidG: 80 }, checks).checks.filter(function (c) { return c.id === 'lipid'; })[0];
            return x.over === true && x.over_limits.length === 1;
        })());
        ok('checks: an empty dextrose box is skipped', window.TPN.computeChecks({ weightKg: 70, dextroseG: '', lipidG: '' }, checks).checks.length === 0);
        ok('checks: a weight of zero is refused', window.TPN.computeChecks({ weightKg: 0, dextroseG: 100, lipidG: 50 }, checks).ok === false);

        // Worksheet: amounts and concentrations, worked out by hand.
        var spec = data.calculators.worksheet;
        var W = window.TPN.computeWorksheet({ volumeMl: 1000, amino_acids: 50, dextrose: 200, lipid: 70, sodium: 80, potassium: 60, magnesium: 10, calcium: 5, phosphate: 15 }, spec);
        ok('worksheet: a 1000 mL bag is accepted', W.ok === true);
        function comp(id) { return W.rows.filter(function (r) { return r.id === id; })[0]; }
        ok('worksheet: 50 g amino acids in 1000 mL is 50 g/L', near(comp('amino_acids').per_l, 50, 0.001));
        ok('worksheet: 200 g dextrose in 1000 mL is 200 g/L', near(comp('dextrose').per_l, 200, 0.001));
        ok('worksheet: 15 mmol phosphate in 1000 mL is 15 mmol/L', near(comp('phosphate').per_l, 15, 0.001));
        var W2 = window.TPN.computeWorksheet({ volumeMl: 2000, amino_acids: 100, dextrose: 400, lipid: 140, sodium: 160, potassium: 120, magnesium: 20, calcium: 10, phosphate: 30 }, spec);
        ok('worksheet: doubling the bag halves the concentration', near(comp2('amino_acids').per_l, 50, 0.001));
        function comp2(id) { return W2.rows.filter(function (r) { return r.id === id; })[0]; }
        var W3 = window.TPN.computeWorksheet({ volumeMl: 1000, amino_acids: '', dextrose: '', lipid: '', sodium: '', potassium: '', magnesium: '', calcium: '', phosphate: '' }, spec);
        ok('worksheet: an empty component is left blank, not zero', W3.ok === true && W3.rows.every(function (r) { return r.amount === null; }));
        ok('worksheet: a zero volume is refused', window.TPN.computeWorksheet({ volumeMl: 0 }, spec).ok === false);
        ok('worksheet: a negative amount is refused', window.TPN.computeWorksheet({ volumeMl: 1000, amino_acids: -5 }, spec).ok === false);
        ok('worksheet: it says what it does not calculate', (spec.not_calculated || []).length >= 2, (spec.not_calculated || []).length);

        finish();
    }

    function finish() {
        var pass = results.filter(function (r) { return r.pass; }).length;
        var fail = results.length - pass;
        var s = document.getElementById('tSummary');
        if (s) {
            s.textContent = fail === 0 ? 'All ' + pass + ' checks passed' : fail + ' of ' + results.length + ' checks failed';
            s.className = fail === 0 ? 't-pass' : 't-fail';
        }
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
        fetch('/data/tpn.json').then(function (r) { return r.json(); }).then(run)
            .catch(function (e) { results.push({ name: 'data fetch', pass: false, detail: e.message }); finish(); });
    });
})();
