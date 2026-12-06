@echo off
rem Pubblica SOLO i file dell'app: index.html, auth/ e site/.
rem Tutto il resto del repository (lambda/, docs/, .bat, handoff, .git ...) non va online.
rem --delete toglie dal bucket i file che non esistono piu' in locale.
cd /d "%~dp0"
set BUCKET=s3://spotify.andrenacci.com
set PROFILE=paolo-operator

aws s3 cp index.html %BUCKET%/index.html --profile %PROFILE% || exit /b 1
aws s3 sync auth %BUCKET%/auth --delete --profile %PROFILE% || exit /b 1
aws s3 sync site %BUCKET%/site --delete --profile %PROFILE% --exclude "*.less" --exclude "idee.txt" --exclude "awstest.html" || exit /b 1
