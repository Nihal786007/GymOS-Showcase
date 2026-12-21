param(
  [Parameter(Mandatory=$true)][string]$InstallerPath,
  [Parameter(Mandatory=$true)][string]$ApplicationDirectory,
  [Parameter(Mandatory=$true)][ValidateNotNullOrEmpty()][string]$ExpectedPublisherSubject,
  [string]$InstalledUninstallerPath
)
$ErrorActionPreference='Stop'
$installer=Get-Item -LiteralPath $InstallerPath
$application=Get-Item -LiteralPath $ApplicationDirectory
if(!$application.PSIsContainer){throw 'Select the unpacked application directory.'}
$app=Get-Item -LiteralPath (Join-Path $application.FullName 'GymOS Manager.exe')
$runtime=Get-Item -LiteralPath (Join-Path $application.FullName 'resources/runtime/node.exe')
$sqlite=Get-Item -LiteralPath (Join-Path $application.FullName 'resources/runtime/modules/better-sqlite3/build/Release/better_sqlite3.node')
$publisherFiles=@($installer,$app)
if($InstalledUninstallerPath){
  $uninstaller=Get-Item -LiteralPath $InstalledUninstallerPath
  if($uninstaller.Name -ne 'Uninstall GymOS Manager.exe'){throw 'Select the installed GymOS uninstaller.'}
  $publisherFiles+=@($uninstaller)
}
foreach($file in @($publisherFiles)+@($runtime,$sqlite)){
  if($file.PSIsContainer -or $file.Length -eq 0){throw "Expected a binary file at $($file.FullName)."}
}
if($installer.Name -notmatch '^GymOSManager-\d+\.\d+\.\d+-Setup\.exe$'){throw 'Select the versioned GymOS Setup executable.'}
$publisherPaths=@($publisherFiles | ForEach-Object FullName)
$files=@($publisherFiles)+@(Get-ChildItem -LiteralPath $application.FullName -File -Recurse | Where-Object {$_.Extension -in @('.exe','.dll','.node')})
$files=@($files | Sort-Object -Property FullName -Unique)
$failures=foreach($file in $files){
  $signature=Get-AuthenticodeSignature -LiteralPath $file.FullName
  if($signature.Status -ne 'Valid'){
    "$($file.FullName) : $($signature.Status)"
  }elseif($file.FullName -in $publisherPaths){
    if($signature.SignerCertificate.Subject -cne $ExpectedPublisherSubject){
      "$($file.FullName) : unexpected publisher [$($signature.SignerCertificate.Subject)]"
    }
    if(!$signature.TimeStamperCertificate){
      "$($file.FullName) : missing Authenticode timestamp"
    }
  }
}
if($failures.Count){$failures | Write-Output;throw 'Signing verification failed. This build must not be released as trusted signed software.'}
Write-Output "PASS: $($files.Count) binaries have valid Authenticode signatures. GymOS binaries checked against the approved publisher are timestamped."
if(!$InstalledUninstallerPath){Write-Output 'Installed uninstaller signature: NOT VERIFIED. Supply its path after clean installation.'}
