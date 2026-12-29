/* Clinical Nutrition — parenteral nutrition, adults.
   Every field is rendered from data/tpn.json, which carries the source and the
   state of each figure. Nothing is computed into a clinical value here: the one
   calculator compares entered concentrations with published limits. */
(function () {
    'use strict';

    var STATE = {
        pending: { cls: 'state-pending', tag: 'tag-warn', label: 'Data pending verification', fallback: 'A source for this field has not been read yet.' },
        no_data: { cls: 'state-no-data', tag: 'tag-neutral', label: 'No available data', fallback: 'The sources read state nothing on this point.' },
        not_applicable: { cls: 'state-na', tag: 'tag-muted', label: 'Not applicable', fallback: 'This field does not apply here.' }
    };

    var LABELS = {
        salt_form: 'Which salts precipitate',
        ph_dependence: 'Why pH decides it',
        other_factors: 'What else shifts the limit',
        general_limit_2in1: 'Limit for 2-in-1 mixtures (general consensus)',
        ternary_limit: 'Limit for 3-in-1 mixtures',
        smofkabiven_limits: 'SmofKabiven: documented total-content limits',
        smofkabiven_baseline: 'What the bag already contains',
        order_of_addition: 'Order of addition',
        filtration: 'Filtration during administration',
        particle_size: 'What a precipitate does',
        smofkabiven_unopened: 'Bag as supplied',
        smofkabiven_mixed_no_additives: 'After mixing, no additives',
        smofkabiven_mixed_with_additives: 'After mixing with additives',
        smofkabiven_glycophos: 'If Glycophos is the phosphate source',
        osmolarity_smofkabiven: 'Osmolarity and pH',
        infusion_rate_smofkabiven: 'Infusion rate and period',
        peripheral_osmolarity_limit: 'Maximum osmolarity for a peripheral line',
        general_hold_time: 'Hold time for a bag compounded here',
        bag: 'Bag', calcium: 'Calcium', phosphate: 'Phosphate',
        guideline: 'Document', population: 'Who it applies to', figure: 'What it states',
        source: 'Source', section: 'Section', energy: 'Energy', protein: 'Protein / amino acids',
        fluid: 'Fluid', sodium: 'Sodium', potassium: 'Potassium', magnesium: 'Magnesium',
        calcium_intake: 'Calcium (daily intake)', phosphate_intake: 'Phosphate (daily intake)',
        glucose: 'Glucose', lipid: 'Lipid', cautious_start: 'Starting cautiously', refeeding: 'Refeeding risk',
        trace_and_vitamins: 'Vitamins and trace elements'
    };

    function label(k) { return LABELS[k] || k.replace(/_/g, ' '); }
    function esc(s) {
        return String(s === null || s === undefined ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }
    function isField(o) { return o && typeof o === 'object' && typeof o.status === 'string'; }

    function citeNumbers(id, data) {
        var nums = [];
        if (!id) return nums;
        (Array.isArray(id) ? id : [id]).forEach(function (s) { if (data.order.indexOf(s) >= 0) nums.push(data.order.indexOf(s) + 1); });
        return nums;
    }

    function chip(id, data) {
        var nums = citeNumbers(id, data);
        if (!nums.length) return '';
        return '<sup class="cite">' + nums.map(function (n) {
            return '<a href="#ref-' + n + '" aria-label="Reference ' + n + '">' + n + '</a>';
        }).join(',') + '</sup>';
    }

    function renderValue(v) {
        if (Array.isArray(v)) {
            if (!v.length) return '';
            if (typeof v[0] === 'object' && v[0] !== null) {
                var keys = [];
                v.forEach(function (r) { Object.keys(r).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); }); });
                var d = window.__tpnData || { order: [] };
                return '<div class="table-wrap"><table class="rec-table"><thead><tr>' +
                    keys.map(function (k) { return '<th>' + esc(label(k)) + '</th>'; }).join('') +
                    '</tr></thead><tbody>' + v.map(function (r) {
                        return '<tr>' + keys.map(function (k) {
                            var cell = k === 'source' ? chip(r[k], d) : esc(r[k]);
                            return '<td data-label="' + esc(label(k)) + '">' + cell + '</td>';
                        }).join('') + '</tr>';
                    }).join('') + '</tbody></table></div>';
            }
            return '<ul class="plain">' + v.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
        }
        return '<p>' + esc(v) + '</p>';
    }

    function renderField(key, f, data) {
        if (!isField(f)) return '';
        if (f.status !== 'verified') {
            var st = STATE[f.status] || STATE.pending;
            return '<div class="field ' + st.cls + '"><div class="field-title">' + esc(label(key)) +
                '<span class="tag ' + st.tag + '">' + st.label + '</span></div><p>' + esc(f.note || st.fallback) + '</p></div>';
        }
        var body = renderValue(f.value);
        if (!body) return '';
        return '<div class="field"><div class="field-title">' + esc(label(key)) + chip(f.source, data) +
            (f.section ? '<span class="field-section">Section: ' + esc(f.section) + '</span>' : '') + '</div>' + body +
            (f.note ? '<p class="field-note">' + esc(f.note) + '</p>' : '') + '</div>';
    }

    // ---- the one calculator: compare with published limits, nothing more ----
    function checkLimits(input, limits) {
        var vol = parseFloat(input.volumeMl);
        var ca = parseFloat(input.calciumMmol);
        var ph = parseFloat(input.phosphateMmol);
        if (!(vol > 0)) return { ok: false, error: 'Enter a bag volume greater than zero.' };
        if (!(ca >= 0) || !(ph >= 0)) return { ok: false, error: 'Enter calcium and phosphate as amounts in mmol, zero or more.' };
        var caC = ca / (vol / 1000), phC = ph / (vol / 1000);
        var rows = limits.map(function (L) {
            return {
                id: L.id, name: L.name, basis: L.basis, source: L.source,
                calcium_mmol_l: L.calcium_mmol_l, phosphate_mmol_l: L.phosphate_mmol_l,
                calcium_over: caC > L.calcium_mmol_l, phosphate_over: phC > L.phosphate_mmol_l
            };
        });
        return {
            ok: true,
            calcium_mmol_l: caC, phosphate_mmol_l: phC, calcium_meq_l: caC * 2,
            rows: rows,
            any_over: rows.some(function (r) { return r.calcium_over || r.phosphate_over; })
        };
    }

    // Multiply a published per-kg range by a body weight. Nothing is chosen here:
    // each document's own range is shown with the population it applies to.
    function computeTargets(weightKg, items) {
        var w = parseFloat(weightKg);
        if (!(w > 0)) return { ok: false, error: 'Enter a body weight greater than zero.' };
        return {
            ok: true, weightKg: w,
            items: items.map(function (item) {
                return {
                    id: item.id, name: item.name, unit: item.unit,
                    rows: item.ranges.map(function (r) {
                        return {
                            guideline: r.guideline, population: r.population, source: r.source,
                            low: r.low_per_kg * w, high: r.high_per_kg * w,
                            low_per_kg: r.low_per_kg, high_per_kg: r.high_per_kg
                        };
                    })
                };
            })
        };
    }

    // Rate checks. Grams per day are converted to the unit the document uses.
    function computeChecks(input, checks) {
        var w = parseFloat(input.weightKg);
        if (!(w > 0)) return { ok: false, error: 'Enter a body weight greater than zero.' };
        var out = { ok: true, checks: [] };
        checks.forEach(function (c) {
            if (c.id === 'glucose') {
                var g = input.dextroseG === '' || input.dextroseG === undefined ? null : parseFloat(input.dextroseG);
                if (g === null || isNaN(g)) return;
                if (g < 0) { out.ok = false; out.error = 'Enter the dextrose as grams per day, zero or more.'; return; }
                var mgPerKgPerMin = (g * 1000) / w / 1440;
                out.checks.push({
                    id: c.id, name: c.name, value: mgPerKgPerMin, unit: c.unit, max: c.max,
                    over: mgPerKgPerMin > c.max, source: c.source, basis: c.basis, note: c.note
                });
            }
            if (c.id === 'lipid') {
                var l = input.lipidG === '' || input.lipidG === undefined ? null : parseFloat(input.lipidG);
                if (l === null || isNaN(l)) return;
                if (l < 0) { out.ok = false; out.error = 'Enter the lipid as grams per day, zero or more.'; return; }
                var gPerKg = l / w;
                out.checks.push({
                    id: c.id, name: c.name, value: gPerKg, unit: c.unit,
                    over: c.limits.some(function (x) { return gPerKg > x.value; }),
                    over_limits: c.limits.filter(function (x) { return gPerKg > x.value; }),
                    limits: c.limits
                });
            }
        });
        return out;
    }

    // One bag, added up. Arithmetic only: concentrations, and the checks the
    // record already holds. Nothing is approved here.
    function computeWorksheet(input, spec) {
        var vol = parseFloat(input.volumeMl);
        if (!(vol > 0)) return { ok: false, error: 'Enter a bag volume greater than zero.' };
        var rows = [], bad = null;
        spec.components.forEach(function (c) {
            var raw = input[c.id];
            var v = raw === '' || raw === undefined || raw === null ? null : parseFloat(raw);
            if (v === null || isNaN(v)) { rows.push({ id: c.id, name: c.name, unit: c.unit, amount: null, per_l: null }); return; }
            if (v < 0) { bad = bad || ('Enter ' + c.name.toLowerCase() + ' as an amount of zero or more.'); return; }
            rows.push({ id: c.id, name: c.name, unit: c.unit, amount: v, per_l: v / (vol / 1000) });
        });
        if (bad) return { ok: false, error: bad };
        return { ok: true, volumeMl: vol, rows: rows };
    }

    function renderWorksheet(w, data) {
        if (!w.ok) return '<p class="calc-error">' + esc(w.error) + '</p>';
        var html = '<div class="worksheet"><p class="calc-summary">Bag of ' + w.volumeMl + ' mL.</p>' +
            '<div class="table-wrap"><table class="rec-table"><thead><tr><th>Component</th><th>Amount</th><th>Per litre</th></tr></thead><tbody>';
        w.rows.forEach(function (r) {
            html += '<tr><td data-label="Component">' + esc(r.name) + '</td>' +
                '<td data-label="Amount">' + (r.amount === null ? '<span class="muted">not entered</span>' : r.amount + ' ' + esc(r.unit)) + '</td>' +
                '<td data-label="Per litre">' + (r.per_l === null ? '' : (Math.round(r.per_l * 100) / 100) + ' ' + esc(r.unit) + '/L') + '</td></tr>';
        });
        html += '</tbody></table></div>';
        html += '<p class="field-note">Not calculated on this sheet, and why:</p><ul class="plain">';
        (data.calculators.worksheet.not_calculated || []).forEach(function (x) {
            html += '<li><strong>' + esc(x.id === 'osmolarity' ? 'Osmolarity' : 'Energy') + ':</strong> ' + esc(x.reason) + '</li>';
        });
        html += '</ul>';
        html += '<p class="field-note">Checked against the product information and local policy by ______________________  Date ____________</p>';
        html += '<p class="field-note">This sheet adds up what was entered and runs the checks on this page. It does not approve the bag.</p></div>';
        return html;
    }

    function renderTargets(t, data) {
        if (!t.ok) return '<p class="calc-error">' + esc(t.error) + '</p>';
        var html = '<p class="calc-summary">For ' + t.weightKg + ' kg. Each row is that document\u2019s own range multiplied by the weight.</p>';
        html += '<div class="table-wrap"><table class="rec-table"><thead><tr><th>Target</th><th>Document</th><th>Who it applies to</th><th>Per kg</th><th>Per day</th></tr></thead><tbody>';
        t.items.forEach(function (item) {
            item.rows.forEach(function (r, i) {
                html += '<tr><td data-label="Target">' + (i === 0 ? esc(item.name) : '') + '</td>' +
                    '<td data-label="Document"><span>' + esc(r.guideline) + chip(r.source, data) + '</span></td>' +
                    '<td data-label="Who it applies to">' + esc(r.population) + '</td>' +
                    '<td data-label="Per kg">' + r.low_per_kg + (r.high_per_kg === r.low_per_kg ? '' : ' to ' + r.high_per_kg) + '</td>' +
                    '<td data-label="Per day">' + Math.round(r.low) + (r.high === r.low ? '' : ' to ' + Math.round(r.high)) + ' ' + esc(item.unit) + '</td></tr>';
            });
        });
        html += '</tbody></table></div>';
        html += '<p class="field-note">These are the documents\u2019 own figures for the populations named. Choosing which applies is a clinical decision this page does not make.</p>';
        return html;
    }

    function renderChecks(c, data) {
        if (!c.ok) return '<p class="calc-error">' + esc(c.error) + '</p>';
        if (!c.checks.length) return '<p class="muted">Enter dextrose or lipid to see the rate checks.</p>';
        var html = '<div class="table-wrap"><table class="rec-table"><thead><tr><th>Check</th><th>Your figure</th><th>Published limit</th><th>Result</th></tr></thead><tbody>';
        c.checks.forEach(function (x) {
            var limitText, result;
            if (x.id === 'glucose') {
                limitText = 'not above ' + x.max + ' ' + x.unit + ' ' + chip(x.source, data) + '<br><span class="muted">' + esc(x.basis) + '</span>';
                result = x.over ? 'Over the limit' : 'Under the limit';
            } else {
                limitText = x.limits.map(function (l) {
                    return l.value + ' ' + x.unit + ' ' + chip(l.source, data) + '<br><span class="muted">' + esc(l.basis) + '</span>';
                }).join('<hr>');
                result = x.over ? 'Over ' + x.over_limits.map(function (l) { return l.value + ' ' + x.unit; }).join(' and ') : 'Under both figures';
            }
            html += '<tr><td data-label="Check">' + esc(x.name) + '</td>' +
                '<td data-label="Your figure">' + (x.id === 'glucose' ? x.value.toFixed(2) : x.value.toFixed(2)) + ' ' + esc(x.unit) + '</td>' +
                '<td data-label="Published limit">' + limitText + '</td>' +
                '<td data-label="Result">' + esc(result) + '</td></tr>';
        });
        html += '</tbody></table></div>';
        return html;
    }

    function renderCheck(out, data) {
        if (!out.ok) return '<p class="calc-error">' + esc(out.error) + '</p>';
        var html = '<p class="calc-summary">In ' + esc(document.getElementById('tpnVolume').value) + ' mL: calcium ' +
            out.calcium_mmol_l.toFixed(2) + ' mmol/L (' + out.calcium_meq_l.toFixed(2) + ' mEq/L), phosphate ' +
            out.phosphate_mmol_l.toFixed(2) + ' mmol/L.</p>';
        html += '<div class="table-wrap"><table class="rec-table"><thead><tr>' +
            '<th>Limit</th><th>What it applies to</th><th>Calcium limit</th><th>Phosphate limit</th><th>Result</th></tr></thead><tbody>';
        out.rows.forEach(function (r) {
            var verdict = (!r.calcium_over && !r.phosphate_over)
                ? 'Under both figures'
                : (r.calcium_over && r.phosphate_over ? 'Over both figures'
                    : (r.calcium_over ? 'Calcium over the figure' : 'Phosphate over the figure'));
            html += '<tr><td data-label="Limit"><span>' + esc(r.name) + chip(r.source, data) + '</span></td>' +
                '<td data-label="What it applies to">' + esc(r.basis) + '</td>' +
                '<td data-label="Calcium limit">' + r.calcium_mmol_l + ' mmol/L</td>' +
                '<td data-label="Phosphate limit">' + r.phosphate_mmol_l + ' mmol/L</td>' +
                '<td data-label="Result">' + esc(verdict) + '</td></tr>';
        });
        html += '</tbody></table></div>';
        html += '<p class="field-note">Being under a published limit is not proof that a mixture will stay clear. ' +
            'The two figures come from different documents and different conditions, and neither is a dosing guideline.</p>';
        return html;
    }

    function boot() {
        var page = document.getElementById('tpnPage');
        if (!page) return;
        fetch('/data/tpn.json').then(function (r) { return r.json(); }).then(function (d) {
            var order = Object.keys(d.sources);
            var data = { raw: d, order: order };
            var html = '';
            (d.sections || []).forEach(function (sec) {
                html += '<section class="tpn-section" id="' + esc(sec.id) + '"><h2>' + esc(sec.title) + '</h2>' +
                    (sec.intro ? '<p class="section-intro">' + esc(sec.intro) + '</p>' : '');
                Object.keys(sec.fields).forEach(function (k) { html += renderField(k, sec.fields[k], data); });
                html += '</section>';
            });
            var refs = '<section class="tpn-section" id="references"><h2>References</h2><ol class="refs">' +
                order.map(function (id, i) {
                    var s = d.sources[id];
                    return '<li id="ref-' + (i + 1) + '"><strong>' + esc(s.title) + '</strong>' +
                        (s.holder ? ' — ' + esc(s.holder) : '') + (s.publisher ? ' · ' + esc(s.publisher) : '') +
                        ' · read ' + esc(s.read) + '. <a href="' + esc(s.url) + '" rel="noopener">' + esc(s.url) + '</a>' +
                        (s.note ? '<br><span class="muted">' + esc(s.note) + '</span>' : '') + '</li>';
                }).join('') + '</ol></section>';
            page.innerHTML = html + refs;
            document.getElementById('tpnSections').innerHTML = (d.sections || []).map(function (s) {
                return '<li><a href="#' + esc(s.id) + '">' + esc(s.title) + '</a></li>';
            }).join('');

            window.__tpnData = data;
            var tform = document.getElementById('tpnTargets');
            if (tform) {
                tform.addEventListener('submit', function (e) {
                    e.preventDefault();
                    var wt = document.getElementById('tpnWeight').value;
                    var targets = computeTargets(wt, d.calculators.daily_targets.items);
                    var checks = computeChecks({
                        weightKg: wt,
                        dextroseG: document.getElementById('tpnDextrose').value,
                        lipidG: document.getElementById('tpnLipid').value
                    }, d.calculators.daily_targets.checks);
                    document.getElementById('tpnTargetsOut').innerHTML = renderTargets(targets, data) + renderChecks(checks, data);
                });
            }

            var wform = document.getElementById('tpnWorksheet');
            if (wform) {
                wform.addEventListener('submit', function (e) {
                    e.preventDefault();
                    var get = function (id) { var el = document.getElementById(id); return el ? el.value : ''; };
                    var input = { volumeMl: get('wsVolume') };
                    (d.calculators.worksheet.components || []).forEach(function (c) {
                        input[c.id] = get('ws_' + c.id);
                    });
                    var w = computeWorksheet(input, d.calculators.worksheet);
                    var extra = '';
                    var wt = get('wsWeight');
                    if (w.ok && wt) {
                        var checks = computeChecks({ weightKg: wt, dextroseG: input.dextrose, lipidG: input.lipid }, d.calculators.daily_targets.checks);
                        extra = renderChecks(checks, data);
                        var cp = checkLimits({ volumeMl: input.volumeMl, calciumMmol: input.calcium, phosphateMmol: input.phosphate }, d.calculators.calcium_phosphate_check.limits);
                        if (cp.ok) extra += renderCheck(cp, data);
                    }
                    document.getElementById('tpnWorksheetOut').innerHTML = renderWorksheet(w, d) + extra;
                });
            }

            var limits = d.calculators.calcium_phosphate_check.limits;
            var form = document.getElementById('tpnCheck');
            form.addEventListener('submit', function (e) {
                e.preventDefault();
                var out = checkLimits({
                    volumeMl: document.getElementById('tpnVolume').value,
                    calciumMmol: document.getElementById('tpnCalcium').value,
                    phosphateMmol: document.getElementById('tpnPhosphate').value
                }, limits);
                document.getElementById('tpnCheckOut').innerHTML = renderCheck(out, data);
            });
        });
    }

    window.TPN = { checkLimits: checkLimits, computeTargets: computeTargets, computeChecks: computeChecks, computeWorksheet: computeWorksheet, label: label };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
