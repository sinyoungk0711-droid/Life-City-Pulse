param([string]$RawDirectory = 'raw')
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$raw = (New-Item -ItemType Directory -Force $RawDirectory).FullName
$rows = @(
    @{year=2017;seq=1095}, @{year=2018;seq=1212}, @{year=2019;seq=1447}, @{year=2020;seq=1453}, @{year=2021;seq=1563}, @{year=2022;seq=1683}, @{year=2023;seq=1818}, @{year=2024;seq=1950}, @{year=2025;seq=2078}, @{year=2026;seq=2208}
)
$manifest = $rows | ForEach-Object -ThrottleLimit 5 -Parallel {
    $year = $_.year
    $root = 'https://www.mcst.go.kr'
    $source = "$root/site/s_policy/dept/deptView.jsp?pDataCD=0417000000&pSeq=$($_.seq)&pType=02"
    $response = Invoke-WebRequest -Uri $source -TimeoutSec 25
    $match = [regex]::Match($response.Content, "file_download\('([^']+\.xlsx)',\s*'([^']+\.xlsx)',\s*'([^']+)'")
    if (!$match.Success) { throw "No XLSX on source page for $year" }
    $link = "$root/servlets/eduport/front/upload/UplDownloadFile?pFileName=$($match.Groups[1].Value)&pRealName=$($match.Groups[2].Value)&pPath=$($match.Groups[3].Value)&pFlag="
    $name = "facilities_$year.xlsx"
    $path = Join-Path $using:raw $name
    Invoke-WebRequest -Uri $link -Headers @{Referer=$source} -OutFile $path -TimeoutSec 35
    $file = Get-Item -LiteralPath $path
    [pscustomobject]@{ year=$year; filename=$name; source_url=$source; download_url=$link; bytes=$file.Length; sha256=(Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant(); downloaded_utc=(Get-Date).ToUniversalTime().ToString('o') }
}
@($manifest | Sort-Object year) | ConvertTo-Json -Depth 4 | Set-Content -Encoding utf8NoBOM -LiteralPath (Join-Path $raw 'facilities_manifest.json')
$manifest | Sort-Object year | Select-Object year,filename,bytes
$years = 2016..2025
$pop = $years | ForEach-Object -ThrottleLimit 5 -Parallel {
    $year = $_
    $root = 'https://jumin.mois.go.kr'
    $page = "$root/statMonth.do"
    $params = @{sltOrgType='1';sltOrgLvl1='A';sltOrgLvl2='';sltUndefType='';searchYearStart=[string]$year;searchMonthStart='12';searchYearEnd=[string]$year;searchMonthEnd='12';sltOrderType='1';sltOrderValue='ASC';category='month';searchYearMonth='month'}
    $q = ($params.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" }) -join '&'
    $name = "population_$year.csv"
    $path = Join-Path $using:raw $name
    $link = "$root/downloadCsv.do?searchYearMonth=month&xlsStats=1"
    Invoke-WebRequest -Method Get -Uri "$link&$q" -Headers @{Referer=$page} -OutFile $path -TimeoutSec 28
    $file = Get-Item -LiteralPath $path
    [pscustomobject]@{ year=$year; filename=$name; source_url=$page; download_url="$link&$q"; bytes=$file.Length; sha256=(Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant(); downloaded_utc=(Get-Date).ToUniversalTime().ToString('o') }
}
@($pop | Sort-Object year) | ConvertTo-Json -Depth 4 | Set-Content -Encoding utf8NoBOM -LiteralPath (Join-Path $raw 'population_manifest.json')
$pop | Sort-Object year | Select-Object year,filename,bytes
