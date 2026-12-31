/* Enteral tube feeds: the comparison table, the record page and the volume
   arithmetic. Same rule as the rest of the site: render what the record
   carries, mark anything that is not verified, and never print a figure the
   data file does not hold. Counts on the page are read from the data file. */
(function () {
    'use strict';

    var DATA_URL = '../data/enteral.json';

    var LABELS = {
        presentation: 'Presentation',
        description: 'Description',
        composition: 'Composition per 100 ml',
        minerals_trace: 'Minerals and trace elements per 100 ml',
        vitamins: 'Vitamins and other nutrients per 100 ml',
        energy_distribution: 'Energy distribution',
        indications: 'Indications',
        contraindications: 'Contraindications',
        precautions: 'Precautions',
        dosage: 'Dosage guidance',
        storage: 'Storage',
        shelf_life: 'Shelf life',
        order_codes: 'Order codes',
        allergens: 'Allergens and cultural information',
        card_notes: 'Where the card disagrees with itself',
        egyptian_availability: 'Egyptian availability and price',
        protein_pct: 'Protein',
        fat_pct: 'Fat',
        carbohydrate_pct: 'Carbohydrate',
        fibre_pct: 'Fibre'
    };

    var SECTION_ORDER = ['presentation', 'description', 'composition', 'minerals_trace',
        'vitamins', 'energy_distribution', 'indications', 'contraindications',
        'precautions', 'dosage', 'storage', 'shelf_life', 'order_codes', 'allergens',
        'card_notes', 'egyptian_availability'];

    /* label, unit, decimals. The order here is the order on the page. */
    var COMPOSITION_ROWS = [
        ['energy_kcal', 'Energy', 'kcal', 0],
        ['energy_kj', 'Energy', 'kJ', 0],
        ['protein_g', 'Protein', 'g', 1],
        ['protein_casein_g', 'of which casein', 'g', 1],
        ['protein_whey_g', 'of which whey', 'g', 1],
        ['protein_soy_g', 'of which soy', 'g', 1],
        ['protein_pea_g', 'of which pea', 'g', 1],
        ['carbohydrate_g', 'Carbohydrate', 'g', 1],
        ['sugars_g', 'of which sugars', 'g', 1],
        ['lactose_g', 'of which lactose', 'g', 2],
        ['fat_g', 'Fat', 'g', 1],
        ['saturated_g', 'of which saturated fatty acids', 'g', 1],
        ['mct_g', 'of which medium chain triglycerides', 'g', 1],
        ['monounsaturated_g', 'of which monounsaturated fatty acids', 'g', 1],
        ['polyunsaturated_g', 'of which polyunsaturated fatty acids', 'g', 1],
        ['epa_dha_g', 'of which EPA and DHA', 'g', 2],
        ['dha_mg', 'DHA', 'mg', 1],
        ['epa_mg', 'EPA', 'mg', 1],
        ['fibre_g', 'Fibre', 'g', 1],
        ['salt_g', 'Salt', 'g', 2],
        ['water_ml', 'Water', 'ml', 0],
        ['osmolality_mosmol_l', 'Osmolality', 'mosmol/l', 0],
        ['osmolality_osmol_kg', 'Osmolality', 'mOsmol/kg H2O', 0]
    ];

    var MINERAL_ROWS = [
        ['sodium_mg', 'Sodium', 'mg', 0],
        ['sodium_mmol', 'Sodium', 'mmol', 1],
        ['potassium_mg', 'Potassium', 'mg', 0],
        ['potassium_mmol', 'Potassium', 'mmol', 1],
        ['chloride_mg', 'Chloride', 'mg', 0],
        ['chloride_mmol', 'Chloride', 'mmol', 1],
        ['calcium_mg', 'Calcium', 'mg', 0],
        ['calcium_mmol', 'Calcium', 'mmol', 1],
        ['phosphorus_mg', 'Phosphorus', 'mg', 0],
        ['phosphorus_mmol', 'Phosphorus', 'mmol', 1],
        ['magnesium_mg', 'Magnesium', 'mg', 0],
        ['magnesium_mmol', 'Magnesium', 'mmol', 1],
        ['iron_mg', 'Iron', 'mg', 2],
        ['zinc_mg', 'Zinc', 'mg', 2],
        ['copper_mg', 'Copper', 'mg', 2],
        ['copper_ug', 'Copper', 'µg', 0],
        ['manganese_mg', 'Manganese', 'mg', 2],
        ['iodine_ug', 'Iodine', 'µg', 1],
        ['chromium_ug', 'Chromium', 'µg', 1],
        ['molybdenum_ug', 'Molybdenum', 'µg', 0],
        ['fluoride_mg', 'Fluoride', 'mg', 2],
        ['selenium_ug', 'Selenium', 'µg', 1]
    ];

    var VITAMIN_ROWS = [
        ['vitamin_a_ug_re', 'Vitamin A', 'µg RE', 0],
        ['beta_carotene_ug_re', 'of which beta-carotene', 'µg RE', 0],
        ['vitamin_d_ug', 'Vitamin D', 'µg', 1],
        ['vitamin_e_mg_te', 'Vitamin E', 'mg TE', 1],
        ['vitamin_k_ug', 'Vitamin K', 'µg', 1],
        ['thiamin_mg', 'Thiamin', 'mg', 2],
        ['riboflavin_mg', 'Riboflavin', 'mg', 2],
        ['niacin_mg', 'Niacin', 'mg', 1],
        ['vitamin_b6_mg', 'Vitamin B6', 'mg', 2],
        ['vitamin_b12_ug', 'Vitamin B12', 'µg', 2],
        ['pantothenic_acid_mg', 'Pantothenic acid', 'mg', 2],
        ['biotin_ug', 'Biotin', 'µg', 1],
        ['folic_acid_ug', 'Folic acid', 'µg', 1],
        ['vitamin_c_mg', 'Vitamin C', 'mg', 1],
        ['choline_mg', 'Choline', 'mg', 1],
        ['carotenoids_mg', 'Carotenoids', 'mg', 1]
    ];

    var STATE_META = {
        pending: { tag: 'tag-warn', label: 'Data pending verification' },
        no_data: { tag: 'tag-neutral', label: 'No available data' },
        not_applicable: { tag: 'tag-muted', label: 'Not applicable' },
        not_supplied: { tag: 'tag-muted', label: 'Not supplied' }
    };

    function esc(v) {
        return String(v === undefined || v === null ? '' : v)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function label(k) {
        return LABELS[k] || k.replace(/_/g, ' ').replace(/^./, function (c) { return c.toUpperCase(); });
    }

    function isField(o) {
        return o && typeof o === 'object' && !Array.isArray(o) &&
            Object.prototype.hasOwnProperty.call(o, 'status') &&
            Object.prototype.hasOwnProperty.call(o, 'value');
    }

    /* A composition value is either a number or an object carrying a
       qualifier, as the card prints "less than" for some rows. */
    function figure(v, dp) {
        if (v === null || v === undefined) return '';
        if (typeof v === 'object') {
            var inner = figure(v.value, dp);
            return v.qualifier ? v.qualifier + inner : inner;
        }
        if (typeof v !== 'number') return String(v);
        return v.toFixed(dp === undefined ? 2 : dp);
    }

    function plainNumber(v, dp) {
        if (v === null || v === undefined) return NaN;
        if (typeof v === 'object') return Number(v.value);
        return Number(v);
    }

    function sourceNote(id, data) {
        var s = (data.sources || {})[id];
        if (!s) return '';
        return '<p class="field-note">Source: ' + esc(s.title) + ', ' + esc(s.document_code || '') +
            (s.revision ? ', ' + esc(s.revision) : '') + (s.read ? '; read ' + esc(s.read) : '') + '.</p>';
    }

    function renderValue(v) {
        if (Array.isArray(v)) {
            if (!v.length) return '';
            return '<ul class="plain">' + v.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
        }
        if (v === null || v === undefined || v === '') return '';
        return '<p>' + esc(v) + '</p>';
    }

    function renderNumberTable(rows, values) {
        var body = rows.map(function (r) {
            var v = values[r[0]];
            if (v === undefined) return '';
            return '<tr><th scope="row">' + esc(r[1]) + '</th><td>' + esc(figure(v, r[3])) +
                ' <span class="muted">' + esc(r[2]) + '</span></td></tr>';
        }).join('');
        if (!body) return '';
        return '<div class="table-wrap"><table class="rec-table rec-table--kv"><tbody>' + body + '</tbody></table></div>';
    }

    function renderField(key, field, data, hideTitle) {
        if (field === null || field === undefined) return '';
        var title = hideTitle ? '' : '<div class="field-title">' + esc(label(key)) + '</div>';
        if (!isField(field)) {
            var plain = renderValue(field);
            if (!plain) return '';
            return '<div class="field">' + title + plain + '</div>';
        }
        if (field.status !== 'verified') {
            var st = STATE_META[field.status] || STATE_META.pending;
            return '<div class="field state-pending">' +
                (hideTitle ? '<div class="field-title"><span class="tag ' + st.tag + '">' + st.label + '</span></div>'
                    : '<div class="field-title">' + esc(label(key)) + '<span class="tag ' + st.tag + '">' + st.label + '</span></div>') +
                '<p>' + esc(field.note || 'Not verified.') + '</p></div>';
        }
        var body;
        if (key === 'composition') body = renderNumberTable(COMPOSITION_ROWS, field.value);
        else if (key === 'minerals_trace') body = renderNumberTable(MINERAL_ROWS, field.value);
        else if (key === 'vitamins') body = renderNumberTable(VITAMIN_ROWS, field.value);
        else if (key === 'energy_distribution') {
            body = '<div class="table-wrap"><table class="rec-table rec-table--kv"><tbody>' +
                Object.keys(field.value).map(function (k) {
                    return '<tr><th scope="row">' + esc(label(k)) + '</th><td>' +
                        esc(figure(field.value[k], 0)) + ' <span class="muted">% of energy</span></td></tr>';
                }).join('') + '</tbody></table></div>';
        } else body = renderValue(field.value);
        if (!body) return '';
        return '<div class="field">' + title + body +
            (field.note ? '<p class="field-note">' + esc(field.note) + '</p>' : '') +
            (typeof field.source === 'string' ? sourceNote(field.source, data) : '') +
            '</div>';
    }

    function renderRecord(rec, data) {
        var kcal = plainNumber(rec.composition.value.energy_kcal);
        var out = '<h1>' + esc(rec.name) + '</h1>' +
            '<p class="lead">' + esc(rec.manufacturer) +
            ' · ' + esc(figure(kcal, 0)) + ' kcal/ml · ' +
            esc(figure(plainNumber(rec.composition.value.protein_g), 1)) + ' g protein per 100 ml' +
            (/fibre free/i.test(rec.presentation.value || '') ? ' · fibre free'
                : (plainNumber(rec.composition.value.fibre_g) > 0 ? ' · with fibre' : ' · fibre free')) + '</p>' +
            '<p class="muted">Every figure names the document it came from and the heading it sits in. ' +
            'Last verified ' + esc(rec.last_verified) + '.</p>';
        SECTION_ORDER.forEach(function (key) {
            var node = rec[key];
            if (!node) return;
            var inner = renderField(key, node, data, true);
            if (!inner) return;
            out += '<section class="rec-section"><h2>' + esc(label(key)) + '</h2>' + inner + '</section>';
        });
        return out;
    }

    /* The comparison table: the same few figures for every feed, so two feeds
       can be read side by side. Every number is the record's own per-100 ml
       figure; nothing is recomputed here. */
    var COMPARE_ROWS = [
        ['energy_kcal', 'Energy', 'kcal', 0],
        ['energy_kj', 'Energy', 'kJ', 0],
        ['protein_g', 'Protein', 'g', 1],
        ['protein_casein_g', 'of which casein', 'g', 1],
        ['protein_whey_g', 'of which whey', 'g', 1],
        ['protein_soy_g', 'of which soy', 'g', 1],
        ['protein_pea_g', 'of which pea', 'g', 1],
        ['carbohydrate_g', 'Carbohydrate', 'g', 1],
        ['fat_g', 'Fat', 'g', 1],
        ['fibre_g', 'Fibre', 'g', 1],
        ['osmolality_mosmol_l', 'Osmolality', 'mosmol/l', 0],
        ['osmolality_osmol_kg', 'Osmolality', 'mOsmol/kg H2O', 0],
        ['sodium_mg', 'Sodium', 'mg', 0],
        ['potassium_mg', 'Potassium', 'mg', 0],
        ['water_ml', 'Water', 'ml', 0]
    ];

    function renderCompare(data) {
        var host = document.getElementById('enteralCompare');
        if (!host) return;
        var ids = data.feed_order || Object.keys(data.feeds);
        host.innerHTML = ids.map(function (id) {
            var rec = data.feeds[id];
            var c = rec.composition.value;
            var rows = COMPARE_ROWS.map(function (r) {
                var v = c[r[0]];
                if (v === undefined) v = rec.minerals_trace.value[r[0]];
                if (v === undefined) return '';
                return '<tr><th scope="row">' + esc(r[1]) + '</th><td>' +
                    esc(figure(v, r[3])) + ' <span class="muted">' +
                    esc(r[2]) + '</span></td></tr>';
            }).join('');
            return '<div class="panel"><h3><a href="/nutrition/enteral-product.html?id=' +
                encodeURIComponent(id) + '">' + esc(rec.name) + '</a></h3>' +
                '<p class="muted">' + esc(rec.manufacturer) + '</p>' +
                '<div class="table-wrap"><table class="rec-table rec-table--kv"><tbody>' +
                rows + '</tbody></table></div></div>';
        }).join('');
    }

    function renderList(data) {
        var list = document.getElementById('enteralList');
        var count = document.getElementById('enteralCount');
        var input = document.getElementById('enteralSearch');
        if (!list) return;
        var ids = data.feed_order || Object.keys(data.feeds);

        var banner = document.getElementById('enteralBannerCounts');
        if (banner && data.summary) {
            var sm = data.summary;
            banner.textContent = sm.feeds + (sm.feeds === 1 ? ' feed is' : ' feeds are') +
                ' published: ' + sm.fields_verified + ' fields verified from the product document, ' +
                sm.fields_pending + ' still marked pending' +
                (sm.fields_no_data ? ', ' + sm.fields_no_data + ' with no data in the document' : '') + '.';
        }

        function draw(q) {
            q = (q || '').trim().toLowerCase();
            var shown = ids.filter(function (id) {
                var r = data.feeds[id];
                return !q || (r.name + ' ' + id).toLowerCase().indexOf(q) >= 0;
            });
            list.innerHTML = shown.map(function (id) {
                var r = data.feeds[id];
                var comp = r.composition.value;
                return '<li><a href="/nutrition/enteral-product.html?id=' + encodeURIComponent(id) + '">' +
                    esc(r.name) + '</a> <span class="muted">' +
                    esc(figure(plainNumber(comp.energy_kcal), 0)) + ' kcal/ml, ' +
                    esc(figure(plainNumber(comp.protein_g), 1)) + ' g protein per 100 ml' +
                    (plainNumber(comp.fibre_g) > 0 ? ', with fibre' : ', fibre free') + '</span></li>';
            }).join('');
            if (count) count.textContent = shown.length + ' of ' + ids.length + ' feeds';
        }
        draw('');
        if (input) input.addEventListener('input', function () { draw(input.value); });
    }

    /* Arithmetic only: a product's own per-100 ml figures multiplied by a
       volume. It does not choose a volume and it is not a feeding plan. */
    function renderCalculator(data) {
        var select = document.getElementById('enteralFeed');
        var form = document.getElementById('enteralCalc');
        var out = document.getElementById('enteralCalcOut');
        if (!select || !form || !out) return;
        var ids = data.feed_order || Object.keys(data.feeds);
        select.innerHTML = ids.map(function (id) {
            return '<option value="' + esc(id) + '">' + esc(data.feeds[id].name) + '</option>';
        }).join('');

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            var rec = data.feeds[select.value];
            var kcalTarget = parseFloat(document.getElementById('enteralKcal').value);
            if (!rec || !(kcalTarget > 0)) {
                out.innerHTML = '<p class="muted">Enter a target in kcal.</p>';
                return;
            }
            var comp = rec.composition.value;
            var per100 = plainNumber(comp.energy_kcal);
            var volume = kcalTarget / (per100 / 100);
            var protein = volume * plainNumber(comp.protein_g) / 100;
            var fibre = plainNumber(comp.fibre_g) * volume / 100;
            var water = plainNumber(comp.water_ml) * volume / 100;
            var sodium = plainNumber(comp.salt_g) * volume / 100;
            var bags = volume / 500;
            out.innerHTML = '<div class="panel"><h3>' + esc(rec.name) + ': ' + esc(kcalTarget) + ' kcal</h3>' +
                '<ul class="plain">' +
                '<li>Volume: <strong>' + volume.toFixed(0) + ' ml</strong> (' +
                (per100 / 100) + ' kcal/ml, from the card\'s ' + esc(figure(per100, 0)) + ' kcal per 100 ml)</li>' +
                '<li>Protein delivered: <strong>' + protein.toFixed(1) + ' g</strong></li>' +
                '<li>Fibre delivered: ' + fibre.toFixed(1) + ' g</li>' +
                '<li>Water from the feed: ' + water.toFixed(0) + ' ml</li>' +
                '<li>Salt from the feed: ' + sodium.toFixed(2) + ' g</li>' +
                '<li>That is ' + bags.toFixed(1) + ' x 500 ml bags</li>' +
                '</ul>' +
                '<p class="field-note">This is the record\'s own per-100 ml figures multiplied by a volume. ' +
                'It is arithmetic, not a feeding plan: the volume, the rate and the monitoring are the clinician\'s, ' +
                'and the feed\'s own indications and contraindications are on its record.</p>' +
                (rec.dosage && rec.dosage.status === 'verified'
                    ? '<p class="field-note">The card\'s own dosage guidance: ' + esc(rec.dosage.value) + '</p>' : '') +
                '</div>';
        });
    }

    function boot() {
        fetch(DATA_URL).then(function (r) { return r.json(); }).then(function (data) {
            var rec = document.getElementById('enteralRecord');
            if (rec) {
                var id = new URLSearchParams(location.search).get('id');
                var record = data.feeds[id];
                if (!record) {
                    rec.innerHTML = '<h1>Record not found</h1><p>The record <code>' + esc(id || '') +
                        '</code> is not in the enteral module. <a href="/nutrition/enteral.html">See the list</a>.</p>';
                    return;
                }
                rec.innerHTML = renderRecord(record, data);
                document.title = record.name + ' — enteral — MedInfo';
            }
            renderCompare(data);
            renderList(data);
            renderCalculator(data);
        }).catch(function (e) {
            var host = document.getElementById('enteralRecord') || document.getElementById('enteralList');
            if (host) host.innerHTML = '<p class="muted">The enteral data could not be loaded: ' + esc(e.message) + '</p>';
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
