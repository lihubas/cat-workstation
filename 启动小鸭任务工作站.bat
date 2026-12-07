@echo off
rem ================================================================
rem  小鸭任务工作站 - 开发版启动器
rem  直接跑源码，改完代码重启这个窗口即可看到效果
rem  交付给同事请用「交付包」里的安装包，不是这个
rem ================================================================
set "ELECTRON_RUN_AS_NODE="
set "NODE_OPTIONS="

set "HERE=%~dp0"
rem 自动定位项目根目录：本文件无论放在根目录还是 _dev 子目录都能用
if exist "%HERE%node_modules\electron\dist\electron.exe" goto :found
if exist "%HERE%..\node_modules\electron\dist\electron.exe" (
  set "APPDIR=%HERE%..\"
  goto :launch
)

echo.
echo   [启动失败] 找不到 Electron 运行时
echo.
echo   这个程序需要先装一次依赖。请在项目根目录打开命令行，执行：
echo       npm install
echo.
echo   当前查找位置：
echo       %HERE%node_modules\electron\dist\electron.exe
echo       %HERE%..\node_modules\electron\dist\electron.exe
echo.
pause
exit /b 1

:found
set "APPDIR=%HERE%"

:launch
start "cat-workstation" "%APPDIR%node_modules\electron\dist\electron.exe" "%APPDIR%."
exit
