#!/bin/sh
# Creates the Android upload key and stores it in the repository's secrets (ANDROID_KEYSTORE_BASE64,
# ANDROID_KEYSTORE_PASSWORD), without copying anything by hand. Run once, by the owner, in Google Cloud Shell
# (https://shell.cloud.google.com, works in a phone's browser):
#   gh auth login          (GitHub.com, HTTPS, "Login with a web browser")
#   sh android-key.sh      (from this folder)
# The key only proves to Google Play that an upload is yours; Google signs the app itself (Play App Signing), so a lost
# or leaked upload key can be reset in the Play Console. Keep a copy of the file and its password all the same.
set -eu
REPO="${1:-NadhemKhlij/HelloKhedma}"
KEY="$HOME/hellokhedma-upload.p12"
command -v keytool > /dev/null || { echo "keytool (Java) is missing: use Google Cloud Shell."; exit 1; }
command -v gh > /dev/null || { echo "gh (GitHub's command line) is missing."; exit 1; }
gh auth status > /dev/null 2>&1 || { echo "Sign in to GitHub first: gh auth login"; exit 1; }
[ ! -e "$KEY" ] || { echo "$KEY exists already: nothing changed (a new key would be refused by Google Play)."; exit 1; }
if gh secret list --repo "$REPO" | grep -q "^ANDROID_KEYSTORE_BASE64"; then
  echo "The repository already has an Android key: nothing changed."; exit 1
fi
umask 077
KS_PASS=$(openssl rand -hex 20); export KS_PASS
keytool -genkeypair -keystore "$KEY" -storetype PKCS12 -alias upload -keyalg RSA -keysize 4096 -validity 10000 \
  -dname "CN=HelloKhedma" -storepass:env KS_PASS
base64 < "$KEY" | tr -d '\n' | gh secret set ANDROID_KEYSTORE_BASE64 --repo "$REPO"
printf %s "$KS_PASS" | gh secret set ANDROID_KEYSTORE_PASSWORD --repo "$REPO"
echo
echo "Done: both secrets are in $REPO."
echo "Save these two in your password manager, and never send them to anyone (Claude included):"
echo "  the file     $KEY"
echo "  its password $KS_PASS"
