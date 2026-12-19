---
slug: schema-versioning
number: 82
title: Schema Versioning
track: data-dr
summary: >-
  Schema versioning tracks data contract changes so producers and consumers can
  evolve independently.
prerequisites:
  - event-driven-architecture
related:
  - database-migrations
  - api-versioning
  - grpc
quiz:
  beginner:
    - question: What does backward compatibility mean for an event or message schema?
      options:
        - >-
          Newer consumers using the new schema can still read data produced with
          an older schema
        - Older producers can read messages written by newer consumers
        - All consumers must upgrade before any producer can deploy
        - The schema file is stored in a Git repository
      answer: 0
      explanation: >-
        Backward compatibility ensures a consumer upgraded to v2 can still
        deserialize and process historical or in-flight messages produced under
        v1.
    - question: >-
        Why do binary formats like Protocol Buffers and Avro rely on field
        numbers or schema registries instead of just field names?
      options:
        - Because they do not support strings
        - >-
          To keep payloads compact and unambiguously identify fields as schemas
          evolve
        - To encrypt the message payload automatically
        - To allow consumers to skip deserialization
      answer: 1
      explanation: >-
        Protobuf uses numeric field tags on the wire, and Avro pairs compact
        binary payloads with a schema ID from a Schema Registry so readers and
        writers can resolve differences cleanly.
    - question: >-
        Which schema change is generally safe for both backward and forward
        compatibility?
      options:
        - Deleting a required field without notice
        - Changing an existing field from string to integer
        - Adding a new optional field with a default value
        - Reusing an old Protobuf field tag number for a different meaning
      answer: 2
      explanation: >-
        Adding an optional field with a default lets new readers handle old
        messages (using the default) and old readers ignore the unfamiliar new
        field.
  intermediate:
    - question: >-
        In a Kafka-based system with a Schema Registry, why should you upgrade
        consumers before producers when making a backward-compatible change?
      options:
        - Because Kafka deletes topics if producers upgrade first
        - To avoid compressing messages
        - Because producers cannot connect to a Schema Registry
        - >-
          So consumers already understand the new schema when producers begin
          emitting it, while still handling old buffered events
      answer: 3
      explanation: >-
        If consumers upgrade first, they can read both existing v1 messages in
        the topic and new v2 messages as soon as producers start sending them.
    - question: >-
        What happens if you reuse a deleted Protobuf field tag number (e.g., tag
        3) for a new field of a different type?
      options:
        - >-
          Old messages still containing tag 3 will be misread or fail wire-type
          decoding in new consumers
        - Protobuf automatically translates the old type to the new type
        - >-
          The compiler refuses to compile any .proto file with fewer than 10
          tags
        - 'Nothing, because Protobuf strips field tags during serialization'
      answer: 0
      explanation: >-
        Wire payloads only carry field numbers, not names; reusing a retired tag
        causes silent data corruption or deserialization errors, which is why
        Protobuf provides the `reserved` keyword.
    - question: What is 'full compatibility' in a Schema Registry?
      options:
        - Every microservice shares a single monolithic database
        - >-
          Schemas are both backward-compatible (new reads old) and
          forward-compatible (old reads new)
        - All fields are marked required
        - Messages are serialized as plain-text CSV
      answer: 1
      explanation: >-
        Full compatibility means producers and consumers can be deployed in any
        order because new readers can decode old data and old readers can safely
        ignore new additions.
scenario:
  prompt: >
    Your order-processing pipeline uses Kafka with Avro and a Schema Registry.

    A developer wants to change the `OrderCreated` event by:

    1. Renaming `total_cents` (int) to `amount` (string, formatted like
    `"19.99"`).

    2. Adding a new `currency` field without a default value.


    Explain why both changes break compatibility and how to evolve the schema
    safely.
  hints:
    - >-
      Think about what happens to existing consumers reading old and new events
      from the Kafka topic.
    - >-
      Consider how Avro handles defaults and how to introduce new
      representations additively.
  answer: >
    - **Why it breaks:** Changing `total_cents` from `int` to `string` and
    renaming it breaks every consumer expecting an integer `total_cents`. Adding
    `currency` without a default breaks backward compatibility because older
    events in the topic lack `currency`, so a new consumer cannot deserialize
    them.


    **Safe evolution steps**

    1. **Keep `total_cents` intact** (or add a new optional field such as
    `amount_decimal` with a `null` default) rather than mutating or removing an
    active field.

    2. **Add `currency` with a default value** (e.g., `"type": "string",
    "default": "USD"` or `["null", "string"]` with `"default": null`) so old
    events deserialize cleanly.

    3. **Register and enforce compatibility** (e.g., `BACKWARD` or `FULL`) in
    the Schema Registry CI check so breaking changes are rejected before merge.

    4. **Upgrade consumers first**, then producers, and only deprecate
    `total_cents` in a future major topic/event version once all consumers have
    migrated.
---

## Beginner

**Schema versioning** is the practice of tracking and governing changes to data contracts—such as event payloads, RPC messages, and serialized records—so producers and consumers can deploy independently without breaking each other.

**Analogy:** Think of postal forms. If the post office adds an optional "delivery instructions" box at the bottom of a form, old clerks can ignore it and new clerks can handle old forms that leave it blank. If they instead swap the "ZIP code" box with "phone number," mail gets misrouted everywhere.

```mermaid
flowchart LR
  P1["Producer v1"] -->|"Schema ID 1"| Topic["Event Stream / Queue"]
  P2["Producer v2"] -->|"Schema ID 2"| Topic
  Topic -->|"Reads v1 and v2"| C2["Consumer v2"]
  Reg["Schema Registry"] -.->|"Validates compatibility"| P2
  Reg -.->|"Provides writer schema"| C2
```

### Compatibility modes
- **Backward compatible:** New consumers (v2) can read data produced by old producers (v1). Upgrade consumers first.
- **Forward compatible:** Old consumers (v1) can read data produced by new producers (v2) by ignoring unknown fields. Upgrade producers first.
- **Full compatible:** Both backward and forward compatible; teams can deploy in any order.

### When schema versioning is essential
- **Asynchronous messaging:** Queues and event streams hold older messages in transit or replayable logs for days or years.
- **Polyglot microservices:** Multiple teams own independent services that cannot be deployed in lockstep.

## Intermediate

Unlike synchronous HTTP APIs where you can inspect traffic immediately, **event streams retain historical payloads**. A breaking schema change can poison a Kafka partition or dead-letter queue long after a producer deploys.

### Trade-offs and failure modes
- **Type changes and field renames:** Changing an `int` to a `string` or renaming a field without an alias breaks deserialization or silently drops values.
- **Missing defaults:** In Avro, adding a field without a `default` fails backward compatibility because old records in the log do not have that field.
- **Tag reuse in Protobuf:** Deleting field `3` and immediately assigning tag `3` to a new field corrupts in-flight messages. Always mark retired tags and names with `reserved`.
- **Enum expansion traps:** Adding a new enum value can crash old consumers that use exhaustive `switch` statements without a fallback `UNKNOWN` branch.

### Compatibility rules at a glance

| Change type | Backward | Forward | Safe practice |
| --- | --- | --- | --- |
| Add optional field with default | Yes | Yes | Always provide a default or `null` union |
| Delete optional field (with default) | Yes | Yes | Mark Protobuf tag `reserved` |
| Rename field or change type | No | No | Add a new field instead; deprecate the old one |
| Add enum value | Risky | Risky | Require consumers to handle `UNSPECIFIED` |

### Common mistakes
- **Skipping a Schema Registry:** Relying on informal JSON conventions without automated compatibility checks leads to runtime parsing crashes in production.
- **Treating `required` as harmless:** Marking fields `required` locks your schema forever; Protobuf 3 removed `required` for this exact reason.
- **Overwriting schemas in place:** Every structural change should produce a new immutable schema version ID, never mutate an existing ID.

## Worked Example

Below is a backward- and forward-compatible evolution in **Protocol Buffers** (`proto3`) and **Avro**.

### Protobuf evolution (`order.proto`)

```protobuf
syntax = "proto3";
package orders.v1;

// v1: initial contract
message OrderCreatedV1 {
  string order_id = 1;
  int64 total_cents = 2;
  string legacy_note = 3;
}

// v2: backward & forward compatible
message OrderCreated {
  // Never reuse tag 3 or name "legacy_note" after removal
  reserved 3;
  reserved "legacy_note";

  string order_id = 1;
  int64 total_cents = 2;
  // New optional field added with a new tag number (4)
  string currency = 4;
}
```

### Avro evolution (`order_created.avsc`)

```json
{
  "type": "record",
  "name": "OrderCreated",
  "namespace": "com.example.orders",
  "fields": [
    { "name": "order_id", "type": "string" },
    { "name": "total_cents", "type": "long" },
    {
      "name": "currency",
      "type": "string",
      "default": "USD"
    },
    {
      "name": "coupon_code",
      "type": ["null", "string"],
      "default": null
    }
  ]
}
```

In Avro, `"default": "USD"` allows a v2 consumer to read v1 records that lacked `currency`, while `"default": null` on a `["null", "string"]` union makes `coupon_code` safely optional.
