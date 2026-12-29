@echo off
set "BIN=C:\Scm Group\Xilog Plus\Bin"
set "WINXISO=%BIN%\WinXiso.exe"
if not exist "%WINXISO%" (
    echo ERRORE: WinXiso.exe non trovato in %WINXISO%
    pause
    exit /b 1
)
for /r "%~dp0" %%f in (*.xxl) do (
    echo Compilo %%~nxf ...
    pushd "%BIN%"
    "%WINXISO%" "%%~ff" -s
    popd
)
echo Fatto!
pause
