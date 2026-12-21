#!/bin/zsh
set -eu
root=${MAS_SIGNING_DIR:-$HOME/Downloads/cowork}
case "$1" in
  dev) target=mas-dev ;;
  prod) target=mas ;;
  *) exit 2 ;;
esac

base="$root/$1/gongjiangai-mac-$1"
export CSC_LINK="$base.p12"
unset CSC_INSTALLER_LINK CSC_INSTALLER_KEY_PASSWORD
if [[ -z ${CSC_KEY_PASSWORD:-} ]]; then
  read -rs 'CSC_KEY_PASSWORD?App .p12 password: '
  echo
fi
export CSC_KEY_PASSWORD
if [[ $target == mas ]]; then
  export CSC_INSTALLER_LINK="$root/prod/gongjiangai-mac-installer.p12"
  export CSC_INSTALLER_KEY_PASSWORD=${MAS_INSTALLER_PASSWORD:-$CSC_KEY_PASSWORD}
fi

# electron-builder otherwise shares one keychain path across builds of this checkout.
export APP_BUILDER_TMP_DIR=$(mktemp -d)
trap 'rmdir "$APP_BUILDER_TMP_DIR" 2>/dev/null || true' EXIT

electron-builder --mac "$target" --publish never \
  -c.appId=com.xuelangyun.gongjiangai -c.forceCodeSigning=true \
  -c.masDev.timestamp=none -c.mas.provisioningProfile="$base.provisionprofile" \
  -c.mas.entitlements=build/entitlements.mas.plist \
  -c.mas.entitlementsInherit=build/entitlements.mas.inherit.plist

out="dist/$target"
if [[ $(node -p process.arch) == arm64 ]]; then
  out+=-arm64
fi
app="$out/MEA Cowork.app"
helper="$app/Contents/Helpers/meacowork-system-speech"
helperId=$(xcrun llvm-objdump --macho --info-plist "$helper" | sed '1d' | plutil -extract CFBundleIdentifier raw -o - -)
if [[ "$helperId" != com.xuelangyun.gongjiangai.system-speech ]]; then
  echo "Invalid speech helper CFBundleIdentifier: $helperId" >&2
  exit 1
fi
cmp "$base.provisionprofile" "$app/Contents/embedded.provisionprofile"
codesign --verify --deep --strict -R='anchor apple generic and identifier "com.xuelangyun.gongjiangai" and certificate leaf[subject.OU] = "3VCT39UK65"' "$app"
if [[ $target == mas ]]; then
  pkgutil --check-signature "$out"/*.pkg
fi
