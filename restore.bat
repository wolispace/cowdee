@echo off
:: find the last folder in _backups and restore it to c:\temp\cowdee\_db


for /f "delims=" %%F in ('dir /b /ad /o:n "_backups" 2^>nul') do set LAST=%%F
if not defined LAST (echo No backup folders found & exit /b 1)
echo Restoring from _backups\%LAST%
del /q C:\Temp\cowdee\public\_db\*
xcopy "_backups\%LAST%\*" C:\Temp\cowdee\public\_db\ /Y
