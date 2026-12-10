# Five Polish Word forms

These are opt-in per organization. The repository contains neither the source
documents nor the prepared binaries. The existing document template settings
upload is the installation mechanism. No migrations or seed are required.

1. Keep the approved original files in a private local folder. Run
   `python scripts/prepare-word-forms.py <source-directory> <new-private-directory>`.
   The command requires the reviewed five file revisions and leaves them unchanged.
2. Before upload, review the five outputs locally (including visible content and
   package metadata). Never commit or attach a source, prepared Word file or
   generated document to a PR.
3. Sign in as an administrator of the chosen organization. In **Settings →
   Document templates**, upload each file with its matching type. Nothing is
   provisioned automatically into another organization.
4. Open **Case → Documents**, pick a form, check the CRM-prefilled fields, fill
   the missing fields and download. Input is used only for that download; it
   does not update the case or client. Signing values and work/family declarations
   are not inferred. The representative's names (including the correct grammatical
   form for the Polish and Ukrainian paragraphs) and correspondence details are
   entered explicitly.

The script preserves the original section, paragraph, run, table and style
structure. It replaces verified spans (not whole paragraphs) with tags and drops
the original document metadata. The legal wording and signatures are not
reconstructed from scratch. No signatures are inserted by the app.

Run `node --test tests/word-forms.test.mjs` for the synthetic CI fixtures. With
`LEGALHUB_WORD_FORMS_LOCAL_DIR` pointing to the private prepared directory, the
same test renders the five actual layouts using only synthetic inputs. The
optional `node tests/word-forms-browser.mjs` uses that directory,
`LEGALHUB_WORD_FORMS_EVIDENCE`, a built app, and a disposable loopback PostgreSQL
database initialized with the existing `tests/lead-assignment-qa/run.mjs`
harness. Do not configure production or a shared database for these commands.
