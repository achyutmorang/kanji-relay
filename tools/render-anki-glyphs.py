"""Render the chapter glyphs for Anki from an authorized local YuKyokasho TTC."""
import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess

from fontTools.ttLib import TTCollection
from PIL import Image, ImageDraw, ImageFont


POSTSCRIPT = "YuKyo_Yoko-Bold"
EM = 256
HEIGHT = round(1.25 * EM)
PROJECT = Path(__file__).resolve().parents[1]
DEFAULT_OUTPUT = Path.home() / "Library" / "Application Support" / "Kanji Relay" / "anki-glyphs"


def render(font_file, output):
    with TTCollection(font_file) as collection:
        selected = next(
            (
                (i, font)
                for i, font in enumerate(collection.fonts)
                if font["name"].getDebugName(6) == POSTSCRIPT
            ),
            None,
        )
        if selected is None:
            raise SystemExit(f"{POSTSCRIPT} is missing from the supplied font collection.")
        index, face = selected
        codepoints = set(face.getBestCmap())
    font = ImageFont.truetype(str(font_file), EM, index=index)
    if font.getname() != ("YuKyokasho Yoko", "Bold"):
        raise SystemExit(f"Unexpected font face: {font.getname()}")
    parts = subprocess.check_output(
        ["node", "-e",
         "const {studyGlyphs}=require('./card-readings.js');"
         "console.log(JSON.stringify(require('./chapters.json').flatMap(ch=>"
         "ch.cards.flatMap(card=>studyGlyphs(card).map(part=>part.glyph)))))"],
        cwd=PROJECT,
        text=True,
    )
    glyphs = sorted(set(json.loads(parts)))
    missing = sorted({char for glyph in glyphs for char in glyph if ord(char) not in codepoints})
    if missing:
        raise SystemExit(f"The font is missing these characters: {''.join(missing)}")
    output.mkdir(parents=True, exist_ok=True)
    manifest = {}
    ascent, descent = font.getmetrics()
    baseline = round((HEIGHT + ascent - descent) / 2)
    for glyph in glyphs:
        left, top, right, bottom = font.getbbox(glyph, anchor="ls")
        offset = max(0, -left)
        width = max(1, offset + max(round(font.getlength(glyph)), right))
        if baseline + top < 0 or baseline + bottom > HEIGHT:
            raise SystemExit(f"The glyph would be clipped vertically: {glyph}")
        image = Image.new("RGBA", (width, HEIGHT), (0, 0, 0, 0))
        ImageDraw.Draw(image).text((offset, baseline), glyph, font=font, fill=(20, 20, 20, 255), anchor="ls")
        png = BytesIO()
        image.save(png, format="PNG", optimize=True)
        data = png.getvalue()
        name = f"kr-yukyokasho-{sha256(data).hexdigest()[:20]}.png"
        if not re.fullmatch(r"kr-yukyokasho-[0-9a-f]{20}\.png", name):
            raise AssertionError("Unexpected media filename.")
        (output / name).write_bytes(data)
        manifest[glyph] = {"filename": name, "widthEm": round(width / EM, 4)}
    (output / "manifest.json").write_text(
        json.dumps({"font": POSTSCRIPT, "glyphs": manifest}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Rendered {len(glyphs)} verified glyphs in {POSTSCRIPT}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("font_file", type=Path)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    render(args.font_file, args.output)
