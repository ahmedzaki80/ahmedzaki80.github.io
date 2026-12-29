/* Pure logic for the printable antibiotic labels: the sizes, the model that
   every printed field comes from, and the markup itself. No DOM here, so the
   tests page can build a label for every record in the data.

   A label carries what the preparer and the nurse need at the bedside: the
   patient, the drug and its dose, the concentration, the diluent, the final
   volume and the rate. Nothing on it is invented: a field the preparer leaves
   empty is not printed. */
(function (global) {
    'use strict';

    // Label sizes in millimetres, before orientation. Landscape swaps width and
    // height, so one size gives both shapes.
    var SIZES = {
        '50x70': { widthMm: 50, heightMm: 70 },
        '50x100': { widthMm: 50, heightMm: 100 },
        '100x100': { widthMm: 100, heightMm: 100 }
    };

    var DEFAULT_SIZE = '50x70';

    function esc(value) {
        return String(value === undefined || value === null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function num(value) {
        var raw = String(value === undefined || value === null ? '' : value).replace(/,/g, '').trim();
        if (raw === '') return NaN;
        var n = parseFloat(raw);
        return isFinite(n) ? n : NaN;
    }

    function round(n, dp) {
        var f = Math.pow(10, dp == null ? 2 : dp);
        return Math.round(n * f) / f;
    }

    // 5 -> "5", 5.5 -> "5.5", 13.3333 -> "13.33"
    function trimNumber(n) {
        return String(round(n, 2));
    }

    function dims(size, orientation) {
        var key = Object.prototype.hasOwnProperty.call(SIZES, size) ? size : DEFAULT_SIZE;
        var s = SIZES[key];
        var landscape = orientation === 'landscape';
        return {
            size: key,
            orientation: landscape ? 'landscape' : 'portrait',
            widthMm: landscape ? s.heightMm : s.widthMm,
            heightMm: landscape ? s.widthMm : s.heightMm
        };
    }

    // Concentration is dose over final volume. Returns null rather than a
    // number when either input is missing, so nothing is printed from a guess.
    function concentration(dose, finalVolume) {
        var d = num(dose);
        var v = num(finalVolume);
        if (!(d > 0) || !(v > 0)) return null;
        return d / v;
    }

    // The dose as it is written on a bag: 1000 mg reads as 1 g, and an IU dose
    // in millions, the way the record and the calculator write it.
    function doseLabel(dose, unit) {
        var d = num(dose);
        if (!(d > 0)) return '';
        var u = text(unit) || 'mg';
        if (u === 'mg' && d >= 1000) return trimNumber(d / 1000) + ' g';
        if (u === 'IU' && d >= 1000000) return trimNumber(d / 1000000) + ' million IU';
        return trimNumber(d) + ' ' + u;
    }

    function stamp(date) {
        var d = date instanceof Date && !isNaN(date.getTime()) ? date : new Date();
        return d.toLocaleDateString('en-GB') + ' ' +
            d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    }

    function text(value) {
        return String(value === undefined || value === null ? '' : value).trim();
    }

    /* Builds the label model from the form. Returns { ok, errors, warnings, model }.
       ok is false when a field the label cannot safely omit is missing. */
    function model(input) {
        var src = input || {};
        var errors = [];
        var warnings = [];

        var patientName = text(src.patientName);
        var patientId = text(src.patientId);
        var drugName = text(src.drugName);
        var diluent = text(src.diluent);
        var rateRaw = text(src.rate);
        var concentrationRaw = text(src.concentration);

        if (!patientName) errors.push('Enter the patient name.');
        if (!patientId) errors.push('Enter the patient number.');
        if (!drugName) errors.push('Select the drug.');
        if (!diluent) errors.push('Enter the diluent.');
        if (!concentrationRaw) errors.push('Enter the concentration that goes on the label.');
        if (!rateRaw) errors.push('Enter the rate in mL/hour, or take it from the infusion rate calculator.');

        var rate = num(rateRaw);
        if (rateRaw && !(rate > 0)) errors.push('The rate must be greater than zero.');

        var dose = text(src.dose);
        var finalVolume = text(src.finalVolume);
        var doseUnit = text(src.doseUnit) || 'mg';

        var volumeNumber = num(finalVolume);
        if (finalVolume && !(volumeNumber > 0)) errors.push('The final volume must be greater than zero.');

        // The concentration printed is the one the preparer confirmed; when the
        // dose and volume are both given, a mismatch with their arithmetic is
        // worth saying out loud, not silently correcting.
        if (concentrationRaw && dose && finalVolume) {
            var derived = concentration(dose, finalVolume);
            var typed = num(concentrationRaw);
            if (derived && isFinite(typed) && Math.abs(derived - typed) > 0.05 * derived) {
                warnings.push('The dose and final volume give ' + trimNumber(derived) + ' ' + doseUnit +
                    '/mL, but the label says ' + trimNumber(typed) + ' ' + doseUnit + '/mL. Check which one is right.');
            }
        }

        var range = src.concentrationRange || {};
        if (range.min != null && range.max != null && concentrationRaw) {
            var value = num(concentrationRaw);
            if (isFinite(value) && (value < range.min || value > range.max)) {
                warnings.push('The concentration is outside the label range of ' + range.min + ' to ' +
                    range.max + ' ' + doseUnit + '/mL.');
            }
        }

        if (!text(src.expiry)) {
            warnings.push('No expiry will be printed. The product label states an in-use stability; set the discard time deliberately.');
        }

        // The expiry is only as good as the stability it came from. The label
        // prints the basis on its face, so a reader cannot mistake an unverified
        // stability for a confirmed one.
        var basis = src.expiryBasis || { state: 'none', text: 'No in-use stability is recorded for this product; the expiry is set by local policy.' };
        if (text(src.expiry) && basis.state !== 'verified') {
            warnings.push('The expiry is printed with its basis shown as not verified. Confirm the discard time against the product information before use.');
        }

        var d = dims(src.size, src.orientation);

        var built = {
            patient: { name: patientName, id: patientId },
            drug: {
                name: drugName,
                brand: text(src.brand),
                dose: dose,
                doseUnit: doseUnit,
                doseLabel: doseLabel(dose, doseUnit),
                drugId: text(src.drugId)
            },
            concentration: concentrationRaw ? concentrationRaw + ' ' + doseUnit + '/mL' : '',
            diluent: diluent,
            finalVolume: finalVolume ? trimNumber(volumeNumber) + ' mL' : '',
            rate: rate > 0 ? trimNumber(rate) + ' mL/hour' : '',
            expiry: text(src.expiry),
            expiryBasis: basis.text,
            expiryBasisState: basis.state,
            preparedBy: text(src.preparedBy),
            prepared: src.prepared instanceof Date ? src.prepared : new Date(),
            size: d.size,
            orientation: d.orientation,
            widthMm: d.widthMm,
            heightMm: d.heightMm,
        };

        return { ok: errors.length === 0, errors: errors, warnings: warnings, model: built };
    }

    function rowsFor(m) {
        var rows = [];
        if (m.diluent) rows.push(['Diluent', m.diluent]);
        if (m.finalVolume) rows.push(['Final volume', m.finalVolume]);
        if (m.concentration) rows.push(['Concentration', m.concentration]);
        if (m.rate) rows.push(['Rate', m.rate]);
        if (m.expiry) rows.push(['Expiry', m.expiry]);
        if (m.expiry && m.expiryBasis) rows.push(['Expiry basis', m.expiryBasis]);
        if (m.preparedBy) rows.push(['Prepared by', m.preparedBy]);
        return rows;
    }

    function html(m) {
        if (!m) return '';
        var rows = rowsFor(m).map(function (row) {
            var warn = row[0] === 'Expiry basis' && m.expiryBasisState !== 'verified';
            return '<div class="label-row' + (warn ? ' label-row--warn' : '') + '">' +
                '<span class="label-key">' + esc(row[0]) + '</span>' +
                '<span class="label-value">' + esc(row[1]) + '</span>' +
                '</div>';
        }).join('');

        return '<div class="label label--' + esc(m.orientation) + ' label--' + esc(m.size) + '" ' +
            'style="width:' + m.widthMm + 'mm;height:' + m.heightMm + 'mm">' +
            '<div class="label-band">IV antibiotic</div>' +
            '<div class="label-body">' +
            '<div class="label-left">' +
            '<div class="label-patient">' +
            '<div><span class="label-key">Patient:</span> ' + esc(m.patient.name) + '</div>' +
            '<div><span class="label-key">ID:</span> ' + esc(m.patient.id) + '</div>' +
            '</div>' +
            '<div class="label-drug">' + esc(m.drug.name) +
            (m.drug.doseLabel ? ' <span class="label-dose">' + esc(m.drug.doseLabel) + '</span>' : '') +
            '</div>' +
            (m.drug.brand ? '<div class="label-brand">' + esc(m.drug.brand) + '</div>' : '') +
            '</div>' +
            '<div class="label-rows">' + rows + '</div>' +
            '</div>' +
            '<div class="label-footer">' + esc(stamp(m.prepared)) +
            ' · locally prepared reference material, pending pharmacist verification, not a validated dispensing system</div>' +
            '</div>';
    }

    function pageCss(m) {
        return '@page { size: ' + m.widthMm + 'mm ' + m.heightMm + 'mm; margin: 0; }';
    }

    global.LabelCore = {
        SIZES: SIZES,
        DEFAULT_SIZE: DEFAULT_SIZE,
        dims: dims,
        model: model,
        html: html,
        rowsFor: rowsFor,
        pageCss: pageCss,
        concentration: concentration,
        doseLabel: doseLabel,
        stamp: stamp,
        trimNumber: trimNumber,
        round: round
    };
})(typeof window !== 'undefined' ? window : globalThis);
