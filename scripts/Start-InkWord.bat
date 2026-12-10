@echo off
rem Opens Ink Word in its own window (no tabs or address bar). Keep this file next to InkWord.html.
setlocal
set "APP=%~dp0InkWord.html"
set "URL=file:///%APP:\=/%"
for %%B in (
  "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
  "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
  "%ProgramFiles%\Google\Chrome\Application\chrome.exe"
  "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
  "%LocalAppData%\Google\Chrome\Application\chrome.exe"
) do if exist %%B (
  start "" %%B --app="%URL%" --window-size=1280,800
  exit /b 0
)
echo Ink Word needs Microsoft Edge or Google Chrome, and neither was found.
echo You can still open InkWord.html in any browser.
pause
