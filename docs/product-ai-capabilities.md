# Product simplification: AI capability controls

The server now owns five independent product flags. No database configuration, subscription price, usage record, entitlement row or saved chatbot is rewritten.

| Variable | Default | Effect |
| --- | --- | --- |
| `ENABLE_AI_CHATBOT` | `false` | Controls customer chatbot entry points, published/preview chat widgets, public bot sessions/messages/leads/embed routes and streaming model calls. |
| `ENABLE_AI_ASSISTANT` | `false` | Controls Ask AI and template help interfaces, plus paid support/content-generation completions. Human help and deterministic website demo preparation remain available. |
| `ENABLE_WHATSAPP_CLICK_TO_CHAT` | `true` | Allows the shared website contact button without a model or messaging API. |
| `ENABLE_WHATSAPP_AUTOMATION` | `false` | Controls the separate official messaging integration readiness. |
| `ENABLE_WHATSAPP_AI` | `false` | Requires this flag, chatbot and automation flags together before WhatsApp AI can be permitted. Tenant authorization, quotas and integration prerequisites still apply. |

Only the literal `true` value (case-insensitive, surrounding spaces ignored) enables an optional paid capability. Missing or malformed values do not enable it. `NEXT_PUBLIC_` variables cannot override these flags. Public clients receive only the approved boolean shape from the server root layout. Changing production configuration requires the normal Vercel redeployment; runtime provider guards read the server configuration again for every call.

## Enforcement

- Every DeepSeek completion defaults to the assistant capability; chatbot streaming requires the chatbot capability. Both fail before fetching the provider when disabled, even if credentials exist and database AI settings are enabled.
- Public chatbot session, message, history, lead and embed operations reject before reading visitor or tenant records while paused. The external loader returns an inert script; standalone/widget pages do not render an unavailable bot.
- Customer chatbot management pages redirect to the website workspace. Dashboard/partner navigation, pricing AI promotion, template help and website preview widgets honor the same approved booleans. Configurations remain accessible to authorized platform administrators.
- Ask AI becomes a direct Help & support link. Human support, help guides, invoices, payment collection, website creation/edit/publish, domains and subscriptions retain their existing authorization and functionality.
- Existing support knowledge fallbacks and manual demonstration preparation can operate without a paid model. Scheduled sales generation checks the guarded provider availability before reserving AI calls; receptionist call handling was already explicitly paused and remains paused.
- Existing chatbot maintenance still enforces retention and handles already-queued notices. It does not call an LLM. No new automated outreach is enabled.

## Entitlement impact check

A read-only aggregate audit of the connected Business database found zero configured/enabled/installed chatbots, zero unexpired website-plan subscriptions, zero recorded chatbot turns or model completions, and two pending receptionist contracts with no active contracts. The chatbot database settings already had AI disabled, no verified model and an empty model name. The workspace also has no DeepSeek key. No active database-backed AI customer dependency was identified. This does not establish whether off-platform contracts promise AI, nor whether Vercel has a separate provider credential. Review those before deployment or intentional activation. No live configuration was changed by the audit.

The five existing plan identifiers and prices are preserved, including Business at NGN 290,000/year. The client pricing presentation omits an unavailable AI promotional bullet; billing and plan entitlements are unchanged.

## Validation

`tests/product-capabilities.test.mjs` exercises invalid/missing flags, independence of click-to-chat, the three WhatsApp AI prerequisites, runtime changes, provider requests with configured fake keys, zero provider calls while paused, public endpoint rejection before any tenant read, and empty paused catalogue/preview UI. Existing chatbot tests explicitly use enabled flags so streaming, quota and tenant authorization regression coverage remains meaningful. Existing JKTL help tests continue to cover deterministic fallback and human escalation.

No API keys, model calls, emails, live charges or production deployment were needed for automated tests.
