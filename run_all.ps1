# Run scrapers for all cities in parallel (6 at a time)
$cities = @(
  'goa','jaipur','jodhpur','kota','udaipur',
  'lucknow','agra','ghaziabad','kanpur','noida',
  'gurgaon','faridabad',
  'kolkata','asansol',
  'bangalore','hubli-dharwad','mangalore','mysore',
  'hyderabad','warangal',
  'mumbai','nagpur','nashik','pune','thane',
  'bhopal','gwalior','indore','jabalpur'
)

$maxParallel = 6
$jobs = @()

foreach ($city in $cities) {
  # Wait if we have max parallel jobs running
  while (($jobs | Where-Object { $_.State -eq 'Running' }).Count -ge $maxParallel) {
    Start-Sleep -Seconds 5
    $jobs = $jobs | Where-Object { $_.State -eq 'Running' -or $_.State -eq 'Completed' }
  }
  
  Write-Host "Starting: $city" -ForegroundColor Green
  $job = Start-Job -ScriptBlock {
    param($c, $dir)
    Set-Location $dir
    node scraper_fast.js $c 2>&1
  } -ArgumentList $city, $PWD.Path
  $jobs += $job
}

# Wait for all to finish
Write-Host "`nWaiting for all cities to complete..." -ForegroundColor Yellow
$jobs | Wait-Job | Out-Null

# Show results
Write-Host "`n=== RESULTS ===" -ForegroundColor Cyan
foreach ($job in $jobs) {
  $output = Receive-Job $job -Keep
  $lastLine = ($output | Select-String "products" | Select-Object -Last 1)
  Write-Host $lastLine
  Remove-Job $job
}

Write-Host "`nAll done! Check livcheers_*_full.json files." -ForegroundColor Green
