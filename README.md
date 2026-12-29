# MedInfo

Evidence-based drug information for hospital pharmacists, published as a static site on
GitHub Pages: <https://ahmedzaki80.github.io/>

## Structure

```
/index.html                  Homepage: the three workspaces
/css/app.css                 Shared styles for the homepage and the workspace shells
/favicon.svg                 Site icon

/oncology/index.html         Oncology Pharmacy — the original MedInfo app, unchanged
/oncology/drugs.json         61 oncology drug records, 191 presentations

/antibiotics/index.html      Antibiotics & Antimicrobials — drug list and search
/antibiotics/drug.html       One antibiotic record, read by ?id=
/data/antibiotics.json       Antibiotic records with per-field provenance (wave 1: 3 of 11 drugs)
/js/antibiotics.js           List, search and record rendering for the antibiotics workspace
/nutrition/index.html        Clinical Nutrition (PN) — planned, nothing built

/arabic-script/              Separate project (Arabic letter lessons) — not part of MedInfo
/escape/, /escape2/          Separate projects — not part of MedInfo
```

The Oncology workspace keeps its own CSS and JavaScript inside `oncology/index.html`, which is
served byte-for-byte as it was before the platform expansion. Do not refactor it as part of an
unrelated change.

## Deployment

GitHub Pages serves the `main` branch of this repository directly. There is no build step:
committing to `main` publishes the site within about a minute. `.nojekyll` is present so that
files and folders are published exactly as they are in the repository.

Deploy checklist:

1. Open the changed pages locally or in a preview branch.
2. Check the homepage and any touched workspace at 390 px wide.
3. Confirm that `/oncology/` still loads, searches a drug and calculates.
4. Commit and push to `main`, then reload the live URL with a cache-busting query.

## Backup of the pre-expansion site

The state of the site before the platform expansion is preserved three ways:

- Git tag `pre-expansion-2026-12-29` (commit `db49f93`).
- Branch `medinfo-v2`, which started from that commit.
- `/oncology/index.html` and `/oncology/drugs.json` are that same file content, still served
  live. Their SHA-256 hashes match the originals:

  ```
  13349943dfccb3ab676d7e578eaec5aad062885e89c8aa86d4aae1f1a045805e  oncology/index.html
  a0702a958f18abdcfdd60aa692e8ceda9d4c64ccbb78d6aa48470387e1579d48  oncology/drugs.json
  ```

To restore the old site at the root: `git checkout pre-expansion-2026-12-29 -- index.html drugs.json`.

## Clinical data rules

These apply to every workspace and every future record.

1. Nothing is invented. A concentration, dilution volume, stability period, dose or renal
   adjustment comes from a document that was actually read, and the document is cited.
2. Each clinical field carries its own source and the date it was checked. A record also carries
   a `last_verified` date.
3. Where a field cannot be verified, it is left empty and marked as requiring verification. It is
   never filled from memory or from a similar drug.
4. Manufacturer information and institutional protocol are kept separate. An institutional slot
   is empty until a protocol is supplied; the label's numbers are never copied into it.
5. Paid databases (Lexicomp, AHFS, Sanford, Micromedex, UpToDate) are not cited unless their
   content has actually been read under a subscription. A citation to a database nobody opened is
   worse than no citation.
6. Calculators present results as clinical decision support requiring pharmacist and physician
   verification. No calculator output is presented as an approved preparation or dose.

## Adding an oncology drug

`oncology/drugs.json` is an object keyed by drug id. Each record needs `generic_name`,
`brand_names`, `drug_class`, `category`, `indications`, `routes`, `preparation`
{status, dilution, infusion_time}, `warnings`, `adverse_effects`, `references[]` and `products[]`.
Each product needs `brand_name`, `active_ingredient`, `concentration`, `presentations`, `route`,
`vial_use_policy` and `iv_preparation`, and every `iv_preparation` must carry a `source` string
naming the document and the date it was checked. Search matches the key, generic name, brand names
and `search_aliases`, so add aliases when a pharmacist is likely to type a different real name.

## Roadmap

- Stage 2 (done): three-workspace homepage, Oncology preserved at `/oncology/`, shells for the new
  workspaces.
- Stage 3: antibiotics database, 11 drugs, per-field provenance, in three reviewed waves.
  Done: all 11 drugs (meropenem, piperacillin/tazobactam, vancomycin, ceftriaxone, cefepime,
  ceftazidime, imipenem/cilastatin, amikacin, gentamicin, levofloxacin, colistin).
- Stage 4: IV preparation, renal dose adjustment and infusion rate calculators.
- Stage 5: in-browser tests page and a mobile regression pass.
- Stage 6: documentation for adding drugs and for the verification workflow.

## Known limitations

- The Oncology workspace is a single 5,799-line file with no automated tests. Its features are
  verified by hand on each change.
- `oncology/drugs.json` is 778 KB and is fetched in full on the first search.
- Y-site compatibility, drug-by-drug incompatibilities, light protection and container-specific
  stability are marked as requiring verification in most antibiotic records: the product labels
  read do not give them.
- Imipenem/cilastatin has no current UK SmPC, so that record uses the FDA label, and its paediatric
  weight-based table and haemodialysis section are marked as requiring verification.
- The Egyptian Drug Authority register is behind an image captcha, so Egyptian presentations come
  from a public Egyptian price and availability listing and are labelled as such.
