$ErrorActionPreference = "Stop"
Write-Host "Starting Indian Market AI Trading Agent (Paper Mode - INR 1,000)..." -ForegroundColor Cyan
Write-Host "Dashboard URL: http://127.0.0.1:8000" -ForegroundColor Green
& ".\.venv\Scripts\python.exe" -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
