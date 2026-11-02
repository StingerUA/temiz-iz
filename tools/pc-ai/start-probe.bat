@echo off
setlocal
cd /d "%~dp0"
echo Temiz Iz: PC compatibility test
echo This downloads the required Python packages and a 30 MB test model.
echo No personal photos are used or uploaded.
echo.
py -3.11 -c "import struct,sys; sys.exit(0 if struct.calcsize('P') == 8 else 1)"
if errorlevel 1 goto python_error
if not exist ".venv\Scripts\python.exe" (
  py -3.11 -m venv .venv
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
echo Python 3.11 64-bit was not found. Install it, then run this test again.
goto finish_error
:failed
echo.
echo Test could not finish. Please share the error shown above.
:finish_error
pause
exit /b 1
