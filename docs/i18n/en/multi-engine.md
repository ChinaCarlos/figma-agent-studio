## Choose one engine at a time

Codex is the initial default. Codex uses app-server, Claude Code uses its SDK, and Cursor Agent uses ACP. Each adapter follows its own CLI authentication and model-discovery protocol. Install and sign in with the vendor’s official instructions, then recheck the assistant in Settings.

The composer exposes engine, model and supported reasoning effort. Cursor may encode effort in a model variant; unsupported controls are not shown. Switching is locked while a task is running. Existing conversations keep their native engine context.

## Shared workflow, separate protocols

Sessions, Skills, attachments, Figma scopes and normalized progress UI share common orchestration. Engine-specific authentication, events and native sessions remain separate. Switching the engine in an existing conversation creates a related conversation, with recent summary and references where supported; it never reuses another engine’s session ID.

This is a choice of engines, not automatic parallel execution by all three. Custom API assistants are a separate adapter configured through Settings.
