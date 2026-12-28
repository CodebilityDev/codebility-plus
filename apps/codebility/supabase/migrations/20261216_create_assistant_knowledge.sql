create schema if not exists extensions;

create extension if not exists vector with schema extensions;

grant usage on schema extensions to anon, authenticated, service_role;

create table if not exists public.knowledge_documents (
  id text primary key,
  title text not null,
  audience text not null default 'public' check (audience in ('public', 'member', 'admin')),
  owner text,
  updated_on date,
  source_urls text[] not null default '{}'::text[],
  tags text[] not null default '{}'::text[],
  content_hash text not null,
  metadata jsonb not null default '{}'::jsonb,
  ingested_at timestamptz not null default now()
);

create table if not exists public.knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id text not null references public.knowledge_documents (id) on delete cascade,
  chunk_index integer not null,
  heading text not null default '',
  content text not null,
  token_count integer not null default 0,
  audience text not null default 'public' check (audience in ('public', 'member', 'admin')),
  embedding extensions.vector(1536) not null,
  search_vector tsvector generated always as (
    to_tsvector('english'::regconfig, coalesce(heading, '') || ' ' || coalesce(content, ''))
  ) stored,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (document_id, chunk_index)
);

create index if not exists knowledge_chunks_embedding_idx
  on public.knowledge_chunks
  using hnsw (embedding extensions.vector_cosine_ops);

create index if not exists knowledge_chunks_search_vector_idx
  on public.knowledge_chunks
  using gin (search_vector);

create index if not exists knowledge_chunks_document_id_idx
  on public.knowledge_chunks (document_id);

alter table public.knowledge_documents enable row level security;
alter table public.knowledge_chunks enable row level security;

revoke all on table public.knowledge_documents from anon, authenticated;
revoke all on table public.knowledge_chunks from anon, authenticated;

grant select on table public.knowledge_documents to anon, authenticated;
grant select on table public.knowledge_chunks to anon, authenticated;

grant select, insert, update, delete on table public.knowledge_documents to service_role;
grant select, insert, update, delete on table public.knowledge_chunks to service_role;

drop policy if exists knowledge_documents_public_read on public.knowledge_documents;

create policy knowledge_documents_public_read
  on public.knowledge_documents
  for select
  to anon, authenticated
  using (audience = 'public');

drop policy if exists knowledge_chunks_public_read on public.knowledge_chunks;

create policy knowledge_chunks_public_read
  on public.knowledge_chunks
  for select
  to anon, authenticated
  using (audience = 'public');

create or replace function public.match_knowledge_chunks(
  p_query_embedding extensions.vector(1536),
  p_query_text text default '',
  p_match_count integer default 5,
  p_match_threshold double precision default 0.4,
  p_audience text default 'public'
)
returns table (
  chunk_id uuid,
  document_id text,
  document_title text,
  heading text,
  content text,
  similarity double precision,
  keyword_rank double precision,
  score double precision,
  source_urls text[]
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with settings as (
    select
      least(greatest(coalesce(p_match_count, 5), 1), 20) as match_count,
      greatest(coalesce(p_match_threshold, 0.4), 0) as match_threshold,
      coalesce(p_audience, 'public') as audience,
      websearch_to_tsquery('english', coalesce(p_query_text, '')) as search_query
  ),
  vector_candidates as (
    select
      c.id as chunk_id,
      1 - (c.embedding <=> p_query_embedding) as similarity
    from public.knowledge_chunks c
    where c.audience = (select audience from settings)
      and 1 - (c.embedding <=> p_query_embedding) >= (select match_threshold from settings)
    order by c.embedding <=> p_query_embedding
    limit (select match_count * 4 from settings)
  ),
  keyword_candidates as (
    select
      c.id as chunk_id,
      ts_rank_cd(c.search_vector, (select search_query from settings), 32)::double precision as keyword_rank
    from public.knowledge_chunks c
    where c.audience = (select audience from settings)
      and c.search_vector @@ (select search_query from settings)
    order by keyword_rank desc
    limit (select match_count * 4 from settings)
  ),
  fused as (
    select
      coalesce(v.chunk_id, k.chunk_id) as chunk_id,
      coalesce(v.similarity, 0)::double precision as similarity,
      coalesce(k.keyword_rank, 0)::double precision as keyword_rank,
      (
        coalesce(v.similarity, 0) +
        0.25 * coalesce(k.keyword_rank, 0)
      )::double precision as score
    from vector_candidates v
    full outer join keyword_candidates k on k.chunk_id = v.chunk_id
  )
  select
    f.chunk_id,
    c.document_id,
    d.title as document_title,
    c.heading,
    c.content,
    f.similarity,
    f.keyword_rank,
    f.score,
    d.source_urls
  from fused f
  join public.knowledge_chunks c on c.id = f.chunk_id
  join public.knowledge_documents d on d.id = c.document_id
  order by f.score desc, f.similarity desc, c.document_id, c.chunk_index
  limit (select match_count from settings);
$$;

revoke all on function public.match_knowledge_chunks from public;
grant execute on function public.match_knowledge_chunks to anon, authenticated;

notify pgrst, 'reload schema';
