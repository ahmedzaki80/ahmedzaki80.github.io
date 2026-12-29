/* UI for the antibiotic calculators. Logic lives in calc-core.js. */
(function () {
    'use strict';

    var data = null;

    function $(id) { return document.getElementById(id); }
    function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

    function chip(sourceId) {
        var s = data && data.sources ? data.sources[sourceId] : null;
        if (!s) return '';
        var short = s.type === 'uk_smpc' ? 'SmPC' : (s.type === 'fda_label' ? 'FDA label' : 'Market listing');
        return '<a class="chip" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(short) + (s.pl ? ' ' + esc(s.pl) : '') + '</a>';
    }

    // The label reads these results. Every successful calculation stores its own
    // result here; the three calculators stay separate and the label takes
    // whatever the last result of each kind holds. Nothing is chained.
    var STORE_KEY = 'medinfo.calcResults';

    function store() {
        try {
            var raw = window.localStorage.getItem(STORE_KEY);
            return raw ? JSON.parse(raw) : {};
        } catch (e) {
            return {};
        }
    }

    function saveResult(kind, payload) {
        var all = store();
        payload.at = new Date().toISOString();
        all[kind] = payload;
        try { window.localStorage.setItem(STORE_KEY, JSON.stringify(all)); } catch (e) { /* storage off: the label page still works on its own */ }
    }

    function toLabel() {
        window.location.href = '/antibiotics/labels.html';
    }

    function wireToLabel(box) {
        var btn = box.querySelector('[data-to-label]');
        if (!btn) return;
        btn.addEventListener('click', toLabel);
    }

    function load() {
        return fetch('../data/antibiotics.json').then(function (r) {
            if (!r.ok) throw new Error('The antibiotic data could not be loaded.');
            return r.json();
        }).then(function (j) {
            data = j;
            var opts = (j.drug_order || []).map(function (id) {
                return '<option value="' + esc(id) + '">' + esc(j.drugs[id].generic_name) + '</option>';
            }).join('');
            ['ivDrug', 'rnDrug'].forEach(function (id) {
                var el = $(id);
                if (el) el.innerHTML = '<option value="">Select a drug</option>' + opts;
            });
            return j;
        });
    }

    function fillVials() {
        var drug = data.drugs[$('ivDrug').value];
        var sel = $('ivVial');
        var unitEl = $('ivUnit');
        if (!drug) {
            sel.innerHTML = '<option value="">Select a vial</option>';
            return;
        }
        var c = drug.calc;
        unitEl.textContent = c.unit;
        var unitSel = $('ivDoseUnit');
        if (unitSel) {
            var units = c.dose_units && c.dose_units.length ? c.dose_units : [c.unit];
            unitSel.innerHTML = units.map(function (u) {
                return '<option value="' + esc(u) + '">' + esc(u) + '</option>';
            }).join('');
        }
        sel.innerHTML = '<option value="">Select a vial</option>' + c.vial_strengths.map(function (v) {
            return '<option value="' + v + '">' + (c.unit === 'IU' ? (v / 1000000) + ' million IU' : v + ' mg') + '</option>';
        }).join('');
        var note = $('ivSource');
        note.innerHTML = 'Values used: ' + esc(c.note) + ' ' + chip(c.source) +
            (c.reconstituted_concentration_derivation
                ? '<br><strong>Derived, not stated:</strong> ' + esc(c.reconstituted_concentration_derivation)
                : '');
    }

    function runIv() {
        var drug = data.drugs[$('ivDrug').value];
        var box = $('ivResult');
        box.hidden = false;
        if (!drug) { box.innerHTML = '<p class="error">Select a drug first.</p>'; return; }
        var c = drug.calc;

        if (c.reconstituted_concentration == null) {
            box.innerHTML = '<p class="error"><strong>Cannot calculate.</strong> The label read for ' + esc(drug.generic_name) +
                ' does not state a reconstituted concentration, so the drug volume cannot be derived from it. ' + esc(c.note) + '</p>' +
                '<p class="calc-src">Source: ' + chip(c.source) + '</p>';
            return;
        }

        // The dose is entered in whatever unit the prescriber used, and the
        // record's own unit is what the arithmetic runs in.
        var enteredUnit = ($('ivDoseUnit') && $('ivDoseUnit').value) || c.unit;
        var conv = window.CalcCore.convertDose($('ivDose').value, enteredUnit, c.unit);
        if (!conv.ok) {
            box.innerHTML = '<p class="error">' + esc(conv.error) + '</p>';
            return;
        }
        var doseInRecordUnit = conv.value;

        var res = window.CalcCore.ivPreparation({
            dose: doseInRecordUnit,
            vialStrength: $('ivVial').value,
            reconstitutedConcentration: c.reconstituted_concentration,
            finalVolume: $('ivVolume').value,
            concentrationRange: { min: c.infusion_min, max: c.infusion_max },
            rangeBasis: c.range_basis || null,
            unit: c.unit,
        });

        if (!res.ok) {
            box.innerHTML = '<p class="error">' + res.errors.map(esc).join('<br>') + '</p>';
            return;
        }

        var u = c.unit === 'IU' ? 'IU' : 'mg';

        // Infusion rate from the same inputs plus a duration, when one is given.
        var rateHtml = '';
        var savedRate = null;
        var minutes = $('ivMinutes') ? $('ivMinutes').value : '';
        if (minutes !== '') {
            var rate = window.CalcCore.infusionRate({
                volume: $('ivVolume').value,
                durationMinutes: minutes,
                dose: doseInRecordUnit,
            doseUnit: c.unit,
            enteredUnit: enteredUnit,
            });
            if (!rate.ok) {
                rateHtml = '<p class="calc-warn">' + rate.errors.map(esc).join('<br>') + '</p>';
            } else {
                savedRate = window.CalcCore.round(rate.mlPerHour, 1);
                rateHtml = '<p>Infusion rate: <strong>' + window.CalcCore.round(rate.mlPerHour, 1) + ' mL/hour</strong> (' +
                    window.CalcCore.round(rate.mlPerMinute, 2) + ' mL/min)</p>' +
                    '<p>Dose rate: <strong>' + window.CalcCore.round(rate.dosePerHour, 1) + ' ' + u + '/hour</strong> (' +
                    window.CalcCore.round(rate.dosePerMinute, 2) + ' ' + u + '/min)</p>' +
                    '<p class="calc-src">The duration is the one you entered; check the infusion time the label gives for this drug and dilution.</p>';
            }
        }

        box.innerHTML =
            '<p class="calc-ok">Preparation summary</p>' +
            '<ul class="plain">' +
            '<li>Dose used: <strong>' + window.CalcCore.round(doseInRecordUnit, 3) + ' ' + esc(c.unit) + '</strong>' +
            (enteredUnit !== c.unit ? '<span class="calc-hint"> (entered as ' + window.CalcCore.round(parseFloat($('ivDose').value), 3) + ' ' + esc(enteredUnit) + ')</span>' : '') +
            '</li>' +
            '<li>Drug volume: <strong>' + window.CalcCore.round(res.drugVolume, 2) + ' mL</strong></li>' +
            '<li>Vials needed: <strong>' + res.vials + '</strong></li>' +
            '<li>Diluent volume: <strong>' + window.CalcCore.round(res.diluentVolume, 2) + ' mL</strong></li>' +
            '<li>Total volume after adding the drug: <strong>' + window.CalcCore.round(res.totalVolume, 2) + ' mL</strong>' +
            '<span class="calc-hint"> (' + window.CalcCore.round(res.drugVolume, 2) + ' mL drug + ' +
            window.CalcCore.round(res.diluentVolume, 2) + ' mL diluent)</span></li>' +
            '<li>Concentration in that total volume: <strong>' + window.CalcCore.round(res.finalConcentration, 2) + ' ' + u + '/mL</strong></li>' +
            '</ul>' +
            rateHtml +
            (res.warnings.length ? '<p class="calc-warn">' + res.warnings.map(esc).join('<br>') + '</p>' : '') +
            (res.notes && res.notes.length ? '<p class="calc-note">' + res.notes.map(esc).join('<br>') + '</p>' : '') +
            '<p class="calc-src">Reconstituted concentration ' + c.reconstituted_concentration + ' ' + u + '/mL, from ' + chip(c.source) +
            '. Vial strengths from the same source. This is arithmetic on the values shown; check the product information before preparation.</p>' +
            '<p><button class="calc-btn" type="button" data-to-label>Use these on a label \u2192</button></p>';

        saveResult('iv', {
            drugId: $('ivDrug').value,
            drugName: drug.generic_name,
            dose: $('ivDose').value,
            finalVolume: $('ivVolume').value,
            concentration: window.CalcCore.round(res.finalConcentration, 2),
            unit: c.unit,
            // The rate shown under the preparation result, when a duration was
            // given. The label takes it from here.
            mlPerHour: savedRate,
            minutes: minutes,
        });
        wireToLabel(box);
    }

    function runRenal() {
        var box = $('rnResult');
        box.hidden = false;
        var res = window.CalcCore.creatinineClearance({
            age: $('rnAge').value,
            weight: $('rnWeight').value,
            serumCreatinine: $('rnScr').value,
            sex: $('rnSex').value,
            weightAssumption: 'actual',
        });
        if (!res.ok) {
            box.innerHTML = '<p class="error">' + res.errors.map(esc).join('<br>') + '</p>';
            return;
        }
        var drug = data.drugs[$('rnDrug').value];
        var html = '<p class="calc-ok">Creatinine clearance: <strong>' + window.CalcCore.round(res.crcl, 1) + ' mL/min</strong></p>' +
            '<p class="calc-src">Cockcroft-Gault with actual body weight. The label does not state which weight to use; ideal or adjusted weight must be chosen deliberately.</p>' +
            (res.warnings.length ? '<p class="calc-warn">' + res.warnings.map(esc).join('<br>') + '</p>' : '');

        if (drug) {
            var r = drug.renal || {};
            var rows = (r.adults && r.adults.value) || [];
            html += '<p class="calc-ok">' + esc(drug.generic_name) + ': the label\'s renal table</p>';
            if (rows.length) {
                html += '<div class="table-wrap"><table class="rec-table"><thead><tr>' +
                    Object.keys(rows[0]).map(function (k) { return '<th>' + esc(k.replace(/_/g, ' ')) + '</th>'; }).join('') +
                    '</tr></thead><tbody>' + rows.map(function (row) {
                        return '<tr>' + Object.keys(row).map(function (k) {
                            return '<td data-label="' + esc(k.replace(/_/g, ' ')) + '">' + esc(row[k]) + '</td>';
                        }).join('') + '</tr>';
                    }).join('') + '</tbody></table></div>';
                html += '<p class="calc-src">Match the calculated clearance to the band yourself; this tool does not choose a dose. ' +
                    (r.basis ? esc(r.basis.value) + ' ' + chip(r.basis.source) : '') + '</p>';
            } else {
                html += '<p class="calc-warn">No adult renal table is recorded for this drug.</p>';
            }
            if (r.institutional) {
                html += '<p class="calc-src"><strong>Institutional protocol:</strong> ' + esc(r.institutional.note || 'Not supplied') + '</p>';
            }
            html += '<p class="calc-warn">This is clinical decision support. The dose is chosen by the prescriber or pharmacist against the label table and local policy.</p>';
        }
        box.innerHTML = html;
    }

    document.addEventListener('DOMContentLoaded', function () {
        if (!$('ivDrug')) return;
        load().then(function () {
            $('ivDrug').addEventListener('change', fillVials);
            $('ivRun').addEventListener('click', runIv);
            $('rnRun').addEventListener('click', runRenal);
        }).catch(function (e) {
            var box = $('ivResult');
            box.hidden = false;
            box.innerHTML = '<p class="error">' + esc(e.message) + '</p>';
        });
    });
})();
