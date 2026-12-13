// @morlay/session-rdb 0.1.13 的 v3 表与 @morlay/rdbkit 0.0.4 的迁移账本。
// 固定旧版列和唯一键，不从当前 catalog 反推；省略普通索引与旧外键。
export const sessionV3 = [
  `CREATE TABLE t_persistence_state (
    f_singleton integer PRIMARY KEY CHECK (f_singleton = 1), f_store_id text NOT NULL)`,
  "CREATE TABLE t_schema_meta (f_key text PRIMARY KEY, f_value text NOT NULL)",
  "CREATE TABLE t_schema_migrations (f_id text PRIMARY KEY, f_applied_at bigint NOT NULL)",
  `CREATE TABLE t_sessions (
    f_id SERIAL PRIMARY KEY, f_session_id text NOT NULL UNIQUE,
    f_head_event_id text NOT NULL DEFAULT '', f_head_sequence integer NOT NULL DEFAULT -1,
    f_version integer NOT NULL, f_created_at bigint NOT NULL, f_cwd text, f_parent_session text,
    f_seed_length integer, f_origin text, f_delegation_depth integer, f_agent_preset text,
    f_incarnation text NOT NULL, f_revision integer NOT NULL, f_archived_at bigint,
    f_pinned_seq integer, f_last_event_at bigint, f_title text, f_title_seq integer)`,
  `CREATE TABLE t_events (
    f_id SERIAL PRIMARY KEY, f_event_id text NOT NULL UNIQUE, f_parent_id text NOT NULL DEFAULT '',
    f_type text NOT NULL DEFAULT '', f_kind text NOT NULL DEFAULT '', f_role text NOT NULL DEFAULT '',
    f_name text NOT NULL DEFAULT '', f_action_id text NOT NULL DEFAULT '',
    f_encoding text NOT NULL DEFAULT '', f_data text NOT NULL, f_created_at bigint NOT NULL DEFAULT 0)`,
  `CREATE TABLE t_session_events (
    f_id SERIAL PRIMARY KEY, f_session_id text NOT NULL,
    f_event_id text NOT NULL,
    f_sequence integer NOT NULL, f_surface_op text,
    CONSTRAINT uq_session_events_session_sequence UNIQUE (f_session_id, f_sequence))`,
  "CREATE TABLE t_storage_units (f_name text PRIMARY KEY, f_version integer NOT NULL)",
  `CREATE TABLE t_storage_records (
    f_domain text NOT NULL, f_table text NOT NULL, f_key text NOT NULL, f_value text NOT NULL,
    CONSTRAINT uq_storage_records_domain_table_key UNIQUE (f_domain, f_table, f_key))`,
  `CREATE TABLE t_session_projcache_row (
    f_id SERIAL PRIMARY KEY, f_session_id text NOT NULL,
    f_key text NOT NULL, f_ver integer NOT NULL, f_seq integer NOT NULL, f_val text NOT NULL,
    CONSTRAINT uq_session_projcache_row_session_key UNIQUE (f_session_id, f_key))`,
  `CREATE TABLE t_event_usage (
    f_event_id text PRIMARY KEY,
    f_created_at bigint NOT NULL, f_day text NOT NULL, f_provider text, f_model text,
    f_referenced integer NOT NULL DEFAULT 0, f_subagent integer NOT NULL DEFAULT 0,
    f_input_tokens integer NOT NULL DEFAULT 0, f_output_tokens integer NOT NULL DEFAULT 0,
    f_cache_read_tokens integer NOT NULL DEFAULT 0, f_reasoning_tokens integer NOT NULL DEFAULT 0,
    f_total_tokens integer NOT NULL DEFAULT 0)`,
  `CREATE TABLE t_session_usage (
    f_session_id text NOT NULL,
    f_day text NOT NULL, f_provider text NOT NULL DEFAULT '', f_model text NOT NULL DEFAULT '',
    f_input_tokens integer NOT NULL DEFAULT 0, f_output_tokens integer NOT NULL DEFAULT 0,
    f_cache_read_tokens integer NOT NULL DEFAULT 0, f_reasoning_tokens integer NOT NULL DEFAULT 0,
    f_total_tokens integer NOT NULL DEFAULT 0,
    CONSTRAINT uq_session_usage_key UNIQUE (f_session_id, f_day, f_provider, f_model))`,
  `CREATE TABLE t_session_counts (
    f_session_id text NOT NULL,
    f_day text NOT NULL, f_turns integer NOT NULL DEFAULT 0, f_steps integer NOT NULL DEFAULT 0,
    f_user_inputs integer NOT NULL DEFAULT 0, f_tool_calls integer NOT NULL DEFAULT 0,
    CONSTRAINT uq_session_counts_key UNIQUE (f_session_id, f_day))`,
  "INSERT INTO t_persistence_state VALUES (1, 'legacy-store')",
  `INSERT INTO t_sessions (f_session_id, f_head_event_id, f_head_sequence, f_version, f_created_at, f_incarnation, f_revision)
    VALUES ('s1', 'e1', 0, 3, 1, 'seed', 1)`,
  `INSERT INTO t_events (f_event_id, f_type, f_encoding, f_data, f_created_at)
    VALUES ('e1', 'session/title', 'json', '{"type":"session/title","seq":0,"time":1,"data":{"title":"旧标题","messageSeqs":[],"source":"auto"}}', 1)`,
  "INSERT INTO t_session_events (f_session_id, f_event_id, f_sequence) VALUES ('s1', 'e1', 0)",
  "INSERT INTO t_storage_units VALUES ('schedule', 1)",
  `INSERT INTO t_storage_records VALUES ('schedule', 'tasks', 't1', '{"status":"active"}')`,
  `INSERT INTO t_session_projcache_row (f_session_id, f_key, f_ver, f_seq, f_val)
    VALUES ('s1', 'turnOutline', 1, 0, '[1,2]')`,
];
