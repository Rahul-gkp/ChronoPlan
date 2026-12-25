# GitHub Pages frontend deployment

The Pages workflow publishes only the static Vite build, not the Python solver, Supabase
migrations, private records, or development artifacts. The source repository's visibility
must be chosen intentionally by its owner. GitHub Pages requires a repository/plan eligible
for the feature; a public Pages URL does not make private application records public when
Supabase RLS and scoped RPCs are correctly configured.

## One-time repository configuration

1. Push the reviewed, sanitised project source to the owner's GitHub repository on the
   `main` branch. Keep all actual credentials, `.env` files, production/student/teacher
   records, source PDF inputs, and generated `dist` files excluded.
2. Repository **Settings → Pages → Build and deployment → Source → GitHub Actions**.
3. In **Settings → Secrets and variables → Actions → Variables**, configure
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for the isolated ChronoPlan project.
   These are public client values, embedded in the compiled frontend. Never use a service-role
   key, scheduler token, DB password or personal credentials as a Vite variable.
4. Run the **Deploy ChronoPlan frontend to GitHub Pages** workflow. It automatically deploys
   later changes to the web source, shared types or workflow on pushes to `main`; it can also
   be run manually. Pages' official configuration action supplies the deployed base path,
   including the exact repository name for ordinary project sites. No repo-specific URL is
   hard-coded.
5. Open the URL shown in Pages settings or the workflow deployment output. A normal
   project site's URL is typically `https://OWNER.github.io/REPOSITORY/`; use the exact
   actual published URL, not a guessed link.

With the Supabase variables omitted, the build deliberately presents the database
configuration screen. The site is only a usable authenticated scheduling frontend after its
database and scheduler gateway are configured and verified.

## Auth redirect and public timetable URLs

In Supabase Authentication → URL Configuration, set the Site URL and add the exact
frontend deployment URL (including project subdirectory and trailing slash) to the permitted
redirect URLs. Keep localhost entries only if still needed for development. The signup
verification and recovery actions send the base URL of the running installation.

The app's administrative routes are hash-based. Public batch links preserve the project
subdirectory and use `/REPOSITORY/schedule/organisation/token`. A generated custom
`404.html` redirects a direct public route into the app and restores the path/query before
React and Supabase initialise. URL fragments are preserved as fragments, not sent in the
redirect's query. Root deployment via local development or Cloudflare Pages keeps its existing
routing; the GitHub custom 404 is emitted only when `VITE_GITHUB_PAGES=1`.

PWA manifest URLs and service worker scope are relative to the configured base path. Cache
names are separated per installation; only app-shell assets are cached. Published public-link
visibility still depends on the underlying snapshot/access RPCs.

## Test a project path locally

With frontend dependencies installed, set the base path and GitHub mode for a local build:
```powershell
$env:VITE_BASE_PATH="/ChronoPlan/"
$env:VITE_GITHUB_PAGES="1"
npm --prefix apps/web run build
```
For a default root build, remove these optional variables from the shell. Changing either
public database build variable requires rebuilding. Do not upload an old prebuilt artifact
containing a former project's configuration.

## Backend and verification

GitHub Pages is static hosting. It does not run Supabase, Edge Functions, the OR-Tools/FastAPI
scheduler, or apply your SQL migrations. Follow [DEPLOYMENT.md](DEPLOYMENT.md) for those
separate services and the [browser verification instructions](../tests/e2e/README.md).

Official references: [GitHub Pages workflow configuration](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) and
[GitHub Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-a-github-pages-site).

## Local Pages-route verification

For a synthetic browser test (never use real Supabase values), build with
`VITE_BASE_PATH=/ChronoPlan/`, `VITE_GITHUB_PAGES=1`,
`VITE_SUPABASE_URL=https://chronoplan-fixture.invalid` and
`VITE_SUPABASE_ANON_KEY=fictional-public-test-key`. Install browser test dependencies
and Chromium as described in [tests/e2e/README.md](../tests/e2e/README.md). Set
`CHRONOPLAN_PAGES_DIST` to the absolute built dist directory and run:

```bash
node --test tests/e2e/pages-hosting.cjs
```

The test serves the static files under the nested path, simulates GitHub's custom 404,
intercepts fictional public/auth responses, and checks direct timetable navigation,
asset URLs, manifest, service worker scope and recovery redirect. No GitHub deployment or
live backend is involved in this check.
