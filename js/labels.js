/* The antibiotic label page: the form, the preview, the handoff from the
   calculators, and the print step. The label itself is built in
   label-core.js, which knows nothing about the DOM. */
(function () {
    'use strict';

    var STORE_KEY = 'medinfo.calcResults';
    var data = null;
    var concentrationEdited = false;

    function $(id) { return document.getElementById(id); }

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function chip(sourceId) {
        var s = data && data.sources ? data.sources[sourceId] : null;
        if (!s) return '';
        var short = s.type === 'uk_smpc' ? 'SmPC' : (s.type === 'fda_label' ? 'FDA label' : 'Market listing');
        return '<a class="chip" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' +
            esc(short) + (s.pl ? ' ' + esc(s.pl) : '') + '</a>';
    }

    function drug() {
        var id = $('lblDrug').value;
        return data && data.drugs ? data.drugs[id] : null;
    }

    function unit() {
        var d = drug();
        return d && d.calc && d.calc.unit ? d.calc.unit : 'mg';
    }

    // The stability sentence that applies to a prepared bag: the first field in
    // the record that speaks about the diluted or in-use solution.
    var STABILITY_PREFERENCE = [
        'diluted_solution', 'infusion_in_sodium_chloride', 'infusion_in_dextrose',
        'diluted_infusion', 'after_dilution', 'reconstituted_or_diluted', 'in_use',
        'reconstituted', 'reconstituted_water', 'reconstituted_other',
        'reconstituted_concentrate', 'bolus_solution_50mg_ml', 'reconstituted_vial'
    ];

    function stabilityField() {
        var d = drug();
        var st = d && d.stability;
        if (!st) return null;
        for (var i = 0; i < STABILITY_PREFERENCE.length; i++) {
            var f = st[STABILITY_PREFERENCE[i]];
            if (f && f.value) return f;
        }
        var keys = Object.keys(st);
        for (var j = 0; j < keys.length; j++) {
            var k = keys[j];
            if (['unopened', 'microbiological', 'light_protection', 'container_specific', 'freezing'].indexOf(k) >= 0) continue;
            if (st[k] && st[k].value) return st[k];
        }
        // Nothing with a value. If the record does carry a stability field that
        // is pending or has no data, that is the field the expiry rests on, and
        // the label must say which of the two it is.
        for (var m = 0; m < STABILITY_PREFERENCE.length; m++) {
            var g = st[STABILITY_PREFERENCE[m]];
            if (g && (g.status === 'pending' || g.status === 'no_data')) return g;
        }
        for (var n = 0; n < keys.length; n++) {
            var h = st[keys[n]];
            if (h && (h.status === 'pending' || h.status === 'no_data')) return h;
        }
        return null;
    }

    // What the printed expiry rests on. Printed on the label itself, because an
    // expiry from an unverified stability must not look like a verified one.
    function expiryBasis() {
        var st = stabilityField();
        if (!st) {
            return { state: 'none', text: 'No in-use stability is recorded; the expiry is set by local policy.' };
        }
        if (st.status === 'verified') {
            return { state: 'verified', text: 'From the label in-use stability, verified.' };
        }
        if (st.status === 'no_data') {
            return { state: 'no_data', text: 'The source read states no in-use stability; the expiry is set by local policy, not by a source.' };
        }
        return { state: 'pending', text: 'The in-use stability source is UNVERIFIED; confirm the discard time before use.' };
    }

    function fillDrugs() {
        var sel = $('lblDrug');
        var opts = (data.drug_order || Object.keys(data.drugs)).map(function (id) {
            return '<option value="' + esc(id) + '">' + esc(data.drugs[id].generic_name) + '</option>';
        }).join('');
        sel.innerHTML = '<option value="">Select a drug</option>' + opts;
    }

    function fillBrands() {
        var d = drug();
        var sel = $('lblBrand');
        var items = (d && d.egyptian_products) || [];
        sel.innerHTML = '<option value="">Not stated</option>' + items.map(function (p) {
            return '<option value="' + esc(p.name) + '">' + esc(p.name) + '</option>';
        }).join('');
    }

    function fillDiluents() {
        var d = drug();
        var list = (d && d.calc && d.calc.diluents) || [];
        $('lblDiluentList').innerHTML = list.map(function (x) {
            return '<option value="' + esc(x) + '"></option>';
        }).join('');
    }

    function fillHints() {
        var d = drug();
        var st = stabilityField();
        var stability = $('lblStability');
        var range = $('lblRange');

        if (!d) {
            stability.innerHTML = 'Select a drug to see the in-use stability its label states.';
            range.innerHTML = '';
            return;
        }

        var basis = expiryBasis();
        if (st && st.value) {
            stability.innerHTML = '<strong>In-use stability in the record:</strong> ' + esc(st.value) +
                (st.source ? ' ' + chip(st.source) : '') +
                (st.status !== 'verified' ? ' <span class="tag tag-warn">' + (st.status === 'no_data' ? 'No available data' : 'Data pending verification') + '</span>' : '') +
                '. Set the expiry from this and from local policy; nothing is filled in for you.' +
                '<br><span class="lbl-basis lbl-basis--' + esc(basis.state) + '"><strong>What the printed expiry will say:</strong> ' + esc(basis.text) + '</span>';
        } else {
            stability.innerHTML = (st && st.status === 'no_data'
                ? 'No in-use stability is stated in the source read for this product. Set the expiry from local policy and say so on the label.'
                : 'No in-use stability is recorded for this product. Set the expiry from the product information.') +
                '<br><span class="lbl-basis lbl-basis--none"><strong>What the printed expiry will say:</strong> ' + esc(basis.text) + '</span>';
        }

        var c = d.calc || {};
        if (c.infusion_min != null && c.infusion_max != null) {
            range.innerHTML = '<strong>Concentration range in the record:</strong> ' +
                c.infusion_min + ' to ' + c.infusion_max + ' ' + unit() + '/mL ' + chip(c.source) +
                '. A concentration outside it is flagged below.';
        } else if (c.ready_to_use) {
            range.innerHTML = 'This product is supplied ready to infuse at a stated concentration; there is nothing to reconstitute.';
        } else {
            range.innerHTML = 'The label read for this product states no concentration range, so none can be checked.';
        }
    }

    function syncConcentration() {
        var el = $('lblConc');
        $('lblConcUnit').textContent = unit() + '/mL';
        $('lblDoseUnit').textContent = unit();
        if (concentrationEdited) return;
        var c = window.LabelCore.concentration($('lblDose').value, $('lblVolume').value);
        el.value = c === null ? '' : window.LabelCore.trimNumber(c);
    }

    function collect() {
        var d = drug();
        var c = (d && d.calc) || {};
        return {
            patientName: $('lblPatientName').value,
            patientId: $('lblPatientId').value,
            drugId: $('lblDrug').value,
            drugName: d ? d.generic_name : '',
            brand: $('lblBrand').value,
            dose: $('lblDose').value,
            doseUnit: unit(),
            finalVolume: $('lblVolume').value,
            concentration: $('lblConc').value,
            diluent: $('lblDiluent').value,
            rate: $('lblRate').value,
            expiry: $('lblExpiry').value,
            expiryBasis: expiryBasis(),
            preparedBy: $('lblPreparedBy').value,
            size: $('lblSize').value,
            orientation: $('lblOrientation').value,
            concentrationRange: { min: c.infusion_min, max: c.infusion_max },
            prepared: new Date()
        };
    }

    function render() {
        var res = window.LabelCore.model(collect());
        var wrap = $('lblPreviewWrap');
        var root = $('printRoot');
        var errors = $('lblErrors');
        var warnings = $('lblWarnings');
        var dims = window.LabelCore.dims($('lblSize').value, $('lblOrientation').value);

        $('lblDims').textContent = dims.widthMm + ' x ' + dims.heightMm + ' mm, ' + dims.orientation + '.';

        if (!res.ok) {
            wrap.innerHTML = '<p class="lbl-empty">' + res.errors.map(esc).join('<br>') + '</p>';
            root.innerHTML = '';
            errors.hidden = false;
            errors.innerHTML = res.errors.map(esc).join('<br>');
            warnings.hidden = true;
            warnings.innerHTML = '';
            return res;
        }

        var html = window.LabelCore.html(res.model);
        wrap.innerHTML = html;
        root.innerHTML = html;
        // The page is set to the label's own size as soon as the label is
        // valid, so printing (and anything that renders the page to a file)
        // gets the label, not a sheet of A4 with a label on it.
        setPageStyle(res.model);
        errors.hidden = true;
        errors.innerHTML = '';

        if (res.warnings.length) {
            warnings.hidden = false;
            warnings.innerHTML = res.warnings.map(esc).join('<br>');
        } else {
            warnings.hidden = true;
            warnings.innerHTML = '';
        }
        return res;
    }

    function setPageStyle(model) {
        var style = document.getElementById('labelPageStyle');
        if (!style) {
            style = document.createElement('style');
            style.id = 'labelPageStyle';
            document.head.appendChild(style);
        }
        style.textContent = window.LabelCore.pageCss(model);
    }

    function printLabel() {
        var res = render();
        if (!res.ok) {
            $('lblPatientName').focus();
            return;
        }
        setPageStyle(res.model);
        window.print();
    }

    /* ---- reading the calculators' results ----
       The calculators stay separate. Each one stores its own last result, and
       the label reads whatever is there: no wizard, no required order. Every
       field stays editable, and the note says which result each value came
       from so nothing arrives silently. */
    function readResults() {
        try {
            var raw = window.localStorage.getItem(STORE_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch (e) {
            return null;
        }
    }

    function timeOf(iso) {
        if (!iso) return '';
        var d = new Date(iso);
        if (isNaN(d.getTime())) return '';
        return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    }

    function applyResults(res) {
        if (!res) return;
        var notes = [];

        if (res.iv && data.drugs[res.iv.drugId]) {
            $('lblDrug').value = res.iv.drugId;
            fillBrands();
            fillDiluents();
            fillHints();
            if (res.iv.dose) $('lblDose').value = res.iv.dose;
            if (res.iv.finalVolume) $('lblVolume').value = res.iv.finalVolume;
            if (res.iv.concentration != null) {
                concentrationEdited = true;
                $('lblConc').value = res.iv.concentration;
            }
            notes.push('drug, dose, final volume and concentration from the IV preparation result at ' +
                (timeOf(res.iv.at) || 'an earlier time') +
                ' (' + (res.iv.dose || '?') + ' ' + (res.iv.unit || 'mg') + ' in ' +
                (res.iv.finalVolume || '?') + ' mL)');
        }

        // The rate is the mL/hour shown under the IV preparation result. An
        // older stored result from the former rate calculator is still read, so
        // a tab that was open before the change does not lose its number.
        var iv = res.iv || {};
        var rate = res.rate || {};
        if (iv.mlPerHour) {
            $('lblRate').value = iv.mlPerHour;
            notes.push('rate ' + iv.mlPerHour + ' mL/hour from the IV preparation result at ' +
                (timeOf(iv.at) || 'an earlier time') +
                (iv.finalVolume && iv.minutes ? ' (' + iv.finalVolume + ' mL over ' + iv.minutes + ' min)' : ''));
        } else if (rate.mlPerHour) {
            $('lblRate').value = rate.mlPerHour;
            notes.push('rate ' + rate.mlPerHour + ' mL/hour from an earlier infusion rate result at ' +
                (timeOf(rate.at) || 'an earlier time') +
                (rate.volume && rate.minutes ? ' (' + rate.volume + ' mL over ' + rate.minutes + ' min)' : ''));
        }

        if (notes.length) {
            var box = $('lblHandoff');
            box.hidden = false;
            box.innerHTML = 'Read from the calculators: ' + esc(notes.join('; ')) +
                '. Every field stays editable: change anything that does not match the bag in front of you.';
        }
    }

    /* ---- deep links: ?drug=meropenem&patient=...&orientation=landscape ---- */
    function applyQuery() {
        var q = new URLSearchParams(window.location.search);
        if (q.get('drug') && data.drugs[q.get('drug')]) {
            $('lblDrug').value = q.get('drug');
            fillBrands();
            fillDiluents();
            fillHints();
        }
        var map = {
            patient: 'lblPatientName', id: 'lblPatientId', dose: 'lblDose',
            volume: 'lblVolume', diluent: 'lblDiluent', rate: 'lblRate',
            expiry: 'lblExpiry', preparedby: 'lblPreparedBy', brand: 'lblBrand'
        };
        Object.keys(map).forEach(function (key) {
            var v = q.get(key);
            if (v) $(map[key]).value = v;
        });
        if (q.get('concentration')) {
            concentrationEdited = true;
            $('lblConc').value = q.get('concentration');
        }
        if (q.get('size') && window.LabelCore.SIZES[q.get('size')]) {
            $('lblSize').value = q.get('size');
        }
        if (q.get('orientation') === 'landscape') {
            $('lblOrientation').value = 'landscape';
        }
    }

    function clearForm() {
        ['lblPatientName', 'lblPatientId', 'lblDose', 'lblVolume', 'lblConc',
            'lblDiluent', 'lblRate', 'lblExpiry', 'lblPreparedBy'].forEach(function (id) {
                $(id).value = '';
            });
        $('lblDrug').value = '';
        fillBrands();
        fillDiluents();
        fillHints();
        concentrationEdited = false;
        $('lblHandoff').hidden = true;
        render();
        $('lblPatientName').focus();
    }

    function init() {
        if (!$('lblDrug')) return;
        fetch('../data/antibiotics.json').then(function (r) {
            if (!r.ok) throw new Error('The antibiotic data could not be loaded.');
            return r.json();
        }).then(function (json) {
            data = json;
            fillDrugs();
            applyQuery();
            applyResults(readResults());
            syncConcentration();
            fillHints();
            render();

            $('lblDrug').addEventListener('change', function () {
                fillBrands();
                fillDiluents();
                fillHints();
                syncConcentration();
                render();
            });
            ['lblPatientName', 'lblPatientId', 'lblDose', 'lblVolume', 'lblDiluent',
                'lblRate', 'lblExpiry', 'lblPreparedBy', 'lblBrand'].forEach(function (id) {
                    $(id).addEventListener('input', function () {
                        syncConcentration();
                        render();
                    });
                    $(id).addEventListener('change', function () {
                        syncConcentration();
                        render();
                    });
                });
            $('lblConc').addEventListener('input', function () {
                concentrationEdited = true;
                render();
            });
            ['lblSize', 'lblOrientation'].forEach(function (id) {
                $(id).addEventListener('change', render);
            });
            $('lblPrint').addEventListener('click', printLabel);
            $('lblClear').addEventListener('click', clearForm);
        }).catch(function (err) {
            $('lblPreviewWrap').innerHTML = '<p class="lbl-empty">' + esc(err.message) + '</p>';
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
