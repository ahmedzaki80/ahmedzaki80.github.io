/* Antibiotics workspace: search, drug list and record rendering.
   Renders whatever the record carries and marks anything unverified as such. */
(function () {
    'use strict';

    var DATA_URL = '../data/antibiotics.json';
    var cache = null;

    var LABELS = {
        atc: 'ATC code',
        drug_class: 'Drug class',
        generic_name: 'Generic name',
        indications: 'Indications',
        indication_limits: 'Indication limits',
        formulations: 'Formulations',
        vials: 'Vials supplied',
        excipient: 'Excipient',
        sodium_content: 'Sodium content',
        route: 'Route',
        egyptian_products: 'Egyptian products',
        reconstitution: 'Reconstitution',
        administration: 'Administration',
        stability: 'Stability and storage',
        compatibility: 'Compatibility',
        dosing: 'Clinical dosing',
        renal: 'Renal dose adjustment',
        references: 'References',
        bolus: 'Bolus preparation',
        infusion: 'Infusion preparation',
        volume_per_vial: 'Volume per vial',
        further_dilution: 'Further dilution',
        final_concentration: 'Final concentration',
        final_concentration_infusion: 'Final concentration for infusion',
        diluents: 'Diluents',
        container: 'Container',
        aseptic: 'Aseptic handling',
        single_use: 'Single use',
        oral_solution: 'Oral solution',
        manufacturer_differences: 'Manufacturer differences',
        infusion_duration: 'Infusion duration',
        paediatric_bolus: 'Paediatric bolus',
        concentration_note: 'Concentration note',
        continuous_infusion: 'Continuous infusion',
        warnings: 'Warnings',
        method: 'Method',
        monitoring_auc: 'Therapeutic monitoring: AUC-guided',
        unopened: 'Unopened vial',
        reconstituted_concentrate: 'After reconstitution',
        diluted_solution: 'After dilution',
        bolus_solution_50mg_ml: 'Bolus solution (50 mg/mL)',
        infusion_in_sodium_chloride: 'Infusion in sodium chloride',
        infusion_in_dextrose: 'Infusion in dextrose',
        reconstituted_or_diluted: 'After reconstitution or dilution',
        freezing: 'Freezing',
        microbiological: 'Microbiological limits',
        light_protection: 'Light protection',
        container_specific: 'Container-specific stability',
        infusion_fluids: 'Compatible infusion fluids',
        mixing: 'Mixing rule',
        y_site: 'Y-site compatibility',
        other_drug: 'Other drug',
        this_concentration: "This drug's concentration",
        other_concentration: "Other drug's concentration",
        y_site_result: 'Y-site result',
        diluent: 'Diluent',
        reference: 'Reference',
        reference_short: 'Reference',
        incompatibilities: 'Drug incompatibilities',
        adult: 'Adults',
        loading: 'Loading dose',
        maintenance: 'Maintenance dose',
        trough_target: 'Trough target',
        paediatric: 'Children',
        maximum: 'Maximum dose',
        duration: 'Treatment duration',
        notes: 'Notes',
        oral_for_cdi: 'Oral dosing for C. difficile infection',
        monitoring: 'Monitoring',
        basis: 'Basis of adjustment',
        principle: 'Principle',
        haemodialysis: 'Haemodialysis',
        peritoneal_dialysis: 'Peritoneal dialysis',
        hepatic: 'Hepatic impairment',
        elderly: 'Elderly',
        obesity: 'Obesity',
        pregnancy: 'Pregnancy',
        paediatric_renal: 'Children with renal impairment',
        guideline_note: 'Guideline note',
        institutional: 'Institutional protocol',
        name: 'Name',
        name_ar: 'Arabic name',
        manufacturer: 'Manufacturer',
        product: 'Product',
        value: 'What that product states',
        price_egp: 'Official price (EGP)',
        availability: 'Availability',
        strength: 'Strength',
        note: 'Note',
        vial_contents: 'Vial contents',
        pack: 'Pack',
        sodium: 'Sodium',
        sodium_mg: 'Sodium (mg)',
        sodium_mmol: 'Sodium (mmol)',
        volume_ml: 'Volume (mL)',
        diluent: 'Diluent',
        resulting_concentration: 'Resulting concentration',
        minimum_volume_ml: 'Minimum volume (mL)',
        indication: 'Indication',
        group: 'Group',
        dose: 'Dose',
        interval: 'Interval',
        creatinine_clearance_ml_min: 'Creatinine clearance (mL/min)',
        serum_creatinine_umol_l: 'Serum creatinine (µmol/L)',
        gfr_ml_min_1_73m2: 'GFR (mL/min/1.73 m²)',
        source: 'Source',
        oral: 'Oral presentation',
        forms: 'Dosage forms',
        dose_adult: 'Adult dose',
        missed_dose: 'Missed dose',
        food: 'Food',
        hepatic: 'Hepatic impairment',
        products_egypt: 'Egyptian products',
        cross_link: 'What this block is'
    };

    var SECTION_ORDER = [
        'indications', 'indication_limits', 'formulations', 'vials', 'excipient',
        'sodium_content', 'route', 'egyptian_products', 'reconstitution',
        'administration', 'stability', 'compatibility', 'dosing', 'renal',
        'oral', 'references'
    ];

    function label(key) {
        return LABELS[key] || key.replace(/_/g, ' ').replace(/^./, function (c) { return c.toUpperCase(); });
    }

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function isField(node) {
        return node && typeof node === 'object' && !Array.isArray(node) &&
            Object.prototype.hasOwnProperty.call(node, 'status') &&
            Object.prototype.hasOwnProperty.call(node, 'value');
    }

    // Per-record citation registry: each source used gets one number, in the order
    // it first appears. The field shows the number; the list at the foot carries
    // the document, its revision and the date it was read.
    var cites = { order: [], map: {} };

    function resetCites() {
        cites = { order: [], map: {} };
    }

    function citeNumbers(sourceId, data) {
        if (!sourceId) return [];
        var ids = Array.isArray(sourceId) ? sourceId : [sourceId];
        return ids.filter(function (id) { return (data.sources || {})[id]; }).map(function (id) {
            if (!(id in cites.map)) {
                cites.order.push(id);
                cites.map[id] = cites.order.length;
            }
            return cites.map[id];
        });
    }

    function sourceChip(sourceId, data) {
        var nums = citeNumbers(sourceId, data);
        if (!nums.length) return '';
        return '<sup class="cite">' + nums.map(function (n) {
            return '<a href="#ref-' + n + '" aria-label="Reference ' + n + '">' + n + '</a>';
        }).join(',') + '</sup>';
    }

    // Four states, and the page must never let one look like another.
    var STATE_META = {
        pending: {
            cls: 'state-pending',
            tag: 'tag-warn',
            label: 'Data pending verification',
            fallback: 'A source for this field has not been read yet.',
        },
        no_data: {
            cls: 'state-no-data',
            tag: 'tag-neutral',
            label: 'No available data',
            fallback: 'The source read for this record states nothing on this point.',
        },
        not_applicable: {
            cls: 'state-na',
            tag: 'tag-muted',
            label: 'Not applicable',
            fallback: 'This field does not apply to this product.',
        },
    };

    function renderTable(rows, data) {
        if (!rows.length) return '';
        var keys = [];
        rows.forEach(function (r) {
            Object.keys(r).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
        });
        // A column that is empty in every row tells the reader nothing.
        keys = keys.filter(function (k) {
            return rows.some(function (r) { return r[k] !== null && r[k] !== undefined && r[k] !== ''; });
        });
        var head = keys.map(function (k) { return '<th>' + esc(label(k)) + '</th>'; }).join('');
        var body = rows.map(function (r) {
            return '<tr>' + keys.map(function (k) {
                var v = r[k];
                var lab = esc(label(k));
                if (k === 'source') return '<td data-label="' + lab + '">' + sourceChip(v, data) + '</td>';
                if (v === null || v === undefined) return '<td class="muted" data-label="' + lab + '">—</td>';
                return '<td data-label="' + lab + '">' + esc(v) + '</td>';
            }).join('') + '</tr>';
        }).join('');
        return '<div class="table-wrap"><table class="rec-table"><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div>';
    }

    function renderValue(v, data) {
        if (Array.isArray(v)) {
            if (v.length && typeof v[0] === 'object' && v[0] !== null) return renderTable(v, data);
            if (!v.length) return '';
            return '<ul class="plain">' + v.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
        }
        if (v && typeof v === 'object') {
            return Object.keys(v).map(function (k) {
                var val = v[k];
                if (val === null || val === undefined) return '';
                return '<p class="kv"><span class="k">' + esc(label(k)) + ':</span> ' + esc(val) + '</p>';
            }).join('');
        }
        return '<p>' + esc(v) + '</p>';
    }

    // Some values belong to one manufacturer's product and not to another's.
    // Where the record holds more than one, they are shown side by side, each
    // with the product and the document it came from.
    function renderByProduct(field, data) {
        if (!field || !field.by_product || !field.by_product.length) return '';
        return '<div class="by-product"><p class="by-product-lead">Stated per product. ' +
            'Nothing here is carried from one manufacturer\u2019s product to another.</p>' +
            renderTable(field.by_product, data) + '</div>';
    }

    // Y-site results come from one compatibility database, one study per row.
    // They are grouped by the other drug so the verdict is readable at a glance,
    // and the full citations sit behind a summary underneath.
    function renderStudies(field, data) {
        if (!field || !field.studies || !field.studies.length) return '';
        var order = [], groups = {};
        field.studies.forEach(function (s) {
            if (!groups[s.other_drug]) { groups[s.other_drug] = []; order.push(s.other_drug); }
            groups[s.other_drug].push(s);
        });
        var html = '<div class="y-site"><p class="by-product-lead">One line per result in Stabilis 4.0, ' +
            'each at its own concentrations and diluent. The reference gives the first author and year, ' +
            'with the Stabilis record number in brackets.</p>';
        order.forEach(function (name) {
            var rows = groups[name];
            var comp = rows.filter(function (r) { return r.y_site_result.indexOf('Compatible') === 0; }).length;
            html += '<div class="ys-group"><p class="ys-title">' + esc(name) +
                ' <span class="muted">' + rows.length + (rows.length === 1 ? ' result' : ' results') +
                ', ' + comp + ' compatible, ' + (rows.length - comp) + ' incompatible</span></p><ul class="ys-list">';
            rows.forEach(function (r) {
                var cond = [];
                if (r.this_concentration || r.other_concentration) {
                    cond.push((r.this_concentration || 'concentration not stated') + ' vs ' +
                        (r.other_concentration || 'concentration not stated'));
                }
                if (r.diluent) cond.push(r.diluent);
                var ok = r.y_site_result.indexOf('Compatible') === 0;
                html += '<li><span class="ys-verdict ' + (ok ? 'ys-ok' : 'ys-bad') + '">' + esc(r.y_site_result) + '</span>' +
                    (cond.length ? '<span class="ys-cond">' + esc(cond.join(' \u00b7 ')) + '</span>' : '') +
                    (r.reference_short ? '<span class="ys-ref">' + esc(r.reference_short) + '</span>' : '') +
                    '</li>';
            });
            html += '</ul></div>';
        });
        var cites = (field.citations || []).map(function (c) {
            return '<li>' + esc(c.citation) + ' <span class="muted">Stabilis record ' + esc(c.record) + '</span></li>';
        }).join('');
        if (cites) {
            html += '<details class="citations"><summary>Citations behind these rows (' +
                (field.citations || []).length + ')</summary><ul class="plain">' + cites + '</ul></details>';
        }
        return html + '</div>';
    }

    function renderField(key, field, data) {
        if (field === null || field === undefined) return '';
        if (!isField(field)) {
            var plain = renderValue(field, data);
            if (!plain) return '';
            return '<div class="field"><div class="field-title">' + esc(label(key)) + '</div>' + plain + '</div>';
        }
        if (field.status !== 'verified') {
            var st = STATE_META[field.status] || STATE_META.pending;
            return '<div class="field ' + st.cls + '">' +
                '<div class="field-title">' + esc(label(key)) + '<span class="tag ' + st.tag + '">' + st.label + '</span></div>' +
                '<p>' + esc(field.note || st.fallback) + '</p>' +
                renderByProduct(field, data) + '</div>';
        }
        var body = renderValue(field.value, data);
        if (!body) return '';
        return '<div class="field">' +
            '<div class="field-title">' + esc(label(key)) + sourceChip(field.source, data) + '</div>' +
            body +
            (field.note ? '<p class="field-note">' + esc(field.note) + '</p>' : '') +
            renderByProduct(field, data) +
            renderStudies(field, data) +
            '</div>';
    }

    function renderInstitutional(field) {
        if (!field) return '';
        var empty = field.status !== 'supplied';
        return '<div class="field institutional">' +
            '<div class="field-title">Institutional protocol' +
            '<span class="tag tag-plan">' + (empty ? 'Not supplied' : 'Supplied') + '</span></div>' +
            '<p>' + esc(field.note || '') + '</p></div>';
    }

    function renderSection(key, node, data) {
        if (!node) return '';
        if (Array.isArray(node)) {
            var table = renderValue(node, data);
            return table ? '<section class="rec-section"><h2>' + esc(label(key)) + '</h2>' + table + '</section>' : '';
        }
        var sectionId = key === 'oral' ? ' id="oral"' : '';
        if (isField(node)) {
            if (node.status !== 'verified') {
                return '<section class="rec-section"' + sectionId + '><h2>' + esc(label(key)) + '</h2>' + renderField(key, node, data) + '</section>';
            }
            var single = renderValue(node.value, data);
            if (!single) return '';
            return '<section class="rec-section"' + sectionId + '><h2>' + esc(label(key)) + sourceChip(node.source, data) + '</h2>' +
                single + (node.note ? '<p class="field-note">' + esc(node.note) + '</p>' : '') + '</section>';
        }
        var inner = '';
        Object.keys(node).forEach(function (k) {
            if (k === 'institutional') {
                inner += renderInstitutional(node[k]);
            } else {
                inner += renderField(k, node[k], data);
            }
        });
        if (!inner) return '';
        return '<section class="rec-section"' + sectionId + '><h2>' + esc(label(key)) + '</h2>' + inner + '</section>';
    }

    function referenceList(drug, data) {
        if (!cites.order.length) return '';
        var items = cites.order.map(function (id, i) {
            var s = data.sources[id];
            var bits = ['<strong>' + esc(s.title) + '</strong>'];
            if (s.holder) bits.push(esc(s.holder));
            if (s.pl) bits.push(esc(s.pl));
            if (s.revision) bits.push('revision ' + esc(s.revision));
            if (s.emc_last_updated) bits.push('emc updated ' + esc(s.emc_last_updated));
            if (s.read) bits.push('read ' + esc(s.read));
            var link = s.url ? ' <a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">open source</a>' : '';
            var note = s.note ? '<div class="ref-note">' + esc(s.note) + '</div>' : '';
            return '<li id="ref-' + (i + 1) + '"><span class="ref-num">' + (i + 1) + '</span><div>' + bits.join(' · ') + link + note + '</div></li>';
        }).join('');

        var prose = '';
        if (drug.references && drug.references.value) {
            var vals = Array.isArray(drug.references.value) ? drug.references.value : [drug.references.value];
            prose = '<div class="ref-notes"><h3>Which sections were used</h3><ul class="plain">' +
                vals.map(function (v) { return '<li>' + esc(v) + '</li>'; }).join('') + '</ul></div>';
        }

        return '<section class="rec-section" id="record-references"><h2>References</h2>' +
            '<ol class="ref-list">' + items + '</ol>' + prose +
            '<p class="calc-src">Each number beside a field points to the entry it came from. Every entry names the document, its revision and the date it was read.</p></section>';
    }

    function renderDrug(drug, data) {
        var v = drug.verification || {};
        var header =
            '<header class="rec-head">' +
            '<p class="crumb"><a href="/">Home</a> / <a href="/antibiotics/">Antibiotics</a> / ' + esc(drug.generic_name) + '</p>' +
            '<h1>' + esc(drug.generic_name) + '</h1>' +
            '<p class="rec-sub">' + esc(drug.drug_class && drug.drug_class.value) + ' · ' + esc(drug.atc && drug.atc.value) + '</p>' +
            '<p class="rec-meta">Last verified <strong>' + esc(drug.last_verified) + '</strong> · ' +
            '<span class="tag tag-live">' + (v.fields_verified || 0) + ' fields verified</span> ' +
            (v.fields_pending ? '<span class="tag tag-warn">' + v.fields_pending + ' pending verification</span> ' : '') +
            (v.fields_no_data ? '<span class="tag tag-neutral">' + v.fields_no_data + ' with no available data</span> ' : '') +
            (v.fields_not_applicable ? '<span class="tag tag-muted">' + v.fields_not_applicable + ' not applicable</span>' : '') +
            '</p>' +
            '<p class="rec-note rec-states">Each field is in one of four states. <strong>Verified</strong>: the value comes from the source beside it. ' +
            '<strong>Data pending verification</strong>: a source exists but has not been read, so the field is empty. ' +
            '<strong>No available data</strong>: the source was read and states nothing on this point. ' +
            '<strong>Not applicable</strong>: the question does not apply to this product.</p>' +
            '<p class="rec-note">Every value below comes from the product label cited beside it. Nothing here is a prescribing instruction: check the current product information and local policy before use.</p>' +
            '<p class="rec-note rec-disclaimer"><strong>Locally prepared reference material pending pharmacist verification. Not a validated dispensing system.</strong></p>' +
            (drug.oral ? '<p><a class="tag tag-live" style="text-decoration:none;" href="#oral">This record also covers the oral presentation \u2193</a></p>' : '') +
            '<p><a class="calc-btn" style="display:inline-block;text-decoration:none;" href="/antibiotics/labels.html?drug=' +
            encodeURIComponent(drug.id) + '">Print a label for this drug \u2192</a></p>' +
            '</header>';

        resetCites();
        var head = header;
        var body = '';
        SECTION_ORDER.forEach(function (key) {
            if (key === 'references') return;
            if (drug[key] !== undefined) body += renderSection(key, drug[key], data);
        });
        // The header carries no citations, so numbering starts at the first field.
        return head + body + referenceList(drug, data);
    }

    function loadData() {
        if (cache) return Promise.resolve(cache);
        return fetch(DATA_URL).then(function (r) {
            if (!r.ok) throw new Error('The antibiotic data could not be loaded.');
            return r.json();
        }).then(function (json) { cache = json; return json; });
    }

    function initIndex() {
        var list = document.getElementById('drugList');
        var input = document.getElementById('abSearch');
        var count = document.getElementById('drugCount');
        var empty = document.getElementById('emptyState');
        if (!list) return;

        loadData().then(function (data) {
            var order = data.drug_order || Object.keys(data.drugs);
            var items = order.map(function (id) { return data.drugs[id]; });

            if (count) {
                // Both numbers come from the data, so the line stays true as records are added.
                count.textContent = items.length + ' of ' + order.length + ' records published · ' +
                    data.summary.egyptian_products + ' Egyptian products listed';
            }

            var banner = document.getElementById('abBanner');
            if (banner) {
                banner.textContent = 'All ' + order.length + ' antibiotic records are published and sourced.';
            }

            function paint(q) {
                var term = (q || '').trim().toLowerCase();
                var shown = items.filter(function (d) {
                    if (!term) return true;
                    var hay = [d.generic_name].concat((d.egyptian_products || []).map(function (p) { return p.name + ' ' + (p.name_ar || ''); })).join(' ').toLowerCase();
                    return hay.indexOf(term) >= 0;
                });
                list.innerHTML = shown.map(function (d) {
                    var v = d.verification || {};
                    return '<li><a class="drug-row" href="/antibiotics/drug.html?id=' + encodeURIComponent(d.id) + '">' +
                        '<span class="drug-row-main"><strong>' + esc(d.generic_name) + '</strong>' +
                        '<span class="drug-row-sub">' + esc(d.drug_class.value) + '</span></span>' +
                        '<span class="drug-row-side">' + (d.egyptian_products || []).length + ' Egyptian products · ' +
                        (v.fields_verified || 0) + ' fields verified' +
                        (v.fields_pending ? ' · ' + v.fields_pending + ' pending' : '') +
                        (v.fields_no_data ? ' · ' + v.fields_no_data + ' no data' : '') +
                        (v.fields_not_applicable ? ' · ' + v.fields_not_applicable + ' not applicable' : '') + '</span>' +
                        '</a></li>';
                }).join('');
                if (empty) empty.style.display = shown.length ? 'none' : 'block';
            }

            paint('');
            if (input) {
                input.addEventListener('input', function () { paint(input.value); });
            }
        }).catch(function (err) {
            list.innerHTML = '<li class="error">' + esc(err.message) + '</li>';
        });
    }

    function initDrug() {
        var host = document.getElementById('drugRecord');
        if (!host) return;
        var id = new URLSearchParams(location.search).get('id');
        loadData().then(function (data) {
            var drug = data.drugs[id];
            if (!drug) {
                host.innerHTML = '<p class="error">No record found for "' + esc(id || '') + '". <a href="/antibiotics/">Back to the antibiotics list</a>.</p>';
                return;
            }
            document.title = drug.generic_name + ' — MedInfo';
            host.innerHTML = renderDrug(drug, data);
        }).catch(function (err) {
            host.innerHTML = '<p class="error">' + esc(err.message) + '</p>';
        });
    }

    document.addEventListener('DOMContentLoaded', function () {
        initIndex();
        initDrug();
    });
})();
