@echo off
start "MyMentor Backend (Django)" cmd /k "cd /d %~dp0backend && venv\Scripts\python.exe manage.py runserver"
start "MyMentor Frontend (React)" cmd /k "cd /d %~dp0frontend && npm run dev"
timeout /t 4 /nobreak >nul
start http://localhost:5173