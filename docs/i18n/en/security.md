## Report privately

Use the repository’s Security → Report a vulnerability entry. Do not publish exploit details, secrets or user data in an ordinary issue. If the private entry is unavailable, request a private contact channel without including the sensitive details. The current Beta and main branch receive priority; there is no fixed response-time guarantee.

## Understand the boundary

Runtime binds to localhost and should not be exposed directly to the public internet. Settings and conversations are local, but model calls send relevant context to the selected provider. Skills can influence the assistant’s instructions; use trusted sources. Importing does not automatically execute scripts.

API keys are stored in the OS credential service. Never include raw credentials in logs or reports. Revoke leaked keys at the provider; deleting a Git file does not revoke them. Deleting local conversations does not delete Figma layers or guarantee removal of provider-side records.
