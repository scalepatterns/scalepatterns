---
slug: oop-in-python
number: 113
title: OOP
track: ai-python-dev
summary: >-
  Object-oriented design with classes, composition, protocols, and dataclasses
  for maintainable AI services.
prerequisites: []
related:
  - type-hints
  - clean-code
  - python-error-handling
quiz:
  beginner:
    - question: Why are dataclasses commonly used in Python for configuration and data records?
      options:
        - They automatically persist every instance to PostgreSQL
        - >-
          They generate __init__, __repr__, and __eq__ from type-annotated
          fields without boilerplate
        - They bypass the Python Global Interpreter Lock
        - They prevent any subclass from defining methods
      answer: 1
      explanation: >-
        @dataclass inspects annotated class attributes to generate standard
        dunder methods cleanly, reducing manual __init__ boilerplate.
    - question: What does favoring composition over inheritance mean in practice?
      options:
        - Putting all application code in a single global function
        - >-
          Building a class by holding references to collaborator objects rather
          than inheriting from deep base-class trees
        - Avoiding all classes and using only dictionaries
        - Inheriting from at least three mixins in every module
      answer: 1
      explanation: >-
        Composition combines focused objects (such as injecting a retriever and
        an LLM client into a service) instead of coupling behavior through rigid
        inheritance hierarchies.
    - question: What is the purpose of self in a Python instance method?
      options:
        - It refers to the module namespace
        - It is a reserved keyword required by CPython for static methods
        - It binds the method call to the specific object instance being operated on
        - It makes attributes private from external callers
      answer: 2
      explanation: >-
        Python passes the instance as the first argument to instance methods,
        conventionally named self, giving the method access to instance state.
  intermediate:
    - question: >-
        How does typing.Protocol differ from abc.ABC when defining an interface
        for an LLM client?
      options:
        - >-
          Protocol uses structural subtyping (duck typing), so implementations do
          not need to inherit from the Protocol class
        - Protocol enforces runtime validation of all method bodies at import time
        - ABC cannot define abstract methods in Python 3.11+
        - Protocol prevents mypy from checking method signatures
      answer: 0
      explanation: >-
        A class satisfies a Protocol simply by implementing matching method
        signatures, which decouples adapters and test fakes from a shared base
        class.
    - question: What bug occurs if you set a mutable list as a default value on a dataclass field directly?
      options:
        - Python converts the list into a tuple automatically
        - >-
          Python raises a ValueError because mutable defaults would be shared
          across all instances
        - The list is cleared after every method call
        - The class cannot be instantiated with keyword arguments
      answer: 1
      explanation: >-
        @dataclass raises ValueError for mutable defaults like [] or {} because
        sharing one object across instances causes cross-instance state leaks;
        use field(default_factory=list) instead.
    - question: When is @dataclass(frozen=True, slots=True) a strong choice?
      options:
        - When you need an immutable value object with lower per-instance memory overhead
        - When instances must mutate attributes in place after creation
        - When you want to add arbitrary undeclared attributes dynamically at runtime
        - When the class is used as a SQLAlchemy declarative table model
      answer: 0
      explanation: >-
        frozen=True prevents accidental mutation and enables hashing if fields
        are hashable, while slots=True eliminates the per-instance __dict__ to
        save memory.
scenario:
  prompt: |
    Your team has a `BaseAgent` inheritance hierarchy with 5 levels of subclasses
    (`BaseAgent -> RetryableAgent -> ToolAgent -> RAGAgent -> SupportAgent`).
    Adding a new billing agent that needs retries and tool calling—but not RAG—
    requires duplicating code or reshuffling the hierarchy.

    How would you refactor this design using Python OOP best practices?
  hints:
    - >-
      Consider separating capabilities (LLM client, retriever, tool registry)
      from inheritance.
    - >-
      Think about how `Protocol` and `dataclass` can keep interfaces clean and
      testable.
  answer: |
    1. **Replace deep inheritance with composition:** Give `SupportAgent` and
       `BillingAgent` explicit dependencies (e.g., `llm: LLMClient`,
       `tools: ToolRegistry`, optional `retriever: Retriever | None = None`).
    2. **Define interfaces with `typing.Protocol`:** Declare small protocols for
       `LLMClient` and `Retriever` so production adapters and in-memory test
       fakes satisfy the contract without inheriting from a shared base class.
    3. **Use `@dataclass` for configuration and DTOs:** Model agent settings
       and request/response payloads as `@dataclass(frozen=True)` value objects
       instead of storing mutable state across parent classes.
    4. **Wrap cross-cutting concerns:** Implement retries in the `LLMClient`
       wrapper or decorator rather than baking it into an inheritance layer.
---

## Beginner

**Object-oriented programming (OOP)** in Python organizes code into **classes** that bundle data (attributes) and behavior (methods) into cohesive objects. Modern Python OOP emphasizes small, focused classes, `@dataclass` for data containers, and **composition** over deep inheritance trees.

**Analogy:** Think of building a custom workstation from modular parts—a monitor, keyboard, and GPU plugged into a motherboard—rather than welding every component into a single fused shell. When you want to upgrade the GPU, you swap one part without rebuilding the entire machine.

```mermaid
flowchart TD
  Service["ChatService"] --> LLM["LLMClient Protocol"]
  Service --> Store["VectorStore Protocol"]
  LLM --> OpenAI["OpenAIAdapter"]
  LLM --> FakeLLM["FakeLLMClient (tests)"]
  Store --> PgVec["PgVectorStore"]
```

### When to use classes
- **Stateful clients and resources:** Managing an HTTP session pool, database connection, or rate-limiter bucket across multiple calls.
- **Explicit domain models:** Representing structured records like `Chunk`, `SearchResult`, or `AgentConfig` with `@dataclass`.
- **Swappable boundaries:** Defining a `Protocol` for external dependencies (LLMs, vector stores, caches) so tests can inject lightweight fakes.

### When not to use classes
- **Stateless helpers:** A pure function like `chunk_text(text, max_tokens)` is clearer as a module-level function than a class with one `run()` method.
- **Deep inheritance trees:** More than one or two levels of subclassing usually signals that composition is a better fit.

## Intermediate

Python supports both nominal subtyping (`abc.ABC`) and structural subtyping (`typing.Protocol`). In AI engineering, services frequently integrate third-party SDKs and swap model providers; `Protocol` and composition keep business logic decoupled from vendor classes.

### Trade-offs and failure modes
- **Deep inheritance fragility:** Subclasses become tightly coupled to parent internal state (`self._cache`, overridden hooks), making changes in a base class break distant subclasses unexpectedly.
- **Shared mutable defaults:** Defining `tags: list[str] = []` on a regular class shares one list across every instance. `@dataclass` blocks this for `list`/`dict` and requires `field(default_factory=list)`.
- **Over-encapsulation:** Writing Java-style getters and setters for every attribute adds noise; Python prefers direct attributes or `@property` only when computed logic or validation is needed.

### Tunable knobs

| Feature | Typical usage | Purpose |
| --- | --- | --- |
| `@dataclass(frozen=True)` | Value objects and configs | Prevents accidental mutation after creation |
| `@dataclass(slots=True)` | High-volume records (e.g., chunks) | Removes per-instance `__dict__` to reduce RAM |
| `typing.Protocol` | External service boundaries | Enables duck-typed, mock-free testing |
| `abc.ABC` | Shared template-method base | Enforces explicit subclass registration |

### Common mistakes
- **Using a class as a namespace:** Creating a class with only `@staticmethod` methods instead of plain module functions.
- **Mutating injected dependencies:** Modifying a shared configuration object inside a service method instead of keeping config `frozen=True`.
- **Ignoring `__repr__`:** Printing custom objects in logs only to see `<MyClient object at 0x104a...>` instead of useful fields.

## Worked Example

This example models a `ChatService` using composition, a `Protocol` for the LLM boundary, and a frozen `@dataclass` for configuration. Notice how `FakeLLM` needs no inheritance to satisfy `LLMClient`.

```python
from dataclasses import dataclass, field
from typing import Protocol


class LLMClient(Protocol):
    def complete(self, prompt: str) -> str: ...


@dataclass(frozen=True, slots=True)
class ChatConfig:
    model: str
    max_tokens: int = 512
    stop_sequences: tuple[str, ...] = field(default_factory=tuple)


class ChatService:
    def __init__(self, llm: LLMClient, config: ChatConfig) -> None:
        self._llm = llm
        self._config = config

    def ask(self, question: str) -> str:
        prompt = f"[model={self._config.model}] {question}"
        return self._llm.complete(prompt)


class FakeLLM:
    def complete(self, prompt: str) -> str:
        return f"stub-reply: {prompt}"


if __name__ == "__main__":
    service = ChatService(llm=FakeLLM(), config=ChatConfig(model="small-fast"))
    print(service.ask("What is composition?"))
```
