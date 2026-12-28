# Assistant knowledge base

This directory holds the curated, plain-text knowledge used by the public assistant's RAG retrieval. It is the source for the `knowledge_documents` and `knowledge_chunks` tables in Supabase.

The vector database is derived. Do not edit rows in Supabase directly. Edit the Markdown, then re-run ingestion.

## Layout

- `public/`: public website and program information. All documents here are readable by the anonymous public assistant.
- `member/` and `admin/`: reserved for future audience-scoped knowledge. Retrieval already filters on `audience`.

## Document format

Each file starts with frontmatter:

```markdown
---
id: public-company
title: About Codebility
audience: public
owner: marketing
updated: 2026-12-16
sources:
  - /
  - /#people
tags:
  - about
  - company
---

# About Codebility

## Section heading

Section content.
```

Required fields:

- `id`: stable identifier using lowercase letters, digits and hyphens.
- `title`: human title, also the fallback heading for intro content.
- `audience`: `public`, `member` or `admin`.
- `owner`: team responsible for keeping the content current.
- `updated`: `YYYY-MM-DD`.
- `sources`: site paths or `https` links shown as citations.
- `tags`: retrieval keywords for editors and future filters.

Write content using `##` and `###` headings. Chunking splits on those headings and stores the heading path, so keep each section focused on one topic.

## Content rules

- Write one canonical answer per fact. Update every document that mentions the same fact.
- Do not include personal data, live project records, applicants, tasks or anything user-specific. Those come from assistant tools.
- Do not invent prices, dates, metrics, case-study results or policies.
- Keep legal answers as summaries that point to the full Terms and Privacy pages.
- Update `updated` when the content changes.
- Resolve with the owner when sources disagree. Current defaults:
  - General contact email: `hello@codebility.tech`. Legal and privacy email: `Codebility.dev@gmail.com`.
  - Public figures: 120+ projects shipped, 37 projects showcased, 16 live in production, 12 partner companies, 4.9/5 client rating, 100+ vetted developers.
  - Pricing: scoped on a discovery call; no public rate card.
  - IP ownership: client owns completed work at hand-over, subject to any separate written agreement (Terms 5.1).

## Commands

Run from the repository root:

```bash
pnpm --filter codebility knowledge:ingest
```

Options:

- `--dry-run`: parse, chunk and print stats without embedding or writing to Supabase.
- `--force`: re-embed and replace documents even when their content hash has not changed.

Ingestion reads `NEXT_PUBLIC_SUPABASE_URL`, `SERVICE_ROLE_KEY` (or `SUPABASE_SERVICE_ROLE_KEY`) and `OPENCODE_API_KEY` from `apps/codebility/.env` or `.env.local`. The migration is `apps/codebility/supabase/migrations/20261216_create_assistant_knowledge.sql`.

Search a document set locally:

```bash
pnpm --filter codebility knowledge:search "How much does a project cost?" --count 5 --threshold 0.4
```

## How retrieval works

1. Markdown is parsed and split on `##` and `###` headings. Long sections are split further at paragraph and sentence boundaries with overlap.
2. Each chunk is embedded with `text-embedding-3-small` (1536 dimensions) through the OpenCode Go gateway.
3. `match_knowledge_chunks` combines vector similarity with normalized Postgres full-text rank (vector similarity plus 0.25 times the normalized keyword score), then returns the top passages with source pages.
4. `searchCodebilityInfo` passes those passages to the assistant, which answers in its own words and cites the source pages. If retrieval returns nothing or fails, the tool returns the not-found answer. It does not fall back to a keyword index.

Tune `DEFAULT_KNOWLEDGE_MATCH_COUNT` and `DEFAULT_KNOWLEDGE_MATCH_THRESHOLD` in `lib/global/assistant/knowledge/search.ts`, and the chunk sizes in `chunk-markdown.ts`, against real questions before changing behavior.
