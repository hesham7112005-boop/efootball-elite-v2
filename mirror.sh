#!/usr/bin/env bash
# Mirror site images from Supabase Storage into the repo, then point index.html at the local copies.
# Called by .github/workflows/sync-site.yml after index.html is fetched and before `git add -A`.
set -u
SB="https://sfqwvdmorvgjelnjnmvp.supabase.co"
K="sb_publishable_RICL7E4k5oALfwYdmYTqLQ_Nd1ktltm"
H=(-H "apikey: $K" -H "Authorization: Bearer $K" -H "Content-Type: application/json")
mkdir -p img
DL=/tmp/dl.txt
: > "$DL"

add() { printf '%s\t%s\n' "$1" "$2" >> "$DL"; }

list_names() { # bucket, prefix -> object names (not folders)
  local j
  j=$(curl -fsS -m 60 -X POST "$SB/storage/v1/object/list/$1" "${H[@]}" -d "{\"prefix\":\"$2\",\"limit\":1000}") || return 0
  echo "$j" | jq -r '.[]|select(.id!=null)|select(.name|startswith(".")|not)|.name'
}

folders() { # bucket, prefix -> subfolder names
  local j
  j=$(curl -fsS -m 60 -X POST "$SB/storage/v1/object/list/$1" "${H[@]}" -d "{\"prefix\":\"$2\",\"limit\":1000}") || return 0
  echo "$j" | jq -r '.[]|select(.id==null)|.name'
}

enqueue_public() { # bucket, prefix (recursive)
  local b="$1" p="$2" n d
  while IFS= read -r n; do
    [ -n "$n" ] && add "$SB/storage/v1/object/public/$b/$n" "img/$b/$n"
  done <<< "$(list_names "$b" "$p")"
  while IFS= read -r d; do
    [ -n "$d" ] && enqueue_public "$b" "$d/"
  done <<< "$(folders "$b" "$p")"
}

enqueue_public photos ""

# lg-shots does not allow public listing, so its names are kept in the repo.
if [ -s lg-shots-names.txt ]; then
  while IFS= read -r n; do
    [ -n "$n" ] && add "$SB/storage/v1/object/public/lg-shots/$n" "img/lg-shots/$n"
  done < lg-shots-names.txt
fi

# fy_photos is a private bucket: sign each object, then download.
while IFS= read -r n; do
  [ -z "$n" ] && continue
  s=$(curl -fsS -m 60 -X POST "$SB/storage/v1/object/sign/fy_photos/$n" "${H[@]}" -d '{"expiresIn":3600}' | jq -r '.signedURL // empty')
  [ -n "$s" ] && add "$SB/storage/v1$s" "img/fy_photos/$n"
done <<< "$(list_names fy_photos "")"

cat > /tmp/dl1.sh <<'SH'
#!/usr/bin/env bash
IFS=$'\t' read -r u o <<< "$1"
[ -s "$o" ] && exit 0
mkdir -p "$(dirname "$o")"
curl -fsS -m 180 --retry 6 --retry-delay 3 --retry-all-errors -o "$o" "$u" || rm -f "$o"
SH
chmod +x /tmp/dl1.sh

echo "queued: $(wc -l < "$DL") objects"
xargs -a "$DL" -d '\n' -P 6 -n 1 /tmp/dl1.sh || true

grep -q 'install.js' index.html || sed -i 's#</body>#<script src="install.js" defer></script></body>#' index.html

# Point the site at the local copies.
sed -i 's#URL_+"/storage/v1/object/public/photos/"#"img/photos/"#g' index.html
sed -i 's#"https://sfqwvdmorvgjelnjnmvp.supabase.co/storage/v1/object/public/photos/"#"img/photos/"#g' index.html
sed -i 's#URL_+"/storage/v1/object/public/lg-shots/"#"img/lg-shots/"#g' index.html
grep -q 'local-img.js' index.html || sed -i 's#</body>#<script src="local-img.js" defer></script></body>#' index.html

echo "mirrored: photos=$(find img/photos -type f 2>/dev/null | wc -l) lg=$(find img/lg-shots -type f 2>/dev/null | wc -l) fy=$(find img/fy_photos -type f 2>/dev/null | wc -l)"
echo "supabase image refs left in index.html: $(grep -o 'object/public/\(photos\|lg-shots\)' index.html | wc -l)"
echo "local-img tag present: $(grep -c 'local-img.js' index.html)"
