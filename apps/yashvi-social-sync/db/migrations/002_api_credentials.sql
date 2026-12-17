-- Store optional UI-configured OAuth app credentials encrypted at rest
CREATE TABLE IF NOT EXISTS api_credentials (
  provider TEXT PRIMARY KEY CHECK (provider IN ('instagram', 'youtube')),
  client_id TEXT NOT NULL,
  encrypted_client_secret TEXT NOT NULL,
  redirect_uri TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_api_credentials_updated_at ON api_credentials;
CREATE TRIGGER trg_api_credentials_updated_at
  BEFORE UPDATE ON api_credentials
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
