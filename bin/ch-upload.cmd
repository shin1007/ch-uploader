@echo off
rem Launcher so the extension-side repo can invoke ch-uploader from any directory.
rem This script locates the ch-uploader root from its own path and cd's there,
rem so the caller's current directory does not matter.
rem NOTE: keep this file ASCII only -- cmd.exe reads .cmd as the system ANSI
rem codepage (CP932 on Japanese Windows) and UTF-8 multibyte comments break parsing.
rem The first argument is resolved to an absolute path against the caller's cwd
rem before cd'ing, because src/cli.ts resolves relative paths from the cwd.
setlocal
set "REPO=%~dp0.."
if "%~1"=="" (
  echo usage: ch-upload.cmd ^<config.yaml or its directory^> [--only=privacy,storeListing,package]
  exit /b 1
)
set "TARGET=%~f1"
shift
set "REST="
:collect
if "%~1"=="" goto run
set "REST=%REST% %1"
shift
goto collect
:run
pushd "%REPO%"
call npm run --silent upload -- "%TARGET%"%REST%
set "CODE=%ERRORLEVEL%"
popd
exit /b %CODE%
