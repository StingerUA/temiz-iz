@echo off
setlocal
cd /d "%~dp0"
echo Temiz Iz: PC compatibility test
echo This downloads the required Python packages and a 30 MB test model.
echo No personal photos are used or uploaded.
echo.
set "PYTHON_MANAGER_AUTOMATIC_INSTALL=0"
set "PYLAUNCHER_ALLOW_INSTALL="
set "TEMIZ_PY_VERSION="
for %%V in (3.14 3.13 3.12 3.11) do (
  if not defined TEMIZ_PY_VERSION (
    py -%%V -c "import struct,sys; sys.exit(0 if struct.calcsize('P') == 8 else 1)" >nul 2>&1
    if not errorlevel 1 set "TEMIZ_PY_VERSION=%%V"
  )
)
if not defined TEMIZ_PY_VERSION goto python_error
echo Using 64-bit Python %TEMIZ_PY_VERSION%.
if not exist ".venv\Scripts\python.exe" (
  py -%TEMIZ_PY_VERSION% -m venv .venv
  if errorlevel 1 goto failed
)
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r requirements.txt
if errorlevel 1 goto failed
".venv\Scripts\python.exe" probe.py
if errorlevel 1 goto failed
echo.
echo Test finished. You can share the report above.
pause
exit /b 0
:python_error
echo Python 3.11-3.14 64-bit was not found. Install Python 3.14, then try again.
goto finish_error
:failed
echo.
echo Test could not finish. Please share the error shown above.
:finish_error
pause
exit /b 1
