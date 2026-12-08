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

# fy_photos is a private bucket (public=false). It is NOT mirrored: copying its objects into
# this public repo would publish files that were only ever readable through signed URLs.
# The page still shows those photos through the signed-URL fallback in local-img.js.
# Set MIRROR_FY=1 to mirror it again.
if [ "${MIRROR_FY:-0}" = "1" ]; then
  # fy_photos is a private bucket: sign each object, then download.
  while IFS= read -r n; do
    [ -z "$n" ] && continue
    s=$(curl -fsS -m 60 -X POST "$SB/storage/v1/object/sign/fy_photos/$n" "${H[@]}" -d '{"expiresIn":3600}' | jq -r '.signedURL // empty')
    [ -n "$s" ] && add "$SB/storage/v1$s" "img/fy_photos/$n"
  done <<< "$(list_names fy_photos "")"
fi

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

# Fonts: index.html is the source of truth, so fetch any font it references that is not in the repo.
fonts_refd() { grep -o 'fonts/[A-Za-z0-9._-]*\.woff2' index.html | sort -u; }
missing="$(fonts_refd | while IFS= read -r f; do [ -s "$f" ] || echo "$f"; done)"
if [ -n "$missing" ]; then
  echo "fonts missing from the repo, fetching from Google: $(echo "$missing" | tr '\n' ' ')"
  for fam in $(grep -o "font-family:[^;}]*" index.html | sed "s/font-family://; s/[\"' ]//g" | sort -u); do
    css=$(curl -sS -m 60 -A "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36" "https://fonts.googleapis.com/css2?family=${fam// /+}:wght@200..1000&display=swap" 2>/dev/null || true)
    echo "$css" | grep -o 'https://[^)]*\.woff2' | sort -u | while IFS= read -r u; do
      mkdir -p fonts
      f="fonts/$(basename "$u")"
      [ -s "$f" ] || curl -fsS -m 60 -o "$f" "$u" || rm -f "$f"
    done
  done
fi
for f in $(fonts_refd); do
  [ -s "$f" ] || echo "font still missing: $f"
done

grep -q 'install.js' index.html || sed -i 's#</body>#<script src="install.js" defer></script></body>#' index.html

sed -i "s#efootball-elite-d1w.pages.dev#hesham7112005-boop.github.io/efootball-elite-v2#g" index.html
# Point the site at the local copies.
sed -i 's#URL_+"/storage/v1/object/public/photos/"#"img/photos/"#g' index.html
sed -i 's#"https://sfqwvdmorvgjelnjnmvp.supabase.co/storage/v1/object/public/photos/"#"img/photos/"#g' index.html
sed -i 's#URL_+"/storage/v1/object/public/lg-shots/"#"img/lg-shots/"#g' index.html
grep -q 'local-img.js' index.html || sed -i 's#</body>#<script src="local-img.js" defer></script></body>#' index.html

echo "mirrored: photos=$(find img/photos -type f 2>/dev/null | wc -l) lg=$(find img/lg-shots -type f 2>/dev/null | wc -l) fy=$(find img/fy_photos -type f 2>/dev/null | wc -l)"
echo "supabase image refs left in index.html: $(grep -o 'object/public/\(photos\|lg-shots\)' index.html | wc -l)"
echo "local-img tag present: $(grep -c 'local-img.js' index.html)"

# Re-encode the mirrored images as WebP in place, keeping the exact file names the page
# asks for, and cap oversized dimensions. Files already in WebP are skipped.
opt_img() {
  f="$1"
  [ -s "$f" ] || return 0
  magic=$(head -c 12 "$f" | tail -c 4 | tr -d '\0')
  [ "$magic" = "WEBP" ] && return 0
  tmp="${f}.tmp.webp"
  if convert "$f" -resize '1600x1600>' -quality 80 -define webp:method=4 "$tmp" >/dev/null 2>&1 && [ -s "$tmp" ]; then
    mv "$tmp" "$f"
  else
    rm -f "$tmp"
  fi
}
export -f opt_img
if command -v convert >/dev/null 2>&1; then
  find img covers5 -type f \( -name '*.jpg' -o -name '*.jpeg' -o -name '*.png' \) -print0 2>/dev/null \
    | xargs -0 -P 4 -n 1 bash -c 'opt_img "$1"' _
  [ -f logo.jpg ] && opt_img logo.jpg
fi
echo "img size after webp: $(du -sh img 2>/dev/null | cut -f1)"

# Test leftovers and a stray zip used to be in lg-shots-names.txt. They are out of the list now,
# so drop the copies that were already mirrored.
for f in "img/lg-shots/t/2955-test.jpg" "img/lg-shots/t/2960-test2.jpg" \
         "img/lg-shots/t/5038-test.jpg" "img/lg-shots/tsfix-20261203.zip"; do
  [ -e "$f" ] && rm -f "$f"   # lg-shots test leftovers
done
rmdir img/lg-shots/t 2>/dev/null || true
