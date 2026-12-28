@echo off
title CyflexStipple Studio - Quadri a Fori Artistici (SCM Cyflex F900)
cd /d "%~dp0"
echo =================================================================
echo  CyflexStipple Studio - SCM Cyflex F900 (def.tlg + WinXiso.exe)
echo  Avvio su http://127.0.0.1:8772 ...
echo =================================================================
start "" "http://127.0.0.1:8772"
python server.py 8772
pause
