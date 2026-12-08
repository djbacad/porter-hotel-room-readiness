# Switching Porter services

Set the storage and assistant independently in `backend/.env`, then restart the Python API. The frontend's **Demo settings** page shows the active choices. Changing a selector does not copy data between stores. A fresh store seeds a new example shift on first access, and switching back restores the original board.

## Storage

One selector controls **all** persistent working data, including tickets and uploaded photos. Sample photos ship with the frontend. Cloud stores use the `porter-demo/v1/desks/` object prefix inside an existing demo bucket or container. Create a dedicated destination and grant the chosen identity access to it. The app reads and conditionally writes objects there.

### Local SQLite

~~~dotenv
PORTER_STORAGE_PROVIDER=local
PORTER_DATA_DIR=.porter
~~~

The directory is optional. Paths can be absolute or relative to the project root. SQLite holds both the shift JSON and photo bytes, and supports multiple local API requests safely.

### Azure Blob Storage

Install `.\backend\.venv\Scripts\python.exe -m pip install -e "./backend[azure]"` and set the variables below.

~~~dotenv
PORTER_STORAGE_PROVIDER=azure
PORTER_AZURE_CONTAINER=porter-demo
PORTER_AZURE_ACCOUNT_URL=https://YOUR_ACCOUNT.blob.core.windows.net
~~~

Use `az login` for development or a managed identity with **Storage Blob Data Contributor** on the container. Alternatively set `AZURE_STORAGE_CONNECTION_STRING` for the demo storage account and omit the account URL. [Azure concurrency](https://learn.microsoft.com/en-us/azure/storage/blobs/concurrency-manage)

### Google Cloud Storage

Install `.\backend\.venv\Scripts\python.exe -m pip install -e "./backend[google]"` and set the bucket name.

~~~dotenv
PORTER_STORAGE_PROVIDER=gcs
PORTER_GCS_BUCKET=YOUR_DEMO_BUCKET
~~~

Use Application Default Credentials, for example `gcloud auth application-default login`, or set `GOOGLE_APPLICATION_CREDENTIALS` to a credential file path on the server. An identity with **Storage Object User** on the bucket can read and replace the shift data. [Google Cloud request preconditions](https://cloud.google.com/storage/docs/request-preconditions)

### Amazon S3

Install `.\backend\.venv\Scripts\python.exe -m pip install -e "./backend[aws]"` and set the destination.

~~~dotenv
PORTER_STORAGE_PROVIDER=s3
PORTER_S3_BUCKET=YOUR_DEMO_BUCKET
AWS_REGION=YOUR_BUCKET_REGION
~~~

Use an AWS profile (`AWS_PROFILE`), environment credentials, or an instance/task role. Grant `s3:GetObject` and `s3:PutObject` on the demo prefix and `s3:ListBucket` on the bucket so missing keys return 404. Use a standard general-purpose bucket. [AWS conditional writes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html)

To install every optional cloud SDK in one go, start with `.\start.ps1 -CloudProviders`.

## Handover assistant

The only model action is **Shift handover → Generate handover**. The request contains fictional room numbers, ETAs, readiness, open issue titles, priority, stage and owning team. Photos, credentials and work notes stay out of the prompt. `PORTER_LLM_INSTRUCTIONS` adds optional property-specific writing guidance to every live provider. A provider failure is displayed in the handover panel so the operator can retry.

Choose a chat-capable model available to your account or local runtime. All rows use the **same frontend button and stored shift**.

| Assistant | Settings to put in the backend environment |
| --- | --- |
| Built-in summary | `PORTER_LLM_PROVIDER=demo`. Deterministic local generation from the actual board. |
| Local Ollama | `PORTER_LLM_PROVIDER=ollama`, `PORTER_LLM_MODEL=<locally pulled model>`. Start Ollama and run `ollama pull <model>`. Optional `PORTER_OLLAMA_BASE_URL` defaults to `http://127.0.0.1:11434/v1`. |
| OpenAI | `PORTER_LLM_PROVIDER=openai`, `PORTER_LLM_MODEL=<chat model>`. Set `OPENAI_API_KEY` **or keep your existing `API_KEY_OPENAI`**. |
| Azure OpenAI | `PORTER_LLM_PROVIDER=azure`, `PORTER_LLM_MODEL=<deployment name>`, `PORTER_AZURE_OPENAI_ENDPOINT=https://<resource>.openai.azure.com`, `AZURE_OPENAI_API_KEY=<key>`. Uses Azure's v1 chat endpoint. |
| Google Gemini | `PORTER_LLM_PROVIDER=gemini`, `PORTER_LLM_MODEL=<Gemini model ID>`, `GEMINI_API_KEY=<key>`. Uses the Gemini Developer API. |
| Amazon Bedrock | `PORTER_LLM_PROVIDER=bedrock`, `PORTER_LLM_MODEL=<model ID or inference profile>`, `AWS_REGION=<region>`. Install the `aws` extra and grant `bedrock:InvokeModel` for a model supporting Converse. |
| OpenAI-compatible service | `PORTER_LLM_PROVIDER=compatible`, `PORTER_LLM_MODEL=<model ID>`, `PORTER_COMPATIBLE_BASE_URL=https://<host>/v1`. Set `PORTER_COMPATIBLE_API_KEY` when the endpoint requires it. |

For example, to keep storage local and use your existing OpenAI key, add just these settings to the current file.

~~~dotenv
PORTER_STORAGE_PROVIDER=local
PORTER_LLM_PROVIDER=openai
PORTER_LLM_MODEL=<your-chat-model>
~~~

For an all-AWS demo use the S3 storage block plus the Bedrock assistant row. Azure Blob with Gemini, GCS with Ollama, or local SQLite with Azure OpenAI work the same way. Optional SDKs are imported only for the selected provider.

## Extending the demo

A chat service that accepts the OpenAI Chat Completions format can use `compatible` with its own URL, key, and model. For a different wire format, add a text adapter in [handover.py](backend/porter/handover.py) that takes the existing shift facts and returns plain text. The room workflow and PDF renderer consume the same data with any assistant.

For another storage service, implement `get(key)` and conditional `put(key, bytes, previous_version)` from the [Store protocol](backend/porter/storage.py). A missing version means create-only. A stale version raises `Conflict`. Register the factory and label in the backend, then add its setup example to [the settings screen](frontend/src/ShiftTools.tsx). The same adapter handles room records and evidence.

Provider references cover the request and response format for each live integration. [OpenAI Chat](https://developers.openai.com/api/reference/resources/chat), [Azure OpenAI v1](https://learn.microsoft.com/en-us/azure/foundry/openai/latest), [Gemini generateContent](https://ai.google.dev/api/generate-content), [Bedrock Converse](https://docs.aws.amazon.com/boto3/latest/reference/services/bedrock-runtime/client/converse.html), [Ollama compatibility](https://docs.ollama.com/api/openai-compatibility)
