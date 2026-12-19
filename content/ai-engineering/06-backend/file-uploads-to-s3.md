---
slug: file-uploads-to-s3
number: 250
title: File Uploads to S3
track: ai-backend
summary: >-
  Direct-to-object-storage uploads using presigned URLs to keep large files off
  API servers.
prerequisites:
  - rest-apis
  - fastapi
related:
  - background-jobs
  - data-collection-ingestion
  - http-and-status-codes
quiz:
  beginner:
    - question: >-
        Why is uploading a 200 MB PDF directly from the browser to S3 via a
        presigned URL better than proxying it through your FastAPI server?
      options:
        - >-
          Proxying large files through API pods consumes worker memory, network
          bandwidth, and risks gateway timeouts, whereas presigned URLs let the
          client upload straight to S3
        - S3 presigned URLs skip TLS encryption
        - FastAPI cannot accept multipart form uploads
        - S3 compresses PDFs into text automatically
      answer: 0
      explanation: >-
        Direct-to-S3 uploads offload bandwidth and long transfer times from your
        API tier, keeping FastAPI workers free for low-latency requests.
    - question: Who generates and signs an S3 presigned URL?
      options:
        - The user's web browser using public JavaScript
        - >-
          Your backend server using its IAM credentials, granting temporary,
          scoped permission to upload a specific object key
        - The DNS resolver
        - PostgreSQL via a SQL trigger
      answer: 1
      explanation: >-
        Your backend signs the URL with its AWS credentials (via `boto3`) for a
        short expiration window and a specific bucket, key, and `Content-Type`.
    - question: >-
        Why should your backend generate the S3 object key (e.g.,
        `uploads/{tenant_id}/{uuid}`) instead of using the client's raw filename
        as the key?
      options:
        - S3 keys cannot contain letters
        - S3 charges extra for filenames with spaces
        - >-
          Using client-supplied paths risks overwriting another user's file,
          path traversal, or collisions on common names like `report.pdf`
        - Browsers strip filenames from presigned PUT requests
      answer: 2
      explanation: >-
        Always generate a server-controlled UUID key scoped by `tenant_id`, and
        store the user's original display filename as metadata in PostgreSQL.
  intermediate:
    - question: >-
        A client requests a presigned `PUT` URL from your API, uploads a file,
        and then your API needs to trigger a background RAG ingestion job. How
        should your backend verify the upload actually succeeded?
      options:
        - Assume the upload succeeded as soon as the presigned URL is created
        - Check the client's `User-Agent` header
        - Download the entire file into the FastAPI handler and re-upload it
        - >-
          Verify object existence and size via `head_object` (or trigger via S3
          Event Notifications -> SQS/worker) before queueing ingestion
      answer: 3
      explanation: >-
        Users can cancel or fail mid-upload after receiving a presigned URL.
        Either have the client call `/complete` (where the API runs
        `head_object` to verify size/ETag) or listen to S3 Event Notifications.
    - question: >-
        How do you enforce a strict maximum file size (e.g., 50 MB) on direct
        client-to-S3 uploads?
      options:
        - >-
          Use a presigned `POST` policy with `content-length-range` (or sign
          exact `ContentLength` / validate via `head_object` + lifecycle cleanup
          for oversized objects)
        - Check `file.size` only in browser JavaScript
        - Set `ExpiresIn=1` second
        - Add `max_length` to a Pydantic response model
      answer: 0
      explanation: >-
        Browser-side checks are easily bypassed. S3 presigned `POST` policies
        enforce `content-length-range` at S3 itself, while presigned `PUT` can
        sign exact `ContentLength` or verify via `head_object` before
        processing.
    - question: >-
        Why do browser-based direct uploads to S3 fail with a preflight error
        unless configured on the bucket?
      options:
        - S3 blocks all `PUT` requests by default
        - >-
          The S3 bucket's CORS configuration must explicitly allow the app's
          origin, `PUT`/`POST` methods, and required headers like `Content-Type`
        - Browsers cannot send binary data over HTTPS
        - Presigned URLs only work over HTTP
      answer: 1
      explanation: >-
        Because the browser uploads from `https://app.example.com` to
        `https://bucket.s3.amazonaws.com` (cross-origin), S3 must return valid
        CORS headers for the `OPTIONS` preflight and `PUT` request.
scenario:
  prompt: >
    Users upload 100 MB audio recordings and PDFs to your FastAPI app via `POST
    /v1/documents/upload` (multipart/form-data).

    Under load, API pods run out of memory (OOMKill), and slow mobile uploads
    hit the load balancer's 60-second timeout.

    Also, two users uploading `notes.pdf` overwrote each other's files in S3.


    Redesign the upload flow using S3 presigned URLs.
  hints:
    - >-
      Split into 3 steps: request presigned URL, direct upload to S3, then
      complete/verify and enqueue background job.
    - 'Address key naming, expiration, size/MIME limits, and S3 CORS.'
  answer: >
    1. **Step 1 — `POST /v1/uploads`:** Client sends `{filename, content_type,
    size_bytes}`. API validates tenant quota, allowed MIME types, and
    `size_bytes <= max_size`. API creates a DB row (`status="pending_upload"`)
    with a server-generated key `uploads/{tenant_id}/{uuid4()}` (preventing
    overwrites of `notes.pdf`), and returns a short-lived (`ExpiresIn=300`) S3
    presigned `PUT` URL (or presigned `POST` with `content-length-range`).

    2. **Step 2 — Direct client upload:** Browser `PUT`s the file directly to S3
    (with S3 bucket CORS configured for the app's origin). API pods and load
    balancers never buffer the 100 MB stream.

    3. **Step 3 — `POST /v1/uploads/{id}/complete` (or S3 Event Notification):**
    API calls S3 `head_object` to verify the object exists and its actual
    `ContentLength` is within limits, updates status to `"queued"`, and enqueues
    the background ingestion job.
---

## Beginner

**Direct-to-S3 file uploads** let clients (browsers or mobile apps) upload large files—PDFs, audio, images, or datasets—directly to object storage (Amazon S3 or S3-compatible stores like Cloudflare R2/MinIO) using a temporary **presigned URL** generated by your backend.

**Analogy:** Instead of having a hotel concierge carry every guest's heavy luggage up to the storage room personally, the concierge checks the guest's ID, hands them a single-use keycard valid for 5 minutes for locker #402 (`presigned URL`), and lets them drop the bag off directly.

```mermaid
sequenceDiagram
  participant C as Client
  participant API as FastAPI
  participant S3 as S3 Bucket
  participant Q as Job Queue

  C->>API: POST /v1/uploads (metadata)
  API->>C: 201 + upload_id + presigned_url
  C->>S3: PUT file directly to S3
  S3->>C: 200 OK
  C->>API: POST /v1/uploads/id/complete
  API->>S3: head_object (verify size/exists)
  API->>Q: Enqueue ingestion job
```

### When to use presigned S3 uploads
- **Any file over ~1–5 MB:** Keeps API pod memory flat and avoids 30–60s API gateway/load balancer timeouts.
- **Multimodal & RAG ingestion:** Users uploading PDFs, recordings, or ZIP archives for asynchronous processing.

### When direct API upload is fine
- Tiny payloads (`< 1 MB`) where a single request is simpler and latency is negligible.

## Intermediate

Presigned URLs delegate temporary upload authority without exposing your AWS credentials. Getting the security and lifecycle details right prevents abuse, orphaned objects, and silent failures.

### Trade-offs and failure modes
- **Presigned `PUT` vs Presigned `POST`:** `generate_presigned_url("put_object", ...)` is simple for clients (`fetch(url, { method: "PUT", body: file })`), whereas `generate_presigned_post(...)` lets S3 enforce a `content-length-range` policy natively. With `PUT`, always verify actual `ContentLength` via `head_object` before processing.
- **Client-controlled keys:** Never use `f"uploads/{user_filename}"` as the S3 key—two users uploading `resume.pdf` will overwrite each other, and `../` characters can cause path issues. Always generate `uploads/{tenant_id}/{uuid4()}` server-side.
- **Orphaned pending uploads:** Clients may request a presigned URL and close the tab without uploading. Configure an S3 Lifecycle rule to expire uncompleted objects (or run a periodic DB cleanup for stale `pending_upload` rows).
- **CORS misconfiguration:** Browsers block direct `PUT` requests to S3 unless the bucket's CORS policy allows your frontend origin and `PUT` method.

### Key S3 presigned upload knobs

| Knob | Typical value | Purpose |
| --- | --- | --- |
| `ExpiresIn` | `300` seconds (5 min) | Limits window if a URL leaks |
| S3 key format | `uploads/{tenant_id}/{uuid}` | Isolates tenants and prevents overwrites |
| `ContentType` | Allowlisted MIME types | Prevents arbitrary executable hosting |
| S3 Lifecycle rule | Expire `tmp/` after `1–7 days` | Cleans up abandoned uploads automatically |

### Common mistakes
- **Triggering ingestion before verifying the upload:** Never enqueue a worker until `head_object` (or an S3 Event Notification) confirms the object exists.
- **Publicly readable buckets:** Keep the bucket private (`BlockPublicAcls=True`); serve downloads later via short-lived presigned `GET` URLs after checking tenant authorization.

## Worked Example

This FastAPI + `boto3` example shows the two-endpoint pattern: issuing a scoped presigned `PUT` URL, then verifying the uploaded object with `head_object` before queueing a RAG job.

```python
import uuid
import boto3
from botocore.exceptions import ClientError
from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field

router = APIRouter(prefix="/v1/uploads", tags=["uploads"])
s3 = boto3.client("s3", region_name="us-east-1")
BUCKET = "ai-app-uploads"
ALLOWED_TYPES = {"application/pdf", "text/plain", "audio/mpeg"}
MAX_BYTES = 50 * 1024 * 1024  # 50 MB


class InitUploadRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=255)
    content_type: str
    size_bytes: int = Field(ge=1, le=MAX_BYTES)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_upload_url(payload: InitUploadRequest) -> dict:
    if payload.content_type not in ALLOWED_TYPES:
        raise HTTPException(status_code=400, detail="Unsupported file type")

    tenant_id = "ten_42"  # From verified auth token
    upload_id = str(uuid.uuid4())
    s3_key = f"uploads/{tenant_id}/{upload_id}"

    presigned_url = s3.generate_presigned_url(
        ClientMethod="put_object",
        Params={
            "Bucket": BUCKET,
            "Key": s3_key,
            "ContentType": payload.content_type,
        },
        ExpiresIn=300,
    )
    # Persist (upload_id, tenant_id, s3_key, payload.filename, status="pending") in DB
    return {"upload_id": upload_id, "s3_key": s3_key, "upload_url": presigned_url}


@router.post("/{upload_id}/complete", status_code=status.HTTP_202_ACCEPTED)
def complete_upload(upload_id: str) -> dict:
    s3_key = f"uploads/ten_42/{upload_id}"  # Look up from DB and verify tenant ownership
    try:
        meta = s3.head_object(Bucket=BUCKET, Key=s3_key)
    except ClientError as exc:
        raise HTTPException(status_code=400, detail="File not found in S3") from exc

    if meta["ContentLength"] > MAX_BYTES:
        s3.delete_object(Bucket=BUCKET, Key=s3_key)
        raise HTTPException(status_code=413, detail="Uploaded file exceeds max size")

    # Update DB status -> "queued" and enqueue background ingestion job
    return {"upload_id": upload_id, "status": "queued", "size_bytes": meta["ContentLength"]}
```
