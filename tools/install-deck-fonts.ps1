# Устанавливает фирменные шрифты презентации (Unbounded, Golos Text,
# JetBrains Mono) в профиль текущего пользователя, чтобы PowerPoint
# показывал слайды как задумано. Запуск:
#   powershell -ExecutionPolicy Bypass -File tools\install-deck-fonts.ps1
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$src = Join-Path $root "assets\fonts\ttf"
$dst = Join-Path $env:LOCALAPPDATA "Microsoft\Windows\Fonts"
$reg = "HKCU:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts"

if (-not (Test-Path $src)) { throw "Не найдена папка со шрифтами: $src" }
New-Item -ItemType Directory -Force -Path $dst | Out-Null

$map = [ordered]@{
    "Unbounded (TrueType)"      = "Unbounded-Regular.ttf"
    "Unbounded Bold (TrueType)" = "Unbounded-Bold.ttf"
    "Golos Text (TrueType)"     = "GolosText-Regular.ttf"
    "Golos Text Bold (TrueType)" = "GolosText-Bold.ttf"
    "JetBrains Mono (TrueType)" = "JetBrainsMono-Regular.ttf"
    "JetBrains Mono Bold (TrueType)" = "JetBrainsMono-Bold.ttf"
}
foreach ($name in $map.Keys) {
    $file = $map[$name]
    Copy-Item (Join-Path $src $file) (Join-Path $dst $file) -Force
    New-ItemProperty -Path $reg -Name $name -Value $file -PropertyType String -Force | Out-Null
}
Write-Output "Шрифты установлены для текущего пользователя: $dst"
Write-Output "Перезапустите PowerPoint, если он уже открыт."
