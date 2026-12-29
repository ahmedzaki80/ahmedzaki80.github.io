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
                ok(x.path + ': names a source that exists', !!data.sources[x.f.source], x.f.source);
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
