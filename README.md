# api-auth-matrix

I am writing a CLI that reads an OpenAPI 3 document, calls every operation as every role, and checks what came back against an access policy.

A role is a name plus headers and cookies. A value can pull from the environment with a `${USER_TOKEN}` placeholder. I treat a 2xx as allowed, a 401 or 403 as denied, and keep any other status as it was. The policy says which roles should be allowed on each operation. The comparison flags a role that got in and should not have, including one user reading another user's resource, and a role that was blocked when the policy says it should pass.

The spec loader follows local `$ref` pointers when it lists operations. I build a single call from examples, defaults, and enums. A role can carry resource ids, and the policy can map a parameter name onto one of those ids, so user A and user B use different order ids.

The command calls each operation as each role. I print a table of operations by role, then each mismatch: escalation, object-level, missing-auth, or over-blocked. A 2xx is allowed, 401 and 403 are denied, a network failure or timeout is an error, and any other status stays as it was. A hole is marked with a star in the table.

```
api-auth-matrix ./openapi.yaml --base-url http://127.0.0.1:3000 --roles roles.yaml --policy policy.yaml
api-auth-matrix suggest ./openapi.yaml --base-url http://127.0.0.1:3000 --roles roles.yaml --output policy.yaml
```

`--header`, `--only`, and `--skip` can be repeated. `--only` and `--skip` take an operation id, a path, `GET /path`, or a pattern with `*`. `--out` defaults to `./auth-matrix-out`. I write `matrix.json` and `report.html` there. The page is one file, and each cell is colored by the result. `--timeout` defaults to 30000 milliseconds.

`suggest` runs the calls and writes a starter policy. Each operation lists the roles that got a 2xx. I will not replace an existing `--output` file unless `--force` is set.

I exit 0 when the run is clean, 2 when a hole is found, and 1 when the command fails or the policy does not cover the spec. A missing operation and a policy entry that matches nothing are both printed.

The roles file is one role per top-level key. `headers`, `cookies`, and `resources` are the only fields. An unknown field is an error. A placeholder whose variable is unset is an error. An empty string counts as set.

```yaml
anonymous: {}

user:
  headers:
    Authorization: Bearer ${USER_TOKEN}
  resources:
    orderId: ord-a

admin:
  headers:
    Authorization: Bearer ${ADMIN_TOKEN}
  cookies:
    session: ${ADMIN_SESSION}

other_user:
  headers:
    Authorization: Bearer ${OTHER_USER_TOKEN}
  resources:
    orderId: ord-b

expired:
  headers:
    Authorization: Bearer ${EXPIRED_TOKEN}
```

The policy names an operation. `allow` is a list of role names, or `public`, `admin only`, or `owner only`. When a path parameter is not the resource name, `resources` points it at one.

```yaml
getHealth:
  allow: public

getReport:
  allow: admin only

getOrder:
  allow: owner only
  resources:
    id: orderId
```

`npm run build` compiles to `dist/`. `npm test` runs the unit tests.
