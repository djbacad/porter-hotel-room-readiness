import importlib.util
import json
import os
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from threading import Thread
from unittest.mock import MagicMock, patch

from porter import handover
from porter.settings import ConfigurationError
from porter.shift import seed_board
from porter.storage import AzureStore, Conflict, GoogleStore, S3Store


def has_sdk(name):
    try:
        return importlib.util.find_spec(name) is not None
    except ModuleNotFoundError:
        return False


class AssistantContracts(unittest.TestCase):
    def test_openai_protocols_use_independent_credentials_and_model(self):
        variants = [
            ("openai", {"API_KEY_OPENAI": "unit-test-key"}, "https://api.openai.com/v1", {"Authorization": "Bearer unit-test-key"}),
            ("azure", {"PORTER_AZURE_OPENAI_ENDPOINT": "https://example.invalid/openai/v1/",
                       "AZURE_OPENAI_API_KEY": "unit-test-key"}, "https://example.invalid/openai/v1", {"api-key": "unit-test-key"}),
            ("ollama", {}, "http://127.0.0.1:11434/v1", {}),
            ("compatible", {"PORTER_COMPATIBLE_BASE_URL": "http://localhost:9000/v1"}, "http://localhost:9000/v1", {}),
        ]
        for provider, env, base, expected in variants:
            with self.subTest(provider=provider), patch.dict(os.environ, {
                **env, "PORTER_LLM_PROVIDER": provider, "PORTER_LLM_MODEL": "test-model",
                "PORTER_LLM_INSTRUCTIONS": "Use short sentences.",
            }, clear=True), patch.object(handover, "post_json") as post:
                post.return_value = {"choices": [{"message": {"content": "Shift prepared."}}]}
                self.assertEqual(handover.generate(seed_board()), "Shift prepared.")
                url, body, headers = post.call_args.args
                self.assertEqual((url, headers), (base + "/chat/completions", expected))
                self.assertEqual(body["model"], "test-model")
                self.assertIn("Use short sentences.", body["messages"][0]["content"])
                self.assertNotIn("sample-before", body["messages"][1]["content"])

    def test_gemini_shape_and_filtered_response(self):
        with patch.dict(os.environ, {"PORTER_LLM_PROVIDER": "gemini", "PORTER_LLM_MODEL": "models/test",
                                     "GEMINI_API_KEY": "unit-test-key"}, clear=True), patch.object(handover, "post_json") as post:
            post.return_value = {"candidates": [{"content": {"parts": [
                {"thought": True, "text": "internal"}, {"text": "Ready."}]}}]}
            self.assertEqual(handover.generate(seed_board()), "Ready.")
            url, body, headers = post.call_args.args
            self.assertTrue(url.endswith("/models/test:generateContent"))
            self.assertEqual(headers, {"x-goog-api-key": "unit-test-key"})
            self.assertIn("contents", body)

    def test_provider_failure_never_fabricates_a_summary(self):
        with patch.dict(os.environ, {"PORTER_LLM_PROVIDER": "openai", "PORTER_LLM_MODEL": "test"}, clear=True):
            with self.assertRaises(ConfigurationError):
                handover.generate(seed_board())
        with patch.dict(os.environ, {"PORTER_LLM_PROVIDER": "ollama", "PORTER_LLM_MODEL": "test"}, clear=True), patch.object(handover, "post_json", return_value={}):
            with self.assertRaises(handover.HandoverUnavailable):
                handover.generate(seed_board())

    def test_compatible_service_over_local_http(self):
        captured = []
        class FakeChat(BaseHTTPRequestHandler):
            def do_POST(self):
                length = int(self.headers["Content-Length"])
                captured.append((self.path, json.loads(self.rfile.read(length))))
                body = json.dumps({"choices": [{"message": {"content": "External adapter replied."}}]}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *_):
                pass

        with ThreadingHTTPServer(("127.0.0.1", 0), FakeChat) as server:
            worker = Thread(target=server.serve_forever, daemon=True)
            worker.start()
            try:
                with patch.dict(os.environ, {"PORTER_LLM_PROVIDER": "compatible", "PORTER_LLM_MODEL": "test",
                                "PORTER_COMPATIBLE_BASE_URL": f"http://127.0.0.1:{server.server_port}/v1"}, clear=True):
                    self.assertEqual(handover.generate(seed_board()), "External adapter replied.")
            finally:
                server.shutdown()
                worker.join(timeout=3)
        route, payload = captured[0]
        self.assertEqual(route, "/v1/chat/completions")
        self.assertEqual(len(json.loads(payload["messages"][1]["content"])["rooms"]), 12)

    @unittest.skipUnless(has_sdk("boto3"), "Install backend[aws] for SDK contract checks")
    def test_bedrock_converse(self):
        with patch.dict(os.environ, {"PORTER_LLM_PROVIDER": "bedrock", "PORTER_LLM_MODEL": "test",
                                     "AWS_REGION": "us-east-1"}, clear=True), patch("boto3.client") as client:
            invoke = client.return_value.converse
            invoke.return_value = {"output": {"message": {"content": [{"text": "Test handover."}]}}}
            self.assertEqual(handover.generate(seed_board()), "Test handover.")
            self.assertEqual(invoke.call_args.kwargs["modelId"], "test")
            self.assertIn("system", invoke.call_args.kwargs)


class ObjectStoreContracts(unittest.TestCase):
    @unittest.skipUnless(has_sdk("boto3"), "Install backend[aws] for SDK contract checks")
    def test_s3_preserves_wire_etag_and_preconditions(self):
        from botocore.exceptions import ClientError
        with patch.dict(os.environ, {"PORTER_S3_BUCKET": "demo"}), patch("boto3.client") as connect:
            client = connect.return_value
            store = S3Store()
            client.get_object.return_value = {"Body": BytesIO(b"snapshot"), "ETag": '"abc"'}
            read = store.get("k")
            store.put("k", b"new", read.version)
            client.put_object.assert_called_with(Bucket="demo", Key="k", Body=b"new", IfMatch='"abc"')
            store.put("k", b"new", None)
            client.put_object.assert_called_with(Bucket="demo", Key="k", Body=b"new", IfNoneMatch="*")
            client.put_object.side_effect = ClientError({"Error": {"Code": "PreconditionFailed"}}, "PutObject")
            with self.assertRaises(Conflict):
                store.put("k", b"stale", read.version)

    @unittest.skipUnless(has_sdk("azure.storage.blob"), "Install backend[azure] for SDK contract checks")
    def test_azure_etag_and_create_only(self):
        from azure.core import MatchConditions
        from azure.core.exceptions import ResourceExistsError
        with patch.dict(os.environ, {"PORTER_AZURE_CONTAINER": "demo", "AZURE_STORAGE_CONNECTION_STRING": "test"}), patch("azure.storage.blob.BlobServiceClient") as service:
            client = service.from_connection_string.return_value.get_container_client.return_value.get_blob_client.return_value
            store = AzureStore()
            client.download_blob.return_value.properties.etag = '"v1"'
            client.download_blob.return_value.readall.return_value = b"board"
            store.put("k", b"edit", store.get("k").version)
            client.upload_blob.assert_called_with(b"edit", overwrite=True, etag='"v1"', match_condition=MatchConditions.IfNotModified)
            client.upload_blob.side_effect = ResourceExistsError("duplicate")
            with self.assertRaises(Conflict):
                store.put("k", b"create", None)
            client.upload_blob.assert_called_with(b"create", overwrite=False)

    @unittest.skipUnless(has_sdk("google.cloud.storage"), "Install backend[google] for SDK contract checks")
    def test_google_reads_a_pinned_generation_and_replaces_exactly_that_version(self):
        from google.api_core.exceptions import PreconditionFailed
        with patch.dict(os.environ, {"PORTER_GCS_BUCKET": "demo"}), patch("google.cloud.storage.Client") as sdk:
            bucket = sdk.return_value.bucket.return_value
            bucket.get_blob.return_value = MagicMock(generation=7)
            blob = bucket.blob.return_value
            blob.download_as_bytes.return_value = b"snapshot"
            store = GoogleStore()
            store.put("k", b"next", store.get("k").version)
            blob.download_as_bytes.assert_called_with(if_generation_match=7)
            blob.upload_from_string.assert_called_with(b"next", if_generation_match=7)
            blob.upload_from_string.side_effect = PreconditionFailed("duplicate")
            with self.assertRaises(Conflict):
                store.put("k", b"new", None)
            blob.upload_from_string.assert_called_with(b"new", if_generation_match=0)
