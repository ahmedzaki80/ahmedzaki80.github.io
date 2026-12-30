# MedInfo

Evidence-based drug information for hospital pharmacists, published as a static site on
GitHub Pages: <https://ahmedzaki80.github.io/>

## Structure

```
/index.html                  Homepage: the three workspaces
/css/app.css                 Shared styles for every page except the oncology app
/favicon.svg                 Site icon

/oncology/index.html         Oncology Pharmacy - the original MedInfo app
/oncology/drugs.json         61 oncology drug records, 191 presentations

/antibiotics/index.html      Antibiotics - drug list and search
/antibiotics/drug.html       One antibiotic record, read by ?id=
/antibiotics/calculators.html  IV preparation, renal dose adjustment, infusion rate
/antibiotics/labels.html     Printable IV preparation labels
/data/antibiotics.json       antibiotic records with per-field provenance (count in summary.drugs)
/js/antibiotics.js           List, search and record rendering
/js/calculators.js           Calculator interface
/js/calc-core.js             Calculator logic (no DOM; used by the tests page)
/js/label-core.js            Label model and markup (no DOM; used by the tests page)
/js/labels.js                Label form, preview, print and the calculator handoff
/js/tests.js                 Assertions over the data and the calculators

/nutrition/index.html        Clinical Nutrition (PN) - planned, nothing built
/tests/index.html            Runs the assertions in the browser

/arabic-script/              Separate project (Arabic letter lessons) - not MedInfo
/escape/, /escape2/          Separate projects - not MedInfo
```

The Oncology workspace keeps its own CSS and JavaScript inside `oncology/index.html`. Do not
refactor it as part of an unrelated change.

## Deployment

GitHub Pages serves the `main` branch directly. There is no build step: committing to `main`
publishes within about a minute. `.nojekyll` is present so files are published as they are.

Checklist before pushing:

1. Open the changed pages locally (`python3 -m http.server` in the repository root).
2. Load `/tests/` and confirm every check passes.
3. Check the touched pages at 390 px wide.
4. Confirm `/oncology/` still searches, calculates and prints.
5. Push, then reload the live URL with a cache-busting query.

## Backup of the pre-expansion site

- Git tag `pre-expansion-2026-12-29` (commit `db49f93`), and branch `medinfo-v2`.
- `/oncology/index.html` and `/oncology/drugs.json` are that content, still served live.
- Restore the old root site with `git checkout pre-expansion-2026-12-29 -- index.html drugs.json`.

## Clinical data rules

These apply to every workspace and every future record.

1. Nothing is invented. A concentration, dilution volume, stability period, dose or renal
   adjustment comes from a document that was actually read, and the document is cited.
2. Each clinical field carries its own source and the date it was read. A record also carries a
   `last_verified` date.
3. Where a field cannot be verified, it is left empty and marked as requiring verification. It is
   never filled from memory or from a similar drug.
4. Manufacturer information and institutional protocol are kept separate. An institutional slot
   is empty until a protocol is supplied; the label's numbers are never copied into it.
5. Paid databases (Lexicomp, AHFS, Sanford, Micromedex, UpToDate) are not cited unless their
   content has actually been read under a subscription.
6. Calculators present results as clinical decision support. No calculator output is presented as
   an approved preparation or dose.

## Adding an oncology drug

`oncology/drugs.json` is an object keyed by drug id. Each record needs `generic_name`,
`brand_names`, `drug_class`, `category`, `indications`, `routes`, `preparation`
{status, dilution, infusion_time}, `warnings`, `adverse_effects`, `references[]` and `products[]`.
Each product needs `brand_name`, `active_ingredient`, `concentration`, `presentations`, `route`,
`vial_use_policy` and `iv_preparation`, and every `iv_preparation` must carry a `source` string
naming the document and the date it was checked. Search matches the key, generic name, brand names
and `search_aliases`.

## Adding an antibiotic drug

`data/antibiotics.json` has this shape:

```
{
  "schema_version": 1,
  "policy": { ... },                 // the rules above, in the file itself
  "sources": { "<id>": { type, title, url, read, ... } },
  "drug_order": ["meropenem", ...],  // display order
  "drugs": { "<id>": { ...record } }
}
```

Each record holds `generic_name`, `atc`, `drug_class`, `last_verified`, `indications`,
`formulations`, `vials`, `route`, `egyptian_products`, then sections `reconstitution`,
`administration`, `stability`, `compatibility`, `dosing`, `renal`, `references`.

Every clinical field is a wrapper:

```
{ "value": ..., "source": "<source id>", "status": "verified" }
{ "value": null, "source": null, "status": "unverified", "note": "why it is missing" }
```

`source` must exist in `sources`, and `status` must be one of `verified`, `unverified`,
`not_applicable`. The tests page enforces all three rules.

`renal.institutional` stays `{"status": "not_supplied"}` until a local protocol is supplied.

To make a drug work in the IV preparation calculator, add its `calc` block:

```
"calc": { "unit": "mg", "vial_strengths": [500, 1000], "reconstituted_concentration": 50,
          "infusion_min": 1, "infusion_max": 20, "diluents": ["0.9% sodium chloride"],
          "source": "<source id>", "note": "where each number comes from" }
```

Set a value to `null` when the label does not state it. The calculator then refuses to compute
that step rather than assuming a number.

## Labels

`/antibiotics/labels.html` prints a preparation label for an IV antibiotic. A label carries the
patient name, the patient number, the drug and its dose, the concentration, the diluent, the final
volume and the rate. Expiry and prepared-by are optional and print only when filled.

- Three sizes, 50 x 70 mm, 50 x 100 mm and 100 x 100 mm, each in portrait or landscape. Landscape
  swaps width and height, so one size gives both shapes.
- The page size is set to the label's own size as soon as the label is valid, so printing produces
  the label and not a sheet with a label on it.
- The only figure the page derives is the concentration (dose ÷ final volume), and it says so when
  the typed concentration disagrees with that arithmetic. The expiry is never derived: the record's
  in-use stability is quoted beside the field, and the preparer sets the discard time.
- The drug, dose, final volume, concentration and rate are read from the IV preparation result,
  held in `localStorage` under `medinfo.calcResults`. The rate is the mL/hour that result shows
  when a duration is entered. The calculators stay separate and nothing is chained: the label
  reads whatever is there, says where each value came from, and every field can be typed over.
- A label is refused while the patient name, patient number, drug, diluent, concentration or rate
  is missing.
- Deep links: `/antibiotics/labels.html?drug=meropenem` prefills the drug, and the drug record has
  a "Print a label for this drug" link. The form also accepts `patient`, `id`, `dose`, `volume`,
  `concentration`, `diluent`, `rate`, `expiry`, `preparedby`, `size` and `orientation`.

## Tests

`/tests/` runs in the browser against the published data. It checks that every verified field
resolves to a real source, that no verified field is empty, that every unverified field explains
itself, that every record has a last-reviewed date and an empty institutional slot, that the
calculator blocks are internally consistent, that the calculators handle their edge cases, and
that a label builds for every record with the fields it must carry, in both orientations.
7510 checks; all should pass before a push.

## Known limitations

- The Oncology workspace is a single file with no automated tests; its features are verified by
  hand on each change.
- `oncology/drugs.json` is 778 KB and is fetched in full on the first search.
- Y-site compatibility, drug-by-drug incompatibilities, light protection and container-specific
  stability are marked as requiring verification in most antibiotic records, because the labels
  read do not give them.
- Imipenem/cilastatin has no current UK SmPC, so that record uses the FDA label; its paediatric
  weight-based table and haemodialysis section are marked as requiring verification.
- The IV preparation calculator covers the drugs whose record carries the values it needs. For imipenem/cilastatin and
  colistin the labels give a reconstitution volume but no stated concentration, so the calculator
  stops and says so.
- The Egyptian Drug Authority register is behind an image captcha, so Egyptian presentations come
  from a public Egyptian price and availability listing and are labelled as such, not as
  regulator-confirmed.
- Clinical Nutrition is a planned page only; nothing is built.
- The label prints the expiry only when the preparer enters one. It does not compute a beyond-use
  time from the stability text, because that depends on diluent, concentration and container.

## Roadmap

- Stage 2: three-workspace homepage, oncology preserved at `/oncology/`, shells. Done.
- Stage 3: the first eleven antibiotic records with per-field provenance. Done.
- Stage 4: three calculators plus the tests page. Done.
- Stage 5: mobile pass at 390 px alongside each stage. Done per stage.
- Stage 6: this document.
- Labels: printable IV antibiotic labels, portrait or landscape, fed by the calculators. Done.
- Not started: Clinical Nutrition (PN), which the brief marks as a future module.
