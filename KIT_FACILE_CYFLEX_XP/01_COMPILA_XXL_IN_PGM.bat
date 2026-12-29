@echo off
title Compilatore XXL -^> PGM (SCM Cyflex F900)
set "BIN=C:\Scm Group\Xilog Plus\Bin"
set "WINXISO=%BIN%\WinXiso.exe"

echo ===============================================================
echo   COMPILATORE SICURO .XXL -^> .PGM (WinXiso.exe)
echo ===============================================================
echo.

if not exist "%WINXISO%" (
    echo [ERRORE] WinXiso.exe non trovato in:
    echo   %WINXISO%
    echo Copia questa cartella sul PC dove e' installato Xilog Plus.
    pause
    exit /b 1
)

if not "%~1"=="" goto SINGLE

set "COUNT=0"
for %%f in ("%~dp0*.xxl") do (
    set /a COUNT+=1
    call :COMPILE "%%~ff" "%%~nxf" "%%~nf" "%%~dpf"
)

if "%COUNT%"=="0" (
    echo Nessun file .xxl trovato in questa cartella:
    echo   %~dp0
    echo Suggerimento: trascina un file .xxl sopra questo .bat
    echo oppure metti i file .xxl in questa stessa cartella.
)
echo.
pause
exit /b 0

:SINGLE
call :COMPILE "%~f1" "%~nx1" "%~n1" "%~dp1"
echo.
pause
exit /b 0

:COMPILE
set "FULL=%~1"
set "NAME=%~2"
set "STEM=%~3"
set "DIRP=%~4"

echo --- File: %NAME% ---
echo %STEM%| findstr /c:"." >nul
if not errorlevel 1 (
    echo   [ATTENZIONE] Il nome contiene un punto '.' extra!
    echo   WinXiso.exe tronca il file .pgm al primo punto.
    echo   Rinomina sostituendo '.' con '_' (es. D4_5 al posto di D4.5).
)

pushd "%BIN%"
"%WINXISO%" "%FULL%" -s
popd

if exist "%DIRP%%STEM%.pgm" (
    for %%S in ("%DIRP%%STEM%.pgm") do (
        echo   [OK] Creato: %%~nxS ^(%%~zS byte^)
        if %%~zS GTR 65536 (
            echo   [ERRORE] SUPERA 64 KB ^(%%~zS byte^)! Dividi il .xxl sotto 380 fori!
        ) else if %%~zS GTR 58000 (
            echo   [AVVISO] Molto vicino al limite 64 KB ^(%%~zS byte^).
        )
    )
) else (
    echo   [ERRORE] File .pgm non creato per %NAME%. Controlla il nome o il codice.
)
goto :eof
