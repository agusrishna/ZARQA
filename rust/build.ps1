param([switch]$Release)

$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
if(Test-Path ../.rust-local/cargo/bin/cargo.exe){
 $env:CARGO_HOME=(Resolve-Path ../.rust-local/cargo).Path
 $env:RUSTUP_HOME=(Resolve-Path ../.rust-local/rustup).Path
 $env:Path="$env:CARGO_HOME\bin;$env:Path"
}
$cargoProfile = @()
$targetProfile = 'debug'
if ($Release) {
 $cargoProfile = @('--release')
 $targetProfile = 'release'
}
cargo build --locked @cargoProfile --target wasm32-unknown-unknown --lib
if($LASTEXITCODE){throw 'WASM build failed'}
wasm-bindgen --target web --out-dir public/pkg "target/wasm32-unknown-unknown/$targetProfile/zarqa.wasm"
if($LASTEXITCODE){throw 'bindgen failed'}
$previousReleaseFlag = $env:ZARQA_RELEASE_BUILD
try {
 $env:ZARQA_RELEASE_BUILD = if ($Release) { 'yes' } else { 'no' }
 node bundle.cjs
 if($LASTEXITCODE){throw 'SDK build failed'}
} finally {
 $env:ZARQA_RELEASE_BUILD = $previousReleaseFlag
}
cargo build --locked @cargoProfile --bin zarqa
if($LASTEXITCODE){throw 'Axum build failed'}