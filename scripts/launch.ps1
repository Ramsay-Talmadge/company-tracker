# Starts the Company Tracker (if it isn't already running) and opens it in the browser.
# Used by the "Company Tracker" desktop shortcut. To stop the app, close the minimized
# command window ("cmd.exe") it opens on the taskbar.

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$url = 'http://localhost:5183'
$ports = 5183, 8797

function Test-Running {
	foreach ($p in $ports) {
		if (-not (Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue)) { return $false }
	}
	return $true
}

if (-not (Test-Running)) {
	# The window shows on the taskbar as "cmd.exe" (npm resets any title we set).
	Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', 'npm run dev' `
		-WorkingDirectory $repo -WindowStyle Minimized

	$deadline = (Get-Date).AddSeconds(45)
	while (-not (Test-Running) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }

	if (-not (Test-Running)) {
		Add-Type -AssemblyName PresentationFramework
		[System.Windows.MessageBox]::Show(
			"The Company Tracker didn't start within 45 seconds.`n`nOpen the minimized 'cmd.exe' window on the taskbar to see what went wrong.",
			'Company Tracker') | Out-Null
		exit 1
	}
}

Start-Process $url
