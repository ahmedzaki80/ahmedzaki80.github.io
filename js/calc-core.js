/* Pure calculation logic for the antibiotic calculators.
   No DOM here, so the tests page can call the same functions. */
(function (global) {
    'use strict';

    function num(x) {
        var n = typeof x === 'number' ? x : parseFloat(String(x).replace(/,/g, ''));
        return isFinite(n) ? n : NaN;
    }

    // Dose units convert only inside one family. IU of colistimethate sodium is
    // not interchangeable with mg of the same salt, and mg of colistimethate is
    // not mg of colistin base activity, so nothing crosses those boundaries here.
    var DOSE_UNITS = {
        'mg': { base: 'mg', factor: 1 },
        'mg imipenem': { base: 'mg', factor: 1 },
        'mg piperacillin': { base: 'mg', factor: 1 },
        'g': { base: 'mg', factor: 1000 },
        'microgram': { base: 'mg', factor: 0.001 },
        'IU': { base: 'IU', factor: 1 }
    };

    function convertDose(value, fromUnit, toUnit) {
        var n = num(value);
        var from = DOSE_UNITS[fromUnit];
        var to = DOSE_UNITS[toUnit];
        if (!from || !to) {
            return { ok: false, error: 'This calculator does not know the unit ' + (from ? toUnit : fromUnit) + '.' };
        }
        if (from.base !== to.base) {
            return { ok: false, error: 'A dose in ' + fromUnit + ' cannot be converted to ' + toUnit + ': they measure different things.' };
        }
        if (!(n > 0)) {
            return { ok: false, error: 'Enter a dose greater than zero.' };
        }
        return { ok: true, value: n * from.factor / to.factor, factor: from.factor / to.factor };
    }

    function ivPreparation(input) {
        var dose = num(input.dose);
        var vial = num(input.vialStrength);
        var conc = num(input.reconstitutedConcentration);
        var finalVolume = num(input.finalVolume);

        var errors = [];
        if (!(dose > 0)) errors.push('Enter a prescribed dose greater than zero.');
        if (!(vial > 0)) errors.push('Select a vial strength.');
        if (!(conc > 0)) errors.push('No reconstituted concentration is recorded for this product, so the drug volume cannot be calculated.');
        if (!(finalVolume > 0)) errors.push('Enter a final infusion volume greater than zero.');
        if (errors.length) return { ok: false, errors: errors };

        var drugVolume = dose / conc;
        var vials = Math.ceil(dose / vial);
        var diluentVolume = finalVolume - drugVolume;
        var finalConcentration = dose / finalVolume;

        if (diluentVolume <= 0) {
            return {
                ok: false,
                errors: ['The final volume (' + finalVolume + ' mL) is smaller than the drug volume (' +
                    round(drugVolume, 2) + ' mL). Increase the final volume or use a more concentrated preparation.'],
            };
        }

        var warnings = [];
        var notes = [];
        var unit = input.unit || 'mg';
        var range = input.concentrationRange || {};

        if (range.min == null || range.max == null) {
            warnings.push('The label read does not state a concentration range for this product, so the final concentration cannot be checked against it. Verify against the product information.');
        } else if (range.min === range.max) {
            // The label states one concentration for infusion, not a band. Below it
            // is a normal dilution; only exceeding it contradicts the label.
            if (finalConcentration > range.max) {
                warnings.push('The final concentration (' + round(finalConcentration, 2) + ' ' + unit + '/mL) is above the ' +
                    range.max + ' ' + unit + '/mL the label states for infusion.');
            } else {
                notes.push('The label states ' + range.max + ' ' + unit + '/mL for infusion. This preparation is ' +
                    round(finalConcentration, 2) + ' ' + unit + '/mL, below that.');
            }
        } else if (finalConcentration < range.min || finalConcentration > range.max) {
            var basis = input.rangeBasis === 'stability'
                ? ' for which the label states stability'
                : '';
            warnings.push('The final concentration is outside the ' + range.min + ' to ' + range.max + ' ' + unit +
                '/mL range' + basis + '.');
        }

        // A dose typed in grams into a milligram field gives a volume no syringe can
        // measure and a concentration that looks plausible. Say so.
        if (drugVolume < 0.2) {
            warnings.push('The drug volume is only ' + round(drugVolume, 3) + ' mL, which cannot be measured accurately. ' +
                'Check the dose: this field takes ' + unit + ', so 1 g is entered as 1000.');
        }

        return {
            ok: true,
            drugVolume: drugVolume,
            vials: vials,
            diluentVolume: diluentVolume,
            finalConcentration: finalConcentration,
            totalVolume: finalVolume,
            warnings: warnings,
            notes: notes,
        };
    }

    function creatinineClearance(input) {
        var age = num(input.age);
        var weight = num(input.weight);
        var scr = num(input.serumCreatinine);
        var female = input.sex === 'female';

        var errors = [];
        if (!(age > 0) || age > 120) errors.push('Enter an age between 1 and 120 years.');
        if (!(weight > 0) || weight > 400) errors.push('Enter a body weight between 1 and 400 kg.');
        if (!(scr > 0) || scr > 20) errors.push('Enter a serum creatinine between 0 and 20 mg/dL. If your value is in \u00b5mol/L, divide it by 88.4 first: 88.4 \u00b5mol/L is 1 mg/dL.');
        if (errors.length) return { ok: false, errors: errors };

        var crcl = ((140 - age) * weight) / (72 * scr);
        if (female) crcl *= 0.85;

        var warnings = [];
        if (age < 18) warnings.push('The Cockcroft-Gault equation is not validated in children. Use the paediatric method named in the product label.');
        if (crcl > 130) warnings.push('The result is above 130 mL/min; Cockcroft-Gault tends to overestimate in this range and the value should be interpreted with care.');
        if (input.weightAssumption !== 'actual') {
            warnings.push('This result uses actual body weight. The label does not tell you which weight to use; ideal or adjusted body weight may be more appropriate in obesity and must be chosen deliberately.');
        }

        return { ok: true, crcl: crcl, warnings: warnings };
    }

    function infusionRate(input) {
        var volume = num(input.volume);
        var minutes = num(input.durationMinutes);
        var dose = input.dose === '' || input.dose == null ? null : num(input.dose);

        var errors = [];
        if (!(volume > 0)) errors.push('Enter an infusion volume greater than zero.');
        if (!(minutes > 0)) errors.push('Enter an infusion duration greater than zero.');
        if (dose !== null && !(dose > 0)) errors.push('The dose must be greater than zero when given.');
        if (errors.length) return { ok: false, errors: errors };

        var mlPerHour = volume / (minutes / 60);
        var out = { ok: true, mlPerHour: mlPerHour, mlPerMinute: volume / minutes };
        if (dose !== null) {
            out.dosePerHour = dose / (minutes / 60);
            out.dosePerMinute = dose / minutes;
        }
        return out;
    }

    function round(n, dp) {
        var f = Math.pow(10, dp == null ? 2 : dp);
        return Math.round(n * f) / f;
    }

    global.CalcCore = {
        ivPreparation: ivPreparation,
        convertDose: convertDose,
        DOSE_UNITS: DOSE_UNITS,
        creatinineClearance: creatinineClearance,
        infusionRate: infusionRate,
        round: round,
    };
})(typeof window !== 'undefined' ? window : globalThis);
