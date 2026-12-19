---
slug: sql-injection
number: 78
title: SQL Injection
track: security
summary: >-
  SQL injection happens when untrusted input alters query structure instead of
  being bound as parameters.
prerequisites: []
related:
  - waf
  - iam
  - secrets-management
quiz:
  beginner:
    - question: What is the root cause of SQL injection?
      options:
        - >-
          Concatenating untrusted user input directly into a SQL string so the
          database parses input as SQL syntax
        - Using PostgreSQL instead of MySQL
        - Running SELECT queries without an index
        - Storing passwords in a separate table
      answer: 0
      explanation: >-
        When user input is concatenated into the SQL command string, characters
        like `' OR 1=1 --` break out of data literals and alter the query's
        logic.
    - question: What is the primary defense against SQL injection?
      options:
        - Escaping single quotes with regex in JavaScript
        - >-
          Using parameterized queries (prepared statements) so input is always
          treated strictly as data, never executable SQL
        - Hiding database error messages in HTML
        - Adding a WAF in front of the database
      answer: 1
      explanation: >-
        Parameterized queries separate the SQL code structure from the bound
        parameter values at the database protocol level, making injection
        structurally impossible for values.
    - question: >-
        Why is blocklisting keywords like `SELECT` or `DROP` in application code
        an unreliable defense?
      options:
        - Regexes cannot match spaces
        - Databases ignore uppercase keywords
        - >-
          Attackers can bypass keyword filters using case variation, inline
          comments (`UN/**/ION`), URL encoding, or equivalent SQL functions
        - Blocklisting breaks TLS certificates
      answer: 2
      explanation: >-
        SQL syntax has dozens of encoding and comment variations; blocklists
        always miss edge cases and break legitimate user inputs like names
        ('O'Connor') or prose.
  intermediate:
    - question: >-
        Where can SQL injection still happen even when an application uses an
        ORM or parameterized queries?
      options:
        - When TLS is enabled on the database connection
        - In `WHERE id = $1` integer parameters
        - When using connection pooling
        - >-
          In dynamic identifiers like `ORDER BY`, table names, or column names
          that cannot be bound as SQL parameters and are instead interpolated
          from user input
      answer: 3
      explanation: >-
        SQL parameters only bind *values* (literals), not identifiers (`ORDER BY
        $1` sorts by a constant string). Dynamic sort columns or directions must
        be validated against a strict allowlist.
    - question: >-
        How does least-privilege database IAM/role design limit the blast radius
        of a SQL injection bug?
      options:
        - >-
          If the web app connects as a restricted DB role (no `SUPERUSER`, no
          `COPY FROM PROGRAM`, limited schemas), an attacker cannot read OS
          files or drop unrelated tables
        - It automatically parameterizes string concatenation
        - It disables `SELECT` queries
        - It encrypts the SQL query string
      answer: 0
      explanation: >-
        Defense-in-depth: never run your web application as
        `postgres`/`sa`/`root`. Grant only `SELECT/INSERT/UPDATE` on the
        specific tables the service owns.
    - question: What is 'second-order' SQL injection?
      options:
        - An injection that only works on read replicas
        - >-
          An input is safely stored via a parameterized `INSERT`, but later read
          back from the database and concatenated unsafely into another SQL
          query
        - A SQL query that takes more than 2 seconds
        - Running two `SELECT` statements in one transaction
      answer: 1
      explanation: >-
        Data already in your database is not necessarily safe! Treat stored
        database values as untrusted if they originated from users and always
        parameterize downstream queries.
scenario:
  prompt: >
    During a code review of a reporting endpoint `GET
    /api/orders?status=paid&sort=created_at`, you find:

    1. `status` is interpolated into a `WHERE status = '${status}'` string.

    2. `sort` is interpolated into `ORDER BY ${sort} DESC`.

    3. The API connects to PostgreSQL as the `postgres` superuser.

    Explain how each issue can be exploited and provide the exact fixes.
  hints:
    - Remember that `ORDER BY` column names cannot be passed as `$1` parameters.
    - >-
      Address query parameterization, identifier allowlisting, and DB least
      privilege.
  answer: >
    1. **Fix `status` with parameterized queries:** Replace string interpolation
    with a bound parameter (`WHERE status = $1`, `[status]`) so `status` is
    strictly treated as a literal value.

    2. **Fix `sort` with an explicit allowlist:** SQL parameters cannot bind
    column identifiers. Map `sort` through a strict allowlist dictionary (e.g.,
    `{ created_at: "created_at", total: "total_cents" }`), defaulting or
    returning `400 Bad Request` on unknown values.

    3. **Fix DB privileges:** Create a dedicated `orders_app` database role with
    only `SELECT`/`INSERT`/`UPDATE` on the `orders` schema—never `SUPERUSER`—so
    even if a bug occurs, OS-level commands (`COPY ... PROGRAM`) and
    cross-database access are blocked.
---

## Beginner

**SQL injection (SQLi)** occurs when untrusted user input is concatenated directly into a SQL query string, allowing an attacker to alter the query's structure—reading unauthorized data, bypassing login checks, modifying records, or even executing administrative database commands.

**Analogy:** Imagine filling out a bank withdrawal slip where the teller reads your handwritten text as instructions instead of just a name. If you write `"Alice, and also empty Bob's account"` in the Name box, a naive teller obeys the extra command. Parameterized queries put your name in a locked data box so the teller only ever treats it as a name.

```mermaid
flowchart LR
  Input["User Input: ' OR 1=1 --"] --> Bad["String Concat: WHERE email = '' OR 1=1 --'"]
  Bad --> BadDB["DB parses injected OR 1=1 logic"]
  Input --> Good["Parameterized: WHERE email = $1"]
  Good --> GoodDB["DB treats input strictly as literal string"]
```

### When SQL injection happens
- **Raw string interpolation:** Building SQL with `+`, template literals, or `f"..."` strings in any language.
- **Dynamic query builders:** Passing unsanitized user strings into `ORDER BY`, `GROUP BY`, `LIMIT`, or raw `.whereRaw()` ORM escape hatches.

### When you are safe
- **Bound parameters everywhere:** Using prepared statements (`$1`, `?`, `:name`) for all values and strict allowlists for any dynamic column/table names.

## Intermediate

While parameterized queries completely eliminate value-based SQLi, production systems still get breached through **identifier interpolation**, **ORM escape hatches**, and **over-privileged database roles**.

### Trade-offs and failure modes
- **Values vs. Identifiers (`ORDER BY` / `IN` clauses):** Prepared statements bind scalar values, not SQL keywords, table names, or column names. For `ORDER BY`, map user input through a fixed `Map` of allowed columns. For `IN (...)`, pass an array parameter (`WHERE id = ANY($1)`) in PostgreSQL or generate `$1, $2, ...` placeholders dynamically.
- **ORM false sense of security:** ORMs parameterize standard `.find()` calls, but `.queryRaw()`, `.whereRaw()`, or string-interpolated `Sequelize.literal()` reintroduce SQLi immediately.
- **Second-order SQLi:** Data stored safely via a parameterized `INSERT` (e.g., a username) can still trigger SQLi later if a batch job reads it from the DB and concatenates it into a raw report query.
- **Error leakage:** Returning raw database stack traces (`syntax error at or near...`) gives attackers immediate feedback for blind/error-based extraction. Return generic `400`/`500` responses and log details server-side.

### Tunable knobs

| Control | Recommended setting | Purpose |
| --- | --- | --- |
| Query binding | `100%` parameterized values | Separates SQL syntax from data |
| Dynamic identifiers | Strict `Map` / `Set` allowlist | Secures `ORDER BY`, `ASC/DESC`, table selection |
| DB app role privileges | Least privilege (no `SUPERUSER`) | Limits blast radius of any query flaw |
| Statement timeout | `2–10 seconds` | Stops time-based blind SQLi (`pg_sleep`) and heavy scans |

### Common mistakes
- **Escaping quotes manually:** Rolling your own `replace("'", "''")` breaks under different character encodings and unquoted numeric contexts.
- **Connecting as `postgres` / `root` / `sa`:** Turns a read-only SQLi into full server compromise.
- **Skipping allowlists on `ORDER BY`:** `ORDER BY $1` does not sort by the column—it sorts by a constant string literal—tempting developers to revert to string interpolation.

## Worked Example

Vulnerable string concatenation next to the parameterized + allowlisted fix (Node.js / `pg`):

```typescript
// VULNERABLE: User-controlled `status` and `sort` alter SQL structure
async function getOrdersVulnerable(db: Pool, status: string, sort: string) {
  const sql = `SELECT id, total_cents, created_at FROM orders WHERE status = '${status}' ORDER BY ${sort} DESC`;
  return db.query(sql);
}

// FIXED: Bound parameter for value + strict allowlist for column identifier
const ALLOWED_SORT_COLUMNS = new Map<string, string>([
  ["created_at", "created_at"],
  ["total_cents", "total_cents"],
]);

async function getOrdersSafe(db: Pool, status: string, sort: string) {
  const sortColumn = ALLOWED_SORT_COLUMNS.get(sort);
  if (!sortColumn) {
    throw new Error("Invalid sort column");
  }

  // `status` is bound via $1; `sortColumn` comes strictly from our static allowlist
  const sql = `SELECT id, total_cents, created_at FROM orders WHERE status = $1 ORDER BY ${sortColumn} DESC`;
  return db.query(sql, [status]);
}
```
