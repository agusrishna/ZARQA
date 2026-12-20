# Run from a separate PowerShell process. The browser suite uses demo-zarqa.
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Split-Path $PSScriptRoot)).Path
Set-Location $root

$toolchain = Join-Path $root '.rust-local/cargo'
if (Test-Path "$toolchain/bin/cargo.exe") {
    $env:CARGO_HOME = $toolchain
    $env:RUSTUP_HOME = Join-Path $root '.rust-local/rustup'
    $env:Path = "$toolchain\bin;$env:Path"
}

node --test scripts/staging-web.test.cjs scripts/staging-preflight.test.cjs
if ($LASTEXITCODE -ne 0) { throw 'Staging workflow checks failed' }
& node_modules/.bin/tsx.cmd --test scripts/seller-bulk-actions.test.ts
if ($LASTEXITCODE -ne 0) { throw 'Seller bulk action checks failed' }

& node_modules/.bin/tsc.cmd --noEmit --incremental false
if ($LASTEXITCODE -ne 0) { throw 'TypeScript check failed' }

$package = Join-Path $root '.rust-local/release/pkg'
New-Item -Force -ItemType Directory $package | Out-Null
Push-Location (Join-Path $root 'rust')
try {
    cargo fmt --all --check
    if ($LASTEXITCODE -ne 0) { throw 'Rust formatting check failed' }
    cargo test --offline --locked
    if ($LASTEXITCODE -ne 0) { throw 'Rust tests failed' }
    cargo build --offline --locked --release --lib --target wasm32-unknown-unknown
    if ($LASTEXITCODE -ne 0) { throw 'Release WASM build failed' }
    wasm-bindgen --target web --out-dir $package target/wasm32-unknown-unknown/release/zarqa.wasm
    if ($LASTEXITCODE -ne 0) { throw 'Release WASM packaging failed' }
    cargo build --offline --locked --release --bin zarqa
    if ($LASTEXITCODE -ne 0) { throw 'Release Axum build failed' }
} finally {
    Pop-Location
}

$env:ZARQA_RELEASE_BUILD = 'yes'
& powershell.exe -NoProfile -File (Join-Path $PSScriptRoot 'phase1.ps1')
exit $LASTEXITCODE
