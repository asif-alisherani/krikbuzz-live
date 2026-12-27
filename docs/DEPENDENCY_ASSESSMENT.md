# Dependency assessment — Prisma 6 override

The original `npm audit` showed four high-severity findings through Prisma 6.19's `@prisma/config` dependencies:

- `deepmerge-ts` before 8.0.0: GHSA-ggr8-5vv4-36mx, stack exhaustion with recursive object graphs.
- `effect` before 3.20.0: GHSA-38f7-945m-qr2g, AsyncLocalStorage context contamination under specific concurrent RPC use.
- `effect` through 3.22.0: GHSA-7589-6fvf-x4pw, a template-literal schema regular-expression denial of service.

We have **not** established that these specific vulnerable code paths are reachable from public requests in this app. Prisma 6.19 pins old transitive versions, while Prisma 7+ is a breaking upgrade requiring client/config/adapter migration. As an interim mitigation, root `package.json` applies **scoped npm overrides** for `@prisma/config` to `deepmerge-ts` 8.0.3 and `effect` 3.22.6. The app remains on Prisma 6.19.0. These override Prisma's declared exact dependency versions, including a major deepmerge version, and are **not an upstream-supported combination**. They must be removed or reviewed when Prisma is upgraded.

Validation performed locally on Node 20.20.2: clean `npm ci` in a separate directory, Prisma schema validation and client generation, migration deploy on a fresh PostgreSQL database, seed and schema smoke, repeat migration with no pending migrations, and the full PostgreSQL/Redis test suite. These checks do not establish compatibility with every Prisma CLI feature, platform, Prisma config file or production workload. The repository doesn't use a `prisma.config.ts`; validate any new configuration separately. The images and hosted environment have not been built or tested.

The current `npm audit` reported **zero known advisories** after the overrides at the time it was run. Audit results change and do not prove the dependencies or the app are secure. Run `npm ci`, `npm audit`, image scanning, tests, migrations and a security review in CI and the deployment environment. Prefer an upstream-supported fixed Prisma release after planning and testing the major client/driver migration; do not remove overrides or change the lockfile without repeating the tests.
