@echo off
cd /d "%~dp0.."
start "" /min "C:\Program Files\nodejs\node.exe" server\index.mjs
start "" /min "C:\Program Files\nodejs\node.exe" server\site.mjs
