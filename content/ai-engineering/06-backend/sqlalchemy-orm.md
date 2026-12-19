---
slug: sqlalchemy-orm
number: 242
title: ORM with SQLAlchemy
track: ai-backend
summary: >-
  Mapping Python models to SQL tables with async sessions while avoiding N+1
  pitfalls.
prerequisites:
  - sql-fundamentals
  - transactions-and-acid
  - async-programming-python
related:
  - alembic-migrations
  - fastapi
  - pagination
quiz:
  beginner:
    - question: >-
        In SQLAlchemy 2.0, which construct is used to declare typed ORM model
        columns?
      options:
        - 'Mapped[...] with mapped_column(...)'
        - Field(...) from Pydantic
        - ColumnType(...) from FastAPI
        - SchemaField(...) from Alembic
      answer: 0
      explanation: >-
        SQLAlchemy 2.0 uses `DeclarativeBase` with `Mapped[type]` annotations
        and `mapped_column(...)` so static type checkers like mypy understand
        model attributes.
    - question: What is the N+1 query problem in an ORM?
      options:
        - A syntax error when selecting more than one table
        - >-
          Running 1 query to fetch N parent rows, followed by N separate queries
          to fetch each parent's related child rows
        - Using more than N+1 database indexes on a table
        - Opening N+1 database connections at startup
      answer: 1
      explanation: >-
        If you fetch 50 conversations and access `conv.messages` inside a loop
        without eager loading, the ORM issues 1 query for conversations plus 50
        queries for messages.
    - question: >-
        Why does async SQLAlchemy (`AsyncSession`) raise `MissingGreenlet` if
        you access an unloaded relationship attribute?
      options:
        - PostgreSQL forbids joins on async connections
        - '`AsyncSession` only supports raw SQL strings'
        - >-
          Implicit lazy loading triggers synchronous I/O on attribute access,
          which is disallowed inside `AsyncSession`
        - Relationships must be stored in Redis instead of SQL
      answer: 2
      explanation: >-
        Async SQLAlchemy cannot transparently `await` inside a normal Python
        property access (`user.documents`). You must eagerly load relationships
        with `selectinload(...)` or `joinedload(...)` in the `select()` query.
  intermediate:
    - question: >-
        When creating an `async_sessionmaker`, why is `expire_on_commit=False`
        typically set for FastAPI services?
      options:
        - It disables transaction commits permanently
        - It disables connection pooling
        - It bypasses foreign key constraints
        - >-
          It prevents SQLAlchemy from expiring loaded attributes after
          `commit()`, avoiding implicit refresh queries when serializing the
          response
      answer: 3
      explanation: >-
        By default, `commit()` expires all ORM attributes so the next access
        triggers a reload. With `expire_on_commit=False`, attributes remain
        readable after `await session.commit()` without triggering async
        `MissingGreenlet` errors.
    - question: >-
        When eager-loading a one-to-many collection (e.g., 20 documents each
        with 50 chunks), why is `selectinload` often preferred over
        `joinedload`?
      options:
        - >-
          `selectinload` issues one clean `WHERE doc_id IN (...)` query without
          duplicating parent row data across 1,000 joined rows
        - '`joinedload` cannot be used with `AsyncSession`'
        - '`selectinload` skips the database entirely'
        - '`joinedload` deletes duplicate child rows'
      answer: 0
      explanation: >-
        `joinedload` performs a SQL `LEFT OUTER JOIN`, repeating parent columns
        for every child row (and requiring `.unique()`). `selectinload` runs a
        compact second query with `IN (...)` that scales cleanly for
        collections.
    - question: What does `pool_pre_ping=True` do on `create_async_engine`?
      options:
        - Runs `VACUUM` before every query
        - >-
          Tests each pooled connection with a lightweight ping before checkout
          and transparently replaces stale connections closed by a firewall or
          DB restart
        - Pings the client browser via WebSocket
        - Doubles `max_overflow` automatically
      answer: 1
      explanation: >-
        Managed Postgres instances and load balancers close idle TCP
        connections. `pool_pre_ping=True` detects dead connections before your
        route fails with a connection-reset error.
scenario:
  prompt: >
    A FastAPI endpoint `GET /v1/conversations` fetches 40 conversations and
    returns each conversation along with its tags.

    In local testing it works, but in production you see 41 SQL queries per
    request, and after switching to `AsyncSession` it crashes with
    `sqlalchemy.exc.MissingGreenlet`.


    Explain why both issues happen and show the SQLAlchemy 2.0 `select(...)`
    fix.
  hints:
    - >-
      Look at how `conv.tags` is loaded when `select(Conversation)` has no
      loader option.
    - Recall how `AsyncSession` handles implicit lazy loading.
  answer: >
    **Why it happens:**

    1. **N+1 queries:** `select(Conversation)` loads only the 40 parent rows.
    Accessing `conv.tags` for each item triggers a lazy load per conversation
    (40 extra queries).

    2. **`MissingGreenlet` in async:** `AsyncSession` forbids implicit
    synchronous lazy loading on attribute access because property getters cannot
    `await`.


    **Fix with SQLAlchemy 2.0 eager loading:**

    ```python

    stmt = (
        select(Conversation)
        .options(selectinload(Conversation.tags))
        .order_by(Conversation.created_at.desc())
        .limit(40)
    )

    result = await session.scalars(stmt)

    conversations = result.all()

    ```

    `selectinload(Conversation.tags)` fetches all tags for the 40 conversations
    in a single second query (`WHERE conversation_id IN (...)`), eliminating
    both the N+1 problem and `MissingGreenlet`.
---

## Beginner

**SQLAlchemy** is Python's standard SQL toolkit and **Object-Relational Mapper (ORM)**. It lets you define database tables as typed Python classes (`DeclarativeBase` with `Mapped[...]` in SQLAlchemy 2.0) and build queries with Python expressions (`select(Document).where(...)`) while still giving you full access to raw SQL and PostgreSQL features when needed.

**Analogy:** An ORM is like a bilingual translator between Python objects and relational SQL tables. You work with typed Python classes in your service code, and SQLAlchemy translates your queries into parameterized SQL and maps result rows back into Python instances.

```mermaid
flowchart LR
  App["FastAPI Route"] --> Session["AsyncSession"]
  Session --> Statement["select Document + selectinload"]
  Statement --> Pool["Async Connection Pool"]
  Pool --> PG["PostgreSQL"]
```

### When to use SQLAlchemy ORM
- **Application CRUD and relationships:** Managing users, conversations, documents, and permissions with type safety and Alembic migrations.
- **Session & pool lifecycle:** `create_async_engine` and `async_sessionmaker` handle connection pooling and clean transaction rollbacks.

### When to drop down to Core or raw SQL
- **Heavy analytics or bulk upserts:** Complex multi-CTE reports or bulk `COPY` / `INSERT ... ON CONFLICT` pipelines are often cleaner in SQLAlchemy Core (`text()` or `postgresql.insert`) than loading thousands of ORM objects into memory.

## Intermediate

SQLAlchemy 2.0 modernized the API around explicit `select()` statements and **async-first** sessions (`AsyncSession` with `asyncpg`). However, ORMs can hide expensive database round-trips if you are not deliberate about loading strategies and session boundaries.

### Trade-offs and failure modes
- **N+1 queries:** Iterating over `N` parent objects and accessing a relationship attribute fires `N` extra `SELECT` queries. In `AsyncSession`, implicit lazy loading fails immediately with `MissingGreenlet`.
- **`joinedload` vs `selectinload`:** `joinedload` uses a `LEFT OUTER JOIN` (best for many-to-one, e.g., `chunk.document`), while `selectinload` runs a second `WHERE parent_id IN (...)` query (best for one-to-many collections, avoiding duplicate parent data).
- **Session-per-request vs long-lived sessions:** Never share one `AsyncSession` across concurrent tasks or store it globally. Create one `AsyncSession` per HTTP request via FastAPI `Depends` and close it when the request finishes.
- **Over-fetching columns:** Loading full ORM models when you only need two columns pulls large `TEXT` or `JSONB` payloads needlessly; use `select(Doc.id, Doc.title)` for lightweight list endpoints.

### Key SQLAlchemy 2.0 async knobs

| Knob | Typical value | Purpose |
| --- | --- | --- |
| `expire_on_commit` | `False` (on `async_sessionmaker`) | Keeps attributes readable after `await session.commit()` |
| `pool_pre_ping` | `True` | Detects and replaces closed idle DB connections |
| `pool_size` / `max_overflow` | `5–20` / `10` per worker | Bounds total Postgres connections per API pod |
| `pool_recycle` | `1800` seconds | Proactively recycles connections before firewall timeouts |

### Common mistakes
- **Using `session.query(...)` (1.x legacy style):** Stick to SQLAlchemy 2.0's `await session.scalars(select(...))` for full async support and cleaner typing.
- **Forgetting `await session.rollback()` on errors:** Wrap mutations in `async with session.begin():` or a `try/except` dependency that rolls back on exception.
- **Calling `joinedload` on a collection without `.unique()`:** SQLAlchemy requires `result.unique().scalars().all()` when `joinedload` duplicates parent rows.

## Worked Example

This SQLAlchemy 2.0 async setup defines typed models, configures an async engine with `pool_pre_ping=True`, and uses `selectinload` to avoid N+1 queries.

```python
from datetime import datetime
from sqlalchemy import ForeignKey, String, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship, selectinload


class Base(DeclarativeBase):
    pass


class Document(Base):
    __tablename__ = "documents"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(default=datetime.utcnow)
    chunks: Mapped[list["Chunk"]] = relationship(back_populates="document")


class Chunk(Base):
    __tablename__ = "chunks"

    id: Mapped[int] = mapped_column(primary_key=True)
    document_id: Mapped[int] = mapped_column(ForeignKey("documents.id", ondelete="CASCADE"))
    content: Mapped[str]
    document: Mapped["Document"] = relationship(back_populates="chunks")


engine = create_async_engine(
    "postgresql+asyncpg://app:secret@localhost:5432/ai_db",
    pool_size=10,
    max_overflow=10,
    pool_pre_ping=True,
)
SessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


async def list_documents_with_chunks(session: AsyncSession) -> list[Document]:
    stmt = (
        select(Document)
        .options(selectinload(Document.chunks))
        .order_by(Document.created_at.desc())
        .limit(20)
    )
    result = await session.scalars(stmt)
    return list(result.all())
```

Because `selectinload(Document.chunks)` is specified, SQLAlchemy executes exactly two queries—one for the 20 documents and one for their chunks—with zero `MissingGreenlet` errors.
