#!/bin/sh
# Cuts the raw screen recordings (footage/raw-*.mp4, 3200x1800) into the clips the video uses.
# usage: sh footage/cut.sh   (run from apps/pitch)
set -e
cd "$(dirname "$0")"
OUT=../public/clips
mkdir -p "$OUT"
CHAT="crop=632:1664:2544:112,scale=474:1248"  # the activity panel
FULL="scale=1920:1080"

# A 3:2 window of the app's main area (below the header, left of the activity panel).
# win <width> <x> <y>: wider shows more of the view, narrower zooms in.
win() { echo "crop=$1:$(($1 * 2 / 3)):$2:$3,scale=1248:832"; }
WIDE=$(win 2200 24 112)
CENTER=$(win 1500 522 444)

EVIDENCE="scale=790:700"  # 632x560 slices of the activity panel, for the review scene
HOLD="tpad=stop_mode=clone:stop_duration=8"  # freeze on the last frame instead of running into a tab switch

# cut <name> <raw> <start> <length> <speed> <filter> [filter applied after the speed change]
cut() {
  ffmpeg -v error -y -ss "$3" -t "$4" -i "raw-$2.mp4" -an -vf "$6,setpts=PTS/$5,fps=30${7:+,$7}" -c:v libx264 -crf 20 -pix_fmt yuv420p -movflags +faststart "$OUT/$1.mp4"
}

cut budgetq   01-inicio  44.5 3.2  1     "$(win 1560 490 430)" "$HOLD"
# Starts 2.1 s before the wires are drawn, so they appear while Electrónica speaks.
cut circuit   02-run     28.4 15   1     "$(win 1620 454 652)" "tpad=start_mode=clone:start_duration=2.1"
cut team      02-run     49   22   1.3   "$WIDE"
cut code      02-run     79   11   0.65  "$(win 1500 24 550)"
# Slowed so the enclosure closes around the parts 9 s in, while Mecánica speaks.
cut case      02-run     91   10.3 0.707 "$CENTER" "$HOLD"
cut chat      02-run     0    104  6     "$CHAT"
# Held on the frame where all four tasks are done, before the next task is suggested.
cut fixteam   05-equipo  8    3.4  1     "$WIDE" "$HOLD"
cut alert     04-run     21   5    1     "crop=632:560:2544:1090,$EVIDENCE"
cut fixed     05-equipo  4    0.2  1     "crop=632:560:2544:1050,$EVIDENCE" "$HOLD"
cut shop      06-final   75   5    1     "$(win 2430 16 112)"
cut pieces    06-final   83   5    1     "$(win 1400 24 112)"
cut guide     06-final   106  5    1     "$(win 1000 24 112)"

# The rest of the product: the home screen, a furniture run, the rover project, tools and catalog.
cut home       07-banco-inicio 0.4  2.6  1    "$(win 1650 775 200)" "$HOLD"
cut stool      08-banco-run    33   38   2.6  "$(win 2300 24 150)"
cut cutlist    10-banco-final  6    4    1    "$(win 1900 24 112)" "$HOLD"
cut tools      10-banco-final  17   10   1    "$(win 1500 860 60)"
cut catalog    10-banco-final  44   10   1    "$(win 2496 24 112)"
cut stoolguide 10-banco-final  77   10   1    "$(win 1900 24 112)"
cut rover3d    11-rover        17   5.5  1    "$(win 1560 400 440)" "$HOLD"
cut roverteam  11-rover        33   5    1    "$(win 2496 24 112)" "$HOLD"
cut battery    11-rover        47.8 3.5  1    "$(win 2300 24 112)" "$HOLD"

# The iPhone app, recorded on a real phone: scan the QR, the project in AR, the magic loupe.
PHONE="scale=768:1664:flags=lanczos"
cut iosscan    12-iphone       5    3.2  1    "$PHONE" "$HOLD"
cut iosar      12-iphone       14   12   2.6  "$PHONE" "$HOLD"
cut ioslupa    12-iphone       49.3 7.5  1.7  "$PHONE" "$HOLD"

# Community, recorded against a local copy of apps/share: publish, browse the gallery, open a listing.
cut publish    13-publicar     33.5 7.5  1    "$(win 2300 450 130)" "$HOLD"
cut gallery    14-comunidad    1.5  4.5  1    "$(win 1800 0 60)" "$HOLD"
cut fork       14-comunidad    6.2  6    1    "crop=2700:1800:500:0,scale=1248:832" "$HOLD"

# The finished enclosure, as a still for the opening and the sign-off.
ffmpeg -v error -y -ss 101.3 -i raw-02-run.mp4 -frames:v 1 -vf "crop=2100:1400:184:264,scale=1260:840" ../public/img/station.jpg
