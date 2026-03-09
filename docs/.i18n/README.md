# OpenClaw docs i18n assets

This folder stores **generated** and **config** files for documentation translations.

## Files

- `glossary.<lang>.json` — preferred term mappings (used in prompt guidance).
- `<lang>.tm.jsonl` — translation memory (cache) keyed by workflow + model + text hash.

## Glossary format

`glossary.<lang>.json` is an array of entries:

```json
{
  "source": "troubleshooting",
  "target": "故障排除",
  "ignore_case": true,
  "whole_word": false
}
```

Fields:

- `source`: English (or source) phrase to prefer.
- `target`: preferred translation output.

## Notes

- Glossary entries are passed to the model as **prompt guidance** (no deterministic rewrites).
- The translation memory is updated by `scripts/docs-i18n`.

## Runtime i18n

OpenClaw also has a runtime i18n module at `src/i18n/` that provides:

- **10 language support**: en, zh-CN, zh-TW, ru, fr, pt, es, de, ja, ko
- **CLI commands**: `openclaw locale` for language management
- **Config integration**: locale setting in `openclaw.yaml` under `meta.locale`
- **Express middleware**: `i18nMiddleware` for API requests
- **Error handling**: i18n-aware error messages

### Usage

```bash
# Show current locale
openclaw locale

# List available locales
openclaw locale list

# Set locale
openclaw locale set zh-CN

# Detect system locale
openclaw locale detect
```

### Configuration

```yaml
# openclaw.yaml
meta:
  locale: zh-CN  # Set default locale
```
