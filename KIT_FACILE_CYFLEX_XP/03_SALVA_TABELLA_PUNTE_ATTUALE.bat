@echo off
title Salva tabella punte ATTUALE della macchina
set "DST=%~dp0TABELLA_PUNTE_ATTUALE"

echo ===============================================================
echo   SALVATAGGIO COPIA TABELLA PUNTE ATTUALE (SOLO LETTURA)
echo ===============================================================
echo.

if not exist "%DST%" mkdir "%DST%"
if not exist "%DST%\Cfg" mkdir "%DST%\Cfg"
if not exist "%DST%\Plc" mkdir "%DST%\Plc"

if exist "C:\Scm Group\Xilog Plus\Job\def.tlg" (
    copy /Y "C:\Scm Group\Xilog Plus\Job\def.tlg" "%DST%\def.tlg" >nul
    echo [OK] Copiato def.tlg
) else echo [MANCA] def.tlg non trovato

for %%F in (Tools.cfg SPINDLES.CFG AXIS.CFG RS232.CFG) do (
    if exist "C:\Scm Group\Xilog Plus\Cfg\%%F" (
        copy /Y "C:\Scm Group\Xilog Plus\Cfg\%%F" "%DST%\Cfg\%%F" >nul
        echo [OK] Copiato Cfg\%%F
    )
)

for %%F in (cyflex.cfg pinze.cfg teste.cfg) do (
    if exist "C:\Scm Group\Xilog Plus\Cfg\Plc\%%F" (
        copy /Y "C:\Scm Group\Xilog Plus\Cfg\Plc\%%F" "%DST%\Plc\%%F" >nul
        echo [OK] Copiato Cfg\Plc\%%F
    )
)

if exist "C:\Scm Group\Xilog Plus\Bin\Xilog3.ini" (
    copy /Y "C:\Scm Group\Xilog Plus\Bin\Xilog3.ini" "%DST%\Xilog3.ini" >nul
    echo [OK] Copiato Bin\Xilog3.ini
)

echo.
echo Salvato tutto in:
echo   %DST%
echo Non modifica nulla sulla macchina! Invia questa cartella per aggiornare
echo CyflexStipple Studio alle punte reali attuali.
echo.
pause
