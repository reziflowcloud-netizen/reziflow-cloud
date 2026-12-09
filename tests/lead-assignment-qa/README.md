# Lead assignment security checks

Use Node.js 24 and run from the repository root.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npx prisma generate
node --test tests/manual-lead-assignment.test.mjs
```

The manual assignment suite invokes the actual POST/PATCH handlers with mocked
persistence, session and side-effect boundaries. Current desktop/mobile forms
send a string Employee ID and a blank User on create, or just changed fields on
autosave. Versionless legacy forms still accept blank or matching ownership
pairs. A stale nonmatching pair is rejected and the user must refresh rather
than silently change ownership.

The PostgreSQL suite uses real Prisma persistence, Case checklist, billing,
and Lead row locks. Only the authenticated session and external push transport
are substituted. It tests authorization, rollback, duplicate conversion,
concurrent reassignment, and transactions with a one-connection Prisma pool.
It does not test the behavior of an external pooler or a production database.

To reproduce with Docker and a fresh loopback-only database:

```sh
(
  set -eu
  qa_container=$(docker run --rm -d -p 127.0.0.1::5432 \
    -e POSTGRES_USER=synthetic -e POSTGRES_PASSWORD=synthetic-ci-only \
    -e POSTGRES_DB=lead_assignment_qa postgres:17.12)
  trap 'docker stop "$qa_container" >/dev/null' EXIT
  for attempt in $(seq 1 30); do
    if docker exec "$qa_container" pg_isready -h 127.0.0.1 -U synthetic -d lead_assignment_qa; then
      break
    fi
    sleep 1
  done
  qa_host=$(docker port "$qa_container" 5432/tcp)
  LEAD_ASSIGNMENT_QA_URL="postgresql://synthetic:synthetic-ci-only@$qa_host/lead_assignment_qa" \
    node tests/lead-assignment-qa/run.mjs
)
```

The runner refuses a missing URL, a non-loopback target, the default port, a
different database name, or a nonempty database. It materializes the existing
schema in the empty test database and forwards setup or test failures as
nonzero exits. It does not apply migrations. The existing `release-checks` CI
job runs both suites as normal, blocking steps.
