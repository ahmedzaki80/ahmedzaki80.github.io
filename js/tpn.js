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
        bag: 'Bag', calcium: 'Calcium', phosphate: 'Phosphate'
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
                return '<div class="table-wrap"><table class="rec-table"><thead><tr>' +
                    keys.map(function (k) { return '<th>' + esc(label(k)) + '</th>'; }).join('') +
                    '</tr></thead><tbody>' + v.map(function (r) {
                        return '<tr>' + keys.map(function (k) { return '<td data-label="' + esc(label(k)) + '">' + esc(r[k]) + '</td>'; }).join('') + '</tr>';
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

    window.TPN = { checkLimits: checkLimits, label: label };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
