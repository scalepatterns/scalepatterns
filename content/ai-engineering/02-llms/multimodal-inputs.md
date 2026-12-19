---
slug: multimodal-inputs
number: 145
title: Multimodal Inputs
track: ai-llms
summary: >-
  Processing images, audio, and documents alongside text, including token-cost
  implications.
prerequisites:
  - tokenization
  - context-windows
related:
  - token-pricing
  - document-parsing
  - structured-outputs
quiz:
  beginner:
    - question: How do multimodal LLMs process an image alongside text?
      options:
        - >-
          A vision encoder converts image patches into embedding tokens that the
          transformer processes alongside text tokens
        - They run OCR only and discard all visual layout
        - They convert the image into an MP3 file first
        - >-
          They store the image outside the context window without attending to
          it
      answer: 0
      explanation: >-
        Vision-language models split or resize images into patches/tiles, encode
        them into visual tokens, and feed those tokens into the same attention
        sequence as text.
    - question: >-
        Why can sending high-resolution images to a multimodal API dramatically
        increase token cost and latency?
      options:
        - Images are always billed as output tokens
        - >-
          Higher resolutions are split into more tiles or patches, consuming
          hundreds to thousands of input tokens per image
        - Images disable HTTPS compression
        - Each pixel is converted into one UTF-8 character
      answer: 1
      explanation: >-
        More pixels mean more image tiles/patches, which directly translates
        into more input tokens for prefill and higher billing.
    - question: >-
        When extracting text from a clean, born-digital PDF, why is text
        extraction often preferred over rendering every page as an image?
      options:
        - PDFs cannot be rendered as images
        - Native text extraction disables rate limits
        - >-
          Extracting native text uses far fewer tokens and avoids vision-model
          misreads on dense small text
        - Multimodal models cannot read English text
      answer: 2
      explanation: >-
        Born-digital text is cheap and exact to extract programmatically; vision
        inputs are best reserved for scanned pages, charts, diagrams, or complex
        layouts.
  intermediate:
    - question: >-
        What is the purpose of a "detail: low" vs. "detail: high" setting in
        vision-enabled LLM APIs?
      options:
        - It changes the image's file format from PNG to BMP
        - High detail turns off the system prompt
        - Low detail encrypts the image with AES-128
        - >-
          Low detail uses a fixed small token budget for coarse understanding,
          while high detail tiles the image for fine-grained text or chart
          reading at higher token cost
      answer: 3
      explanation: >-
        Low-detail mode caps visual tokens (useful for classification or scene
        checks), whereas high-detail tiling preserves fine details like small
        receipt numbers at a higher token cost.
    - question: >-
        What security risk is introduced when passing untrusted user images or
        screenshots into a multimodal agent?
      options:
        - >-
          Visual prompt injection: adversarial text embedded inside an image can
          steer the model just like text-based prompt injection
        - Buffer overflows in the JSON parser
        - Images automatically grant root shell access
        - Audio codecs overwrite the system prompt
      answer: 0
      explanation: >-
        Because vision models read text inside images, attackers can hide
        malicious instructions in screenshots or photos (e.g., low-contrast
        text) to hijack agent behavior.
    - question: >-
        Why should you resize oversized images client-side before
        base64-encoding them into an API request?
      options:
        - Base64 encoding fails on images larger than 100 KB
        - >-
          Downscaling oversized images to the model's maximum supported tile
          dimensions cuts network payload size and upload latency without losing
          effective detail
        - Resizing converts RGB to CMYK for faster attention
        - Client-side resizing eliminates the need for input validation
      answer: 1
      explanation: >-
        APIs often downscale images above a max dimension anyway; resizing on
        your server first avoids uploading multi-megabyte payloads and keeps
        memory/bandwidth predictable.
scenario:
  prompt: |
    You are building an expense-receipt extraction pipeline that processes
    100,000 user-uploaded photos and PDFs per day.

    Currently, the service converts every upload to a 4000x3000 PNG, encodes
    it as base64, and sends it with `detail: "high"` to a frontier multimodal
    model. Latency and token bills are 3x over budget.

    How would you optimize the multimodal ingestion and inference pipeline while
    keeping receipt line-item accuracy high?
  hints:
    - >-
      Consider image resizing, choosing between native PDF text and vision, and
      filtering out non-receipt uploads cheaply.
    - Think about model tiering and detail levels.
  answer: |
    1. **Resize and compress before upload:** Downscale images to the model's
       target max dimension (e.g., max 1500–2000 px on the long edge) and
       encode as JPEG/WebP to slash payload size without losing legible text.
    2. **Route born-digital PDFs away from vision:** Extract native text first
       when a PDF has selectable text; only render pages to images when the PDF
       is scanned or layout-heavy.
    3. **Two-stage filtering:** Use `detail: "low"` (or a small, fast vision
       model) to reject blurry or non-receipt images before running full
       high-detail line-item extraction.
    4. **Benchmark a smaller multimodal tier:** Test a mid-tier or small vision
       model with structured JSON output on 500 real receipts; escalate to the
       frontier model only when totals fail arithmetic validation (`sum(items) != total`).
---

## Beginner

**Multimodal inputs** allow an LLM to accept non-text data—such as images, audio clips, video frames, or PDFs—alongside text in the same prompt. Instead of running separate OCR or transcription pipelines for every use case, a multimodal model encodes media into token-like representations that attention layers can reason over directly.

**Analogy:** Instead of having someone read a receipt over the phone and describe every column layout in words, you hand them the photo directly so they can see both the numbers and where they sit on the page.

```mermaid
flowchart LR
  Img["Image or audio input"] --> Enc["Modality encoder"]
  Txt["Text prompt"] --> Tok["Text tokenizer"]
  Enc --> Seq["Unified token sequence"]
  Tok --> Seq
  Seq --> LLM["Transformer attention + output"]
```

### When to use multimodal inputs
- **Visual layout matters:** Receipts, invoices, charts, UI screenshots, diagrams, and handwritten forms where spatial alignment carries meaning.
- **Audio understanding:** Tone, speaker intent, or direct speech-to-reasoning without an intermediate transcription hop.

### When not to use multimodal inputs
- **Clean plain text or born-digital PDFs:** Extracting native text directly is cheaper, faster, and avoids visual misreads on tiny fonts.

## Intermediate

Multimodal capabilities are not "free" in context or billing: every image, audio second, or PDF page maps to a **token budget** inside the model's context window.

### Trade-offs and failure modes
- **Token cost and tiling:** Vision encoders typically resize images and slice high-resolution inputs into fixed-size tiles (e.g., 512x512 patches), charging tokens per tile plus a base overhead. Sending uncompressed 4K screenshots wastes both upload bandwidth and context tokens.
- **Detail vs. legibility:** Low-detail mode uses a small fixed token count suited for coarse classification ("is this a receipt?"), while high-detail mode is required for reading small numbers, dense tables, or code in screenshots.
- **Visual prompt injection:** Untrusted images can contain hidden text (white-on-white, tiny fonts, or overlaid instructions) that the vision encoder reads as part of the prompt, creating an injection vector for agents.
- **Arithmetic and hallucinated digits:** Vision models can misread blurry digits (`3` vs `8`) or extrapolate faded totals; always validate extracted numbers programmatically (e.g., checking that line items sum to the subtotal).

### Tunable knobs

| Knob | Typical range | Purpose |
| --- | --- | --- |
| Image max dimension | `1024–2048 px` long edge | Preserves text legibility while avoiding wasted upload bytes |
| Vision detail level | `low` vs. `high` / `auto` | Controls tile count and input token cost per image |
| Media format | `JPEG` / `WebP` (`75–85%` quality) | Cuts payload size compared to raw PNGs for photos |
| Validation check | Arithmetic / schema assertions | Catches OCR-like misreads before persisting records |

### Common mistakes
- **Sending huge base64 PNGs for every request:** Downscaling on your backend first reduces payload size, memory pressure, and request latency.
- **Using vision when OCR/text extraction is enough:** Clean text documents cost a fraction of the tokens when parsed as text.
- **Skipping post-extraction math checks:** If an invoice parser outputs line items and a total, verify `sum(line_items) + tax == total` in code and flag mismatches.

## Worked Example

Before sending user-uploaded images to a multimodal API, normalize dimensions and file size on the server so token usage and upload latency stay predictable.

```python
import base64
import io
from PIL import Image


def prepare_image_for_llm(
    raw_bytes: bytes,
    max_edge_px: int = 1536,
    jpeg_quality: int = 85,
) -> tuple[str, tuple[int, int]]:
    """Resize oversized images and return a base64 JPEG data payload + final size."""
    with Image.open(io.BytesIO(raw_bytes)) as img:
        rgb = img.convert("RGB")
        rgb.thumbnail((max_edge_px, max_edge_px), Image.Resampling.LANCZOS)
        out = io.BytesIO()
        rgb.save(out, format="JPEG", quality=jpeg_quality, optimize=True)
        encoded = base64.b64encode(out.getvalue()).decode("ascii")
        return f"data:image/jpeg;base64,{encoded}", rgb.size
```

Pairing `prepare_image_for_llm` with a `detail="low"` pre-filter and arithmetic validation on extracted totals keeps both token spend and error rates under control.
