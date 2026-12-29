@echo off
title Diagnostica veloce PC Cyflex F900
set "REP=%~dp0REPORT_DIAGNOSTICA_PC.txt"

echo ===============================================================
echo   DIAGNOSTICA SOLO LETTURA - PC MACCHINA CYFLEX F900
echo ===============================================================
echo.

> "%REP%" echo REPORT DIAGNOSTICA PC CYFLEX F900
>> "%REP%" echo Data sistema: %DATE% %TIME%
>> "%REP%" echo Computer: %COMPUTERNAME%
>> "%REP%" echo.

echo [1/4] Controllo porta seriale COM1...
>> "%REP%" echo --- PORTA SERIALE COM1 ---
reg query "HKLM\HARDWARE\DEVICEMAP\SERIALCOMM" /s 2>nul | findstr /i "COM" >> "%REP%"
reg query "HKLM\HARDWARE\DEVICEMAP\SERIALCOMM" /s 2>nul | findstr /i "COM1" >nul
if errorlevel 1 (
    echo   [AVVISO] COM1 non rilevata nel registro!
    >> "%REP%" echo [AVVISO] COM1 non rilevata!
) else (
    echo   [OK] COM1 rilevata.
)

echo [2/4] Controllo riga LINE= in Xilog3.ini...
>> "%REP%" echo.
>> "%REP%" echo --- XILOG3.INI (LINE=) ---
if exist "C:\Scm Group\Xilog Plus\Bin\Xilog3.ini" (
    findstr /i /b /c:"LINE=" "C:\Scm Group\Xilog Plus\Bin\Xilog3.ini"
    findstr /i /b /c:"LINE=" "C:\Scm Group\Xilog Plus\Bin\Xilog3.ini" >> "%REP%"
) else (
    echo   [MANCA] C:\Scm Group\Xilog Plus\Bin\Xilog3.ini
    >> "%REP%" echo [MANCA] Xilog3.ini
)

echo [3/4] Controllo WinXiso.exe e date tabelle utensili...
>> "%REP%" echo.
>> "%REP%" echo --- DATE FILE CHIAVE ---
for %%P in (
    "C:\Scm Group\Xilog Plus\Bin\WinXiso.exe"
    "C:\Scm Group\Xilog Plus\Job\def.tlg"
    "C:\Scm Group\Xilog Plus\Cfg\Tools.cfg"
    "C:\Scm Group\Xilog Plus\Cfg\SPINDLES.CFG"
) do (
    if exist %%P (
        dir %%P | findstr /v "Volume Directory bytes free" | findstr /i "exe tlg cfg"
        dir %%P | findstr /v "Volume Directory bytes free" | findstr /i "exe tlg cfg" >> "%REP%"
    ) else (
        echo   [MANCA] %%P
        >> "%REP%" echo [MANCA] %%P
    )
)

echo [4/4] Controllo cartella Kvara...
>> "%REP%" echo.
>> "%REP%" echo --- KVARA ---
if exist "C:\Kvara.ini" (
    echo   [OK] C:\Kvara.ini trovato
    >> "%REP%" echo [OK] C:\Kvara.ini trovato
) else (
    echo   [INFO] C:\Kvara.ini non presente su questo PC
    >> "%REP%" echo [INFO] C:\Kvara.ini non presente
)

echo.
echo [OK] Report salvato in:
echo   %REP%
echo.
pause
