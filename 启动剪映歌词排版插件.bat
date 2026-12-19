@echo off
chcp 65001 >nul
if exist "%~dp0YinsangcLyricsStudio.exe" (
  start "" "%~dp0YinsangcLyricsStudio.exe"
  exit /b 0
)
title Yinsangc Lyrics Studio - 剪映 12.0.0 动态歌词排版插件
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
pause
