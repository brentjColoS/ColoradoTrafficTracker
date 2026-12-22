# Append-only weather parts. Sync and audit both hold the parent destination lock.
function New-WeatherStatus {
    return [pscustomobject]@{ status = 'absent'; verifiedCount = 0; downloadedCount = 0; sha256 = $null }
}

function Read-WeatherIndex {
    param([string]$Path)
    $file = Get-Item -LiteralPath $Path -Force
    if ($file.Length -gt 8MB -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Invalid weather index file.'
    }
    # No line ending conversion or BOM detection: the receipt covers the exact SCP bytes.
    $text = [Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes($Path))
    if (-not $text.EndsWith("`n", [StringComparison]::Ordinal)) { throw 'Expected an LF-terminated weather index.' }
    $parts = [Collections.Generic.List[object]]::new()
    foreach ($line in $text.Substring(0, $text.Length - 1).Split([char]10)) {
        if ($line -cnotmatch '\A([0-9a-f]{64})  (weather-([0-9]{8})-([0-9]{8}T(?:[01][0-9]|2[0-3])[0-5][0-9][0-5][0-9]Z)\.json\.gz)\z') {
            throw 'Malformed weather index entry.'
        }
        $stamp = [DateTime]::MinValue
        if ([int]$Matches[3] -ne ($parts.Count + 1) -or
            -not [DateTime]::TryParseExact($Matches[4], 'yyyyMMddTHHmmssZ',
                [Globalization.CultureInfo]::InvariantCulture,
                ([Globalization.DateTimeStyles]::AssumeUniversal -bor [Globalization.DateTimeStyles]::AdjustToUniversal),
                [ref]$stamp)) { throw 'Invalid weather part sequence or UTC timestamp.' }
        $parts.Add([pscustomobject]@{ Name = $Matches[2]; Hash = $Matches[1] })
    }
    return [pscustomobject]@{
        Parts = $parts.ToArray()
        Text = $text
        Hash = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
        NeedsRecovery = $false
    }
}

function Test-WeatherChecksum {
    param([string]$Path, [string]$Hash)
    $expected = "$Hash  index.sha256`n"
    $file = Get-Item -LiteralPath $Path -Force
    if ($file.Length -ne $expected.Length -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        return $false
    }
    $actual = [Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes($Path))
    return $expected.Equals($actual, [StringComparison]::Ordinal)
}

function Read-LocalWeatherIndex {
    param([string]$Directory, [switch]$Recovering)
    if ((Get-Item -LiteralPath $Directory -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw 'Refusing a redirected weather directory.'
    }
    $path = Join-Path $Directory 'index.sha256'
    $index = Read-WeatherIndex $path
    if (-not (Test-WeatherChecksum "$path.sha256" $index.Hash)) {
        # A prior sync may have stopped between the index swap and the checksum swap.
        if (-not $Recovering -or -not [IO.File]::Exists("$path.pending") -or
            -not (Test-WeatherChecksum "$path.pending" $index.Hash)) {
            throw 'Local weather index SHA-256 mismatch.'
        }
        $index.NeedsRecovery = $true
    }
    return $index
}

function Test-WeatherPart {
    param([string]$Path, $Part)
    $file = Get-Item -LiteralPath $Path -Force
    if ($file.Name -cne $Part.Name -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() -cne $Part.Hash) {
        throw "Weather part name or SHA-256 mismatch: $($Part.Name)"
    }
}

function Test-WeatherInventory {
    param([string]$Directory, $Index)
    $known = @{}
    foreach ($part in $Index.Parts) { $known[$part.Name] = $true }
    foreach ($file in Get-ChildItem -LiteralPath $Directory -Force -Filter '*.json.gz') {
        if (-not $known.ContainsKey($file.Name)) { throw "Unindexed weather part: $($file.Name)" }
    }
}

function Assert-WeatherNotExpected {
    param([string]$Directory)
    $last = Join-Path (Split-Path -Parent $Directory) 'last-success.json'
    if ((Test-Path -LiteralPath $last) -and (Read-ArchiveJson $last).weather.status -in @('success','failed')) {
        throw 'Weather backup missing. Check the server export and rerun sync.'
    }
}

function Test-WeatherArchive {
    param([string]$Directory, $Status)
    if (-not (Test-Path -LiteralPath $Directory)) {
        Assert-WeatherNotExpected $Directory
        return
    }
    $index = Read-LocalWeatherIndex $Directory
    Test-WeatherInventory $Directory $index
    foreach ($part in $index.Parts) {
        Test-WeatherPart (Join-Path $Directory $part.Name) $part
        $Status.verifiedCount++
    }
    $Status.sha256 = $index.Hash
    $Status.status = 'success'
}

function Receive-WeatherFile {
    param([string]$Name, [string]$Target)
    $source = "${remote}:$($settings.RemoteBackupDirectory)/weather/$Name"
    $transfer = Invoke-BackupCommand -Executable $scp -Arguments (@($sshOptions) + @($source, $Target))
    if ($transfer.ExitCode -ne 0) { throw (Get-CommandFailureMessage "Downloading weather/$Name" $transfer) }
}

function Sync-WeatherArchive {
    param([string]$Directory, $Status, [bool]$Listed)
    $existing = Test-Path -LiteralPath $Directory
    if (-not $Listed) {
        if ($existing) { throw 'Server did not list the previously backed up weather index.' }
        Assert-WeatherNotExpected $Directory
        return
    }
    $indexPath = Join-Path $Directory 'index.sha256'
    if ($existing) { $prior = Read-LocalWeatherIndex $Directory -Recovering }
    $stage = "$Directory.$([Guid]::NewGuid().ToString('N')).partial"
    New-Item -ItemType Directory -Path $stage | Out-Null
    try {
        $candidate = Join-Path $stage 'index.sha256'
        Receive-WeatherFile 'index.sha256' $candidate
        $index = Read-WeatherIndex $candidate
        if ($existing) {
            if (-not $index.Text.StartsWith($prior.Text, [StringComparison]::Ordinal)) {
                throw 'Server weather index rolled back or changed previously verified entries.'
            }
            Test-WeatherInventory $Directory $index
        }
        $newParts = [Collections.Generic.List[string]]::new()
        foreach ($part in $index.Parts) {
            $path = Join-Path $Directory $part.Name
            if (-not (Test-Path -LiteralPath $path)) {
                $path = Join-Path $stage $part.Name
                Receive-WeatherFile $part.Name $path
                $newParts.Add($part.Name)
            }
            Test-WeatherPart $path $part
        }

        # Publish only after the entire chain verifies. A retry can reuse verified
        # parts left by a stopped sync, but will never overwrite a completed part.
        [IO.File]::WriteAllBytes("$candidate.sha256", [Text.Encoding]::ASCII.GetBytes("$($index.Hash)  index.sha256`n"))
        if (-not $existing) {
            [IO.Directory]::Move($stage, $Directory)
        } else {
            # Finish a verified interrupted swap before reusing the pending name.
            if ($prior.NeedsRecovery) {
                [IO.File]::Replace("$indexPath.pending", "$indexPath.sha256", "$stage/recovered-hash")
            }
            foreach ($name in $newParts) {
                [IO.File]::Move((Join-Path $stage $name), (Join-Path $Directory $name))
            }
            if ($prior.Hash -cne $index.Hash) {
                Move-Item -LiteralPath "$candidate.sha256" -Destination "$indexPath.pending" -Force
                [IO.File]::Replace($candidate, $indexPath, "$stage/old-index")
                [IO.File]::Replace("$indexPath.pending", "$indexPath.sha256", "$stage/old-hash")
            }
        }
        $Status.verifiedCount = $index.Parts.Count
        $Status.downloadedCount = $newParts.Count
        $Status.sha256 = $index.Hash
        $command = "'$($settings.RemoteReceiptCommand)' 'weather-index' '$($index.Hash)'"
        $result = Invoke-BackupCommand -Executable $ssh -Arguments (@($sshOptions) + @($remote, $command))
        if ($result.ExitCode -ne 0) { throw (Get-CommandFailureMessage 'Recording weather receipt' $result) }
        $Status.status = 'success'
    } finally {
        if ([IO.Directory]::Exists($stage)) { [IO.Directory]::Delete($stage, $true) }
    }
}
