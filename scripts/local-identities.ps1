param([ValidateSet("platform-admin","club-admin","treasurer","president","secretary","faculty-coordinator","member")][string]$Role, [switch]$Verify)
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)
$directory = Join-Path $env:LOCALAPPDATA "FlowTreasuryLocal"
New-Item -ItemType Directory -Force $directory | Out-Null
$file = Join-Path $directory "test-logins.clixml"
if (!(Test-Path $file)) {
    $suffix = [guid]::NewGuid().ToString("N")
    $generator = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $items = foreach ($label in @("platform-admin","club-admin","treasurer","president","secretary","faculty-coordinator","member")) {
            $bytes = New-Object byte[] 32
            $generator.GetBytes($bytes)
            $password = ConvertTo-SecureString ([Convert]::ToBase64String($bytes)) -AsPlainText -Force
            New-Object Management.Automation.PSCredential ("$label.$suffix@flow.localhost.invalid", $password)
        }
        $items | Export-Clixml -LiteralPath $file -NoClobber
    } finally { $generator.Dispose() }
}
$items = @(Import-Clixml -LiteralPath $file)
if ($Role) { $items = @($items | Where-Object { $_.UserName.StartsWith("$Role.") }) }
$entries = @($items | ForEach-Object { @{email=$_.UserName; password=$_.GetNetworkCredential().Password} })
ConvertTo-Json -InputObject $entries -Compress | node scripts/local-identities.mjs $(if ($Verify) { "verify" } elseif ($Role) { "login" } else { "provision" })
if ($LASTEXITCODE) { throw "FLOW local identity operation failed." }
