# MOS catalog compatibility

- The 34 system values are identical to the released Case Options list.
  Translations are display-only and never replace a legacy value or `nameKey`.
- Catalog overrides, ordering, and custom entries live at
  `Organization.settings.mosDocumentCatalogV1`. No schema or data migration.
- Hidden options are excluded from new choices; existing submissions, checklist
  requirements, file links, dates and task history still display. Service
  lists keep their configured membership and order. The shared catalog does
  not automatically make all its documents required on a Case.
- Existing organization-specific Case Options are projected into the catalog
  without rewriting them. For custom entries, the canonical value is fixed
  at creation; later edits change only the display labels.
- Admins manage their tenant. Cross-tenant management requires the current
  application's server-side system-admin check and an explicit organization
  selection. Conference demo sessions cannot change the catalog.

The mandatory CI step runs the model and disposable PostgreSQL API
regressions, including unchanged historical data and duplicate prevention.
Browser QA uses synthetic records only.
