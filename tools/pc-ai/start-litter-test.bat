@echo off
setlocal
cd /d "%~dp0"
echo Temiz Iz: local litter recognition test
echo Select a JPEG, PNG or WebP photo in the window that opens.
echo Your photo stays on this computer and is not uploaded.
echo The first run installs Python packages and downloads a 7 MB litter model.
echo.
set "PYTHON_MANAGER_AUTOMATIC_INSTALL=0"
set "PYLAUNCHER_ALLOW_INSTALL="
set "TEMIZ_PY_EXE="
set "TEMIZ_PY_ARGS="
for %%V in (3.14 3.13 3.12 3.11) do (
  if not defined TEMIZ_PY_EXE (
    py -%%V -c "import struct,sys; sys.exit(0 if struct.calcsize('P') == 8 else 1)" >nul 2>&1
    if not errorlevel 1 (
      set "TEMIZ_PY_EXE=py"
      set "TEMIZ_PY_ARGS=-%%V"
    )
  )
)
if not defined TEMIZ_PY_EXE call :check_command "python"
for %%V in (3.14 3.13 3.12 3.11) do call :check_command "python%%V"
for %%V in (314 313 312 311) do (
  call :check_file "%LOCALAPPDATA%\Programs\Python\Python%%V\python.exe"
  call :check_file "%LOCALAPPDATA%\Programs\Python\Python%%V-64\python.exe"
  call :check_file "%PROGRAMFILES%\Python%%V\python.exe"
  call :check_file "C:\Python%%V\python.exe"
)
if not defined TEMIZ_PY_EXE goto python_error
if not exist ".venv\Scripts\python.exe" (
  "%TEMIZ_PY_EXE%" %TEMIZ_PY_ARGS% -m venv .venv
  if errorlevel 1 goto failed
)
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r requirements-litter.txt
if errorlevel 1 goto failed
".venv\Scripts\python.exe" local_litter_demo.py
if errorlevel 1 goto failed
echo.
echo Test finished. The printed results contain no photo or file path.
pause
exit /b 0
:python_error
echo Could not locate 64-bit Python 3.11-3.14.
goto failed
:failed
echo.
echo Test could not finish. Share the error above without private files.
pause
exit /b 1
:check_file
if defined TEMIZ_PY_EXE exit /b 0
if not exist "%~1" exit /b 0
call :check_command "%~1"
exit /b 0
:check_command
if defined TEMIZ_PY_EXE exit /b 0
"%~1" -c "import struct,sys; sys.exit(0 if (3,11) <= sys.version_info[:2] <= (3,14) and struct.calcsize('P') == 8 else 1)" >nul 2>&1
if not errorlevel 1 set "TEMIZ_PY_EXE=%~1"
exit /b 0

