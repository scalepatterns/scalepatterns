---
slug: tokenization
number: 126
title: Tokenization
track: ai-llms
summary: >-
  Subword splitting algorithms like BPE that convert raw text into integer token
  IDs for models.
prerequisites: []
related:
  - token-estimation
  - context-windows
  - token-pricing
quiz:
  beginner:
    - question: What is the primary role of a tokenizer in an LLM pipeline?
      options:
        - Splitting raw text into subword units and mapping them to integer IDs
        - Compressing model weights from FP16 to INT4
        - Encrypting prompts before sending them over HTTPS
        - Routing requests across multiple GPU replicas
      answer: 0
      explanation: >-
        Language models operate on sequences of integer IDs rather than raw
        characters or strings. The tokenizer splits text into subword tokens and
        maps each token to its vocabulary ID.
    - question: >-
        Why do modern LLMs use subword tokenization (such as BPE) instead of
        pure word-level tokenization?
      options:
        - Word-level tokenizers cannot process punctuation marks
        - >-
          Subword tokenization keeps vocabulary size bounded while handling rare
          or unseen words
        - Subword tokenization eliminates the need for positional encodings
        - Subword tokens always have identical character lengths
      answer: 1
      explanation: >-
        Pure word vocabularies explode in size and fail on typos, compound
        words, or code identifiers. Subword tokenization breaks rare words into
        known pieces while keeping frequent words intact.
    - question: >-
        Why can a single non-English sentence or a block of whitespace-heavy
        code consume more tokens than expected?
      options:
        - Tokenizers charge a fixed penalty for every newline character
        - Tokenizers only support ASCII characters and reject Unicode
        - >-
          Byte-level or English-skewed vocabularies split less common scripts
          and repeated spaces into more tokens
        - Non-English text forces the model to double its context window
      answer: 2
      explanation: >-
        Most BPE vocabularies are trained on corpora dominated by English and
        common code patterns, so other scripts or unusual formatting often break
        into smaller byte or character fragments, increasing token count.
  intermediate:
    - question: >-
        How does Byte Pair Encoding (BPE) construct its vocabulary during
        tokenizer training?
      options:
        - It assigns one token per whitespace-delimited word sorted by length
        - It hashes every 4-character n-gram into a fixed-size table
        - >-
          It uses a separate transformer encoder to predict token boundaries at
          runtime
        - >-
          It starts from base units (characters or bytes) and iteratively merges
          the most frequent adjacent pair
      answer: 3
      explanation: >-
        BPE builds its merge table bottom-up by repeatedly finding the most
        frequently co-occurring adjacent pair in the training corpus and merging
        it into a new symbol until the target vocabulary size is reached.
    - question: >-
        What is a common failure mode when an application truncates text by
        character count or word count before calling an LLM?
      options:
        - >-
          Inputs with dense punctuation, JSON, or non-Latin scripts can still
          exceed the token limit
        - The model automatically switches to character-level attention
        - The tokenizer refuses to encode any string shorter than 100 characters
        - Character truncation disables prompt caching on the provider side
      answer: 0
      explanation: >-
        Characters-per-token ratios vary widely across languages, code, and
        structured formats. Relying on a fixed character heuristic can silently
        overflow the model's context window or fail provider validation.
    - question: >-
        Why does Byte-level BPE (BBPE) avoid out-of-vocabulary `<unk>` tokens on
        arbitrary UTF-8 input?
      options:
        - It strips all non-ASCII bytes before tokenization
        - Its base alphabet covers all 256 possible byte values
        - >-
          It dynamically adds new tokens to the model's embedding matrix per
          request
        - It falls back to Levenshtein edit distance to replace unknown words
      answer: 1
      explanation: >-
        Because every UTF-8 string is a sequence of bytes in the range 0–255,
        including all 256 byte values in the base vocabulary guarantees that any
        text can be encoded without `<unk>` tokens.
scenario:
  prompt: |
    Your team ships a customer support assistant that summarizes uploaded JSON
    logs and multilingual tickets. You capped user inputs at 16,000 characters
    assuming ~4 characters per token (around 4,000 tokens) to stay well below
    an 8,192-token limit.

    In production, requests containing Japanese tickets and minified JSON stack
    traces are failing with context-length exceeded errors.

    Explain why the character-based guard failed and what you should change.
  hints:
    - >-
      Consider how BPE vocabularies trained mostly on English prose tokenize
      non-Latin scripts and dense punctuation.
    - Think about how to measure actual token counts before sending the request.
  answer: >
    - **Why the heuristic failed:** The "4 characters per token" rule of thumb
      only approximates standard English prose. Minified JSON with dense
      punctuation, numbers, and short keys often tokenizes closer to 1.5–2.5
      characters per token, and non-Latin scripts like Japanese can use multiple
      UTF-8 bytes (and therefore 1–3+ tokens) per character depending on the
      tokenizer's vocabulary.

    **What to change**

    1. **Count actual tokens pre-flight:** Run the model's real tokenizer (e.g.,
       `tiktoken` or the provider's token-counting endpoint) before calling the
       API instead of guessing from character length.
    2. **Reserve output headroom:** Enforce `input_tokens + max_output_tokens <=
    context_limit`
       so long inputs do not crowd out the completion budget.
    3. **Compact or chunk oversized inputs:** Pretty-print or strip noisy log
       fields before tokenization, and truncate or map-reduce inputs that still
       exceed the token budget.
---

## Beginner

**Tokenization** is the process of splitting raw text into smaller units called **tokens** and mapping each token to an integer ID from a fixed vocabulary. Large language models (LLMs) never read raw strings directly; every prompt enters the model as a 1D array of token IDs, and every generated response is decoded back from token IDs into text.

**Analogy:** Think of tokenization like building with LEGO bricks instead of carving every object from a single block of wood or gluing individual grains of sand. Common words like `"function"` or `" the"` get their own single brick, while rare or newly invented words are snapped together from smaller reusable syllable bricks.

```mermaid
flowchart LR
  Raw["Raw text: 'unbelievable!'"] --> Split["Subword tokenizer (BPE)"]
  Split --> Tokens["Tokens: ['un', 'believ', 'able', '!']"]
  Tokens --> IDs["Token IDs: [403, 5219, 481, 0]"]
  IDs --> Model["LLM Embedding Lookup"]
```

### When subword tokenization shines
- **Handling unseen words:** Typos, UUIDs, variable names, and domain jargon are broken into known subwords or bytes instead of collapsing into an `<unk>` (unknown) token.
- **Balanced sequence lengths:** Common words remain single tokens, keeping sequences much shorter than character-level encoding while keeping vocabulary sizes manageable (typically 32k to 128k+ entries).

### When tokenization surprises developers
- **Arithmetic and character tasks:** Because `"12345"` might split into `["123", "45"]`, models do not naturally see individual characters, which makes spelling, letter-counting, or digit alignment harder.
- **Trailing and leading spaces:** In many tokenizers, `"hello"` and `" hello"` map to completely different token IDs because whitespace is attached to the start of the word.

## Intermediate

Modern LLMs predominantly use **Byte Pair Encoding (BPE)**, **Byte-level BPE (BBPE)**, or **SentencePiece / Unigram** tokenizers. During training, BPE starts from characters or raw UTF-8 bytes and repeatedly merges the most frequent adjacent pair into a new vocabulary entry. At inference time, the tokenizer applies those learned merge rules greedily (or via a likelihood-based lattice in Unigram) to produce a deterministic sequence of IDs.

### Trade-offs and failure modes
- **Vocabulary size vs. embedding matrix cost:** A larger vocabulary (e.g., 128k vs. 32k) shortens sequences and improves compression for code and non-English languages, but increases the size of the input embedding and output unembedding (`lm_head`) matrices, consuming more GPU memory and softmax compute.
- **Cross-lingual token tax:** Tokenizers trained on English-heavy corpora split non-Latin scripts (Japanese, Korean, Hindi, Arabic) into more tokens per sentence, increasing both latency and API cost for non-English users.
- **Token boundary healing:** Splitting a prompt mid-token or concatenating strings without careful spacing can create unexpected token sequences that alter model behavior, especially around special control tokens.

### Tunable knobs and typical properties

| Property | Typical range | Impact |
| --- | --- | --- |
| Vocabulary size | `32,000 – 128,000+` | Larger vocabularies shorten sequences at higher embedding memory cost |
| English prose ratio | `~3.5 – 4.5 chars/token` | Baseline heuristic; unreliable for code, JSON, or non-Latin text |
| Dense code / JSON ratio | `~1.5 – 3.0 chars/token` | Punctuation, indentation, and digits inflate token counts |
| Special tokens | `BOS, EOS, role markers` | Reserved IDs for chat templates and stop conditions |

### Common mistakes
- **Using `len(text) / 4` as a hard safety limit:** Character heuristics routinely undercount minified JSON, numbers, and multilingual text, leading to unexpected context-overflow errors.
- **Mixing tokenizers across models:** Counting tokens with one model family's tokenizer (e.g., GPT-4's `cl100k_base` or `o200k_base`) and sending the prompt to a different model family with a different vocabulary can skew counts by 10–30%.
- **Ignoring chat template overhead:** API calls wrap messages in role headers and special tokens, adding a small fixed token overhead per message turn beyond the visible text.
