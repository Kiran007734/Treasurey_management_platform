param([string]$ReadyEvent)
$ErrorActionPreference = "Stop"
if ([Console]::IsOutputRedirected -or [Console]::IsInputRedirected) {
    throw "Open the login viewer in a local interactive Windows terminal."
}
$file = Join-Path $env:LOCALAPPDATA "FlowTreasuryLocal/test-logins.clixml"
$records = @(Import-Clixml -LiteralPath $file)
$roles = @("platform-admin","club-admin","treasurer","president","secretary","faculty-coordinator","member")
if ($records.Count -ne $roles.Count) { throw "Expected seven FLOW test identities." }
$deployment = $null
$byRole = @{}
foreach ($record in $records) {
    if ($record -isnot [Management.Automation.PSCredential] -or
        $record.UserName -cnotmatch '^([a-z-]+)\.([a-f0-9]{32})@flow\.localhost\.invalid$') {
        throw "Unexpected identity in the FLOW test credential file."
    }
    $role = $Matches[1]
    if (!$deployment) { $deployment = $Matches[2] }
    if ($deployment -cne $Matches[2] -or $role -cnotin $roles -or $byRole.ContainsKey($role)) {
        throw "Inconsistent local fixture assignments."
    }
    $byRole[$role] = $record
}
[Console]::Title = "FLOW local test logins"
[Console]::WriteLine("FLOW local test logins | press a key to reveal passwords in this window.")
if ($ReadyEvent) {
    $signal = [Threading.EventWaitHandle]::OpenExisting($ReadyEvent)
    try { [void]$signal.Set() } finally { $signal.Dispose() }
}
[void][Console]::ReadKey($true)
foreach ($role in $roles) {
    [Console]::WriteLine()
    [Console]::WriteLine($byRole[$role].UserName)
    [Console]::WriteLine("Password  " + $byRole[$role].GetNetworkCredential().Password)
}
[Console]::WriteLine()
[Console]::WriteLine("Press a key to clear the window and exit.")
[void][Console]::ReadKey($true)
[Console]::Clear()
