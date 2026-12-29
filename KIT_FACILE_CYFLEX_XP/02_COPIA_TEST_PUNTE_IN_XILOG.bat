@echo off
title Copia TEST SCALA PUNTE in Xilog Plus\Job
set "JOBDIR=C:\Scm Group\Xilog Plus\Job\TEST_PUNTE_CYFLEX"
set "SRC=%~dp0TEST_PUNTE_CYFLEX"

echo ===============================================================
echo   COPIA TEST SCALA PUNTE IN XILOG PLUS
echo ===============================================================
echo.

if not exist "%SRC%" (
    if exist "%~dp0..\TEST_PUNTE_CYFLEX" set "SRC=%~dp0..\TEST_PUNTE_CYFLEX"
)

if not exist "%SRC%" (
    echo [ERRORE] Cartella TEST_PUNTE_CYFLEX non trovata vicino a questo file.
    echo Metti TEST_PUNTE_CYFLEX dentro la stessa cartella di questo .bat.
    pause
    exit /b 1
)

if not exist "C:\Scm Group\Xilog Plus\Job" (
    echo [ERRORE] Cartella C:\Scm Group\Xilog Plus\Job non trovata su questo PC.
    pause
    exit /b 1
)

if not exist "%JOBDIR%" mkdir "%JOBDIR%"
xcopy "%SRC%\*" "%JOBDIR%\" /E /Y /I >nul
echo [OK] Test punte copiato in:
echo   %JOBDIR%
echo.
echo Ora apri Xilog Plus -^> Automatico F2 e scegli:
echo   TEST_PUNTE_CYFLEX\01_SCALA_COMPLETA_14_a_4_5.pgm
echo.
echo Pannello scarto: 600 x 400 x 18 mm (min 12 mm), fori ciechi Z=8 mm.
echo   1 foro = D14 P | 2 = D10 L | 3 = D8 P | 4 = D6 P | 5 = D4.5 P
echo.
pause
