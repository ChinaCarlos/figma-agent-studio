## Add an assistant

Open Settings → AI assistants and add a custom API assistant. Enter a name of at most 6 Unicode characters, Base URL, API key and model name. Use an endpoint compatible with OpenAI Chat Completions. Test an actual response, streaming and a tool-call round trip before saving.

You can save multiple assistants, edit each profile or delete it. When the default assistant is deleted, the default returns to Codex; other model selectors update to avoid a stale selection. A running task can prevent conflicting changes.

## Credentials and capabilities

Keys are held by the operating system credential store. settings.json contains public configuration and a key reference, never the key itself. The local Runtime calls your endpoint. Different providers may vary in image, streaming and tool-call support; the model-list endpoint alone cannot verify these features.

Custom API conversation history is managed by Runtime with a bounded context. It does not reuse CLI-native session IDs. Review your provider’s data policy before sending design files.
