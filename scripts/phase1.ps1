# Start in a separate PowerShell process. Only disposable demo data is used.
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
$root=$PWD.Path
$demo=Join-Path $root '.rust-local/e2e'
$env:NODE_PATH="$root\.rust-local\node_modules"
$env:NEXT_PUBLIC_FIREBASE_PROJECT_ID='demo-zarqa'
$env:NEXT_PUBLIC_FIREBASE_API_KEY='demo-key'
$env:NEXT_PUBLIC_USE_EMULATOR='true'
$env:ZARQA_LISTEN_ADDR='127.0.0.1:3100'
$env:GCLOUD_PROJECT='demo-zarqa'
$env:ZARQA_CHECKOUT_TIMINGS='true'
$env:ZARQA_MOCK_FUNCTIONS='yes'
$env:NEXT_TELEMETRY_DISABLED='1'
$env:MIDTRANS_SERVER_KEY=''
$env:BITESHIP_API_KEY=''
$env:BITESHIP_AUTO_RECONCILE='false'
$env:BITESHIP_WEBHOOK_SECRET='demo-zarqa-biteship-secret'
$env:MIDTRANS_IS_PRODUCTION='false'
if($env:JAVA_HOME){$env:Path="$env:JAVA_HOME\bin;$env:Path"}
# Java on Windows opens NIO pipes over Unix domain sockets in TEMP; when that
# fails the Firestore Emulator exits with "Unable to establish loopback
# connection". A short socket directory inside the repo avoids it.
$javaSockets=Join-Path $root '.rust-local\jtmp'
if(($env:JAVA_TOOL_OPTIONS -notmatch 'jdk\.net\.unixdomain\.tmpdir') -and ($javaSockets -notmatch '\s')){
 New-Item -Force -ItemType Directory $javaSockets | Out-Null
 $env:JAVA_TOOL_OPTIONS=("$env:JAVA_TOOL_OPTIONS -Djdk.net.unixdomain.tmpdir=$javaSockets").Trim()
}
New-Item -Force -ItemType Directory "$demo/functions","$demo/public/pkg" | Out-Null
Copy-Item firebase.json,firestore.rules,firestore.indexes.json,storage.rules $demo
Copy-Item functions/main.py,functions/requirements.txt "$demo/functions"
foreach($dir in 'adapters','models','services','shared'){
 New-Item -Force -ItemType Directory "$demo/functions/$dir" | Out-Null
 Copy-Item "functions/$dir/*.py" "$demo/functions/$dir"
}
if((Test-Path "$demo/functions/.env*") -or (Test-Path "$demo/web/.env*")){throw 'Unexpected environment file in demo workspace'}
$venv=Join-Path $demo "functions\venv"
if(!(Test-Path "$venv/Scripts/python.exe")){
 & functions/venv/Scripts/python.exe -m venv --without-pip $venv
 if($LASTEXITCODE){throw 'Cannot prepare Python environment'}
}
Set-Content "$venv/Scripts/functions-framework.cmd" '@"%~dp0python.exe" -m functions_framework %*' -Encoding ascii
$paths=@("$root\functions\venv\Lib\site-packages")
if($env:ZARQA_TEST_DLL_DIR){$paths+="import os; os._zarqa_dll=os.add_dll_directory(os.environ['ZARQA_TEST_DLL_DIR'])"}
$paths | Set-Content -Encoding ascii "$venv/Lib/site-packages/zarqa.pth"
& "$venv/Scripts/python.exe" -c "import firebase_functions, ctypes"
if($LASTEXITCODE){throw 'Check Python 3.12 and its dependencies'}
Copy-Item rust/public/index.html,rust/public/style.css,rust/public/placeholder.svg "$demo/public"
$wasmPackage = if ($env:ZARQA_RELEASE_BUILD -eq 'yes') { "$root/.rust-local/release/pkg" } else { "$root/rust/public/pkg" }
Copy-Item "$wasmPackage/zarqa.js","$wasmPackage/zarqa_bg.wasm" "$demo/public/pkg"
$web = Join-Path $demo 'web'
New-Item -Force -ItemType Directory $web | Out-Null
$resolvedWeb = (Resolve-Path -LiteralPath $web).ProviderPath
if ($resolvedWeb -ne (Join-Path $root '.rust-local\e2e\web')) {
    throw 'Unexpected demo web directory'
}
foreach ($directory in @((Join-Path $root '.rust-local'), $demo, $resolvedWeb)) {
    if ((Get-Item -LiteralPath $directory).Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw 'The demo web directory must not use links'
    }
}
foreach ($source in @('app', 'components', 'lib')) {
    $target = Join-Path $resolvedWeb $source
    if (Test-Path -LiteralPath $target) {
        $resolvedTarget = (Resolve-Path -LiteralPath $target).ProviderPath
        if ($resolvedTarget -ne $target -or
            -not $resolvedTarget.StartsWith("$resolvedWeb\", [StringComparison]::OrdinalIgnoreCase)) {
            throw 'Unexpected demo source directory'
        }
        if (((Get-Item -LiteralPath $resolvedTarget).Attributes -band [IO.FileAttributes]::ReparsePoint) -or
            (Get-ChildItem -LiteralPath $resolvedTarget -Recurse -Force -Attributes ReparsePoint | Select-Object -First 1)) {
            throw 'The demo source directory must not use links'
        }
        Remove-Item -LiteralPath $resolvedTarget -Recurse -Force
    }
    Copy-Item -Recurse -Force -LiteralPath $source -Destination $target
}
$oldProxyCopy = Join-Path $demo 'web/middleware.ts'
if (Test-Path -LiteralPath $oldProxyCopy -PathType Leaf) { Remove-Item -LiteralPath $oldProxyCopy }
Copy-Item package.json,tsconfig.json,next.config.ts,postcss.config.mjs,proxy.ts "$demo/web"
Push-Location rust
try { node bundle.cjs; if($LASTEXITCODE){throw 'SDK build failed'} } finally { Pop-Location }
$started=Get-Date
try {
    & node_modules/.bin/firebase.cmd emulators:exec --config "$demo/firebase.json" --project demo-zarqa --only auth,firestore,functions "npm run test:rules && npm run seed && node rust/smoke.cjs && node scripts/run-transaction-tests.cjs"
    $result=$LASTEXITCODE
} finally {
    # The Windows CLI sometimes leaves the Python child of its venv stub alive.
    $processes=Get-CimInstance Win32_Process -Filter "Name='python.exe'"
    $stubs=$processes | Where-Object {
        $_.CreationDate -ge $started -and $_.CommandLine -and $_.CommandLine.Contains("$venv\Scripts\python.exe") -and
        $_.CommandLine.Contains(' -m functions_framework')
    }
    $processes | Where-Object {
        $stubs.ProcessId -contains $_.ParentProcessId -and $_.CommandLine -like '* -m functions_framework*'
    } | ForEach-Object { Stop-Process -Id $_.ProcessId -ErrorAction SilentlyContinue }
}
exit $result
