@echo off
title MENU FACILE - SCM Cyflex F900 (Windows XP / 7 / 10 / 11)
cd /d "%~dp0"

:MENU
cls
echo ===============================================================
echo   MENU FACILE - SCM CYFLEX F900 (SOLO COMANDI SICURI)
echo ===============================================================
echo.
echo   [1] Compila file .XXL in .PGM (con controllo 64 KB e punti)
echo   [2] Copia il TEST SCALA PUNTE in Xilog Plus\Job
echo   [3] Salva la tabella punte ATTUALE (def.tlg + cfg) da inviare
echo   [4] Controllo veloce PC macchina (COM1, Xilog3.ini, date)
echo   [5] Apri la guida umana ai tasti MDI F6 (cambio punte, errori)
echo   [6] Apri la cartella Job di Xilog Plus
echo   [0] Esci
echo.
echo   NOTA: i movimenti fisici (cambio punte JSR 2000, pinza, ecc.)
echo   vanno sempre fatti dentro Xilog Plus -^> MDI F6 in sicurezza.
echo ===============================================================
set "SCELTA="
set /p "SCELTA=Digita un numero e premi INVIO: "

if "%SCELTA%"=="1" call "%~dp001_COMPILA_XXL_IN_PGM.bat" & goto MENU
if "%SCELTA%"=="2" call "%~dp002_COPIA_TEST_PUNTE_IN_XILOG.bat" & goto MENU
if "%SCELTA%"=="3" call "%~dp003_SALVA_TABELLA_PUNTE_ATTUALE.bat" & goto MENU
if "%SCELTA%"=="4" call "%~dp004_DIAGNOSTICA_PC_MACCHINA.bat" & goto MENU
if "%SCELTA%"=="5" call "%~dp005_APRI_GUIDA_UMANA_MDI_F6.bat" & goto MENU
if "%SCELTA%"=="6" start "" explorer "C:\Scm Group\Xilog Plus\Job" & goto MENU
if "%SCELTA%"=="0" exit /b 0
goto MENU
